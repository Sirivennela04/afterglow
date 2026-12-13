import type { Request, RequestHandler } from 'express';
import { ApiError } from '../../http/api-error.js';
import { parseInput } from '../../http/parse-input.js';
import { eventIdSchema } from '../events/event.schemas.js';
import { bookingIdSchema, bookTicketsSchema } from './booking.schemas.js';
import type { createBookingService } from './booking.service.js';

function authenticatedUserId(request: Request) {
  if (!request.auth) {
    throw new ApiError(
      401,
      'UNAUTHENTICATED',
      'A valid bearer token is required.',
    );
  }

  return request.auth.userId;
}

export function createBookingController(
  service: ReturnType<typeof createBookingService>,
) {
  const book: RequestHandler = async (request, response) => {
    const userId = authenticatedUserId(request);
    const { id } = parseInput(eventIdSchema, request.params);
    const { tickets } = parseInput(bookTicketsSchema, request.body);
    const booking = await service.book(id, userId, tickets);
    response.status(201).json({ booking });
  };

  const listMine: RequestHandler = async (request, response) => {
    const bookings = await service.listByUser(authenticatedUserId(request));
    response.json({ bookings });
  };

  const cancel: RequestHandler = async (request, response) => {
    const userId = authenticatedUserId(request);
    const { id } = parseInput(bookingIdSchema, request.params);
    const booking = await service.cancel(id, userId);
    response.json({ booking });
  };

  return { book, listMine, cancel };
}
