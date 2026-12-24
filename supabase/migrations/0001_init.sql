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
