import type { RequestHandler } from 'express';
import { parseInput } from '../../http/parse-input.js';
import {
  addSeatsSchema,
  createEventSchema,
  eventIdSchema,
  listEventsSchema,
  searchEventsSchema,
  updateEventSchema,
} from './event.schemas.js';
import type { createEventService } from './event.service.js';

export function createEventController(
  service: ReturnType<typeof createEventService>,
) {
  const create: RequestHandler = async (request, response) => {
    const event = await service.create(
      parseInput(createEventSchema, request.body),
    );
    response.status(201).json({ event });
  };

  const list: RequestHandler = async (request, response) => {
    const result = await service.list(
      parseInput(listEventsSchema, request.query),
    );
    response.json(result);
  };

  const search: RequestHandler = async (request, response) => {
    const result = await service.list(
      parseInput(searchEventsSchema, request.query),
    );
    response.json(result);
  };

  const update: RequestHandler = async (request, response) => {
    const { id } = parseInput(eventIdSchema, request.params);
    const event = await service.update(
      id,
      parseInput(updateEventSchema, request.body),
    );
    response.json({ event });
  };

  const remove: RequestHandler = async (request, response) => {
    const { id } = parseInput(eventIdSchema, request.params);
    await service.remove(id);
    response.status(204).end();
  };

  const addSeats: RequestHandler = async (request, response) => {
    const { id } = parseInput(eventIdSchema, request.params);
    const { seats } = parseInput(addSeatsSchema, request.body);
    const event = await service.addSeats(id, seats);
    response.json({ event });
  };

  return { create, list, search, update, remove, addSeats };
}
