-- =============================================================================
-- FindIt – 0002 reference data (categories, cities, localities)
-- This is NOT demo data: the app needs it to work. Locality coordinates are
-- approximate neighbourhood centres, used for locality search / geocoding
-- fallback and map centring only. Add more cities by inserting more rows.
-- =============================================================================

insert into public.item_categories (slug, label, label_hi, label_gu, icon, sort_order) values
  ('mobile_phones', 'Mobile phones', 'मोबाइल फ़ोन',   'મોબાઇલ ફોન',    'smartphone',  10),
  ('laptops',       'Laptops',       'लैपटॉप',         'લેપટોપ',        'laptop',      20),
  ('wallets',       'Wallets',       'बटुआ',           'પાકીટ',          'wallet',      30),
  ('bags',          'Bags',          'बैग',            'બેગ',            'backpack',    40),
  ('keys',          'Keys',          'चाबियाँ',        'ચાવીઓ',         'key-round',   50),
  ('jewellery',     'Jewellery',     'गहने',           'ઘરેણાં',         'gem',         60),
  ('documents',     'Documents',     'दस्तावेज़',      'દસ્તાવેજો',      'file-text',   70),
  ('electronics',   'Electronics',   'इलेक्ट्रॉनिक्स', 'ઇલેક્ટ્રોનિક્સ', 'headphones',  80),
  ('clothing',      'Clothing',      'कपड़े',          'કપડાં',          'shirt',       90),
  ('accessories',   'Accessories',   'एक्सेसरीज़',     'એક્સેસરીઝ',      'glasses',    100),
  ('pets',          'Pets',          'पालतू जानवर',    'પાળતુ પ્રાણી',    'paw-print',  110),
  ('other',         'Other',         'अन्य',           'અન્ય',           'package',    999)
on conflict (slug) do update
  set label = excluded.label, label_hi = excluded.label_hi, label_gu = excluded.label_gu,
      icon = excluded.icon, sort_order = excluded.sort_order;

insert into public.cities (slug, name, state, country, center_lat, center_lng, default_zoom) values
  ('ahmedabad', 'Ahmedabad', 'Gujarat', 'India', 23.0225, 72.5714, 12)
on conflict (slug) do nothing;

insert into public.localities (city_id, name, lat, lng, kind)
select c.id, v.name, v.lat, v.lng, v.kind
from public.cities c
join (values
  -- neighbourhoods
  ('Navrangpura',      23.0366, 72.5605, 'locality'),
  ('Satellite',        23.0270, 72.5290, 'locality'),
  ('Vastrapur',        23.0370, 72.5300, 'locality'),
  ('SG Highway',       23.0390, 72.5080, 'locality'),
  ('Maninagar',        22.9960, 72.6040, 'locality'),
  ('Bopal',            23.0330, 72.4650, 'locality'),
  ('Thaltej',          23.0570, 72.5000, 'locality'),
  ('Prahlad Nagar',    23.0120, 72.5090, 'locality'),
  ('Sabarmati',        23.0750, 72.5850, 'locality'),
  ('Chandkheda',       23.1050, 72.5850, 'locality'),
  ('Naranpura',        23.0560, 72.5550, 'locality'),
  ('Ellisbridge',      23.0230, 72.5660, 'locality'),
  ('Paldi',            23.0120, 72.5600, 'locality'),
  ('Ambawadi',         23.0200, 72.5560, 'locality'),
  ('Ghatlodia',        23.0750, 72.5400, 'locality'),
  ('Gota',             23.1000, 72.5450, 'locality'),
  ('Memnagar',         23.0520, 72.5400, 'locality'),
  ('Gurukul',          23.0430, 72.5330, 'locality'),
  ('Bodakdev',         23.0380, 72.5100, 'locality'),
  ('Ranip',            23.0900, 72.5700, 'locality'),
  ('Naroda',           23.0700, 72.6550, 'locality'),
  ('Vastral',          23.0000, 72.6750, 'locality'),
  ('Isanpur',          22.9750, 72.6000, 'locality'),
  ('Kalupur',          23.0270, 72.6010, 'locality'),
  ('Ashram Road',      23.0440, 72.5700, 'locality'),
  ('CG Road',          23.0330, 72.5570, 'locality'),
  ('Law Garden',       23.0290, 72.5560, 'locality'),
  ('Shilaj',           23.0500, 72.4650, 'locality'),
  ('South Bopal',      23.0100, 72.4650, 'locality'),
  ('Ghuma',            23.0400, 72.4800, 'locality'),
  ('Jodhpur',          23.0260, 72.5150, 'locality'),
  ('Sarkhej',          22.9900, 72.5000, 'locality'),
  ('Makarba',          22.9990, 72.5100, 'locality'),
  ('Vejalpur',         23.0000, 72.5300, 'locality'),
  ('Juhapura',         22.9930, 72.5300, 'locality'),
  ('Usmanpura',        23.0450, 72.5600, 'locality'),
  ('Shahibaug',        23.0550, 72.5900, 'locality'),
  ('Asarwa',           23.0500, 72.6000, 'locality'),
  ('Odhav',            23.0300, 72.6700, 'locality'),
  ('Nikol',            23.0400, 72.6700, 'locality'),
  ('Vatva',            22.9650, 72.6500, 'locality'),
  ('Sola',             23.0750, 72.5200, 'locality'),
  ('Gandhinagar',      23.2156, 72.6369, 'locality'),
  -- landmarks / transit / campuses
  ('Sabarmati Ashram',            23.0607, 72.5802, 'landmark'),
  ('Kankaria Lake',               23.0063, 72.6013, 'landmark'),
  ('Sabarmati Riverfront',        23.0310, 72.5700, 'landmark'),
  ('Vastrapur Lake',              23.0378, 72.5300, 'landmark'),
  ('Lal Darwaja',                 23.0250, 72.5870, 'landmark'),
  ('Manek Chowk',                 23.0240, 72.5870, 'landmark'),
  ('Science City',                23.0750, 72.4900, 'landmark'),
  ('Sarkhej Roza',                22.9780, 72.5030, 'landmark'),
  ('Kalupur Railway Station',     23.0270, 72.6010, 'transit'),
  ('SVPI Airport',                23.0770, 72.6340, 'transit'),
  ('Gujarat University',          23.0350, 72.5450, 'campus'),
  ('IIM Ahmedabad',               23.0305, 72.5320, 'campus'),
  ('CEPT University',             23.0370, 72.5460, 'campus')
) as v(name, lat, lng, kind) on true
where c.slug = 'ahmedabad'
on conflict (city_id, name) do nothing;
