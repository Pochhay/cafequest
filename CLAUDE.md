# CaféQuest App — Agent Notes

This is the application codebase. The **knowledge base** lives in the sibling vault.

## Wiki Knowledge Base
Path: ../cafehunt

When you need product/architecture context not in this repo:
1. Read `../cafehunt/wiki/hot.md` first (recent context, ~500 words)
2. Then `../cafehunt/wiki/index.md` (full catalog)
3. Key pages: `wiki/product/MVP Scope.md`, `wiki/product/Game Mechanics.md`,
   `wiki/architecture/Data Model.md`, `wiki/decisions/ADR-0001 Tech Stack.md`

Do NOT read the wiki for general coding/syntax questions or things already in this repo.

## Conventions
- TypeScript monorepo (pnpm + Turborepo). Shared logic in `packages/`, never duplicated in `apps/`.
- Workspace packages export TS source directly; Next transpiles them (`transpilePackages`).
- **XP is server-authoritative** — never grant XP from the client. Check-ins go through the
  `record_check_in` Postgres RPC (security definer) which verifies QR/GPS first.
- Supabase auth uses `@supabase/ssr` (cookie clients + middleware session refresh).
- RLS enforces Explorer/Owner permissions at the database.
