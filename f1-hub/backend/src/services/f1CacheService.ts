import mongoose from 'mongoose';
import {
  F1ApiCacheModel,
  type F1CacheSource,
  type IF1ApiCache,
} from '../models/mongo/F1ApiCacheModel.js';

export const DEFAULT_CACHE_TTL_SECONDS = 300;

export interface SetCachedDataInput<T = unknown> {
  cacheKey: string;
  source: F1CacheSource;
  endpoint: string;
  payload: T;
  ttlSeconds?: number;
  season?: number;
  round?: number;
  sessionKey?: number;
}

export interface GetOrFetchCachedOptions<T> {
  cacheKey: string;
  source: F1CacheSource;
  endpoint: string;
  fetcher: () => Promise<T>;
  ttlSeconds?: number;
  season?: number;
  round?: number;
  sessionKey?: number;
}

export interface CachedFetchResult<T> {
  data: T;
  fromCache: boolean;
}

export interface CacheStoreAdapter {
  isReady(): boolean;
  findValidByKey(cacheKey: string, now: Date): Promise<IF1ApiCache | null>;
  upsert(doc: IF1ApiCache): Promise<void>;
  deleteByKey(cacheKey: string): Promise<boolean>;
}

const mongooseCacheStore: CacheStoreAdapter = {
  isReady(): boolean {
    return mongoose.connection.readyState === 1;
  },

  async findValidByKey(cacheKey: string, now: Date): Promise<IF1ApiCache | null> {
    const doc = await F1ApiCacheModel.findOne({
      cacheKey,
      expiresAt: { $gt: now },
    }).lean<IF1ApiCache | null>();
    return doc;
  },

  async upsert(doc: IF1ApiCache): Promise<void> {
    await F1ApiCacheModel.findOneAndUpdate(
      { cacheKey: doc.cacheKey },
      { $set: doc },
      { upsert: true, new: true, runValidators: true }
    );
  },

  async deleteByKey(cacheKey: string): Promise<boolean> {
    const res = await F1ApiCacheModel.deleteOne({ cacheKey });
    return (res.deletedCount ?? 0) > 0;
  },
};

let activeStore: CacheStoreAdapter = mongooseCacheStore;

export function setCacheStoreAdapter(adapter: CacheStoreAdapter): void {
  activeStore = adapter;
}

export function resetCacheStoreAdapter(): void {
  activeStore = mongooseCacheStore;
}

function logCacheWarning(operation: string, cacheKey: string, err: unknown): void {
  const message = err instanceof Error ? err.message : 'Unknown error';
  console.warn(`[F1Cache] ${operation} failed for key "${cacheKey}": ${message}`);
}

export async function getCachedData<T = unknown>(
  cacheKey: string
): Promise<T | null> {
  if (!cacheKey || !cacheKey.trim() || !activeStore.isReady()) {
    return null;
  }

  try {
    const now = new Date();
    const doc = await activeStore.findValidByKey(cacheKey.trim(), now);
    if (!doc || doc.expiresAt <= now) {
      return null;
    }
    return doc.payload as T;
  } catch (err) {
    logCacheWarning('Read', cacheKey, err);
    return null;
  }
}

export async function setCachedData<T = unknown>(
  input: SetCachedDataInput<T>
): Promise<boolean> {
  if (!input.cacheKey || !input.cacheKey.trim() || !activeStore.isReady()) {
    return false;
  }

  const ttl =
    typeof input.ttlSeconds === 'number' && input.ttlSeconds > 0
      ? input.ttlSeconds
      : DEFAULT_CACHE_TTL_SECONDS;

  const fetchedAt = new Date();
  const expiresAt = new Date(fetchedAt.getTime() + ttl * 1000);

  const doc: IF1ApiCache = {
    cacheKey: input.cacheKey.trim(),
    source: input.source,
    endpoint: input.endpoint.trim(),
    ...(input.season !== undefined ? { season: input.season } : {}),
    ...(input.round !== undefined ? { round: input.round } : {}),
    ...(input.sessionKey !== undefined ? { sessionKey: input.sessionKey } : {}),
    payload: input.payload,
    fetchedAt,
    expiresAt,
  };

  try {
    await activeStore.upsert(doc);
    return true;
  } catch (err) {
    logCacheWarning('Write', input.cacheKey, err);
    return false;
  }
}

export async function deleteCachedData(cacheKey: string): Promise<boolean> {
  if (!cacheKey || !cacheKey.trim() || !activeStore.isReady()) {
    return false;
  }

  try {
    return await activeStore.deleteByKey(cacheKey.trim());
  } catch (err) {
    logCacheWarning('Delete', cacheKey, err);
    return false;
  }
}

export async function getOrFetchCachedData<T>(
  options: GetOrFetchCachedOptions<T>
): Promise<CachedFetchResult<T>> {
  const cached = await getCachedData<T>(options.cacheKey);
  if (cached !== null) {
    return { data: cached, fromCache: true };
  }

  const fresh = await options.fetcher();

  await setCachedData({
    cacheKey: options.cacheKey,
    source: options.source,
    endpoint: options.endpoint,
    payload: fresh,
    ttlSeconds: options.ttlSeconds,
    season: options.season,
    round: options.round,
    sessionKey: options.sessionKey,
  });

  return { data: fresh, fromCache: false };
}
