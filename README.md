# FindIt – AI-powered Lost & Found for Ahmedabad

React + Vite + TypeScript + Tailwind · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) · Leaflet/OpenStreetMap tiles · Gemini (server-side only).

Citizens report lost/found items on an Ahmedabad map, FindIt compares reports (category, text, colour/brand, distance, date and – when Gemini is configured – photos), and a verified claim → chat → handover workflow gets the item back to its owner.

> **Honesty notes** – Match percentages are *similarity estimates for a human to verify*, never "the probability this is your item". Without a Gemini key the app uses a clearly labelled **Fallback estimate**. Public map pins are approximate (≈330 m grid + jitter); phone/e-mail are never public.

---------------------------------------------------------------------

## 1. Folder structure

```
supabase/
  migrations/0001_core_schema.sql      tables, indexes
               0002_reference_data.sql  12 categories (EN/HI/GU), Ahmedabad city + ~58 localities/landmarks
               0003_logic.sql           triggers, matching engine, claim/admin RPCs
               0004_security_rls.sql    RLS, column grants, public_items view, RPC grants
               0005_storage_realtime.sql buckets + storage policies, realtime publication
  seed.sql                             OPTIONAL clearly-labelled [DEMO] data (is_demo = true)
  functions/analyze-image/             Gemini vision → category/colour/description suggestions
            ai-rescore/                Gemini re-scoring of potential matches
            _shared/                   http, gemini client, scoring helpers
  tests/database.test.sql              14 assertion blocks (RLS, matching, claims, storage…)
src/
  api/        Supabase data access (items, matches, claims, notifications, admin, geo, ai…)
  components/ ui kit, layout, items, map (MapView, MapPicker, HeatLayer), report form, Assistant
  contexts/   Auth, Catalog, I18n (EN/HI/GU), Location, Toast
  pages/      Landing, Auth, Explore, MapPage, ItemDetail, ReportPages, Dashboard, Matches,
              Claims, Notifications, Profile, Admin, NotFound
scripts/dev/  LOCAL TEST HARNESS (not for production): Postgres reset, PostgREST + GoTrue/Storage
              emulating gateway, mock Gemini
vercel.json   SPA rewrite + security headers
```

## 2. Supabase setup (you must do this – no project exists yet)

I could not create a Supabase project from my sandbox, so **nothing is deployed**. The SQL was tested on a local Postgres 16 + PostgREST (see §7).

1. Create a project at <https://supabase.com>.
2. SQL editor → run, **in order**, `supabase/migrations/0001…0005`.
3. *(Optional demo data)* run `supabase/seed.sql`. Everything is tagged `[DEMO]`/`is_demo`; removal SQL is in its header.
4. **Auth** → Providers: enable Email. URL configuration: add your site URL and `http://localhost:5173` as redirect URLs (needed for password reset). Disable "Confirm email" for instant sign-up during a demo, or keep it on for production.
5. **Realtime**: migration 0005 adds the tables to the `supabase_realtime` publication. (The UI also polls every 15–30 s as a fallback.)
6. **First admin** – admin rights cannot be requested from the app:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
7. **Edge Functions + Gemini** (optional but recommended):
   ```bash
   npm i -g supabase && supabase login && supabase link --project-ref <ref>
   supabase functions deploy analyze-image ai-rescore
   supabase secrets set GEMINI_API_KEY=<your key>          # optional: GEMINI_MODEL=gemini-2.5-flash
   ```
   The key lives only in Supabase secrets. The service-role key is injected into functions by Supabase and is never in the frontend.

## 3. Environment variables

Copy `.env.example` → `.env.local`:

| Variable | Required | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | Project URL |
| `VITE_SUPABASE_ANON_KEY` | yes | Public anon key (RLS protects the data) |
| `VITE_GEOAPIFY_API_KEY` | no | Better address search; without it the built-in Ahmedabad locality search is used |
| `VITE_ORS_API_KEY` | no | In-app walking route; without it "Directions" opens OpenStreetMap |
| `VITE_MAP_TILE_URL` / `VITE_MAP_TILE_ATTRIBUTION` | no | Your own dark-style tile provider (recommended for production); default is key-free OSM tiles |

Restrict Geoapify/ORS keys by HTTP referrer (they are public in the browser).

## 4. Local development

```bash
npm install
npm run dev          # http://localhost:5173
npm run typecheck && npm test && npm run build
```

Without Supabase variables the app shows a setup screen instead of crashing.

## 5. Deploy to Vercel

1. Import the repo, framework preset **Vite** (build `npm run build`, output `dist`).
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (+ optional Geoapify/ORS) in Project → Environment Variables. **Do not add any secret key.**
3. Deploy. `vercel.json` provides the SPA rewrite and security headers (`geolocation=(self)`).

## 6. Features

**Implemented and tested against a real Postgres/PostgREST (see §7):** sign-up / login / logout / session persistence / forgot- & reset-password / protected routes / profile edit + avatar upload; lost & found reports (validation, multi-photo upload resized client-side, unique report codes, edit/delete, custody status, reward, verification question); interactive Ahmedabad map (custom red/green markers, popups, locality/landmark/item search, category + lost/found filters, locate-me with explicit permission and friendly denial state, nearby distances, click-to-pick + draggable marker, heatmap, fullscreen, dark/standard base layers, tile-error banner); approximate public coordinates; explore page with live DB search/filters; matching engine (category, token/synonym overlap incl. Hindi/Gujarati tokens, colour/brand, distance decay, date decay, weights 40/30/20/10 re-normalised when no image) with per-match explanation, differences and engine label; Gemini upgrade path (tested against a **mock** Gemini); AI suggestions on upload (editable, never auto-submitted); notifications (DB rows + Realtime/polling) incl. nearby-area alerts; dashboard; claims (private answers → approve/reject → handover plan → handed-over → recovery confirmation; contact revealed only after approval and only if the owner chose to share); in-app chat; flag/report listing; admin console (overview, flag queue, moderation, users/roles/suspension, claims metadata without private answers, categories); EN/HI/GU UI; QR code for reports; rule-based assistant; pet category guidance; rewards.

**Needs external credentials/accounts to go live:** a Supabase project (migrations + auth settings + function deploy), `GEMINI_API_KEY` (real photo analysis/rescoring), optional Geoapify and OpenRouteService keys, a Vercel project.

## 7. Test results (what was actually run)

| Check | Result |
|---|---|
| `scripts/dev/test-db.sh` – 14 SQL assertion blocks on Postgres 16 (profile bootstrap, RLS isolation, column-level grants, privilege-escalation attempts, matching incl. negative cases, claim workflow, flags/admin, storage policy, EN/HI/GU token scoring) | **All pass** |
| Demo seed: 6/6 intended pairs matched, no false positives | pass |
| `npm run typecheck` (strict) / `npm test` (7 unit tests) / `npm run build` | pass |
| Secret scan of `dist/` (service-role, Gemini key) | none found |
| Playwright (Chromium, desktop 1366 + mobile 390) against the local stack: landing/explore/map data, auth guard redirect, sign-up → logout → login → reload persistence, bad-login error, report validation, lost + found report with real upload, AI suggestions → apply, match notification, Gemini re-score label, claim → approve → plan → chat both ways → handed over → recovered, geolocation granted & denied, marker popup, lost filter, heatmap, HI/GU switching, profile edit persists, flagging, non-admin blocked (UI + RPC), admin console tabs + flag dismissal, no horizontal overflow on 10 mobile routes; QR modal, report edit + delete, avatar upload to Storage, forgot-password UI, assistant DB search (scripts in `scripts/e2e/`) | **All pass** |

Bugs found and fixed through testing: duplicated map zoom control, claimant/finder role inversion on the claim screen, "910 %" recovery rate unit error, picker zoom overlapping search, plus several SQL issues (see git-less history in the migrations' comments).

## 8. Known limitations

- **Not tested against a real Supabase project.** I used a local emulation (real Postgres + PostgREST, real RLS and Edge Function code; a small Node gateway stands in for GoTrue/Storage). **Realtime was not exercised** – only the polling fallback was.
- **Real Gemini was never called** (no key). Request/response handling was tested with a mock; prompts and model output quality are unverified. `client-supplied ai_attributes` are trusted as hints.
- **Basemap:** free hosted CARTO dark tiles now return an "API KEY REQUIRED" watermark (found during testing), so the app uses OpenStreetMap raster tiles with a CSS dark filter (verified visually, markers/popups included). `tile.openstreetmap.org` is for light use only – for real traffic set `VITE_MAP_TILE_URL` to a keyed provider (MapTiler/Stadia) or self-host tiles. OpenFreeMap vector tiles were not used.
- Match percentages are heuristics; the fallback engine is text/colour/place/date only.
- Map shows the newest 500 public reports; overlapping markers are separated by a small deterministic jitter.
- i18n covers main UI strings, not every sentence (some long helper texts are English only).
- Geoapify and OpenRouteService integrations are coded but untested (no keys).
- Postgres functions are `EXECUTE`-revoked from `public` in migration 0004; any **future** migration adding a function must grant/revoke explicitly.
- No email/SMS/push delivery: notifications are in-app only.
- Items are matched within one city (Ahmedabad); the schema is multi-city ready.
