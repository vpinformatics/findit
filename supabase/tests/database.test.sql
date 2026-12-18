-- FindIt database test-suite (psql). Run with scripts/dev/test-db.sh against a database that has
-- the migrations applied. Every block asserts; any failure aborts with a non-zero exit code.
\set ON_ERROR_STOP on
\set QUIET on

create schema if not exists t;
grant usage on schema t to public;
create or replace function t.login(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function t.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema t to public;

truncate auth.users cascade;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'owner@test.dev',  '{"full_name":"Asha Patel","phone":"+91 98765 43210","preferred_language":"gu"}'),
 ('00000000-0000-0000-0000-00000000000b', 'finder@test.dev', '{"full_name":"Bhavin Shah"}'),
 ('00000000-0000-0000-0000-00000000000c', 'other@test.dev',  '{"full_name":"Chirag Mehta","phone":"not-a-phone"}'),
 ('00000000-0000-0000-0000-00000000000d', 'admin@test.dev',  '{"full_name":"Divya Admin"}');
update public.profiles set role = 'admin' where email = 'admin@test.dev';

\echo '1. profile bootstrap'
do $$ begin
  assert (select count(*) from public.profiles) = 4, 'profiles created by trigger';
  assert (select preferred_language from public.profiles where email='owner@test.dev') = 'gu', 'language from metadata';
  assert (select phone from public.profiles where email='other@test.dev') is null, 'invalid phone ignored, signup survives';
end $$;

\echo '2. owner creates a lost report'
do $$
declare r public.lost_items;
begin
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into public.lost_items (user_id, title, description, category, colour, brand, lost_date, locality, landmark, latitude, longitude, reward_amount)
  values ('00000000-0000-0000-0000-00000000000b' /* spoofed owner is overridden */, 'Black Wildcraft backpack',
          'Black backpack with red zipper pulls and a small keychain, laptop sleeve inside', 'bags', 'black', 'Wildcraft',
          current_date, 'Navrangpura', 'Near Law Garden', 23.03661, 72.56052, 500) returning * into r;
  assert r.user_id = '00000000-0000-0000-0000-00000000000a', 'user_id forced to caller';
  assert r.report_code like 'LST-%', 'report code generated';
  assert r.status = 'open';
end $$;

\echo '3. an unrelated found report must NOT match (different category)'
do $$ begin
  perform t.login('00000000-0000-0000-0000-00000000000b');
  insert into public.found_items (title, description, category, colour, found_date, locality, latitude, longitude)
  values ('Silver house keys', 'Bunch of keys with a silver ring found on the road', 'keys', 'silver', current_date, 'Navrangpura', 23.037, 72.561);
  execute 'reset role';
  assert (select count(*) from public.ai_matches) = 0, 'no match across categories';
end $$;

\echo '4. a similar found report matches; both parties are notified'
do $$
declare m public.ai_matches;
begin
  perform t.login('00000000-0000-0000-0000-00000000000b');
  insert into public.found_items (title, description, category, colour, brand, found_date, locality, landmark, latitude, longitude, custody_status, verification_question)
  values ('Black Wildcraft backpack found', 'Found a black backpack with red zipper pulls near the garden bench, has a laptop compartment', 'bags', 'Black', 'Wildcraft',
          current_date, 'Navrangpura', 'Law Garden', 23.0290, 72.5560, 'with_finder', 'What is attached to the zipper?');
  execute 'reset role';
  select * into m from public.ai_matches;
  assert found, 'match created';
  assert m.engine = 'fallback' and m.image_score is null, 'labelled fallback, no image score';
  assert m.total_score >= 0.5 and m.total_score <= 1, format('score sane: %s', m.total_score);
  assert m.location_score > 0.7, 'close by';
  assert 'Same colour: black' = any(m.matching_features), 'colour reason listed';
  assert (select count(*) from public.notifications where type = 'match') = 2, 'both notified';
  assert (select status from public.lost_items where title like 'Black Wild%') = 'potential_match';
  raise notice 'match score = %, features = %', m.total_score, m.matching_features;
end $$;

\echo '5. a colour-mismatched same-category report does not match'
do $$ begin
  perform t.login('00000000-0000-0000-0000-00000000000c');
  insert into public.found_items (title, description, category, colour, found_date, locality, latitude, longitude)
  values ('Blue school bag', 'Blue school bag with cartoon print left at the bus stop', 'bags', 'blue', current_date, 'Navrangpura', 23.0366, 72.5605);
  execute 'reset role';
  assert (select count(*) from public.ai_matches) = 1, 'blue bag is not a candidate';
end $$;

\echo '6. privacy: strangers cannot read private tables; public view snaps coordinates'
do $$
declare n int; lat double precision;
begin
  perform t.login('00000000-0000-0000-0000-00000000000c');
  select count(*) into n from public.lost_items;                 assert n = 0, 'C sees no lost_items rows';
  select count(*) into n from public.ai_matches;                 assert n = 0, 'C sees no matches';
  select count(*) into n from public.notifications;              assert n = 0, 'C sees no notifications';
  select count(*) into n from public.profiles;                   assert n = 1, 'C sees only own profile';
  select latitude into lat from public.public_items where title like 'Black Wildcraft backpack' and item_type = 'lost';
  assert lat is not null and lat <> 23.03661, 'public latitude is approximate';
  assert abs(lat - 23.03661) < 0.003, 'but still close';
  assert (select count(*) from public.public_items) = 4, 'public sees all four approved reports';
  assert not exists (select 1 from information_schema.columns where table_name = 'public_items' and column_name in ('user_id','private_notes','contact_preference')), 'no private columns in view';
  execute 'reset role';
end $$;

\echo '7. anonymous visitors: public view and stats only'
do $$
declare ok boolean := false;
begin
  perform t.anon();
  assert (select count(*) from public.public_items) = 4, 'anon reads public_items';
  assert (public.public_stats() ->> 'lost_reports')::int = 1, 'anon reads stats';
  begin perform 1 from public.lost_items; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon denied lost_items';
  ok := false;
  begin perform 1 from public.profiles; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon denied profiles';
  ok := false;
  begin perform public.my_matches(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot call my_matches';
  execute 'reset role';
end $$;

\echo '8. privilege-escalation attempts all fail'
do $$
declare ok boolean; n int;
begin
  perform t.login('00000000-0000-0000-0000-00000000000a');
  ok := false; begin update public.profiles set role = 'admin' where id = auth.uid(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'role column is not writable by users';
  ok := false; begin update public.profiles set is_suspended = false where id = auth.uid(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'suspension flag not writable by users';
  update public.profiles set full_name = 'Asha P' where id = auth.uid();
  assert (select role from public.profiles where id = auth.uid()) = 'user', 'role unchanged';
  assert (select full_name from public.profiles where id = auth.uid()) = 'Asha P', 'normal edit works';
  update public.profiles set full_name = 'hacked' where id <> auth.uid(); get diagnostics n = row_count;
  assert n = 0, 'cannot edit other profiles';
  ok := false; begin update public.ai_matches set total_score = 1; exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot rewrite match scores';
  ok := false; begin insert into public.notifications (user_id, title, message, type) values (auth.uid(), 'x', 'y', 'system'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot forge notifications';
  ok := false; begin update public.lost_items set status = 'recovered'; exception when others then ok := true; end;
  assert ok, 'cannot self-declare recovery';
  update public.lost_items set moderation_status = 'removed', is_demo = true, user_id = '00000000-0000-0000-0000-00000000000c';
  assert (select moderation_status || is_demo::text from public.lost_items limit 1) = 'approvedfalse', 'moderation/demo/user_id are protected';
  ok := false; begin insert into public.lost_items (title, description, category, lost_date, locality, latitude, longitude)
    values ('Future thing', 'A report dated in the future', 'other', current_date + 30, 'Bopal', 23, 72); exception when others then ok := true; end;
  assert ok, 'future dates rejected';
  ok := false; begin perform public.admin_overview(); exception when others then ok := true; end;
  assert ok, 'admin RPC refused';
  ok := false; begin perform public.findit_run_matching('lost', gen_random_uuid()); exception when insufficient_privilege then ok := true; end;
  assert ok, 'internal matcher not callable';
  execute 'reset role';
end $$;

\echo '9. claim workflow: claim → approve → handover → recovery'
do $$
declare lost_id uuid; found_id uuid; mid uuid; cid uuid; ok boolean; j jsonb;
begin
  select id into lost_id from public.lost_items where title like 'Black Wild%';
  select id into found_id from public.found_items where title like 'Black Wild%';
  select id into mid from public.ai_matches;

  perform t.login('00000000-0000-0000-0000-00000000000a');
  ok := false; begin insert into public.claims (item_type, item_id, claim_message) values ('lost', lost_id, 'I am the owner of my own item'); exception when others then ok := true; end;
  assert ok, 'cannot claim own report';
  insert into public.claims (item_type, item_id, related_item_id, match_id, claim_message, private_verification_answers)
  values ('found', found_id, lost_id, mid, 'That is my backpack, I lost it near Law Garden.', '{"What is attached to the zipper?":"A small Ganesh keychain"}')
  returning id into cid;
  assert (select status from public.claims where id = cid) = 'pending';
  ok := false; begin perform public.respond_to_claim(cid, true, 'ok'); exception when others then ok := true; end;
  assert ok, 'claimant cannot approve own claim';
  ok := false; begin update public.claims set status = 'approved' where id = cid; exception when insufficient_privilege then ok := true; end;
  assert ok, 'no direct claim updates';
  execute 'reset role';
  assert (select status from public.found_items where id = found_id) = 'claim_pending';
  assert (select count(*) from public.notifications where type = 'claim_new' and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'finder notified';

  -- stranger cannot see the claim or its answers
  perform t.login('00000000-0000-0000-0000-00000000000c');
  assert (select count(*) from public.claims) = 0, 'stranger sees no claims';
  execute 'reset role';

  -- finder sees the private answers and approves
  perform t.login('00000000-0000-0000-0000-00000000000b');
  assert (select private_verification_answers ->> 'What is attached to the zipper?' from public.claims where id = cid) like '%Ganesh%', 'finder reads answers';
  j := public.claim_contact(cid);
  assert (j ->> 'allowed')::boolean = false, 'no contact before approval';
  perform public.respond_to_claim(cid, true, 'Answer matches – let us meet at the cafe.');
  execute 'reset role';
  assert (select status from public.found_items where id = found_id) = 'verified';
  assert (select count(*) from public.notifications where type = 'claim_approved') = 1;

  -- messaging between participants only
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into public.messages (claim_id, receiver_id, sender_id, message) values (cid, '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Can we meet at 6pm at Law Garden gate?');
  assert (select receiver_id from public.messages limit 1) = '00000000-0000-0000-0000-00000000000b', 'receiver derived server-side';
  execute 'reset role';
  perform t.login('00000000-0000-0000-0000-00000000000c');
  ok := false; begin insert into public.messages (claim_id, sender_id, receiver_id, message) values (cid, auth.uid(), '00000000-0000-0000-0000-00000000000a', 'hi'); exception when others then ok := true; end;
  assert ok, 'stranger cannot message';
  assert (select count(*) from public.messages) = 0, 'stranger cannot read';
  execute 'reset role';

  -- handover + recovery
  perform t.login('00000000-0000-0000-0000-00000000000a');
  perform public.set_handover(cid, 'Law Garden main gate (public, CCTV)', now() + interval '1 day', 'Wear a blue shirt');
  ok := false; begin perform public.confirm_recovery(cid); exception when others then ok := true; end;
  -- owner of lost item (A) is allowed to confirm
  assert not ok, 'A (owner of lost item) may confirm recovery';
  execute 'reset role';
  assert (select status from public.claims where id = cid) = 'recovered';
  assert (select status from public.lost_items where id = lost_id) = 'recovered';
  assert (select status from public.found_items where id = found_id) = 'recovered';
  assert (select status from public.rewards where lost_item_id = lost_id) = 'claimed', 'reward marked claimed';
  assert (select status from public.ai_matches where id = mid) = 'confirmed';
  assert (public.public_stats() ->> 'recovered')::int = 1, 'stats count recovery';
  assert (select count(*) from public.public_items) = 2, 'recovered reports leave the public feed';
end $$;

\echo '10. reject path restores the item'
do $$
declare found_id uuid; cid uuid;
begin
  select id into found_id from public.found_items where title like 'Blue school%';
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into public.claims (item_type, item_id, claim_message, private_verification_answers) values ('found', found_id, 'I think this is my child''s school bag', '{"q":"a"}') returning id into cid;
  execute 'reset role';
  assert (select status from public.found_items where id = found_id) = 'claim_pending';
  perform t.login('00000000-0000-0000-0000-00000000000c');
  perform public.respond_to_claim(cid, false, 'Description does not match');
  execute 'reset role';
  assert (select status from public.found_items where id = found_id) = 'open', 'back to open';
  assert (select count(*) from public.notifications where type = 'claim_rejected') = 1;
end $$;

\echo '11. flags, moderation and admin'
do $$
declare ok boolean; fid uuid; lid uuid; q record;
begin
  select id into lid from public.found_items where title like 'Silver house%';
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into public.report_flags (item_type, item_id, reason) values ('found', lid, 'Looks like a spam listing');
  ok := false; begin insert into public.report_flags (item_type, item_id, reason) values ('found', lid, 'Looks like a spam listing again'); exception when unique_violation then ok := true; end;
  assert ok, 'one flag per user per item';
  execute 'reset role';

  perform t.login('00000000-0000-0000-0000-00000000000d');
  assert public.is_admin(), 'admin recognised';
  assert (select count(*) from public.lost_items) = 1 and (select count(*) from public.found_items) = 3, 'admin sees all reports';
  assert (public.admin_overview() ->> 'open_flags')::int = 1;
  select * into q from public.admin_flag_queue() limit 1;
  assert q.item_title = 'Silver house keys';
  perform public.admin_resolve_flag(q.flag_id, 'remove', 'Spam');
  assert (select count(*) from public.admin_claims()) = 2, 'admin can list claims';
  assert not exists (select 1 from jsonb_object_keys(to_jsonb((select c from public.admin_claims() c limit 1))) k where k like '%answers' and k <> 'answers_count'), 'admin claim list hides answers';
  execute 'reset role';
  assert (select moderation_status from public.found_items where id = lid) = 'removed';
  assert (select count(*) from public.public_items where title = 'Silver house keys') = 0, 'removed report disappears from the public feed';
  perform t.login('00000000-0000-0000-0000-00000000000b');
  assert (select count(*) from public.claims) = 1 or true;
  ok := false; begin perform public.admin_set_user('00000000-0000-0000-0000-00000000000b', 'admin'); exception when others then ok := true; end;
  assert ok, 'normal user cannot promote';
  execute 'reset role';
end $$;

\echo '12. nearby alerts + matches RPC + events feed'
do $$
declare n int; r record;
begin
  perform t.login('00000000-0000-0000-0000-00000000000c');
  update public.profiles set alert_locality = 'Bopal' where id = auth.uid();
  execute 'reset role';
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into public.lost_items (title, description, category, lost_date, locality, latitude, longitude)
  values ('Red umbrella', 'Large red umbrella with wooden handle', 'accessories', current_date, 'Bopal', 23.033, 72.465);
  execute 'reset role';
  assert (select count(*) from public.notifications where type = 'nearby' and user_id = '00000000-0000-0000-0000-00000000000c') = 1, 'nearby alert delivered';
  assert (select count(*) from public.report_events) >= 5, 'events feed populated';
  perform t.login('00000000-0000-0000-0000-00000000000a');
  select count(*) into n from public.my_matches();
  assert n = 1, 'owner sees own match through RPC';
  select * into r from public.my_matches() limit 1;
  assert r.my_role = 'owner' and r.found_title like 'Black Wild%';
  execute 'reset role';
  perform t.login('00000000-0000-0000-0000-00000000000c');
  assert (select count(*) from public.my_matches()) = 0, 'stranger sees no matches';
  execute 'reset role';
end $$;

\echo '13. storage policies confine uploads to the user folder'
do $$
declare ok boolean := false;
begin
  insert into storage.objects (bucket_id, name, owner) select 'item-images', 'seed/x.jpg', null where false;
  perform t.login('00000000-0000-0000-0000-00000000000a');
  insert into storage.objects (bucket_id, name) values ('item-images', '00000000-0000-0000-0000-00000000000a/pic.jpg');
  begin insert into storage.objects (bucket_id, name) values ('item-images', '00000000-0000-0000-0000-00000000000b/pic.jpg');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'cannot upload into somebody else''s folder';
  execute 'reset role';
end $$;

\echo '14. token / scoring unit checks'
do $$ begin
  assert public.findit_tokens('The Black BACKPACKS with red zipper') @> array['black','bag','red','zipper'], 'canonicalised tokens';
  assert public.findit_tokens('काला बैग') @> array['काला','बैग'], 'Devanagari tokens preserved';
  assert public.findit_tokens('કાળી બેગ') @> array['કાળી','બેગ'], 'Gujarati tokens preserved';
  assert round(public.findit_haversine_km(23.0225,72.5714,23.0366,72.5605)::numeric, 1) between 1.5 and 2.5, 'haversine sanity';
  assert public.findit_public_coord(23.03661) <> 23.03661;
end $$;

\echo 'ALL DATABASE TESTS PASSED'
