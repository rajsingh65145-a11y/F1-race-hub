import type { CookieOptions, Request, Response } from 'express';
import { getEnvConfig } from '../config/env.js';
import {
  CSRF_COOKIE_NAME,
  getCsrfCookieOptions,
  issueCsrfCookie,
} from '../middleware/csrfMiddleware.js';
import {
  ACCESS_COOKIE_NAME,
  getAuthenticatedProfile,  
  loginUser,
  logoutSession,
  REFRESH_COOKIE_NAME,
  refreshAuthSession,
  registerUser,
} from '../services/authService.js';
import {
  requestPasswordReset,
  resetPassword,
  verifyPasswordResetOtp,
} from '../services/passwordResetService.js';

function getAuthCookieOptions(maxAgeMs: number): CookieOptions {
  const isProd = getEnvConfig().nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
  refreshExpiresAt: Date
): string {
  res.cookie(
    ACCESS_COOKIE_NAME,
    accessToken,
    getAuthCookieOptions(15 * 60 * 1000)
  );
  res.cookie(
    REFRESH_COOKIE_NAME,
    refreshToken,
    getAuthCookieOptions(Math.max(0, refreshExpiresAt.getTime() - Date.now()))
  );
  return issueCsrfCookie(res);
}

function clearAuthCookies(res: Response): void {
  const { maxAge: _authMaxAge, ...authClearOptions } = getAuthCookieOptions(0);
  const { maxAge: _csrfMaxAge, ...csrfClearOptions } = getCsrfCookieOptions();

  res.clearCookie(ACCESS_COOKIE_NAME, authClearOptions);
  res.clearCookie(REFRESH_COOKIE_NAME, authClearOptions);
  res.clearCookie(CSRF_COOKIE_NAME, csrfClearOptions);
}

export function handleGetCsrfToken(_req: Request, res: Response): void {
  const csrfToken = issueCsrfCookie(res);
  res.status(200).json({ success: true, csrfToken });
}

export async function handleRegister(req: Request, res: Response): Promise<void> {
  const result = await registerUser(req.body);
  const csrfToken = setAuthCookies(
    res,
    result.accessToken,
    result.refreshToken,
    result.refreshExpiresAt
  );

  res.status(201).json({
    success: true,
    data: result.user,
    csrfToken,
  });
}

export async function handleLogin(req: Request, res: Response): Promise<void> {
  const result = await loginUser(req.body);
  const csrfToken = setAuthCookies(
    res,
    result.accessToken,
    result.refreshToken,
    result.refreshExpiresAt
  );

  res.status(200).json({
    success: true,
    data: result.user,
    csrfToken,
  });
}

export async function handleRefresh(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await refreshAuthSession(token);
  const csrfToken = setAuthCookies(
    res,
    result.accessToken,
    result.refreshToken,
    result.refreshExpiresAt
  );

  res.status(200).json({
    success: true,
    data: result.user,
    csrfToken,
  });
}

export async function handleGetMe(req: Request, res: Response): Promise<void> {
  const user = await getAuthenticatedProfile(req.authUser!.id);
  res.status(200).json({
    success: true,
    data: user,
  });
}

export async function handleLogout(req: Request, res: Response): Promise<void> {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await logoutSession(refreshToken);
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
}

export async function handleForgotPassword(
  req: Request,
  res: Response
): Promise<void> {
  const result = await requestPasswordReset(req.body);
  res.status(200).json({
    success: true,
    message: result.message,
  });
}

export async function handleVerifyResetOtp(
  req: Request,
  res: Response
): Promise<void> {
  const result = await verifyPasswordResetOtp(req.body);
  res.status(200).json({
    success: true,
    data: result,
  });
}

export async function handleResetPassword(
  req: Request,
  res: Response
): Promise<void> {
  const result = await resetPassword(req.body);
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: result.message,
  });
}
