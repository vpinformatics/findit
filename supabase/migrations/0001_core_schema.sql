-- =============================================================================
-- FindIt – 0001 core schema
-- Tables, constraints and indexes. RLS / grants live in 0003, logic in 0002.
-- Idempotent where practical so it can be re-run in the Supabase SQL editor.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Reference data (multi-city ready)
-- -----------------------------------------------------------------------------
create table if not exists public.cities (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name         text not null,
  state        text,
  country      text not null default 'India',
  center_lat   double precision not null check (center_lat between -90 and 90),
  center_lng   double precision not null check (center_lng between -180 and 180),
  default_zoom smallint not null default 12 check (default_zoom between 3 and 19),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.localities (
  id         uuid primary key default gen_random_uuid(),
  city_id    uuid not null references public.cities(id) on delete cascade,
  name       text not null,
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  kind       text not null default 'locality' check (kind in ('locality','landmark','transit','campus')),
  created_at timestamptz not null default now(),
  unique (city_id, name)
);
create index if not exists localities_city_idx on public.localities (city_id);

create table if not exists public.item_categories (
  slug       text primary key check (slug ~ '^[a-z0-9_]+$'),
  label      text not null,
  label_hi   text,
  label_gu   text,
  icon       text not null default 'package',
  sort_order smallint not null default 100,
  is_active  boolean not null default true
);

-- -----------------------------------------------------------------------------
-- profiles (1:1 with auth.users, created by trigger)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  full_name          text not null default '' check (char_length(full_name) <= 100),
  email              text,
  phone              text check (phone is null or phone ~ '^[+0-9 ()-]{7,20}$'),
  avatar_url         text,
  preferred_language text not null default 'en' check (preferred_language in ('en','hi','gu')),
  role               text not null default 'user' check (role in ('user','admin')),
  alert_locality     text,                       -- nearby-alert subscription
  is_suspended       boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- lost_items
-- -----------------------------------------------------------------------------
create table if not exists public.lost_items (
  id                    uuid primary key default gen_random_uuid(),
  report_code           text not null unique
                          default ('LST-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id               uuid not null references public.profiles(id) on delete cascade,
  city_id               uuid references public.cities(id),
  title                 text not null check (char_length(btrim(title)) between 3 and 120),
  description           text not null check (char_length(btrim(description)) between 10 and 2000),
  category              text not null references public.item_categories(slug),
  colour                text check (colour is null or char_length(colour) <= 40),
  brand                 text check (brand is null or char_length(brand) <= 60),
  image_urls            text[] not null default '{}' check (cardinality(image_urls) <= 6),
  ai_attributes         jsonb,                       -- structured output of image analysis
  ai_engine             text check (ai_engine is null or ai_engine in ('gemini')),
  lost_date             date not null,
  lost_time             time,                        -- approximate
  locality              text not null check (char_length(btrim(locality)) >= 2),
  landmark              text,
  latitude              double precision not null check (latitude between -90 and 90),
  longitude             double precision not null check (longitude between -180 and 180),
  contact_preference    text not null default 'in_app' check (contact_preference in ('in_app','phone','email')),
  reward_amount         numeric(10,2) check (reward_amount is null or reward_amount >= 0),
  verification_question text check (verification_question is null or char_length(verification_question) <= 300),
  status                text not null default 'open'
                          check (status in ('open','potential_match','claim_pending','verified','recovered','closed')),
  moderation_status     text not null default 'approved' check (moderation_status in ('approved','flagged','removed')),
  moderation_note       text,
  is_demo               boolean not null default false,
  search_text           text generated always as (lower(
                          coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(category,'') || ' ' ||
                          coalesce(colour,'') || ' ' || coalesce(brand,'') || ' ' || coalesce(locality,'') || ' ' ||
                          coalesce(landmark,'') || ' ' || coalesce(report_code,''))) stored,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists lost_items_user_idx     on public.lost_items (user_id, created_at desc);
create index if not exists lost_items_feed_idx     on public.lost_items (moderation_status, status, created_at desc);
create index if not exists lost_items_category_idx on public.lost_items (category);
create index if not exists lost_items_geo_idx      on public.lost_items (latitude, longitude);
create index if not exists lost_items_search_idx   on public.lost_items using gin (search_text extensions.gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- found_items
-- -----------------------------------------------------------------------------
create table if not exists public.found_items (
  id                    uuid primary key default gen_random_uuid(),
  report_code           text not null unique
                          default ('FND-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id               uuid not null references public.profiles(id) on delete cascade,
  city_id               uuid references public.cities(id),
  title                 text not null check (char_length(btrim(title)) between 3 and 120),
  description           text not null check (char_length(btrim(description)) between 10 and 2000),
  category              text not null references public.item_categories(slug),
  colour                text check (colour is null or char_length(colour) <= 40),
  brand                 text check (brand is null or char_length(brand) <= 60),
  image_urls            text[] not null default '{}' check (cardinality(image_urls) <= 6),
  ai_attributes         jsonb,
  ai_engine             text check (ai_engine is null or ai_engine in ('gemini')),
  found_date            date not null,
  found_time            time,
  locality              text not null check (char_length(btrim(locality)) >= 2),
  landmark              text,
  latitude              double precision not null check (latitude between -90 and 90),
  longitude             double precision not null check (longitude between -180 and 180),
  custody_status        text not null default 'with_finder'
                          check (custody_status in ('with_finder','with_security','with_institution','with_authority')),
  custody_details       text check (custody_details is null or char_length(custody_details) <= 300),
  contact_preference    text not null default 'in_app' check (contact_preference in ('in_app','phone','email')),
  verification_question text check (verification_question is null or char_length(verification_question) <= 300),
  private_notes         text check (private_notes is null or char_length(private_notes) <= 1000), -- owner-only hidden identifiers
  status                text not null default 'open'
                          check (status in ('open','potential_match','claim_pending','verified','recovered','closed')),
  moderation_status     text not null default 'approved' check (moderation_status in ('approved','flagged','removed')),
  moderation_note       text,
  is_demo               boolean not null default false,
  search_text           text generated always as (lower(
                          coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(category,'') || ' ' ||
                          coalesce(colour,'') || ' ' || coalesce(brand,'') || ' ' || coalesce(locality,'') || ' ' ||
                          coalesce(landmark,'') || ' ' || coalesce(report_code,''))) stored,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists found_items_user_idx     on public.found_items (user_id, created_at desc);
create index if not exists found_items_feed_idx     on public.found_items (moderation_status, status, created_at desc);
create index if not exists found_items_category_idx on public.found_items (category);
create index if not exists found_items_geo_idx      on public.found_items (latitude, longitude);
create index if not exists found_items_search_idx   on public.found_items using gin (search_text extensions.gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- item_images (normalised copy of image_urls, maintained by trigger)
-- -----------------------------------------------------------------------------
create table if not exists public.item_images (
  id           uuid primary key default gen_random_uuid(),
  item_type    text not null check (item_type in ('lost','found')),
  item_id      uuid not null,
  url          text not null,
  storage_path text,
  position     smallint not null default 0,
  created_at   timestamptz not null default now(),
  unique (item_type, item_id, position)
);
create index if not exists item_images_item_idx on public.item_images (item_type, item_id);

-- -----------------------------------------------------------------------------
-- ai_matches
-- -----------------------------------------------------------------------------
create table if not exists public.ai_matches (
  id                uuid primary key default gen_random_uuid(),
  lost_item_id      uuid not null references public.lost_items(id) on delete cascade,
  found_item_id     uuid not null references public.found_items(id) on delete cascade,
  image_score       numeric(5,4) check (image_score is null or image_score between 0 and 1),
  description_score numeric(5,4) not null default 0 check (description_score between 0 and 1),
  location_score    numeric(5,4) not null default 0 check (location_score between 0 and 1),
  date_score        numeric(5,4) not null default 0 check (date_score between 0 and 1),
  total_score       numeric(5,4) not null check (total_score between 0 and 1),
  distance_km       numeric(8,2),
  date_diff_days    integer,
  matching_features text[] not null default '{}',
  differences       text[] not null default '{}',
  explanation       text,
  engine            text not null default 'fallback' check (engine in ('fallback','gemini')),
  status            text not null default 'suggested'
                      check (status in ('suggested','viewed','dismissed','claimed','confirmed')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (lost_item_id, found_item_id)
);
create index if not exists ai_matches_lost_idx  on public.ai_matches (lost_item_id, total_score desc);
create index if not exists ai_matches_found_idx on public.ai_matches (found_item_id, total_score desc);

-- -----------------------------------------------------------------------------
-- claims (+ private verification answers)
-- -----------------------------------------------------------------------------
create table if not exists public.claims (
  id                           uuid primary key default gen_random_uuid(),
  item_type                    text not null check (item_type in ('lost','found')),
  item_id                      uuid not null,
  claimant_id                  uuid not null references public.profiles(id) on delete cascade,
  item_owner_id                uuid not null references public.profiles(id) on delete cascade,
  related_item_id              uuid,                          -- claimant's own report, if any
  match_id                     uuid references public.ai_matches(id) on delete set null,
  item_title                   text,
  item_image                   text,
  claimant_name                text,                          -- denormalised display names (profiles stay private)
  owner_name                   text,
  claim_message                text not null check (char_length(btrim(claim_message)) between 10 and 1000),
  private_verification_answers jsonb not null default '{}'::jsonb,
  status                       text not null default 'pending'
                                 check (status in ('pending','approved','rejected','recovered','cancelled')),
  owner_response               text check (owner_response is null or char_length(owner_response) <= 1000),
  handover_place               text check (handover_place is null or char_length(handover_place) <= 300),
  handover_time                timestamptz,
  handover_note                text check (handover_note is null or char_length(handover_note) <= 500),
  handed_over_at               timestamptz,
  recovered_at                 timestamptz,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  check (claimant_id <> item_owner_id)
);
create index if not exists claims_claimant_idx on public.claims (claimant_id, created_at desc);
create index if not exists claims_owner_idx    on public.claims (item_owner_id, created_at desc);
create index if not exists claims_item_idx     on public.claims (item_type, item_id);
create unique index if not exists claims_one_active_per_claimant
  on public.claims (item_type, item_id, claimant_id) where status in ('pending','approved');

-- -----------------------------------------------------------------------------
-- messages (scoped to a claim)
-- -----------------------------------------------------------------------------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  claim_id    uuid not null references public.claims(id) on delete cascade,
  sender_id   uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  message     text not null check (char_length(btrim(message)) between 1 and 2000),
  is_read     boolean not null default false,
  created_at  timestamptz not null default now(),
  check (sender_id <> receiver_id)
);
create index if not exists messages_claim_idx    on public.messages (claim_id, created_at);
create index if not exists messages_receiver_idx on public.messages (receiver_id, is_read);

-- -----------------------------------------------------------------------------
-- notifications
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  title             text not null,
  message           text not null,
  type              text not null check (type in
                      ('match','claim_new','claim_approved','claim_rejected','recovered','message','nearby','system')),
  related_item_id   uuid,
  related_item_type text check (related_item_type is null or related_item_type in ('lost','found')),
  related_match_id  uuid references public.ai_matches(id) on delete cascade,
  related_claim_id  uuid references public.claims(id) on delete cascade,
  is_read           boolean not null default false,
  created_at        timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- rewards
-- -----------------------------------------------------------------------------
create table if not exists public.rewards (
  id           uuid primary key default gen_random_uuid(),
  lost_item_id uuid not null unique references public.lost_items(id) on delete cascade,
  offered_by   uuid not null references public.profiles(id) on delete cascade,
  amount       numeric(10,2) not null check (amount > 0),
  currency     text not null default 'INR',
  status       text not null default 'offered' check (status in ('offered','claimed','paid','cancelled')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- report_flags (user-submitted moderation reports)
-- -----------------------------------------------------------------------------
create table if not exists public.report_flags (
  id          uuid primary key default gen_random_uuid(),
  item_type   text not null check (item_type in ('lost','found')),
  item_id     uuid not null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason      text not null check (char_length(btrim(reason)) between 5 and 500),
  status      text not null default 'open' check (status in ('open','dismissed','actioned')),
  created_at  timestamptz not null default now(),
  unique (item_type, item_id, reporter_id)
);
create index if not exists report_flags_status_idx on public.report_flags (status, created_at desc);

-- -----------------------------------------------------------------------------
-- report_events: public, privacy-safe feed used by Realtime to refresh the map
-- (base tables are private, so clients cannot subscribe to them directly)
-- -----------------------------------------------------------------------------
create table if not exists public.report_events (
  id         bigint generated always as identity primary key,
  item_type  text not null check (item_type in ('lost','found')),
  item_id    uuid not null,
  event      text not null check (event in ('created','updated','removed')),
  created_at timestamptz not null default now()
);
create index if not exists report_events_created_idx on public.report_events (created_at desc);
