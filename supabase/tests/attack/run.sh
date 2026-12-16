#!/usr/bin/env bash
# Runs the attack demo: builds a throwaway database from every migration, seeds a
# victim (Alice), an insider (Carol) and an attacker (Mallory), puts PostgREST
# (Supabase's API server) in front of it and runs attack.mjs.
#
#   PGHOST=localhost PGUSER=postgres supabase/tests/attack/run.sh
#
# Needs psql, node 18+ and a postgrest binary (POSTGREST_BIN, or it is
# downloaded into a temp folder).
set -euo pipefail
cd "$(dirname "$0")/../../.."

DB="${ATTACK_DB:-voucherflow_attack}"
PORT="${ATTACK_PORT:-3999}"
SECRET="attack-demo-secret-attack-demo-secret-0123"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)
WORK="$(mktemp -d)"

if [ -z "${POSTGREST_BIN:-}" ]; then
  curl -sSL -o "$WORK/pgrst.tar.xz" https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz
  tar -xf "$WORK/pgrst.tar.xz" -C "$WORK"
  POSTGREST_BIN="$WORK/postgrest"
fi

"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
"${PSQL[@]}" -d "$DB" -f supabase/tests/supabase-stub.sql
for f in supabase/migrations/*.sql; do
  "${PSQL[@]}" -d "$DB" -f "$f" 2>&1 | { grep -v NOTICE || true; }
done
"${PSQL[@]}" -d "$DB" -f supabase/tests/attack/seed.sql
"${PSQL[@]}" -d postgres -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF; END \$\$; GRANT anon, authenticated TO authenticator;"

HOST="${PGHOST:-localhost}"
if [[ "$HOST" == /* ]]; then URI="postgres://authenticator@/$DB?host=$HOST&port=${PGPORT:-5432}"
else URI="postgres://authenticator${PGPASSWORD:+:$PGPASSWORD}@$HOST:${PGPORT:-5432}/$DB"; fi
[ -n "${PGPASSWORD:-}" ] && "${PSQL[@]}" -d postgres -c "ALTER ROLE authenticator PASSWORD '$PGPASSWORD'"

cat > "$WORK/postgrest.conf" <<CONF
db-uri = "$URI"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = $PORT
CONF
"$POSTGREST_BIN" "$WORK/postgrest.conf" > "$WORK/postgrest.log" 2>&1 &
PGRST_PID=$!
trap 'kill $PGRST_PID 2>/dev/null; "${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS $DB" >/dev/null; rm -rf "$WORK"' EXIT
for _ in $(seq 1 30); do curl -fs "http://localhost:$PORT/" >/dev/null 2>&1 && break; sleep 0.5; done

API_URL="http://localhost:$PORT" JWT_SECRET="$SECRET" ATTACK_DB="$DB" node supabase/tests/attack/attack.mjs
