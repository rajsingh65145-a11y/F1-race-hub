import type { Request, Response } from 'express';
import {
  ipKeyGenerator,
  rateLimit,
  type RateLimitRequestHandler,
} from 'express-rate-limit';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export interface RateLimiterOptions {
  windowMs: number;
  limit: number;
}

/**
 * Creates a standardized HTTP rate limiter backed by express-rate-limit's
 * in-memory store (per-process; not shared across multiple server instances).
 */
export function createRateLimiter(
  options: RateLimiterOptions
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) =>
      ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? '127.0.0.1'),
    handler: (req: Request, res: Response) => {
      const rateInfo = (
        req as Request & { rateLimit?: { resetTime?: Date } }
      ).rateLimit;
      const retryAfterSeconds = rateInfo?.resetTime
        ? Math.max(1, Math.ceil((rateInfo.resetTime.getTime() - Date.now()) / 1000))
        : Math.ceil(options.windowMs / 1000);

      res
        .status(429)
        .set('Retry-After', String(retryAfterSeconds))
        .json({
          success: false,
          message: 'Too many requests. Please try again later.',
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
          },
        });
    },
  });
}

// General API: 300 requests per 15 minutes per IP
export const generalApiLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 300,
});

// Login: 10 requests per 15 minutes per IP
export const loginLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
});

// Registration: 5 requests per hour per IP
export const registerLimiter = createRateLimiter({
  windowMs: ONE_HOUR_MS,
  limit: 5,
});

// Refresh: 30 requests per 15 minutes per IP
export const refreshLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 30,
});

// Forgot password: 5 requests per 15 minutes per IP
export const forgotPasswordLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 5,
});

// Verify reset OTP: 10 requests per 15 minutes per IP
export const verifyOtpLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
});

// Reset password: 10 requests per 15 minutes per IP
export const resetPasswordLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
});
