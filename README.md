# CaféQuest — App Monorepo

Gamified café-discovery app. Web first (Next.js), mobile later (React Native/Expo).
Stack per ADR-0001 in the knowledge vault (`../cafehunt`): TypeScript monorepo,
Next.js + Supabase (Postgres/PostGIS + Auth + RLS), Mapbox, Vercel, PostHog.

## Structure
```
apps/
  web/                 Next.js (App Router) — Explorer app + Owner dashboard
packages/
  types/               shared TS types (mirror the Data Model)
  domain/              XP / level / rank / quest logic (shared web <-> mobile)
  api-client/          Supabase client + typed query helpers
supabase/
  migrations/0001_init.sql   schema (tables, PostGIS, RLS, record_check_in RPC)
  seed.sql                   sample cafés + quests
```

## Prerequisites
- Node >= 20 (see `.nvmrc`), pnpm 10
- A Supabase project (cloud) or the Supabase CLI for local dev

## Setup
1. `pnpm install`
2. Create a Supabase project. Run `supabase/migrations/0001_init.sql` then `supabase/seed.sql`
   (Supabase SQL editor, or `supabase db push` with the CLI).
3. `cp .env.example apps/web/.env.local` and fill `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. `pnpm dev` → web app on http://localhost:3000

## Scripts
- `pnpm dev` — run all apps (Turborepo)
- `pnpm build` — build all
- `pnpm typecheck` — typecheck all packages

## MVP scope
See `MVP Scope`, `Game Mechanics`, and `Roadmap` in the `cafehunt` vault.
First sprint: auth + schema migration + café map/list + QR check-in.

## Not wired yet (intentional skeleton gaps)
- Mapbox map (placeholder), PostHog analytics, QR scanner UI, mobile app.
- `level`/`rank` are computed in `@cafequest/domain` from `xp`; optionally sync to the DB via a trigger later.
