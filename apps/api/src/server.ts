import { PrismaPg } from '@prisma/adapter-pg';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { PrismaClient } from './generated/prisma/client.js';

const prisma = env.auth
  ? new PrismaClient({
      adapter: new PrismaPg({ connectionString: env.auth.databaseUrl }),
    })
  : undefined;
const app = createApp(
  prisma && env.auth ? { prisma, jwtSecret: env.auth.jwtSecret } : undefined,
);

app.listen(env.port, env.host, () => {
  console.log(`API listening at http://${env.host}:${env.port}`);
});
