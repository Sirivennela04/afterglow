import express from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { requireAdmin } from '../../middleware/require-admin.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { createBookingController } from '../bookings/booking.controller.js';
import { createBookingService } from '../bookings/booking.service.js';
import { createEventController } from './event.controller.js';
import { createEventService } from './event.service.js';

export function createEventRouter(prisma: PrismaClient, jwtSecret: string) {
  const router = express.Router();
  const controller = createEventController(createEventService(prisma));
  const bookingController = createBookingController(
    createBookingService(prisma),
  );
  const parseJson = express.json({ limit: '16kb' });

  router.use(requireAuth(jwtSecret));
  router.get('/', controller.list);
  router.get('/search', controller.search);
  router.post('/', requireAdmin, parseJson, controller.create);
  router.post('/:id/book', parseJson, bookingController.book);
  router.post('/:id/add-seats', requireAdmin, parseJson, controller.addSeats);
  router.put('/:id', requireAdmin, parseJson, controller.update);
  router.delete('/:id', requireAdmin, controller.remove);

  return router;
}
