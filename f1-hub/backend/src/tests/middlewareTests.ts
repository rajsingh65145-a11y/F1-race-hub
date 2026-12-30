import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createAppServer } from '../server.js';
import { signAccessToken } from '../services/authService.js';
import { resetUserRepository, setUserRepository } from '../services/userService.js';
import { createTestUserRepository } from './mockUserRepository.js';

interface TestResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: unknown;
}

function sendRequest(
  port: number,
  method: string,
  path: string,
  options: {
    headers?: Record<string, string>;
    body?: string;
  } = {}
): Promise<TestResponse> {
  return new Promise((resolve, reject) => {
    const reqHeaders: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = String(Buffer.byteLength(options.body, 'utf8'));
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: reqHeaders,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let body: unknown = null;
          if (raw) {
            try {
              body = JSON.parse(raw);
            } catch {
              body = raw;
            }
          }
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body,
          });
        });
      }
    );

    req.on('error', reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

async function runMiddlewareTests(): Promise<void> {
  const repo = createTestUserRepository();
  setUserRepository(repo);
  const adminToken = signAccessToken({
    id: 'test-user-1',
    username: 'race_engineer',
    email: 'engineer@f1hub.local',
    role: 'admin',
  });
  const authHeader = { Authorization: `Bearer ${adminToken}` };

  const prevEnv = process.env.NODE_ENV;
  const prevFrontend = process.env.FRONTEND_URL;
  const prevMaint = process.env.MAINTENANCE_MODE;
  const prevDisableLog = process.env.DISABLE_FILE_LOGGING;

  process.env.DISABLE_FILE_LOGGING = 'true';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.MAINTENANCE_MODE = 'false';

  const server = createAppServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  try {
    // 1. Request ID generation & propagation
    const health = await sendRequest(port, 'GET', '/health');
    assert.ok(health.status === 200 || health.status === 503);
    const reqId = health.headers['x-request-id'];
    assert.equal(typeof reqId, 'string');
    assert.ok((reqId as string).length >= 16, 'Expected generated UUID X-Request-ID');

    const customIdRes = await sendRequest(port, 'GET', '/health', {
      headers: { 'X-Request-ID': 'custom-trace-123' },
    });
    assert.equal(customIdRes.headers['x-request-id'], 'custom-trace-123');

    // 2. Security headers (Helmet)
    assert.equal(health.headers['x-content-type-options'], 'nosniff');
    assert.equal(health.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.equal(health.headers['x-powered-by'], undefined);

    // 3. API version header & /api/v1 alias
    assert.equal(health.headers['x-api-version'], '1');
    const v1Users = await sendRequest(port, 'GET', '/api/v1/users', {
      headers: authHeader,
    });
    assert.equal(v1Users.status, 200);
    assert.equal(v1Users.headers['x-api-version'], '1');

    // 4. CORS headers & OPTIONS preflight
    const corsRes = await sendRequest(port, 'GET', '/users', {
      headers: { ...authHeader, Origin: 'http://localhost:5173' },
    });
    assert.equal(corsRes.status, 200);
    assert.equal(corsRes.headers['access-control-allow-origin'], 'http://localhost:5173');

    const preflight = await sendRequest(port, 'OPTIONS', '/users', {
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, X-Request-ID',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], 'http://localhost:5173');

    // Disallowed origin in production
    process.env.NODE_ENV = 'production';
    const blockedCors = await sendRequest(port, 'GET', '/users', {
      headers: { ...authHeader, Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedCors.status, 403);
    assert.equal((blockedCors.body as { code: string }).code, 'CORS_FORBIDDEN');
    process.env.NODE_ENV = 'development';

    // 5. Maintenance mode enabled & disabled
    process.env.MAINTENANCE_MODE = 'true';
    const maintUsers = await sendRequest(port, 'GET', '/users', {
      headers: authHeader,
    });
    assert.equal(maintUsers.status, 503);
    assert.equal((maintUsers.body as { code: string }).code, 'SERVICE_UNAVAILABLE');

    const maintHealth = await sendRequest(port, 'GET', '/health');
    assert.ok(maintHealth.status === 200 || maintHealth.status === 503);

    process.env.MAINTENANCE_MODE = 'false';
    const recoveredUsers = await sendRequest(port, 'GET', '/users', {
      headers: authHeader,
    });
    assert.equal(recoveredUsers.status, 200);

    // 6. Content-Type validation
    const badContentType = await sendRequest(port, 'POST', '/users', {
      headers: { 'Content-Type': 'text/plain' },
      body: 'plain text body',
    });
    assert.equal(badContentType.status, 415);
    assert.equal(
      (badContentType.body as { code: string }).code,
      'UNSUPPORTED_MEDIA_TYPE'
    );

    // 7. Error responses include requestId
    const notFound = await sendRequest(port, 'GET', '/unknown-middleware-test');
    assert.equal(notFound.status, 404);
    assert.equal(typeof notFound.headers['x-request-id'], 'string');

    console.log(
      'ALL MIDDLEWARE TESTS PASSED (requestId, helmet, CORS, preflight, apiVersion, maintenance, content-type)'
    );
  } finally {
    resetUserRepository();
    process.env.NODE_ENV = prevEnv;
    process.env.FRONTEND_URL = prevFrontend;
    process.env.MAINTENANCE_MODE = prevMaint;
    process.env.DISABLE_FILE_LOGGING = prevDisableLog;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runMiddlewareTests().catch((err) => {
  console.error('Middleware test suite failed:', err);
  process.exitCode = 1;
});
