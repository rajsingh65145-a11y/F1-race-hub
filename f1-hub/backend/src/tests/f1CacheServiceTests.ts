import assert from 'node:assert/strict';
import type { IF1ApiCache } from '../models/mongo/F1ApiCacheModel.js';
import {
  deleteCachedData,
  getCachedData,
  getOrFetchCachedData,
  resetCacheStoreAdapter,
  setCachedData,
  setCacheStoreAdapter,
  type CacheStoreAdapter,
} from '../services/f1CacheService.js';

function createMemoryCacheStore(initialReady = true): {
  adapter: CacheStoreAdapter;
  records: Map<string, IF1ApiCache>;
  setReady: (ready: boolean) => void;
  setThrowOnRead: (shouldThrow: boolean) => void;
  setThrowOnWrite: (shouldThrow: boolean) => void;
} {
  const records = new Map<string, IF1ApiCache>();
  let ready = initialReady;
  let throwOnRead = false;
  let throwOnWrite = false;

  const adapter: CacheStoreAdapter = {
    isReady: () => ready,
    async findValidByKey(cacheKey: string, now: Date): Promise<IF1ApiCache | null> {
      if (throwOnRead) {
        throw new Error('Simulated MongoDB read failure');
      }
      const doc = records.get(cacheKey) ?? null;
      if (!doc || doc.expiresAt <= now) {
        return null;
      }
      return doc;
    },
    async upsert(doc: IF1ApiCache): Promise<void> {
      if (throwOnWrite) {
        throw new Error('Simulated MongoDB write failure');
      }
      records.set(doc.cacheKey, doc);
    },
    async deleteByKey(cacheKey: string): Promise<boolean> {
      return records.delete(cacheKey);
    },
  };

  return {
    adapter,
    records,
    setReady: (v: boolean) => {
      ready = v;
    },
    setThrowOnRead: (v: boolean) => {
      throwOnRead = v;
    },
    setThrowOnWrite: (v: boolean) => {
      throwOnWrite = v;
    },
  };
}

async function runCacheServiceTests(): Promise<void> {
  const mock = createMemoryCacheStore(true);
  setCacheStoreAdapter(mock.adapter);

  try {
    // 1. Cache miss
    const miss = await getCachedData('jolpica:2026:standings');
    assert.equal(miss, null);

    // 2. Cache insertion & cache hit
    const wrote = await setCachedData({
      cacheKey: 'jolpica:2026:standings',
      source: 'jolpica',
      endpoint: '/2026/driverStandings.json',
      season: 2026,
      payload: { leader: 'Norris' },
      ttlSeconds: 120,
    });
    assert.equal(wrote, true);

    const hit = await getCachedData<{ leader: string }>('jolpica:2026:standings');
    assert.deepEqual(hit, { leader: 'Norris' });

    // 3. Expiration handling
    mock.records.set('expired:key', {
      cacheKey: 'expired:key',
      source: 'openf1',
      endpoint: '/v1/sessions',
      payload: { stale: true },
      fetchedAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() - 1_000),
    });
    assert.equal(await getCachedData('expired:key'), null);

    // 4. Cache deletion
    const deleted = await deleteCachedData('jolpica:2026:standings');
    assert.equal(deleted, true);
    assert.equal(await getCachedData('jolpica:2026:standings'), null);
    assert.equal(await deleteCachedData('jolpica:2026:standings'), false);

    // 5. getOrFetchCachedData: miss -> fetches -> writes -> next call hits cache
    let fetchCount = 0;
    const first = await getOrFetchCachedData({
      cacheKey: 'openf1:latest:session',
      source: 'openf1',
      endpoint: '/v1/sessions?session_key=latest',
      sessionKey: 9158,
      fetcher: async () => {
        fetchCount += 1;
        return { session_key: 9158 };
      },
    });
    assert.equal(first.fromCache, false);
    assert.deepEqual(first.data, { session_key: 9158 });
    assert.equal(fetchCount, 1);

    const second = await getOrFetchCachedData({
      cacheKey: 'openf1:latest:session',
      source: 'openf1',
      endpoint: '/v1/sessions?session_key=latest',
      sessionKey: 9158,
      fetcher: async () => {
        fetchCount += 1;
        return { session_key: 9999 };
      },
    });
    assert.equal(second.fromCache, true);
    assert.deepEqual(second.data, { session_key: 9158 });
    assert.equal(fetchCount, 1);

    // 6. MongoDB unavailable -> cache operations fail gracefully, fetcher still succeeds
    mock.setReady(false);
    assert.equal(await getCachedData('openf1:latest:session'), null);
    assert.equal(
      await setCachedData({
        cacheKey: 'k',
        source: 'jolpica',
        endpoint: '/x',
        payload: {},
      }),
      false
    );
    const unavailableRes = await getOrFetchCachedData({
      cacheKey: 'openf1:latest:session',
      source: 'openf1',
      endpoint: '/v1/sessions',
      fetcher: async () => ({ live: true }),
    });
    assert.equal(unavailableRes.fromCache, false);
    assert.deepEqual(unavailableRes.data, { live: true });

    // 7. MongoDB read/write errors -> treated as cache miss, returns fresh data
    mock.setReady(true);
    mock.setThrowOnRead(true);
    mock.setThrowOnWrite(true);
    const resilientRes = await getOrFetchCachedData({
      cacheKey: 'jolpica:2026:calendar',
      source: 'jolpica',
      endpoint: '/2026.json',
      fetcher: async () => ({ rounds: 24 }),
    });
    assert.equal(resilientRes.fromCache, false);
    assert.deepEqual(resilientRes.data, { rounds: 24 });

    console.log(
      'ALL F1 CACHE SERVICE TESTS PASSED (hit, miss, insert, delete, expiration, error resilience)'
    );
  } finally {
    resetCacheStoreAdapter();
  }
}

runCacheServiceTests().catch((err) => {
  console.error('F1 cache service test suite failed:', err);
  process.exitCode = 1;
});
