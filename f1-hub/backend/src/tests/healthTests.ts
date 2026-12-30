import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createAppServer } from '../server.js';
import {
  resetHealthDependencies,
  setHealthDependencies,
} from '../services/healthService.js';

function getHealth(port: number): Promise<{
  status: number;
  raw: string;
  body: {
    success: boolean;
    status: string;
    dependencies: {
      postgresql: string;
      mongodb: string;
    };
    uptime: number;
    timestamp: string;
  };
}> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: '/health', method: 'GET' },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            raw,
            body: JSON.parse(raw),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runHealthTests(): Promise<void> {
  process.env.DISABLE_FILE_LOGGING = 'true';
  const server = createAppServer();
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );
  const { port } = server.address() as AddressInfo;

  try {
    // 1. PostgreSQL connected + MongoDB connected -> 200 healthy
    setHealthDependencies({
      checkPostgres: async () => 'connected',
      checkMongo: async () => 'connected',
    });
    const healthy = await getHealth(port);
    assert.equal(healthy.status, 200);
    assert.equal(healthy.body.success, true);
    assert.equal(healthy.body.status, 'healthy');
    assert.deepEqual(healthy.body.dependencies, {
      postgresql: 'connected',
      mongodb: 'connected',
    });
    assert.equal(typeof healthy.body.uptime, 'number');
    assert.ok(!Number.isNaN(Date.parse(healthy.body.timestamp)));

    // 2. PostgreSQL connected + MongoDB disconnected -> 200 degraded
    setHealthDependencies({
      checkPostgres: async () => 'connected',
      checkMongo: async () => 'disconnected',
    });
    const degraded = await getHealth(port);
    assert.equal(degraded.status, 200);
    assert.equal(degraded.body.success, true);
    assert.equal(degraded.body.status, 'degraded');
    assert.deepEqual(degraded.body.dependencies, {
      postgresql: 'connected',
      mongodb: 'disconnected',
    });

    // 3. PostgreSQL disconnected -> 503 unhealthy
    setHealthDependencies({
      checkPostgres: async () => 'disconnected',
      checkMongo: async () => 'connected',
    });
    const unhealthy = await getHealth(port);
    assert.equal(unhealthy.status, 503);
    assert.equal(unhealthy.body.success, false);
    assert.equal(unhealthy.body.status, 'unhealthy');
    assert.deepEqual(unhealthy.body.dependencies, {
      postgresql: 'disconnected',
      mongodb: 'connected',
    });

    // 4. PostgreSQL timeout -> 503 unhealthy within timeout
    setHealthDependencies({
      checkPostgres: () => new Promise(() => {}), // never resolves
      checkMongo: async () => 'connected',
      timeoutMs: 80,
    });
    const pgTimeout = await getHealth(port);
    assert.equal(pgTimeout.status, 503);
    assert.equal(pgTimeout.body.status, 'unhealthy');
    assert.equal(pgTimeout.body.dependencies.postgresql, 'disconnected');

    // 5. MongoDB timeout -> 200 degraded within timeout
    setHealthDependencies({
      checkPostgres: async () => 'connected',
      checkMongo: () => new Promise(() => {}), // never resolves
      timeoutMs: 80,
    });
    const mongoTimeout = await getHealth(port);
    assert.equal(mongoTimeout.status, 200);
    assert.equal(mongoTimeout.body.status, 'degraded');
    assert.equal(mongoTimeout.body.dependencies.mongodb, 'disconnected');

    // 6. Sensitive connection strings/credentials never exposed
    assert.ok(!healthy.raw.includes('postgresql://'));
    assert.ok(!healthy.raw.includes('mongodb://'));
    assert.ok(!healthy.raw.includes('DATABASE_URL'));
    assert.ok(!healthy.raw.includes('MONGODB_URI'));

    console.log(
      'ALL HEALTH CHECK TESTS PASSED (healthy 200, degraded 200, unhealthy 503, timeouts, unauthenticated, no secrets)'
    );
  } finally {
    resetHealthDependencies();
    delete process.env.DISABLE_FILE_LOGGING;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runHealthTests().catch((err) => {
  console.error('Health test suite failed:', err);
  process.exitCode = 1;
});
