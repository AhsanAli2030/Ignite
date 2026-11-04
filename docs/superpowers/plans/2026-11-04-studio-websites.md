# Studio Websites Implementation Plan

> **For agentic workers:** executed in this session: the site kit by a dedicated subagent (Task 2), everything else inline. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the real pipeline behind the approved Website screens: a SITE project goes interview → brief → plan → build → preview with changes, producing a standalone Next.js site in `gen-sites/<slug>`.

**Architecture:** a `ProjectKind` on `Project`; kind-guarded branches in existing API files hand SITE projects to new services under `studio/api/src/studio/site/`. Agents (via `studio/builder/src/agent.ts`) call typed tools; Studio checks each file, writes it and runs `tsc`, `next build` and the crawl itself. Every site is a copy of `studio/sitekit` with its packages linked, never installed.

**Tech Stack:** NestJS + Prisma 7 (Studio API), Claude Agent SDK, Next 16.2.6 / React 19.2.4 / Tailwind 4 / motion / lenis / nodemailer (sites), playwright-core on the system Chrome (crawl).

**Spec:** `docs/superpowers/specs/2026-11-03-studio-websites-design.md`. UI Contract in §17, API in §8.

## Global Constraints
- Work stays uncommitted in the replica; no branch changes. No TDD or per-step tests (repo rule); verification is commands and running the thing.
- The App track keeps its behaviour: existing files get only kind-guarded branches and additive members. modctl is not touched.
- Models: interviewer `claude-sonnet-5-5`; look agent and page/chrome writers `claude-opus-5-5` (medium for home and chrome, low for routine pages); content agent, fixers, change agent `claude-sonnet-5-5` (medium).
- Agents never run commands or touch files directly: MCP tools only (`agent.ts`).
- Previews never send email (`STUDIO_PREVIEW=1`); every message goes to `.outbox/`.
- "Decide for me" never invents facts (§16). Invented copy in a plan is listed in the section's `samples`.
- Editing `studio/api` or `studio/shared` restarts the replica's API and kills running jobs.

## Review Focus
1. A plan or writer names an Unsplash photo that doesn't exist, or the host is unreachable: a 404 id is refused at plan time, a network failure is tolerated, and a broken image is a crawl issue rather than a hang. *(Task 4, Task 7)*
2. A visitor or bot abuses a form (missing fields, a 1 MB message, newlines in the email, repeated posts): 400/429 with a sentence, capped lengths, no crash, nothing sent or stored. *(Task 2)*
3. A site's preview is stopped (idle, API restart) or its port is taken: Wake restarts it, or says why with the log's last lines. *(Task 7)*
4. A build is stopped midway (cancel, cost limit, API restart) and retried: pages already written for an unchanged plan are kept, no second dev server runs, and a stopped change puts its files back. *(Tasks 6, 7, 8)*
5. Uploads: a scripted SVG, an oversized or wrong-type file, a hostile filename, deleting an image the plan uses: refused with a sentence, nothing written outside the assets folder. *(Task 3)*

---

## File map
| Path | Responsibility |
|---|---|
| `studio/sitekit/**` | The template and kit (Task 2) |
| `studio/shared/src/site/generate.ts` | `siteAssetsSource(assets)`: the `src/site/assets.ts` text |
| `studio/api/src/studio/site/site.service.ts` | Site brief, plan/look view, assets, outbox |
| `studio/api/src/studio/site/site-interview.service.ts` | One interview turn for a site |
| `studio/api/src/studio/site/site-worker.ts` | Runs a SITE job: Plan, Build (with start, crawl, fix rounds), Change, Undo |
| `studio/builder/src/site/interviewer.ts` | The site interviewer |
| `studio/builder/src/site/seed.ts` | The design direction drawn for a site |
| `studio/builder/src/site/plan-run.ts` | The SPEC job's agents and checks |
| `studio/builder/src/site/generate.ts` | `tokens.css`, `fonts.ts`, `config.ts`, `forms.ts`, `form-routes.ts`, `assets.ts` from plan + look |
| `studio/builder/src/site/scaffold.ts` | Copy the kit, link packages, write generated files, sync assets |
| `studio/builder/src/site/checker.ts`, `autofix.ts` | One file's checks and repairs; `--self-test` |
| `studio/builder/src/site/files.ts` | Writing agent files: path rules, check, autofix, snapshot for Undo |
| `studio/builder/src/site/typecheck.ts` | Runs `tsc`/`next build`, parses errors per file |
| `studio/builder/src/site/build-run.ts` | The BUILD job: writers, fixers, gates (`--mode fix` for crawl findings) |
| `studio/builder/src/site/crawl.ts` | Visits pages and forms; writes shots, `qa.json`, `crawl.json` |
| `studio/builder/src/site/change-run.ts` | The CHANGE job's agent |
| `studio/builder/prompt/site/*.md` | `interviewer`, `plan-content`, `plan-look`, `plan-edit`, `build-chrome`, `build-pages`, `build-fix`, `change` |

---

### Task 1: Project kind, creation and the site brief API seam

**Files:** modify `studio/api/prisma/schema/studio.prisma`, `paths.ts`, `projects.service.ts`, `projects.controller.ts`, `jobs/jobs.service.ts`, `studio.module.ts`; create `site/site.service.ts`.

**Interfaces — produces:**
- `paths.ts`: `SITE_SPECS`, `GEN_SITES`, `SITE_INTERVIEWER_ENTRY`, `SITE_PLAN_ENTRY`, `SITE_BUILD_ENTRY`, `SITE_CRAWL_ENTRY`, `SITE_CHANGE_ENTRY`.
- `SiteService`: `briefData(row): SiteBrief` (with current assets), `briefView(p, version?)`, `patchBrief(p, body)`, `writeBrief(project, change)`, `approveGate(brief)`, `view(p): SiteView`.
- `ProjectsService.create(user, line, depth?, kind?)`; `view()` returns `kind`.

- [ ] Add `enum ProjectKind { APP SITE }`, `Project.kind`; `bun run prisma:push` and `prisma:generate` in `studio/api`.
- [ ] Branch `create`, `freeSlug` (also `site-specs/`, `gen-sites/`), `view()` (`briefReady` from site coverage/lint, no logins, never `briefSchema.parse` a site brief), `namer.ts --kind site` (uses the organisation's name when given, otherwise a plain working title; never coins a brand).
- [ ] Branch controller `create`, `brief`, `patchBrief`; `JobsService.approve`/`editSpec`/`assertIdle` wording.
- [ ] Verify: `bunx tsc --noEmit -p studio/api`; `curl` creating a SITE project returns `kind: 'SITE'`, its brief view parses; an APP project's `GET /brief` is unchanged.

### Task 2: The site kit (`studio/sitekit`), delegated

**Interfaces — produces:** `@/kit` exports (Reveal, Stagger, StaggerItem, SplitText, ImageReveal, Parallax, StickySteps, ScrollProgress, Marquee, CountUp, TiltCard, Magnetic, Carousel, Accordion, Tabs, Lightbox, Photo, Logo, Button, LinkButton, Section, Container, SiteForm, MapEmbed, Grain, ScrollHeader, MobileMenu, ActiveLink); `KIT.md`; generated-file contract (`src/site/{tokens.css,fonts.ts,config.ts,forms.ts,form-routes.ts,assets.ts}`, `chrome/{header,footer}.tsx`); `/api/forms/[form]` with outbox format §6.

- [ ] Root `bun install` with the kit's `package.json`; re-isolate `template/api`'s Prisma client.
- [ ] Subagent writes the kit, gallery and `KIT.md`.
- [ ] Verify: `bun --cwd studio/sitekit run build` passes; gallery renders; reduced motion honoured; the form route answers 400/429/201 per Review Focus 2.

### Task 3: Assets, outbox and the site routes

**Files:** extend `site/site.service.ts`; modify `projects.controller.ts`, `jobs/jobs.controller.ts` (`page-*` shots); create `studio/shared/src/site/generate.ts`.

- [ ] `assets.json` + files under `site-specs/<slug>/assets/`; multipart upload through `FileInterceptor` with an 8 MB limit; type by magic bytes, not the file name; width/height from PNG/JPEG/WebP/SVG headers; SVG rule check; key `logo` or `photoN`.
- [ ] `DELETE` refuses an image `plan.json` uses, naming the page. `outbox` reads `gen-sites/<slug>/.outbox/*.json`, newest first, ignoring broken files.
- [ ] Routes per §8. Verify with `curl`: PNG upload 201; scripted SVG 400; 9 MB 413/400; `../x` name harmless; GET returns bytes.

### Task 4: Site interviewer and Plan stage

**Files:** create `builder/src/site/interviewer.ts`, `seed.ts`, `plan-run.ts`, `prompt/site/{interviewer,plan-content,plan-look,plan-edit}.md`, `api/src/studio/site/site-interview.service.ts`, `site-worker.ts` (Plan path); modify `builder/src/agent.ts` (optional `images`), `worker.service.ts`, `projects.controller.ts`.

**Interfaces:** `plan-run.ts --job --slug --brief --dir --max-cost [--mode look | --mode edit --prompt <file>]`. Agent tools: content `set_shell({nav, footer, forms})`, `put_page({page})`, `remove_page({key})`, `done`; look `set_look({look})`, `adjust_look({changes})`, `done`. Each accepted page writes `plan.json` and emits `site.plan`; each look `site.look`; lanes via `build.agent` ids `content`, `look`; `spec.check` at the end. Exit 0 / 2 (checks fail).

- [ ] Interviewer per §16 rules, emitting the same NDJSON as the app interviewer.
- [ ] Unsplash ids checked with a cached HEAD (404 refused; network errors allowed). `planProblems`, `contrastIssues`, font catalog, distinct-from-recent checks run on each tool call.
- [ ] Verify: a real Plan job on a test brief writes `plan.json`/`look.json`, the Plan page fills live, Try another look changes only the look.

### Task 5: Generate and scaffold

**Files:** create `builder/src/site/generate.ts`, `scaffold.ts`, `checker.ts`, `autofix.ts`, `files.ts`, `typecheck.ts`.

**Interfaces:** `scaffold(root, slug, webPort): {dir}` is idempotent and keeps agent-written files; `checkFile(rel, code, ctx): {ok, reasons, fixed?, code}`; `writeAgentFile(ctx, rel, code, snapshot?)`; `tsc(dir): {ok, errors: {file, line, message}[]}`; `nextBuild(dir): {ok, tail}`.

- [ ] `bun studio/builder/src/site/checker.ts --self-test` covers path rules, imports, unknown lucide/kit names, bans, client rules, autofixes.
- [ ] Verify: scaffold a test site from a fixture plan; `bun --cwd gen-sites/<slug> dev` serves its sample page, `tsc` and `next build` pass.

### Task 6: Build stage

**Files:** create `builder/src/site/build-run.ts`, `prompt/site/{build-chrome,build-pages,build-fix}.md`.

**Interfaces:** `build-run.ts --job --slug --dir --web-port --max-cost [--mode fix --feedback <file>]`; events `phase`, `site.page`, `site.gate` (types, bundle), `build.agent`, `usage`, `note`. Exit 0 / 2. Page hashes in `gen-sites/<slug>/.studio/pages.json`: a page already written for an unchanged plan is kept (Review Focus 4).

### Task 7: Run, crawl, wake

**Files:** create `builder/src/site/crawl.ts`; extend `site-worker.ts`; modify `preview.service.ts` (`startSite`, `wake` by kind).

**Interfaces:** `crawl.ts --job --slug --dir --web-port`; `site.page` visited with `/studio/jobs/<id>/shots/page-<key>-<mode>.png`; gates `pages`, `forms`; `crawl.json {issues: [{page, what}]}`; exit 0 / 1. Worker: build-run → start → crawl → on issues up to `gateRounds` fix rounds → done.

- [ ] Verify: a full real build of the test site passes every gate; Wake after stopping it; a taken port reports the log's tail.

### Task 8: Changes and Undo

**Files:** create `builder/src/site/change-run.ts`, `prompt/site/change.md`; extend `site-worker.ts`.

**Interfaces:** `change-run.ts --job --slug --dir --web-port --max-cost --feedback <file> [--page <path>] [--history <file>]`; tools per the session plan §4; snapshots in `<jobDir>/before/` + `touched.json`; events `step`, `say`, `live`, `change.thinking`, `change.shot`, `reply`. Worker: undo restores snapshots of every CHANGE numbered ≥ the target, newest first; a failed or stopped change restores its own.

- [ ] Verify: "make the hero headline reveal word by word" lands in the frame; Compare shows before/after; Undo restores; a cancelled change leaves the site as it was.

### Task 9: Promote the UI, wording, docs

- [ ] Remove `NEXT_PUBLIC_STUDIO_MOCK=1` from the replica's `.env.local`; the screens run on the real API unchanged.
- [ ] Kind-aware wording in `workspace.tsx`, `turn.tsx`, build list and usage ("the site", "Plan").
- [ ] `gen-sites/.gitignore`; a "Websites" section in `studio/builder/README.md`; CLAUDE.md pointer.
- [ ] End to end per the session plan's Verification; App path regression (`builder.ts --dry-run`, an app project's tabs, an interview turn).
