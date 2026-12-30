import { PrismaClient } from '@prisma/client';
import { getEnvConfig, validateDatabaseConfig } from './env.js';

declare global {
  var __prismaClient: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  const { nodeEnv } = getEnvConfig();
  return new PrismaClient({
    log: nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export const prisma: PrismaClient =
  globalThis.__prismaClient ?? createPrismaClient();

if (getEnvConfig().nodeEnv !== 'production') {
  globalThis.__prismaClient = prisma;
}

export async function connectDatabase(): Promise<void> {
  validateDatabaseConfig();
  await prisma.$connect();
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export async function checkDatabaseHealth(): Promise<{
  status: 'connected' | 'disconnected';
}> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'connected' };
  } catch {
    return { status: 'disconnected' };
  }
}
