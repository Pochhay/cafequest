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
