import { pathToFileURL } from 'node:url';
import 'dotenv/config';
import {
  getEnvConfig,
  validateAuthConfig,
  validateDatabaseConfig,
  validateFrontendConfig,
  validateMongoConfig,
} from './config/env.js';
import { connectMongo, disconnectMongo } from './config/mongo.js';
import { connectDatabase, disconnectDatabase } from './config/prisma.js';
import { startServer } from './server.js';
import {
  appendToJsonArray,
  readJson,
  updateJson,
} from './utils/fileSystem.js';

interface AppConfig {
  appName: string;
  version: string;
  cacheTtlSeconds: number;
  lastBootAt: string | null;
}

interface LogRecord {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  env: string;
  message: string;
}

interface UserRecord {
  id: string;
  username: string;
  favouriteDriver: string;
  favouriteTeam: string;
  createdAt: string;
}

export interface BootstrapDependencies {
  connectPostgres: () => Promise<void>;
  disconnectPostgres: () => Promise<void>;
  connectMongo: () => Promise<boolean>;
  disconnectMongo: () => Promise<void>;
  startHttpServer: (port: number) => Promise<unknown>;
  runFsTasks: boolean;
}

const defaultBootstrapDeps: BootstrapDependencies = {
  connectPostgres: connectDatabase,
  disconnectPostgres: disconnectDatabase,
  connectMongo,
  disconnectMongo,
  startHttpServer: startServer,
  runFsTasks: true,
};

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unknown error';
  return raw.replace(/(postgresql|postgres|mongodb\+srv|mongodb):\/\/\S+/gi, '[REDACTED_URI]');
}

async function cleanupResources(deps: BootstrapDependencies): Promise<void> {
  await Promise.allSettled([
    deps.disconnectPostgres(),
    deps.disconnectMongo(),
  ]);
}

export async function bootstrap(
  customDeps: Partial<BootstrapDependencies> = {}
): Promise<void> {
  const deps: BootstrapDependencies = {
    ...defaultBootstrapDeps,
    ...customDeps,
  };

  // 1. Validate environment configuration
  const env = getEnvConfig();
  validateDatabaseConfig();
  validateFrontendConfig();
  validateAuthConfig();
  validateMongoConfig();

  // 2. Initialize required PostgreSQL connection
  try {
    await deps.connectPostgres();
    console.log('PostgreSQL database connected via Prisma.');
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(err);
    if (env.nodeEnv === 'production') {
      console.error(
        'Fatal: Failed to connect to required PostgreSQL database in production:',
        safeMsg
      );
      await cleanupResources(deps);
      throw new Error(`Required PostgreSQL connection failed: ${safeMsg}`);
    }
    console.error(
      'Warning: Could not connect to PostgreSQL on startup (development mode). Verify DATABASE_URL and that PostgreSQL is running.',
      safeMsg
    );
  }

  // 3. Attempt optional MongoDB connection
  try {
    const connected = await deps.connectMongo();
    if (connected) {
      console.log('MongoDB database connected via Mongoose.');
    }
  } catch (err) {
    console.warn(
      'Warning: Could not connect to MongoDB on startup. Continuing in degraded cache mode.',
      sanitizeErrorMessage(err)
    );
  }

  // 4. Optional local FS metadata/log tasks in non-production
  if (deps.runFsTasks && env.nodeEnv !== 'production') {
    try {
      const config = await updateJson<AppConfig>(
        'src/data/appConfig.json',
        (current) => ({
          ...current,
          lastBootAt: new Date().toISOString(),
        }),
        {
          defaultValue: {
            appName: env.appName,
            version: '1.0.0',
            cacheTtlSeconds: 300,
            lastBootAt: null,
          },
        }
      );

      const users = await readJson<UserRecord[]>('src/data/users.json', {
        fallback: [],
      });

      await appendToJsonArray<LogRecord>(env.logFile, {
        timestamp: new Date().toISOString(),
        level: 'INFO',
        env: env.nodeEnv,
        message: `Backend Express server starting on port ${env.port} (${config.appName} v${config.version})`,
      });

      console.log(`Environment: ${env.nodeEnv} | FS sample records: ${users.length}`);
    } catch (fsErr) {
      console.warn(
        'Warning: Local FS startup logging skipped:',
        sanitizeErrorMessage(fsErr)
      );
    }
  }

  // 5. Initialize HTTP server & start accepting requests
  try {
    await deps.startHttpServer(env.port);
  } catch (serverErr) {
    await cleanupResources(deps);
    throw serverErr;
  }
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  bootstrap().catch((err) => {
    console.error('Failed to start backend:', sanitizeErrorMessage(err));
    process.exit(1);
  });
}
