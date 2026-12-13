import { Router } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { createBookingController } from './booking.controller.js';
import { createBookingService } from './booking.service.js';

export function createBookingRouter(prisma: PrismaClient, jwtSecret: string) {
  const router = Router();
  const controller = createBookingController(createBookingService(prisma));

  router.use(requireAuth(jwtSecret));
  router.get('/me', controller.listMine);
  router.post('/:id/cancel', controller.cancel);

  return router;
}
