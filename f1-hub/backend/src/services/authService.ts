import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { getEnvConfig, validateAuthConfig } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { USER_EMAIL_REGEX, type UserRole } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

export const ACCESS_COOKIE_NAME = 'f1hub_access';
export const REFRESH_COOKIE_NAME = 'f1hub_refresh';

export const BCRYPT_ROUNDS = 12;

export interface AuthUserPayload {
  id: string;
  username: string;
  email: string;
  role: UserRole;
}

export interface SafeAuthUser extends AuthUserPayload {
  favouriteDriver?: string;
  favouriteTeam?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAuthUser extends SafeAuthUser {
  passwordHash: string | null;
}

export interface StoredAuthSession {
  id: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthStoreAdapter {
  findUserByEmail(email: string): Promise<StoredAuthUser | null>;
  findUserById(id: string): Promise<StoredAuthUser | null>;
  createMemberUser(input: {
    username: string;
    email: string;
    passwordHash: string;
  }): Promise<StoredAuthUser>;
  createSession(input: {
    userId: string;
    refreshTokenHash: string;
    expiresAt: Date;
  }): Promise<StoredAuthSession>;
  findSessionByRefreshHash(hash: string): Promise<StoredAuthSession | null>;
  revokeSessionById(id: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;
}

function mapPrismaAuthUser(row: {
  id: string;
  username: string;
  email: string;
  passwordHash?: string | null;
  role: string;
  favouriteDriver: string | null;
  favouriteTeam: string | null;
  createdAt: Date;
  updatedAt: Date;
}): StoredAuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.passwordHash ?? null,
    role: row.role as UserRole,
    ...(row.favouriteDriver ? { favouriteDriver: row.favouriteDriver } : {}),
    ...(row.favouriteTeam ? { favouriteTeam: row.favouriteTeam } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const prismaAuthStore: AuthStoreAdapter = {
  async findUserByEmail(email: string): Promise<StoredAuthUser | null> {
    const row = await prisma.user.findUnique({ where: { email } });
    return row ? mapPrismaAuthUser(row) : null;
  },

  async findUserById(id: string): Promise<StoredAuthUser | null> {
    const row = await prisma.user.findUnique({ where: { id } });
    return row ? mapPrismaAuthUser(row) : null;
  },

  async createMemberUser(input): Promise<StoredAuthUser> {
    try {
      const row = await prisma.user.create({
        data: {
          username: input.username,
          email: input.email,
          passwordHash: input.passwordHash,
          role: 'member',
        } as unknown as Prisma.UserCreateInput,
      });
      return mapPrismaAuthUser(row);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new HttpError(
          409,
          'DUPLICATE_EMAIL',
          'A user with this email already exists.'
        );
      }
      throw err;
    }
  },

  async createSession(input): Promise<StoredAuthSession> {
    const delegate = (prisma as unknown as {
      authSession: {
        create: (args: { data: typeof input }) => Promise<StoredAuthSession>;
      };
    }).authSession;
    return delegate.create({ data: input });
  },

  async findSessionByRefreshHash(hash: string): Promise<StoredAuthSession | null> {
    const delegate = (prisma as unknown as {
      authSession: {
        findUnique: (args: {
          where: { refreshTokenHash: string };
        }) => Promise<StoredAuthSession | null>;
      };
    }).authSession;
    return delegate.findUnique({ where: { refreshTokenHash: hash } });
  },

  async revokeSessionById(id: string): Promise<void> {
    const delegate = (prisma as unknown as {
      authSession: {
        update: (args: {
          where: { id: string };
          data: { revokedAt: Date };
        }) => Promise<unknown>;
      };
    }).authSession;
    await delegate.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  },

  async revokeAllUserSessions(userId: string): Promise<void> {
    const delegate = (prisma as unknown as {
      authSession: {
        updateMany: (args: {
          where: { userId: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => Promise<unknown>;
      };
    }).authSession;
    await delegate.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },
};

let activeAuthStore: AuthStoreAdapter = prismaAuthStore;

export function setAuthStoreAdapter(adapter: AuthStoreAdapter): void {
  activeAuthStore = adapter;
}

export function resetAuthStoreAdapter(): void {
  activeAuthStore = prismaAuthStore;
}

export function toSafeAuthUser(user: StoredAuthUser): SafeAuthUser {
  const { passwordHash: _omitted, ...safe } = user;
  return safe;
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(user: AuthUserPayload): string {
  const { jwtAccessSecret } = validateAuthConfig();
  const { accessTokenTtl } = getEnvConfig();
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      username: user.username,
    },
    jwtAccessSecret,
    { expiresIn: accessTokenTtl as SignOptions['expiresIn'] }
  );
}

export function verifyAccessToken(token: string): AuthUserPayload {
  const { jwtAccessSecret } = validateAuthConfig();
  try {
    const decoded = jwt.verify(token, jwtAccessSecret) as jwt.JwtPayload;
    if (!decoded.sub || !decoded.email || !decoded.role || !decoded.username) {
      throw new HttpError(401, 'INVALID_TOKEN', 'Invalid access token.');
    }
    return {
      id: decoded.sub,
      email: String(decoded.email),
      role: decoded.role as UserRole,
      username: String(decoded.username),
    };
  } catch (err) {
    if (err instanceof HttpError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new HttpError(401, 'TOKEN_EXPIRED', 'Access token has expired.');
    }
    throw new HttpError(401, 'INVALID_TOKEN', 'Invalid access token.');
  }
}

function validateName(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < 2 ||
    value.trim().length > 50
  ) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "name" must be between 2 and 50 characters.'
    );
  }
  return value.trim();
}

export function validateEmail(value: unknown): string {
  if (typeof value !== 'string' || !USER_EMAIL_REGEX.test(value.trim())) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "email" must be a valid email address.'
    );
  }
  return value.trim().toLowerCase();
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Field "password" must be between 8 and 128 characters.'
    );
  }
  return value;
}

async function issueSessionTokens(user: StoredAuthUser): Promise<{
  user: SafeAuthUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}> {
  const { refreshTokenTtlDays } = getEnvConfig();
  const refreshToken = randomBytes(48).toString('hex');
  const refreshTokenHash = hashRefreshToken(refreshToken);
  const refreshExpiresAt = new Date(
    Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000
  );

  await activeAuthStore.createSession({
    userId: user.id,
    refreshTokenHash,
    expiresAt: refreshExpiresAt,
  });

  const safeUser = toSafeAuthUser(user);
  const accessToken = signAccessToken(safeUser);

  return {
    user: safeUser,
    accessToken,
    refreshToken,
    refreshExpiresAt,
  };
}

export async function registerUser(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new HttpError(400, 'INVALID_PAYLOAD', 'Request body must be a JSON object.');
  }

  const body = payload as Record<string, unknown>;
  if (body.role !== undefined && body.role !== 'member') {
    throw new HttpError(
      403,
      'PRIVILEGE_ESCALATION_FORBIDDEN',
      'Public registration cannot assign elevated roles.'
    );
  }

  const username = validateName(body.name ?? body.username);
  const email = validateEmail(body.email);
  const password = validatePassword(body.password);

  const existing = await activeAuthStore.findUserByEmail(email);
  if (existing) {
    throw new HttpError(
      409,
      'DUPLICATE_EMAIL',
      'A user with this email already exists.'
    );
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const created = await activeAuthStore.createMemberUser({
    username,
    email,
    passwordHash,
  });

  return issueSessionTokens(created);
}

export async function loginUser(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new HttpError(400, 'INVALID_PAYLOAD', 'Request body must be a JSON object.');
  }

  const body = payload as Record<string, unknown>;
  const email = validateEmail(body.email);
  if (typeof body.password !== 'string' || body.password.length === 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Field "password" is required.');
  }

  const user = await activeAuthStore.findUserByEmail(email);
  if (!user) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (!user.passwordHash) {
    throw new HttpError(
      403,
      'PASSWORD_SETUP_REQUIRED',
      'Password is not configured for this legacy account. Please complete account recovery.'
    );
  }

  const matches = await bcrypt.compare(body.password, user.passwordHash);
  if (!matches) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  return issueSessionTokens(user);
}

export async function refreshAuthSession(refreshToken: string | undefined) {
  if (!refreshToken || refreshToken.trim() === '') {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Refresh token is required.');
  }

  const hash = hashRefreshToken(refreshToken.trim());
  const session = await activeAuthStore.findSessionByRefreshHash(hash);

  if (!session) {
    throw new HttpError(401, 'INVALID_SESSION', 'Invalid refresh session.');
  }

  if (session.revokedAt !== null) {
    // Reuse of a revoked refresh token indicates possible theft: revoke all user sessions
    await activeAuthStore.revokeAllUserSessions(session.userId);
    throw new HttpError(
      401,
      'SESSION_REVOKED',
      'Refresh session has been revoked. Please log in again.'
    );
  }

  if (session.expiresAt <= new Date()) {
    await activeAuthStore.revokeSessionById(session.id);
    throw new HttpError(401, 'SESSION_EXPIRED', 'Refresh session has expired.');
  }

  const user = await activeAuthStore.findUserById(session.userId);
  if (!user) {
    await activeAuthStore.revokeSessionById(session.id);
    throw new HttpError(401, 'INVALID_SESSION', 'User no longer exists.');
  }

  // Rotate: revoke old session and issue a fresh one
  await activeAuthStore.revokeSessionById(session.id);
  return issueSessionTokens(user);
}

export async function getAuthenticatedProfile(userId: string): Promise<SafeAuthUser> {
  const user = await activeAuthStore.findUserById(userId);
  if (!user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Authenticated user not found.');
  }
  return toSafeAuthUser(user);
}

export async function logoutSession(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken || refreshToken.trim() === '') {
    return;
  }
  const hash = hashRefreshToken(refreshToken.trim());
  const session = await activeAuthStore.findSessionByRefreshHash(hash);
  if (session && session.revokedAt === null) {
    await activeAuthStore.revokeSessionById(session.id);
  }
}
