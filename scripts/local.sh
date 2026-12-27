#!/bin/sh
# Runs Aqderi on this machine: database, demo accounts, screens and API.
#   npm run local              start (data is kept between runs)
#   npm run local -- --reset   delete the local data and start fresh
# Test data only: the local database accepts connections from this machine without a password.
set -e
cd "$(dirname "$0")/.."
command -v pg_config >/dev/null && BIN=$(pg_config --bindir) || BIN=
[ -x "$BIN/initdb" ] || BIN=/usr/lib/postgresql/16/bin
[ -x "$BIN/initdb" ] || { echo "PostgreSQL 16 was not found. Ubuntu: sudo apt install postgresql-16"; exit 1; }
[ -d node_modules ] || npm ci
PORT=${LOCAL_DB_PORT:-54330}

# PostgreSQL refuses to run as root, so root hands it to the postgres user.
if [ "$(id -u)" = 0 ]; then
  DATA=${LOCAL_DB_DIR:-/var/tmp/aqderi-local}
  as_db() { su postgres -c "cd /tmp && $*"; }
else
  DATA=${LOCAL_DB_DIR:-$PWD/.local}
  as_db() { sh -c "$*"; }
fi

[ "${1:-}" != "--reset" ] || rm -rf "$DATA"
mkdir -p "$DATA"
[ "$(id -u)" != 0 ] || chown postgres "$DATA"
[ -f "$DATA/pg/PG_VERSION" ] || as_db "'$BIN/initdb' -D '$DATA/pg' -U postgres --auth=trust" >/dev/null
as_db "'$BIN/pg_ctl' -D '$DATA/pg' -l '$DATA/log' -w -o \"-p $PORT -k '$DATA' -c listen_addresses=127.0.0.1\" start" >/dev/null
stop() { as_db "'$BIN/pg_ctl' -D '$DATA/pg' -m fast stop" >/dev/null 2>&1 || true; }
trap stop EXIT
trap 'exit 130' INT TERM

export PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres
sql() { "$BIN/psql" -qtA -v ON_ERROR_STOP=1 "$@"; }
if [ "$(sql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='aqderi_local'")" = 0 ]; then
  for r in aqderi_owner aqderi_app aqderi_platform; do
    [ -n "$(sql -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname='$r'")" ] || sql -d postgres -c "CREATE ROLE $r LOGIN"
  done
  sql -d postgres -c 'CREATE DATABASE aqderi_local OWNER aqderi_owner'
fi
if [ -z "$(sql -d aqderi_local -c "SELECT to_regclass('public.\"Institution\"')")" ]; then
  # One transaction, so a failure leaves nothing half-made.
  PGOPTIONS='-c role=aqderi_owner' sql -d aqderi_local -1 \
    -f prisma/migrations/0001_init/migration.sql -f prisma/rls.sql -f prisma/onboarding.sql \
    $(for f in prisma/migrations/000[2-8]_*.sql; do printf -- '-f %s ' "$f"; done) >/dev/null
fi

if [ ! -f .dev.vars ]; then
  KEY=$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64"))')
  sed "s|^MFA_KEY=.*|MFA_KEY=\"$KEY\"|" .dev.vars.example > .dev.vars
fi
MFA_KEY=$(sed -n 's/^MFA_KEY=//p' .dev.vars | tr -d '"')

URL="127.0.0.1:$PORT/aqderi_local"
APP_URL="postgresql://aqderi_app:local@$URL" PLATFORM_URL="postgresql://aqderi_platform:local@$URL"
MFA_KEY=$MFA_KEY APP_URL=$APP_URL PLATFORM_URL=$PLATFORM_URL OWNER_URL="postgresql://aqderi_owner:local@$URL" \
  node --experimental-strip-types scripts/seed.ts

npm run build
cat <<EOF

Aqderi is starting at http://localhost:8787   (Ctrl+C stops it)
  Institution short name: demo
  Admin:    admin@demo.test
  Password: local demo password
  Platform admin: platform@demo.test, same password, at http://localhost:8787/#platform

EOF
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=$APP_URL \
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PLATFORM_HYPERDRIVE=$PLATFORM_URL \
  npx wrangler dev --port 8787
