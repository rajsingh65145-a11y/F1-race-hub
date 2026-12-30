import { checkMongoHealth } from '../config/mongo.js';
import { checkDatabaseHealth } from '../config/prisma.js';

export type DependencyStatus = 'connected' | 'disconnected';
export type AppHealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface HealthCheckReport {
  httpStatus: 200 | 503;
  body: {
    success: boolean;
    status: AppHealthStatus;
    dependencies: {
      postgresql: DependencyStatus;
      mongodb: DependencyStatus;
    };
    uptime: number;
    timestamp: string;
  };
}

export interface HealthDependencies {
  checkPostgres: () => Promise<DependencyStatus>;
  checkMongo: () => Promise<DependencyStatus>;
  timeoutMs?: number;
}

const DEFAULT_HEALTH_TIMEOUT_MS = 2000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

const defaultDependencies: HealthDependencies = {
  async checkPostgres(): Promise<DependencyStatus> {
    const res = await checkDatabaseHealth();
    return res.status === 'connected' ? 'connected' : 'disconnected';
  },
  async checkMongo(): Promise<DependencyStatus> {
    const res = await checkMongoHealth();
    return res.status === 'connected' ? 'connected' : 'disconnected';
  },
  timeoutMs: DEFAULT_HEALTH_TIMEOUT_MS,
};

let activeDependencies: HealthDependencies = defaultDependencies;

export function setHealthDependencies(deps: Partial<HealthDependencies>): void {
  activeDependencies = {
    ...defaultDependencies,
    ...deps,
  };
}

export function resetHealthDependencies(): void {
  activeDependencies = defaultDependencies;
}

export async function evaluateHealth(): Promise<HealthCheckReport> {
  const timeoutMs = activeDependencies.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;

  const [postgresql, mongodb] = await Promise.all([
    withTimeout(activeDependencies.checkPostgres(), timeoutMs, 'disconnected'),
    withTimeout(activeDependencies.checkMongo(), timeoutMs, 'disconnected'),
  ]);

  const isPgConnected = postgresql === 'connected';
  const isMongoConnected = mongodb === 'connected';

  const status: AppHealthStatus = !isPgConnected
    ? 'unhealthy'
    : isMongoConnected
      ? 'healthy'
      : 'degraded';

  return {
    httpStatus: isPgConnected ? 200 : 503,
    body: {
      success: isPgConnected,
      status,
      dependencies: {
        postgresql,
        mongodb,
      },
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  };
}
