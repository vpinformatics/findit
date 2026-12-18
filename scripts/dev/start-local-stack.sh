#!/usr/bin/env bash
# Starts the LOCAL TEST HARNESS: PostgREST + gateway (+ Deno Edge Functions + optional mock Gemini).
# Prereqs: Postgres on :54329 with DB `findit_test` (scripts/dev/reset-db.sh), a PostgREST binary
# ($POSTGREST_BIN) and Deno ($DENO_BIN). Logs go to $LOG_DIR.
set -euo pipefail
cd "$(dirname "$0")/../.."
POSTGREST_BIN=${POSTGREST_BIN:?set POSTGREST_BIN}; DENO_BIN=${DENO_BIN:?set DENO_BIN}
LOG_DIR=${LOG_DIR:-/tmp/findit-logs}; mkdir -p "$LOG_DIR"
SECRET='super-secret-jwt-token-with-at-least-32-characters-long'
cat > "$LOG_DIR/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:authpass@127.0.0.1:54329/findit_test"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-host = "127.0.0.1"
server-port = 3001
CONF
"$POSTGREST_BIN" "$LOG_DIR/postgrest.conf" > "$LOG_DIR/postgrest.log" 2>&1 &
node scripts/dev/local-supabase.mjs > "$LOG_DIR/gateway.log" 2>&1 &
sleep 1
ANON=$(grep ANON_KEY "$LOG_DIR/gateway.log" | cut -d= -f2); SERVICE=$(grep SERVICE_KEY "$LOG_DIR/gateway.log" | cut -d= -f2)
if [ "${MOCK_GEMINI:-0}" = "1" ]; then
  node scripts/dev/mock-gemini.mjs > "$LOG_DIR/gemini.log" 2>&1 &
  export GEMINI_API_KEY=mock-key GEMINI_API_BASE=http://127.0.0.1:54340
fi
i=0
for fn in analyze-image ai-rescore; do
  SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=$ANON SUPABASE_SERVICE_ROLE_KEY=$SERVICE \
  DENO_SERVE_ADDRESS=tcp:127.0.0.1:$((54331+i)) \
  "$DENO_BIN" run -A "supabase/functions/$fn/index.ts" > "$LOG_DIR/fn-$fn.log" 2>&1 &
  i=$((i+1))
done
sleep 4
echo "ANON_KEY=$ANON"; echo "stack up: gateway :54321, postgrest :3001, functions :54331/:54332"
