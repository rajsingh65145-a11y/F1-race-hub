import assert from 'node:assert/strict';
import { F1ApiCacheModel } from '../models/mongo/F1ApiCacheModel.js';
import { RaceTelemetryModel } from '../models/mongo/RaceTelemetryModel.js';

async function runMongoModelTests(): Promise<void> {
  // 1. F1ApiCacheModel: valid document passes synchronous/schema validation
  const expiresAt = new Date(Date.now() + 60_000);
  const validCache = new F1ApiCacheModel({
    cacheKey: 'jolpica:2026:results',
    source: 'jolpica',
    endpoint: '/2026/results.json',
    season: 2026,
    round: 1,
    payload: { MRData: { total: '20' } },
    expiresAt,
  });
  await validCache.validate();
  assert.ok(validCache.fetchedAt instanceof Date);

  // 2. F1ApiCacheModel: source enum validation
  const badSource = new F1ApiCacheModel({
    cacheKey: 'bad:source',
    source: 'ergast_legacy',
    endpoint: '/test',
    payload: {},
    expiresAt,
  });
  await assert.rejects(() => badSource.validate(), /source/);

  // 3. F1ApiCacheModel: required fields validation
  const missingCacheFields = new F1ApiCacheModel({});
  let cacheErr: unknown = null;
  try {
    await missingCacheFields.validate();
  } catch (err) {
    cacheErr = err;
  }
  assert(cacheErr && typeof cacheErr === 'object' && 'errors' in cacheErr);
  const cacheErrors = (cacheErr as { errors: Record<string, unknown> }).errors;
  assert.ok(cacheErrors.cacheKey);
  assert.ok(cacheErrors.source);
  assert.ok(cacheErrors.endpoint);
  assert.ok(cacheErrors.payload);
  assert.ok(cacheErrors.expiresAt);

  // 4. F1ApiCacheModel: unique cacheKey & TTL index existence
  const cacheIndexes = F1ApiCacheModel.schema.indexes();
  const hasUniqueCacheKey = cacheIndexes.some(
    ([fields, opts]) => fields.cacheKey === 1 && opts.unique === true
  );
  assert.equal(hasUniqueCacheKey, true, 'Expected unique index on cacheKey');

  const hasTtlIndex = cacheIndexes.some(
    ([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0
  );
  assert.equal(
    hasTtlIndex,
    true,
    'Expected TTL index on expiresAt with expireAfterSeconds: 0'
  );

  // 5. RaceTelemetryModel: valid document with nested stints, laps, pitStops, weatherSummary
  const validTelemetry = new RaceTelemetryModel({
    sessionKey: 9158,
    meetingKey: 1219,
    year: 2026,
    circuitShortName: 'Silverstone',
    sessionName: 'Race',
    driverNumber: 4,
    stints: [
      { stintNumber: 1, compound: 'MEDIUM', lapStart: 1, lapEnd: 24 },
      { stintNumber: 2, compound: 'HARD', lapStart: 25, lapEnd: null },
    ],
    laps: [
      { lapNumber: 1, duration: 92.415, s1: 29.1, s2: 37.2, s3: 26.115 },
      { lapNumber: 2, duration: null, s1: null, s2: null, s3: null },
    ],
    pitStops: [{ lapNumber: 24, duration: 21.8 }],
    weatherSummary: {
      airTemp: 21.5,
      trackTemp: 33.2,
      humidity: 54,
      rainfall: 0,
    },
  });
  await validTelemetry.validate();
  assert.equal(validTelemetry.stints.length, 2);
  assert.equal(validTelemetry.laps.length, 2);
  assert.equal(validTelemetry.pitStops.length, 1);
  assert.ok(validTelemetry.updatedAt instanceof Date);

  // 6. RaceTelemetryModel: required fields & nested validation
  const invalidTelemetry = new RaceTelemetryModel({
    sessionKey: -1,
    stints: [{ stintNumber: 0, compound: 'SOFT', lapStart: 1 }],
  });
  let telErr: unknown = null;
  try {
    await invalidTelemetry.validate();
  } catch (err) {
    telErr = err;
  }
  assert(telErr && typeof telErr === 'object' && 'errors' in telErr);
  const telErrors = (telErr as { errors: Record<string, unknown> }).errors;
  assert.ok(telErrors.sessionKey);
  assert.ok(telErrors.meetingKey);
  assert.ok(telErrors.year);
  assert.ok(telErrors.sessionName);
  assert.ok(telErrors.driverNumber);

  // 7. RaceTelemetryModel: compound index existence
  const telIndexes = RaceTelemetryModel.schema.indexes();
  const hasSessionDriverCompound = telIndexes.some(
    ([fields, opts]) =>
      fields.sessionKey === 1 &&
      fields.driverNumber === 1 &&
      opts.unique === true
  );
  assert.equal(
    hasSessionDriverCompound,
    true,
    'Expected unique compound index on { sessionKey: 1, driverNumber: 1 }'
  );

  const hasYearMeetingIndex = telIndexes.some(
    ([fields]) => fields.year === 1 && fields.meetingKey === 1
  );
  assert.equal(
    hasYearMeetingIndex,
    true,
    'Expected compound index on { year: 1, meetingKey: 1 }'
  );

  console.log(
    'ALL MONGOOSE MODEL TESTS PASSED (F1ApiCacheModel, RaceTelemetryModel, validation, TTL & compound indexes)'
  );
}

runMongoModelTests().catch((err) => {
  console.error('Mongoose model test suite failed:', err);
  process.exitCode = 1;
});
