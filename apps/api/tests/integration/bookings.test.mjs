import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../../dist/app.js';
import { createPostgresAdapter } from '../../dist/db/postgres-adapter.js';
import { PrismaClient } from '../../dist/generated/prisma/client.js';
import { issueAccessToken } from '../../dist/modules/auth/auth.tokens.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    'Set TEST_DATABASE_URL to a migrated PostgreSQL test database.',
  );
}

const prisma = new PrismaClient({
  adapter: createPostgresAdapter(databaseUrl),
});
const jwtSecret = randomBytes(32).toString('hex');
const app = createApp({ prisma, jwtSecret });
const fixtureId = randomUUID();
const eventCodePrefix = `BOOKING-TEST-${fixtureId.toUpperCase()}-`;
const users = [randomUUID(), randomUUID()];

function token(userId) {
  return issueAccessToken({ userId, role: 'USER' }, jwtSecret);
}

function book(eventId, body, userId = users[0], target = app) {
  const call = request(target).post(`/api/events/${eventId}/book`).send(body);
  return userId === null ? call : call.auth(token(userId), { type: 'bearer' });
}

function seedEvent(overrides = {}) {
  return prisma.event.create({
    data: {
      code: eventCodePrefix + randomUUID().toUpperCase(),
      name: 'Winter Concert',
      venue: 'Grand Hall',
      category: 'Concert',
      startsAt: new Date(Date.now() + 86_400_000),
      ticketPrice: '12.35',
      availableSeats: 5,
      ...overrides,
    },
  });
}

async function expectUnchanged(event) {
  const stored = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
  });
  expect(stored.availableSeats).toBe(event.availableSeats);
  expect(stored.updatedAt).toEqual(event.updatedAt);
  expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(0);
}

// Both requests must reach PostgreSQL while the fixture holds the event row.
async function waitForEventLockWaiters(count, requests) {
  let finished = false;
  void requests.then(
    () => {
      finished = true;
    },
    () => {
      finished = true;
    },
  );

  const deadline = Date.now() + 5_000;
  while (!finished && Date.now() < deadline) {
    const [activity] = await prisma.$queryRaw`
      SELECT COUNT(*)::integer AS waiting
      FROM pg_stat_activity
      WHERE datname = current_database() AND usename = current_user
        AND wait_event_type = 'Lock' AND query LIKE '%"Event"%'
    `;
    if (activity.waiting >= count) return true;
    await delay(25);
  }

  return false;
}

beforeAll(async () => {
  await prisma.user.createMany({
    data: users.map((id) => ({
      id,
      name: 'Booking Test User',
      email: `${id}@${fixtureId}.example.invalid`,
      passwordHash: 'unused-test-fixture',
    })),
  });
});

afterAll(async () => {
  try {
    const eventCode = { startsWith: eventCodePrefix };
    await prisma.booking.deleteMany({ where: { event: { code: eventCode } } });
    await prisma.event.deleteMany({ where: { code: eventCode } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
  } finally {
    await prisma.$disconnect();
  }
});

describe('POST /api/events/:id/book', () => {
  test.each([1, 2, 5])(
    'books %i tickets, stores a confirmed record, and decrements seats',
    async (tickets) => {
      const event = await seedEvent();

      const response = await book(event.id, { tickets });

      expect(response.status).toBe(201);
      expect(response.body.booking).toMatchObject({
        id: expect.any(String),
        userId: users[0],
        eventId: event.id,
        tickets,
        status: 'CONFIRMED',
        bookedAt: expect.any(String),
      });
      const record = await prisma.booking.findUniqueOrThrow({
        where: { id: response.body.booking.id },
      });
      expect(record).toMatchObject({
        userId: users[0],
        eventId: event.id,
        tickets,
        status: 'CONFIRMED',
        bookedAt: new Date(response.body.booking.bookedAt),
      });
      expect(Math.abs(Date.now() - record.bookedAt.getTime())).toBeLessThan(
        10_000,
      );
      const updated = await prisma.event.findUniqueOrThrow({
        where: { id: event.id },
      });
      expect(updated.availableSeats).toBe(5 - tickets);
    },
  );

  test('calculates an exact total and keeps it after the event price is edited', async () => {
    const event = await seedEvent({ ticketPrice: '0.10' });

    const response = await book(event.id, { tickets: 3 });
    expect(response.status).toBe(201);
    expect(response.body.booking.totalPrice).toBe('0.30');

    await prisma.event.update({
      where: { id: event.id },
      data: { ticketPrice: '1.20' },
    });
    const record = await prisma.booking.findUniqueOrThrow({
      where: { id: response.body.booking.id },
    });
    expect(record.totalPrice.toFixed(2)).toBe('0.30');
  });

  test('preserves cents for the largest supported price and ticket quantity', async () => {
    const tickets = 2_147_483_647;
    const event = await seedEvent({
      ticketPrice: '9999999999.99',
      availableSeats: tickets,
    });

    const response = await book(event.id, { tickets });

    expect(response.status).toBe(201);
    expect(response.body.booking.totalPrice).toBe('21474836469978525163.53');
    const record = await prisma.booking.findUniqueOrThrow({
      where: { id: response.body.booking.id },
    });
    expect(record.totalPrice.toFixed(2)).toBe('21474836469978525163.53');
  });

  test.each([
    ['zero', 0],
    ['negative', -2],
    ['fractional', 1.5],
    ['a string', '2'],
    ['missing', undefined],
    ['outside the database integer range', 2_147_483_648],
  ])(
    'rejects a quantity that is %s without changing the database',
    async (_label, tickets) => {
      const event = await seedEvent();

      const response = await book(event.id, { tickets });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      await expectUnchanged(event);
    },
  );

  test.each([
    ['insufficient inventory', 1],
    ['sold out', 0],
  ])(
    'rejects %s without changing inventory or creating a booking',
    async (_label, availableSeats) => {
      const event = await seedEvent({ availableSeats });

      const response = await book(event.id, { tickets: 2 });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('INSUFFICIENT_SEATS');
      await expectUnchanged(event);
    },
  );

  test('rejects a past event without changing the database', async () => {
    const event = await seedEvent({ startsAt: new Date(Date.now() - 60_000) });
    const response = await book(event.id, { tickets: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    await expectUnchanged(event);
  });

  test('returns 404 for a nonexistent event and creates no booking', async () => {
    const eventId = randomUUID();
    const response = await book(eventId, { tickets: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(await prisma.booking.count({ where: { eventId } })).toBe(0);
  });

  test('treats a deleted event as unavailable and leaves its inventory unchanged', async () => {
    const event = await seedEvent({ deletedAt: new Date() });
    const response = await book(event.id, { tickets: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    await expectUnchanged(event);
  });

  test('requires authentication before decrementing inventory', async () => {
    const event = await seedEvent();
    const response = await book(event.id, { tickets: 1 }, null);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    await expectUnchanged(event);
  });

  test('allows only one of two overlapping requests for the last seats', async () => {
    const event = await seedEvent({ availableSeats: 2 });
    const pending = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${event.id}::uuid FOR UPDATE`;
        const requests = Promise.all(
          users.map((id) => book(event.id, { tickets: 2 }, id)),
        );
        const overlapping = await waitForEventLockWaiters(2, requests);
        return { overlapping, requests };
      },
      { timeout: 10_000 },
    );

    const responses = await pending.requests;
    expect(pending.overlapping).toBe(true);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(responses.find(({ status }) => status === 409).body.error.code).toBe(
      'INSUFFICIENT_SEATS',
    );
    const bookings = await prisma.booking.findMany({
      where: { eventId: event.id },
    });
    expect(bookings).toHaveLength(1);
    expect(bookings[0].tickets).toBe(2);
    expect(bookings[0].userId).toBe(
      users[responses.findIndex(({ status }) => status === 201)],
    );
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
        .availableSeats,
    ).toBe(0);
  });

  test('uses the committed price when booking waits for an admin price change', async () => {
    const event = await seedEvent({ ticketPrice: '10.00' });
    const pending = await prisma.$transaction(
      async (tx) => {
        await tx.event.update({
          where: { id: event.id },
          data: { ticketPrice: '15.25' },
        });
        const booking = book(event.id, { tickets: 2 }).then(
          (response) => response,
        );
        const overlapping = await waitForEventLockWaiters(1, booking);
        return { overlapping, booking };
      },
      { timeout: 10_000 },
    );

    const response = await pending.booking;
    expect(pending.overlapping).toBe(true);
    expect(response.status).toBe(201);
    expect(response.body.booking.totalPrice).toBe('30.50');
  });

  test('rejects a booking that crosses the start time while waiting for the event lock', async () => {
    const event = await seedEvent({ startsAt: new Date(Date.now() + 3500) });
    const pending = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${event.id}::uuid FOR UPDATE`;
        const booking = book(event.id, { tickets: 1 }).then(
          (response) => response,
        );
        const overlapping = await waitForEventLockWaiters(1, booking);
        const waitedBeforeStart = Date.now() < event.startsAt.getTime();
        await delay(Math.max(0, event.startsAt.getTime() - Date.now() + 25));
        return { overlapping, waitedBeforeStart, booking };
      },
      { timeout: 10_000 },
    );

    const response = await pending.booking;
    expect(pending.overlapping).toBe(true);
    expect(pending.waitedBeforeStart).toBe(true);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    await expectUnchanged(event);
  });

  test('rolls back the seat debit when PostgreSQL rejects the booking insert', async () => {
    const event = await seedEvent({ availableSeats: 3 });
    const missingUserId = randomUUID();
    const statements = [];
    let insertError;
    let debitPrecededInsert = false;
    const tracedPrisma = new PrismaClient({
      adapter: createPostgresAdapter(databaseUrl),
      log: [{ level: 'query', emit: 'event' }],
    });
    tracedPrisma.$on('query', ({ query }) => statements.push(query));
    const observedPrisma = tracedPrisma.$extends({
      query: {
        booking: {
          async create({ args, query }) {
            debitPrecededInsert = statements.some((statement) =>
              /\bUPDATE\b[\s\S]*?"Event"/i.test(statement),
            );
            try {
              return await query(args);
            } catch (error) {
              insertError = error;
              throw error;
            }
          },
        },
      },
    });
    const tracedApp = createApp({ prisma: observedPrisma, jwtSecret });

    try {
      const response = await book(
        event.id,
        { tickets: 2 },
        missingUserId,
        tracedApp,
      );

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_ERROR');
      expect(debitPrecededInsert).toBe(true);
      expect(insertError?.code).toBe('P2003');
      await expectUnchanged(event);
    } finally {
      await tracedPrisma.$disconnect();
    }
  });
});

describe('GET /api/bookings/me', () => {
  const path = '/api/bookings/me';

  test.each([null, 'invalid-token'])(
    'requires a valid bearer token',
    async (bearer) => {
      const call = request(app).get(path);
      if (bearer) call.auth(bearer, { type: 'bearer' });
      const response = await call;

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    },
  );

  test('returns an empty array when the caller has no bookings', async () => {
    const user = await prisma.user.create({
      data: {
        name: 'Empty Booking History',
        email: `empty@${fixtureId}.example.invalid`,
        passwordHash: 'unused-test-fixture',
      },
    });
    try {
      const response = await request(app)
        .get(path)
        .auth(token(user.id), { type: 'bearer' });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ bookings: [] });
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  test('returns only the caller’s records with event details, including historical and cancelled bookings', async () => {
    const owner = await prisma.user.create({
      data: {
        name: 'Booking History Owner',
        email: `history@${fixtureId}.example.invalid`,
        passwordHash: 'unused-test-fixture',
      },
    });
    const event = await seedEvent({
      ticketPrice: '50.00',
      deletedAt: new Date(),
    });
    const older = new Date('2025-01-01T10:00:00Z');
    const newer = new Date('2025-02-01T10:00:00Z');
    try {
      const [earlier, later, other] = await Promise.all([
        prisma.booking.create({
          data: {
            userId: owner.id,
            eventId: event.id,
            tickets: 1,
            totalPrice: '12.35',
            bookedAt: older,
            status: 'CANCELLED',
          },
        }),
        prisma.booking.create({
          data: {
            userId: owner.id,
            eventId: event.id,
            tickets: 2,
            totalPrice: '24.70',
            bookedAt: newer,
          },
        }),
        prisma.booking.create({
          data: {
            userId: users[1],
            eventId: event.id,
            tickets: 3,
            totalPrice: '37.05',
          },
        }),
      ]);

      const response = await request(app)
        .get(path)
        .query({ userId: users[1] })
        .auth(token(owner.id), { type: 'bearer' });

      expect(response.status).toBe(200);
      expect(response.body.bookings.map(({ id }) => id)).toEqual([
        later.id,
        earlier.id,
      ]);
      expect(response.body.bookings).toMatchObject([
        {
          eventId: event.id,
          status: 'CONFIRMED',
          tickets: 2,
          totalPrice: '24.70',
          bookedAt: newer.toISOString(),
          event: {
            id: event.id,
            code: event.code,
            name: event.name,
            venue: event.venue,
            category: event.category,
            startsAt: event.startsAt.toISOString(),
          },
        },
        {
          status: 'CANCELLED',
          tickets: 1,
          totalPrice: '12.35',
          bookedAt: older.toISOString(),
        },
      ]);
      const otherResponse = await request(app)
        .get(path)
        .auth(token(users[1]), { type: 'bearer' });
      expect(otherResponse.status).toBe(200);
      expect(
        otherResponse.body.bookings.some(({ id }) => id === other.id),
      ).toBe(true);
      expect(
        otherResponse.body.bookings.some(
          ({ id }) => id === later.id || id === earlier.id,
        ),
      ).toBe(false);
    } finally {
      await prisma.booking.deleteMany({ where: { userId: owner.id } });
      await prisma.user.delete({ where: { id: owner.id } });
    }
  });
});
