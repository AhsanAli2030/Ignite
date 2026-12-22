# Ignite

**Describe an app or a website in plain words. Ignite interviews you, designs it, builds it and runs it.**

Ignite is an AI builder with a studio around it: you type what you want, answer a few questions, approve a brief, and watch
the pages being written. Apps come out with a database, an API, sign-in, roles and demo data. Websites come out animated and
ready to publish.

**Try it:** https://ignite-studio-vert.vercel.app

![Ignite building a website from one prompt](docs/media/ignite-demo.gif)

*The demo above is a real run on the deployed Studio, sped up: pick an example, the prompt fills in, the interview asks its
questions, the build runs in a sandbox, and the finished site opens. The full-length video is attached to the
[latest release](https://github.com/AhsanAli2030/Ignite/releases/latest).*

## What you can do with it

| | |
|---|---|
| **Start from one prompt** | Type an idea, or click one of the examples on Home (three apps, three websites). Each example fills in a full prompt written to get a well-designed result: who it is for, the pages that matter, the look, and a polished sign-in. |
| **Be interviewed, not configured** | Studio asks a short round of questions with sensible picks already made, then writes a brief you can read and approve. |
| **Watch it being built** | The plan, the look, each page and the live preview appear as they are made. |
| **Get a real app** | NestJS API, Prisma models, role-based access, seeded demo accounts and a Next.js front end, generated from a spec you can read. |
| **Get a real website** | Next.js pages composed from a kit of sections, charts, film and motion, with forms that send email. |
| **Change it by asking** | Say what to change in the project's conversation; Studio edits the spec and rebuilds. |
| **Pick a character** | Gather (molten glass), Bisque (glazed clay) or Flare (living flame) keeps you company while it works, each with its own room colours and manner. |

## How it works

```mermaid
flowchart LR
  You([You]) -->|prompt, answers| Web

  subgraph Vercel
    Web[Studio website<br/>Next.js]
  end

  subgraph Railway
    API[Studio API<br/>NestJS]
    DB[(MySQL)]
    Files[(Project files)]
  end

  subgraph E2B
    Sandbox[Build sandbox<br/>one per project]
  end

  Web -->|/apis, same address| API
  API --- DB
  API --- Files
  API -->|interview, plan| Claude[Claude]
  API -->|start a build| Sandbox
  Sandbox -->|writers and fixers| Claude
  Sandbox -->|files, events, live preview| API
  Web -->|finished app runs in the tab| WC[WebContainer]
```

1. **Interview.** The API runs a short interview with Claude and writes a brief: who it is for, what each role does, the pages, the look.
2. **Plan.** The brief becomes a spec: data models, workflows, a site map and a design.
3. **Build.** A sandbox is started for the project. Page writers work in parallel, a checker reads every page against the data model, and fixers repair what fails. An app's code is generated from the spec by a compiler, not written by hand each time.
4. **Run.** The live preview comes from the sandbox while it builds. When it is done, the app can run in your browser tab in a WebContainer with a file database, so a finished project costs the server nothing.

## Quick start (local)

You need [bun](https://bun.sh), Docker for MySQL, and either a Claude subscription signed in with
[Claude Code](https://claude.com/claude-code) or an Anthropic API key.

```bash
git clone https://github.com/AhsanAli2030/Ignite.git && cd Ignite

# a database for Studio
docker run --name studio-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=studio_db -p 3306:3306 -d mysql:8

bun run setup:studio                       # env files, packages, Prisma client
bun --cwd studio/api prisma:push           # create the tables
bun --cwd studio/api prisma:seed           # two demo sign-ins
bun run dev:studio                         # website on :3200, API on :3201
```

Open http://localhost:3200 and sign in with `admin@studio.dev` / `admin123`. These demo accounts are for local use only:
do not seed them on a public deployment.

## Settings

Every part has its own example file. [`.env.example`](.env.example) at the root is the index.

| File | For | The ones that matter |
|---|---|---|
| [`studio/api/.env.example`](studio/api/.env.example) | Studio's API | `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `STUDIO_CLAUDE_AUTH`, `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STUDIO_ADMIN_EMAILS`, `STUDIO_RUNNER`, `E2B_API_KEY` |
| [`studio/web/.env.example`](studio/web/.env.example) | Studio's website | `NEXT_PUBLIC_API_URL`, `STUDIO_API_PROXY`, `STUDIO_ISOLATED` |
| [`deploy/studio.env.example`](deploy/studio.env.example) | A one-server deploy | `DOMAIN`, the Claude key, the Google client, `E2B_API_KEY` |

Useful switches in `studio/api/.env`:

| Setting | What it does |
|---|---|
| `STUDIO_CLAUDE_AUTH=subscription` or `api-key` | Use the Claude login on this machine, or bill `ANTHROPIC_API_KEY` |
| `STUDIO_RUNNER=e2b` | Run builds in E2B sandboxes instead of on this machine |
| `STUDIO_QUALITY=off` | Skip the rendered read of every page before launch, so a finished build opens at once |
| `STUDIO_LIVE=on` | Show the live app and page pictures while a build runs |
| `STUDIO_MODEL_*`, `STUDIO_EFFORT_*` | Which Claude model and effort each part of Studio uses |

## Deploying

**Vercel + Railway + E2B** (how the live demo runs):

- **Website on Vercel.** Root directory `studio/web`. Set `STUDIO_API_PROXY` to the API's address and `NEXT_PUBLIC_API_URL` to
  the site's own address: the site forwards `/apis` to the API, so sign-in cookies work on one address with no domain of your own. Set `STUDIO_ISOLATED=1`.
- **API on Railway.** Built from [`deploy/railway/Dockerfile`](deploy/railway/Dockerfile), with a MySQL service and one volume
  at `/data` for project files. Set `STUDIO_WEB_URL` and `GOOGLE_REDIRECT_URI` to the website's address, `STUDIO_RUNNER=e2b`, and Claude by API key.
- **Builds in E2B.** `bun run e2b:template` builds the sandbox template from your checkout. Rebuild it whenever the builders or the generator change.
- **Google sign-in.** In your OAuth client add the website's address as an authorised origin and
  `<website>/apis/v1/auth/google/callback` as a redirect URI.

A small Railway plan cannot prepare the package bundles that let finished apps run in the browser (it needs a headless
browser and about 3 GB of memory); build them on a bigger machine and copy them to the volume, as
[`docs/studio-e2b-guide.md`](docs/studio-e2b-guide.md) describes.

**One server.** [`deploy/setup-server.sh`](deploy/setup-server.sh) and [`deploy/deploy.sh`](deploy/deploy.sh) put everything on
one Ubuntu machine behind Caddy. See [`docs/studio-deployment-guide.md`](docs/studio-deployment-guide.md).

## What is in this repository

| Folder | What it is |
|---|---|
| `studio/web` | Studio's website: Home, the interview, the build view, the app view, characters |
| `studio/api` | Studio's API: sign-in, projects, the job queue, sandboxes, the browser runtime |
| `studio/builder` | The AI builders: interviewer, planners, page writers, checkers, fixers |
| `studio/sitekit` | The kit websites are composed from: sections, charts, motion, film |
| `studio/shared` | Types and schemas shared by the website, the API and the builders |
| `tools/modctl` | The generator: turns an app's spec into a database, an API and a web app |
| `apps/` | The base app every generated app starts from (Next.js + NestJS + Prisma) |
| `specs/` | Example app specs the generator and the builders learn from |
| `deploy/` | Deploy scripts: Railway, one server, AWS |
| `docs/` | Guides and design notes |

More detail: [`studio/README.md`](studio/README.md) for how Studio runs, [`docs/app-spec/FORMAT.md`](docs/app-spec/FORMAT.md) for the
app spec format, [`studio/sitekit/KIT.md`](studio/sitekit/KIT.md) for the website kit.

## Built with

Next.js, React, three.js, NestJS, Prisma, MySQL and PGlite, bun workspaces, the Claude Agent SDK, E2B sandboxes and
StackBlitz WebContainers. WebContainers are free for testing and non-commercial use; a commercial launch needs a licence
from StackBlitz.
