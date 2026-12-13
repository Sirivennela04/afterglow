import express from 'express';
import type { PrismaClient } from './generated/prisma/client.js';
import { ApiError } from './http/api-error.js';
import { handleApiError } from './middleware/api-error-handler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';

type AuthDependencies = { prisma: PrismaClient; jwtSecret: string };

export function createApp(auth?: AuthDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  if (auth) {
    app.use('/api/auth', createAuthRouter(auth.prisma, auth.jwtSecret));
  } else {
    app.use('/api/auth', () => {
      throw new ApiError(
        503,
        'AUTH_UNAVAILABLE',
        'Authentication is not configured.',
      );
    });
  }

  app.use(handleApiError);
  return app;
}
