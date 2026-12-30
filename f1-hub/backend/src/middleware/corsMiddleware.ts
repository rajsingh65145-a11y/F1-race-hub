import cors from 'cors';
import type { RequestHandler } from 'express';
import { getEnvConfig } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

function getAllowedOrigins(): string[] {
  const { frontendUrl } = getEnvConfig();
  if (!frontendUrl.trim()) {
    return [];
  }
  return frontendUrl
    .split(',')
    .map((origin) => {
      const trimmed = origin.trim();
      if (!trimmed) {
        return '';
      }
      try {
        return new URL(trimmed).origin;
      } catch {
        return trimmed;
      }
    })
    .filter(Boolean);
}

export function createCorsMiddleware(): RequestHandler {
  return cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (curl, server-to-server, test runners)
      if (!origin) {
        callback(null, true);
        return;
      }

      const allowed = getAllowedOrigins();
      if (allowed.includes(origin)) {
        callback(null, true);
        return;
      }

      if (process.env.NODE_ENV !== 'production' && origin.startsWith('http://localhost:')) {
        callback(null, true);
        return;
      }

      callback(
        new HttpError(403, 'CORS_FORBIDDEN', `Origin "${origin}" is not allowed by CORS.`)
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'X-API-Version',
      'X-CSRF-Token',
    ],
    exposedHeaders: ['X-Request-ID', 'X-API-Version', 'X-CSRF-Token'],
    optionsSuccessStatus: 204,
  });
}
