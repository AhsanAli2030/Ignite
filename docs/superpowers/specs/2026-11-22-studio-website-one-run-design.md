# Studio websites in one run — design

**Status:** approved 2026-11-22 (plan `~/.claude/plans/i-wanted-you-to-modular-charm-of-f15e1935-048e-4de5-896e-ddf6552bcfd6.md`).
An independent review of the engine design ran alongside; its findings are folded in below ("Review rulings" win over
anything above them). Extends `2026-11-03-studio-websites-design.md` (websites), `2026-11-19-spec-build-merge-design.md`
(the app's one run) and `2026-11-21-studio-build-theater-design.md` (the app's Build theater).

## 1. Why

Apps now prepare their look while the person is still in the interview, build in one run from a single Approve, and
show the build as a theater. Websites still run the older way, measured on recent real runs:

| Stage | Today |
|---|---|
| Interview → Brief | a form with no email **blocks Approve** until the person types one on the Brief (all 7 real interview Briefs had it missing; people typed "ds", "nn" to get past it) |
| Plan (SPEC) | ≈ 2–2.5 min: the design direction alone first (43–66 s invented, 18 s from the library), then one Sonnet agent writing every page in turn beside the art director, then a composer per page once the look exists. 14–25 min when stock film is encoded |
| — | the person reads the Plan and approves it |
| Build (BUILD) | ≈ 1.5–2 min: scaffold, writers per section (8 at once), final checks ≈ 30 s |

The person asked (2026-11-22): the design ("design tailor") in the background during the interview and Brief, as for
apps; the interview asking for what the site needs (the email) instead of the Brief; site mapping in parallel, each page
built the moment it is mapped, as for apps; then the same UI/UX as apps. Engine first.

## 2. Goals, non-goals, anti-goals

- **Goals:** from Approve, the first section is written within about a minute and a typical site runs in about
  3–3.5 min; no plan approval; the interview asks for the facts a site can't work without; quality unchanged (same
  agents, same checks, same library and invented families).
- **Non-goals (v1):** websites started from a URL (they keep today's two steps, ruling R1); Continue for sites (Build
  again keeps finished parts already); changing the kit.
- **Anti-goals:** a faster run that writes worse pages; a design made in the background that the run then ignores or
  silently replaces; a run that hangs when a clip, a model or the background design fails.

## 3. Approaches considered

1. **Mirror the app's one run (chosen):** a background LOOK job prepares the design into the Brief; Approve queues a
   SPEC (`plan-run --through`) and a companion BUILD (`build-run --follow`) that talk through files in the SPEC's job
   folder. Reuses every agent, the jobs model (usage, retry, cancel, SSE), and the web's one-run plumbing
   (`oneRunOf`, `runJobsOf`, the theater's run events).
2. One process that plans and builds: simpler handshakes, but it breaks the SPEC/BUILD split the API, usage, Preview
   changes and the existing Plan/Build pages rely on.
3. Keep two steps and only speed each: misses "starts building immediately".

## 4. The design

### 4.1 Needed facts, asked in the interview
- `studio/shared/src/site/needs.ts`: `neededFacts(brief)` returns at most three, in order:
  1. **email** — when `contact.email` is empty or any form's `sendTo` is empty. One question; its answer fills
     `contact.email` (if empty) and every empty `sendTo`. Prefilled with the account's email.
  2. **address** — a place people visit (type hospitality, event or education, or a page whose path/title/purpose
     says visit, find us, location) and `contact.address` empty.
  3. **hours** — hospitality, and no hours on any `content.places`.
  Each is a fixed question (`id` `needEmail` / `needAddress` / `needHours`, a header, one sentence, an `input` kind).
  `applyNeeded(brief, answers)` returns the Brief patches (never a model).
- `interviewQuestionSchema` gains `input?: { kind: 'email'|'phone'|'text', placeholder?, value? }`; options become
  `max(4).default([])` with a refinement: at least 2 unless `input` is set.
- The interviewer (`studio/builder/src/site/interviewer.ts`) appends the open needed facts to the form it asks (after
  its own questions, its own email question dropped by `overlap()`), and turns a `finish` with unasked needed facts
  (and a round left) into that form. On the answers run, code applies the typed facts first and emits `brief.patch`.
- Lint: an empty `sendTo` is advisory; a non-empty `sendTo` that isn't an email is blocking. At Approve an empty
  `sendTo` gets the project owner's email (`Project → User.email`).
- `interviewer.md`: the needed facts are asked by Studio in the form; other missing facts stay out (or become marked
  samples, websites spec §16).

### 4.2 The design in the background (a website LOOK job)
- `siteLookKey(brief)` (`studio/shared/src/site/look-key.ts`): a hash of `site.type`, `context.industry`
  (lower-cased), `voice.tone`, `design` (all of it), `motion.level`, `experience`, and each upload's key, kind and
  file. Not the name, one-liner, contact, pages or words, so answering the usual form doesn't invalidate it.
- `siteBriefSchema.prepared?`: `{ key, jobId, at, look: SiteLook, family: { name, idea }, library?: { id, name,
  score }, world?: { cinema?, depth? } }`. Server-owned: `SiteService.writeBrief` keeps the stored one on a whole-Brief
  save and drops patches to it; the LOOK merge writes rows directly.
- `plan-run --mode prelook [--another]` with `STUDIO_SITE_SPEC_ROOT=<jobDir>/prep`: `setDirection` then `lookAgent`
  exactly as today, writing into the prep root; the inputs (`assets.json`, `assets/`, own clips/models lists) are linked
  in and the real `direction.json` copied (so `tried` survives). Writes `<jobDir>/look.out.json { key, look, family,
  library, world }`. `--another`: `setDirection(ctx, old)` with the earlier direction, as `--mode look` does today.
- The art director now owns the site-wide **film look** (`set_cinema_look`) and **depth world** (`set_depth_world`):
  they are design, every page needs them first, and the art director already chooses the duotone pair. Its `done`
  requires them; the "First: the film's look / its world" prompt sections and the recent-looks lists move to the look
  prompts.
- API: `prepareLook` accepts SITE (not when the Brief has a `source`): after an interview run that leaves a form or
  finishes, after a Brief edit or upload once the interview is done, and at Approve; skipped while the key fits or a
  job of the project is queued or running; re-queued by its own `finally` when the Brief changed. `SiteWorker` gains
  the LOOK branch (it would run a BUILD today — the two ship together).

### 4.3 One run
- **Approve** (`approveSite`, a site without `source`, `STUDIO_SITE_THROUGH` not `off`): fill empty `sendTo`; if the
  prepared design doesn't fit, queue the LOOK first; queue the SPEC already approved. `SiteWorker.plan` passes
  `--through` (and `--prep <lookJobDir>` when the LOOK is running) and starts the companion BUILD (`ref = spec.id`,
  same ports) running `build-run --follow <specJobDir>`.
- **Files in the SPEC's job folder (the contract):**

| File | Written by | Means |
|---|---|---|
| `brief.json` | worker, before spawn | the Brief version; its mtime is the run's start |
| `design.ready` | SPEC | direction, look, pieces, chrome, film look / depth world are final in `site-specs/<slug>` |
| `shell.ready` | SPEC | nav, footer, forms with their pages, the page list are final in `plan.json` |
| `pages/<key>.json` | SPEC | `{ v, page }`: a page's words and composition (written once its composer finished or failed) |
| `spec.end` | worker | `{ ok, reason?, at }` |

- **SPEC (`plan-run --through`):**
  1. The design: the prepared one if `prepared.key` matches and it still passes `lookProblems` and the piece checks
     (as `prefill` re-checks); else follow the running LOOK (`direction.json` then `look.out.json`, up to 8 min each);
     if the LOOK ends without a look, the art director runs in the SPEC on the LOOK's direction (or, with no direction,
     the whole design). The old pieces folder is cleared before the design is copied in. Then `design.ready`.
  2. The shell (`shellFromBrief`, no model): the pages are the Brief's pages (key, path, title fixed); nav one link per
     page; the CTA is `primaryAction.label` to the page that holds the first form; footer columns Pages, Contact
     (mailto/tel/address), socials; the note is the one-liner; each form assigned to one page (`assignForms`). Then
     `shell.ready`.
  3. Page writers (Sonnet 5.5, ≤ 6 at once): byte-identical tools (`view_photos`, `put_page`, the style's media tools,
     `done`), the whole site context in the system prompt (brief, family, site map, forms, film look / depth world,
     what other pages already chose), only the page's task in the user message; the home writer alone until it
     streams. `put_page` is fixed to the writer's page (key, path, title), checked and saved under one lock, and refuses
     an `unsplash:` photo another page already uses. Site-wide `done` rules become page checks (its assigned forms
     placed; pictures advisory). They start once the direction exists (they need the family's rules).
  4. Media: keys are unique across the site (a key another page holds is refused); at most 6 clips a site; encodes run
     through a queue, 2 at a time; depth pictures and model renders through their own small queues. `choose_video`
     waits for the film look instead of refusing.
  5. A composer per page the moment its words land; at save time, if the page's words changed meanwhile, it doesn't
     save (the queued recompose does). Done or failed, the page is written to `pages/<key>.json` (v + 1).
  6. When every page is in: the plan checks (`planProblems`, clips ready, contrast), `spec.check`, exit.
- **BUILD (`build-run --follow <specDir>`):**
  1. Waits for `design.ready` and `shell.ready` (up to 8 min), then scaffolds without touching `src/sections`
     (placeholder routes), prints `site.scaffolded`; the worker starts the site.
  2. The writers' system prompt is built once (kit, look, language, direction, pieces, site map, forms, config) and
     stays cached. Header and footer writers start at once.
  3. A growing writer pool (8 at once, `close()` at `spec.end`). Every second: each new `pages/<key>.json` gets
     `addPageRoutes` (its route, its missing section stubs, its stale section files removed) and its sections join the
     pool; a newer `v` is taken once that page's in-flight sections land, and only sections whose hash changed are
     written again.
  4. Media are synced per key (copy to a temp name, rename), only keys with a record, whenever the records change;
     sections with media still preparing go to the back of the pool.
  5. A page whose sections are all ready is photographed once (`site.page` with `shot`).
  6. At `spec.end` (ok) with the pool empty: the whole plan is re-read, blocks judged, the final pass, the library
     `prepare` starts, `result.json`, the save. A failed `spec.end` stops the build.
  7. `build.agent` events for section writers (`w1`…`w8` slots) and fixers, so the agents can be shown.
- **Stop / Retry:** stopping either stops both. Retry of the SPEC stays a one run (the prepared design re-applies; pages
  already written and composed for the same Brief version are kept). "Build again" after a passed SPEC works on the
  finished plan; without `--follow`, a plan with empty pages is refused ("the plan didn't finish"). `approveSpec`
  refuses a SPEC approved with its Brief that already has its BUILD. After an API restart the message is the site's.
- **Concurrency:** a queued website SPEC may start while the only running job of its project is its LOOK, even at
  concurrency 1. The companion is registered with the worker's runs (shutdown and cancel reach it).

### 4.4 The UI (after the engine passes its real runs)
The build card in the chat, the Brief in a side panel, the website Build theater on `/spec` — as in the approved plan,
Part B. Sample words (§16) move to the Ready panel and the Preview, since there is no plan approval to show them before.

## 5. Review rulings (2026-11-22, they win over the above where they differ)

- **R1. Websites from a URL stay on the two-step path in v1.** Their design comes from the old site in one step, their
  pages come from the reference, their content agent reads up to 120k characters of the old site, and no budgeted run
  covers them. `prepareLook` and the one run skip a Brief with `source`. (The approved plan said "the URL path
  included"; this narrows it. Cost if wrong: URL sites keep the Plan approval for now.)
- **R2. The SPEC keeps a design fallback** (the app's rule "the SPEC never designs" is kept for the normal case): a LOOK
  that ends without a look must not fail the run when its direction exists.
- **R3. Media sync is per key and never deletes the folder** (`scaffold.ts` sync functions rmSync whole folders today,
  which 404s a running site); this, not the broken-picture check, is why pending media need care. A missing clip
  renders a plain surface (`BackgroundVideo.tsx:30`).
- **R4. The BUILD reads pages from `pages/<key>.json`, never from `plan.json`** (which can hold a page mid-composition).
- **R5. The first scaffold never deletes `src/sections`** (`writeRoutes` would, losing kept sections on a retry).
- **R6. `writeAtomic` uses unique temp names**; the BUILD doesn't rewrite the spec's `brief.json` in follow mode.
- **R7. Clip budget and encode queue** (6 clips, 2 encodes at a time): many parallel writers would otherwise start many
  encodes at once, the cause of the 14–25 min plans. AV1 timing is measured for free first (`footage.ts` on cached clips);
  a usable record after H.264 is a later option.
- **R8. Continue isn't offered for sites in v1** (`resumeInfo` reads the app's `progress.json`); Retry and Build again
  keep finished work instead.
- **R9. The design key leaves out name, one-liner, contact and pages** (the usual form answers).

## 6. Left to the builder
Lane ids and labels, the exact question wording, queue sizes within the stated limits, the follow loop's file
watching, and the theater's node visuals (within the app theater's vocabulary).
