import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/httpError.js';

const ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const VALID_ROLES = new Set(['admin', 'member', 'viewer']);
const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH']);

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const ISO_8601_DATE_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f]/;
const MAX_STRING_QUERY_LENGTH = 100;

export function requireJsonContentType(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!METHODS_WITH_BODY.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const contentLength = Number(req.header('content-length') ?? '0');
  const hasTransferEncoding = Boolean(req.header('transfer-encoding'));
  if (contentLength === 0 && !hasTransferEncoding) {
    next();
    return;
  }

  const contentType = req.header('content-type') ?? '';
  if (
    !contentType.includes('application/json') &&
    !contentType.includes('application/x-www-form-urlencoded')
  ) {
    next(
      new HttpError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Content-Type must be application/json or application/x-www-form-urlencoded.'
      )
    );
    return;
  }

  next();
}

export function validateUserIdParam(
  _req: Request,
  _res: Response,
  next: NextFunction,
  id: string
): void {
  if (!id || !ID_REGEX.test(id)) {
    next(new HttpError(400, 'INVALID_ID', 'Invalid user ID format.'));
    return;
  }
  next();
}

export function validateUsersQuery(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const { role, limit } = req.query;

  if (role !== undefined) {
    if (typeof role !== 'string' || !VALID_ROLES.has(role)) {
      next(
        new HttpError(
          400,
          'VALIDATION_ERROR',
          'Field "role" must be one of: admin, member, viewer.'
        )
      );
      return;
    }
  }

  if (limit !== undefined) {
    const parsed = Number(limit);
    if (
      typeof limit !== 'string' ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 100
    ) {
      next(
        new HttpError(
          400,
          'INVALID_QUERY',
          'Query parameter "limit" must be an integer between 1 and 100.'
        )
      );
      return;
    }
  }

  next();
}

function readSingleQueryString(req: Request, key: string): string | undefined {
  const raw = req.query[key];
  if (raw === undefined) {
    return undefined;
  }
  if (Array.isArray(raw) || typeof raw !== 'string') {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be a single string value.`
    );
  }
  return raw;
}

function validatePositiveIntQuery(
  req: Request,
  key: string,
  options?: { min?: number; max?: number }
): void {
  const raw = readSingleQueryString(req, key);
  if (raw === undefined) {
    return;
  }
  const trimmed = raw.trim();
  if (!POSITIVE_INT_REGEX.test(trimmed)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be a positive integer.`
    );
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" is out of range.`
    );
  }
  if (options?.min !== undefined && num < options.min) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be at least ${options.min}.`
    );
  }
  if (options?.max !== undefined && num > options.max) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be at most ${options.max}.`
    );
  }
}

function validateSessionKeyQuery(req: Request, key: string): void {
  const raw = readSingleQueryString(req, key);
  if (raw === undefined) {
    return;
  }
  const trimmed = raw.trim();
  if (trimmed === 'latest') {
    return;
  }
  if (!POSITIVE_INT_REGEX.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be "latest" or a positive integer.`
    );
  }
}

function validateNonEmptyStringQuery(req: Request, key: string): void {
  const raw = readSingleQueryString(req, key);
  if (raw === undefined) {
    return;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be a non-empty string.`
    );
  }
  if (trimmed.length > MAX_STRING_QUERY_LENGTH) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must not exceed ${MAX_STRING_QUERY_LENGTH} characters.`
    );
  }
  if (CONTROL_CHARS_REGEX.test(trimmed)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" contains invalid control characters.`
    );
  }
}

function validateIsoDateQuery(req: Request, key: string): number | undefined {
  const raw = readSingleQueryString(req, key);
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  const match = ISO_8601_DATE_REGEX.exec(trimmed);
  if (!match) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be a valid ISO 8601 date or timestamp.`
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() + 1 !== month ||
    calendarCheck.getUTCDate() !== day
  ) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" is not a valid calendar date.`
    );
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      `Query parameter "${key}" must be a valid ISO 8601 date or timestamp.`
    );
  }
  return timestamp;
}

function validateDateRange(req: Request): void {
  const startMs = validateIsoDateQuery(req, 'date_start');
  const endMs = validateIsoDateQuery(req, 'date_end');
  if (startMs !== undefined && endMs !== undefined && startMs > endMs) {
    throw new HttpError(
      400,
      'INVALID_QUERY',
      'Query parameter "date_start" must not be later than "date_end".'
    );
  }
}

export function validateOpenF1SessionsQuery(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  try {
    validateSessionKeyQuery(req, 'session_key');
    validatePositiveIntQuery(req, 'meeting_key');
    validatePositiveIntQuery(req, 'year', {
      min: 1950,
      max: new Date().getUTCFullYear() + 2,
    });
    validateNonEmptyStringQuery(req, 'country_name');
    validateNonEmptyStringQuery(req, 'session_name');
    validateNonEmptyStringQuery(req, 'session_type');
    validateDateRange(req);
    next();
  } catch (err) {
    next(err);
  }
}

export function validateOpenF1LapsQuery(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  try {
    validateSessionKeyQuery(req, 'session_key');
    validatePositiveIntQuery(req, 'meeting_key');
    validatePositiveIntQuery(req, 'driver_number');
    validatePositiveIntQuery(req, 'lap_number');
    validateDateRange(req);
    next();
  } catch (err) {
    next(err);
  }
}
