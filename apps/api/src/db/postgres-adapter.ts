import { PrismaPg } from '@prisma/adapter-pg';

export function createPostgresAdapter(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get('options');
  // Prisma's timestamp parameters must be interpreted as UTC by PostgreSQL.
  url.searchParams.set(
    'options',
    options ? `${options} -c TimeZone=UTC` : '-c TimeZone=UTC',
  );
  return new PrismaPg({ connectionString: url.toString() });
}
