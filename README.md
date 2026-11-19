# CodeCraftStarter

Clone this repo, open Claude Code, describe your product — and build it with a proven
UI-first pipeline on a ready-to-run stack.

**Studio** (the AI app and website generator, in `studio/`): see [studio/README.md](studio/README.md) for how it runs and how both generators work.

**Stack:** Next.js (app router) + shadcn/ui + tanstack-query + zod · NestJS + Prisma + MySQL · bun workspaces.

**Process:** everything is driven by [CLAUDE.md](CLAUDE.md) — PRD → brainstormed spec →
UI prototype on mock data → your approval → API/schema design → implementation. The UI you
approve is validated before any backend code exists.

## Prerequisites

- [bun](https://bun.sh)
- Docker (for MySQL)
- [Claude Code](https://claude.com/claude-code) v2.1.143+

## Setup

```bash
git clone <this-repo> my-app && cd my-app
bun run setup                # .env files + deps + Prisma client
docker run --name app-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=app_db -p 3306:3306 -d mysql:8
bun run dev                  # web on :3000, API on :3001 (Swagger at /apis/v1/docs)
```

## Start building

```bash
claude
```

That's it for tooling — no manual installs:

- **superpowers** and **frontend-design** plugins auto-install on first open
  (declared in `.claude/settings.json`; confirm the prompt if one appears).
- **ui-prototyping** and **shadcn** skills ship inside this repo (`.claude/skills/`).

Then follow [quickstart/prompt-to-get-prd.md](quickstart/prompt-to-get-prd.md):
paste the PRD prompt with your product idea, refine the PRD, and say **"Let's build this."**

## What's inside

```
apps/web    Next.js golden template — app shell, auth screens, data-table,
            forms + field-registry, shadcn/ui, theming. Build on it, don't rescaffold.
apps/api    Bare NestJS + Prisma skeleton — /apis/v1 prefix, Swagger, health
            endpoint, empty schema. Modules are designed per project by the pipeline.
```
