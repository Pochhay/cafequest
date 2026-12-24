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
