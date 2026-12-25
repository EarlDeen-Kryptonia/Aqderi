#!/bin/sh
# Usage: run as a PostgreSQL superuser, against a disposable cluster.
set -e
psql -q -v ON_ERROR_STOP=1 -d postgres -c 'CREATE ROLE aqderi_owner LOGIN' -c 'CREATE ROLE aqderi_app LOGIN' \
  -c 'CREATE ROLE aqderi_platform LOGIN' -c 'CREATE DATABASE aqderi_test OWNER aqderi_owner'
# Mimic Supabase's default grants to its public API role.
psql -q -d aqderi_test -c 'DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$' \
  -c 'ALTER DEFAULT PRIVILEGES FOR ROLE aqderi_owner IN SCHEMA public GRANT ALL ON TABLES TO anon' \
  -c 'ALTER DEFAULT PRIVILEGES FOR ROLE aqderi_owner IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon'
for f in prisma/migrations/0001_init/migration.sql prisma/rls.sql prisma/onboarding.sql prisma/migrations/0002_mfa.sql prisma/migrations/0003_structure.sql prisma/migrations/0004_academics.sql prisma/migrations/0005_people.sql prisma/migrations/0006_accounts.sql prisma/migrations/0007_attendance.sql prisma/migrations/0008_supabase.sql; do
  PGOPTIONS='-c role=aqderi_owner' psql -q -v ON_ERROR_STOP=1 -d aqderi_test -f "$f"
done
psql -q -d aqderi_test -f tests/isolation.sql
