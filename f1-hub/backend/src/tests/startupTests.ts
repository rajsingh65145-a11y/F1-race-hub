import assert from 'node:assert/strict';
import { bootstrap } from '../index.js';
import {
  getOrFetchCachedData,
  resetCacheStoreAdapter,
  setCacheStoreAdapter,
} from '../services/f1CacheService.js';

async function runStartupTests(): Promise<void> {
  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;
  const prevMongo = process.env.MONGODB_URI;
  const prevFrontend = process.env.FRONTEND_URL;
  const prevAccess = process.env.JWT_ACCESS_SECRET;
  const prevRefresh = process.env.JWT_REFRESH_SECRET;

  try {
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = 'postgresql://user:secret@localhost:5432/f1_hub';
    process.env.MONGODB_URI = 'mongodb://localhost:27017/f1_hub';
    process.env.FRONTEND_URL = 'https://f1hub.example.com';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(32);

    // 1. PostgreSQL available -> server starts in exact order
    const callOrder: string[] = [];
    await bootstrap({
      connectPostgres: async () => {
        callOrder.push('pg');
      },
      disconnectPostgres: async () => {},
      connectMongo: async () => {
        callOrder.push('mongo');
        return true;
      },
      disconnectMongo: async () => {},
      startHttpServer: async () => {
        callOrder.push('http');
      },
      runFsTasks: false,
    });
    assert.deepEqual(callOrder, ['pg', 'mongo', 'http']);

    // 2. PostgreSQL unavailable in production -> startup fails & cleans up, HTTP server NOT started
    let httpStarted = false;
    let pgCleanedUp = false;
    let mongoCleanedUp = false;
    await assert.rejects(
      () =>
        bootstrap({
          connectPostgres: async () => {
            throw new Error(
              'Connection failed for postgresql://user:secret@localhost:5432/f1_hub'
            );
          },
          disconnectPostgres: async () => {
            pgCleanedUp = true;
          },
          connectMongo: async () => true,
          disconnectMongo: async () => {
            mongoCleanedUp = true;
          },
          startHttpServer: async () => {
            httpStarted = true;
          },
          runFsTasks: false,
        }),
      /Required PostgreSQL connection failed/
    );
    assert.equal(httpStarted, false);
    assert.equal(pgCleanedUp, true);
    assert.equal(mongoCleanedUp, true);

    // 3. MongoDB unavailable in production -> server STILL starts
    let serverStartedWithoutMongo = false;
    await bootstrap({
      connectPostgres: async () => {},
      disconnectPostgres: async () => {},
      connectMongo: async () => {
        throw new Error('MongoDB unreachable');
      },
      disconnectMongo: async () => {},
      startHttpServer: async () => {
        serverStartedWithoutMongo = true;
      },
      runFsTasks: false,
    });
    assert.equal(serverStartedWithoutMongo, true);

    // 4. MongoDB unavailable -> cache fallback remains functional
    setCacheStoreAdapter({
      isReady: () => false,
      findValidByKey: async () => null,
      upsert: async () => {},
      deleteByKey: async () => false,
    });
    const fallbackResult = await getOrFetchCachedData({
      cacheKey: 'startup:fallback:test',
      source: 'jolpica',
      endpoint: '/seasons.json',
      fetcher: async () => ({ ok: true }),
    });
    assert.equal(fallbackResult.fromCache, false);
    assert.deepEqual(fallbackResult.data, { ok: true });
    resetCacheStoreAdapter();

    // 5. Environment validation failure -> startup fails clearly without starting server
    process.env.DATABASE_URL = '';
    let startedWithBadEnv = false;
    await assert.rejects(
      () =>
        bootstrap({
          connectPostgres: async () => {},
          disconnectPostgres: async () => {},
          connectMongo: async () => true,
          disconnectMongo: async () => {},
          startHttpServer: async () => {
            startedWithBadEnv = true;
          },
          runFsTasks: false,
        }),
      /Missing DATABASE_URL/
    );
    assert.equal(startedWithBadEnv, false);

    // 6. HTTP server listen failure -> partially initialized DBs are cleaned up
    process.env.DATABASE_URL = 'postgresql://user:secret@localhost:5432/f1_hub';
    let cleanedPgOnHttpFail = false;
    let cleanedMongoOnHttpFail = false;
    await assert.rejects(
      () =>
        bootstrap({
          connectPostgres: async () => {},
          disconnectPostgres: async () => {
            cleanedPgOnHttpFail = true;
          },
          connectMongo: async () => true,
          disconnectMongo: async () => {
            cleanedMongoOnHttpFail = true;
          },
          startHttpServer: async () => {
            throw new Error('EADDRINUSE');
          },
          runFsTasks: false,
        }),
      /EADDRINUSE/
    );
    assert.equal(cleanedPgOnHttpFail, true);
    assert.equal(cleanedMongoOnHttpFail, true);

    // 7. Production without FRONTEND_URL -> fails clearly
    delete process.env.FRONTEND_URL;
    await assert.rejects(
      () =>
        bootstrap({
          connectPostgres: async () => {},
          disconnectPostgres: async () => {},
          connectMongo: async () => true,
          disconnectMongo: async () => {},
          startHttpServer: async () => {},
          runFsTasks: false,
        }),
      /Missing FRONTEND_URL/
    );

    // 8. Production with localhost or loopback FRONTEND_URL -> rejected
    for (const localOrigin of [
      'http://localhost:5173',
      'https://127.0.0.1:5173',
      'http://[::1]:5173',
    ]) {
      process.env.FRONTEND_URL = localOrigin;
      await assert.rejects(
        () =>
          bootstrap({
            connectPostgres: async () => {},
            disconnectPostgres: async () => {},
            connectMongo: async () => true,
            disconnectMongo: async () => {},
            startHttpServer: async () => {},
            runFsTasks: false,
          }),
        /Localhost and loopback origins are not allowed in production/
      );
    }

    // 9. Production with invalid protocol/URL -> rejected
    process.env.FRONTEND_URL = 'ftp://f1hub.example.com';
    await assert.rejects(
      () =>
        bootstrap({
          connectPostgres: async () => {},
          disconnectPostgres: async () => {},
          connectMongo: async () => true,
          disconnectMongo: async () => {},
          startHttpServer: async () => {},
          runFsTasks: false,
        }),
      /Invalid FRONTEND_URL protocol/
    );

    // 10. Development without FRONTEND_URL -> falls back to http://localhost:5173
    process.env.NODE_ENV = 'development';
    delete process.env.FRONTEND_URL;
    let devStarted = false;
    await bootstrap({
      connectPostgres: async () => {},
      disconnectPostgres: async () => {},
      connectMongo: async () => true,
      disconnectMongo: async () => {},
      startHttpServer: async () => {
        devStarted = true;
      },
      runFsTasks: false,
    });
    assert.equal(devStarted, true);

    console.log(
      'ALL STARTUP TESTS PASSED (order, prod PG fail-fast, Mongo optional, cache fallback, env validation, frontend URL validation, cleanup)'
    );
  } finally {
    resetCacheStoreAdapter();
    process.env.NODE_ENV = prevEnv;
    process.env.DATABASE_URL = prevDb;
    process.env.MONGODB_URI = prevMongo;
    process.env.FRONTEND_URL = prevFrontend;
    process.env.JWT_ACCESS_SECRET = prevAccess;
    process.env.JWT_REFRESH_SECRET = prevRefresh;
  }
}

runStartupTests().catch((err) => {
  console.error('Startup test suite failed:', err);
  process.exitCode = 1;
});
