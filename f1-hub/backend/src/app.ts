import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { apiVersionMiddleware } from './middleware/apiVersion.js';
import { createCorsMiddleware } from './middleware/corsMiddleware.js';
import { csrfProtection } from './middleware/csrfMiddleware.js';
import { errorHandler } from './middleware/errorHandler.js';
import { maintenanceMode } from './middleware/maintenanceMode.js';
import { notFoundHandler } from './middleware/notFound.js';
import { generalApiLimiter } from './middleware/rateLimiter.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { requireJsonContentType } from './middleware/requestValidation.js';
import { createSecurityMiddleware } from './middleware/securityMiddleware.js';
import authRouter from './routes/authRoutes.js';
import f1Router from './routes/f1Routes.js';
import userRouter from './routes/userRoutes.js';
import { evaluateHealth } from './services/healthService.js';
import { methodNotAllowed } from './utils/httpError.js';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // 1. Request ID
  app.use(requestIdMiddleware);

  // 2. Security headers
  app.use(createSecurityMiddleware());

  // 3. CORS
  app.use(createCorsMiddleware());

  // 4. Request logging
  app.use(requestLogger);

  // 5. API versioning & Content-Type validation
  app.use(apiVersionMiddleware);
  app.use(requireJsonContentType);

  // 6. Body & cookie parsing + CSRF protection
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: true, limit: '64kb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  // 7. Maintenance mode (keeps /health accessible)
  app.use(maintenanceMode);

  // 8. Routes (health check is not rate-limited; auth has dedicated limiters)
  app
    .route('/health')
    .get(async (_req, res) => {
      const report = await evaluateHealth();
      res.status(report.httpStatus).json(report.body);
    })
    .all(methodNotAllowed(['GET']));

  app.use('/auth', authRouter);
  app.use('/f1', generalApiLimiter, f1Router);
  app.use('/users', generalApiLimiter, userRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/f1', generalApiLimiter, f1Router);
  app.use('/api/v1/users', generalApiLimiter, userRouter);

  // 9. Not-found handler
  app.use(notFoundHandler);

  // 10. Centralized error handler
  app.use(errorHandler);

  return app;
}
