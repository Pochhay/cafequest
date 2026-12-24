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
