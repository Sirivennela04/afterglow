# Event Ticket Booking System

Afterglow is a React event-booking frontend in `apps/web` backed by the Express
API in `apps/api`. Users can register, browse upcoming events, book tickets, and
cancel eligible bookings. Admins can manage events and add seats.

[Desktop dashboard](docs/screenshots/afterglow-desktop.png) ·
[Mobile dashboard](docs/screenshots/afterglow-mobile.png)

## Stack and architecture

- **Web** uses React, TypeScript, Vite, Tailwind CSS, React Router, Lucide, and Axios.
- **API** uses Node.js, TypeScript, Express, Zod, bcrypt, and signed JWTs.
- **Database** uses PostgreSQL and Prisma with checked-in SQL migrations.
- **Tests** use Jest and Supertest against PostgreSQL, Vitest and React Testing
  Library for the web workspace, and browser smoke checks in Chrome.

```text
apps/
  api/
    prisma/             Schema and migrations
    src/modules/        Auth, event, and booking routes and services
    src/middleware/     Authentication, admin authorization, and errors
    tests/integration/ PostgreSQL-backed API tests
  web/
    src/api/            Typed Axios calls and session state
    src/pages/          Auth, event discovery, booking history, and admin
    src/shared/         Reusable UI, data loading, and formatting
    src/tests/          Frontend behavior tests
docs/                   Test report and application screenshots
prompts/                Original conversation export location
```

Vite proxies frontend requests to Express. Route handlers validate inputs and
authorize access, while services own inventory and booking transactions.
PostgreSQL enforces unique identifiers, foreign keys, positive ticket quantities,
and nonnegative prices and inventory.

## Local setup

Use Node.js 22.12+ (22.x) or 24.x, npm, and a PostgreSQL server for database checks.
Run these commands from the monorepo root in PowerShell.

```powershell
npm ci
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
npm run db:generate
```

Set `DATABASE_URL` and `JWT_SECRET` in `apps/api/.env` as described below,
then run `npm run db:migrate` and `npm run dev`. Open http://127.0.0.1:5173
to register or sign in. The API health check is at
http://127.0.0.1:3000/api/health.

If you change the API port, update `API_PROXY_TARGET` in `apps/web/.env`.
To run the apps in separate terminals, use `npm run dev:api` and
`npm run dev:web`.

### Environment variables

| Variable            | File                               | Purpose                                                |
| ------------------- | ---------------------------------- | ------------------------------------------------------ |
| `DATABASE_URL`      | `apps/api/.env`                    | PostgreSQL connection for the API and migrations       |
| `JWT_SECRET`        | `apps/api/.env`                    | Random signing secret, at least 32 bytes               |
| `HOST`              | `apps/api/.env`                    | API binding, defaults to `127.0.0.1`                   |
| `PORT`              | `apps/api/.env`                    | API port, defaults to `3000`                           |
| `API_PROXY_TARGET`  | `apps/web/.env`                    | Vite proxy target, defaults to `http://127.0.0.1:3000` |
| `TEST_DATABASE_URL` | Test shell or `apps/api/.env.test` | Dedicated PostgreSQL integration test database         |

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

## Authentication

Set `DATABASE_URL` and `JWT_SECRET` in `apps/api/.env`, apply the database
migration, then restart the API. Generate an independent random signing secret,
for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`,
and copy it into the ignored environment file. The API can run in health-check
mode with both settings blank.

| Endpoint                  | Request body                | Successful response          |
| ------------------------- | --------------------------- | ---------------------------- |
| `POST /api/auth/register` | `name`, `email`, `password` | `201` with `{ user }`        |
| `POST /api/auth/login`    | `email`, `password`         | `200` with `{ user, token }` |

Registration always creates a regular user. Passwords must be at least eight
characters and at most 72 UTF-8 bytes. Login returns a 15-minute JWT for
the `Authorization: Bearer <token>` header on protected routes.

The frontend keeps the signed-in session in browser local storage so the user
can refresh the page. Logout, token expiry, and a rejected token end the local
session. The backend authorizes each protected API request.

### Local admin setup

Register the admin account through the site first. A database operator can
promote that account in the development database with the following SQL.
Replace the example email with the account's registered email.

```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'admin@example.invalid';
```

Sign in again to obtain a token with the new role. The admin page lists the
upcoming catalog exposed by the existing event API.

## Event management API

All event endpoints require a bearer token. Create, update, and delete require
the `ADMIN` role.

| Endpoint                 | Request                                                                          | Success                             |
| ------------------------ | -------------------------------------------------------------------------------- | ----------------------------------- |
| `POST /api/events`       | `code`, `name`, `venue`, `category`, `startsAt`, `ticketPrice`, `availableSeats` | `201` with `{ event }`              |
| `GET /api/events`        | Optional `page` and `pageSize`                                                   | `200` with upcoming events          |
| `GET /api/events/search` | Optional pagination and search filters below                                     | `200` with matching upcoming events |
| `PUT /api/events/:id`    | One or more event detail fields from creation, excluding `availableSeats`        | `200` with `{ event }`              |
| `DELETE /api/events/:id` | Event UUID in the path                                                           | `204`                               |

- Both reads return `{ events, pagination: { page, pageSize, total, totalPages } }`.
  Pages start at 1. The default page size is 20 and the maximum is 100. Results
  are sorted by start time and then ID. A page past the end has an empty array.
- Search accepts `name`, `venue`, `category`, `startDate`, `endDate`,
  `minPrice`, and `maxPrice`. Name and venue use case-insensitive partial
  matches, and category uses a case-insensitive exact match. Supplied filters
  combine with AND, and date and price ranges include their endpoints.
- Send dates as ISO 8601 timestamps with an offset, such as
  `2027-01-10T18:30:00+05:30`. Send prices as decimal strings or numbers with up
  to two fractional digits. Responses serialize prices as two-decimal strings.
- Admins may maintain historical records. Both reads exclude events that have
  started and soft-deleted events. Future sold-out events remain visible.
  Soft-deleted events retain their codes.

## Ticket booking API

`POST /api/events/:id/add-seats` requires an admin bearer token and accepts
`{ "seats": 50 }`. The quantity must be a positive integer. Success returns
`200` with `{ event }` and the updated availability. An unknown or deleted
event returns `404`, and integer capacity overflow returns `409`.

`GET /api/bookings/me` requires a bearer token and returns `200` with
`{ bookings }` for the caller, newest first. Each booking includes its
status, quantity, original total, booking date, and the event's ID, code,
name, venue, category, and start time. The list includes cancelled bookings
and bookings for deleted events. An empty history returns `{ bookings: [] }`.

`POST /api/bookings/:id/cancel` requires the booking owner's bearer token.
It returns `200` with `{ booking }` and status `CANCELLED`. Only confirmed
bookings for events that have yet to start can be cancelled. A missing or
other user's booking returns `404`. A repeated or late cancellation, or a
seat capacity conflict, returns `409`. Cancellation and seat restoration
commit together. Bookings for soft-deleted events can still be cancelled
before the event starts.

`POST /api/events/:id/book` requires a bearer token and a JSON body such as
`{ "tickets": 2 }`. Success returns `201` with `{ booking }`, including its
ID, user and event IDs, ticket count, two-decimal `totalPrice` string,
`bookedAt` timestamp, and `CONFIRMED` status.

| Status | Reason                                    |
| ------ | ----------------------------------------- |
| `400`  | Invalid event UUID or ticket quantity     |
| `401`  | Missing or invalid bearer token           |
| `404`  | Missing or deleted event                  |
| `409`  | The event started or too few seats remain |

PostgreSQL conditionally decrements inventory and computes the price from
the updated row. Prisma commits the debit and booking insert together. A
failed insert rolls back the debit. Prisma connections use UTC so event
timestamps and the database clock agree on the booking cutoff.

## Data model

| Model     | Main fields                                                                                     | Relationships                     |
| --------- | ----------------------------------------------------------------------------------------------- | --------------------------------- |
| `User`    | UUID, name, unique email, password hash, role, creation timestamp                               | One user can own many bookings    |
| `Event`   | UUID, unique code, name, venue, category, start time, ticket price, available seats, timestamps | One event can have many bookings  |
| `Booking` | UUID, user ID, event ID, ticket count, original total, booking date, status                     | Belongs to one user and one event |

- Store emails in trimmed lowercase and event codes in trimmed uppercase.
  PostgreSQL enforces the canonical forms and uniqueness.
- Prices use PostgreSQL decimals with two fractional digits. The booking
  transaction calculates and stores `Booking.totalPrice` from the current
  event price and quantity. Later event price edits leave that total intact.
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

### Run the test suites

Run the frontend suite by itself with `npm run test -w @ticket-booking/web`.
The root `npm test` command runs both workspaces. The backend suite needs the
separate test database configured below. See the [test report](docs/test-report.md)
for actual run results.

Create a separate PostgreSQL test database. In a PowerShell terminal at the
monorepo root, enter its connection URL and apply the migrations before testing.

```powershell
$env:TEST_DATABASE_URL = Read-Host 'PostgreSQL test database URL'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run db:migrate
Remove-Item Env:DATABASE_URL
npm test
```

The suites use Jest, Supertest, and real PostgreSQL. They create records with
unique test email domains or event-code prefixes and delete their own records
during teardown.

## My AI Usage

OpenAI Codex helped trace the assessment requirements, propose the architecture,
and scaffold the two applications, database schema, and local verification
commands. For authentication, Codex drafted failing Supertest cases, implemented
registration and login, and refactored bearer-token handling. The separate red
and green runs recorded where auth was missing and confirmed the same behavior
against PostgreSQL after implementation.

For event management, Codex helped specify pagination and search behavior in
the red suite, implement the event routes and services, and reuse validation
handling across modules. The existing auth suite continued to run alongside
the new event tests.

For ticket booking, Codex helped write failing integration tests for inventory,
pricing, concurrency, and rollback. It helped diagnose a timezone mismatch and
verify the conditional update and booking insert against PostgreSQL.

For seat additions and personal history, Codex helped draft authorization and
owner-isolation tests, implement the atomic increment and scoped lookup, and
rerun the PostgreSQL suite after sharing booking response serialization.

For cancellation, Codex helped write tests for ownership, contention,
and rollback, then implemented and verified the transaction against PostgreSQL.

For the frontend, Codex implemented the React pages against the existing
API and verified member and admin workflows using Chrome, Express, and
PostgreSQL. The built-in image generator produced the local
`apps/web/public/concert-hero.webp` asset from this prompt.

> Use case: photorealistic-natural. Asset type: wide website hero photograph.
> Premium editorial photo from behind a packed live concert crowd, dark navy
> black silhouettes, stage spotlights electric violet and cyan, light haze
> and realistic photo grain. Wide landscape composition, light and visual
> interest weighted to the right with left third darker and quieter for
> overlay. No lettering, logos, or watermarks.

For final submission preparation, Codex reviewed authorization, inventory
transactions and frontend behavior, added repeatable frontend tests, and
helped verify the dependencies, builds, and public-repository contents.
