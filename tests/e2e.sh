#!/bin/sh
# Starts the app on a throwaway database, runs the browser test, then cleans up.
# Needs PostgreSQL 16 and Chromium (`npx playwright install chromium`). Uses port 8787.
set -e
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
chmod 755 "$DIR"
LOG="$DIR/app.log"
APP=
busy() { curl -s --noproxy localhost -o /dev/null http://localhost:8787; }
if busy; then echo "Stop whatever is using port 8787 first."; exit 1; fi
stop_app() {
  [ -n "$APP" ] || return 0
  kill -TERM "-$APP" 2>/dev/null || true
  sleep 3
  kill -KILL "-$APP" 2>/dev/null || true
  # PostgreSQL runs in its own session, so stop it by its process id. INT means shut down now.
  [ ! -f "$DIR/db/pg/postmaster.pid" ] || kill -INT "$(head -1 "$DIR/db/pg/postmaster.pid")" 2>/dev/null || true
  sleep 1
  APP=
}
trap 'stop_app; rm -rf "$DIR"' EXIT
# run <MFA on: true or false> <test file>
run() {
  LOCAL_DB_DIR="$DIR/db" LOCAL_DB_PORT=54331 REQUIRE_MFA="$1" setsid sh scripts/local.sh >"$LOG" 2>&1 &
  APP=$!
  for _ in $(seq 90); do
    busy && break
    kill -0 "$APP" 2>/dev/null || break
    sleep 1
  done
  busy || { cat "$LOG"; echo "The app did not start."; exit 1; }
  node --experimental-strip-types "$2" || { tail -30 "$LOG"; exit 1; }
  stop_app
}
run false tests/e2e.mjs
run true tests/e2e-mfa.mjs
