#!/bin/sh
# Called by run-all.sh, after run-db.sh has applied the migrations to aqderi_test.
set -e
fail() { echo "MIGRATION TEST FAILED: $1"; exit 1; }
one() { psql -X -qtA -d "$PGDATABASE" -c "$1"; }
export PGDATABASE=aqderi_test
[ -z "$(sh scripts/migrate.sh)" ] || fail "a second run applied something"

# A database set up the old way: every table, but no history.
psql -q -d postgres -c 'CREATE DATABASE aqderi_old OWNER aqderi_owner'
export PGDATABASE=aqderi_old PGOPTIONS='-c role=aqderi_owner'
for f in db/migrations/000[1-8]_*.sql; do psql -X -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
NEW=$(ls db/migrations/*.sql | sed 's|.*/||; s|\.sql$||' | grep -v '^000[1-8]_' || true)
[ "$(sh scripts/migrate.sh --pending)" = "$NEW" ] || fail "old database lists the wrong pending changes"
[ "$(one "SELECT to_regclass('public.schema_migrations') IS NULL")" = t ] || fail "--pending changed the database"
sh scripts/migrate.sh >/dev/null
[ "$(one 'SELECT count(*) FROM schema_migrations')" = "$(ls db/migrations/*.sql | wc -l | tr -d ' ')" ] || fail "old database was not recorded"

# A new file applies once. A broken one leaves nothing behind. An edited one is refused.
TMP=$(mktemp -d); cp db/migrations/*.sql "$TMP"
export MIGRATIONS_DIR="$TMP"
echo 'CREATE TABLE "Extra" (id int);' > "$TMP/0098_extra.sql"
[ "$(sh scripts/migrate.sh --pending)" = 0098_extra ] || fail "new file not listed"
sh scripts/migrate.sh >/dev/null
[ -z "$(sh scripts/migrate.sh)" ] || fail "new file applied twice"
printf 'CREATE TABLE "Half" (id int);\nSELECT broken;\n' > "$TMP/0099_broken.sql"
if sh scripts/migrate.sh >/dev/null 2>&1; then fail "broken file accepted"; fi
[ "$(one "SELECT to_regclass('public.\"Half\"') IS NULL")" = t ] || fail "broken file left a table"
rm "$TMP/0099_broken.sql"; echo '-- changed' >> "$TMP/0098_extra.sql"
if sh scripts/migrate.sh >/dev/null 2>&1; then fail "edited file accepted"; fi
rm -rf "$TMP"; unset MIGRATIONS_DIR

# A partly set up database is refused.
unset PGOPTIONS
psql -q -d postgres -c 'CREATE DATABASE aqderi_partial OWNER aqderi_owner'
export PGDATABASE=aqderi_partial
psql -X -q -v ON_ERROR_STOP=1 -f db/migrations/0001_init.sql >/dev/null
if sh scripts/migrate.sh >/dev/null 2>&1; then fail "partial database accepted"; fi
echo "MIGRATION TESTS PASSED"
