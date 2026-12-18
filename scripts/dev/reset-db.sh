#!/usr/bin/env bash
# Rebuilds the LOCAL test database (stub + all migrations). Requires the local Postgres on :54329.
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres
cd "$(dirname "$0")/../.."
psql -q -c "drop database if exists findit_test with (force)" -c "create database findit_test" 2>&1 | grep -v NOTICE || true
export PGDATABASE=findit_test
psql -q -v ON_ERROR_STOP=1 -f scripts/dev/supabase-stub.sql 2>&1 | grep -v -E 'wal_level|HINT|NOTICE' || true
for f in supabase/migrations/*.sql; do
  echo "== $f"; psql -q -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v NOTICE || true
done
