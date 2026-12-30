import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

export interface TelemetryStint {
  stintNumber: number;
  compound: string;
  lapStart: number;
  lapEnd: number | null;
}

export interface TelemetryLap {
  lapNumber: number;
  duration: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
}

export interface TelemetryPitStop {
  lapNumber: number;
  duration: number | null;
}

export interface TelemetryWeatherSummary {
  airTemp?: number;
  trackTemp?: number;
  humidity?: number;
  rainfall?: number;
}

export interface IRaceTelemetry {
  sessionKey: number;
  meetingKey: number;
  year: number;
  circuitShortName?: string;
  sessionName: string;
  driverNumber: number;
  stints: TelemetryStint[];
  laps: TelemetryLap[];
  pitStops: TelemetryPitStop[];
  weatherSummary?: TelemetryWeatherSummary;
  updatedAt: Date;
}

export type RaceTelemetryDocument = HydratedDocument<IRaceTelemetry>;

const stintSchema = new Schema<TelemetryStint>(
  {
    stintNumber: { type: Number, required: true, min: 1 },
    compound: { type: String, required: true, trim: true },
    lapStart: { type: Number, required: true, min: 1 },
    lapEnd: { type: Number, default: null, min: 1 },
  },
  { _id: false }
);

const lapSchema = new Schema<TelemetryLap>(
  {
    lapNumber: { type: Number, required: true, min: 1 },
    duration: { type: Number, default: null, min: 0 },
    s1: { type: Number, default: null, min: 0 },
    s2: { type: Number, default: null, min: 0 },
    s3: { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const pitStopSchema = new Schema<TelemetryPitStop>(
  {
    lapNumber: { type: Number, required: true, min: 1 },
    duration: { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const weatherSummarySchema = new Schema<TelemetryWeatherSummary>(
  {
    airTemp: { type: Number, required: false },
    trackTemp: { type: Number, required: false },
    humidity: { type: Number, min: 0, max: 100, required: false },
    rainfall: { type: Number, min: 0, required: false },
  },
  { _id: false }
);

const raceTelemetrySchema = new Schema<IRaceTelemetry>(
  {
    sessionKey: {
      type: Number,
      required: [true, 'sessionKey is required'],
      min: [1, 'sessionKey must be positive'],
    },
    meetingKey: {
      type: Number,
      required: [true, 'meetingKey is required'],
      min: [1, 'meetingKey must be positive'],
    },
    year: {
      type: Number,
      required: [true, 'year is required'],
      min: [1950, 'year must be 1950 or later'],
    },
    circuitShortName: {
      type: String,
      trim: true,
      required: false,
    },
    sessionName: {
      type: String,
      required: [true, 'sessionName is required'],
      trim: true,
      minlength: [1, 'sessionName cannot be empty'],
    },
    driverNumber: {
      type: Number,
      required: [true, 'driverNumber is required'],
      min: [0, 'driverNumber cannot be negative'],
    },
    stints: {
      type: [stintSchema],
      default: [],
    },
    laps: {
      type: [lapSchema],
      default: [],
    },
    pitStops: {
      type: [pitStopSchema],
      default: [],
    },
    weatherSummary: {
      type: weatherSummarySchema,
      required: false,
    },
    updatedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    collection: 'race_telemetry',
    versionKey: false,
  }
);

raceTelemetrySchema.index({ sessionKey: 1, driverNumber: 1 }, { unique: true });
raceTelemetrySchema.index({ year: 1, meetingKey: 1 });

export const RaceTelemetryModel: Model<IRaceTelemetry> =
  (mongoose.models.RaceTelemetry as Model<IRaceTelemetry> | undefined) ??
  mongoose.model<IRaceTelemetry>('RaceTelemetry', raceTelemetrySchema);
