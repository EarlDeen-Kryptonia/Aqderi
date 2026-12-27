#!/bin/sh
# Starts the app on a throwaway database, runs the browser test, then cleans up.
# Needs PostgreSQL 16 and Chromium (`npx playwright install chromium`). Uses port 8787.
set -e
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
chmod 755 "$DIR"
LOG="$DIR/app.log"
if curl -s --noproxy localhost -o /dev/null http://localhost:8787; then echo "Stop whatever is using port 8787 first."; exit 1; fi
LOCAL_DB_DIR="$DIR/db" LOCAL_DB_PORT=54331 setsid sh scripts/local.sh >"$LOG" 2>&1 &
APP=$!
stop() {
  kill -TERM "-$APP" 2>/dev/null || true
  sleep 3
  kill -KILL "-$APP" 2>/dev/null || true
  # PostgreSQL runs in its own session, so stop it by its process id. INT means shut down now.
  [ ! -f "$DIR/db/pg/postmaster.pid" ] || kill -INT "$(head -1 "$DIR/db/pg/postmaster.pid")" 2>/dev/null || true
  sleep 1
  rm -rf "$DIR"
}
trap stop EXIT
for _ in $(seq 90); do
  curl -s --noproxy localhost -o /dev/null http://localhost:8787 && break
  kill -0 "$APP" 2>/dev/null || break
  sleep 1
done
curl -s --noproxy localhost -o /dev/null http://localhost:8787 || { cat "$LOG"; echo "The app did not start."; exit 1; }
node tests/e2e.mjs || { tail -30 "$LOG"; exit 1; }
