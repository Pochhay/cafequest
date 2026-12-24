# Supabase

Schema + seed for CaféQuest. Source of truth: `../../cafehunt/wiki/architecture/Data Model.md`.

## Apply (cloud project — quickest)
1. Create a project at supabase.com.
2. SQL editor → paste `migrations/0001_init.sql` → run.
3. SQL editor → paste `seed.sql` → run.
4. Copy Project URL + anon key into `apps/web/.env.local`.

## Apply (local CLI)
```bash
supabase init          # if not already initialised
supabase start         # local stack
supabase db push       # or run the migration file
psql "$DATABASE_URL" -f seed.sql
```

## Notes
- `record_check_in(p_cafe_id, p_method, p_qr_token, p_lat, p_lng)` is the only path that
  writes check-ins + XP. It is `security definer` and validates QR/GPS first.
- RLS is on for every table. Check-in inserts are intentionally blocked for direct client writes.
- Regenerate TS types after schema changes: `supabase gen types typescript --linked > ../packages/types/src/generated.ts`.
