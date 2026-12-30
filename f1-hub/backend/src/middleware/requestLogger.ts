import { appendFile, mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

export interface HttpLogRecord {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  requestId?: string;
  method: string;
  path: string;
  query?: string;
  statusCode: number;
  durationMs: number;
  userAgent?: string;
}

export type LogSink = (record: HttpLogRecord, serializedJsonLine: string) => void;

const SENSITIVE_QUERY_KEYS = new Set([
  'password',
  'pass',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'apikey',
  'api_key',
  'authorization',
  'csrf',
  'csrftoken',
]);

const MAX_PENDING_LOG_WRITES = 100;
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024; // 5 MB rotation threshold
const DEFAULT_DEV_JSONL_FILE = 'src/data/requests.jsonl';

let pendingWrites = 0;
let writeQueue: Promise<void> = Promise.resolve();
let customSink: LogSink | null = null;

export function setLogSink(sink: LogSink | null): void {
  customSink = sink;
}

export function resetLogSink(): void {
  customSink = null;
}

export function sanitizeUrlParts(rawUrl: string): {
  path: string;
  query?: string;
} {
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    for (const key of parsed.searchParams.keys()) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    const qs = parsed.searchParams.toString();
    return {
      path: parsed.pathname,
      ...(qs ? { query: qs } : {}),
    };
  } catch {
    return { path: rawUrl.split('?')[0] ?? '/' };
  }
}

async function appendJsonLineWithRotation(
  filePath: string,
  line: string,
  maxBytes: number = MAX_LOG_FILE_BYTES
): Promise<void> {
  const resolved = path.resolve(process.cwd(), filePath);
  await mkdir(path.dirname(resolved), { recursive: true });

  try {
    const info = await stat(resolved);
    if (info.size >= maxBytes) {
      await rename(resolved, `${resolved}.1`);
    }
  } catch {
    // File does not exist yet; appendFile will create it
  }

  await appendFile(resolved, `${line}\n`, { encoding: 'utf8' });
}

function enqueueDevFileLog(line: string): void {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.DISABLE_FILE_LOGGING === 'true'
  ) {
    return;
  }

  if (pendingWrites >= MAX_PENDING_LOG_WRITES) {
    return;
  }

  const targetFile = process.env.REQUEST_LOG_FILE ?? DEFAULT_DEV_JSONL_FILE;
  pendingWrites += 1;

  writeQueue = writeQueue
    .then(async () => {
      await appendJsonLineWithRotation(targetFile, line);
    })
    .catch(() => {
      // Never crash or block request handling if disk logging fails
    })
    .finally(() => {
      pendingWrites = Math.max(0, pendingWrites - 1);
    });
}

export function flushPendingLogs(): Promise<void> {
  return writeQueue;
}

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const start = process.hrtime.bigint();
  const timestamp = new Date().toISOString();
  const { path: cleanPath, query } = sanitizeUrlParts(req.originalUrl || req.url);

  res.on('finish', () => {
    const elapsedNs = process.hrtime.bigint() - start;
    const durationMs = Math.max(0, Math.round(Number(elapsedNs) / 1_000_000));
    const statusCode = res.statusCode;
    const level: HttpLogRecord['level'] =
      statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

    const rawUa = req.header('user-agent');
    const userAgent =
      typeof rawUa === 'string' && rawUa.trim() !== ''
        ? rawUa.trim().slice(0, 120)
        : undefined;

    const record: HttpLogRecord = {
      timestamp,
      level,
      ...(req.requestId ? { requestId: req.requestId } : {}),
      method: req.method,
      path: cleanPath,
      ...(query ? { query } : {}),
      statusCode,
      durationMs,
      ...(userAgent ? { userAgent } : {}),
    };

    const jsonLine = JSON.stringify(record);

    if (customSink) {
      try {
        customSink(record, jsonLine);
      } catch {
        // Ignore sink errors so logging never crashes the server
      }
    }

    if (process.env.NODE_ENV === 'production') {
      console.log(jsonLine);
      return;
    }

    const displayUrl = query ? `${cleanPath}?${query}` : cleanPath;
    console.log(
      `[${timestamp.slice(0, 10)}] ${req.method} ${displayUrl} ${statusCode} - ${durationMs}ms`
    );

    enqueueDevFileLog(jsonLine);
  });

  next();
}
