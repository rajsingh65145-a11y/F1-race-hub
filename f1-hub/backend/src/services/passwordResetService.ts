import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/httpError.js';
import {
  BCRYPT_ROUNDS,
  validateEmail,
  validatePassword,
} from './authService.js';
import { sendPasswordResetOtpEmail } from './emailService.js';

export const OTP_LENGTH = 5;
export const OTP_EXPIRY_MINUTES = 5;
export const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;
export const RESET_TOKEN_EXPIRY_MINUTES = 10;
export const RESET_TOKEN_EXPIRY_MS = RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000;

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account with that email exists, a verification code has been sent.';
const GENERIC_OTP_ERROR_MESSAGE = 'Invalid or expired verification code.';
const GENERIC_RESET_TOKEN_ERROR_MESSAGE =
  'Invalid or expired reset authorization token.';

export interface StoredPasswordResetOtp {
  id: string;
  userId: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
  createdAt: Date;
}

export interface StoredPasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface PasswordResetUserRecord {
  id: string;
  username: string;
  email: string;
}

export interface PasswordResetStoreAdapter {
  createOtpForEmail(input: {
    email: string;
    otpHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetUserRecord | null>;
  verifyOtpAndIssueResetToken(input: {
    email: string;
    verifyOtpHash: (otpHash: string) => boolean;
    maxAttempts: number;
    resetTokenHash: string;
    resetTokenExpiresAt: Date;
  }): Promise<void>;
  resetPasswordWithTokenHash(input: {
    tokenHash: string;
    passwordHash: string;
  }): Promise<void>;
}

export function generateNumericOtp(): string {
  return String(randomInt(10000, 100000));
}

export function hashOtp(otp: string): string {
  const salt = randomBytes(16).toString('hex');
  const digest = createHash('sha256').update(`${salt}:${otp}`).digest('hex');
  return `${salt}:${digest}`;
}

export function verifyOtpHash(otp: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return false;
  }
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const actualBuf = createHash('sha256').update(`${salt}:${otp}`).digest();
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const prismaPasswordResetStore: PasswordResetStoreAdapter = {
  async createOtpForEmail(input): Promise<PasswordResetUserRecord | null> {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: input.email },
        select: { id: true, username: true, email: true },
      });

      if (!user) {
        return null;
      }

      const now = new Date();
      await tx.passwordResetOtp.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });

      await tx.passwordResetOtp.create({
        data: {
          userId: user.id,
          otpHash: input.otpHash,
          expiresAt: input.expiresAt,
        },
      });

      return user;
    });
  },

  async verifyOtpAndIssueResetToken(input): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });

      if (!user) {
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          GENERIC_OTP_ERROR_MESSAGE
        );
      }

      const otpRecord = await tx.passwordResetOtp.findFirst({
        where: { userId: user.id, usedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      if (!otpRecord) {
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          GENERIC_OTP_ERROR_MESSAGE
        );
      }

      const now = new Date();
      if (otpRecord.expiresAt <= now) {
        await tx.passwordResetOtp.updateMany({
          where: { id: otpRecord.id, usedAt: null },
          data: { usedAt: now },
        });
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          GENERIC_OTP_ERROR_MESSAGE
        );
      }

      if (otpRecord.attempts >= input.maxAttempts) {
        await tx.passwordResetOtp.updateMany({
          where: { id: otpRecord.id, usedAt: null },
          data: { usedAt: now },
        });
        throw new HttpError(
          400,
          'OTP_ATTEMPTS_EXCEEDED',
          'Maximum verification attempts exceeded. Please request a new verification code.'
        );
      }

      const matches = input.verifyOtpHash(otpRecord.otpHash);
      if (!matches) {
        const nextAttempts = otpRecord.attempts + 1;
        await tx.passwordResetOtp.update({
          where: { id: otpRecord.id },
          data: {
            attempts: { increment: 1 },
            ...(nextAttempts >= input.maxAttempts ? { usedAt: now } : {}),
          },
        });

        if (nextAttempts >= input.maxAttempts) {
          throw new HttpError(
            400,
            'OTP_ATTEMPTS_EXCEEDED',
            'Maximum verification attempts exceeded. Please request a new verification code.'
          );
        }

        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          GENERIC_OTP_ERROR_MESSAGE
        );
      }

      // Atomically consume the OTP so concurrent requests cannot reuse it
      const consumed = await tx.passwordResetOtp.updateMany({
        where: {
          id: otpRecord.id,
          usedAt: null,
          attempts: { lt: input.maxAttempts },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          GENERIC_OTP_ERROR_MESSAGE
        );
      }

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: input.resetTokenHash,
          expiresAt: input.resetTokenExpiresAt,
        },
      });
    });
  },

  async resetPasswordWithTokenHash(input): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const tokenRecord = await tx.passwordResetToken.findUnique({
        where: { tokenHash: input.tokenHash },
      });

      const now = new Date();
      if (
        !tokenRecord ||
        tokenRecord.usedAt !== null ||
        tokenRecord.expiresAt <= now
      ) {
        throw new HttpError(
          400,
          'INVALID_RESET_TOKEN',
          GENERIC_RESET_TOKEN_ERROR_MESSAGE
        );
      }

      // Atomically consume the reset token to prevent concurrent reuse
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: tokenRecord.id, usedAt: null },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new HttpError(
          400,
          'INVALID_RESET_TOKEN',
          GENERIC_RESET_TOKEN_ERROR_MESSAGE
        );
      }

      // Update only passwordHash; never alter the user's existing role
      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: { passwordHash: input.passwordHash },
      });

      // Invalidate all outstanding OTPs and reset tokens for this user
      await tx.passwordResetOtp.updateMany({
        where: { userId: tokenRecord.userId, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: tokenRecord.userId, usedAt: null },
        data: { usedAt: now },
      });

      // Revoke all existing auth sessions / refresh tokens
      await tx.authSession.updateMany({
        where: { userId: tokenRecord.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  },
};

let activePasswordResetStore: PasswordResetStoreAdapter =
  prismaPasswordResetStore;

export function setPasswordResetStoreAdapter(
  adapter: PasswordResetStoreAdapter
): void {
  activePasswordResetStore = adapter;
}

export function resetPasswordResetStoreAdapter(): void {
  activePasswordResetStore = prismaPasswordResetStore;
}

function assertObjectPayload(payload: unknown): Record<string, unknown> {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new HttpError(
      400,
      'INVALID_PAYLOAD',
      'Request body must be a JSON object.'
    );
  }
  return payload as Record<string, unknown>;
}

function validateOtpFormat(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "otp" must be a 5-digit verification code.'
    );
  }
  const trimmed = value.trim();
  if (!/^\d{5}$/.test(trimmed)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "otp" must be a 5-digit verification code.'
    );
  }
  return trimmed;
}

export async function requestPasswordReset(
  payload: unknown
): Promise<{ message: string }> {
  const body = assertObjectPayload(payload);
  const email = validateEmail(body.email);

  const otp = generateNumericOtp();
  const otpHash = hashOtp(otp);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

  const user = await activePasswordResetStore.createOtpForEmail({
    email,
    otpHash,
    expiresAt,
  });

  if (user) {
    try {
      await sendPasswordResetOtpEmail({
        to: user.email,
        username: user.username,
        otp,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
      });
    } catch (err) {
      // Never log email addresses, OTPs, or SMTP credentials; do not leak account existence
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? 'UNKNOWN')
          : 'UNKNOWN';
      console.error(`Password reset email delivery failed (code=${errCode}).`);
    }
  }

  return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
}

export async function verifyPasswordResetOtp(payload: unknown): Promise<{
  resetToken: string;
  expiresInMinutes: number;
}> {
  const body = assertObjectPayload(payload);
  const email = validateEmail(body.email);
  const otp = validateOtpFormat(body.otp);

  const rawResetToken = randomBytes(32).toString('hex');
  const resetTokenHash = hashResetToken(rawResetToken);
  const resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MS);

  await activePasswordResetStore.verifyOtpAndIssueResetToken({
    email,
    verifyOtpHash: (storedHash) => verifyOtpHash(otp, storedHash),
    maxAttempts: MAX_OTP_ATTEMPTS,
    resetTokenHash,
    resetTokenExpiresAt,
  });

  return {
    resetToken: rawResetToken,
    expiresInMinutes: RESET_TOKEN_EXPIRY_MINUTES,
  };
}

export async function resetPassword(
  payload: unknown
): Promise<{ message: string }> {
  const body = assertObjectPayload(payload);
  const rawToken =
    typeof body.resetToken === 'string' ? body.resetToken.trim() : '';

  if (rawToken.length < 32) {
    throw new HttpError(
      400,
      'INVALID_RESET_TOKEN',
      GENERIC_RESET_TOKEN_ERROR_MESSAGE
    );
  }

  const newPassword = validatePassword(body.newPassword ?? body.password);
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const tokenHash = hashResetToken(rawToken);

  await activePasswordResetStore.resetPasswordWithTokenHash({
    tokenHash,
    passwordHash,
  });

  return {
    message:
      'Password has been reset successfully. Please sign in with your new password.',
  };
}
