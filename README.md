# Event Ticket Booking System

This scaffold contains a React frontend in `apps/web` and an Express API in
`apps/api`. The starter page checks API connectivity through the Vite proxy.
`GET /api/health` reports process health. Prisma has a separate PostgreSQL
connection check and the initial migration for users, events, and bookings.

## Local setup

Use Node.js 22.12+ (22.x) or 24.x, npm, and a PostgreSQL server for database checks.
Run these commands from the monorepo root in PowerShell.

```powershell
npm ci
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
npm run dev
```

Open http://127.0.0.1:5173 and select **Check API**, or call
http://127.0.0.1:3000/api/health directly. If you change the API port, update
`API_PROXY_TARGET` in `apps/web/.env`. The apps can also run in separate
terminals with `npm run dev:api` and `npm run dev:web`.

## PostgreSQL

Create an empty database using your local PostgreSQL installation or use an
existing development instance. Set `DATABASE_URL` in `apps/api/.env` to its
connection URL. Use the format
`postgresql://<user>:<password>@<host>:<port>/<database>` and percent-encode
reserved characters in credentials. Keep local environment files private.

```powershell
npm run db:validate
npm run db:generate
npm run db:migrate
npm run db:status
npm run db:check
```

The connection check runs `SELECT 1` through Prisma. The API health endpoint
works independently of PostgreSQL.

### Data model

- Store emails in trimmed lowercase and event codes in trimmed uppercase.
  PostgreSQL enforces the canonical forms and uniqueness.
- Prices use PostgreSQL decimals with two fractional digits. When booking logic
  is introduced, it must calculate `Booking.totalPrice` from the current ticket
  price and quantity within the booking transaction. Store that total once so
  later changes to `Event.ticketPrice` leave past totals intact.
- PostgreSQL permits zero available seats and requires at least one ticket per
  booking. Foreign keys preserve booking history by restricting deletion of
  referenced users and events. The event model supports soft deletion.

## Checks

```powershell
npm run lint
npm run format:check
npm run typecheck
npm run build
```

Use `npm run format` to apply formatting. After building, start the compiled API
with `npm run start -w @ticket-booking/api`.

## My AI Usage

OpenAI Codex helped trace the assessment requirements, propose the architecture,
and scaffold the two applications, database schema, and local verification commands. This moved
setup forward before the first feature's red–green–refactor cycle and made the
separate API and database checks explicit.
