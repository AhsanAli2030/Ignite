# Process Rules

- Pipeline (mandatory): superpowers:brainstorming → spec with module breakdown + draft Prisma models → ui-prototyping skill (app shell first, then per module) → user approves (UI Contract appended to spec) → deep design pass on API contract + database schema (think hard: endpoints, DTOs, Prisma models, relations, indexes — finalized before any backend code) → superpowers:writing-plans → implementation.
- No implementation of a UI-bearing module before its UI Contract exists in the spec.
- No TDD / per-step tests during implementation: behavior is already validated against mock data during prototyping. Optimize for speed; skip writing tests unless explicitly requested.
- Frontend: `apps/web` IS the golden template (Next.js app router, shadcn components/ui, data-table/forms/field-registry, tanstack-query, zod) — build on it, never rescaffold. Backend: `apps/api` (NestJS + Prisma).
- Mock seam during prototyping: fixtures + zod in `apps/web/src/lib/mock/<module>/`, mock route handlers in `apps/web/src/app/api/mock/<module>/`. Promotion = real NestJS endpoints replace the mock handlers; UI code does not move.

## Running the app

- First time: `bun run setup` (creates .env files, installs deps, generates Prisma client).
- `bun run dev` (repo root) runs web + api together. API on `:3001` (Swagger at `/apis/v1/docs`), web on `:3000`.
- Web env var: `NEXT_PUBLIC_API_URL=http://localhost:3001` (no `/apis/v1` suffix — `apiClient` appends it).
- MySQL via Docker: `docker run --name app-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=app_db -p 3306:3306 -d mysql:8`.
- Push schema: `bun --cwd apps/api prisma:push`. Seed: `bun --cwd apps/api prisma:seed`.

## Auth & RBAC

- **Prisma schema is multi-file** (Prisma 7): `apps/api/prisma/schema/` — `schema.prisma` holds the datasource/generator, and each module gets its own file (`auth.prisma`, …). `prisma.config.ts` points at the folder.
- **Model: roles-only, code-defined.** Roles live in the Prisma `enum Role` (`apps/api/prisma/schema/auth.prisma`). To add a role (e.g. `DOCTOR`), add the enum member, gate routes with `@Roles('DOCTOR', ...)`, and rebuild — access is not runtime-configurable by design. No permission tables; no per-user ownership scoping (see `docs/rbac-implementation-plan.md` for those extension seams).
- **Backend is the boundary.** Guards are global (`APP_GUARD` in `app.module.ts`): every route requires a valid access token unless marked `@Public()` (login, refresh, logout, health). `@Roles('ADMIN')` enforces role (→ 403). Get the principal with `@CurrentUser()`.
- **Session: httpOnly cookies + refresh rotation.** `POST /auth/login` sets `access_token` (~15m) + `refresh_token` (~7d, scoped to `/apis/v1/auth`); `POST /auth/refresh` rotates (revokes the old `jti` in the `RefreshToken` table, issues a new pair); `POST /auth/logout` revokes + clears; `GET /auth/me` returns the session user. Tokens are never in the response body or JS.
- **Frontend.** The `apiClient` sends `credentials: 'include'` and silently refreshes once on 401. `AuthProvider` (mounted above `AuthGuard` in `app/template/layout.tsx`) establishes the session via `/auth/me`. The sidebar is filtered by the live user's roles; admin items are `roles: ['ADMIN']`; `/template/admin/*` is gated by `AuthGuard requiredRoles` + `middleware.ts` (edge) → `/template/system/403`.
- **Secrets/env.** API needs `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SECURE` (set `true` behind HTTPS in prod, and use `SameSite=None` when web/api are cross-site). The web `middleware.ts` needs `AUTH_JWT_SECRET` = the API's `JWT_ACCESS_SECRET` (server-only, not `NEXT_PUBLIC`).
- **Seeded demo accounts** (from `prisma/seed.ts`, used by the login quick-access buttons): `admin@codecraft.dev` / `admin123` (ADMIN), `sam@codecraft.dev` / `user123` (USER).
