import 'dotenv/config';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT ?? '3000');
const databaseUrl = process.env.DATABASE_URL?.trim();
const jwtSecret = process.env.JWT_SECRET?.trim();

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer from 1 to 65535.');
}

if (Boolean(databaseUrl) !== Boolean(jwtSecret)) {
  throw new Error(
    'Set both DATABASE_URL and JWT_SECRET to enable authentication.',
  );
}

if (jwtSecret && Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('JWT_SECRET must be at least 32 bytes.');
}

export const env = {
  host,
  port,
  auth: databaseUrl && jwtSecret ? { databaseUrl, jwtSecret } : undefined,
};
