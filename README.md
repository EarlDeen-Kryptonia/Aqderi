# Aqderi
Attendance management for Nigerian tertiary institutions. Powered by Kryptonia Tech Ltd.

Status: Phase 1 in progress. API: `POST /api/register`, `POST /api/login`, `GET /api/me` plus `/api/mfa/setup`, `/api/mfa/confirm`, `/api/platform/approve` (not deployed). See `docs/ARCHITECTURE.md`.

## Checks
Needs Node 22 and, for the database tests, PostgreSQL 16.

```sh
npm ci
npm run check   # types, lint, unit tests, database tests, build
```

Individual steps: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db` (not as root), `npm run build`.

The SQL files in `prisma/` are the source of truth; `schema.prisma` covers only the first migration.
