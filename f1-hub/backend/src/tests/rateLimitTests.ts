import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { createAppServer } from '../server.js';

function sendReq(
  port: number,
  method: string,
  path: string,
  body?: object
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Record<string, unknown>;
}> {
  return new Promise((resolve, reject) => {
    const raw = body ? JSON.stringify(body) : undefined;
    const headers: Record<string, string> = {};
    if (raw) {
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
            body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
          });
        });
      }
    );
    req.on('error', reject);
    if (raw) req.write(raw);
    req.end();
  });
}

async function runRateLimitTests(): Promise<void> {
  process.env.DISABLE_FILE_LOGGING = 'true';

  // 1. Test createRateLimiter directly (below limit -> 200, exceeding -> 429 + headers)
  const miniApp = express();
  miniApp.use(
    '/limited',
    createRateLimiter({ windowMs: 60_000, limit: 2 })
  );
  miniApp.get('/limited', (_req, res) => {
    res.status(200).json({ success: true });
  });

  const miniServer = http.createServer(miniApp);
  await new Promise<void>((resolve) =>
    miniServer.listen(0, '127.0.0.1', () => resolve())
  );
  const miniPort = (miniServer.address() as AddressInfo).port;

  try {
    const r1 = await sendReq(miniPort, 'GET', '/limited');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['ratelimit-limit'], '2');
    assert.equal(r1.headers['ratelimit-remaining'], '1');
    assert.equal(r1.headers['x-ratelimit-limit'], undefined, 'Legacy headers must be disabled');

    const r2 = await sendReq(miniPort, 'GET', '/limited');
    assert.equal(r2.status, 200);
    assert.equal(r2.headers['ratelimit-remaining'], '0');

    const r3 = await sendReq(miniPort, 'GET', '/limited');
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers['retry-after']) >= 1);
    assert.deepEqual(r3.body, {
      success: false,
      message: 'Too many requests. Please try again later.',
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
      },
    });
  } finally {
    await new Promise<void>((resolve) => miniServer.close(() => resolve()));
  }

  // 2. Test real app server: registration limit (5/hr), login limit (10/15m), health unlimited
  const appServer = createAppServer();
  await new Promise<void>((resolve) =>
    appServer.listen(0, '127.0.0.1', () => resolve())
  );
  const appPort = (appServer.address() as AddressInfo).port;

  try {
    // Health check has no rate-limit headers and remains accessible
    const health = await sendReq(appPort, 'GET', '/health');
    assert.ok(health.status === 200 || health.status === 503);
    assert.equal(health.headers['ratelimit-limit'], undefined);

    // Registration limit = 5 per hour (varying payload cannot bypass IP limit)
    for (let i = 0; i < 5; i++) {
      const reg = await sendReq(appPort, 'POST', '/auth/register', {
        name: 'X', // fails validation (400), still counts against IP limit
        email: `user${i}@example.com`,
        password: 'short',
      });
      assert.notEqual(reg.status, 429);
      assert.equal(reg.headers['ratelimit-limit'], '5');
    }
    const regBlocked = await sendReq(appPort, 'POST', '/auth/register', {
      name: 'X',
      email: 'other@example.com',
      password: 'short',
    });
    assert.equal(regBlocked.status, 429);
    assert.deepEqual(regBlocked.body, {
      success: false,
      message: 'Too many requests. Please try again later.',
      error: { code: 'RATE_LIMIT_EXCEEDED' },
    });

    // Login has its own separate limit = 10 per 15 min
    for (let i = 0; i < 10; i++) {
      const login = await sendReq(appPort, 'POST', '/auth/login', {
        email: `bad${i}`,
        password: '',
      });
      assert.notEqual(login.status, 429);
      assert.equal(login.headers['ratelimit-limit'], '10');
    }
    const loginBlocked = await sendReq(appPort, 'POST', '/auth/login', {
      email: 'another@example.com',
      password: 'Password123!',
    });
    assert.equal(loginBlocked.status, 429);
    assert.ok(Number(loginBlocked.headers['retry-after']) >= 1);

    // Health check still responds without 429 even after auth routes are rate-limited
    const healthAfter = await sendReq(appPort, 'GET', '/health');
    assert.ok(healthAfter.status === 200 || healthAfter.status === 503);

    console.log(
      'ALL RATE LIMIT TESTS PASSED (general, login 10/15m, register 5/hr, headers, Retry-After, health)'
    );
  } finally {
    delete process.env.DISABLE_FILE_LOGGING;
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
  }
}

runRateLimitTests().catch((err) => {
  console.error('Rate limit test suite failed:', err);
  process.exitCode = 1;
});
