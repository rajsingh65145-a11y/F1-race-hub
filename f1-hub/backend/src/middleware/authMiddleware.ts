import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../models/User.js';
import {
  ACCESS_COOKIE_NAME,
  verifyAccessToken,
  type AuthUserPayload,
} from '../services/authService.js';
import { HttpError } from '../utils/httpError.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserPayload;
    }
  }
}

function extractAccessToken(req: Request): string | null {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim() !== '') {
    return cookieToken.trim();
  }

  const authHeader = req.header('authorization');
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      return token;
    }
  }

  return null;
}

export function authenticateUser(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const token = extractAccessToken(req);
  if (!token) {
    next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    return;
  }

  try {
    req.authUser = verifyAccessToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.'));
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      next(
        new HttpError(
          403,
          'FORBIDDEN',
          'You do not have permission to perform this action.'
        )
      );
      return;
    }

    next();
  };
}

export function authorizeSelfOrAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    return;
  }

  const targetId = Array.isArray(req.params.id)
    ? req.params.id[0]
    : req.params.id;

  if (req.authUser.role === 'admin' || req.authUser.id === targetId) {
    next();
    return;
  }

  next(
    new HttpError(
      403,
      'FORBIDDEN',
      'You are not authorized to access or modify another user.'
    )
  );
}
