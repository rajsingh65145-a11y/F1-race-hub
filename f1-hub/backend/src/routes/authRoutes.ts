import { Router } from 'express';
import {
  handleForgotPassword,
  handleGetCsrfToken,
  handleGetMe,
  handleLogin,
  handleLogout,
  handleRefresh,
  handleRegister,
  handleResetPassword,
  handleVerifyResetOtp,
} from '../controllers/authController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import {
  forgotPasswordLimiter,
  generalApiLimiter,
  loginLimiter,
  refreshLimiter,
  registerLimiter,
  resetPasswordLimiter,
  verifyOtpLimiter,
} from '../middleware/rateLimiter.js';
import { methodNotAllowed } from '../utils/httpError.js';

const authRouter = Router();

authRouter
  .route('/csrf')
  .get(generalApiLimiter, handleGetCsrfToken)
  .all(methodNotAllowed(['GET']));

authRouter
  .route('/register')
  .post(registerLimiter, handleRegister)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/login')
  .post(loginLimiter, handleLogin)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/refresh')
  .post(refreshLimiter, handleRefresh)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/me')
  .get(generalApiLimiter, authenticateUser, handleGetMe)
  .all(methodNotAllowed(['GET']));

authRouter
  .route('/logout')
  .post(generalApiLimiter, handleLogout)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/forgot-password')
  .post(forgotPasswordLimiter, handleForgotPassword)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/verify-reset-otp')
  .post(verifyOtpLimiter, handleVerifyResetOtp)
  .all(methodNotAllowed(['POST']));

authRouter
  .route('/reset-password')
  .post(resetPasswordLimiter, handleResetPassword)
  .all(methodNotAllowed(['POST']));

export default authRouter;
