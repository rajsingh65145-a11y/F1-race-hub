import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/httpError.js';

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    return;
  }

  const requestId = req.requestId;

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
      requestId,
    });
    return;
  }

  const parserErr = err as BodyParserError | undefined;
  if (
    parserErr?.type === 'entity.too.large' ||
    parserErr?.status === 413 ||
    parserErr?.statusCode === 413
  ) {
    res.status(413).json({
      success: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Request body exceeds maximum allowed size of 65536 bytes.',
      requestId,
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    (parserErr?.status === 400 || parserErr?.statusCode === 400)
  ) {
    res.status(400).json({
      success: false,
      code: 'INVALID_JSON',
      error: 'Invalid JSON payload.',
      requestId,
    });
    return;
  }

  console.error(`[${requestId ?? 'no-req-id'}] Unhandled server error:`, err);
  res.status(500).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    error: 'An unexpected internal server error occurred.',
    requestId,
  });
}
