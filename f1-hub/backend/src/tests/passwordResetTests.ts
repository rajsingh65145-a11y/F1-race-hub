import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import { createAppServer } from '../server.js';
import {
  resetAuthStoreAdapter,
  setAuthStoreAdapter,
  type AuthStoreAdapter,
  type StoredAuthSession,
  type StoredAuthUser,
} from '../services/authService.js';
import {
  buildPasswordResetOtpEmailHtml,
  buildPasswordResetOtpEmailText,
  resetEmailServiceAdapter,
  setEmailServiceAdapter,
  type PasswordResetEmailPayload,
} from '../services/emailService.js';
import {
  generateNumericOtp,
  hashOtp,
  resetPasswordResetStoreAdapter,
  setPasswordResetStoreAdapter,
  verifyOtpHash,
  type PasswordResetStoreAdapter,
  type StoredPasswordResetOtp,
  type StoredPasswordResetToken,
} from '../services/passwordResetService.js';
import { HttpError } from '../utils/httpError.js';

interface HttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  cookies: Record<string, string>;
  body: Record<string, unknown>;
}

function parseSetCookies(
  setCookieHeader: string[] | undefined
): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const line of setCookieHeader ?? []) {
    const firstPart = line.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      cookies[firstPart.slice(0, eqIdx).trim()] = firstPart
        .slice(eqIdx + 1)
        .trim();
    }
  }
  return cookies;
}

function sendReq(
  port: number,
  method: string,
  path: string,
  bodyOrOptions:
    | object
    | {
        body?: object;
        cookies?: Record<string, string>;
        headers?: Record<string, string>;
      } = {}
): Promise<HttpResult> {
  const isOptionsObj =
    'body' in bodyOrOptions ||
    'cookies' in bodyOrOptions ||
    'headers' in bodyOrOptions;
  const options = isOptionsObj
    ? (bodyOrOptions as {
        body?: object;
        cookies?: Record<string, string>;
        headers?: Record<string, string>;
      })
    : { body: bodyOrOptions };
  return new Promise((resolve, reject) => {
    const raw = options.body ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = { ...(options.headers ?? {}) };

    if (options.cookies && Object.keys(options.cookies).length > 0) {
      headers['Cookie'] = Object.entries(options.cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    }
    if (raw !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(raw, 'utf8'));
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            cookies: parseSetCookies(res.headers['set-cookie']),
            body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
          });
        });
      }
    );
    req.on('error', reject);
    if (raw !== undefined) {
      req.write(raw);
    }
    req.end();
  });
}

function createInMemoryStores() {
  const users: StoredAuthUser[] = [
    {
      id: 'admin-raj',
      username: 'Raj Singh',
      email: 'rajsingh65145@gmail.com',
      passwordHash: bcrypt.hashSync('OldAdminPass123!', 10),
      role: 'admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'member-1',
      username: 'Charles Leclerc',
      email: 'charles@f1hub.local',
      passwordHash: bcrypt.hashSync('Ferrari16!', 10),
      role: 'member',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const sessions: StoredAuthSession[] = [];
  const otps: StoredPasswordResetOtp[] = [];
  const tokens: StoredPasswordResetToken[] = [];
  const sentEmails: PasswordResetEmailPayload[] = [];

  const authStore: AuthStoreAdapter = {
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findUserById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async createMemberUser(input) {
      const now = new Date().toISOString();
      const user: StoredAuthUser = {
        id: randomUUID(),
        username: input.username,
        email: input.email,
        passwordHash: input.passwordHash,
        role: 'member',
        createdAt: now,
        updatedAt: now,
      };
      users.push(user);
      return user;
    },
    async createSession(input) {
      const session: StoredAuthSession = {
        id: randomUUID(),
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
      };
      sessions.push(session);
      return session;
    },
    async findSessionByRefreshHash(hash) {
      return sessions.find((s) => s.refreshTokenHash === hash) ?? null;
    },
    async revokeSessionById(id) {
      const s = sessions.find((item) => item.id === id);
      if (s && s.revokedAt === null) {
        s.revokedAt = new Date();
      }
    },
    async revokeAllUserSessions(userId) {
      const now = new Date();
      for (const s of sessions) {
        if (s.userId === userId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
    },
  };

  const resetStore: PasswordResetStoreAdapter = {
    async createOtpForEmail(input) {
      const user = users.find((u) => u.email === input.email);
      if (!user) {
        return null;
      }
      const now = new Date();
      for (const record of otps) {
        if (record.userId === user.id && record.usedAt === null) {
          record.usedAt = now;
        }
      }
      otps.push({
        id: randomUUID(),
        userId: user.id,
        otpHash: input.otpHash,
        expiresAt: input.expiresAt,
        attempts: 0,
        usedAt: null,
        createdAt: now,
      });
      return {
        id: user.id,
        username: user.username,
        email: user.email,
      };
    },

    async verifyOtpAndIssueResetToken(input) {
      const user = users.find((u) => u.email === input.email);
      if (!user) {
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          'Invalid or expired verification code.'
        );
      }

      const activeOtps = otps
        .filter((o) => o.userId === user.id && o.usedAt === null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const otpRecord = activeOtps[0];
      if (!otpRecord) {
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          'Invalid or expired verification code.'
        );
      }

      const now = new Date();
      if (otpRecord.expiresAt <= now) {
        otpRecord.usedAt = now;
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          'Invalid or expired verification code.'
        );
      }

      if (otpRecord.attempts >= input.maxAttempts) {
        otpRecord.usedAt = now;
        throw new HttpError(
          400,
          'OTP_ATTEMPTS_EXCEEDED',
          'Maximum verification attempts exceeded. Please request a new verification code.'
        );
      }

      if (!input.verifyOtpHash(otpRecord.otpHash)) {
        otpRecord.attempts += 1;
        if (otpRecord.attempts >= input.maxAttempts) {
          otpRecord.usedAt = now;
          throw new HttpError(
            400,
            'OTP_ATTEMPTS_EXCEEDED',
            'Maximum verification attempts exceeded. Please request a new verification code.'
          );
        }
        throw new HttpError(
          400,
          'INVALID_OR_EXPIRED_OTP',
          'Invalid or expired verification code.'
        );
      }

      otpRecord.usedAt = now;
      tokens.push({
        id: randomUUID(),
        userId: user.id,
        tokenHash: input.resetTokenHash,
        expiresAt: input.resetTokenExpiresAt,
        usedAt: null,
        createdAt: now,
      });
    },

    async resetPasswordWithTokenHash(input) {
      const now = new Date();
      const tokenRecord = tokens.find((t) => t.tokenHash === input.tokenHash);
      if (
        !tokenRecord ||
        tokenRecord.usedAt !== null ||
        tokenRecord.expiresAt <= now
      ) {
        throw new HttpError(
          400,
          'INVALID_RESET_TOKEN',
          'Invalid or expired reset authorization token.'
        );
      }

      tokenRecord.usedAt = now;

      const user = users.find((u) => u.id === tokenRecord.userId);
      if (!user) {
        throw new HttpError(
          400,
          'INVALID_RESET_TOKEN',
          'Invalid or expired reset authorization token.'
        );
      }
      user.passwordHash = input.passwordHash;
      user.updatedAt = now.toISOString();

      for (const o of otps) {
        if (o.userId === user.id && o.usedAt === null) {
          o.usedAt = now;
        }
      }
      for (const t of tokens) {
        if (t.userId === user.id && t.usedAt === null) {
          t.usedAt = now;
        }
      }
      for (const s of sessions) {
        if (s.userId === user.id && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
    },
  };

  return {
    users,
    sessions,
    otps,
    tokens,
    sentEmails,
    authStore,
    resetStore,
  };
}

async function runPasswordResetTests(): Promise<void> {
  process.env.DISABLE_FILE_LOGGING = 'true';

  // 1. Unit tests for OTP generation, hashing, verification, and email template
  for (let i = 0; i < 20; i++) {
    const otp = generateNumericOtp();
    assert.match(otp, /^\d{5}$/, `Generated OTP "${otp}" must be 5 digits`);
  }

  const sampleOtp = '48291';
  const hashed = hashOtp(sampleOtp);
  assert.ok(!hashed.includes(sampleOtp), 'OTP hash must not contain plain-text OTP');
  assert.equal(verifyOtpHash(sampleOtp, hashed), true);
  assert.equal(verifyOtpHash('00000', hashed), false);

  const html = buildPasswordResetOtpEmailHtml({
    to: 'driver@f1hub.local',
    username: 'Driver',
    otp: sampleOtp,
    expiresInMinutes: 5,
  });
  assert.ok(html.includes('F1 RACE HUB'));
  assert.ok(html.includes(sampleOtp));
  assert.ok(html.includes('5 minutes'));
  assert.ok(html.includes('Never share this verification code'));

  const text = buildPasswordResetOtpEmailText({
    to: 'driver@f1hub.local',
    username: 'Driver',
    otp: sampleOtp,
    expiresInMinutes: 5,
  });
  assert.ok(text.includes(sampleOtp));
  assert.ok(text.includes('5 minutes'));

  // 2. Integration tests via real Express server
  const stores = createInMemoryStores();
  setAuthStoreAdapter(stores.authStore);
  setPasswordResetStoreAdapter(stores.resetStore);
  setEmailServiceAdapter({
    async sendPasswordResetOtp(payload) {
      stores.sentEmails.push(payload);
    },
    async verifyConfiguration() {
      return true;
    },
  });

  const server = createAppServer();
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );
  const port = (server.address() as AddressInfo).port;

  try {
    // 2a. Unknown email returns generic 200 without sending email or creating OTP
    const unknownRes = await sendReq(port, 'POST', '/auth/forgot-password', {
      email: 'unknown@f1hub.local',
    });
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.body.success, true);
    assert.equal(stores.sentEmails.length, 0);
    assert.equal(stores.otps.length, 0);
    assert.equal(JSON.stringify(unknownRes.body).includes('otp'), false);

    // 2b. Member logs in first so we can verify session revocation later
    const memberLogin = await sendReq(port, 'POST', '/auth/login', {
      email: 'charles@f1hub.local',
      password: 'Ferrari16!',
    });
    assert.equal(memberLogin.status, 200);
    const memberCookies = memberLogin.cookies;
    assert.equal(stores.sessions.length, 1);

    // 2c. Member requests forgot password -> OTP generated, hashed, emailed
    const forgotMember = await sendReq(port, 'POST', '/auth/forgot-password', {
      email: 'charles@f1hub.local',
    });
    assert.equal(forgotMember.status, 200);
    assert.equal(stores.sentEmails.length, 1);
    const memberOtp = stores.sentEmails[0]!.otp;
    assert.match(memberOtp, /^\d{5}$/);
    assert.equal(JSON.stringify(forgotMember.body).includes(memberOtp), false);
    assert.ok(stores.otps[0]!.otpHash !== memberOtp);

    // 2d. Reset password without verified token (only email + otp) must fail
    const unverifiedReset = await sendReq(port, 'POST', '/auth/reset-password', {
      email: 'charles@f1hub.local',
      otp: memberOtp,
      newPassword: 'NewFerrariPassword16!',
    });
    assert.equal(unverifiedReset.status, 400);

    // 2e. Incorrect OTP increments attempts and fails
    const wrongOtp = memberOtp === '12345' ? '54321' : '12345';
    const wrongVerify = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      email: 'charles@f1hub.local',
      otp: wrongOtp,
    });
    assert.equal(wrongVerify.status, 400);
    assert.equal(stores.otps[0]!.attempts, 1);

    // 2f. Correct OTP returns resetToken and marks OTP used (single-use)
    const okVerify = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      email: 'charles@f1hub.local',
      otp: memberOtp,
    });
    assert.equal(okVerify.status, 200);
    const resetToken = (okVerify.body.data as { resetToken: string }).resetToken;
    assert.ok(typeof resetToken === 'string' && resetToken.length >= 32);
    assert.ok(stores.otps[0]!.usedAt !== null);

    // 2g. Reusing the same OTP must fail
    const reuseOtp = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      email: 'charles@f1hub.local',
      otp: memberOtp,
    });
    assert.equal(reuseOtp.status, 400);

    // 2h. Invalid / short password rejected
    const weakReset = await sendReq(port, 'POST', '/auth/reset-password', {
      resetToken,
      newPassword: 'short',
    });
    assert.equal(weakReset.status, 400);

    // 2i. Valid password reset succeeds, revokes all sessions, invalidates token
    const resetOk = await sendReq(port, 'POST', '/auth/reset-password', {
      resetToken,
      newPassword: 'NewFerrariPassword16!',
    });
    assert.equal(resetOk.status, 200);
    assert.equal(stores.sessions[0]!.revokedAt !== null, true);

    // 2j. Reusing resetToken must fail
    const reuseToken = await sendReq(port, 'POST', '/auth/reset-password', {
      resetToken,
      newPassword: 'AnotherPassword16!',
    });
    assert.equal(reuseToken.status, 400);

    // 2k. Old refresh session cannot refresh anymore
    const refreshAfterReset = await sendReq(port, 'POST', '/auth/refresh', {
      cookies: memberCookies,
      headers: { 'x-csrf-token': memberCookies['f1hub_csrf'] ?? '' },
    });
    assert.equal(refreshAfterReset.status, 401);

    // 2l. Old password fails, new password succeeds
    const oldPassLogin = await sendReq(port, 'POST', '/auth/login', {
      email: 'charles@f1hub.local',
      password: 'Ferrari16!',
    });
    assert.equal(oldPassLogin.status, 401);

    const newPassLogin = await sendReq(port, 'POST', '/auth/login', {
      email: 'charles@f1hub.local',
      password: 'NewFerrariPassword16!',
    });
    assert.equal(newPassLogin.status, 200);

    // 3. Expired OTP test
    await sendReq(port, 'POST', '/auth/forgot-password', {
      email: 'charles@f1hub.local',
    });
    const expiredOtp = stores.sentEmails[1]!.otp;
    const latestOtpRecord = stores.otps[stores.otps.length - 1]!;
    latestOtpRecord.expiresAt = new Date(Date.now() - 1000);

    const expiredVerify = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      email: 'charles@f1hub.local',
      otp: expiredOtp,
    });
    assert.equal(expiredVerify.status, 400);

    // 4. Admin account (rajsingh65145@gmail.com) flow + role preservation
    const adminForgot = await sendReq(port, 'POST', '/auth/forgot-password', {
      email: 'rajsingh65145@gmail.com',
    });
    assert.equal(adminForgot.status, 200);
    const adminOtp = stores.sentEmails[2]!.otp;

    const adminVerify = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      email: 'rajsingh65145@gmail.com',
      otp: adminOtp,
    });
    assert.equal(adminVerify.status, 200);
    const adminResetToken = (adminVerify.body.data as { resetToken: string })
      .resetToken;

    const adminReset = await sendReq(port, 'POST', '/auth/reset-password', {
      resetToken: adminResetToken,
      newPassword: 'NewAdminPassword99!',
    });
    assert.equal(adminReset.status, 200);

    const adminUser = stores.users.find(
      (u) => u.email === 'rajsingh65145@gmail.com'
    )!;
    assert.equal(adminUser.role, 'admin', 'Admin role must be preserved');

    const adminLogin = await sendReq(port, 'POST', '/auth/login', {
      email: 'rajsingh65145@gmail.com',
      password: 'NewAdminPassword99!',
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(
      (adminLogin.body.data as { role: string }).role,
      'admin',
      'Admin login after reset must preserve admin role'
    );

    // 5. Max attempts lockout test (5 incorrect attempts) using a dedicated IP
    const lockoutHeaders = { 'x-forwarded-for': '198.51.100.2' };
    await sendReq(port, 'POST', '/auth/forgot-password', {
      body: { email: 'charles@f1hub.local' },
      headers: lockoutHeaders,
    });
    const lockoutOtp = stores.sentEmails[3]!.otp;
    const badGuess = lockoutOtp === '11111' ? '22222' : '11111';
    for (let i = 0; i < 5; i++) {
      const attemptRes = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
        body: { email: 'charles@f1hub.local', otp: badGuess },
        headers: lockoutHeaders,
      });
      assert.equal(attemptRes.status, 400);
    }
    const lockedVerify = await sendReq(port, 'POST', '/auth/verify-reset-otp', {
      body: { email: 'charles@f1hub.local', otp: lockoutOtp },
      headers: lockoutHeaders,
    });
    assert.equal(lockedVerify.status, 400);

    // 6. Rate limiting on /auth/forgot-password (5/15m) & /auth/verify-reset-otp (10/15m)
    const rateLimitHeaders = { 'x-forwarded-for': '198.51.100.3' };
    for (let i = 0; i < 5; i++) {
      const allowedForgot = await sendReq(port, 'POST', '/auth/forgot-password', {
        body: { email: `rate${i}@f1hub.local` },
        headers: rateLimitHeaders,
      });
      assert.equal(allowedForgot.status, 200);
    }
    const rateLimitedForgot = await sendReq(
      port,
      'POST',
      '/auth/forgot-password',
      {
        body: { email: 'rate-blocked@f1hub.local' },
        headers: rateLimitHeaders,
      }
    );
    assert.equal(rateLimitedForgot.status, 429);
    assert.ok(Number(rateLimitedForgot.headers['retry-after']) >= 1);

    for (let i = 0; i < 10; i++) {
      const allowedVerify = await sendReq(
        port,
        'POST',
        '/auth/verify-reset-otp',
        {
          body: { email: 'nobody@f1hub.local', otp: '12345' },
          headers: rateLimitHeaders,
        }
      );
      assert.equal(allowedVerify.status, 400);
    }
    const eleventhVerify = await sendReq(
      port,
      'POST',
      '/auth/verify-reset-otp',
      {
        body: { email: 'nobody@f1hub.local', otp: '12345' },
        headers: rateLimitHeaders,
      }
    );
    assert.equal(eleventhVerify.status, 429);
    assert.ok(Number(eleventhVerify.headers['retry-after']) >= 1);

    console.log(
      'ALL PASSWORD RESET TESTS PASSED (OTP gen/hash, expiry, attempts, single-use, reset token, session revocation, admin role preservation, rate limiting)'
    );
  } finally {
    delete process.env.DISABLE_FILE_LOGGING;
    resetAuthStoreAdapter();
    resetPasswordResetStoreAdapter();
    resetEmailServiceAdapter();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runPasswordResetTests().catch((err) => {
  console.error('Password reset test suite failed:', err);
  process.exitCode = 1;
});
