import type { Request, Response } from 'express';

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function methodNotAllowed(allowedMethods: string[]) {
  const allowHeader = allowedMethods.join(', ');
  return (_req: Request, res: Response): void => {
    res
      .status(405)
      .set('Allow', allowHeader)
      .json({
        success: false,
        code: 'METHOD_NOT_ALLOWED',
        error: `Method not allowed. Allowed methods: ${allowHeader}`,
      });
  };
}
