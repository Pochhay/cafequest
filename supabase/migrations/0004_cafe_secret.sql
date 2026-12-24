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
