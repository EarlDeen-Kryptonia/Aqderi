#!/bin/sh
# Starts a throwaway PostgreSQL, runs the isolation and API tests, then deletes it.
# Needs PostgreSQL 16 installed. Run as a normal user, not root.
set -e
cd "$(dirname "$0")/.."
command -v pg_config >/dev/null && BIN=$(pg_config --bindir) || BIN=
[ -x "$BIN/initdb" ] || BIN=/usr/lib/postgresql/16/bin
[ -x "$BIN/initdb" ] || { echo "PostgreSQL 16 was not found."; exit 1; }
PATH="$BIN:$PATH"
DIR=$(mktemp -d)
PORT=${TEST_DB_PORT:-54329}
trap 'pg_ctl -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
initdb -D "$DIR/data" -U postgres --auth=trust >/dev/null
pg_ctl -D "$DIR/data" -l "$DIR/log" -w -o "-p $PORT -k $DIR -c listen_addresses=127.0.0.1" start >/dev/null
export PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres
sh tests/run-db.sh
sh tests/migrate.sh
URL="127.0.0.1:$PORT/aqderi_test"
DATABASE_URL="postgresql://aqderi_app@$URL" PLATFORM_URL="postgresql://aqderi_platform@$URL" \
  OWNER_URL="postgresql://aqderi_owner@$URL" node --experimental-strip-types --test --test-force-exit tests/api.test.ts
