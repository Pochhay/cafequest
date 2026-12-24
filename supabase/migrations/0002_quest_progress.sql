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
