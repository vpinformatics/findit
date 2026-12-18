-- =============================================================================
-- FindIt – 0004 security: grants, Row Level Security, public views
--
-- Model
--   * Base tables (lost_items, found_items, claims, messages …) are PRIVATE:
--     only the owner / participants (and admins where stated) can read them.
--   * The public reads reports through `public_items`, a view that exposes
--     only approved, non-private fields with coordinates snapped to a ~330 m
--     grid. Exact coordinates, private notes, phone and e-mail never leave
--     the base tables.
--   * Matches, notifications and claim status transitions are written only by
--     SECURITY DEFINER functions (0003).
-- =============================================================================

-- start from a clean slate: nothing is granted implicitly
revoke all on all tables in schema public from anon, authenticated;
-- functions are executable by PUBLIC by default in Postgres: revoke that, then grant explicitly (bottom of file)
revoke execute on all functions in schema public from public, anon, authenticated;

alter table public.cities           enable row level security;
alter table public.localities       enable row level security;
alter table public.item_categories  enable row level security;
alter table public.profiles         enable row level security;
alter table public.lost_items       enable row level security;
alter table public.found_items      enable row level security;
alter table public.item_images      enable row level security;
alter table public.ai_matches       enable row level security;
alter table public.notifications    enable row level security;
alter table public.claims           enable row level security;
alter table public.messages         enable row level security;
alter table public.rewards          enable row level security;
alter table public.report_flags     enable row level security;
alter table public.report_events    enable row level security;

-- -----------------------------------------------------------------------------
-- Reference data: world-readable, admin-writable
-- -----------------------------------------------------------------------------
grant select on public.cities, public.localities, public.item_categories to anon, authenticated;
grant insert, update, delete on public.cities, public.localities, public.item_categories to authenticated;

drop policy if exists cities_read on public.cities;
create policy cities_read on public.cities for select to anon, authenticated using (true);
drop policy if exists cities_admin on public.cities;
create policy cities_admin on public.cities for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists localities_read on public.localities;
create policy localities_read on public.localities for select to anon, authenticated using (true);
drop policy if exists localities_admin on public.localities;
create policy localities_admin on public.localities for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists categories_read on public.item_categories;
create policy categories_read on public.item_categories for select to anon, authenticated using (true);
drop policy if exists categories_admin on public.item_categories;
create policy categories_admin on public.item_categories for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- profiles: private to the owner (and admins). Role / suspension are not
-- editable by users (column grants + guard trigger).
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url, preferred_language, alert_locality) on public.profiles to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- -----------------------------------------------------------------------------
-- lost_items / found_items: owner (+ admin) only. Public access = public_items view.
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on public.lost_items, public.found_items to authenticated;

drop policy if exists lost_select on public.lost_items;
create policy lost_select on public.lost_items for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists lost_insert on public.lost_items;
create policy lost_insert on public.lost_items for insert to authenticated
  with check (user_id = auth.uid()
              and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_suspended));
drop policy if exists lost_update on public.lost_items;
create policy lost_update on public.lost_items for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists lost_delete on public.lost_items;
create policy lost_delete on public.lost_items for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists found_select on public.found_items;
create policy found_select on public.found_items for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists found_insert on public.found_items;
create policy found_insert on public.found_items for insert to authenticated
  with check (user_id = auth.uid()
              and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_suspended));
drop policy if exists found_update on public.found_items;
create policy found_update on public.found_items for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists found_delete on public.found_items;
create policy found_delete on public.found_items for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- item_images mirrors public image URLs (read-only for clients)
grant select on public.item_images to anon, authenticated;
drop policy if exists item_images_read on public.item_images;
create policy item_images_read on public.item_images for select to anon, authenticated using (true);

-- -----------------------------------------------------------------------------
-- Public, privacy-safe read model
-- -----------------------------------------------------------------------------
create or replace view public.public_items with (security_invoker = false) as
  select l.id, 'lost'::text as item_type, l.report_code, l.title, l.description, l.category, l.colour, l.brand,
         l.image_urls, l.ai_attributes, l.lost_date as event_date, l.lost_time as event_time,
         l.locality, l.landmark,
         public.findit_public_coord(l.latitude)  as latitude,
         public.findit_public_coord(l.longitude) as longitude,
         l.status, l.reward_amount, l.verification_question,
         null::text as custody_status, null::text as custody_details,
         l.is_demo, l.city_id, l.search_text, l.created_at,
         public.findit_display_name(p.full_name) as reporter_name,
         (l.user_id = auth.uid()) as is_mine
    from public.lost_items l
    left join public.profiles p on p.id = l.user_id
   where l.moderation_status = 'approved' and l.status in ('open', 'potential_match', 'claim_pending', 'verified')
  union all
  select f.id, 'found'::text, f.report_code, f.title, f.description, f.category, f.colour, f.brand,
         f.image_urls, f.ai_attributes, f.found_date, f.found_time,
         f.locality, f.landmark,
         public.findit_public_coord(f.latitude),
         public.findit_public_coord(f.longitude),
         f.status, null::numeric, f.verification_question,
         f.custody_status, f.custody_details,
         f.is_demo, f.city_id, f.search_text, f.created_at,
         public.findit_display_name(p.full_name),
         (f.user_id = auth.uid())
    from public.found_items f
    left join public.profiles p on p.id = f.user_id
   where f.moderation_status = 'approved' and f.status in ('open', 'potential_match', 'claim_pending', 'verified');

grant select on public.public_items to anon, authenticated;

-- realtime-friendly, content-free change feed for the public map
grant select on public.report_events to anon, authenticated;
drop policy if exists report_events_read on public.report_events;
create policy report_events_read on public.report_events for select to anon, authenticated using (true);

-- -----------------------------------------------------------------------------
-- ai_matches: participants (+ admin) can read; participants may only change status
-- -----------------------------------------------------------------------------
grant select on public.ai_matches to authenticated;
grant update (status) on public.ai_matches to authenticated;

drop policy if exists matches_select on public.ai_matches;
create policy matches_select on public.ai_matches for select to authenticated
  using (public.is_admin()
         or exists (select 1 from public.lost_items  l where l.id = lost_item_id  and l.user_id = auth.uid())
         or exists (select 1 from public.found_items f where f.id = found_item_id and f.user_id = auth.uid()));
drop policy if exists matches_update on public.ai_matches;
create policy matches_update on public.ai_matches for update to authenticated
  using (exists (select 1 from public.lost_items  l where l.id = lost_item_id  and l.user_id = auth.uid())
         or exists (select 1 from public.found_items f where f.id = found_item_id and f.user_id = auth.uid()))
  with check (status in ('suggested', 'viewed', 'dismissed'));

-- -----------------------------------------------------------------------------
-- notifications: own only; users can mark read / delete, never create
-- -----------------------------------------------------------------------------
grant select, delete on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- claims: only the claimant and the item owner. Transitions go through RPCs.
-- -----------------------------------------------------------------------------
grant select, insert on public.claims to authenticated;

drop policy if exists claims_select on public.claims;
create policy claims_select on public.claims for select to authenticated
  using (claimant_id = auth.uid() or item_owner_id = auth.uid());
drop policy if exists claims_insert on public.claims;
create policy claims_insert on public.claims for insert to authenticated
  with check (claimant_id = auth.uid());

-- -----------------------------------------------------------------------------
-- messages: only sender and receiver; receiver may mark as read
-- -----------------------------------------------------------------------------
grant select, insert on public.messages to authenticated;
grant update (is_read) on public.messages to authenticated;

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid());
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (receiver_id = auth.uid()) with check (receiver_id = auth.uid());

-- -----------------------------------------------------------------------------
-- rewards / flags
-- -----------------------------------------------------------------------------
grant select on public.rewards to authenticated;
drop policy if exists rewards_select on public.rewards;
create policy rewards_select on public.rewards for select to authenticated
  using (offered_by = auth.uid() or public.is_admin());

grant select, insert on public.report_flags to authenticated;
drop policy if exists flags_select on public.report_flags;
create policy flags_select on public.report_flags for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists flags_insert on public.report_flags;
create policy flags_insert on public.report_flags for insert to authenticated
  with check (reporter_id = auth.uid());

-- -----------------------------------------------------------------------------
-- RPC execute permissions (anon only gets the harmless public ones)
-- -----------------------------------------------------------------------------
grant execute on function public.public_stats() to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_matches() to authenticated;
grant execute on function public.rematch_item(text, uuid) to authenticated;
grant execute on function public.respond_to_claim(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_claim(uuid) to authenticated;
grant execute on function public.set_handover(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.mark_handed_over(uuid) to authenticated;
grant execute on function public.confirm_recovery(uuid) to authenticated;
grant execute on function public.claim_contact(uuid) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_flag_queue() to authenticated;
grant execute on function public.admin_moderate_item(text, uuid, text, text) to authenticated;
grant execute on function public.admin_resolve_flag(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user(uuid, text, boolean) to authenticated;
grant execute on function public.admin_claims() to authenticated;

-- helpers that RLS policies / invoker-side triggers evaluate as the calling role
grant execute on function public.findit_is_system() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
-- pure helpers called from inside public_items (function ACLs are checked against the CALLER, not the view owner)
grant execute on function public.findit_public_coord(double precision) to anon, authenticated;
grant execute on function public.findit_display_name(text) to anon, authenticated;
-- the Edge Functions use the service role (server side only)
grant execute on all functions in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- NOTE for future migrations: new functions are executable by PUBLIC (and, on Supabase,
-- by anon/authenticated through default privileges). Add an explicit
--   revoke execute on function public.<name>(...) from public, anon, authenticated;
-- for anything that must not be callable through the REST API.
