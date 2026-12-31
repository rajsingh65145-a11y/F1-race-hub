import { randomBytes } from 'node:crypto';

export interface AppEnvironment {
  nodeEnv: string;
  port: number;
  appName: string;
  frontendUrl: string;
  maintenanceMode: boolean;
  databaseUrl: string;
  mongodbUri: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlDays: number;
  logFile: string;
  jolpicaBaseUrl: string;
  openf1BaseUrl: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  brevoApiKey: string;
  emailWebhookUrl: string;
  emailWebhookSecret: string;
}

const DEV_EPHEMERAL_ACCESS_SECRET = randomBytes(32).toString('hex');
const DEV_EPHEMERAL_REFRESH_SECRET = randomBytes(32).toString('hex');

export function getEnvConfig(): AppEnvironment {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const ttlDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? '7');

  return {
    nodeEnv,
    port: Number(process.env.PORT) || 4000,
    appName: process.env.APP_NAME ?? 'f1-hub-backend',
    frontendUrl:
      process.env.FRONTEND_URL?.trim() ||
      (nodeEnv === 'production' ? '' : 'http://localhost:5173'),
    maintenanceMode:
      (process.env.MAINTENANCE_MODE ?? 'false').toLowerCase() === 'true',
    databaseUrl: process.env.DATABASE_URL ?? '',
    mongodbUri: process.env.MONGODB_URI ?? '',
    jwtAccessSecret:
      process.env.JWT_ACCESS_SECRET ||
      (nodeEnv === 'production' ? '' : DEV_EPHEMERAL_ACCESS_SECRET),
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      (nodeEnv === 'production' ? '' : DEV_EPHEMERAL_REFRESH_SECRET),
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTokenTtlDays:
      Number.isFinite(ttlDays) && ttlDays > 0 ? ttlDays : 7,
    logFile: process.env.LOG_FILE ?? 'src/data/logs.json',
    jolpicaBaseUrl:
      process.env.JOLPICA_BASE_URL ?? 'https://api.jolpi.ca/ergast/f1/',
    openf1BaseUrl:
      process.env.OPENF1_BASE_URL ?? 'https://api.openf1.org/v1/',
    smtpHost: (process.env.SMTP_HOST ?? '').trim(),
    smtpPort: Number(process.env.SMTP_PORT) || 587,
    smtpSecure: (process.env.SMTP_SECURE ?? 'false').toLowerCase() === 'true',
    smtpUser: (process.env.SMTP_USER ?? '').trim(),
    smtpPass: process.env.SMTP_PASS ?? '',
    smtpFrom: (process.env.SMTP_FROM ?? '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY ?? '').trim(),
    emailWebhookUrl: (process.env.EMAIL_WEBHOOK_URL ?? '').trim(),
    emailWebhookSecret: process.env.EMAIL_WEBHOOK_SECRET ?? '',
  };
}

export function validateDatabaseConfig(): string {
  const { databaseUrl } = getEnvConfig();
  if (!databaseUrl || databaseUrl.trim() === '') {
    throw new Error(
      'Missing DATABASE_URL environment variable. Configure PostgreSQL connection string in .env.'
    );
  }
  if (
    !databaseUrl.startsWith('postgresql://') &&
    !databaseUrl.startsWith('postgres://')
  ) {
    throw new Error(
      'Invalid DATABASE_URL format. Expected a PostgreSQL connection string starting with postgresql:// or postgres://.'
    );
  }
  return databaseUrl;
}

export function validateMongoConfig(): string | null {
  const { mongodbUri } = getEnvConfig();
  const trimmed = mongodbUri.trim();

  if (!trimmed) {
    return null;
  }

  if (
    !trimmed.startsWith('mongodb://') &&
    !trimmed.startsWith('mongodb+srv://')
  ) {
    throw new Error(
      'Invalid MONGODB_URI format. Expected a MongoDB connection string starting with mongodb:// or mongodb+srv://.'
    );
  }

  return trimmed;
}

export function validateAuthConfig(): {
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
} {
  const { nodeEnv, jwtAccessSecret, jwtRefreshSecret } = getEnvConfig();

  if (nodeEnv === 'production') {
    if (!jwtAccessSecret || jwtAccessSecret.length < 32) {
      throw new Error(
        'JWT_ACCESS_SECRET must be at least 32 characters in production.'
      );
    }
    if (!jwtRefreshSecret || jwtRefreshSecret.length < 32) {
      throw new Error(
        'JWT_REFRESH_SECRET must be at least 32 characters in production.'
      );
    }
  }

  return { jwtAccessSecret, jwtRefreshSecret };
}

function isLoopbackOrLocalhost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized === '0.0.0.0' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized)
  );
}

export function validateFrontendConfig(): string[] {
  const { nodeEnv, frontendUrl } = getEnvConfig();
  const entries = frontendUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    if (nodeEnv === 'production') {
      throw new Error(
        'Missing FRONTEND_URL environment variable. Production requires an explicit FRONTEND_URL.'
      );
    }
    return ['http://localhost:5173'];
  }

  const validatedOrigins: string[] = [];

  for (const entry of entries) {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(
        'Invalid FRONTEND_URL format. Expected a valid http:// or https:// URL.'
      );
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(
        'Invalid FRONTEND_URL protocol. Expected http:// or https://.'
      );
    }

    if (nodeEnv === 'production' && isLoopbackOrLocalhost(parsed.hostname)) {
      throw new Error(
        'Invalid FRONTEND_URL for production. Localhost and loopback origins are not allowed in production.'
      );
    }

    validatedOrigins.push(parsed.origin);
  }

  return validatedOrigins;
}
