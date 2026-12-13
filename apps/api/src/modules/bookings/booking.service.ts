import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { ApiError } from '../../http/api-error.js';

type SeatReservation = {
  totalPrice: Prisma.Decimal;
  bookedAt: Date;
  upcoming: boolean;
};

function serializeBooking<T extends { totalPrice: Prisma.Decimal }>(
  booking: T,
) {
  return { ...booking, totalPrice: booking.totalPrice.toFixed(2) };
}

async function reserveSeats(
  transaction: Prisma.TransactionClient,
  eventId: string,
  tickets: number,
) {
  const [reservation] = await transaction.$queryRaw<SeatReservation[]>`
    UPDATE "Event"
    SET "availableSeats" = "availableSeats" - ${tickets}::integer,
        "updatedAt" = clock_timestamp()
    WHERE "id" = ${eventId}::uuid
      AND "deletedAt" IS NULL
      AND "startsAt" > clock_timestamp()
      AND "availableSeats" >= ${tickets}::integer
    RETURNING "ticketPrice" * ${tickets}::numeric AS "totalPrice",
              clock_timestamp() AS "bookedAt",
              "startsAt" > clock_timestamp() AS "upcoming"
  `;

  if (reservation?.upcoming) return reservation;

  // A row lock can delay an otherwise eligible UPDATE past the start time.
  if (reservation) {
    throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
  }

  // This read only explains why the conditional update affected no rows.
  const [event] = await transaction.$queryRaw<{ started: boolean }[]>`
    SELECT "startsAt" <= clock_timestamp() AS "started"
    FROM "Event"
    WHERE "id" = ${eventId}::uuid AND "deletedAt" IS NULL
  `;

  if (!event) {
    throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
  }
  if (event.started) {
    throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
  }
  throw new ApiError(
    409,
    'INSUFFICIENT_SEATS',
    'Not enough seats are available.',
  );
}

export function createBookingService(prisma: PrismaClient) {
  return {
    async cancel(id: string, userId: string) {
      const booking = await prisma.$transaction(
        async (transaction) => {
          // Lock the event before changing inventory or booking state.
          const [event] = await transaction.$queryRaw<{ id: string }[]>`
          SELECT event."id"
          FROM "Event" AS event
          JOIN "Booking" AS booking ON booking."eventId" = event."id"
          WHERE booking."id" = ${id}::uuid AND booking."userId" = ${userId}::uuid
          FOR NO KEY UPDATE OF event
        `;
          if (!event) {
            throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
          }

          const [cancelled] = await transaction.booking.updateManyAndReturn({
            where: { id, userId, eventId: event.id, status: 'CONFIRMED' },
            data: { status: 'CANCELLED' },
          });
          if (!cancelled) {
            throw new ApiError(
              409,
              'BOOKING_ALREADY_CANCELLED',
              'This booking has already been cancelled.',
            );
          }

          try {
            const restored = await transaction.$executeRaw`
            UPDATE "Event"
            SET "availableSeats" = "availableSeats" + ${cancelled.tickets}::integer,
                "updatedAt" = clock_timestamp()
            WHERE "id" = ${event.id}::uuid AND "startsAt" > clock_timestamp()
          `;
            if (restored === 0) {
              throw new ApiError(
                409,
                'EVENT_STARTED',
                'This event has already started.',
              );
            }
          } catch (error) {
            const driverError =
              error instanceof Prisma.PrismaClientKnownRequestError
                ? (error.meta?.driverAdapterError as
                    { cause?: { originalCode?: string } } | undefined)
                : undefined;
            if (driverError?.cause?.originalCode === '22003') {
              throw new ApiError(
                409,
                'SEAT_CAPACITY_EXCEEDED',
                'Restoring these seats would exceed the supported capacity.',
              );
            }
            throw error;
          }

          return cancelled;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );

      return serializeBooking(booking);
    },

    async listByUser(userId: string) {
      const bookings = await prisma.booking.findMany({
        where: { userId },
        orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
        include: {
          event: {
            select: {
              id: true,
              code: true,
              name: true,
              venue: true,
              category: true,
              startsAt: true,
            },
          },
        },
      });
      return bookings.map(serializeBooking);
    },

    async book(eventId: string, userId: string, tickets: number) {
      const booking = await prisma.$transaction(
        async (transaction) => {
          const { totalPrice, bookedAt } = await reserveSeats(
            transaction,
            eventId,
            tickets,
          );
          return transaction.booking.create({
            data: { eventId, userId, tickets, totalPrice, bookedAt },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );

      return serializeBooking(booking);
    },
  };
}
