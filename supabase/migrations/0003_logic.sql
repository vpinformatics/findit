-- =============================================================================
-- FindIt – 0003 business logic
--   helpers · profile bootstrap · report triggers · matching engine (SQL
--   fallback) · claim workflow RPCs · messaging · stats · admin RPCs
-- Anything that must be tamper-proof (matches, notifications, status changes
-- driven by claims) is written by SECURITY DEFINER code, never by the client.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not is_suspended from public.profiles where id = auth.uid()), false)
$$;

-- true inside SECURITY DEFINER workflows that are allowed to move item status
create or replace function public.findit_is_system() returns boolean
language sql stable as $$
  select coalesce(current_setting('findit.system', true), '') = '1'
$$;

create or replace function public.findit_haversine_km(lat1 double precision, lng1 double precision,
                                                       lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371.0088 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- Public coordinates are snapped to a ~330 m grid so exact pick-up points are never exposed.
create or replace function public.findit_public_coord(x double precision) returns double precision
language sql immutable as $$
  select round((round(x / 0.003) * 0.003)::numeric, 4)::double precision
$$;

create or replace function public.findit_display_name(full_name text) returns text
language sql immutable as $$
  select case
    when coalesce(btrim(full_name), '') = '' then 'FindIt member'
    when position(' ' in btrim(full_name)) = 0 then btrim(full_name)
    else split_part(btrim(full_name), ' ', 1) || ' ' || left(split_part(btrim(full_name), ' ', 2), 1) || '.'
  end
$$;

create or replace function public.findit_notify(
  p_user uuid, p_title text, p_message text, p_type text,
  p_item_id uuid default null, p_item_type text default null,
  p_match uuid default null, p_claim uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, message, type, related_item_id, related_item_type,
                                    related_match_id, related_claim_id)
  values (p_user, p_title, p_message, p_type, p_item_id, p_item_type, p_match, p_claim)
$$;
revoke all on function public.findit_notify(uuid, text, text, text, uuid, text, uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Profile bootstrap + guard
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  v_lang  text := new.raw_user_meta_data ->> 'preferred_language';
begin
  insert into public.profiles (id, full_name, email, phone, preferred_language)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1)), 100),
    new.email,
    case when v_phone ~ '^[+0-9 ()-]{7,20}$' then v_phone else null end,
    case when v_lang in ('en', 'hi', 'gu') then v_lang else 'en' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.set_updated_at();

-- users may never promote themselves or lift a suspension
create or replace function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  if not (public.is_admin() or public.findit_is_system() or current_user in ('postgres', 'service_role', 'supabase_admin')) then
    new.role := old.role;
    new.is_suspended := old.is_suspended;
    new.email := old.email;
    new.id := old.id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_trg on public.profiles;
create trigger profiles_guard_trg before update on public.profiles
  for each row execute function public.profiles_guard();

-- -----------------------------------------------------------------------------
-- Text helpers for matching
-- -----------------------------------------------------------------------------
create or replace function public.findit_canon(t text) returns text
language sql immutable as $$
  select case
    when t in ('phone','phones','mobile','mobiles','smartphone','smartphones','cellphone','handset','iphone','android') then 'phone'
    when t in ('bag','bags','backpack','backpacks','rucksack','knapsack','satchel','handbag','schoolbag','sling','duffel') then 'bag'
    when t in ('wallet','wallets','purse','billfold','cardholder') then 'wallet'
    when t in ('key','keys','keychain','keyring','keyfob') then 'key'
    when t in ('laptop','laptops','notebook','macbook','chromebook') then 'laptop'
    when t in ('glasses','spectacles','eyeglasses','sunglasses','specs') then 'glasses'
    when t in ('earphone','earphones','earbuds','airpods','headphone','headphones','headset') then 'audio'
    when t in ('jewellery','jewelry','ornament','ornaments') then 'jewellery'
    when t in ('grey','gray') then 'grey'
    when t in ('blk') then 'black'
    when char_length(t) > 3 and right(t, 1) = 's' and right(t, 2) <> 'ss' then left(t, char_length(t) - 1)
    else t
  end
$$;

create or replace function public.findit_tokens(txt text) returns text[]
language sql immutable as $$
  select coalesce(array_agg(distinct public.findit_canon(w)), '{}'::text[])
  from regexp_split_to_table(
         lower(regexp_replace(coalesce(txt, ''), '[^a-zA-Z0-9\u0900-\u097f\u0a80-\u0aff]+', ' ', 'g')), '\s+') as w
  where char_length(w) > 2
    and w <> all (array['the','and','with','for','was','has','have','had','this','that','from','near','area','found',
                        'lost','item','left','one','are','not','its','your','very','also','some','any','got','been',
                        'inside','there','which','when','where','while','small','large','big','mine','around'])
$$;

create or replace function public.findit_overlap(a text[], b text[]) returns numeric
language sql immutable as $$
  select case when coalesce(cardinality(a), 0) = 0 or coalesce(cardinality(b), 0) = 0 then 0
    else (select count(*) from (select unnest(a) intersect select unnest(b)) i)::numeric
         / least(cardinality(a), cardinality(b)) end
$$;

create or replace function public.findit_jaccard(a text[], b text[]) returns numeric
language sql immutable as $$
  select case when coalesce(cardinality(a), 0) = 0 or coalesce(cardinality(b), 0) = 0 then 0
    else (select count(*) from (select unnest(a) intersect select unnest(b)) i)::numeric
         / (select count(*) from (select unnest(a) union select unnest(b)) u) end
$$;

-- -----------------------------------------------------------------------------
-- Pair scoring (SQL fallback engine)
--   weights: image 40 % · description 30 % · location 20 % · date 10 %
--   when no image attributes exist for both items the remaining weights are
--   re-normalised, and the match is labelled engine = 'fallback'.
-- -----------------------------------------------------------------------------
create or replace function public.findit_pair_scores(l public.lost_items, f public.found_items)
returns table (image_score numeric, description_score numeric, location_score numeric, date_score numeric,
               total_score numeric, distance_km numeric, date_diff_days integer,
               features text[], diffs text[])
language plpgsql stable set search_path = public, extensions as $$
declare
  tl text[]; tf text[]; ttl text[]; ttf text[];
  text_sim numeric; title_sim numeric; colour_s numeric; brand_s numeric;
  cl text := nullif(lower(btrim(coalesce(l.colour, ''))), '');
  cf text := nullif(lower(btrim(coalesce(f.colour, ''))), '');
  bl text := nullif(lower(btrim(coalesce(l.brand, ''))), '');
  bf text := nullif(lower(btrim(coalesce(f.brand, ''))), '');
  d numeric; dd integer;
  al jsonb := l.ai_attributes; af jsonb := f.ai_attributes;
  w_sum numeric; s_sum numeric;
  shared text[]; feats text[] := '{}'; dif text[] := '{}'; vis text[] := '{}';
  v_img numeric; v_desc numeric; v_loc numeric; v_date numeric; v_total numeric;
  v_wi numeric; v_si numeric; fl text[]; ff text[];
begin
  tl  := findit_tokens(l.title || ' ' || l.description || ' ' || coalesce(l.colour, '') || ' ' || coalesce(l.brand, ''));
  tf  := findit_tokens(f.title || ' ' || f.description || ' ' || coalesce(f.colour, '') || ' ' || coalesce(f.brand, ''));
  ttl := findit_tokens(l.title);
  ttf := findit_tokens(f.title);

  text_sim  := 0.6 * findit_overlap(tl, tf) + 0.4 * findit_jaccard(tl, tf);
  title_sim := findit_overlap(ttl, ttf);

  colour_s := case when cl is null or cf is null then null
                   when cl = cf then 1
                   when position(cl in cf) > 0 or position(cf in cl) > 0 then 0.7
                   else 0 end;
  brand_s  := case when bl is null or bf is null then null
                   when bl = bf then 1
                   when position(bl in bf) > 0 or position(bf in bl) > 0 then 0.8
                   else 0 end;

  w_sum := 0.45 + 0.25; s_sum := 0.45 * text_sim + 0.25 * title_sim;
  if colour_s is not null then w_sum := w_sum + 0.20; s_sum := s_sum + 0.20 * colour_s; end if;
  if brand_s  is not null then w_sum := w_sum + 0.10; s_sum := s_sum + 0.10 * brand_s;  end if;
  v_desc := s_sum / w_sum;
  if colour_s = 0 then v_desc := v_desc * 0.7; end if;     -- colours clearly differ
  if brand_s  = 0 then v_desc := v_desc * 0.8; end if;     -- brands clearly differ
  v_desc := least(1, greatest(0, v_desc));

  d      := findit_haversine_km(l.latitude, l.longitude, f.latitude, f.longitude);
  v_loc  := exp(-d / 4.0);
  dd     := (f.found_date - l.lost_date);
  v_date := case when dd < -1 then 0 when dd <= 0 then 1 else exp(-dd / 10.0) end;

  -- image attributes (only when both items were analysed by the vision model)
  if al is not null and af is not null then
    v_wi := 0; v_si := 0;
    if nullif(lower(al ->> 'colour'), '') is not null and nullif(lower(af ->> 'colour'), '') is not null then
      v_wi := v_wi + 0.35;
      if lower(al ->> 'colour') = lower(af ->> 'colour') then v_si := v_si + 0.35; vis := vis || 'colour'::text; end if;
    end if;
    if nullif(lower(al ->> 'shape'), '') is not null and nullif(lower(af ->> 'shape'), '') is not null then
      v_wi := v_wi + 0.15;
      if lower(al ->> 'shape') = lower(af ->> 'shape') then v_si := v_si + 0.15; vis := vis || 'shape'::text; end if;
    end if;
    if nullif(lower(al ->> 'brand'), '') is not null and nullif(lower(af ->> 'brand'), '') is not null then
      v_wi := v_wi + 0.20;
      if lower(al ->> 'brand') = lower(af ->> 'brand') then v_si := v_si + 0.20; vis := vis || 'brand'::text; end if;
    end if;
    select findit_tokens(string_agg(x, ' ')) into fl from jsonb_array_elements_text(coalesce(al -> 'features', '[]'::jsonb)) x;
    select findit_tokens(string_agg(x, ' ')) into ff from jsonb_array_elements_text(coalesce(af -> 'features', '[]'::jsonb)) x;
    if coalesce(cardinality(fl), 0) > 0 and coalesce(cardinality(ff), 0) > 0 then
      v_wi := v_wi + 0.30;
      v_si := v_si + 0.30 * findit_overlap(fl, ff);
      if findit_overlap(fl, ff) >= 0.3 then vis := vis || 'distinguishing features'::text; end if;
    end if;
    if v_wi > 0 then v_img := v_si / v_wi; end if;
  end if;

  if v_img is not null then
    v_total := (0.40 * v_img + 0.30 * v_desc + 0.20 * v_loc + 0.10 * v_date) / 1.00;
  else
    v_total := (0.30 * v_desc + 0.20 * v_loc + 0.10 * v_date) / 0.60;
  end if;

  -- human-readable reasons --------------------------------------------------
  if l.category = f.category then
    feats := feats || ('Same category: ' || replace(l.category, '_', ' '));
  end if;
  if colour_s = 1 then feats := feats || ('Same colour: ' || cl);
  elsif colour_s = 0.7 then feats := feats || ('Similar colour: ' || cl || ' / ' || cf);
  elsif colour_s = 0 then dif := dif || ('Colour differs (' || cl || ' vs ' || cf || ')'); end if;
  if brand_s >= 0.8 then feats := feats || ('Same brand: ' || bl);
  elsif brand_s = 0 then dif := dif || ('Brand differs (' || bl || ' vs ' || bf || ')'); end if;
  select coalesce(array_agg(x order by x), '{}') into shared
    from (select unnest(tl) intersect select unnest(tf)) s(x);
  if cardinality(shared) > 0 then
    feats := feats || ('Shared keywords: ' || array_to_string(shared[1:5], ', '));
  end if;
  if cardinality(vis) > 0 then feats := feats || ('Similar visual attributes: ' || array_to_string(vis, ', ')); end if;
  if d <= 0.5 then feats := feats || 'Reported at almost the same place'::text;
  elsif d <= 5 then feats := feats || ('Within ' || to_char(d, 'FM990.0') || ' km of each other');
  else dif := dif || ('About ' || to_char(d, 'FM990.0') || ' km apart'); end if;
  if dd = 0 then feats := feats || 'Found on the day it was lost'::text;
  elsif dd between 1 and 7 then feats := feats || ('Found ' || dd || ' day' || case when dd = 1 then '' else 's' end || ' after loss');
  elsif dd > 7 then dif := dif || ('Found ' || dd || ' days after it was lost');
  elsif dd < -1 then dif := dif || 'Found before the loss date'::text; end if;

  return query select round(v_img, 4), round(v_desc, 4), round(v_loc, 4), round(v_date, 4),
                      round(least(1, greatest(0, v_total)), 4), round(d, 2), dd, feats, dif;
end $$;

-- -----------------------------------------------------------------------------
-- Matching run (SECURITY DEFINER: writes matches + notifications)
-- -----------------------------------------------------------------------------
create or replace function public.findit_run_matching(p_kind text, p_id uuid) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare
  l public.lost_items; f public.found_items; c record; v_id uuid; v_new boolean; n integer := 0;
begin
  perform set_config('findit.system', '1', true);

  if p_kind = 'lost' then
    select * into l from public.lost_items
      where id = p_id and moderation_status = 'approved' and status in ('open', 'potential_match');
    if not found then return 0; end if;

    for c in
      select x.id as other_id, x.user_id as other_user, x.title as other_title, x.locality as other_locality, s.*
      from public.found_items x
      cross join lateral public.findit_pair_scores(l, x) s
      where x.moderation_status = 'approved' and x.status in ('open', 'potential_match')
        and x.user_id <> l.user_id
        and (x.category = l.category or x.category = 'other' or l.category = 'other')
        and x.city_id is not distinct from l.city_id
        and public.findit_haversine_km(l.latitude, l.longitude, x.latitude, x.longitude) <= 60
        and s.total_score >= 0.50 and s.description_score >= 0.30
      order by s.total_score desc limit 10
    loop
      insert into public.ai_matches (lost_item_id, found_item_id, image_score, description_score, location_score,
                                     date_score, total_score, distance_km, date_diff_days, matching_features,
                                     differences, engine)
      values (l.id, c.other_id, c.image_score, c.description_score, c.location_score, c.date_score, c.total_score,
              c.distance_km, c.date_diff_days, c.features, c.diffs, 'fallback')
      on conflict (lost_item_id, found_item_id) do update
        set image_score = excluded.image_score, description_score = excluded.description_score,
            location_score = excluded.location_score, date_score = excluded.date_score,
            total_score = excluded.total_score, distance_km = excluded.distance_km,
            date_diff_days = excluded.date_diff_days, matching_features = excluded.matching_features,
            differences = excluded.differences, updated_at = now()
        where public.ai_matches.engine = 'fallback' and public.ai_matches.status = 'suggested'
      returning id, (xmax = 0) into v_id, v_new;

      if v_id is not null and v_new then
        n := n + 1;
        perform public.findit_notify(l.user_id, 'Potential match for your lost item',
          format('A found item "%s" (%s) may match your lost "%s" – %s%% similarity. Please review and verify.',
                 c.other_title, c.other_locality, l.title, round(c.total_score * 100)),
          'match', c.other_id, 'found', v_id);
        perform public.findit_notify(c.other_user, 'Possible owner found',
          format('A lost-item report "%s" (%s) may match the "%s" you found – %s%% similarity. Please review.',
                 l.title, l.locality, c.other_title, round(c.total_score * 100)),
          'match', l.id, 'lost', v_id);
        update public.found_items set status = 'potential_match' where id = c.other_id and status = 'open';
        update public.lost_items  set status = 'potential_match' where id = l.id and status = 'open';
      end if;
    end loop;

  elsif p_kind = 'found' then
    select * into f from public.found_items
      where id = p_id and moderation_status = 'approved' and status in ('open', 'potential_match');
    if not found then return 0; end if;

    for c in
      select x.id as other_id, x.user_id as other_user, x.title as other_title, x.locality as other_locality, s.*
      from public.lost_items x
      cross join lateral public.findit_pair_scores(x, f) s
      where x.moderation_status = 'approved' and x.status in ('open', 'potential_match')
        and x.user_id <> f.user_id
        and (x.category = f.category or x.category = 'other' or f.category = 'other')
        and x.city_id is not distinct from f.city_id
        and public.findit_haversine_km(x.latitude, x.longitude, f.latitude, f.longitude) <= 60
        and s.total_score >= 0.50 and s.description_score >= 0.30
      order by s.total_score desc limit 10
    loop
      insert into public.ai_matches (lost_item_id, found_item_id, image_score, description_score, location_score,
                                     date_score, total_score, distance_km, date_diff_days, matching_features,
                                     differences, engine)
      values (c.other_id, f.id, c.image_score, c.description_score, c.location_score, c.date_score, c.total_score,
              c.distance_km, c.date_diff_days, c.features, c.diffs, 'fallback')
      on conflict (lost_item_id, found_item_id) do update
        set image_score = excluded.image_score, description_score = excluded.description_score,
            location_score = excluded.location_score, date_score = excluded.date_score,
            total_score = excluded.total_score, distance_km = excluded.distance_km,
            date_diff_days = excluded.date_diff_days, matching_features = excluded.matching_features,
            differences = excluded.differences, updated_at = now()
        where public.ai_matches.engine = 'fallback' and public.ai_matches.status = 'suggested'
      returning id, (xmax = 0) into v_id, v_new;

      if v_id is not null and v_new then
        n := n + 1;
        perform public.findit_notify(c.other_user, 'Potential match for your lost item',
          format('A found item "%s" (%s) may match your lost "%s" – %s%% similarity. Please review and verify.',
                 f.title, f.locality, c.other_title, round(c.total_score * 100)),
          'match', f.id, 'found', v_id);
        perform public.findit_notify(f.user_id, 'Possible owner found',
          format('A lost-item report "%s" (%s) may match the "%s" you found – %s%% similarity. Please review.',
                 c.other_title, c.other_locality, f.title, round(c.total_score * 100)),
          'match', c.other_id, 'lost', v_id);
        update public.lost_items  set status = 'potential_match' where id = c.other_id and status = 'open';
        update public.found_items set status = 'potential_match' where id = f.id and status = 'open';
      end if;
    end loop;
  end if;
  return n;
end $$;
revoke all on function public.findit_run_matching(text, uuid) from public, anon, authenticated;

-- owner-triggered re-run (e.g. after editing a report or adding AI attributes)
create or replace function public.rematch_item(p_kind text, p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_kind = 'lost' then select user_id into v_owner from public.lost_items where id = p_id;
  elsif p_kind = 'found' then select user_id into v_owner from public.found_items where id = p_id;
  else raise exception 'Invalid item type'; end if;
  if v_owner is null or (v_owner <> auth.uid() and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  return public.findit_run_matching(p_kind, p_id);
end $$;

-- -----------------------------------------------------------------------------
-- Report triggers (lost_items / found_items)
-- -----------------------------------------------------------------------------
-- NOTE: SECURITY INVOKER on purpose – current_user must be the caller's role.
create or replace function public.report_before_write() returns trigger
language plpgsql set search_path = public as $$
declare
  v_date date;
  v_privileged boolean := public.is_admin() or public.findit_is_system()
                          or current_user in ('postgres', 'service_role', 'supabase_admin');
begin
  v_date := (to_jsonb(new) ->> case when tg_table_name = 'lost_items' then 'lost_date' else 'found_date' end)::date;
  if v_date > current_date + 1 then
    raise exception 'The date cannot be in the future' using errcode = '22007';
  end if;

  if new.city_id is null then
    select id into new.city_id from public.cities where slug = 'ahmedabad';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null and not v_privileged then
      new.user_id := auth.uid();
      new.moderation_status := 'approved';
      new.moderation_note := null;
      new.status := 'open';
      new.is_demo := false;
    end if;
  else
    if not v_privileged then
      new.user_id := old.user_id;
      new.report_code := old.report_code;
      new.moderation_status := old.moderation_status;
      new.moderation_note := old.moderation_note;
      new.is_demo := old.is_demo;
      if new.status is distinct from old.status then
        if not (new.status in ('open', 'closed') and old.status in ('open', 'potential_match', 'closed')) then
          raise exception 'This status is managed by the claim process and cannot be changed manually';
        end if;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.report_after_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_type text := case when tg_table_name = 'lost_items' then 'lost' else 'found' end;
  v_row record;
begin
  perform set_config('findit.system', '1', true);

  if tg_op = 'DELETE' then
    insert into public.report_events (item_type, item_id, event) values (v_type, old.id, 'removed');
    delete from public.item_images where item_type = v_type and item_id = old.id;
    return old;
  end if;

  -- normalised image rows
  if tg_op = 'INSERT' or new.image_urls is distinct from old.image_urls then
    delete from public.item_images where item_type = v_type and item_id = new.id;
    insert into public.item_images (item_type, item_id, url, position)
    select v_type, new.id, u, (i - 1)::smallint from unnest(new.image_urls) with ordinality as t(u, i);
  end if;

  if tg_op = 'INSERT' then
    insert into public.report_events (item_type, item_id, event) values (v_type, new.id, 'created');

    if v_type = 'lost' then   -- (nested on purpose: plpgsql resolves new.<field> per table)
      if coalesce(new.reward_amount, 0) > 0 then
        insert into public.rewards (lost_item_id, offered_by, amount) values (new.id, new.user_id, new.reward_amount);
      end if;
    end if;

    -- nearby alerts: users who subscribed to this locality
    if new.moderation_status = 'approved' then
      insert into public.notifications (user_id, title, message, type, related_item_id, related_item_type)
      select p.id,
             format('New %s report in %s', v_type, new.locality),
             format('%s: "%s" was just reported near %s.', case when v_type = 'lost' then 'Lost' else 'Found' end,
                    new.title, coalesce(new.landmark, new.locality)),
             'nearby', new.id, v_type
      from public.profiles p
      where lower(p.alert_locality) = lower(new.locality) and p.id <> new.user_id and not p.is_suspended;
    end if;

    begin
      perform public.findit_run_matching(v_type, new.id);
    exception when others then
      raise warning 'findit matching failed for % %: %', v_type, new.id, sqlerrm;   -- never block a report
    end;
    return new;
  end if;

  -- UPDATE
  if v_type = 'lost' then
    if coalesce(new.reward_amount, 0) > 0 then
      insert into public.rewards (lost_item_id, offered_by, amount) values (new.id, new.user_id, new.reward_amount)
      on conflict (lost_item_id) do update
        set amount = excluded.amount, updated_at = now()
        where public.rewards.status = 'offered';
    else
      update public.rewards set status = 'cancelled', updated_at = now()
       where lost_item_id = new.id and status = 'offered';
    end if;
  end if;

  if new.status is distinct from old.status or new.moderation_status is distinct from old.moderation_status
     or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude
     or new.title is distinct from old.title then
    insert into public.report_events (item_type, item_id, event)
    values (v_type, new.id,
            case when new.moderation_status <> 'approved' or new.status in ('recovered', 'closed') then 'removed'
                 else 'updated' end);
  end if;

  if (new.category is distinct from old.category or new.title is distinct from old.title
      or new.description is distinct from old.description or new.colour is distinct from old.colour
      or new.brand is distinct from old.brand or new.latitude is distinct from old.latitude
      or new.longitude is distinct from old.longitude or new.ai_attributes is distinct from old.ai_attributes)
     and new.moderation_status = 'approved' and new.status in ('open', 'potential_match') then
    begin
      perform public.findit_run_matching(v_type, new.id);
    exception when others then
      raise warning 'findit matching failed for % %: %', v_type, new.id, sqlerrm;
    end;
  end if;
  return new;
end $$;

drop trigger if exists lost_before_write on public.lost_items;
create trigger lost_before_write before insert or update on public.lost_items
  for each row execute function public.report_before_write();
drop trigger if exists lost_after_write on public.lost_items;
create trigger lost_after_write after insert or update or delete on public.lost_items
  for each row execute function public.report_after_write();

drop trigger if exists found_before_write on public.found_items;
create trigger found_before_write before insert or update on public.found_items
  for each row execute function public.report_before_write();
drop trigger if exists found_after_write on public.found_items;
create trigger found_after_write after insert or update or delete on public.found_items
  for each row execute function public.report_after_write();

drop trigger if exists ai_matches_touch on public.ai_matches;
create trigger ai_matches_touch before update on public.ai_matches
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Claims
-- -----------------------------------------------------------------------------
create or replace function public.claims_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid; v_title text; v_img text; v_status text; v_mod text; v_cn text; v_on text;
begin
  if auth.uid() is not null then new.claimant_id := auth.uid(); end if;

  if new.item_type = 'found' then
    select user_id, title, image_urls[1], status, moderation_status
      into v_owner, v_title, v_img, v_status, v_mod from public.found_items where id = new.item_id;
  else
    select user_id, title, image_urls[1], status, moderation_status
      into v_owner, v_title, v_img, v_status, v_mod from public.lost_items where id = new.item_id;
  end if;
  if v_owner is null then raise exception 'This report does not exist'; end if;
  if v_mod <> 'approved' or v_status in ('recovered', 'closed') then
    raise exception 'This report is no longer open for claims';
  end if;
  if v_owner = new.claimant_id then raise exception 'You cannot claim your own report'; end if;
  if exists (select 1 from public.profiles where id = new.claimant_id and is_suspended) then
    raise exception 'Your account is suspended';
  end if;

  -- the related report must be the claimant's own, of the opposite type
  if new.related_item_id is not null then
    if not exists (
      select 1 from (
        select id, user_id from public.lost_items  where new.item_type = 'found'
        union all
        select id, user_id from public.found_items where new.item_type = 'lost') r
      where r.id = new.related_item_id and r.user_id = new.claimant_id) then
      new.related_item_id := null;
    end if;
  end if;

  select public.findit_display_name(full_name) into v_cn from public.profiles where id = new.claimant_id;
  select public.findit_display_name(full_name) into v_on from public.profiles where id = v_owner;

  new.item_owner_id := v_owner;
  new.item_title := v_title;
  new.item_image := v_img;
  new.claimant_name := v_cn;
  new.owner_name := v_on;
  new.status := 'pending';
  new.owner_response := null; new.handover_place := null; new.handover_time := null;
  new.handover_note := null; new.handed_over_at := null; new.recovered_at := null;
  return new;
end $$;

create or replace function public.claims_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('findit.system', '1', true);
  if new.item_type = 'found' then
    update public.found_items set status = 'claim_pending' where id = new.item_id and status in ('open', 'potential_match');
  else
    update public.lost_items set status = 'claim_pending' where id = new.item_id and status in ('open', 'potential_match');
  end if;
  if new.match_id is not null then
    update public.ai_matches set status = 'claimed' where id = new.match_id and status in ('suggested', 'viewed');
  end if;
  perform public.findit_notify(new.item_owner_id,
    case when new.item_type = 'found' then 'New claim on an item you found' else 'Someone says they found your item' end,
    format('%s submitted a claim for "%s". Review their answers and approve or reject.', new.claimant_name, new.item_title),
    'claim_new', new.item_id, new.item_type, new.match_id, new.id);
  return new;
end $$;

drop trigger if exists claims_before_insert_trg on public.claims;
create trigger claims_before_insert_trg before insert on public.claims
  for each row execute function public.claims_before_insert();
drop trigger if exists claims_after_insert_trg on public.claims;
create trigger claims_after_insert_trg after insert on public.claims
  for each row execute function public.claims_after_insert();
drop trigger if exists claims_touch on public.claims;
create trigger claims_touch before update on public.claims
  for each row execute function public.set_updated_at();

-- restore an item to open / potential_match when no live claim is left on it
create or replace function public.findit_release_item(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_has_match boolean;
begin
  perform set_config('findit.system', '1', true);
  if exists (select 1 from public.claims where item_type = p_type and item_id = p_id and status in ('pending', 'approved')) then
    return;
  end if;
  if p_type = 'found' then
    select exists (select 1 from public.ai_matches where found_item_id = p_id and status <> 'dismissed') into v_has_match;
    update public.found_items set status = case when v_has_match then 'potential_match' else 'open' end
     where id = p_id and status in ('claim_pending', 'verified');
  else
    select exists (select 1 from public.ai_matches where lost_item_id = p_id and status <> 'dismissed') into v_has_match;
    update public.lost_items set status = case when v_has_match then 'potential_match' else 'open' end
     where id = p_id and status in ('claim_pending', 'verified');
  end if;
end $$;
revoke all on function public.findit_release_item(text, uuid) from public, anon, authenticated;

create or replace function public.respond_to_claim(p_claim_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.claims; o record;
begin
  select * into c from public.claims where id = p_claim_id for update;
  if not found or c.item_owner_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if c.status <> 'pending' then raise exception 'This claim has already been %', c.status; end if;
  perform set_config('findit.system', '1', true);

  if p_approve then
    update public.claims set status = 'approved', owner_response = left(p_note, 1000) where id = c.id;
    if c.item_type = 'found' then update public.found_items set status = 'verified' where id = c.item_id;
    else update public.lost_items set status = 'verified' where id = c.item_id; end if;
    for o in select id, claimant_id from public.claims
             where item_type = c.item_type and item_id = c.item_id and status = 'pending' and id <> c.id loop
      update public.claims set status = 'rejected',
             owner_response = 'Another claim for this item was approved.' where id = o.id;
      perform public.findit_notify(o.claimant_id, 'Claim not approved',
        format('Your claim for "%s" was not approved because another claim was verified.', c.item_title),
        'claim_rejected', c.item_id, c.item_type, null, o.id);
    end loop;
    perform public.findit_notify(c.claimant_id, 'Claim approved',
      format('%s approved your claim for "%s". Coordinate a safe handover in the claim chat.', c.owner_name, c.item_title),
      'claim_approved', c.item_id, c.item_type, c.match_id, c.id);
  else
    update public.claims set status = 'rejected', owner_response = left(p_note, 1000) where id = c.id;
    perform public.findit_release_item(c.item_type, c.item_id);
    perform public.findit_notify(c.claimant_id, 'Claim not approved',
      format('Your claim for "%s" was not approved. %s', c.item_title, coalesce(left(p_note, 200), '')),
      'claim_rejected', c.item_id, c.item_type, c.match_id, c.id);
  end if;
end $$;

create or replace function public.cancel_claim(p_claim_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = p_claim_id for update;
  if not found or c.claimant_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if c.status not in ('pending', 'approved') then raise exception 'This claim can no longer be cancelled'; end if;
  update public.claims set status = 'cancelled' where id = c.id;
  perform public.findit_release_item(c.item_type, c.item_id);
  perform public.findit_notify(c.item_owner_id, 'Claim withdrawn',
    format('%s withdrew their claim for "%s".', c.claimant_name, c.item_title), 'system', c.item_id, c.item_type, null, c.id);
end $$;

create or replace function public.set_handover(p_claim_id uuid, p_place text, p_time timestamptz, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.claims; v_other uuid;
begin
  select * into c from public.claims where id = p_claim_id for update;
  if not found or auth.uid() not in (c.claimant_id, c.item_owner_id) then raise exception 'Not allowed'; end if;
  if c.status <> 'approved' then raise exception 'Handover can only be planned for an approved claim'; end if;
  if coalesce(btrim(p_place), '') = '' then raise exception 'Please enter a safe, public meeting place'; end if;
  update public.claims set handover_place = left(btrim(p_place), 300), handover_time = p_time,
         handover_note = left(p_note, 500) where id = c.id;
  v_other := case when auth.uid() = c.claimant_id then c.item_owner_id else c.claimant_id end;
  perform public.findit_notify(v_other, 'Handover details updated',
    format('Proposed handover for "%s": %s.', c.item_title, left(btrim(p_place), 120)),
    'system', c.item_id, c.item_type, null, c.id);
end $$;

-- the person physically holding the item (finder) marks it handed over
create or replace function public.mark_handed_over(p_claim_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims; v_finder uuid; v_owner uuid;
begin
  select * into c from public.claims where id = p_claim_id for update;
  if not found then raise exception 'Not allowed'; end if;
  v_finder := case when c.item_type = 'found' then c.item_owner_id else c.claimant_id end;
  v_owner  := case when c.item_type = 'found' then c.claimant_id else c.item_owner_id end;
  if auth.uid() is distinct from v_finder then raise exception 'Only the finder can mark the item as handed over'; end if;
  if c.status <> 'approved' then raise exception 'The claim must be approved first'; end if;
  update public.claims set handed_over_at = now() where id = c.id;
  perform public.findit_notify(v_owner, 'Item handed over',
    format('The finder marked "%s" as handed over. Please confirm once you have it.', c.item_title),
    'system', c.item_id, c.item_type, null, c.id);
end $$;

-- the rightful owner confirms they have the item back -> recovered
create or replace function public.confirm_recovery(p_claim_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.claims; v_finder uuid; v_owner uuid; v_lost uuid; v_found uuid; m public.ai_matches;
begin
  select * into c from public.claims where id = p_claim_id for update;
  if not found then raise exception 'Not allowed'; end if;
  v_finder := case when c.item_type = 'found' then c.item_owner_id else c.claimant_id end;
  v_owner  := case when c.item_type = 'found' then c.claimant_id else c.item_owner_id end;
  if auth.uid() is distinct from v_owner then raise exception 'Only the owner of the lost item can confirm recovery'; end if;
  if c.status <> 'approved' then raise exception 'The claim must be approved first'; end if;
  perform set_config('findit.system', '1', true);

  update public.claims set status = 'recovered', recovered_at = now() where id = c.id;

  if c.item_type = 'found' then
    v_found := c.item_id;
    v_lost  := c.related_item_id;
  else
    v_lost  := c.item_id;
    v_found := c.related_item_id;
  end if;
  if c.match_id is not null then
    select * into m from public.ai_matches where id = c.match_id;
    v_lost := coalesce(v_lost, m.lost_item_id); v_found := coalesce(v_found, m.found_item_id);
    update public.ai_matches set status = 'confirmed' where id = c.match_id;
  end if;
  if v_lost  is not null then update public.lost_items  set status = 'recovered' where id = v_lost;  end if;
  if v_found is not null then update public.found_items set status = 'recovered' where id = v_found; end if;
  if v_lost  is not null then
    update public.rewards set status = 'claimed' where lost_item_id = v_lost and status = 'offered';
  end if;

  -- anything else still pending on the same item is closed out
  update public.claims set status = 'rejected', owner_response = 'This item has been recovered.'
   where item_type = c.item_type and item_id = c.item_id and status = 'pending' and id <> c.id;

  perform public.findit_notify(v_finder, 'Item recovered 🎉',
    format('"%s" was returned to its owner. Thank you for helping!', c.item_title),
    'recovered', c.item_id, c.item_type, null, c.id);
  perform public.findit_notify(v_owner, 'Recovery confirmed',
    format('You confirmed that "%s" is back with you.', c.item_title),
    'recovered', c.item_id, c.item_type, null, c.id);
end $$;

-- contact details are revealed only after approval and only as far as the
-- item's contact preference allows; never to a non-participant
create or replace function public.claim_contact(p_claim_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.claims; v_other uuid; v_pref text := 'in_app'; p public.profiles;
begin
  select * into c from public.claims where id = p_claim_id;
  if not found or auth.uid() not in (c.claimant_id, c.item_owner_id) then raise exception 'Not allowed'; end if;
  if c.status not in ('approved', 'recovered') then
    return jsonb_build_object('allowed', false, 'reason', 'Contact details are shared only after a claim is approved.');
  end if;
  if auth.uid() = c.claimant_id then
    v_other := c.item_owner_id;
    v_pref := coalesce(case when c.item_type = 'found'
        then (select contact_preference from public.found_items where id = c.item_id)
        else (select contact_preference from public.lost_items  where id = c.item_id) end, 'in_app');
  else
    v_other := c.claimant_id;
    if c.related_item_id is not null then
      v_pref := coalesce(case when c.item_type = 'found'
          then (select contact_preference from public.lost_items  where id = c.related_item_id)
          else (select contact_preference from public.found_items where id = c.related_item_id) end, 'in_app');
    end if;
  end if;
  select * into p from public.profiles where id = v_other;
  return jsonb_build_object('allowed', v_pref <> 'in_app', 'preference', v_pref,
    'name', public.findit_display_name(p.full_name),
    'phone', case when v_pref = 'phone' then p.phone end,
    'email', case when v_pref = 'email' then p.email end,
    'reason', case when v_pref = 'in_app' then 'This person prefers to stay in the in-app chat.' end);
end $$;

-- -----------------------------------------------------------------------------
-- Messages
-- -----------------------------------------------------------------------------
create or replace function public.messages_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = new.claim_id;
  if not found then raise exception 'Claim not found'; end if;
  if auth.uid() is not null then new.sender_id := auth.uid(); end if;
  if new.sender_id not in (c.claimant_id, c.item_owner_id) then raise exception 'Not a participant of this claim'; end if;
  new.receiver_id := case when new.sender_id = c.claimant_id then c.item_owner_id else c.claimant_id end;
  if c.status in ('rejected', 'cancelled') then raise exception 'This claim is closed'; end if;
  new.is_read := false;
  return new;
end $$;

create or replace function public.messages_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.claims; v_name text;
begin
  select * into c from public.claims where id = new.claim_id;
  v_name := case when new.sender_id = c.claimant_id then c.claimant_name else c.owner_name end;
  if not exists (select 1 from public.notifications
                 where user_id = new.receiver_id and type = 'message' and related_claim_id = new.claim_id and not is_read) then
    perform public.findit_notify(new.receiver_id, 'New message',
      format('%s sent a message about "%s".', v_name, c.item_title), 'message', c.item_id, c.item_type, null, c.id);
  end if;
  return new;
end $$;

drop trigger if exists messages_before_insert_trg on public.messages;
create trigger messages_before_insert_trg before insert on public.messages
  for each row execute function public.messages_before_insert();
drop trigger if exists messages_after_insert_trg on public.messages;
create trigger messages_after_insert_trg after insert on public.messages
  for each row execute function public.messages_after_insert();

-- -----------------------------------------------------------------------------
-- User flags (moderation reports)
-- -----------------------------------------------------------------------------
create or replace function public.flags_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if auth.uid() is not null then new.reporter_id := auth.uid(); end if;
  if new.item_type = 'lost' then select user_id into v_owner from public.lost_items where id = new.item_id;
  else select user_id into v_owner from public.found_items where id = new.item_id; end if;
  if v_owner is null then raise exception 'This report does not exist'; end if;
  if v_owner = new.reporter_id then raise exception 'You cannot flag your own report'; end if;
  new.status := 'open';
  return new;
end $$;
drop trigger if exists flags_before_insert_trg on public.report_flags;
create trigger flags_before_insert_trg before insert on public.report_flags
  for each row execute function public.flags_before_insert();

-- -----------------------------------------------------------------------------
-- Matches the current user participates in (counterpart shown with PUBLIC fields only)
-- -----------------------------------------------------------------------------
create or replace function public.my_matches()
returns table (
  id uuid, lost_item_id uuid, found_item_id uuid, image_score numeric, description_score numeric,
  location_score numeric, date_score numeric, total_score numeric, distance_km numeric, date_diff_days integer,
  matching_features text[], differences text[], explanation text, engine text, status text, created_at timestamptz,
  lost_title text, lost_images text[], lost_locality text, lost_date date, lost_category text, lost_code text, lost_status text,
  found_title text, found_images text[], found_locality text, found_date date, found_category text, found_code text,
  found_status text, found_custody text,
  my_role text
) language sql stable security definer set search_path = public as $$
  select m.id, m.lost_item_id, m.found_item_id, m.image_score, m.description_score, m.location_score, m.date_score,
         m.total_score, m.distance_km, m.date_diff_days, m.matching_features, m.differences, m.explanation, m.engine,
         m.status, m.created_at,
         l.title, l.image_urls, l.locality, l.lost_date, l.category, l.report_code, l.status,
         f.title, f.image_urls, f.locality, f.found_date, f.category, f.report_code, f.status, f.custody_status,
         case when l.user_id = auth.uid() then 'owner' else 'finder' end
  from public.ai_matches m
  join public.lost_items l  on l.id = m.lost_item_id
  join public.found_items f on f.id = m.found_item_id
  where auth.uid() is not null
    and (l.user_id = auth.uid() or f.user_id = auth.uid())
    and l.moderation_status <> 'removed' and f.moderation_status <> 'removed'
  order by m.total_score desc, m.created_at desc
$$;

-- -----------------------------------------------------------------------------
-- Public statistics (counts only, safe for anonymous visitors)
-- -----------------------------------------------------------------------------
create or replace function public.public_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lost_reports',  (select count(*) from public.lost_items  where moderation_status = 'approved'),
    'found_reports', (select count(*) from public.found_items where moderation_status = 'approved'),
    'recovered',     (select count(*) from public.lost_items   where moderation_status = 'approved' and status = 'recovered'),
    'potential_matches', (select count(*) from public.ai_matches where status <> 'dismissed'),
    'localities',    (select count(distinct lower(locality)) from (
                        select locality from public.lost_items where moderation_status = 'approved'
                        union all select locality from public.found_items where moderation_status = 'approved') s)
  )
$$;

-- -----------------------------------------------------------------------------
-- Admin RPCs (all verify is_admin())
-- -----------------------------------------------------------------------------
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'users',            (select count(*) from public.profiles),
    'suspended_users',  (select count(*) from public.profiles where is_suspended),
    'lost_reports',     (select count(*) from public.lost_items),
    'found_reports',    (select count(*) from public.found_items),
    'removed_reports',  (select (select count(*) from public.lost_items where moderation_status = 'removed')
                               + (select count(*) from public.found_items where moderation_status = 'removed')),
    'open_flags',       (select count(*) from public.report_flags where status = 'open'),
    'matches',          (select count(*) from public.ai_matches),
    'claims_total',     (select count(*) from public.claims),
    'claims_pending',   (select count(*) from public.claims where status = 'pending'),
    'claims_approved',  (select count(*) from public.claims where status = 'approved'),
    'recovered_items',  (select count(*) from public.lost_items where status = 'recovered'),
    'recovery_rate',    (select case when count(*) = 0 then 0
                              else round(100.0 * count(*) filter (where status = 'recovered') / count(*), 1) end
                         from public.lost_items where moderation_status <> 'removed'),
    'by_category',      (select coalesce(jsonb_agg(jsonb_build_object('category', cat, 'lost', n_lost, 'found', n_found)
                                                   order by n_lost + n_found desc), '[]'::jsonb) from (
                           select coalesce(l.category, f.category) as cat, coalesce(l.n, 0) as n_lost, coalesce(f.n, 0) as n_found
                           from (select category, count(*) n from public.lost_items  group by 1) l
                           full join (select category, count(*) n from public.found_items group by 1) f on f.category = l.category) c)
  );
end $$;

create or replace function public.admin_flag_queue()
returns table (flag_id uuid, item_type text, item_id uuid, reason text, flag_status text, flagged_at timestamptz,
               flag_count bigint, item_title text, item_description text, item_locality text, item_moderation text,
               item_status text, owner_id uuid, owner_name text, owner_recent_reports bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
  with items as (
    select 'lost'::text as t, id, title, description, locality, moderation_status, status, user_id from public.lost_items
    union all
    select 'found', id, title, description, locality, moderation_status, status, user_id from public.found_items)
  select fl.id, fl.item_type, fl.item_id, fl.reason, fl.status, fl.created_at,
         (select count(*) from public.report_flags x where x.item_type = fl.item_type and x.item_id = fl.item_id),
         i.title, i.description, i.locality, i.moderation_status, i.status, i.user_id, p.full_name,
         ((select count(*) from public.lost_items  a where a.user_id = i.user_id and a.created_at > now() - interval '24 hours')
        + (select count(*) from public.found_items b where b.user_id = i.user_id and b.created_at > now() - interval '24 hours'))
  from public.report_flags fl
  join items i on i.t = fl.item_type and i.id = fl.item_id
  left join public.profiles p on p.id = i.user_id
  order by (fl.status = 'open') desc, fl.created_at desc;
end $$;

create or replace function public.admin_moderate_item(p_kind text, p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('approved', 'flagged', 'removed') then raise exception 'Invalid moderation status'; end if;
  perform set_config('findit.system', '1', true);
  if p_kind = 'lost' then
    update public.lost_items set moderation_status = p_status, moderation_note = left(p_note, 500) where id = p_id;
  elsif p_kind = 'found' then
    update public.found_items set moderation_status = p_status, moderation_note = left(p_note, 500) where id = p_id;
  else raise exception 'Invalid item type'; end if;
end $$;

create or replace function public.admin_resolve_flag(p_flag_id uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare fl public.report_flags;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into fl from public.report_flags where id = p_flag_id;
  if not found then raise exception 'Flag not found'; end if;
  if p_action = 'remove' then
    perform public.admin_moderate_item(fl.item_type, fl.item_id, 'removed', coalesce(p_note, 'Removed after review: ' || fl.reason));
    update public.report_flags set status = 'actioned'
     where item_type = fl.item_type and item_id = fl.item_id and status = 'open';
  elsif p_action = 'dismiss' then
    update public.report_flags set status = 'dismissed' where id = p_flag_id;
  else raise exception 'Invalid action'; end if;
end $$;

create or replace function public.admin_set_user(p_user uuid, p_role text default null, p_suspended boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_user = auth.uid() and (p_role = 'user' or p_suspended is true) then
    raise exception 'You cannot demote or suspend yourself';
  end if;
  perform set_config('findit.system', '1', true);
  update public.profiles set role = coalesce(p_role, role), is_suspended = coalesce(p_suspended, is_suspended)
   where id = p_user;
end $$;

-- admin view of claims for dispute review. Private verification answers are
-- deliberately NOT returned: admins see who/what/status, never the secrets.
create or replace function public.admin_claims()
returns table (id uuid, item_type text, item_id uuid, item_title text, claimant_name text, owner_name text,
               status text, claim_message text, answers_count integer, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
    select c.id, c.item_type, c.item_id, c.item_title, c.claimant_name, c.owner_name, c.status, c.claim_message,
           (select count(*)::integer from jsonb_object_keys(c.private_verification_answers)),
           c.created_at, c.updated_at
    from public.claims c order by c.created_at desc limit 200;
end $$;
