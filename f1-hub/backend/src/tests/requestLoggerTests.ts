import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { requestIdMiddleware } from '../middleware/requestId.js';
import {
  flushPendingLogs,
  requestLogger,
  resetLogSink,
  setLogSink,
  type HttpLogRecord,
} from '../middleware/requestLogger.js';

function sendTestReq(
  port: number,
  method: string,
  reqPath: string,
  headers: Record<string, string> = {}
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runRequestLoggerTests(): Promise<void> {
  const prevEnv = process.env.NODE_ENV;
  const prevDisable = process.env.DISABLE_FILE_LOGGING;
  const prevLogFile = process.env.REQUEST_LOG_FILE;

  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'f1hub-logs-'));
  const tempLogFile = path.join(tempDir, 'requests.jsonl');

  const captured: Array<{ record: HttpLogRecord; line: string }> = [];

  const app = express();
  app.use(requestIdMiddleware);
  app.use(requestLogger);
  app.get('/ping', async (_req, res) => {
    await new Promise((r) => setTimeout(r, 25));
    res.status(200).json({ ok: true });
  });
  app.get('/fail', (_req, res) => {
    res.status(500).json({ error: 'boom' });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );
  const { port } = server.address() as AddressInfo;

  try {
    // 1. Expected fields, duration, requestId, and sensitive query/header redaction
    process.env.NODE_ENV = 'development';
    process.env.DISABLE_FILE_LOGGING = 'false';
    process.env.REQUEST_LOG_FILE = tempLogFile;

    setLogSink((record, line) => {
      captured.push({ record, line });
    });

    const s1 = await sendTestReq(
      port,
      'GET',
      '/ping?token=secret123&password=abc&season=2026',
      {
        Authorization: 'Bearer super-secret-jwt',
        Cookie: 'f1hub_access=secretcookie',
        'X-CSRF-Token': 'secret-csrf',
        'User-Agent': 'LoggerTest/1.0',
      }
    );
    assert.equal(s1, 200);
    assert.equal(captured.length, 1);

    const first = captured[0].record;
    assert.ok(first.timestamp);
    assert.ok(first.requestId);
    assert.equal(first.level, 'info');
    assert.equal(first.method, 'GET');
    assert.equal(first.path, '/ping');
    assert.equal(first.statusCode, 200);
    assert.ok(first.durationMs >= 15, `Expected duration >= 15ms, got ${first.durationMs}`);
    assert.ok(first.query?.includes('token=%5BREDACTED%5D'));
    assert.ok(first.query?.includes('password=%5BREDACTED%5D'));
    assert.ok(first.query?.includes('season=2026'));
    assert.ok(!captured[0].line.includes('super-secret-jwt'));
    assert.ok(!captured[0].line.includes('secretcookie'));
    assert.ok(!captured[0].line.includes('secret-csrf'));
    assert.ok(!captured[0].line.includes('secret123'));

    // 2. Multiple requests append JSONL lines without overwriting previous logs
    const s2 = await sendTestReq(port, 'GET', '/fail');
    assert.equal(s2, 500);
    assert.equal(captured[1].record.level, 'error');

    await flushPendingLogs();
    const fileContent = await readFile(tempLogFile, 'utf8');
    const lines = fileContent.trim().split('\n');
    assert.equal(lines.length, 2);
    assert.equal((JSON.parse(lines[0]) as HttpLogRecord).path, '/ping');
    assert.equal((JSON.parse(lines[1]) as HttpLogRecord).path, '/fail');

    // 3. Logging sink failure does not crash the server
    setLogSink(() => {
      throw new Error('Simulated sink crash');
    });
    const s3 = await sendTestReq(port, 'GET', '/ping');
    assert.equal(s3, 200);

    // 4. Production mode does NOT require writable filesystem
    setLogSink(null);
    process.env.NODE_ENV = 'production';
    process.env.REQUEST_LOG_FILE = path.join(tempDir, 'nonexistent-ro-dir', 'x.jsonl');
    const s4 = await sendTestReq(port, 'GET', '/ping');
    assert.equal(s4, 200);
    await flushPendingLogs();

    console.log(
      'ALL REQUEST LOGGER TESTS PASSED (JSONL, append-only, redaction, duration, error resilience, prod stdout)'
    );
  } finally {
    resetLogSink();
    process.env.NODE_ENV = prevEnv;
    process.env.DISABLE_FILE_LOGGING = prevDisable;
    process.env.REQUEST_LOG_FILE = prevLogFile;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

runRequestLoggerTests().catch((err) => {
  console.error('Request logger test suite failed:', err);
  process.exitCode = 1;
});
