# Studio websites in one run — implementation plan

> **For agentic workers:** executed inline (superpowers:executing-plans). Steps use checkbox (`- [ ]`) syntax.
> CLAUDE.md: no TDD / per-step tests; each task is verified by the commands it names.

**Goal:** websites get the app's speed and experience: the design prepared in the background, needed facts asked in the
interview, one Approve → pages mapped in parallel and each built as it lands, then the build card, Brief panel and Build
theater.

**Architecture:** a website LOOK job (`plan-run --mode prelook`) fills `brief.prepared`; Approve queues a SPEC
(`plan-run --through`) and a companion BUILD (`build-run --follow`) that talk through files in the SPEC's job folder
(`design.ready`, `shell.ready`, `pages/<key>.json`, `spec.end`); the web reuses the app's one-run plumbing and theater
engine with website scenes.

**Tech stack:** bun runners + Claude Agent SDK (`studio/builder`), NestJS + Prisma (`studio/api`), zod (`studio/shared`),
Next.js 16 / React 19 / React Flow / zustand (`studio/web`).

**Spec:** `docs/superpowers/specs/2026-11-22-studio-website-one-run-design.md` (its §5 rulings win).

## Global Constraints

- Main checkout, branch `ahsan/2026-11-14-app-generator`; **no commits**; `bash .git/claude-backups/backup.sh` after
  every task.
- Before saving any file under `studio/api/src` or `studio/shared/src`: no job RUNNING or QUEUED
  (`select count(*) from BuildJob where status in ('RUNNING','QUEUED')`); never during a real run.
- Websites from a URL (`brief.source`) keep today's two steps (R1). `STUDIO_SITE_THROUGH=off` restores two steps for all.
- Models as today: page writers Sonnet 5.5, composers / section writers / art director Opus 5.5, tailor Sonnet 5.5,
  judge Haiku. Limits: ≤ 6 page writers, ≤ 8 section writers, ≤ 6 clips a site, 2 encodes at a time.
- Real runs: ≤ 4 website runs (≈ $3 each); test projects only, driven by script, archived after.
- No hand edits to `gen-sites/*`; kit changes only if a run shows a kit bug.

## Review Focus

1. A page re-put after the BUILD already took it (a site-wide check sent it back): only changed sections are rewritten,
   nothing is lost, no stale section file survives.
2. The background design going stale between the form and Approve (the person edits the design on the Brief, or
   uploads a logo): Approve re-makes it and the SPEC follows; the old design is never applied.
3. A LOOK that fails or is still running at Approve, at concurrency 1: the SPEC still starts and still finishes.
4. Film sites: two page writers choosing clips at once; a clip still encoding when its section is written; the
   running site never 404s its media folder.
5. Stop during the page writers, then Retry: pages already written are kept, the BUILD keeps its finished parts.

---

### Task 1: Shared types (one batch, API idle)

**Files:** create `studio/shared/src/site/needs.ts`, `studio/shared/src/site/look-key.ts`, `studio/shared/src/site/shell.ts`;
modify `studio/shared/src/site/brief.ts`, `site/lint.ts`, `site/index.ts`, `studio/shared/src/interview.ts`.

**Interfaces (produces):**
- `neededFacts(b: SiteBrief, opts?: { accountEmail?: string }): InterviewQuestion[]` (ids `needEmail`, `needAddress`,
  `needHours`, each with `input`); `applyNeeded(b: SiteBrief, answers: InterviewAnswer[]): BriefPatch[]`.
- `siteLookKey(b: SiteBrief): string` (16 hex chars).
- `siteBriefSchema.prepared` (optional) `{ key, jobId, at, look, family: { name, idea }, library?: { id, name,
  score }, world?: { cinema?: unknown, depth?: unknown } }`; type `SitePrepared`.
- `shellFromBrief(b: SiteBrief): Pick<SitePlan, 'nav'|'footer'|'forms'> & { pages: PlanPage[]; formPage: Record<string,string> }`
  and `assignForms(b: SiteBrief): Record<formKey, pageKey>`.
- `interviewQuestionSchema.input?: { kind: 'email'|'phone'|'text'; placeholder?: string; value?: string }`; options
  `max(4).default([])` + refine (≥ 2 unless `input`).
- `isEmail(s: string): boolean`; lint: empty `sendTo` advisory, invalid `sendTo` blocking.

- [ ] Check no job is running; write the files; `bunx tsc --noEmit -p studio/shared` (or the API's build) → exit 0.
- [ ] Run `neededFacts`, `siteLookKey`, `shellFromBrief` over the 7 real interview Briefs (`site-specs/*/brief.json`
      without `source`) in a scratch script → print questions, keys, nav/CTA/footer and form pages; read them.

### Task 2: Builder foundations

**Files:** `studio/builder/src/site/common.ts`, `seed.ts`, `depth-worlds.ts`, `scaffold.ts`.

**Produces:** `writeAtomic` with a unique temp name; `specDir()` honouring `STUDIO_SITE_SPEC_ROOT`; `history()`,
`recentLooks()`, the depth-world history skip the project's own `site-specs/<slug>` and the prep root;
`syncVideos/syncModels/syncPictures(slug)` per key (temp + rename, keys with records only, stale keys removed one by
one); `scaffold(slug, port, parts, { keepSections: true })` writing placeholder routes; `addPageRoutes(slug, page)`.

- [ ] Implement; `bun studio/builder/src/site/plan-run.ts --self-test` and `bun studio/builder/src/site/checker.ts
      --self-test` still pass; `bunx tsc --noEmit -p studio/builder`.

### Task 3: plan-run prelook (the design in the background)

**Files:** `studio/builder/src/site/plan-run.ts`; prompts `plan-look-cinematic.md`, `plan-look-depth.md`,
`plan-look-premium.md` (new if absent), `plan-content-cinematic.md`, `plan-content-depth.md`, `plan-content-premium.md`.

**Produces:** `--mode prelook [--another]` (env `STUDIO_SITE_SPEC_ROOT` set by the worker): links inputs into the prep
root, `setDirection` + `lookAgent`, writes `<dir>/look.out.json { key, look, family, library, world }`, exit 0/1.
`lookTools` gains `set_cinema_look` / `set_depth_world` (the content tools keep them for `--mode edit` only); the look
agent's `done` requires them for the site's styles; `choose_video` waits (≤ 3 min) for the film look.

- [ ] Implement; `--self-test` passes; a dry run with no model is impossible, so this is proven in Task 9.

### Task 4: plan-run --through

**Files:** `studio/builder/src/site/plan-run.ts` (orchestration may move to a new `site/through.ts`), prompt
`plan-content-page.md` (new: one page, the shell given, fixed key/path/title).

**Consumes:** Task 1 `shellFromBrief`, `siteLookKey`; Task 2 `specDir`, `writeAtomic`; Task 3 design files.
**Produces:** `--through [--prep <lookJobDir>]`: design applied/followed/fallback → `design.ready`; shell →
`shell.ready`; page writers (≤ 6, lanes `words-<key>`), put_page lock, photo-on-two-pages refusal, site-unique media
keys, clip budget 6, encode queue 2; composer guard; `pages/<key>.json { v, page }`; checks; exit.

- [ ] Implement; `--self-test` extended with: `assignForms` on the real Briefs, the duplicate-photo rule, the
      media-key collision rule; passes.

### Task 5: build-run --follow

**Files:** `studio/builder/src/site/build-run.ts`, `inspector.ts` (a page picture helper if needed).

**Produces:** `--follow <specJobDir>` loop as in the spec §4.3 BUILD 1–7; `build.agent` events (`w1`…`w8`, `fix-*`);
`site.page { state: 'checked', shot }` per finished page; non-follow mode refuses a plan with an empty page.

- [ ] Implement; rehearsal (free): copy a finished `site-specs/<slug>` + `gen-sites/<slug>` to a scratch slug, a script
      writes `design.ready`, `shell.ready`, one `pages/<key>.json` every 15 s, then `spec.end`; `build-run --follow`
      keeps every part by hash (no model call), routes appear while the site runs, the final pass passes. Then change
      one section's words in its page file: exactly one writer runs (≈ $0.05).

### Task 6: API (one batch, API idle)

**Files:** `studio/api/src/studio/jobs/jobs.service.ts`, `jobs/worker.service.ts`, `site/site-worker.ts`,
`site/site.service.ts`, `projects.controller.ts`, `interview.service.ts`.

**Produces:** `siteOneRun(brief)`; `prepareLook` for SITE; `approveSite` (sendTo default, LOOK first when stale, SPEC
approved); retry rule; `approveSpec` refusal; slot lending; companion hook; site restart message; `SiteWorker` LOOK
branch with row-wise merge of `prepared`; `plan()` `--through`/`--prep` + companion + `spec.end` + stop-each-other;
`build()` `--follow`; `writeBrief` keeps `prepared`; triggers after interview runs / Brief edits / uploads; the
interviewer's input carries `accountEmail`.

- [ ] Implement; the API restarts clean (no errors in its log); `curl` the health route.

### Task 7: The interviewer asks for the needed facts

**Files:** `studio/builder/src/site/interviewer.ts`, `prompt/site/interviewer.md`.

- [ ] Implement; `bun studio/builder/src/site/interviewer.ts --self-test` passes (plus new cases: a finish with an
      empty email becomes a form; answers apply the email to every empty `sendTo`).

### Task 8: Web minimum for the engine

**Files:** `components/studio/interview/question-form.tsx`, `components/studio/site/brief.tsx` (look section),
`components/studio/site/plan.tsx`, `app/(app)/p/[slug]/build/page.tsx`.

- [ ] Implement; `bunx tsc --noEmit -p studio/web`; ESLint on touched files.

### Task 9: Verify the engine

- [ ] Real run 1 (plain business site) and run 2 (film + live 3D): scripted interview → form (email asked) → design
      ready before Approve → Approve → measure Approve→first section, →`site.live`, →done; cost; nav/footer quality;
      duplicate photos; once-a-site moments. Ledger the numbers.

### Tasks 10–13: Part B (build card + Brief panel; the website theater; home + docs; UI verification, final review)

As in the approved plan's Part B; each verified with `tsc`, ESLint, replays of runs 1–2 at 1×/4×, screenshots
(desktop, 390 px, dark, reduced motion) and one live run with Stop + Retry (run 3).
