-- =============================================================================
-- FindIt – 0005 storage buckets + realtime publication
-- =============================================================================

-- Buckets -------------------------------------------------------------------
-- item-images : report photographs (public read, uploads confined to /<user-id>/…)
-- avatars     : profile photos     (public read, uploads confined to /<user-id>/…)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('item-images', 'item-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars',     'avatars',     true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Policies on storage.objects -------------------------------------------------
do $$
declare b text;
begin
  foreach b in array array['item-images', 'avatars'] loop
    execute format('drop policy if exists %I on storage.objects', b || '_public_read');
    execute format('create policy %I on storage.objects for select using (bucket_id = %L)', b || '_public_read', b);

    execute format('drop policy if exists %I on storage.objects', b || '_owner_insert');
    execute format($p$create policy %I on storage.objects for insert to authenticated
                      with check (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)$p$,
                   b || '_owner_insert', b);

    execute format('drop policy if exists %I on storage.objects', b || '_owner_update');
    execute format($p$create policy %I on storage.objects for update to authenticated
                      using (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)$p$,
                   b || '_owner_update', b);

    execute format('drop policy if exists %I on storage.objects', b || '_owner_delete');
    execute format($p$create policy %I on storage.objects for delete to authenticated
                      using (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)$p$,
                   b || '_owner_delete', b);
  end loop;
end $$;

-- Realtime ---------------------------------------------------------------------
-- Row-level security still applies to Realtime: users only receive events for rows
-- they are allowed to select (their own notifications, messages, claims, matches).
-- report_events is the content-free public feed that makes the map update live.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notifications', 'messages', 'claims', 'ai_matches', 'report_events'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
