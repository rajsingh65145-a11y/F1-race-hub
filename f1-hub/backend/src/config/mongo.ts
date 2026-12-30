import mongoose from 'mongoose';
import { validateMongoConfig } from './env.js';

export type MongoHealthStatus =
  | 'connected'
  | 'disconnected'
  | 'unavailable'
  | 'not_configured';

let listenersRegistered = false;
let connectionAttempted = false;
let lastConnectFailed = false;

function registerConnectionListeners(): void {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectFailed = false;
    console.log('MongoDB connection established.');
  });

  mongoose.connection.on('disconnected', () => {
    console.log('MongoDB disconnected.');
  });

  mongoose.connection.on('error', (err: unknown) => {
    lastConnectFailed = true;
    const msg = err instanceof Error ? err.message : 'Unknown MongoDB error';
    console.error('MongoDB connection error:', msg);
  });
}

export async function connectMongo(): Promise<boolean> {
  const uri = validateMongoConfig();
  if (!uri) {
    console.log('MongoDB not configured (MONGODB_URI not set). Skipping connection.');
    return false;
  }

  registerConnectionListeners();

  // 1 = connected, 2 = connecting
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return true;
  }

  connectionAttempted = true;
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    lastConnectFailed = false;
    return true;
  } catch (err) {
    lastConnectFailed = true;
    throw err;
  }
}

export async function disconnectMongo(): Promise<void> {
  // 0 = disconnected
  if (mongoose.connection.readyState === 0) {
    return;
  }
  await mongoose.disconnect();
}

export async function checkMongoHealth(): Promise<{ status: MongoHealthStatus }> {
  let uri: string | null = null;
  try {
    uri = validateMongoConfig();
  } catch {
    return { status: 'unavailable' };
  }

  if (!uri) {
    return { status: 'not_configured' };
  }

  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      return { status: 'connected' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  if (connectionAttempted && lastConnectFailed) {
    return { status: 'unavailable' };
  }

  return { status: 'disconnected' };
}
