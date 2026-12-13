# API test report

Run date: December 13, 2026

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
