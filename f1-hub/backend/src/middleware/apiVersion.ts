import type { NextFunction, Request, Response } from 'express';

const SUPPORTED_VERSIONS = new Set(['1', 'v1']);

export function apiVersionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const headerVersion = req.header('x-api-version')?.trim();
  const version =
    headerVersion && SUPPORTED_VERSIONS.has(headerVersion.toLowerCase())
      ? headerVersion.replace(/^v/i, '')
      : '1';

  req.apiVersion = version;
  res.setHeader('X-API-Version', version);
  next();
}
