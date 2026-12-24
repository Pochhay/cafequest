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
