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
