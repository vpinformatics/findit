# Browser E2E scripts (Playwright)

These drive the real UI against the **local test harness** (`scripts/dev/*`), not a hosted Supabase project:

```bash
./scripts/dev/reset-db.sh && psql ... -f supabase/seed.sql
POSTGREST_BIN=… DENO_BIN=… MOCK_GEMINI=1 ./scripts/dev/start-local-stack.sh   # prints ANON_KEY → .env.local
npm run dev &
cd scripts/e2e && node 01-auth-reports-matching.cjs   # needs `npm i playwright` (or an existing install)
```
Scripts expect the app on http://127.0.0.1:5173 and write screenshots to `./shots/`. Script 03 promotes a user to admin with `psql` against the local DB.
