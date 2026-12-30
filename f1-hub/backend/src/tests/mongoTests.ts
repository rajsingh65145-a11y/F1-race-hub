import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import {
  checkMongoHealth,
  connectMongo,
  disconnectMongo,
} from '../config/mongo.js';
import { createAppServer } from '../server.js';
import {
  createUserFromPayload,
  deleteUser,
  resetUserRepository,
  setUserRepository,
} from '../services/userService.js';
import { createTestUserRepository } from './mockUserRepository.js';

function getHealth(port: number): Promise<{
  status: number;
  body: {
    success: boolean;
    status: string;
    dependencies: { postgresql: string; mongodb: string };
  };
}> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: '/health', method: 'GET' },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runMongoTests(): Promise<void> {
  const prevUri = process.env.MONGODB_URI;
  const origConnect = mongoose.connect;
  const origDisconnect = mongoose.disconnect;

  try {
    // 1. Missing MONGODB_URI -> not_configured, connectMongo returns false
    delete process.env.MONGODB_URI;
    assert.equal(await connectMongo(), false);
    assert.deepEqual(await checkMongoHealth(), { status: 'not_configured' });

    // 2. Invalid MONGODB_URI -> throws validation error, health is unavailable
    process.env.MONGODB_URI = 'http://invalid-uri';
    await assert.rejects(() => connectMongo(), /Invalid MONGODB_URI format/);
    assert.deepEqual(await checkMongoHealth(), { status: 'unavailable' });

    // 3. Mocked connect/disconnect lifecycle (no live MongoDB server required)
    process.env.MONGODB_URI = 'mongodb://localhost:27017/f1_hub_test';
    let connectCalls = 0;
    let disconnectCalls = 0;

    (mongoose as unknown as { connect: typeof mongoose.connect }).connect = (async () => {
      connectCalls += 1;
      return mongoose;
    }) as unknown as typeof mongoose.connect;

    (mongoose as unknown as { disconnect: typeof mongoose.disconnect }).disconnect = (async () => {
      disconnectCalls += 1;
    }) as unknown as typeof mongoose.disconnect;

    assert.equal(await connectMongo(), true);
    assert.equal(connectCalls, 1);

    // When readyState === 0 (not connected in mock), disconnectMongo is a no-op
    await disconnectMongo();
    assert.equal(disconnectCalls, 0);

    // 4. Health endpoint includes both database and mongodb status
    const server = createAppServer();
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;

    try {
      delete process.env.MONGODB_URI;
      const healthNotConfigured = await getHealth(port);
      assert.ok(
        healthNotConfigured.status === 200 || healthNotConfigured.status === 503
      );
      assert.equal(healthNotConfigured.body.dependencies.mongodb, 'disconnected');

      // 5. User CRUD remains independent when MongoDB is unavailable
      const repo = createTestUserRepository();
      setUserRepository(repo);
      const user = await createUserFromPayload({
        username: 'pg_independent',
        email: 'pg-independent@f1hub.local',
      });
      assert.equal(user.username, 'pg_independent');
      await deleteUser(user.id);
    } finally {
      resetUserRepository();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    console.log(
      'ALL MONGO LIFECYCLE TESTS PASSED (config, unavailable, health, disconnect, independence)'
    );
  } finally {
    (mongoose as unknown as { connect: typeof mongoose.connect }).connect = origConnect;
    (mongoose as unknown as { disconnect: typeof mongoose.disconnect }).disconnect = origDisconnect;
    if (prevUri !== undefined) {
      process.env.MONGODB_URI = prevUri;
    } else {
      delete process.env.MONGODB_URI;
    }
  }
}

runMongoTests().catch((err) => {
  console.error('Mongo lifecycle test suite failed:', err);
  process.exitCode = 1;
});
