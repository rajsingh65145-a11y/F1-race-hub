import helmet from 'helmet';
import type { RequestHandler } from 'express';

export function createSecurityMiddleware(): RequestHandler {
  const isProd = process.env.NODE_ENV === 'production';

  return helmet({
    // Allow frontend on another local port (e.g. :5173) to consume API responses
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: isProd ? undefined : false,
  });
}
