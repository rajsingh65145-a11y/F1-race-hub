import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      apiVersion?: string;
    }
  }
}

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.header('x-request-id');
  const id =
    typeof incoming === 'string' && incoming.trim().length > 0 && incoming.trim().length <= 64
      ? incoming.trim()
      : randomUUID();

  req.requestId = id;
  res.setHeader('X-Request-ID', id);
  next();
}
