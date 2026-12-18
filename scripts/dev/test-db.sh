#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
./scripts/dev/reset-db.sh >/dev/null
export PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres PGDATABASE=findit_test
psql -q -v ON_ERROR_STOP=1 -f supabase/tests/database.test.sql
