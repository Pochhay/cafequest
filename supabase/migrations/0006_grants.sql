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
