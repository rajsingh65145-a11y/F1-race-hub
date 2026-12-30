import type { NextFunction, Request, Response } from 'express';

export function maintenanceMode(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const isMaintenance =
    (process.env.MAINTENANCE_MODE ?? 'false').toLowerCase() === 'true';

  if (!isMaintenance || req.path === '/health') {
    next();
    return;
  }

  res.status(503).json({
    success: false,
    code: 'SERVICE_UNAVAILABLE',
    error: 'F1 Hub Backend is currently in maintenance mode. Please try again later.',
    requestId: req.requestId,
  });
}
