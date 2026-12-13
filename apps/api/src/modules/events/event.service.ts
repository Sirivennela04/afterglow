import {
  Prisma,
  type Event,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import { ApiError } from '../../http/api-error.js';
import { maxDatabaseInteger } from './event.schemas.js';
import type {
  CreateEventInput,
  EventSearchInput,
  UpdateEventInput,
} from './event.schemas.js';

const omitInternalFields = { deletedAt: true } as const;

function serializeEvent(event: Omit<Event, 'deletedAt'>) {
  return { ...event, ticketPrice: event.ticketPrice.toFixed(2) };
}

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function handleEventWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new ApiError(
        409,
        'EVENT_CODE_TAKEN',
        'An event with that code already exists.',
      );
    }
    if (error.code === 'P2025') {
      throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    }
  }
  throw error;
}

export function createEventService(prisma: PrismaClient) {
  return {
    async addSeats(id: string, seats: number) {
      const [event] = await prisma.event.updateManyAndReturn({
        where: {
          id,
          deletedAt: null,
          availableSeats: { lte: maxDatabaseInteger - seats },
        },
        data: { availableSeats: { increment: seats } },
        omit: omitInternalFields,
      });
      if (event) return serializeEvent(event);

      const visible = await prisma.event.findUnique({
        where: { id, deletedAt: null },
        select: { id: true },
      });
      if (!visible)
        throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
      throw new ApiError(
        409,
        'SEAT_CAPACITY_EXCEEDED',
        'Adding these seats would exceed the supported capacity.',
      );
    },

    async create(data: CreateEventInput) {
      try {
        const event = await prisma.event.create({
          data,
          omit: omitInternalFields,
        });
        return serializeEvent(event);
      } catch (error) {
        handleEventWriteError(error);
      }
    },

    async update(id: string, data: UpdateEventInput) {
      try {
        const event = await prisma.event.update({
          where: { id, deletedAt: null },
          data,
          omit: omitInternalFields,
        });
        return serializeEvent(event);
      } catch (error) {
        handleEventWriteError(error);
      }
    },

    async remove(id: string) {
      try {
        await prisma.event.update({
          where: { id, deletedAt: null },
          data: { deletedAt: new Date() },
          select: { id: true },
        });
      } catch (error) {
        handleEventWriteError(error);
      }
    },

    async list({
      page,
      pageSize,
      name,
      venue,
      category,
      startDate,
      endDate,
      minPrice,
      maxPrice,
    }: EventSearchInput) {
      const where: Prisma.EventWhereInput = {
        deletedAt: null,
        startsAt: { gt: new Date(), gte: startDate, lte: endDate },
        name: name
          ? { contains: escapeLikePattern(name), mode: 'insensitive' }
          : undefined,
        venue: venue
          ? { contains: escapeLikePattern(venue), mode: 'insensitive' }
          : undefined,
        category: category
          ? { equals: escapeLikePattern(category), mode: 'insensitive' }
          : undefined,
        ticketPrice:
          minPrice || maxPrice ? { gte: minPrice, lte: maxPrice } : undefined,
      };

      const [events, total] = await prisma.$transaction(
        [
          prisma.event.findMany({
            where,
            orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
            skip: (page - 1) * pageSize,
            take: pageSize,
            omit: omitInternalFields,
          }),
          prisma.event.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

      return {
        events: events.map(serializeEvent),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },
  };
}
