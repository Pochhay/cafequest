-- GENERATED FILE - do not edit. Regenerate with scripts/build-all-in-one.ps1

-- All migrations in order, followed by seed data.



-- ============ 0001_init.sql ============

-- 0001_init.sql — CaféQuest MVP schema
-- Mirrors ../../cafehunt/wiki/architecture/Data Model.md
-- Postgres + PostGIS. Run in the Supabase SQL editor or via `supabase db push`.

create extension if not exists postgis;

-- ---------- Enums ----------
create type role as enum ('explorer', 'owner', 'admin');
create type cafe_status as enum ('pending', 'active');
create type quest_type as enum ('count', 'category', 'streak', 'owner_offer');
create type user_quest_status as enum ('active', 'completed', 'expired');
create type check_in_method as enum ('qr', 'gps');
create type reward_kind as enum ('badge', 'discount', 'free_item', 'secret_menu');

-- ---------- Tables ----------
-- profile is 1:1 with auth.users
create table profile (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         role not null default 'explorer',
  display_name text,
  xp           int not null default 0,
  level        int not null default 1,
  rank         text not null default 'Bean Novice',
  city         text,
  created_at   timestamptz not null default now()
);

create table cafe (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references profile (id) on delete set null,
  name       text not null,
  address    text,
  geo        geography(point, 4326),
  qr_secret  text not null default encode(gen_random_bytes(16), 'hex'),
  status     cafe_status not null default 'pending',
  city       text,
  created_at timestamptz not null default now()
);
create index cafe_geo_idx on cafe using gist (geo);
create index cafe_city_idx on cafe (city);

create table reward (
  id      uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references cafe (id) on delete cascade,
  kind    reward_kind not null,
  label   text not null,
  code    text,
  value   text,
  active  boolean not null default true
);

create table quest (
  id          uuid primary key default gen_random_uuid(),
  cafe_id     uuid references cafe (id) on delete cascade,   -- null = platform quest
  title       text not null,
  description text,
  type        quest_type not null,
  target      int not null default 1,
  xp_reward   int not null default 50,
  reward_id   uuid references reward (id) on delete set null,
  active      boolean not null default true,
  starts_at   timestamptz,
  ends_at     timestamptz
);

create table user_quest (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profile (id) on delete cascade,
  quest_id     uuid not null references quest (id) on delete cascade,
  progress     int not null default 0,
  status       user_quest_status not null default 'active',
  completed_at timestamptz,
  unique (user_id, quest_id)
);

create table check_in (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profile (id) on delete cascade,
  cafe_id    uuid not null references cafe (id) on delete cascade,
  method     check_in_method not null,
  lat        double precision,
  lng        double precision,
  verified   boolean not null default false,
  created_at timestamptz not null default now()
);
-- anti-fraud: at most one check-in per user/café/day
-- timestamptz::date is timezone-dependent, so not allowed in an index; pin to UTC.
create unique index check_in_daily_idx on check_in (user_id, cafe_id, ((created_at at time zone 'utc')::date));

create table user_reward (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profile (id) on delete cascade,
  reward_id  uuid not null references reward (id) on delete cascade,
  redeemed   boolean not null default false,
  granted_at timestamptz not null default now()
);

-- ---------- New auth user -> profile ----------
create function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profile (id, display_name) values (new.id, new.email);
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- Server-verified check-in + XP award ----------
-- Client never writes XP. This RPC validates presence, then awards XP atomically.
create function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user  uuid := auth.uid();
  v_cafe  cafe%rowtype;
  v_first boolean;
  v_xp    int;
  v_id    uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    if p_qr_token is null or p_qr_token <> v_cafe.qr_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object('checkInId', v_id, 'xpAwarded', v_xp);
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;

-- ---------- Row-Level Security ----------
alter table profile      enable row level security;
alter table cafe         enable row level security;
alter table quest        enable row level security;
alter table reward       enable row level security;
alter table user_quest   enable row level security;
alter table check_in     enable row level security;
alter table user_reward  enable row level security;

create policy "profiles readable"   on profile for select using (true);
create policy "update own profile"  on profile for update using (auth.uid() = id);

create policy "active cafes readable" on cafe for select using (status = 'active' or owner_id = auth.uid());
create policy "owner manages cafe"    on cafe for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "active quests readable" on quest for select using (active = true);
create policy "owner manages quests"   on quest for all
  using (exists (select 1 from cafe c where c.id = quest.cafe_id and c.owner_id = auth.uid()))
  with check (exists (select 1 from cafe c where c.id = quest.cafe_id and c.owner_id = auth.uid()));

create policy "rewards readable" on reward for select using (active = true);

create policy "own user_quest" on user_quest for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own check_ins readable" on check_in for select using (user_id = auth.uid());
-- check_in INSERTs only happen via record_check_in() (security definer) — no direct insert policy.

create policy "own rewards readable" on user_reward for select using (user_id = auth.uid());

-- NOTE: level/rank are computed from xp in @cafequest/domain for display.
-- Optionally add a trigger to sync profile.level/profile.rank on xp change.


-- ============ 0002_quest_progress.sql ============

-- 0002_quest_progress.sql — quest progression + level/rank sync
--
-- 1. record_check_in now advances the caller's active quests and awards quest XP
--    + rewards on completion (server-authoritative, same as base check-in XP).
-- 2. profile.level / profile.rank are kept in sync with xp by trigger, mirroring
--    the curve in packages/domain (xpForLevel = 100 * (level-1)^1.5).
-- 3. user_quest RLS tightened: clients may enroll (insert a fresh row) and read
--    their own rows, but progress/status updates happen only server-side.

-- ---------- Level / rank sync ----------
-- Mirrors levelFromXp() in @cafequest/domain. Keep the two in sync.
create function level_from_xp(p_xp int)
returns int language plpgsql immutable as $$
declare
  v_level int := 1;
begin
  while p_xp >= floor(100 * power(v_level, 1.5)) loop
    v_level := v_level + 1;
  end loop;
  return v_level;
end; $$;

-- Mirrors RANKS in @cafequest/domain. Keep the two in sync.
create function rank_for_level(p_level int)
returns text language sql immutable as $$
  select case
    when p_level >= 20 then 'Café Connoisseur'
    when p_level >= 10 then 'Brew Hunter'
    when p_level >= 5  then 'Café Regular'
    else 'Bean Novice'
  end;
$$;

create function sync_profile_level()
returns trigger language plpgsql as $$
begin
  new.level := level_from_xp(new.xp);
  new.rank  := rank_for_level(new.level);
  return new;
end; $$;

create trigger profile_level_sync
  before insert or update of xp on profile
  for each row execute function sync_profile_level();

-- ---------- Tighten user_quest RLS ----------
-- Enrollment is client-driven; progression is server-only (record_check_in).
drop policy "own user_quest" on user_quest;

create policy "own user_quest readable" on user_quest
  for select using (user_id = auth.uid());

create policy "enroll in quest" on user_quest
  for insert with check (
    user_id = auth.uid()
    and progress = 0
    and status = 'active'
    and exists (
      select 1 from quest q
      where q.id = quest_id
        and q.active
        and (q.starts_at is null or q.starts_at <= now())
        and (q.ends_at   is null or q.ends_at   >= now())
    )
  );

-- ---------- Check-in v2: advance quests ----------
-- Same contract as v1 plus quest progression. Returns:
--   { checkInId, xpAwarded, questsCompleted: [{ questId, title, xpReward }] }
-- xpAwarded includes base check-in XP + any completed-quest XP.
create or replace function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user      uuid := auth.uid();
  v_cafe      cafe%rowtype;
  v_first     boolean;
  v_xp        int;
  v_id        uuid;
  v_uq        record;
  v_completed json[] := '{}';
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    if p_qr_token is null or p_qr_token <> v_cafe.qr_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  -- Advance the caller's active quests that match this café.
  -- MVP: count + owner_offer types progress one step per verified check-in
  -- (the daily-unique check_in index from 0001 already prevents same-café grinding within a day).
  -- category / streak progression lands later.
  for v_uq in
    select uq.id, uq.progress, q.id as quest_id, q.title, q.target, q.xp_reward, q.reward_id
    from user_quest uq
    join quest q on q.id = uq.quest_id
    where uq.user_id = v_user
      and uq.status = 'active'
      and q.active
      and q.type in ('count', 'owner_offer')
      and (q.cafe_id is null or q.cafe_id = p_cafe_id)
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
    for update of uq
  loop
    if v_uq.progress + 1 >= v_uq.target then
      update user_quest
      set progress = progress + 1, status = 'completed', completed_at = now()
      where id = v_uq.id;

      v_xp := v_xp + v_uq.xp_reward;
      v_completed := v_completed || json_build_object(
        'questId', v_uq.quest_id, 'title', v_uq.title, 'xpReward', v_uq.xp_reward
      );

      if v_uq.reward_id is not null then
        insert into user_reward (user_id, reward_id) values (v_user, v_uq.reward_id);
      end if;
    else
      update user_quest set progress = progress + 1 where id = v_uq.id;
    end if;
  end loop;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object(
    'checkInId', v_id,
    'xpAwarded', v_xp,
    'questsCompleted', array_to_json(v_completed)
  );
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;

-- Backfill level/rank for any existing profiles.
update profile set xp = xp;


-- ============ 0003_claim_cafe.sql ============

-- 0003_claim_cafe.sql — café claiming for the owner dashboard (MVP flow)
--
-- Any signed-in user may claim an *unclaimed* café; claiming promotes them to
-- the owner role. Real ownership verification (documents, phone, admin review)
-- is deferred — cafés start as 'pending' until an admin activates them, which
-- is the manual safety valve for bogus claims.

create function claim_cafe(p_cafe_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_name text;
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  update cafe
  set owner_id = v_user
  where id = p_cafe_id and owner_id is null
  returning name into v_name;

  if not found then
    raise exception 'cafe not found or already claimed';
  end if;

  update profile set role = 'owner' where id = v_user and role = 'explorer';

  return json_build_object('cafeId', p_cafe_id, 'name', v_name);
end; $$;


-- ============ 0004_cafe_secret.sql ============

-- 0004_cafe_secret.sql — move qr_secret out of the publicly-readable cafe table
--
-- cafe rows are select-able by everyone (that's the point of the map/list), so
-- keeping qr_secret as a column leaked every café's check-in token to any client
-- doing select('*') — letting explorers forge QR check-ins without visiting.
-- The secret moves to cafe_secret with owner-only RLS; the record_check_in RPC
-- (security definer) still reads it server-side.

create table cafe_secret (
  cafe_id   uuid primary key references cafe (id) on delete cascade,
  qr_secret text not null default encode(gen_random_bytes(16), 'hex')
);

alter table cafe_secret enable row level security;

create policy "owner reads cafe secret" on cafe_secret
  for select using (
    exists (select 1 from cafe c where c.id = cafe_id and c.owner_id = auth.uid())
  );

-- Carry over existing secrets, then drop the leaky column.
insert into cafe_secret (cafe_id, qr_secret)
select id, qr_secret from cafe;

alter table cafe drop column qr_secret;

-- Every new café gets a secret automatically.
create function handle_new_cafe()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into cafe_secret (cafe_id) values (new.id);
  return new;
end; $$;

create trigger on_cafe_created
  after insert on cafe
  for each row execute function handle_new_cafe();

-- record_check_in v3: QR token now checked against cafe_secret.
create or replace function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user      uuid := auth.uid();
  v_cafe      cafe%rowtype;
  v_secret    text;
  v_first     boolean;
  v_xp        int;
  v_id        uuid;
  v_uq        record;
  v_completed json[] := '{}';
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    select qr_secret into v_secret from cafe_secret where cafe_id = p_cafe_id;
    if p_qr_token is null or v_secret is null or p_qr_token <> v_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  -- Advance the caller's active quests that match this café (see 0002).
  for v_uq in
    select uq.id, uq.progress, q.id as quest_id, q.title, q.target, q.xp_reward, q.reward_id
    from user_quest uq
    join quest q on q.id = uq.quest_id
    where uq.user_id = v_user
      and uq.status = 'active'
      and q.active
      and q.type in ('count', 'owner_offer')
      and (q.cafe_id is null or q.cafe_id = p_cafe_id)
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
    for update of uq
  loop
    if v_uq.progress + 1 >= v_uq.target then
      update user_quest
      set progress = progress + 1, status = 'completed', completed_at = now()
      where id = v_uq.id;

      v_xp := v_xp + v_uq.xp_reward;
      v_completed := v_completed || json_build_object(
        'questId', v_uq.quest_id, 'title', v_uq.title, 'xpReward', v_uq.xp_reward
      );

      if v_uq.reward_id is not null then
        insert into user_reward (user_id, reward_id) values (v_user, v_uq.reward_id);
      end if;
    else
      update user_quest set progress = progress + 1 where id = v_uq.id;
    end if;
  end loop;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object(
    'checkInId', v_id,
    'xpAwarded', v_xp,
    'questsCompleted', array_to_json(v_completed)
  );
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;


-- ============ 0005_categories_geo.sql ============

-- 0005_categories_geo.sql — café categories, lng/lat exposure, category + streak quests
--
-- 1. cafe.lng / cafe.lat: generated columns from geo, so PostgREST clients get
--    plain coordinates (the Cafe TS type already declares them; map view needs them).
-- 2. cafe.category: free-form tag ('roastery', 'specialty', ...) used by category quests.
-- 3. quest.category: which café category a 'category'-type quest counts.
-- 4. record_check_in v4: progresses category quests (café category match) and
--    streak quests (consecutive days with at least one check-in anywhere).

alter table cafe add column category text;
alter table cafe add column lng double precision generated always as (st_x(geo::geometry)) stored;
alter table cafe add column lat double precision generated always as (st_y(geo::geometry)) stored;

alter table quest add column category text;

-- record_check_in v4.
create or replace function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user        uuid := auth.uid();
  v_cafe        cafe%rowtype;
  v_secret      text;
  v_first       boolean;
  v_first_today boolean;
  v_had_yday    boolean;
  v_xp          int;
  v_id          uuid;
  v_uq          record;
  v_new_progress int;
  v_completed   json[] := '{}';
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    select qr_secret into v_secret from cafe_secret where cafe_id = p_cafe_id;
    if p_qr_token is null or v_secret is null or p_qr_token <> v_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  -- Streak bookkeeping: capture *before* inserting today's check-in.
  v_first_today := not exists
    (select 1 from check_in where user_id = v_user and created_at::date = current_date);
  v_had_yday := exists
    (select 1 from check_in where user_id = v_user and created_at::date = current_date - 1);

  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  -- Advance the caller's active quests that match this check-in.
  --   count / owner_offer: +1 per verified check-in at a matching café (see 0002).
  --   category:            +1 when the café's category matches the quest's.
  --   streak:              progress = consecutive-day count; only the first
  --                        check-in of the day moves it (continue or reset to 1).
  for v_uq in
    select uq.id, uq.progress, q.id as quest_id, q.title, q.type, q.target,
           q.xp_reward, q.reward_id
    from user_quest uq
    join quest q on q.id = uq.quest_id
    where uq.user_id = v_user
      and uq.status = 'active'
      and q.active
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
      and (
        (q.type in ('count', 'owner_offer') and (q.cafe_id is null or q.cafe_id = p_cafe_id))
        or (q.type = 'category' and q.category is not null and q.category = v_cafe.category)
        or (q.type = 'streak' and v_first_today)
      )
    for update of uq
  loop
    if v_uq.type = 'streak' then
      v_new_progress := case when v_had_yday then v_uq.progress + 1 else 1 end;
    else
      v_new_progress := v_uq.progress + 1;
    end if;

    if v_new_progress >= v_uq.target then
      update user_quest
      set progress = v_new_progress, status = 'completed', completed_at = now()
      where id = v_uq.id;

      v_xp := v_xp + v_uq.xp_reward;
      v_completed := v_completed || json_build_object(
        'questId', v_uq.quest_id, 'title', v_uq.title, 'xpReward', v_uq.xp_reward
      );

      if v_uq.reward_id is not null then
        insert into user_reward (user_id, reward_id) values (v_user, v_uq.reward_id);
      end if;
    else
      update user_quest set progress = v_new_progress where id = v_uq.id;
    end if;
  end loop;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object(
    'checkInId', v_id,
    'xpAwarded', v_xp,
    'questsCompleted', array_to_json(v_completed)
  );
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;


-- ============ 0006_grants.sql ============

-- 0006_grants.sql — role-level grants for the Data API
--
-- Newer Supabase projects no longer auto-grant table privileges to the API
-- roles, so every REST request failed with 42501 "permission denied" before
-- RLS was even consulted. These grants open the role-level gate; the RLS
-- policies from 0001/0002/0004 still decide which rows are visible.

grant usage on schema public to anon, authenticated;

-- Signed-out browsing is read-only; RLS filters to active cafés/quests etc.
grant select on profile, cafe, quest, reward to anon;

-- Signed-in users read everything the policies allow, and write only where the
-- app actually needs client writes. Narrowed by 0008 — see that migration for
-- why table-wide UPDATE on profile was a privilege-escalation hole.
grant select on profile, cafe, quest, reward, user_quest, check_in, user_reward
  to authenticated;
grant update (display_name, city) on profile to authenticated;
grant insert, update, delete on cafe, quest to authenticated;  -- owner-scoped by RLS
grant insert on user_quest to authenticated;                   -- enrolment only

-- cafe_secret stays off anon entirely; owner-only RLS gates authenticated reads.
grant select on cafe_secret to authenticated;

-- Deliberately NO `alter default privileges` here. Postgres does not enable RLS
-- on new tables, so a blanket default grant would silently publish the next
-- table someone adds until they remembered to turn RLS on. New tables get their
-- grants explicitly, in the migration that creates them.


-- ============ 0007_harden_functions.sql ============

-- 0007_harden_functions.sql — fixes for Supabase security advisors
--
-- 1. level_from_xp / rank_for_level / sync_profile_level had a mutable
--    search_path (advisor 0011): a caller could shadow objects they reference.
-- 2. Postgres grants EXECUTE to PUBLIC on every new function, so all our
--    RPCs — including trigger-only functions — were callable by anon via
--    /rest/v1/rpc/* (advisors 0028/0029). Lock execution down to the roles
--    that actually need it.
-- 3. PostGIS internals (spatial_ref_sys, st_estimatedextent) picked up API
--    access from 0006's blanket grants; they don't belong in the API.

alter function level_from_xp(int) set search_path = public;
alter function rank_for_level(int) set search_path = public;
alter function sync_profile_level() set search_path = public;

-- Trigger-only functions: never callable over the API.
revoke execute on function handle_new_user() from public, anon, authenticated;
revoke execute on function handle_new_cafe() from public, anon, authenticated;

-- App RPCs: signed-in users only (both raise for a null auth.uid() anyway).
revoke execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  from public, anon;
grant execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  to authenticated;

revoke execute on function claim_cafe(uuid) from public, anon;
grant execute on function claim_cafe(uuid) to authenticated;

-- PostGIS internals off the Data API. Wrapped: these objects are owned by the
-- extension and a managed project may refuse — that must not sink the migration.
do $$ begin
  revoke select on table spatial_ref_sys from anon, authenticated;
exception when others then
  raise notice 'spatial_ref_sys revoke skipped: %', sqlerrm;
end $$;

do $$ begin
  revoke execute on function st_estimatedextent(text, text) from public, anon, authenticated;
  revoke execute on function st_estimatedextent(text, text, text) from public, anon, authenticated;
  revoke execute on function st_estimatedextent(text, text, text, boolean) from public, anon, authenticated;
exception when others then
  raise notice 'st_estimatedextent revoke skipped: %', sqlerrm;
end $$;


-- ============ 0008_profile_column_grants.sql ============

-- 0008_profile_column_grants.sql — stop clients writing their own xp/level/rank/role
--
-- 0006 granted table-wide UPDATE on profile to `authenticated`, and the
-- "update own profile" policy from 0001 only constrains *which row* you may
-- touch (auth.uid() = id), not which columns. Together those let any signed-in
-- user PATCH /rest/v1/profile?id=eq.<self> with {"xp": 999999} — the
-- sync_profile_level trigger then recomputes level/rank from the forged value —
-- or with {"role": "admin"} to escalate privileges. Both break the project rule
-- that XP is server-authoritative (only record_check_in may award it).
--
-- Fix: column-level grants. display_name and city are the only fields a person
-- edits about themselves; xp/level/rank stay writable solely by the security
-- definer RPC (which runs as owner and bypasses these grants), and role stays
-- writable solely by claim_cafe.

revoke update on profile from authenticated;
grant update (display_name, city) on profile to authenticated;

-- The same reasoning applies to check_in and user_quest: RLS currently has no
-- INSERT/UPDATE/DELETE policy for either, so writes are already denied — but the
-- table-wide grants mean the day someone adds a convenience `for all` policy,
-- clients could forge check-ins and quest progress. Keep the grants matched to
-- what the app actually does: enrolment inserts only, everything else server-side.
revoke insert, update, delete on check_in from authenticated;
revoke update, delete on user_quest from authenticated;
revoke insert, update, delete on user_reward from authenticated;


-- ============ 0009_drop_default_privileges.sql ============

-- 0009_drop_default_privileges.sql — undo 0006's blanket default privileges
--
-- 0006 originally ran `alter default privileges in schema public grant ... to
-- anon/authenticated`, which hands every future table API access at creation
-- time. Postgres does not enable RLS on new tables, so the next table anyone
-- adds would be readable through the Data API until someone remembered to turn
-- RLS on — the same class of hole the rls_disabled_in_public advisor reports.
-- 0006 no longer contains those statements; this migration removes them from
-- databases that already ran the original version.

alter default privileges in schema public revoke select on tables from anon;
alter default privileges in schema public
  revoke select, insert, update, delete on tables from authenticated;


-- ============ 0010_streak_utc.sql ============

-- 0010_streak_utc.sql — one definition of "a day"
--
-- The daily-unique check-in index (0001) keys on (created_at at time zone 'utc')::date,
-- but record_check_in's streak bookkeeping (0005) used created_at::date and
-- current_date, which resolve against the *session* TimeZone. Under Supabase's
-- default UTC the two agree; set the database or role timezone to anything else
-- and they diverge — an evening check-in could count as tomorrow for the streak
-- while still tripping today's unique index, so the streak silently stops
-- advancing. Pin the streak math to UTC so both rules mean the same day.

create or replace function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user        uuid := auth.uid();
  v_cafe        cafe%rowtype;
  v_secret      text;
  v_today       date := (now() at time zone 'utc')::date;
  v_first       boolean;
  v_first_today boolean;
  v_had_yday    boolean;
  v_xp          int;
  v_id          uuid;
  v_uq          record;
  v_new_progress int;
  v_completed   json[] := '{}';
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    select qr_secret into v_secret from cafe_secret where cafe_id = p_cafe_id;
    if p_qr_token is null or v_secret is null or p_qr_token <> v_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  -- Streak bookkeeping: capture *before* inserting today's check-in. UTC days,
  -- matching check_in_daily_idx.
  v_first_today := not exists (
    select 1 from check_in
    where user_id = v_user and (created_at at time zone 'utc')::date = v_today
  );
  v_had_yday := exists (
    select 1 from check_in
    where user_id = v_user and (created_at at time zone 'utc')::date = v_today - 1
  );

  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  -- Advance the caller's active quests that match this check-in.
  --   count / owner_offer: +1 per verified check-in at a matching café (see 0002).
  --   category:            +1 when the café's category matches the quest's.
  --   streak:              progress = consecutive-day count; only the first
  --                        check-in of the day moves it (continue or reset to 1).
  for v_uq in
    select uq.id, uq.progress, q.id as quest_id, q.title, q.type, q.target,
           q.xp_reward, q.reward_id
    from user_quest uq
    join quest q on q.id = uq.quest_id
    where uq.user_id = v_user
      and uq.status = 'active'
      and q.active
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
      and (
        (q.type in ('count', 'owner_offer') and (q.cafe_id is null or q.cafe_id = p_cafe_id))
        or (q.type = 'category' and q.category is not null and q.category = v_cafe.category)
        or (q.type = 'streak' and v_first_today)
      )
    for update of uq
  loop
    if v_uq.type = 'streak' then
      v_new_progress := case when v_had_yday then v_uq.progress + 1 else 1 end;
    else
      v_new_progress := v_uq.progress + 1;
    end if;

    if v_new_progress >= v_uq.target then
      update user_quest
      set progress = v_new_progress, status = 'completed', completed_at = now()
      where id = v_uq.id;

      v_xp := v_xp + v_uq.xp_reward;
      v_completed := v_completed || json_build_object(
        'questId', v_uq.quest_id, 'title', v_uq.title, 'xpReward', v_uq.xp_reward
      );

      if v_uq.reward_id is not null then
        insert into user_reward (user_id, reward_id) values (v_user, v_uq.reward_id);
      end if;
    else
      update user_quest set progress = v_new_progress where id = v_uq.id;
    end if;
  end loop;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object(
    'checkInId', v_id,
    'xpAwarded', v_xp,
    'questsCompleted', array_to_json(v_completed)
  );
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;

-- 0007 revoked API execute on this function; create or replace resets grants
-- to the default (PUBLIC), so re-apply the lockdown.
revoke execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  from public, anon;
grant execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  to authenticated;


-- ============ 0011_profile_defaults.sql ============

-- 0011_profile_defaults.sql — safe default display_name + launch city
--
-- 0001's handle_new_user() copied raw auth.users.email into profile.display_name
-- and left profile.city NULL. Because /leaderboard is publicly readable and
-- filters by city:
--   1. New explorers never appeared on the leaderboard until city was set.
--   2. Once city was set, their raw email address leaked publicly.
--
-- Fix: prefer raw_user_meta_data.display_name, falling back to the email local
-- part (never the full email). Default city to raw_user_meta_data.city or
-- 'Phnom Penh'. Backfill existing profiles to match.

create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_display text := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Explorer'
  );
  v_city text := coalesce(
    nullif(trim(new.raw_user_meta_data->>'city'), ''),
    'Phnom Penh'
  );
begin
  insert into profile (id, display_name, city) values (new.id, v_display, v_city);
  return new;
end; $$;

-- create or replace resets function EXECUTE grants to PUBLIC; re-apply 0007's
-- trigger-only lockdown so handle_new_user() is never callable over the API.
revoke execute on function handle_new_user() from public, anon, authenticated;

-- Backfill existing profiles: move NULL/DemoCity to Phnom Penh and strip emails.
update profile
set city = 'Phnom Penh'
where city is null or city = 'DemoCity';

update profile
set display_name = split_part(display_name, '@', 1)
where display_name like '%@%';


-- ============ 0012_rewards_and_owner_analytics.sql ============

-- 0012_rewards_and_owner_analytics.sql — secure reward codes, redemption RPC,
-- owner analytics RPC, and record_check_in v5 returning granted rewards.
--
-- Security model mirrors 0004_cafe_secret.sql:
--   `reward` rows are readable by everyone (so quest cards can advertise perks),
--   so promo codes move to `reward_secret`, visible ONLY to the café owner and
--   explorers who have actually unlocked that reward in `user_reward`.

-- ---------- reward_secret (owner + earned explorers only) ----------
create table reward_secret (
  reward_id uuid primary key references reward (id) on delete cascade,
  code      text not null
);

alter table reward_secret enable row level security;

insert into reward_secret (reward_id, code)
select id, code from reward where code is not null and trim(code) <> '';

alter table reward drop column if exists code;

create policy "owner manages reward secret" on reward_secret
  for all
  using (
    exists (
      select 1 from reward r
      join cafe c on c.id = r.cafe_id
      where r.id = reward_secret.reward_id and c.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from reward r
      join cafe c on c.id = r.cafe_id
      where r.id = reward_secret.reward_id and c.owner_id = auth.uid()
    )
  );

create policy "earned user reads reward secret" on reward_secret
  for select
  using (
    exists (
      select 1 from user_reward ur
      where ur.reward_id = reward_secret.reward_id and ur.user_id = auth.uid()
    )
  );

grant select, insert, update, delete on reward_secret to authenticated;

-- ---------- Owner CRUD on reward ----------
create policy "owner manages rewards" on reward
  for all
  using (exists (select 1 from cafe c where c.id = reward.cafe_id and c.owner_id = auth.uid()))
  with check (exists (select 1 from cafe c where c.id = reward.cafe_id and c.owner_id = auth.uid()));

grant insert, update, delete on reward to authenticated;

-- ---------- Redemption timestamp ----------
alter table user_reward add column if not exists redeemed_at timestamptz;

-- ---------- RPC: redeem_user_reward ----------
create or replace function redeem_user_reward(p_user_reward_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_id   uuid;
  v_at   timestamptz;
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  update user_reward
  set redeemed = true, redeemed_at = now()
  where id = p_user_reward_id and user_id = v_user and redeemed = false
  returning id, redeemed_at into v_id, v_at;

  if not found then
    if exists (select 1 from user_reward where id = p_user_reward_id and user_id = v_user) then
      raise exception 'reward already redeemed';
    end if;
    raise exception 'reward not found';
  end if;

  return json_build_object('userRewardId', v_id, 'redeemedAt', v_at);
end; $$;

revoke execute on function redeem_user_reward(uuid) from public, anon;
grant execute on function redeem_user_reward(uuid) to authenticated;

-- ---------- RPC: get_my_cafe_stats ----------
-- Returns per-café check-in metrics strictly scoped to cafés owned by auth.uid().
-- Never exposes raw emails or check-in GPS coordinates.
create or replace function get_my_cafe_stats()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  return coalesce((
    select json_agg(row_data)
    from (
      select json_build_object(
        'cafeId', c.id,
        'totalCheckIns', (
          select count(*)::int from check_in ci where ci.cafe_id = c.id
        ),
        'checkIns7d', (
          select count(*)::int from check_in ci
          where ci.cafe_id = c.id and ci.created_at >= now() - interval '7 days'
        ),
        'uniqueVisitors', (
          select count(distinct ci.user_id)::int from check_in ci where ci.cafe_id = c.id
        ),
        'qrCheckIns', (
          select count(*)::int from check_in ci
          where ci.cafe_id = c.id and ci.method = 'qr'
        ),
        'gpsCheckIns', (
          select count(*)::int from check_in ci
          where ci.cafe_id = c.id and ci.method = 'gps'
        ),
        'recentCheckIns', coalesce((
          select json_agg(r_row)
          from (
            select json_build_object(
              'id', ci.id,
              'displayName', coalesce(
                nullif(split_part(coalesce(p.display_name, ''), '@', 1), ''),
                'Explorer'
              ),
              'method', ci.method,
              'createdAt', ci.created_at
            ) as r_row
            from check_in ci
            left join profile p on p.id = ci.user_id
            where ci.cafe_id = c.id
            order by ci.created_at desc
            limit 5
          ) recent
        ), '[]'::json)
      ) as row_data
      from cafe c
      where c.owner_id = v_user
      order by c.name
    ) owned
  ), '[]'::json);
end; $$;

revoke execute on function get_my_cafe_stats() from public, anon;
grant execute on function get_my_cafe_stats() to authenticated;

-- ---------- record_check_in v5: also return rewardsGranted ----------
create or replace function record_check_in(
  p_cafe_id  uuid,
  p_method   check_in_method,
  p_qr_token text default null,
  p_lat      double precision default null,
  p_lng      double precision default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_user         uuid := auth.uid();
  v_cafe         cafe%rowtype;
  v_secret       text;
  v_today        date := (now() at time zone 'utc')::date;
  v_first        boolean;
  v_first_today  boolean;
  v_had_yday     boolean;
  v_xp           int;
  v_id           uuid;
  v_uq           record;
  v_reward       record;
  v_new_progress int;
  v_completed    json[] := '{}';
  v_rewards      json[] := '{}';
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  select * into v_cafe from cafe where id = p_cafe_id and status = 'active';
  if not found then raise exception 'cafe not found or inactive'; end if;

  if p_method = 'qr' then
    select qr_secret into v_secret from cafe_secret where cafe_id = p_cafe_id;
    if p_qr_token is null or v_secret is null or p_qr_token <> v_secret then
      raise exception 'invalid qr token';
    end if;
  else
    if p_lat is null or p_lng is null or v_cafe.geo is null
       or not st_dwithin(v_cafe.geo, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, 100)
    then
      raise exception 'out of range';
    end if;
  end if;

  v_first := not exists (select 1 from check_in where user_id = v_user and cafe_id = p_cafe_id);
  -- Streak bookkeeping: capture *before* inserting today's check-in. UTC days,
  -- matching check_in_daily_idx.
  v_first_today := not exists (
    select 1 from check_in
    where user_id = v_user and (created_at at time zone 'utc')::date = v_today
  );
  v_had_yday := exists (
    select 1 from check_in
    where user_id = v_user and (created_at at time zone 'utc')::date = v_today - 1
  );

  v_xp := 10 + case when v_first then 15 else 0 end;  -- XP_PER_CHECKIN + first-visit bonus

  insert into check_in (user_id, cafe_id, method, lat, lng, verified)
  values (v_user, p_cafe_id, p_method, p_lat, p_lng, true)
  returning id into v_id;

  -- Advance the caller's active quests that match this check-in.
  for v_uq in
    select uq.id, uq.progress, q.id as quest_id, q.title, q.type, q.target,
           q.xp_reward, q.reward_id
    from user_quest uq
    join quest q on q.id = uq.quest_id
    where uq.user_id = v_user
      and uq.status = 'active'
      and q.active
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
      and (
        (q.type in ('count', 'owner_offer') and (q.cafe_id is null or q.cafe_id = p_cafe_id))
        or (q.type = 'category' and q.category is not null and q.category = v_cafe.category)
        or (q.type = 'streak' and v_first_today)
      )
    for update of uq
  loop
    if v_uq.type = 'streak' then
      v_new_progress := case when v_had_yday then v_uq.progress + 1 else 1 end;
    else
      v_new_progress := v_uq.progress + 1;
    end if;

    if v_new_progress >= v_uq.target then
      update user_quest
      set progress = v_new_progress, status = 'completed', completed_at = now()
      where id = v_uq.id;

      v_xp := v_xp + v_uq.xp_reward;
      v_completed := v_completed || json_build_object(
        'questId', v_uq.quest_id, 'title', v_uq.title, 'xpReward', v_uq.xp_reward
      );

      if v_uq.reward_id is not null then
        insert into user_reward (user_id, reward_id) values (v_user, v_uq.reward_id);

        select r.id, r.label, r.kind, r.value, c.name as cafe_name
        into v_reward
        from reward r
        join cafe c on c.id = r.cafe_id
        where r.id = v_uq.reward_id;

        if found then
          v_rewards := v_rewards || json_build_object(
            'rewardId', v_reward.id,
            'label', v_reward.label,
            'kind', v_reward.kind,
            'value', v_reward.value,
            'cafeName', v_reward.cafe_name
          );
        end if;
      end if;
    else
      update user_quest set progress = v_new_progress where id = v_uq.id;
    end if;
  end loop;

  update profile set xp = xp + v_xp where id = v_user;

  return json_build_object(
    'checkInId', v_id,
    'xpAwarded', v_xp,
    'questsCompleted', array_to_json(v_completed),
    'rewardsGranted', array_to_json(v_rewards)
  );
exception when unique_violation then
  raise exception 'already checked in here today';
end; $$;

-- create or replace resets grants to PUBLIC; re-apply authenticated-only lock.
revoke execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  from public, anon;
grant execute on function record_check_in(uuid, check_in_method, text, double precision, double precision)
  to authenticated;


-- ============ seed.sql ============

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

