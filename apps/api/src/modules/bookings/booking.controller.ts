import type { RequestHandler } from 'express';
import { ApiError } from '../../http/api-error.js';
import { parseInput } from '../../http/parse-input.js';
import { eventIdSchema } from '../events/event.schemas.js';
import { bookTicketsSchema } from './booking.schemas.js';
import type { createBookingService } from './booking.service.js';

export function createBookingController(
  service: ReturnType<typeof createBookingService>,
): RequestHandler {
  return async (request, response) => {
    if (!request.auth) {
      throw new ApiError(
        401,
        'UNAUTHENTICATED',
        'A valid bearer token is required.',
      );
    }

    const { id } = parseInput(eventIdSchema, request.params);
    const { tickets } = parseInput(bookTicketsSchema, request.body);
    const booking = await service.book(id, request.auth.userId, tickets);
    response.status(201).json({ booking });
  };
}
