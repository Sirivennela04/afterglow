import express from 'express';
import type { PrismaClient } from './generated/prisma/client.js';
import { ApiError } from './http/api-error.js';
import { handleApiError } from './middleware/api-error-handler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createBookingRouter } from './modules/bookings/booking.routes.js';
import { createEventRouter } from './modules/events/event.routes.js';

type AuthDependencies = { prisma: PrismaClient; jwtSecret: string };

export function createApp(auth?: AuthDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  if (auth) {
    app.use('/api/auth', createAuthRouter(auth.prisma, auth.jwtSecret));
    app.use('/api/events', createEventRouter(auth.prisma, auth.jwtSecret));
    app.use('/api/bookings', createBookingRouter(auth.prisma, auth.jwtSecret));
  } else {
    app.use(['/api/auth', '/api/events', '/api/bookings'], () => {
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
