#!/bin/sh
# Usage: run as a PostgreSQL superuser, against a disposable cluster.
set -e
psql -q -v ON_ERROR_STOP=1 -d postgres -c 'CREATE ROLE aqderi_owner LOGIN' -c 'CREATE ROLE aqderi_app LOGIN' \
  -c 'CREATE ROLE aqderi_platform LOGIN' -c 'CREATE DATABASE aqderi_test OWNER aqderi_owner'
# Mimic Supabase's default grants to its public API role.
psql -q -d aqderi_test -c 'DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$' \
  -c 'ALTER DEFAULT PRIVILEGES FOR ROLE aqderi_owner IN SCHEMA public GRANT ALL ON TABLES TO anon' \
  -c 'ALTER DEFAULT PRIVILEGES FOR ROLE aqderi_owner IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon'
PGOPTIONS='-c role=aqderi_owner' PGDATABASE=aqderi_test sh scripts/migrate.sh
psql -q -d aqderi_test -f tests/isolation.sql
