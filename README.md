# Aqderi
Attendance management for Nigerian tertiary institutions. Powered by Kryptonia Tech Ltd.

Status: Phase 1 in progress. API: `POST /api/register`, `POST /api/login`, `GET /api/me` plus `/api/mfa/setup`, `/api/mfa/confirm`, `/api/platform/approve` (not deployed). See `docs/ARCHITECTURE.md`.

- Unit tests (Node 22): `node --experimental-strip-types --test tests/unit.test.ts`
- Database isolation tests (disposable PostgreSQL 16, superuser): `sh tests/run-db.sh`

The SQL files in `prisma/` are the source of truth; `schema.prisma` covers only the first migration.
