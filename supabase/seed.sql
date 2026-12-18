-- =============================================================================
-- FindIt – OPTIONAL demo data.  Every record is flagged is_demo = true and its
-- title starts with "[DEMO]". Coordinates are the (approximate) centre of the
-- named locality from the `localities` table plus a small offset – these are NOT
-- real user reports. Remove them any time with:
--     delete from public.lost_items  where is_demo;
--     delete from public.found_items where is_demo;
--     delete from auth.users where email in ('demo@findit.invalid', 'demo-finder@findit.invalid');
-- The demo accounts have no password and cannot sign in.
-- =============================================================================
do $$
declare
  v_user   uuid := '00000000-0000-4000-8000-000000000001';   -- demo "loser"
  v_finder uuid := '00000000-0000-4000-8000-000000000002';   -- demo "finder"
  v_city uuid;
begin
  select id into v_city from public.cities where slug = 'ahmedabad';

  insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (v_user, 'authenticated', 'authenticated', 'demo@findit.invalid', '', now(),
          '{"provider":"email","providers":["email"]}', '{"full_name":"FindIt Demo"}')
  on conflict (id) do nothing;
  insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (v_finder, 'authenticated', 'authenticated', 'demo-finder@findit.invalid', '', now(),
          '{"provider":"email","providers":["email"]}', '{"full_name":"FindIt Demo Finder"}')
  on conflict (id) do nothing;

  delete from public.lost_items  where is_demo;
  delete from public.found_items where is_demo;

  -- helper: insert at locality centre + offset (degrees)
  create temp table _demo_lost (title text, descr text, cat text, colour text, brand text, days int, loc text, landmark text, dlat float, dlng float, reward numeric) on commit drop;
  insert into _demo_lost values
   ('[DEMO] Black Wildcraft backpack', 'Black backpack with red zipper pulls and a laptop compartment. Small Ganesh keychain on the main zip. Lost after an evening walk.', 'bags', 'black', 'Wildcraft', 3, 'Law Garden', 'Near the food stalls', 0.0008, 0.0006, 500),
   ('[DEMO] Samsung Galaxy phone, green case', 'Samsung Galaxy S23 in a dark green silicone case with a cracked corner. Lock screen shows a mountain photo.', 'mobile_phones', 'green', 'Samsung', 2, 'Vastrapur Lake', 'Walking track', 0.0006, -0.0005, null),
   ('[DEMO] Brown leather wallet', 'Brown leather bi-fold wallet with a Fastrack logo. Contains cards and some cash. No ID numbers are shown here.', 'wallets', 'brown', 'Fastrack', 4, 'CG Road', 'Outside a cafe', -0.0006, 0.0004, null),
   ('[DEMO] Car keys with Honda keychain', 'Silver Honda car key with a black remote fob and a metal bottle-opener keychain.', 'keys', 'silver', 'Honda', 1, 'Satellite', 'Near the BRTS stop', 0.0007, 0.0009, null),
   ('[DEMO] Golden retriever "Bruno"', 'Friendly golden retriever, about 4 years old, red collar with a bell. Responds to the name Bruno. Microchipped.', 'pets', 'golden', null, 1, 'Bopal', 'Near the community garden', -0.0010, 0.0010, 2000),
   ('[DEMO] Silver Dell laptop', 'Silver 14-inch Dell laptop in a grey sleeve with a sticker of a mountain on the lid.', 'laptops', 'silver', 'Dell', 5, 'Prahlad Nagar', 'Auto stand', 0.0004, -0.0007, null),
   ('[DEMO] Blue document folder', 'Blue plastic folder with academic certificates and passport-size photos. Name tag intentionally not listed.', 'documents', 'blue', null, 6, 'Sabarmati', 'Near the railway station', 0.0010, 0.0003, null),
   ('[DEMO] Gold chain with small pendant', 'Thin gold chain with a small round pendant. Sentimental value; lost around the market.', 'jewellery', 'gold', null, 3, 'Maninagar', 'Near the market', -0.0004, 0.0008, 1000);

  insert into public.lost_items (user_id, city_id, title, description, category, colour, brand, lost_date, lost_time,
                                 locality, landmark, latitude, longitude, reward_amount, is_demo)
  select v_user, v_city, d.title, d.descr, d.cat, d.colour, d.brand, current_date - d.days, time '18:30',
         d.loc, d.landmark, l.lat + d.dlat, l.lng + d.dlng, d.reward, true
  from _demo_lost d join public.localities l on l.city_id = v_city and l.name = d.loc;

  create temp table _demo_found (title text, descr text, cat text, colour text, brand text, days int, loc text, landmark text, dlat float, dlng float, custody text, cdet text, vq text) on commit drop;
  insert into _demo_found values
   ('[DEMO] Black backpack with red zips', 'Found a black backpack with red zipper pulls on a bench. Has a laptop compartment. Kept safely with me.', 'bags', 'black', 'Wildcraft', 2, 'Law Garden', 'Near the main gate', -0.0004, 0.0002, 'with_finder', null, 'What is attached to the main zipper?'),
   ('[DEMO] Green phone case with Samsung phone', 'Samsung phone in a green case found near the lake walking track. Screen locked.', 'mobile_phones', 'green', 'Samsung', 1, 'Vastrapur Lake', 'Near the entrance', 0.0003, 0.0004, 'with_security', 'Handed to the lake security desk', 'What is the lock-screen image?'),
   ('[DEMO] Brown wallet found on CG Road', 'Brown leather wallet found on the pavement outside a cafe. Handed to the mall security.', 'wallets', 'brown', null, 3, 'CG Road', 'Opposite the mall', 0.0002, -0.0003, 'with_institution', 'Mall security office, CG Road', 'Which brand logo is on the wallet?'),
   ('[DEMO] Honda car key with remote', 'Found a Honda car key with a black remote fob and a metal keychain near the BRTS stop.', 'keys', 'silver', 'Honda', 1, 'Satellite', 'BRTS stop', -0.0003, 0.0003, 'with_finder', null, 'What is on the keychain?'),
   ('[DEMO] Golden dog found wandering', 'Friendly golden retriever with a red collar found wandering near a garden. Being cared for temporarily.', 'pets', 'golden', null, 0, 'Bopal', 'Community garden', 0.0004, -0.0006, 'with_finder', null, 'What is the dog''s name?'),
   ('[DEMO] Dell laptop left in an auto', 'Silver Dell laptop in a grey sleeve left in an auto-rickshaw. Deposited at the police station.', 'laptops', 'silver', 'Dell', 4, 'Prahlad Nagar', 'Near the signal', -0.0003, 0.0005, 'with_authority', 'Prahlad Nagar police station', 'What sticker is on the lid?'),
   ('[DEMO] Black-frame spectacles', 'Pair of black-frame spectacles in a brown case found on the road.', 'accessories', 'black', null, 2, 'SG Highway', 'Near the flyover', 0.0005, 0.0002, 'with_finder', null, null),
   ('[DEMO] Wireless earphones case', 'White wireless earphone charging case found in a cafe.', 'electronics', 'white', null, 1, 'Naranpura', 'Near the crossroad', 0.0004, 0.0001, 'with_institution', 'Left with the cafe manager', null);

  insert into public.found_items (user_id, city_id, title, description, category, colour, brand, found_date, found_time,
                                  locality, landmark, latitude, longitude, custody_status, custody_details,
                                  verification_question, is_demo)
  select v_finder, v_city, d.title, d.descr, d.cat, d.colour, d.brand, current_date - d.days, time '19:15',
         d.loc, d.landmark, l.lat + d.dlat, l.lng + d.dlng, d.custody, d.cdet, d.vq, true
  from _demo_found d join public.localities l on l.city_id = v_city and l.name = d.loc;
end $$;
