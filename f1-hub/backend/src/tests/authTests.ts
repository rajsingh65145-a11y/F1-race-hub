import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../config/env.js';
import { createAppServer } from '../server.js';
import {
  resetAuthStoreAdapter,
  setAuthStoreAdapter,
  type AuthStoreAdapter,
  type StoredAuthSession,
  type StoredAuthUser,
} from '../services/authService.js';
import {
  resetUserRepository,
  setUserRepository,
  type UserRepository,
} from '../services/userService.js';

interface HttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  cookies: Record<string, string>;
  rawCookies: Record<string, string>;
  body: Record<string, unknown>;
}

function parseSetCookies(setCookieHeader: string[] | undefined): {
  cookies: Record<string, string>;
  rawCookies: Record<string, string>;
} {
  const cookies: Record<string, string> = {};
  const rawCookies: Record<string, string> = {};
  for (const line of setCookieHeader ?? []) {
    const firstPart = line.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      cookies[name] = val;
      rawCookies[name] = line;
    }
  }
  return { cookies, rawCookies };
}

function assertCookieAttributes(
  rawCookie: string | undefined,
  expected: {
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Lax' | 'None';
    path?: string;
    cleared?: boolean;
  }
): void {
  assert.ok(rawCookie, 'Expected Set-Cookie header to be present');
  const parts = rawCookie.split(';').map((part) => part.trim());
  const lowerParts = parts.map((part) => part.toLowerCase());

  assert.equal(lowerParts.includes('httponly'), expected.httpOnly);
  assert.equal(lowerParts.includes('secure'), expected.secure);
  assert.ok(
    lowerParts.includes(`samesite=${expected.sameSite.toLowerCase()}`),
    `Expected SameSite=${expected.sameSite} in "${rawCookie}"`
  );
  assert.ok(
    lowerParts.includes(`path=${(expected.path ?? '/').toLowerCase()}`),
    `Expected Path=${expected.path ?? '/'} in "${rawCookie}"`
  );

  if (expected.cleared) {
    const [nameValue] = parts;
    const eqIdx = nameValue.indexOf('=');
    const val = eqIdx >= 0 ? nameValue.slice(eqIdx + 1) : '';
    assert.equal(val, '');
    assert.ok(
      lowerParts.some((part) => part.startsWith('expires=thu, 01 jan 1970')),
      `Expected expired cookie in "${rawCookie}"`
    );
  }
}

function sendReq(
  port: number,
  method: string,
  path: string,
  options: {
    body?: object;
    cookies?: Record<string, string>;
    headers?: Record<string, string>;
  } = {}
): Promise<HttpResult> {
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
          const parsedCookies = parseSetCookies(res.headers['set-cookie']);
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            cookies: parsedCookies.cookies,
            rawCookies: parsedCookies.rawCookies,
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

function createInMemoryAuthAndUserStores(): {
  authStore: AuthStoreAdapter;
  userRepo: UserRepository;
  users: StoredAuthUser[];
  sessions: StoredAuthSession[];
} {
  const users: StoredAuthUser[] = [
    {
      id: 'admin-1',
      username: 'fia_admin',
      email: 'admin@f1hub.local',
      passwordHash: bcrypt.hashSync('AdminPass123!', 10),
      role: 'admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'legacy-1',
      username: 'legacy_user',
      email: 'legacy@f1hub.local',
      passwordHash: null,
      role: 'viewer',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const sessions: StoredAuthSession[] = [];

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
      if (s) s.revokedAt = new Date();
    },
    async revokeAllUserSessions(userId) {
      for (const s of sessions) {
        if (s.userId === userId && s.revokedAt === null) {
          s.revokedAt = new Date();
        }
      }
    },
  };

  const userRepo: UserRepository = {
    async findMany(filters) {
      let list = users.map(({ passwordHash: _p, ...safe }) => safe);
      if (filters.role) list = list.filter((u) => u.role === filters.role);
      if (filters.limit !== undefined) list = list.slice(0, filters.limit);
      return list;
    },
    async findById(id) {
      const u = users.find((item) => item.id === id);
      if (!u) return null;
      const { passwordHash: _p, ...safe } = u;
      return safe;
    },
    async create(input) {
      const now = new Date().toISOString();
      const u: StoredAuthUser = {
        id: randomUUID(),
        username: input.username,
        email: input.email,
        passwordHash: null,
        role: input.role,
        favouriteDriver: input.favouriteDriver,
        favouriteTeam: input.favouriteTeam,
        createdAt: now,
        updatedAt: now,
      };
      users.push(u);
      const { passwordHash: _p, ...safe } = u;
      return safe;
    },
    async replace(id, input) {
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      const existing = users[idx];
      users[idx] = {
        ...existing,
        username: input.username,
        email: input.email,
        role: input.role,
        favouriteDriver: input.favouriteDriver,
        favouriteTeam: input.favouriteTeam,
        updatedAt: new Date().toISOString(),
      };
      const { passwordHash: _p, ...safe } = users[idx];
      return safe;
    },
    async patch(id, input) {
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      users[idx] = {
        ...users[idx],
        ...input,
        updatedAt: new Date().toISOString(),
      };
      const { passwordHash: _p, ...safe } = users[idx];
      return safe;
    },
    async delete(id) {
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return false;
      users.splice(idx, 1);
      return true;
    },
  };

  return { authStore, userRepo, users, sessions };
}

async function runAuthTests(): Promise<void> {
  process.env.DISABLE_FILE_LOGGING = 'true';
  const { authStore, userRepo, users, sessions } = createInMemoryAuthAndUserStores();
  setAuthStoreAdapter(authStore);
  setUserRepository(userRepo);

  const server = createAppServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  try {
    // 1. Privilege escalation on registration blocked
    const escReg = await sendReq(port, 'POST', '/auth/register', {
      body: {
        name: 'Hacker',
        email: 'hacker@f1hub.local',
        password: 'Password123!',
        role: 'admin',
      },
    });
    assert.equal(escReg.status, 403);
    assert.equal(escReg.body.code, 'PRIVILEGE_ESCALATION_FORBIDDEN');

    // 2. Successful registration -> 201, member role, hashed password, HttpOnly cookies
    const reg = await sendReq(port, 'POST', '/auth/register', {
      body: {
        name: 'Lando Norris',
        email: 'lando@f1hub.local',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(reg.status, 201);
    const regUser = reg.body.data as Record<string, unknown>;
    assert.equal(regUser.role, 'member');
    assert.equal(regUser.passwordHash, undefined);
    assert.ok(reg.cookies.f1hub_access);
    assert.ok(reg.cookies.f1hub_refresh);
    assert.ok(reg.cookies.f1hub_csrf);
    assertCookieAttributes(reg.rawCookies.f1hub_access, {
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });
    assertCookieAttributes(reg.rawCookies.f1hub_refresh, {
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });
    assertCookieAttributes(reg.rawCookies.f1hub_csrf, {
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    });

    const storedLando = users.find((u) => u.email === 'lando@f1hub.local');
    assert.ok(storedLando && storedLando.passwordHash);
    assert.notEqual(storedLando.passwordHash, 'StrongPassword123!');
    assert.equal(
      await bcrypt.compare('StrongPassword123!', storedLando.passwordHash!),
      true
    );
    assert.equal(sessions.length, 1);
    assert.notEqual(sessions[0].refreshTokenHash, reg.cookies.f1hub_refresh);

    // 3. Duplicate email registration -> 409
    const dupReg = await sendReq(port, 'POST', '/auth/register', {
      body: {
        name: 'Duplicate',
        email: 'lando@f1hub.local',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(dupReg.status, 409);

    // 4. GET /auth/me with cookie vs missing auth
    const unauthMe = await sendReq(port, 'GET', '/auth/me');
    assert.equal(unauthMe.status, 401);

    const me = await sendReq(port, 'GET', '/auth/me', {
      cookies: { f1hub_access: reg.cookies.f1hub_access },
    });
    assert.equal(me.status, 200);
    assert.equal((me.body.data as { email: string }).email, 'lando@f1hub.local');

    // 5. Expired access token -> 401 TOKEN_EXPIRED
    const expiredToken = jwt.sign(
      { sub: storedLando.id, email: storedLando.email, role: 'member', username: 'Lando' },
      getEnvConfig().jwtAccessSecret,
      { expiresIn: -10 }
    );
    const expiredRes = await sendReq(port, 'GET', '/auth/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredRes.body.code, 'TOKEN_EXPIRED');

    // 6. Incorrect password & legacy user without password
    const badLogin = await sendReq(port, 'POST', '/auth/login', {
      body: {
        email: 'lando@f1hub.local',
        password: 'WrongPassword!',
      },
    });
    assert.equal(badLogin.status, 401);

    const legacyLogin = await sendReq(port, 'POST', '/auth/login', {
      body: {
        email: 'legacy@f1hub.local',
        password: 'AnyPassword123!',
      },
    });
    assert.equal(legacyLogin.status, 403);
    assert.equal(legacyLogin.body.code, 'PASSWORD_SETUP_REQUIRED');

    // 7. CSRF protection on cookie-authenticated mutations
    const noCsrfRefresh = await sendReq(port, 'POST', '/auth/refresh', {
      cookies: {
        f1hub_refresh: reg.cookies.f1hub_refresh,
        f1hub_csrf: reg.cookies.f1hub_csrf,
      },
    });
    assert.equal(noCsrfRefresh.status, 403);
    assert.equal(noCsrfRefresh.body.code, 'CSRF_INVALID');

    // 8. Refresh-token rotation
    const rotated = await sendReq(port, 'POST', '/auth/refresh', {
      cookies: {
        f1hub_refresh: reg.cookies.f1hub_refresh,
        f1hub_csrf: reg.cookies.f1hub_csrf,
      },
      headers: { 'X-CSRF-Token': reg.cookies.f1hub_csrf },
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.cookies.f1hub_refresh);
    assert.notEqual(rotated.cookies.f1hub_refresh, reg.cookies.f1hub_refresh);

    // 9. Reuse of revoked refresh token revokes all user sessions
    const reuseRes = await sendReq(port, 'POST', '/auth/refresh', {
      cookies: {
        f1hub_refresh: reg.cookies.f1hub_refresh,
        f1hub_csrf: rotated.cookies.f1hub_csrf,
      },
      headers: { 'X-CSRF-Token': rotated.cookies.f1hub_csrf },
    });
    assert.equal(reuseRes.status, 401);
    assert.equal(reuseRes.body.code, 'SESSION_REVOKED');

    // 10. Login again & logout revokes session
    const landoLogin = await sendReq(port, 'POST', '/auth/login', {
      body: {
        email: 'lando@f1hub.local',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(landoLogin.status, 200);

    const logoutRes = await sendReq(port, 'POST', '/auth/logout', {
      cookies: {
        f1hub_access: landoLogin.cookies.f1hub_access,
        f1hub_refresh: landoLogin.cookies.f1hub_refresh,
        f1hub_csrf: landoLogin.cookies.f1hub_csrf,
      },
      headers: { 'X-CSRF-Token': landoLogin.cookies.f1hub_csrf },
    });
    assert.equal(logoutRes.status, 200);
    assertCookieAttributes(logoutRes.rawCookies.f1hub_access, {
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
      cleared: true,
    });
    assertCookieAttributes(logoutRes.rawCookies.f1hub_refresh, {
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
      cleared: true,
    });
    assertCookieAttributes(logoutRes.rawCookies.f1hub_csrf, {
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
      cleared: true,
    });

    const refreshAfterLogout = await sendReq(port, 'POST', '/auth/refresh', {
      cookies: {
        f1hub_refresh: landoLogin.cookies.f1hub_refresh,
        f1hub_csrf: 'dummy',
      },
      headers: { 'X-CSRF-Token': 'dummy' },
    });
    assert.equal(refreshAfterLogout.status, 401);

    // 11. Authorization: member restrictions vs admin access & privilege escalation
    const memberLogin = await sendReq(port, 'POST', '/auth/login', {
      body: {
        email: 'lando@f1hub.local',
        password: 'StrongPassword123!',
      },
    });
    const memberCookies = {
      f1hub_access: memberLogin.cookies.f1hub_access,
      f1hub_csrf: memberLogin.cookies.f1hub_csrf,
    };

    const memberListUsers = await sendReq(port, 'GET', '/users', {
      cookies: memberCookies,
    });
    assert.equal(memberListUsers.status, 403);

    const memberDeleteOther = await sendReq(port, 'DELETE', '/users/legacy-1', {
      cookies: memberCookies,
      headers: { 'X-CSRF-Token': memberCookies.f1hub_csrf },
    });
    assert.equal(memberDeleteOther.status, 403);

    const memberEditOther = await sendReq(port, 'PATCH', '/users/legacy-1', {
      cookies: memberCookies,
      headers: { 'X-CSRF-Token': memberCookies.f1hub_csrf },
      body: { favouriteDriver: 'verstappen' },
    });
    assert.equal(memberEditOther.status, 403);

    const memberEscalateSelf = await sendReq(
      port,
      'PATCH',
      `/users/${storedLando.id}`,
      {
        cookies: memberCookies,
        headers: { 'X-CSRF-Token': memberCookies.f1hub_csrf },
        body: { role: 'admin' },
      }
    );
    assert.equal(memberEscalateSelf.status, 403);
    assert.equal(memberEscalateSelf.body.code, 'PRIVILEGE_ESCALATION_FORBIDDEN');

    const memberSelfPatch = await sendReq(
      port,
      'PATCH',
      `/users/${storedLando.id}`,
      {
        cookies: memberCookies,
        headers: { 'X-CSRF-Token': memberCookies.f1hub_csrf },
        body: { favouriteDriver: 'norris' },
      }
    );
    assert.equal(memberSelfPatch.status, 200);

    // 12. Admin access succeeds
    const adminLogin = await sendReq(port, 'POST', '/auth/login', {
      body: {
        email: 'admin@f1hub.local',
        password: 'AdminPass123!',
      },
    });
    assert.equal(adminLogin.status, 200);

    const adminList = await sendReq(port, 'GET', '/users', {
      cookies: { f1hub_access: adminLogin.cookies.f1hub_access },
    });
    assert.equal(adminList.status, 200);

    const adminDelete = await sendReq(port, 'DELETE', `/users/${storedLando.id}`, {
      cookies: {
        f1hub_access: adminLogin.cookies.f1hub_access,
        f1hub_csrf: adminLogin.cookies.f1hub_csrf,
      },
      headers: { 'X-CSRF-Token': adminLogin.cookies.f1hub_csrf },
    });
    assert.equal(adminDelete.status, 204);

    // 13. Production cross-site cookie configuration (SameSite=None; Secure; matching clearCookie)
    const prevNodeEnv = process.env.NODE_ENV;
    const prevAccessSecret = process.env.JWT_ACCESS_SECRET;
    const prevRefreshSecret = process.env.JWT_REFRESH_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.JWT_ACCESS_SECRET = 'prod-test-access-secret-at-least-32-chars!';
    process.env.JWT_REFRESH_SECRET = 'prod-test-refresh-secret-at-least-32-chars!';

    try {
      const prodCsrf = await sendReq(port, 'GET', '/auth/csrf');
      assert.equal(prodCsrf.status, 200);
      assertCookieAttributes(prodCsrf.rawCookies.f1hub_csrf, {
        httpOnly: false,
        secure: true,
        sameSite: 'None',
      });

      const prodLogin = await sendReq(port, 'POST', '/auth/login', {
        body: {
          email: 'admin@f1hub.local',
          password: 'AdminPass123!',
        },
      });
      assert.equal(prodLogin.status, 200);
      assertCookieAttributes(prodLogin.rawCookies.f1hub_access, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      assertCookieAttributes(prodLogin.rawCookies.f1hub_refresh, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      assertCookieAttributes(prodLogin.rawCookies.f1hub_csrf, {
        httpOnly: false,
        secure: true,
        sameSite: 'None',
      });

      const prodRefresh = await sendReq(port, 'POST', '/auth/refresh', {
        cookies: {
          f1hub_refresh: prodLogin.cookies.f1hub_refresh,
          f1hub_csrf: prodLogin.cookies.f1hub_csrf,
        },
        headers: { 'X-CSRF-Token': prodLogin.cookies.f1hub_csrf },
      });
      assert.equal(prodRefresh.status, 200);
      assertCookieAttributes(prodRefresh.rawCookies.f1hub_access, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      assertCookieAttributes(prodRefresh.rawCookies.f1hub_refresh, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      assertCookieAttributes(prodRefresh.rawCookies.f1hub_csrf, {
        httpOnly: false,
        secure: true,
        sameSite: 'None',
      });

      const prodLogout = await sendReq(port, 'POST', '/auth/logout', {
        cookies: {
          f1hub_access: prodRefresh.cookies.f1hub_access,
          f1hub_refresh: prodRefresh.cookies.f1hub_refresh,
          f1hub_csrf: prodRefresh.cookies.f1hub_csrf,
        },
        headers: { 'X-CSRF-Token': prodRefresh.cookies.f1hub_csrf },
      });
      assert.equal(prodLogout.status, 200);
      assertCookieAttributes(prodLogout.rawCookies.f1hub_access, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
        cleared: true,
      });
      assertCookieAttributes(prodLogout.rawCookies.f1hub_refresh, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
        cleared: true,
      });
      assertCookieAttributes(prodLogout.rawCookies.f1hub_csrf, {
        httpOnly: false,
        secure: true,
        sameSite: 'None',
        cleared: true,
      });
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;

      if (prevAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
      else process.env.JWT_ACCESS_SECRET = prevAccessSecret;

      if (prevRefreshSecret === undefined) delete process.env.JWT_REFRESH_SECRET;
      else process.env.JWT_REFRESH_SECRET = prevRefreshSecret;
    }

    console.log(
      'ALL AUTH & AUTHORIZATION TESTS PASSED (register, login, cookies, CSRF, rotation, revocation, RBAC, escalation)'
    );
  } finally {
    resetAuthStoreAdapter();
    resetUserRepository();
    delete process.env.DISABLE_FILE_LOGGING;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runAuthTests().catch((err) => {
  console.error('Auth test suite failed:', err);
  process.exitCode = 1;
});
