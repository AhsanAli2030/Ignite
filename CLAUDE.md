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
