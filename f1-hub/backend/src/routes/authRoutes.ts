import { Router } from 'express';
import {
  handleGetCsrfToken,
  handleGetMe,
  handleLogin,
  handleLogout,
  handleRefresh,
  handleRegister,
} from '../controllers/authController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import {
  generalApiLimiter,
  loginLimiter,
  refreshLimiter,
  registerLimiter,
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

export default authRouter;
