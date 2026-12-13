import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, test } from '@jest/globals';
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
const adminToken = issueAccessToken(
  { userId: randomUUID(), role: 'ADMIN' },
  jwtSecret,
);
const userToken = issueAccessToken(
  { userId: randomUUID(), role: 'USER' },
  jwtSecret,
);
const prefix = `EVENT-TEST-${randomUUID().toUpperCase()}-`;
const eventsPath = '/api/events';
const searchPath = eventsPath + '/search';
const eventPath = (id) => `${eventsPath}/${id}`;
const date = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

function eventFields(overrides = {}) {
  return {
    code: prefix + randomUUID().toUpperCase(),
    name: 'Winter Concert',
    venue: 'Grand Hall',
    category: 'Concert',
    startsAt: date(7),
    ticketPrice: '12.35',
    availableSeats: 20,
    ...overrides,
  };
}

function seed(overrides = {}) {
  return prisma.event.create({ data: eventFields(overrides) });
}

afterEach(async () => {
  await prisma.event.deleteMany({ where: { code: { startsWith: prefix } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('event authorization', () => {
  const protectedRoutes = [
    ['post', eventsPath],
    ['get', eventsPath],
    ['get', searchPath],
    ['put', eventPath(randomUUID())],
    ['delete', eventPath(randomUUID())],
  ];

  test.each(protectedRoutes)(
    '%s %s rejects requests without a token',
    async (method, url) => {
      const response = await request(app)[method](url);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    },
  );

  test('rejects a malformed token on a read', async () => {
    const response = await request(app)
      .get(eventsPath)
      .auth('invalid', { type: 'bearer' });
    expect(response.status).toBe(401);
  });

  test.each(protectedRoutes.filter(([method]) => method !== 'get'))(
    '%s %s denies a regular user',
    async (method, url) => {
      const eventRequest = request(app)[method](url);
      const response = await eventRequest.auth(userToken, { type: 'bearer' });
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    },
  );
});

describe('admin event writes', () => {
  test('creates an event, normalizes its code, and persists exact price and seats', async () => {
    const input = eventFields();
    const response = await request(app)
      .post(eventsPath)
      .auth(adminToken, { type: 'bearer' })
      .send({ ...input, code: ` ${input.code.toLowerCase()} ` });

    expect(response.status).toBe(201);
    expect(response.body.event).toMatchObject({
      id: expect.any(String),
      ...input,
    });
    const event = await prisma.event.findUniqueOrThrow({
      where: { code: input.code },
    });
    expect(event.ticketPrice.toFixed(2)).toBe('12.35');
    expect(event.availableSeats).toBe(20);
  });

  test('rejects a duplicate code on creation', async () => {
    const existing = await seed();
    const response = await request(app)
      .post(eventsPath)
      .auth(adminToken, { type: 'bearer' })
      .send(eventFields({ code: existing.code.toLowerCase() }));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_CODE_TAKEN');
    expect(await prisma.event.count({ where: { code: existing.code } })).toBe(
      1,
    );
  });

  test.each([
    ['blank event code', { code: ' ' }],
    ['blank name', { name: ' ' }],
    ['missing venue', { venue: undefined }],
    ['invalid datetime', { startsAt: 'not-a-date' }],
    ['negative price', { ticketPrice: -0.01 }],
    ['excess price precision', { ticketPrice: '2.345' }],
    ['negative seats', { availableSeats: -1 }],
    ['fractional seats', { availableSeats: 1.5 }],
  ])('rejects %s when creating an event', async (_label, overrides) => {
    const response = await request(app)
      .post(eventsPath)
      .auth(adminToken, { type: 'bearer' })
      .send(eventFields(overrides));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toEqual(expect.any(String));
    expect(
      await prisma.event.count({ where: { code: { startsWith: prefix } } }),
    ).toBe(0);
  });

  test('updates supplied event details and accepts an unchanged code', async () => {
    const existing = await seed();
    const response = await request(app)
      .put(eventPath(existing.id))
      .auth(adminToken, { type: 'bearer' })
      .send({ name: 'Updated Event', ticketPrice: 25.5, code: existing.code });

    expect(response.status).toBe(200);
    expect(response.body.event).toMatchObject({
      id: existing.id,
      name: 'Updated Event',
      code: existing.code,
      ticketPrice: '25.50',
      availableSeats: existing.availableSeats,
    });
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: existing.id } }))
        .name,
    ).toBe('Updated Event');
  });

  test('rejects a duplicate code during update without changing the event', async () => {
    const first = await seed();
    const second = await seed();
    const response = await request(app)
      .put(eventPath(second.id))
      .auth(adminToken, { type: 'bearer' })
      .send({ code: first.code.toLowerCase(), name: 'Should not be saved' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_CODE_TAKEN');
    expect(
      await prisma.event.findUnique({ where: { id: second.id } }),
    ).toMatchObject({
      code: second.code,
      name: second.name,
    });
  });

  test.each([
    [{}, 'an empty update'],
    [{ availableSeats: 99 }, 'an inventory edit'],
    [{ ticketPrice: '-1.00' }, 'a negative price'],
  ])('rejects invalid update data (%s, %s)', async (body) => {
    const existing = await seed();
    const response = await request(app)
      .put(eventPath(existing.id))
      .auth(adminToken, { type: 'bearer' })
      .send(body);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: existing.id } }))
        .availableSeats,
    ).toBe(20);
  });

  test('soft-deletes an event and excludes it from listing and search', async () => {
    const existing = await seed();
    const response = await request(app)
      .delete(eventPath(existing.id))
      .auth(adminToken, { type: 'bearer' });
    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    const stored = await prisma.event.findUniqueOrThrow({
      where: { id: existing.id },
    });
    expect(stored.deletedAt).toBeInstanceOf(Date);
    for (const path of [eventsPath, searchPath]) {
      const read = await request(app)
        .get(path)
        .auth(userToken, { type: 'bearer' });
      expect(read.status).toBe(200);
      expect(read.body.events.some(({ id }) => id === existing.id)).toBe(false);
    }
    const repeated = await request(app)
      .delete(eventPath(existing.id))
      .auth(adminToken, { type: 'bearer' });
    expect(repeated.status).toBe(404);
    const update = await request(app)
      .put(eventPath(existing.id))
      .auth(adminToken, { type: 'bearer' })
      .send({ name: 'Deleted event' });
    expect(update.status).toBe(404);
  });

  test.each(['put', 'delete'])(
    '%s returns 404 for an unknown UUID',
    async (method) => {
      const eventRequest = request(app)[method](eventPath(randomUUID()));
      const response = await eventRequest
        .auth(adminToken, { type: 'bearer' })
        .send({ name: 'Update' });
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );

  test('rejects an invalid event identifier', async () => {
    const response = await request(app)
      .delete(eventPath('invalid'))
      .auth(adminToken, { type: 'bearer' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('event listing and search', () => {
  test('returns only future, visible events including sold-out ones, in start-time order', async () => {
    const later = await seed({ startsAt: date(9) });
    const soon = await seed({ startsAt: date(2), availableSeats: 0 });
    await seed({ startsAt: date(-1) });
    await seed({ startsAt: date(1), deletedAt: new Date() });

    const response = await request(app)
      .get(eventsPath)
      .auth(userToken, { type: 'bearer' });
    expect(response.status).toBe(200);
    expect(response.body.events.map(({ id }) => id)).toEqual([
      soon.id,
      later.id,
    ]);
    expect(response.body.pagination).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      totalPages: 1,
    });
  });

  test('accepts historical records for admin maintenance and excludes them from discovery', async () => {
    const input = eventFields({ startsAt: date(-2) });
    const created = await request(app)
      .post(eventsPath)
      .auth(adminToken, { type: 'bearer' })
      .send(input);
    expect(created.status).toBe(201);
    for (const path of [eventsPath, searchPath]) {
      const response = await request(app)
        .get(path)
        .auth(userToken, { type: 'bearer' });
      expect(response.status).toBe(200);
      expect(response.body.events).toEqual([]);
    }
  });

  test.each([eventsPath, searchPath])(
    'paginates %s with a stable tie-breaker and an empty out-of-range page',
    async (path) => {
      const startsAt = date(5);
      const first = await seed({ startsAt });
      const second = await seed({ startsAt });
      const third = await seed({ startsAt: date(9) });
      const sorted = [first.id, second.id].sort();
      const getPage = (page) =>
        request(app)
          .get(path)
          .query({ page, pageSize: 2 })
          .auth(userToken, { type: 'bearer' });

      const one = await getPage(1);
      expect(one.status).toBe(200);
      expect(one.body.events.map(({ id }) => id)).toEqual(sorted);
      expect(one.body.pagination).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      const two = await getPage(2);
      expect(two.status).toBe(200);
      expect(two.body.events.map(({ id }) => id)).toEqual([third.id]);
      const four = await getPage(4);
      expect(four.status).toBe(200);
      expect(four.body.events).toEqual([]);
      expect(four.body.pagination).toEqual({
        page: 4,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
    },
  );

  const startsAt = date(4);
  test.each([
    ['name', { name: 'JAZZ' }],
    ['venue', { venue: 'river' }],
    ['category', { category: 'music' }],
    ['date range', { startDate: startsAt, endDate: startsAt }],
    ['price range', { minPrice: '25.00', maxPrice: '25.00' }],
    [
      'combined filters',
      {
        name: 'jazz',
        venue: 'river',
        category: 'Music',
        startDate: startsAt,
        maxPrice: 25,
      },
    ],
  ])(
    'searches by %s using inclusive range boundaries',
    async (_label, query) => {
      const match = await seed({
        name: 'Jazz Night',
        venue: 'Riverside Theater',
        category: 'Music',
        startsAt,
        ticketPrice: '25.00',
      });
      await seed({
        name: 'Rock Show',
        venue: 'Arena',
        category: 'Music Festival',
        startsAt: date(6),
        ticketPrice: '26.00',
      });
      await seed({
        name: 'Jazz Night',
        venue: 'Riverside Theater',
        category: 'Music',
        startsAt: date(-1),
        ticketPrice: '25.00',
      });
      await seed({
        name: 'Jazz Night',
        venue: 'Riverside Theater',
        category: 'Music',
        startsAt,
        ticketPrice: '25.00',
        deletedAt: new Date(),
      });

      const response = await request(app)
        .get(searchPath)
        .query(query)
        .auth(userToken, { type: 'bearer' });
      expect(response.status).toBe(200);
      expect(response.body.events.map(({ id }) => id)).toEqual([match.id]);
      expect(response.body.pagination.total).toBe(1);
    },
  );

  test('treats SQL wildcard characters in search text literally', async () => {
    const match = await seed({ name: 'Save 50%_Today' });
    await seed({ name: 'Save 500XToday' });
    const response = await request(app)
      .get(searchPath)
      .query({ name: '%_' })
      .auth(userToken, { type: 'bearer' });
    expect(response.status).toBe(200);
    expect(response.body.events.map(({ id }) => id)).toEqual([match.id]);
  });

  test.each([
    [eventsPath, { page: 0 }],
    [eventsPath, { pageSize: 101 }],
    [searchPath, { page: 1.5 }],
    [searchPath, { startDate: date(10), endDate: date(2) }],
    [searchPath, { startDate: 'not-a-date' }],
    [searchPath, { minPrice: 20, maxPrice: 10 }],
  ])('rejects invalid query parameters for %s (%j)', async (path, query) => {
    const response = await request(app)
      .get(path)
      .query(query)
      .auth(userToken, { type: 'bearer' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/events/:id/add-seats', () => {
  function addSeats(id, body, token = adminToken) {
    const call = request(app)
      .post(`${eventPath(id)}/add-seats`)
      .send(body);
    return token ? call.auth(token, { type: 'bearer' }) : call;
  }

  test('adds seats to the existing count and returns the updated event', async () => {
    const event = await seed({ availableSeats: 12 });
    const response = await addSeats(event.id, { seats: 50 });

    expect(response.status).toBe(200);
    expect(response.body.event).toMatchObject({
      id: event.id,
      availableSeats: 62,
    });
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
        .availableSeats,
    ).toBe(62);
  });

  test('accumulates concurrent additions to a sold-out event', async () => {
    const event = await seed({ availableSeats: 0 });
    const responses = await Promise.all(
      [2, 3].map((seats) => addSeats(event.id, { seats })),
    );

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
        .availableSeats,
    ).toBe(5);
  });

  test.each([0, -1, 1.5, '2', undefined, 2_147_483_648])(
    'rejects invalid quantity %p without changing inventory',
    async (seats) => {
      const event = await seed();
      const response = await addSeats(event.id, { seats });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(
        await prisma.event.findUnique({ where: { id: event.id } }),
      ).toMatchObject({
        availableSeats: event.availableSeats,
        updatedAt: event.updatedAt,
      });
    },
  );

  test.each([
    [null, 401, 'UNAUTHENTICATED'],
    [userToken, 403, 'FORBIDDEN'],
  ])(
    'rejects an unauthorized caller with HTTP %s (%s)',
    async (token, status, errorCode) => {
      const event = await seed();
      const response = await addSeats(event.id, { seats: 3 }, token);

      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(errorCode);
      expect(
        (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
          .availableSeats,
      ).toBe(event.availableSeats);
    },
  );

  test('rejects an invalid event ID', async () => {
    const response = await addSeats('not-a-uuid', { seats: 1 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('returns 404 for an unknown event', async () => {
    const response = await addSeats(randomUUID(), { seats: 1 });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  test('returns 404 for a deleted event and leaves its seats unchanged', async () => {
    const event = await seed({ deletedAt: new Date() });
    const response = await addSeats(event.id, { seats: 1 });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
        .availableSeats,
    ).toBe(event.availableSeats);
  });

  test('rejects an addition that would overflow seat capacity', async () => {
    const event = await seed({ availableSeats: 2_147_483_647 });
    const response = await addSeats(event.id, { seats: 1 });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SEAT_CAPACITY_EXCEEDED');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } }))
        .availableSeats,
    ).toBe(event.availableSeats);
  });
});
