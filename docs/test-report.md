# Test report

Run date: December 13, 2026

## Final submission run

| Check                                        | Measured result                           |
| -------------------------------------------- | ----------------------------------------- |
| Backend Jest and Supertest on PostgreSQL 17  | 3 suites passed, 116 tests passed         |
| Frontend Vitest and React Testing Library    | 1 suite passed, 7 tests passed            |
| Chrome with Vite, Express, and PostgreSQL    | Member and admin workflows passed         |
| Prisma schema validation and migration check | Schema valid and no pending migrations    |
| TypeScript and ESLint                        | Both workspaces passed                    |
| Production builds                            | Express TypeScript and Vite builds passed |
| `npm audit --omit=dev --audit-level=high`    | 0 vulnerabilities reported                |

The final workspace test run used Prisma 7.10.1 and the patched Effect 3.x CLI
dependency. Before the final workspace run, both browser journeys passed on
Prisma 7.10.1. The final lockfile changed only the CLI's Effect dependency after
those browser checks. The compiled API smoke check also passed on the final
lockfile.

The Jest and Supertest integration suite ran against a dedicated PostgreSQL 17
database with the project migration applied. Run it with `npm test` from the
monorepo root after following the test database setup in the README.

## Authentication

| TDD phase | Git commit              | Actual result                                                                                       |
| --------- | ----------------------- | --------------------------------------------------------------------------------------------------- |
| Red       | `6b4a0b9`               | 21 failed as expected. The API returned 404 for auth requests and the bearer middleware was absent. |
| Green     | `99c94cd`               | 21 passed, 0 failed.                                                                                |
| Refactor  | Token handling refactor | 21 passed, 0 failed.                                                                                |

The final suite covered nine registration cases, six login cases, and six JWT
and protected-route cases. It checked the stored bcrypt hash and duplicate
registration against PostgreSQL. Token tests covered valid, missing,
malformed, wrongly signed, expired, and non-expiring tokens.

A separate HTTP smoke test passed for the compiled API's health, registration,
and login endpoints. ESLint, Prettier, and both application builds passed.

## Event management

| TDD phase | Git commit            | Actual result                                                                  |
| --------- | --------------------- | ------------------------------------------------------------------------------ |
| Red       | `e4698a5`             | 45 event tests failed as expected on missing routes. All 21 auth tests passed. |
| Green     | `4f713ea`             | All 66 integration tests passed.                                               |
| Refactor  | Shared API validation | All 66 integration tests passed.                                               |

The event suite covers admin writes, authenticated reads, code conflicts,
validation, historical and deleted records, all five search filters,
combined filters, and stable pagination.

## Ticket booking

| TDD phase | Git commit              | Actual result                                                                                         |
| --------- | ----------------------- | ----------------------------------------------------------------------------------------------------- |
| Red       | `d640887`, `2a9e87b`    | 20 booking tests failed before implementation. The existing auth gate and 66 regression cases passed. |
| Green     | `65261d4`               | All 87 integration tests passed.                                                                      |
| Refactor  | Seat reservation helper | All 87 integration tests passed.                                                                      |

Concurrency tests wait for PostgreSQL to report overlapping lock contention.
They confirm that only one request can claim the last seats, pricing reflects a
committed edit, and an event that starts during a lock wait cannot be booked.
The rollback case observes the seat update followed by a real foreign-key
failure on insert, then checks that seats, the event timestamp, and booking
count are unchanged. A maximum-value test verifies price precision to the cent.

## Seat additions and personal history

The test-first commit `e855d0d` produced 17 expected failures. The event auth
gate already rejected unauthenticated seat additions. Implementation commit
`ffa36e2` passed all 105 tests. The refactor run also passed all 105 tests.

Coverage includes concurrent seat increments, invalid quantities and limits,
missing and deleted events, role checks, empty history, and owner isolation.

## Booking cancellation

The test-first commit `5ff1f2c` produced 10 expected failures. The existing
authentication gate and all 105 regression tests passed. Implementation
commit `476201f` passed all 116 tests.

The cancellation suite covers ownership, the event start cutoff, repeated and
overlapping requests, exact seat restoration, and rollback when PostgreSQL
rejects an inventory update. The refactor run also passed all 116 tests.

## Frontend browser verification

Afterglow ran through Vite in Chrome against the existing Express API and a
disposable, migrated PostgreSQL database. Test events were created through
the admin UI and were removed after verification.

- Member flow passed for registration, login, refresh persistence, authenticated
  routes, event search and filters, ticket validation, booking, booking history,
  cancellation confirmation, restored inventory, and logout.
- Admin flow passed for login, event creation, editing, adding seats, and
  deletion. A regular account was denied access to the admin page.
- Rejected credentials and a server-side insufficient-seats error were shown
  in the UI. The event refreshed to sold out and booking was disabled.
- Desktop and mobile dashboards were visually checked. The mobile page had no
  horizontal overflow at 390 pixels, and Chrome reported no uncaught page errors.

TypeScript, ESLint, Prettier, the frontend production build, and all 116 backend
integration cases passed.
