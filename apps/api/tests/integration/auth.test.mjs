import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, test } from '@jest/globals';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import * as api from '../../dist/app.js';
import { PrismaClient } from '../../dist/generated/prisma/client.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    'Set TEST_DATABASE_URL to a migrated PostgreSQL test database.',
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const jwtSecret = randomBytes(32).toString('hex');
const emailDomain = `${randomUUID()}.example.invalid`;
const app = api.createApp ? api.createApp({ prisma, jwtSecret }) : api.app;

function registration(overrides = {}) {
  return {
    name: 'Taylor Example',
    email: `${randomUUID()}@${emailDomain}`,
    password: 'fixture-password-123',
    ...overrides,
  };
}

async function registeredUser() {
  const credentials = registration();
  const response = await request(app)
    .post('/api/auth/register')
    .send(credentials);
  expect(response.status).toBe(201);
  return { credentials, user: response.body.user };
}

async function protectedApp() {
  const { requireAuth } = await import('../../dist/middleware/require-auth.js');
  const fixture = express();
  fixture.get('/private', requireAuth(jwtSecret), (req, res) =>
    res.json(req.auth),
  );
  return fixture;
}

afterAll(async () => {
  try {
    await prisma.user.deleteMany({
      where: { email: { endsWith: `@${emailDomain}` } },
    });
  } finally {
    await prisma.$disconnect();
  }
});

describe('POST /api/auth/register', () => {
  test('registers a user, normalizes the email, and never accepts an admin role', async () => {
    const credentials = registration();
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        ...credentials,
        name: '  Taylor Example  ',
        email: `  ${credentials.email.toUpperCase()}  `,
        role: 'ADMIN',
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: {
        id: expect.any(String),
        name: 'Taylor Example',
        email: credentials.email,
        role: 'USER',
      },
    });
    expect(
      await prisma.user.count({
        where: { email: credentials.email, role: 'USER' },
      }),
    ).toBe(1);
  });

  test('rejects a duplicate email after normalization', async () => {
    const { credentials } = await registeredUser();
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...credentials, email: credentials.email.toUpperCase() });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
    expect(
      await prisma.user.count({ where: { email: credentials.email } }),
    ).toBe(1);
  });

  test('rejects a concurrent duplicate registration without creating two accounts', async () => {
    const credentials = registration();
    const results = await Promise.all([
      request(app).post('/api/auth/register').send(credentials),
      request(app).post('/api/auth/register').send(credentials),
    ]);

    expect(results.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    expect(
      await prisma.user.count({ where: { email: credentials.email } }),
    ).toBe(1);
  });

  test('rejects an invalid email', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(registration({ email: 'invalid' }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test.each(['name', 'email', 'password'])(
    'rejects a missing %s',
    async (field) => {
      const credentials = registration();
      delete credentials[field];

      const response = await request(app)
        .post('/api/auth/register')
        .send(credentials);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    },
  );

  test('rejects passwords over bcrypt’s 72-byte input limit', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(registration({ password: 'é'.repeat(37) }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('stores a bcrypt hash that matches the password', async () => {
    const { credentials } = await registeredUser();
    const record = await prisma.user.findUniqueOrThrow({
      where: { email: credentials.email },
    });

    expect(record.passwordHash).not.toBe(credentials.password);
    expect(
      await bcrypt.compare(credentials.password, record.passwordHash),
    ).toBe(true);
    expect(
      await bcrypt.compare('different-password', record.passwordHash),
    ).toBe(false);
  });
});

describe('POST /api/auth/login', () => {
  test('logs in and returns the public user and a token without a password hash', async () => {
    const { credentials, user } = await registeredUser();
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: credentials.email.toUpperCase(),
        password: credentials.password,
      });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ user, token: expect.any(String) });
  });

  test('rejects an incorrect password with a generic error', async () => {
    const { credentials } = await registeredUser();
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'incorrect-password' });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      },
    });
  });

  test('gives the same error for an unregistered email', async () => {
    const { email, password } = registration();
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email, password });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      },
    });
  });

  test.each(['email', 'password'])('rejects a missing %s', async (field) => {
    const { email, password } = registration();
    const credentials = { email, password };
    delete credentials[field];

    const response = await request(app)
      .post('/api/auth/login')
      .send(credentials);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('rejects malformed JSON with a safe validation error', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('JWT middleware on a protected route', () => {
  test('issues a signed, expiring JWT and authenticates its bearer', async () => {
    const { credentials, user } = await registeredUser();
    const { email, password } = credentials;
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email, password });
    expect(login.status).toBe(200);

    const claims = jwt.verify(login.body.token, jwtSecret, {
      algorithms: ['HS256'],
    });
    expect(claims).toMatchObject({
      sub: user.id,
      role: 'USER',
      exp: expect.any(Number),
      iat: expect.any(Number),
    });
    expect(claims.exp - claims.iat).toBe(900);
    expect(claims).not.toHaveProperty('passwordHash');

    const response = await request(await protectedApp())
      .get('/private')
      .set('Authorization', `Bearer ${login.body.token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: user.id, role: 'USER' });
  });

  test('requires a token', async () => {
    const response = await request(await protectedApp()).get('/private');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  test.each([
    ['a malformed token', () => 'invalid'],
    [
      'a token with an invalid signature',
      () =>
        jwt.sign({ role: 'USER' }, randomBytes(32), {
          subject: randomUUID(),
          expiresIn: 900,
        }),
    ],
    [
      'an expired token',
      () =>
        jwt.sign({ role: 'USER' }, jwtSecret, {
          subject: randomUUID(),
          expiresIn: -60,
        }),
    ],
    [
      'a token with no expiration',
      () => jwt.sign({ role: 'USER' }, jwtSecret, { subject: randomUUID() }),
    ],
  ])('rejects %s', async (_label, makeToken) => {
    const response = await request(await protectedApp())
      .get('/private')
      .set('Authorization', `Bearer ${makeToken()}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
});
