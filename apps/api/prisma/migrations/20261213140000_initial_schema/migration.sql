CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "User_email_canonical" CHECK (
        "email" <> '' AND "email" = LOWER(BTRIM("email"))
    )
);

CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "ticketPrice" DECIMAL(12, 2) NOT NULL,
    "availableSeats" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Event_code_canonical" CHECK (
        "code" <> '' AND "code" = UPPER(BTRIM("code"))
    ),
    CONSTRAINT "Event_ticketPrice_valid" CHECK (
        "ticketPrice" >= 0 AND "ticketPrice" <> 'NaN'::NUMERIC
    ),
    CONSTRAINT "Event_availableSeats_nonnegative" CHECK ("availableSeats" >= 0)
);

CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "tickets" INTEGER NOT NULL,
    "totalPrice" DECIMAL(22, 2) NOT NULL,
    "bookedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Booking_tickets_positive" CHECK ("tickets" > 0),
    CONSTRAINT "Booking_totalPrice_valid" CHECK (
        "totalPrice" >= 0 AND "totalPrice" <> 'NaN'::NUMERIC
    )
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Event_code_key" ON "Event"("code");
CREATE INDEX "Event_deletedAt_startsAt_idx" ON "Event"("deletedAt", "startsAt");
CREATE INDEX "Booking_userId_bookedAt_idx" ON "Booking"("userId", "bookedAt");
CREATE INDEX "Booking_eventId_idx" ON "Booking"("eventId");

ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Booking" ADD CONSTRAINT "Booking_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
