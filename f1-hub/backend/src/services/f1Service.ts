import { getEnvConfig } from '../config/env.js';
import { getOrFetchCachedData } from './f1CacheService.js';
import { HttpError } from '../utils/httpError.js';

export type F1UpstreamKey = 'jolpica' | 'openf1';

export interface UpstreamApiDescriptor {
  baseUrl: string;
  purpose: string;
}

export interface F1ResourceInfo {
  service: string;
  environment: string;
  upstreamApis: Partial<Record<F1UpstreamKey, UpstreamApiDescriptor>>;
  endpoints: string[];
}

export interface F1ProxyResponse<T = unknown> {
  fromCache: boolean;
  data: T;
}

const UPSTREAM_TIMEOUT_MS = 10_000;
const JOLPICA_MIN_INTERVAL_MS = 300;
const OPENF1_MIN_INTERVAL_MS = 350;
const DEFAULT_429_COOLDOWN_MS = 2_000;
const MAX_429_COOLDOWN_MS = 60_000;
const ERROR_BODY_SNIPPET_LIMIT = 300;

let jolpicaQueue: Promise<void> = Promise.resolve();
let lastJolpicaRequestAt = 0;

let openf1Queue: Promise<void> = Promise.resolve();
let lastOpenF1RequestAt = 0;
let openf1CooldownUntil = 0;

const inFlightF1Requests = new Map<string, Promise<F1ProxyResponse<unknown>>>();

function enqueueJolpicaRequest(): Promise<void> {
  const scheduled = jolpicaQueue.then(async () => {
    const elapsed = Date.now() - lastJolpicaRequestAt;
    if (lastJolpicaRequestAt > 0 && elapsed < JOLPICA_MIN_INTERVAL_MS) {
      await new Promise((resolve) =>
        setTimeout(resolve, JOLPICA_MIN_INTERVAL_MS - elapsed)
      );
    }
    lastJolpicaRequestAt = Date.now();
  });
  jolpicaQueue = scheduled.catch(() => {});
  return scheduled;
}

function enqueueOpenF1Request(): Promise<void> {
  const scheduled = openf1Queue.then(async () => {
    const now = Date.now();
    const waitForCooldown = Math.max(0, openf1CooldownUntil - now);
    const elapsed = now - lastOpenF1RequestAt;
    const waitForSpacing =
      lastOpenF1RequestAt > 0 && elapsed < OPENF1_MIN_INTERVAL_MS
        ? OPENF1_MIN_INTERVAL_MS - elapsed
        : 0;
    const delayMs = Math.max(waitForCooldown, waitForSpacing);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    lastOpenF1RequestAt = Date.now();
  });
  openf1Queue = scheduled.catch(() => {});
  return scheduled;
}

export function parseRetryAfterMs(
  headerValue: string | null,
  nowMs: number = Date.now()
): number {
  if (!headerValue || headerValue.trim() === '') {
    return DEFAULT_429_COOLDOWN_MS;
  }

  const trimmed = headerValue.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Math.min(MAX_429_COOLDOWN_MS, Math.max(0, Math.round(seconds * 1000)));
  }

  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.min(MAX_429_COOLDOWN_MS, Math.max(0, dateMs - nowMs));
  }

  return DEFAULT_429_COOLDOWN_MS;
}

export function resetJolpicaPacing(): void {
  jolpicaQueue = Promise.resolve();
  lastJolpicaRequestAt = 0;
}

export function resetOpenF1Pacing(): void {
  openf1Queue = Promise.resolve();
  lastOpenF1RequestAt = 0;
  openf1CooldownUntil = 0;
}

export function getInFlightCount(): number {
  return inFlightF1Requests.size;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

let activeFetch: FetchLike = (input, init) => fetch(input, init);

export function setUpstreamFetch(fetcher: FetchLike): void {
  activeFetch = fetcher;
}

export function resetUpstreamFetch(): void {
  activeFetch = (input, init) => fetch(input, init);
}

export function getJolpicaConfig(): UpstreamApiDescriptor {
  const { jolpicaBaseUrl } = getEnvConfig();
  return {
    baseUrl: jolpicaBaseUrl,
    purpose:
      'Race calendar, results, qualifying, driver & constructor standings, circuits',
  };
}

export function getOpenF1Config(): UpstreamApiDescriptor {
  const { openf1BaseUrl } = getEnvConfig();
  return {
    baseUrl: openf1BaseUrl,
    purpose:
      'Live timing, positions, intervals, laps, stints, pit stops, weather, car telemetry',
  };
}

export function getF1ResourceInfo(resource?: string): F1ResourceInfo {
  const env = getEnvConfig();
  const upstreamApis: Record<F1UpstreamKey, UpstreamApiDescriptor> = {
    jolpica: getJolpicaConfig(),
    openf1: getOpenF1Config(),
  };

  if (resource !== undefined && !(resource in upstreamApis)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      'Query parameter "resource" must be "jolpica" or "openf1".'
    );
  }

  return {
    service: env.appName,
    environment: env.nodeEnv,
    upstreamApis: resource
      ? { [resource]: upstreamApis[resource as F1UpstreamKey] }
      : upstreamApis,
    endpoints: [
      '/health',
      '/f1/info',
      '/f1/seasons',
      '/f1/calendar',
      '/f1/standings/drivers',
      '/f1/standings/constructors',
      '/f1/circuits',
      '/f1/races/:round/results',
      '/f1/races/:round/qualifying',
      '/f1/races/:round/sprint',
      '/f1/openf1/sessions',
      '/f1/openf1/sessions/:sessionKey/drivers',
      '/f1/openf1/sessions/:sessionKey/stints',
      '/f1/openf1/sessions/:sessionKey/laps',
      '/f1/openf1/sessions/:sessionKey/weather',
      '/f1/openf1/sessions/:sessionKey/race-control',
      '/users',
      '/users/:id',
    ],
  };
}

export function validateSeasonParam(raw?: unknown): string {
  if (raw === undefined || raw === 'current') {
    return 'current';
  }
  if (typeof raw !== 'string' || !/^\d{4}$/.test(raw)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      'Query parameter "season" must be "current" or a 4-digit year.'
    );
  }
  const year = Number(raw);
  if (year < 1950 || year > new Date().getUTCFullYear() + 2) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      'Query parameter "season" is out of valid Formula 1 range.'
    );
  }
  return raw;
}

export function validateRoundParam(raw: unknown): number {
  const num = Number(raw);
  if (typeof raw !== 'string' || !Number.isInteger(num) || num < 1 || num > 30) {
    throw new HttpError(
      400,
      'INVALID_PARAM',
      'Route parameter "round" must be an integer between 1 and 30.'
    );
  }
  return num;
}

export function validateSessionKeyParam(raw: unknown): string {
  if (raw === 'latest') {
    return 'latest';
  }
  const num = Number(raw);
  if (typeof raw !== 'string' || !Number.isInteger(num) || num < 1) {
    throw new HttpError(
      400,
      'INVALID_PARAM',
      'Route parameter "sessionKey" must be "latest" or a positive integer.'
    );
  }
  return raw;
}

async function logUpstreamFailure(
  sourceName: string,
  url: string,
  response: Response
): Promise<void> {
  const safeHeaders: Record<string, string> = {};
  for (const name of ['content-type', 'cf-ray', 'retry-after', 'server']) {
    const val = response.headers.get(name);
    if (val) {
      safeHeaders[name] = val;
    }
  }

  let bodySnippet = '';
  try {
    const rawText = await response.text();
    bodySnippet = rawText.replace(/\s+/g, ' ').trim().slice(0, ERROR_BODY_SNIPPET_LIMIT);
  } catch {
    bodySnippet = '<unreadable>';
  }

  console.warn(
    `[UpstreamError] ${sourceName} HTTP ${response.status} for ${url.split('?')[0]}`,
    { headers: safeHeaders, bodySnippet }
  );
}

async function fetchUpstreamJson<T>(
  url: string,
  sourceName: string
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await activeFetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'F1RaceHub/1.0.0',
      },
    });

    if (!response.ok) {
      await logUpstreamFailure(sourceName, url, response);

      if (response.status === 429) {
        if (sourceName === 'OpenF1') {
          const cooldownMs = parseRetryAfterMs(
            response.headers.get('retry-after')
          );
          openf1CooldownUntil = Math.max(
            openf1CooldownUntil,
            Date.now() + cooldownMs
          );
        }
        throw new HttpError(
          429,
          'UPSTREAM_RATE_LIMIT',
          `${sourceName} API rate limit exceeded. Please try again shortly.`
        );
      }
      if (response.status === 404) {
        throw new HttpError(
          404,
          'UPSTREAM_NOT_FOUND',
          `Requested resource was not found on ${sourceName}.`
        );
      }
      throw new HttpError(
        502,
        'UPSTREAM_ERROR',
        `${sourceName} API returned HTTP ${response.status}.`
      );
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof HttpError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new HttpError(
        504,
        'UPSTREAM_TIMEOUT',
        `${sourceName} API request timed out.`
      );
    }
    throw new HttpError(
      502,
      'UPSTREAM_UNAVAILABLE',
      `Failed to reach ${sourceName} API.`
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

function deduplicateF1Request<T>(
  cacheKey: string,
  task: () => Promise<F1ProxyResponse<T>>
): Promise<F1ProxyResponse<T>> {
  const existing = inFlightF1Requests.get(cacheKey);
  if (existing) {
    return existing as Promise<F1ProxyResponse<T>>;
  }

  const promise = task();
  inFlightF1Requests.set(cacheKey, promise as Promise<F1ProxyResponse<unknown>>);
  promise
    .finally(() => {
      if (inFlightF1Requests.get(cacheKey) === promise) {
        inFlightF1Requests.delete(cacheKey);
      }
    })
    .catch(() => {});

  return promise;
}

async function fetchJolpicaEndpoint<T = unknown>(
  endpoint: string,
  cacheKey: string,
  ttlSeconds: number,
  meta: { season?: number; round?: number } = {}
): Promise<F1ProxyResponse<T>> {
  const base = getJolpicaConfig().baseUrl.replace(/\/+$/, '');
  const url = `${base}/${endpoint}`;

  return deduplicateF1Request<T>(cacheKey, () =>
    getOrFetchCachedData<T>({
      cacheKey,
      source: 'jolpica',
      endpoint: `/${endpoint}`,
      ttlSeconds,
      season: meta.season,
      round: meta.round,
      fetcher: async () => {
        await enqueueJolpicaRequest();
        const json = await fetchUpstreamJson<Record<string, unknown>>(
          url,
          'Jolpica'
        );
        if (!json || typeof json !== 'object' || !('MRData' in json)) {
          throw new HttpError(
            502,
            'INVALID_UPSTREAM_RESPONSE',
            'Jolpica API returned an unexpected payload structure.'
          );
        }
        return json as T;
      },
    })
  );
}

async function fetchOpenF1Endpoint<T = unknown>(
  endpoint: string,
  query: Record<string, string | undefined>,
  cacheKey: string,
  ttlSeconds: number,
  sessionKey?: number
): Promise<F1ProxyResponse<T>> {
  const base = getOpenF1Config().baseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== '') {
      params.set(k, v);
    }
  }
  const qs = params.toString();
  const url = qs ? `${base}/${endpoint}?${qs}` : `${base}/${endpoint}`;

  return deduplicateF1Request<T>(cacheKey, () =>
    getOrFetchCachedData<T>({
      cacheKey,
      source: 'openf1',
      endpoint: `/${endpoint}`,
      ttlSeconds,
      sessionKey,
      fetcher: async () => {
        await enqueueOpenF1Request();
        const json = await fetchUpstreamJson<unknown>(url, 'OpenF1');
        if (!Array.isArray(json)) {
          throw new HttpError(
            502,
            'INVALID_UPSTREAM_RESPONSE',
            'OpenF1 API returned an unexpected payload structure.'
          );
        }
        return json as T;
      },
    })
  );
}

// ===== Jolpica Public Service Methods =====

export function getJolpicaSeasons(): Promise<F1ProxyResponse> {
  return fetchJolpicaEndpoint('seasons.json?limit=100', 'jolpica:seasons', 86400);
}

export function getJolpicaCalendar(seasonParam?: unknown): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}.json?limit=100`,
    `jolpica:${season}:calendar`,
    3600,
    { season: seasonNum }
  );
}

export function getJolpicaDriverStandings(
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/driverStandings.json?limit=100`,
    `jolpica:${season}:driverStandings`,
    900,
    { season: seasonNum }
  );
}

export function getJolpicaConstructorStandings(
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/constructorStandings.json?limit=100`,
    `jolpica:${season}:constructorStandings`,
    900,
    { season: seasonNum }
  );
}

export function getJolpicaCircuits(seasonParam?: unknown): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/circuits.json?limit=100`,
    `jolpica:${season}:circuits`,
    86400,
    { season: seasonNum }
  );
}

export function getJolpicaRaceResults(
  roundParam: unknown,
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const round = validateRoundParam(roundParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/${round}/results.json?limit=100`,
    `jolpica:${season}:round:${round}:results`,
    3600,
    { season: seasonNum, round }
  );
}

export function getJolpicaQualifyingResults(
  roundParam: unknown,
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const round = validateRoundParam(roundParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/${round}/qualifying.json?limit=100`,
    `jolpica:${season}:round:${round}:qualifying`,
    3600,
    { season: seasonNum, round }
  );
}

export function getJolpicaSprintResults(
  roundParam: unknown,
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const round = validateRoundParam(roundParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/${round}/sprint.json?limit=100`,
    `jolpica:${season}:round:${round}:sprint`,
    3600,
    { season: seasonNum, round }
  );
}

export function getJolpicaSeasonWinners(
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/results/1.json?limit=100`,
    `jolpica:${season}:winners`,
    900,
    { season: seasonNum }
  );
}

export function getJolpicaSeasonPoles(
  seasonParam?: unknown
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/qualifying/1.json?limit=100`,
    `jolpica:${season}:poles`,
    900,
    { season: seasonNum }
  );
}

export function getJolpicaSeasonResults(
  seasonParam?: unknown,
  limit = '100',
  offset = '0'
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/results.json?limit=${limit}&offset=${offset}`,
    `jolpica:${season}:results:${limit}:${offset}`,
    900,
    { season: seasonNum }
  );
}

export function getJolpicaSeasonSprintResults(
  seasonParam?: unknown,
  limit = '100',
  offset = '0'
): Promise<F1ProxyResponse> {
  const season = validateSeasonParam(seasonParam);
  const seasonNum = season === 'current' ? undefined : Number(season);
  return fetchJolpicaEndpoint(
    `${season}/sprint.json?limit=${limit}&offset=${offset}`,
    `jolpica:${season}:sprint:${limit}:${offset}`,
    900,
    { season: seasonNum }
  );
}

// ===== OpenF1 Public Service Methods =====

export function getOpenF1SessionsProxy(query: {
  session_key?: string;
  meeting_key?: string;
  year?: string;
  session_name?: string;
  session_type?: string;
  country_name?: string;
  date_start?: string;
  date_end?: string;
}): Promise<F1ProxyResponse> {
  const sessionKey = query.session_key?.trim() || 'latest';
  const ttl = sessionKey === 'latest' ? 30 : 300;
  const extraParts = [
    query.meeting_key ? `mk=${query.meeting_key.trim()}` : '',
    query.session_type ? `st=${query.session_type.trim()}` : '',
    query.date_start ? `ds=${query.date_start.trim()}` : '',
    query.date_end ? `de=${query.date_end.trim()}` : '',
  ]
    .filter(Boolean)
    .join(':');
  const baseCacheKey = `openf1:sessions:${sessionKey}:${query.year?.trim() ?? 'any'}:${query.session_name?.trim() ?? 'any'}:${query.country_name?.trim() ?? 'any'}`;
  const cacheKey = extraParts ? `${baseCacheKey}:${extraParts}` : baseCacheKey;
  return fetchOpenF1Endpoint(
    'sessions',
    {
      session_key:
        query.session_key?.trim() ??
        (query.year || query.meeting_key || query.date_start || query.date_end
          ? undefined
          : 'latest'),
      meeting_key: query.meeting_key?.trim(),
      year: query.year?.trim(),
      session_name: query.session_name?.trim(),
      session_type: query.session_type?.trim(),
      country_name: query.country_name?.trim(),
      date_start: query.date_start?.trim(),
      date_end: query.date_end?.trim(),
    },
    cacheKey,
    ttl
  );
}

export function getOpenF1SessionDriversProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 60 : 3600;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'drivers',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:drivers`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionStintsProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 30 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'stints',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:stints`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionLapsProxy(
  sessionKeyParam: unknown,
  queryOrDriverNumber?:
    | string
    | {
        session_key?: string;
        meeting_key?: string;
        driver_number?: string;
        lap_number?: string;
        date_start?: string;
        date_end?: string;
      }
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const query =
    typeof queryOrDriverNumber === 'string'
      ? { driver_number: queryOrDriverNumber }
      : (queryOrDriverNumber ?? {});
  const ttl = sessionKey === 'latest' ? 15 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  const driverNumber = query.driver_number?.trim();
  const extraParts = [
    query.session_key ? `sk=${query.session_key.trim()}` : '',
    query.meeting_key ? `mk=${query.meeting_key.trim()}` : '',
    query.lap_number ? `ln=${query.lap_number.trim()}` : '',
    query.date_start ? `ds=${query.date_start.trim()}` : '',
    query.date_end ? `de=${query.date_end.trim()}` : '',
  ]
    .filter(Boolean)
    .join(':');
  const baseCacheKey = `openf1:session:${sessionKey}:laps:${driverNumber ?? 'all'}`;
  const cacheKey = extraParts ? `${baseCacheKey}:${extraParts}` : baseCacheKey;
  return fetchOpenF1Endpoint(
    'laps',
    {
      session_key: query.session_key?.trim() ?? sessionKey,
      meeting_key: query.meeting_key?.trim(),
      driver_number: driverNumber,
      lap_number: query.lap_number?.trim(),
      date_start: query.date_start?.trim(),
      date_end: query.date_end?.trim(),
    },
    cacheKey,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionWeatherProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 30 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'weather',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:weather`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionRaceControlProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 15 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'race_control',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:race_control`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionPositionProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 10 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'position',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:position`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionIntervalsProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 10 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'intervals',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:intervals`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionPitProxy(
  sessionKeyParam: unknown
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const ttl = sessionKey === 'latest' ? 15 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'pit',
    { session_key: sessionKey },
    `openf1:session:${sessionKey}:pit`,
    ttl,
    numericKey
  );
}

export function getOpenF1SessionCarDataProxy(
  sessionKeyParam: unknown,
  driverNumber: string
): Promise<F1ProxyResponse> {
  const sessionKey = validateSessionKeyParam(sessionKeyParam);
  const drv = Number(driverNumber);
  if (!Number.isInteger(drv) || drv < 0) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      'Query parameter "driver_number" must be a valid integer.'
    );
  }
  const ttl = sessionKey === 'latest' ? 10 : 300;
  const numericKey = sessionKey === 'latest' ? undefined : Number(sessionKey);
  return fetchOpenF1Endpoint(
    'car_data',
    { session_key: sessionKey, driver_number: driverNumber },
    `openf1:session:${sessionKey}:car_data:${driverNumber}`,
    ttl,
    numericKey
  );
}
