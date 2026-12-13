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
