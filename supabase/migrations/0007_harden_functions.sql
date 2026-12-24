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
