-- seed.sql — sample data for Phnom Penh. Run after all migrations.
-- Cafés are created unclaimed (owner_id null); claim them from the owner dashboard.
-- Note: PostGIS st_makepoint takes (longitude, latitude).

insert into cafe (name, address, geo, status, city, category) values
  ('Brown Roastery — BKK1',    'St. 57, Boeung Keng Kang 1',      st_setsrid(st_makepoint(104.9228, 11.5528), 4326), 'active', 'Phnom Penh', 'roastery'),
  ('Feel Good Coffee Roasters','St. 136, Daun Penh',              st_setsrid(st_makepoint(104.9296, 11.5689), 4326), 'active', 'Phnom Penh', 'roastery'),
  ('Lot 369 Café',             'St. 454, Toul Tom Poung',         st_setsrid(st_makepoint(104.9145, 11.5396), 4326), 'active', 'Phnom Penh', 'brunch'),
  ('Kafé Nômad',               'Bassac Lane, St. 308, Chamkarmon',st_setsrid(st_makepoint(104.9278, 11.5546), 4326), 'active', 'Phnom Penh', 'specialty'),
  ('Sora Slow Bar',            'St. 240, Chaktomuk',              st_setsrid(st_makepoint(104.9284, 11.5594), 4326), 'active', 'Phnom Penh', 'slow-bar'),
  ('Matcha Haus PP',           'St. 310, Boeung Keng Kang 1',     st_setsrid(st_makepoint(104.9206, 11.5498), 4326), 'active', 'Phnom Penh', 'matcha');

insert into reward (cafe_id, kind, label, value, active)
select id, 'discount', '15% off single-origin pour-over', '15% OFF', true
from cafe where name = 'Brown Roastery — BKK1';

insert into reward_secret (reward_id, code)
select id, 'ROAST15' from reward where label = '15% off single-origin pour-over';

insert into reward (cafe_id, kind, label, value, active)
select id, 'free_item', 'Free cold brew size upgrade', 'FREE UPGRADE', true
from cafe where name = 'Sora Slow Bar';

insert into reward_secret (reward_id, code)
select id, 'SORAUP' from reward where label = 'Free cold brew size upgrade';

insert into quest (cafe_id, title, description, type, target, xp_reward, category, reward_id) values
  (null, 'District Explorer', 'Visit 3 cafés across Phnom Penh this week',          'count',    3, 100, null, null),
  (null, 'Roastery Run',      'Check in at a Phnom Penh café that roasts its own beans', 'category', 1,  60, 'roastery',
    (select id from reward where label = '15% off single-origin pour-over' limit 1)),
  (null, 'Regular',           'Check in 3 days in a row',                           'streak',   3, 150, null, null),
  (null, 'Slow Pour Seeker',  'Check in at a hand-brew slow bar',                   'category', 1,  75, 'slow-bar',
    (select id from reward where label = 'Free cold brew size upgrade' limit 1));
