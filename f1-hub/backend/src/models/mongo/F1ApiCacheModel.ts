import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export type F1CacheSource = 'jolpica' | 'openf1';

export const F1_CACHE_SOURCES: readonly F1CacheSource[] = ['jolpica', 'openf1'];

export interface IF1ApiCache {
  cacheKey: string;
  source: F1CacheSource;
  endpoint: string;
  season?: number;
  round?: number;
  sessionKey?: number;
  payload: unknown;
  fetchedAt: Date;
  expiresAt: Date;
}

export type F1ApiCacheDocument = HydratedDocument<IF1ApiCache>;

const f1ApiCacheSchema = new Schema<IF1ApiCache>(
  {
    cacheKey: {
      type: String,
      required: [true, 'cacheKey is required'],
      trim: true,
      minlength: [1, 'cacheKey cannot be empty'],
    },
    source: {
      type: String,
      required: [true, 'source is required'],
      enum: {
        values: F1_CACHE_SOURCES,
        message: 'source must be either "jolpica" or "openf1"',
      },
    },
    endpoint: {
      type: String,
      required: [true, 'endpoint is required'],
      trim: true,
      minlength: [1, 'endpoint cannot be empty'],
    },
    season: {
      type: Number,
      min: [1950, 'season must be 1950 or later'],
      required: false,
    },
    round: {
      type: Number,
      min: [1, 'round must be at least 1'],
      required: false,
    },
    sessionKey: {
      type: Number,
      min: [1, 'sessionKey must be positive'],
      required: false,
    },
    payload: {
      type: Schema.Types.Mixed,
      required: [true, 'payload is required'],
    },
    fetchedAt: {
      type: Date,
      default: () => new Date(),
    },
    expiresAt: {
      type: Date,
      required: [true, 'expiresAt is required'],
    },
  },
  {
    collection: 'f1_api_cache',
    versionKey: false,
  }
);

f1ApiCacheSchema.index({ cacheKey: 1 }, { unique: true });
f1ApiCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
f1ApiCacheSchema.index({ source: 1, season: 1 });

export const F1ApiCacheModel: Model<IF1ApiCache> =
  (mongoose.models.F1ApiCache as Model<IF1ApiCache> | undefined) ??
  mongoose.model<IF1ApiCache>('F1ApiCache', f1ApiCacheSchema);
