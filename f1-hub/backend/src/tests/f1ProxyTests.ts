import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IF1ApiCache } from '../models/mongo/F1ApiCacheModel.js';
import { createAppServer } from '../server.js';
import {
  resetCacheStoreAdapter,
  setCacheStoreAdapter,
  type CacheStoreAdapter,
} from '../services/f1CacheService.js';
import {
  getInFlightCount,
  parseRetryAfterMs,
  resetJolpicaPacing,
  resetOpenF1Pacing,
  resetUpstreamFetch,
  setUpstreamFetch,
} from '../services/f1Service.js';

function getJson(
  port: number,
  method: string,
  path: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method },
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

function createMemoryCache(): CacheStoreAdapter {
  const store = new Map<string, IF1ApiCache>();
  return {
    isReady: () => true,
    async findValidByKey(key, now) {
      const doc = store.get(key) ?? null;
      return doc && doc.expiresAt > now ? doc : null;
    },
    async upsert(doc) {
      store.set(doc.cacheKey, doc);
    },
    async deleteByKey(key) {
      return store.delete(key);
    },
  };
}

async function runF1ProxyTests(): Promise<void> {
  process.env.DISABLE_FILE_LOGGING = 'true';
  setCacheStoreAdapter(createMemoryCache());
  resetJolpicaPacing();
  resetOpenF1Pacing();

  let fetchCalls = 0;
  let forceStatus: number | null = null;
  let forceRetryAfter: string | null = null;
  let forceInvalidPayload = false;
  let artificialFetchDelayMs = 0;
  const capturedHeaders: Array<Record<string, string>> = [];
  const jolpicaRequestTimestamps: number[] = [];
  const openf1RequestTimestamps: number[] = [];

  setUpstreamFetch(async (url, init) => {
    fetchCalls += 1;
    const headersObj: Record<string, string> = {};
    if (init?.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        headersObj[k] = v;
      }
    }
    capturedHeaders.push(headersObj);

    if (url.includes('jolpi.ca')) {
      jolpicaRequestTimestamps.push(Date.now());
    } else {
      openf1RequestTimestamps.push(Date.now());
    }

    if (artificialFetchDelayMs > 0) {
      await new Promise((r) => setTimeout(r, artificialFetchDelayMs));
    }

    if (forceStatus !== null) {
      const headers: Record<string, string> = {
        'Content-Type': 'text/plain',
        'cf-ray': 'test-ray-id',
      };
      if (forceRetryAfter !== null) {
        headers['Retry-After'] = forceRetryAfter;
      }
      return new Response(
        forceStatus === 403 ? 'Cloudflare Forbidden' : JSON.stringify({ error: 'upstream' }),
        { status: forceStatus, headers }
      );
    }

    if (forceInvalidPayload) {
      return new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('jolpi.ca')) {
      return new Response(
        JSON.stringify({
          MRData: {
            total: '1',
            RaceTable: { season: '2026', Races: [] },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify([{ session_key: 9158, session_name: 'Race' }]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });

  const server = createAppServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  try {
    // 1. Custom User-Agent & Accept headers + cache miss -> hit
    const cal1 = await getJson(port, 'GET', '/f1/calendar?season=2026');
    assert.equal(cal1.status, 200);
    assert.equal(cal1.body.fromCache, false);
    assert.equal(capturedHeaders[0]['Accept'], 'application/json');
    assert.equal(capturedHeaders[0]['User-Agent'], 'F1RaceHub/1.0.0');

    const cal2 = await getJson(port, 'GET', '/api/v1/f1/calendar?season=2026');
    assert.equal(cal2.status, 200);
    assert.equal(cal2.body.fromCache, true);
    assert.equal(fetchCalls, 1);

    // 2. Concurrent Jolpica requests are paced (~300ms apart)
    const beforeBurst = jolpicaRequestTimestamps.length;
    const [winners, poles, circuits] = await Promise.all([
      getJson(port, 'GET', '/f1/winners?season=current'),
      getJson(port, 'GET', '/f1/poles?season=current'),
      getJson(port, 'GET', '/f1/circuits?season=current'),
    ]);
    assert.equal(winners.status, 200);
    assert.equal(poles.status, 200);
    assert.equal(circuits.status, 200);

    const burstTimes = jolpicaRequestTimestamps.slice(beforeBurst);
    assert.equal(burstTimes.length, 3);
    assert.ok(burstTimes[1] - burstTimes[0] >= 250);
    assert.ok(burstTimes[2] - burstTimes[1] >= 250);

    // 3. OpenF1 request queue paces concurrent OpenF1 requests (~350ms apart)
    const beforeOf1Burst = openf1RequestTimestamps.length;
    const [stints, pit, rc] = await Promise.all([
      getJson(port, 'GET', '/f1/openf1/sessions/9158/stints'),
      getJson(port, 'GET', '/f1/openf1/sessions/9158/pit'),
      getJson(port, 'GET', '/f1/openf1/sessions/9158/race-control'),
    ]);
    assert.equal(stints.status, 200);
    assert.equal(pit.status, 200);
    assert.equal(rc.status, 200);

    const of1Times = openf1RequestTimestamps.slice(beforeOf1Burst);
    assert.equal(of1Times.length, 3);
    assert.ok(
      of1Times[1] - of1Times[0] >= 300,
      `Expected >=300ms spacing for OpenF1, got ${of1Times[1] - of1Times[0]}ms`
    );
    assert.ok(
      of1Times[2] - of1Times[1] >= 300,
      `Expected >=300ms spacing for OpenF1, got ${of1Times[2] - of1Times[1]}ms`
    );

    // 4. In-flight deduplication: concurrent identical requests produce 1 upstream fetch
    const callsBeforeDedup = fetchCalls;
    artificialFetchDelayMs = 80;
    const [dupA, dupB] = await Promise.all([
      getJson(port, 'GET', '/f1/openf1/sessions/9158/weather'),
      getJson(port, 'GET', '/f1/openf1/sessions/9158/weather'),
    ]);
    artificialFetchDelayMs = 0;
    assert.equal(dupA.status, 200);
    assert.equal(dupB.status, 200);
    assert.equal(fetchCalls - callsBeforeDedup, 1, 'Identical concurrent requests must share 1 fetch');
    assert.equal(getInFlightCount(), 0, 'In-flight map must be cleaned up');

    // 5. OpenF1 & Jolpica queues do not block each other (run in parallel)
    const parallelStart = Date.now();
    const [of1Parallel, jolParallel] = await Promise.all([
      getJson(port, 'GET', '/f1/openf1/sessions/9158/drivers'),
      getJson(port, 'GET', '/f1/standings/constructors?season=2025'),
    ]);
    const parallelElapsed = Date.now() - parallelStart;
    assert.equal(of1Parallel.status, 200);
    assert.equal(jolParallel.status, 200);
    assert.ok(parallelElapsed < 700, `Queues should run independently (${parallelElapsed}ms)`);

    // 6. Retry-After parsing (seconds + HTTP-date + fallback)
    assert.equal(parseRetryAfterMs('2', 1000), 2000);
    const futureDate = new Date(5000).toUTCString();
    assert.equal(parseRetryAfterMs(futureDate, 2000), 3000);
    assert.equal(parseRetryAfterMs(null, 1000), 2000);

    // 7. OpenF1 HTTP 429 cooldown + in-flight cleanup on failure
    forceStatus = 429;
    forceRetryAfter = '1'; // 1 second cooldown
    const callsBefore429 = fetchCalls;
    const err429 = await getJson(port, 'GET', '/f1/openf1/sessions/9158/laps');
    assert.equal(err429.status, 429);
    assert.equal(err429.body.code, 'UPSTREAM_RATE_LIMIT');
    assert.equal(getInFlightCount(), 0, 'Failed request must clean up in-flight map');

    // Next OpenF1 request respects the 1s Retry-After cooldown
    forceStatus = null;
    forceRetryAfter = null;
    const cooldownStart = Date.now();
    const afterCooldown = await getJson(port, 'GET', '/f1/openf1/sessions/9158/position');
    const cooldownElapsed = Date.now() - cooldownStart;
    assert.equal(afterCooldown.status, 200);
    assert.ok(
      cooldownElapsed >= 850,
      `Expected request to respect ~1s Retry-After cooldown, elapsed=${cooldownElapsed}ms`
    );
    assert.equal(fetchCalls - callsBefore429, 2);

    // 8. Upstream HTTP 403 -> 502 UPSTREAM_ERROR, NOT retried
    const callsBefore403 = fetchCalls;
    forceStatus = 403;
    const err403 = await getJson(port, 'GET', '/f1/standings/drivers?season=2025');
    assert.equal(err403.status, 502);
    assert.equal(err403.body.code, 'UPSTREAM_ERROR');
    assert.equal(fetchCalls - callsBefore403, 1);

    // 9. Validation & 405
    forceStatus = null;
    forceInvalidPayload = true;
    assert.equal((await getJson(port, 'GET', '/f1/races/2/sprint?season=2025')).status, 502);
    assert.equal((await getJson(port, 'GET', '/f1/calendar?season=abc')).status, 400);
    assert.equal((await getJson(port, 'POST', '/f1/calendar')).status, 405);

    // 10. OpenF1 sessions & laps query validation
    forceInvalidPayload = false;
    resetOpenF1Pacing();

    // Valid session queries (including missing optional params & frontend compatibility)
    assert.equal((await getJson(port, 'GET', '/f1/openf1/sessions')).status, 200);
    assert.equal(
      (await getJson(port, 'GET', '/f1/openf1/sessions?session_key=latest')).status,
      200
    );
    assert.equal(
      (
        await getJson(
          port,
          'GET',
          '/f1/openf1/sessions?year=2026&session_name=Race&country_name=Italy'
        )
      ).status,
      200
    );
    assert.equal(
      (
        await getJson(
          port,
          'GET',
          '/f1/openf1/sessions?meeting_key=1234&session_type=Race&date_start=2026-03-15T12:00:00Z&date_end=2026-03-15T16:00:00Z'
        )
      ).status,
      200
    );

    // Valid lap queries (including missing optional params & frontend compatibility)
    assert.equal(
      (await getJson(port, 'GET', '/f1/openf1/sessions/latest/laps?driver_number=44')).status,
      200
    );
    assert.equal(
      (
        await getJson(
          port,
          'GET',
          '/f1/openf1/sessions/9158/laps?meeting_key=1234&driver_number=1&lap_number=12&date_start=2026-03-15T14:00:00Z&date_end=2026-03-15T15:00:00Z'
        )
      ).status,
      200
    );

    // Invalid numeric values -> 400 INVALID_QUERY
    for (const badNumericUrl of [
      '/f1/openf1/sessions?session_key=0',
      '/f1/openf1/sessions?session_key=-5',
      '/f1/openf1/sessions?meeting_key=1.5',
      '/f1/openf1/sessions?year=1900',
      '/f1/openf1/sessions?year=abc',
      '/f1/openf1/sessions/9158/laps?driver_number=0',
      '/f1/openf1/sessions/9158/laps?lap_number=-1',
      '/f1/openf1/sessions/9158/laps?meeting_key=abc',
    ]) {
      const res = await getJson(port, 'GET', badNumericUrl);
      assert.equal(res.status, 400, `Expected 400 for ${badNumericUrl}`);
      assert.equal(res.body.code, 'INVALID_QUERY');
    }

    // Invalid dates & invalid date ranges -> 400 INVALID_QUERY
    for (const badDateUrl of [
      '/f1/openf1/sessions?date_start=not-a-date',
      '/f1/openf1/sessions?date_end=2026-02-30',
      '/f1/openf1/sessions?date_start=2026',
      '/f1/openf1/sessions?date_start=2026-03-16T12:00:00Z&date_end=2026-03-15T12:00:00Z',
      '/f1/openf1/sessions/9158/laps?date_start=2026-03-16&date_end=2026-03-15',
      '/f1/openf1/sessions/9158/laps?date_end=invalid-ts',
    ]) {
      const res = await getJson(port, 'GET', badDateUrl);
      assert.equal(res.status, 400, `Expected 400 for ${badDateUrl}`);
      assert.equal(res.body.code, 'INVALID_QUERY');
    }

    // Empty strings -> 400 INVALID_QUERY
    for (const emptyUrl of [
      '/f1/openf1/sessions?country_name=',
      '/f1/openf1/sessions?session_name=%20%20',
      '/f1/openf1/sessions?session_type=',
      '/f1/openf1/sessions?year=',
      '/f1/openf1/sessions/9158/laps?driver_number=',
    ]) {
      const res = await getJson(port, 'GET', emptyUrl);
      assert.equal(res.status, 400, `Expected 400 for ${emptyUrl}`);
      assert.equal(res.body.code, 'INVALID_QUERY');
    }

    // Repeated query parameters -> 400 INVALID_QUERY
    for (const repeatedUrl of [
      '/f1/openf1/sessions?year=2025&year=2026',
      '/f1/openf1/sessions?country_name=Italy&country_name=Monaco',
      '/f1/openf1/sessions/9158/laps?driver_number=1&driver_number=44',
    ]) {
      const res = await getJson(port, 'GET', repeatedUrl);
      assert.equal(res.status, 400, `Expected 400 for ${repeatedUrl}`);
      assert.equal(res.body.code, 'INVALID_QUERY');
    }

    console.log(
      'ALL F1 PROXY TESTS PASSED (OpenF1 350ms pacing, dedup, Retry-After cooldown, Jolpica pacing, 403, sessions/laps validation)'
    );
  } finally {
    resetUpstreamFetch();
    resetCacheStoreAdapter();
    resetJolpicaPacing();
    resetOpenF1Pacing();
    delete process.env.DISABLE_FILE_LOGGING;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runF1ProxyTests().catch((err) => {
  console.error('F1 proxy test suite failed:', err);
  process.exitCode = 1;
});
