#!/usr/bin/env bash
# Sets up the database and deploys Aqderi. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"
REF=vqdznqefzjzftjiurztc

command -v psql >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq postgresql-client >/dev/null; }
echo "Nothing you type at the hidden prompts is shown or saved to the repo."
read -rp  "Paste the Supabase 'Session pooler' connection string: " POOL
read -rsp "Supabase database password: " PGPASSWORD; echo
read -rsp "Cloudflare API token: " CLOUDFLARE_API_TOKEN; echo
export PGPASSWORD CLOUDFLARE_API_TOKEN PGSSLMODE=require
HOST=$(echo "$POOL" | sed -E 's#.*@([^:/]+).*#\1#')
q() { psql "host=$HOST port=5432 dbname=postgres user=postgres.$REF" -v ON_ERROR_STOP=1 -qtA "$@"; }

echo "1/5 Database"
q -c "DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aqderi_app') THEN CREATE ROLE aqderi_app LOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aqderi_platform') THEN CREATE ROLE aqderi_platform LOGIN; END IF;
END \$\$;"
export PGHOST="$HOST" PGPORT=5432 PGDATABASE=postgres PGUSER="postgres.$REF"
PENDING=$(sh scripts/migrate.sh --pending)
if [ -n "$PENDING" ] && [ -n "$(q -c "SELECT to_regclass('public.\"Institution\"')")" ]; then
  echo "These database changes will be applied to your live data:"; echo "$PENDING"
  read -rp "Have you backed up the database? Type yes to continue: " OK
  [ "$OK" = yes ] || { echo "Stopped. Nothing was changed in the tables."; exit 1; }
fi
sh scripts/migrate.sh
OPEN=$(q -c "SELECT
  (SELECT count(*) FROM pg_class c, unnest(ARRAY['anon','authenticated']) r
     WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND has_table_privilege(r, c.oid, 'SELECT,INSERT,UPDATE,DELETE'))
+ (SELECT count(*) FROM pg_proc p, unnest(ARRAY['anon','authenticated']) r
     WHERE p.pronamespace='public'::regnamespace AND has_function_privilege(r, p.oid, 'EXECUTE'))")
[ "$OPEN" = "0" ] || { echo "STOP: $OPEN items are still open to the public API."; exit 1; }
APP_PW=$(openssl rand -hex 24); PLATFORM_PW=$(openssl rand -hex 24)
q <<SQL
ALTER ROLE aqderi_app PASSWORD '$APP_PW';
ALTER ROLE aqderi_platform PASSWORD '$PLATFORM_PW';
SQL

echo "2/5 Database links (caching off)"
link() { # name role password
  local url="postgresql://$2:$3@db.$REF.supabase.co:5432/postgres" id
  id=$(npx wrangler hyperdrive list | grep -w "$1" | grep -oE '[0-9a-f]{32}' | head -1 || true)
  if [ -n "$id" ]; then
    npx wrangler hyperdrive update "$id" --connection-string="$url" --caching-disabled true >&2
  else
    id=$(npx wrangler hyperdrive create "$1" --connection-string="$url" --caching-disabled true | tee /dev/stderr | grep -oE '[0-9a-f]{32}' | head -1)
  fi
  echo "$id"
}
APP_ID=$(link aqderi-app aqderi_app "$APP_PW")
PLATFORM_ID=$(link aqderi-platform aqderi_platform "$PLATFORM_PW")
APP_ID=$APP_ID PLATFORM_ID=$PLATFORM_ID node -e '
  const fs=require("fs"); let s=fs.readFileSync("wrangler.jsonc","utf8");
  for (const [b,id] of [["HYPERDRIVE",process.env.APP_ID],["PLATFORM_HYPERDRIVE",process.env.PLATFORM_ID]])
    s=s.replace(new RegExp(`("binding": "${b}", "id": ")[^"]*`), `$1${id}`);
  fs.writeFileSync("wrangler.jsonc",s)'

echo "3/5 Build and deploy"
npm run build
npx wrangler deploy

echo "4/5 Platform administrator"
# The encryption key is only replaced while nothing has been encrypted with it.
if [ "$(q -c 'SELECT (SELECT count(*) FROM "PlatformAdmin") + (SELECT count(*) FROM "User" WHERE "mfaSecretEnc" IS NOT NULL)')" = "0" ]; then
  read -rp  "Your platform admin email: " EMAIL
  read -rsp "Choose a platform admin password (12+ characters): " ADMIN_PASSWORD; echo
  MFA_KEY=$(openssl rand -base64 32)
  echo "$MFA_KEY" | npx wrangler secret put MFA_KEY
  SQL=$(MFA_KEY=$MFA_KEY ADMIN_PASSWORD=$ADMIN_PASSWORD node --experimental-strip-types scripts-admin.ts "$EMAIL")
  echo "$SQL" | q
  echo "Add the key shown above to your authenticator app now. It is not shown again."
else
  echo "Already set up."
fi

echo "5/5 Saving settings to GitHub"
git add wrangler.jsonc
git diff --cached --quiet || { git commit -qm "Configure deployment"; git push -q origin main; }
echo "DEPLOYED. Open the workers.dev address printed in step 3."
