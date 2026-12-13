import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { ApiError } from '../../http/api-error.js';

type SeatReservation = {
  totalPrice: Prisma.Decimal;
  bookedAt: Date;
  upcoming: boolean;
};

export function createBookingService(prisma: PrismaClient) {
  return {
    async book(eventId: string, userId: string, tickets: number) {
      const booking = await prisma.$transaction(
        async (transaction) => {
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

          if (!reservation) {
            const [event] = await transaction.$queryRaw<{ started: boolean }[]>`
            SELECT "startsAt" <= clock_timestamp() AS "started"
            FROM "Event"
            WHERE "id" = ${eventId}::uuid AND "deletedAt" IS NULL
          `;

            if (!event) {
              throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
            }
            if (event.started) {
              throw new ApiError(
                409,
                'EVENT_STARTED',
                'This event has already started.',
              );
            }
            throw new ApiError(
              409,
              'INSUFFICIENT_SEATS',
              'Not enough seats are available.',
            );
          }

          // A request can wait on a locked row past the cutoff after its initial WHERE check.
          if (!reservation.upcoming) {
            throw new ApiError(
              409,
              'EVENT_STARTED',
              'This event has already started.',
            );
          }

          return transaction.booking.create({
            data: {
              eventId,
              userId,
              tickets,
              totalPrice: reservation.totalPrice,
              bookedAt: reservation.bookedAt,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );

      return { ...booking, totalPrice: booking.totalPrice.toFixed(2) };
    },
  };
}
