#!/bin/sh
# Applies new files in db/migrations, once each, as the table owner. Safe to run again.
# Connect with the usual psql variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE).
#   sh scripts/migrate.sh            apply
#   sh scripts/migrate.sh --pending  list what would be applied, and change nothing
set -e
cd "$(dirname "$0")/.."
DIR=${MIGRATIONS_DIR:-db/migrations}
sql() { psql -X -qtA -v ON_ERROR_STOP=1 "$@"; }
has() { [ "$(sql -c "SELECT to_regclass('public.$1') IS NOT NULL")" = t ]; }

if [ "${1:-}" = "--pending" ]; then
  if has schema_migrations; then DONE=$(sql -c 'SELECT name FROM schema_migrations'); else DONE=; fi
  # A database set up before this script existed already has the first eight.
  OLD=; if [ -z "$DONE" ] && has '"Institution"'; then OLD=1; fi
  for f in "$DIR"/*.sql; do
    n=$(basename "$f" .sql)
    case "$n" in 000[1-8]_*) [ -z "$OLD" ] || continue ;; esac
    printf '%s\n' "$DONE" | grep -qx "$n" || echo "$n"
  done
  exit 0
fi

# One session, so the lock stops two runs from overlapping.
{
  cat <<'SQL'
SET client_min_messages = warning;
SELECT pg_advisory_lock(727001) \g /dev/null
CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY, checksum text, "appliedAt" timestamptz NOT NULL DEFAULT now());
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

-- A database set up before this script existed: record the first eight, but only if all of them are there.
SELECT NOT EXISTS (SELECT 1 FROM schema_migrations) AND to_regclass('public."Institution"') IS NOT NULL AS old \gset
\if :old
DO $$ BEGIN
  IF NOT (to_regclass('public."RecoveryCode"') IS NOT NULL AND to_regclass('public."Course"') IS NOT NULL
      AND to_regclass('public."Student"') IS NOT NULL AND to_regclass('public."Activation"') IS NOT NULL
      AND to_regclass('public."Attendance"') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public."User"') AND attname = 'mfaStep')
      AND (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public."PlatformAdmin"')))
  THEN RAISE EXCEPTION 'This database is only partly set up. Nothing was changed.'; END IF;
END $$;
INSERT INTO schema_migrations(name) VALUES ('0001_init'), ('0002_mfa'), ('0003_structure'), ('0004_academics'),
  ('0005_people'), ('0006_accounts'), ('0007_attendance'), ('0008_supabase');
\echo Existing database recognised.
\endif
SQL
  for f in "$DIR"/*.sql; do
    n=$(basename "$f" .sql)
    case "$n" in *[!a-z0-9_]*) echo "Bad migration name: $n" >&2; echo '\quit 1'; continue ;; esac
    sum=$(cksum < "$f" | tr ' ' '-')
    cat <<SQL
SELECT NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name='$n') AS todo,
  EXISTS (SELECT 1 FROM schema_migrations WHERE name='$n' AND checksum <> '$sum') AS edited \gset
\if :edited
DO \$\$ BEGIN RAISE EXCEPTION '$n was edited after it was applied. Add a new migration instead.'; END \$\$;
\endif
\if :todo
BEGIN;
\i $f
INSERT INTO schema_migrations(name, checksum) VALUES ('$n', '$sum');
COMMIT;
\echo Applied $n
\else
UPDATE schema_migrations SET checksum='$sum' WHERE name='$n' AND checksum IS NULL;
\endif
SQL
  done
} | sql
