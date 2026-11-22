# Studio app flow revamp — a livelier composer, a build card in the chat, and the Build theater

> Approved 2026-11-21 ("yes, use auto mode, don't commit, just update files"). The two planning reviews confirmed the
> design; their corrections are in "Review corrections" below and win over anything above them.

## Review corrections (folded in)
- **Camera:** fly with `getViewportForBounds(rect, w, h, minZoom, maxZoom, perSidePadding)` + `setViewport(vp,
  {duration, interpolate: 'smooth'})` (per-side insets keep clear of the HUD); never `await` a flight (it never resolves
  when interrupted): a flight id + `onMoveEnd`. The person takes the camera on `onMove={(e) => e && …}` (not
  `onMoveStart`, which fires on a click). `minZoom` ≈ 0.05 for the finale; `translateExtent` unlimited.
- **No `onlyRenderVisibleElements`** (it mounts/unmounts mid-flight). Instead: nodes carry `width`/`height`/`handles` and
  are reused when unchanged; fast state (drafts, reveal phases, zoom band) lives in a small zustand store read per node,
  never in `setNodes`; drafts throttled to 250 ms per page and only for on-screen pages (IntersectionObserver); level of
  detail by zoom band (far: screenshot or a flat card in the app's colours); `content-visibility:auto` on heavy bodies;
  `will-change: transform` on the viewport only during programmatic flights.
- **No `motion` dependency.** CSS keyframes (`pathLength={1}` draw, stepped clip-path typing, `world-grow` morph,
  clip-path wash, `@property --stage-accent`) + small hooks (counters via refs, `useReducedMotion` with
  `useSyncExternalStore`). Reveal = mount with an entry flag that settles after ~1 s, so remounts never replay.
- **Layout:** regions packed in rows by the stage's aspect; reserved boxes only grow; live runs lay out from `spec.plan`
  up front; re-layout debounced 250 ms and never during a flight; finished runs and replays lay out the final set once.
  ELK in a worker (`elkjs/lib/elk-api` + `elk-worker.min.js`), falling back to the bundled build.
- **Morph:** one beat when the first writer starts; card and frame share one aspect (e.g. 288×198 → 384×264); area
  connectors are one SVG "bus" per area inside its backdrop node (not React Flow edges); `PageSketch` gets a `width` prop.
- **Director:** t0 = `spec.approvedAt`; milestones (plan, schemaDone, workflowsDone, look, seedMade, seedLoaded, frame,
  mapAt[page], firstWriter, shotAt[page], allPagesReady, app, done, stopped); a schedule with `pace = clamp(50 / sum,
  0.85, 1.4)`; **never early** (a performed scene waits for its data), **site map never more than 10 s late** (beats after
  the frame squeeze into [F, F + 10 s] with floors, else a 2 s montage), **never claim done early**, Skip collapses the
  rest; camera focus on Pages is a pure function of t (cycle every 4 s; a new screenshot takes it for 2.5 s).
- **Clock:** live `t = max(prev, now − skew − t0)` at 10 Hz in performed scenes and 2 Hz live, paused when hidden;
  replay compresses idle gaps outside the protected performance window (1× / 2× / 4×); `usage` events become a cost
  series; refold only when the visible event count changes and reuse unchanged page objects (the existing reducers stay
  as they are).
- **Honest labels:** generator lanes (schema/workflows "from your brief", seed, check, `checker`) say "no AI"; the check
  lane counts as AI only while it is "Fixing"; mappers, writers, fixer, screens and look agents are AI.
- **Late look:** demo data plays before the look; the look becomes a live beat fed by the LOOK job's own stream; writers
  wait for it, and the caption says so; when it lands, a 2.5 s cut-in plays and the sketches re-skin.
- **Build card:** look state ready / preparing / stale / none (`lookKey`), demo state by `demoKey`, counts via the
  skeleton compiler moved to `lib/studio/skeleton.ts`; Approve seeds the jobs/project caches before navigating (no lock
  flash); states ready / short / blocked / approved ("Watch the build").
- **Brief sheet:** `BriefSections` extracted from the Brief page (with an `idPrefix`), the sheet `w-[min(72rem,100vw)]`,
  opened by the card, by the outline's "Open the full brief", and by `?brief=open`.
- **Route:** `useTheaterOn(slug)` shared by the page and `ProjectFrame`; `?view=details` shows today's page unchanged;
  `?watch=<specJobId>&speed=4&from=40` replays a finished run (`&sim=1` releases events by `at`, exercising the live path).
- **No tests** (the repo's rule): verification is replays in the browser and type/lint checks.

## Context

Studio's app path (home composer → interview chat → Brief → Approve → Build tab → Preview) works, but it reads as a quiet
document: tiles, tabs and lists. The person wants it to feel like watching a skilled team build their app, so they stay
interested and it looks professional:

- **The prompt moment** (home composer) and **the interview chat** feel more alive and professional.
- **The chat ends in a compact build card**: what will be built, **Approve and build** right there; the Brief opens only if
  they click (no automatic jump to the Brief page).
- **After Approve, one canvas with a moving camera** performs the build: the schema draws itself, then the workflows, the
  look, the demo data (all already made within ~1 s of Approve or before it, so they are *performed* at a watchable pace),
  then the site map and the pages render **live**, with many agents visibly working in parallel.
- **The engine stays exactly as it is.** Everything is in `studio/web`. No edits to `studio/api`, `studio/builder` or
  `studio/shared` (which also means no dev-API restart that would kill a running build).

Decisions taken with the person (2026-11-21): stage layout **one canvas, camera moves**; style **Studio's own look, motion
leads** (written exception to the 150–200 ms motion rule for the Build stage only); "prompt" means **both** the home
composer and the interview chat.

Verified facts this rests on:
- Every artifact already reaches the browser: `spec.entity` per table, `spec.workflow`, `spec.look`, `spec.seed`,
  `spec.screens` (whole plan each time; diff `pages[].map` for "mapped"), mapper lanes `build.agent map-N`, `build.page`
  states (planned → writing `by: wN` → checking → fixing → ready/failed; recipes go straight to ready), `build.draft` live
  sketches, `build.shot`, `build.app`. Stored events carry `seq` + `at` and replay from the start on (re)connect.
- The Brief already holds, before Approve: the look (`data.look.tokens`), the exact demo rows (`data.demo.seed.catalog`,
  `logins`, `counts`), and a skeleton the browser can compile (`compileSchema`, `compileWorkflows` from `studio-shared`).
- Real timing (8 runs): data model + workflows 0–0.6 s; look immediate (when the Brief's look still fits); demo data in the
  check phase; **site-map frame +52–100 s**; mapping 10–22 s; writers start as maps land; screenshots +100–244 s; ready
  ≈ 3–4 min. So a ~45–60 s performance of the four ready-made parts fills time that is waiting anyway.

## What the person sees

### 1. Home — "What are we building?" (`studio/web/src/app/(app)/page.tsx`)
- The empty composer **types example apps** into its placeholder (typewriter, pause, erase, next); stops on focus/typing.
- Starters become **three starter cards** (drawn miniature via existing `AppThumb` in a starter accent + the line); a click
  types the line into the composer, then begins.
- The 4-step aside draws its connecting line once on load (one orchestrated moment, not per-element effects).
- **Starting** state: the composer settles into a quote of what they wrote, with honest steps
  ("Naming your project…" → "Opening the interview…") while `POST /projects` (≤12 s) runs.

### 2. Interview chat (`studio/web/src/app/(app)/p/[slug]/page.tsx`)
- Studio's read-back types in (exists); **a live coverage ring** beside "Writing the brief" fills as the brief is
  patched (the page already computes coverage from the patched brief, so no stream change is needed); "Noted" lines land
  and the outline row flashes (exists). The question form stays as it is (already tabbed, keyboard-driven).
- The outline's "Open the full brief" opens the same Brief sheet instead of leaving the chat.
- **The build card** replaces "The brief is written" at the end (skeleton briefs; older briefs keep today's link):

```
Studio   PawMarket                                         ▮▮▮▮▮▮  Abril Fatface · Rubik
         A marketplace where members list pets, buy and review sellers.
         1 role   6 records   3 workflows   24 screens   78 demo rows · 9 people
         [ Approve and build ]   Open the brief        Studio decided 7 things for you ▾
```
  - Counts tick up as the card arrives. The look strip shows the Brief's prepared look (shimmers "Designing the look…"
    while the LOOK job runs; hidden if none).
  - Approve gating reuses `approveState()` (`components/studio/brief/chrome.tsx`): short/blocked → the reason + **Open the
    brief** as the primary action.
  - **Open the brief** opens a wide right-side Sheet with the full, editable Brief (same body as the Brief page, extracted)
    and its own Approve.
  - Approve → `useApproveBrief` → `/p/<slug>/spec` (the theater). No automatic redirect to `/brief` when the interview ends.

### 3. The Build theater (`/p/<slug>/spec`, one-run builds)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ PawMarket · Build #3 · building 1:12 · $1.40            Details · Skip · Stop │ slim bar
│ Data model ━━ Workflows ━━ Look ━━ Demo data ━━ Site map ━━ Pages ━━ Launch    │ scene rail
├───────────────────────────────────────────────────────────────┬──────────────┤
│ The site map                                                  │ Agents · 9   │
│ 36 pages in 3 areas · 4 mappers at work                       │ ▁▂▄▇█▇ busy  │
│                                                               │ Data      ✓5 │
│        ONE canvas (pan/zoom); the camera flies region to      │ Site map     │
│        region; regions stay on the canvas once made           │  Planner  ✎  │
│                                                               │  Mapper 1 ✎  │
│                                       ┌ close-up ┐            │ Pages        │
│                                       │ Writer 3 │            │  Writer 1 ✎  │
│                                       └──────────┘            │  Writer 2 ✎  │
├───────────────────────────────────────────────────────────────┴──────────────┤
│ (avatar) Mapping 20 pages, several at once — writers start on each as it lands │ now-line
└──────────────────────────────────────────────────────────────────────────────┘
```

World layout (two rows, so the finale overview fits 16:9):
```
[ Data model ][ Workflows ][ The look ][ Demo data ]
[ Site map → becomes the page wall ...................... ][ Launch ]
```

Scenes (performed = already made, paced; live = real time). Nominal timings at 1× (n = tables, m = workflows,
k = record types); camera flights between regions 1.2–1.6 s, smooth zoom:
| Scene | Kind | What happens | Caption (sentence case, live counts) |
|---|---|---|---|
| Opening | 2 s | the canvas fades in; the camera waits where the first table will be | "Building PawMarket" |
| Data model | performed, clamp(3 + 0.9·n, 6, 16) s + 2 s | final layout computed first, then each table draws in place: outline strokes on, name types, key columns rise 40 ms apart, PK/FK marks pop; its links to earlier tables draw as ink lines. n ≤ 8: the camera eases to the first few tables, then frames the region; n > 8: the camera holds the region and the table being drawn is highlighted (no hopping). Built-in sign-in tables join last, muted | "6 tables and 9 links, compiled from your brief" |
| Workflows | performed, clamp(2 + 3.2·min(m,3), 5, 12) s | largest machine first: states appear along the happy path 120 ms apart, moves draw, a token walks the happy path once, role chips pop; machines beyond 3 draw as small thumbnails | "3 workflows: how a listing, an order and a sign-up move" |
| The look | performed, ≈9 s | swatches drop in with names and hex, "Aa" in the heading face, the app's name set in it, a sample page drawn in ink is **washed in the app's colours** (one clip-path sweep); then the stage's accent turns into the app's primary | "PawMarket's colours and type" + the direction in a few words |
| Demo data | performed, clamp(3 + 0.9·k, 6, 12) s | a mini table per record type, real rows type in 70 ms apart (the Brief's `demo.seed.catalog`), counters tick to totals; the demo people appear as cards | "78 demo rows and 9 people you can sign in as, made from your brief" |
| Site map | live | area blocks + page cards appear as the planner drafts them (`spec.draft screens`), mapper avatars sit on the pages they map, mapped pages fill with section wires | "36 pages in 3 areas · 4 mappers at work" |
| Pages | live | the same page nodes grow into browser frames: writer sketch drawing in (`build.draft`) → checking → fixing → screenshot; a close-up monitor (overlay) cycles through pages being written | "14 of 36 pages ready · 12 writers at work" |
| Launch | live | checklist (checked → generated → starting), the home page frame comes forward; **finale**: the camera pulls back over everything made; the Ready panel slides in | "Checking every page, then starting PawMarket" → "PawMarket is live" |

A typical app (6 tables, 3 workflows, 6 record types) performs in ≈45 s, inside the real 52–100 s before the site map
lands. During the performance the small Studio figure (the existing drawn avatar) "draws" beside the item on stage.

Rules: the performed scenes compress when real work is ahead (live scenes never more than ~10 s late); **Skip** jumps to
live; the person can pan/zoom any time ("Follow live" returns); scene chips fly there; a reload mid-run picks up where the
clock is; a finished build opens on the final overview with **Watch the build** (replays stored events on a virtual clock,
long idle gaps shortened, 1× / 2× / 4×);
**Details** shows today's tabs (Sitemap, Schema, Workflows, Look, Demo data, Files, change box) unchanged.

Agents rail: every agent in three groups (Data · Site map · Pages) with the drawn avatar acting out its state, model,
current task (typed when it changes), elapsed time; finished agents fold into a count; a sparkline of how many work at
once. Honest labels: data-side lanes made by the generator say "From your brief · no AI". Hover an agent → its page lights;
click → the camera flies to it. The now-line is always the real current activity (`nowOf()` from `run-stage.tsx`).

Ready / stopped: Ready panel = existing `ReadyCard` (home page frame, Open your app, sign-ins, Simplified, page check) +
**Watch the build**. Stopped panel = existing `Stopped` (Continue from here / Build again).

## Visual language (Studio's look, motion leads)
- Paper, ink and oxblood stay (`globals.css` tokens, Newsreader / Geist / Geist Mono, hairlines). The canvas is a drafting
  table: things are **drawn in ink**, then **painted in the app's own colours** once the look scene plays (a registered
  `@property --theater-accent` transitions to the app's primary).
- Motion vocabulary (the written exception, Build stage only): draw (stroke-dashoffset 400–900 ms), type (titles/labels in
  focus), rise (existing `spec-node-in`), count (≤800 ms), wash (one clip-path colour sweep), camera flights (1.2–1.8 s).
  Transforms, opacity, stroke and clip-path only. No glows, gradients, sparkles, emoji.
- Reduced motion: end states, instant camera cuts with a 150 ms crossfade, still avatar poses, counters jump.
- Responsive: ≥1280 full layout; tablets drop the rail into a drawer; phones get the canvas + scene rail + a bottom sheet
  for agents.

## Architecture (UI only)

- **One `ReactFlow` instance is the world and the camera.** Installed `@xyflow/react` 12.11.2 / `@xyflow/system` 0.0.79
  already supports `fitView({nodes, duration, ease, interpolate: 'smooth'})`, `fitBounds`, `setCenter`, `setViewport`
  with the same options (`interpolate: 'smooth'` = d3 zoom "fly"). Every table, state, swatch board, data table, person,
  area and page is a custom node; regions are laid out once (ELK per region, existing options from `erd-live.tsx` and
  `workflow-live.tsx`) at fixed world offsets; reveal flags from the director drive CSS keyframes inside nodes.
  `onMoveStart(event, viewport)` gets `null` for programmatic moves and a mouse/touch event for the person's, which is
  how following stops; `onlyRenderVisibleElements` keeps off-screen regions cheap; `nodesFocusable={false}` (the
  captions, rails and **Details** carry the accessible content).
- **Director (pure) + clock (hook).** The director turns `SpecState` + `BuildState` + live drafts + the Brief into what
  is on stage at time *t*: scene, per-node reveal phase, camera target, captions, rail states. The clock is the wall clock
  since Approve when live, a virtual clock when replaying stored events (their `at`), and jumps on Skip. Performed beats
  compress when real work is ahead.
- **Data per scene:** data model + workflows from `spec.entity` / `spec.workflow` (else the Brief compiled in the
  browser); look from `spec.look` / the Brief's `look.tokens` / `build.design`; demo rows from the Brief's
  `demo.seed.catalog` (+ `spec.seed` counts and logins); site map from `spec.screens` + live `spec.draft screens` + mapper
  agents; pages from `build.page` + `build.draft` + `build.shot`; launch from `BuildState.stage`, `done`, `project.preview`,
  `useJobQa`.
- **Reuse, not rebuild:** renderers are lifted out of `erd-live.tsx` (table card, sizing), `workflow-live.tsx` (state pill,
  ELK-routed moves, `happyPath`), `sitemap-view.tsx` (`SectionWire`, `KindWire`, `asPage`, `routine`, `cardState`),
  `page-sketch.tsx`, `look-view.tsx`, `seed-view.tsx` (cell formatting), `build-stage.tsx` (`ReadyCard`, `Stopped`,
  `BrowserFrame`), `run-stage.tsx` (`nowOf`, `useFollowingBuild`, stop/again/resume), `avatar/*`. The old tabs keep using
  them unchanged (behind **Details**).

## Files
New (all under `studio/web/src`):
- `lib/studio/theater/`: `timeline.ts` (merge SPEC + BUILD stored events by `at`, incremental folds), `director.ts` (beats,
  `showAt`, catch-up, captions, rail), `clock.ts` (`useTheaterClock`: live / replay / skip / speed), `agents.ts` (working
  intervals, concurrency series, honest labels), `world.ts` (region layout + node/edge builders).
- `components/studio/theater/`: `theater.tsx` (shell), `world.tsx` (ReactFlow world + camera controller), `nodes/*`
  (table, state, look, data-table, person, area, page), `edges/*` (relation, move, area-link), `scene-rail.tsx`,
  `agents-rail.tsx` (+ sparkline), `caption.tsx`, `now-line.tsx`, `close-up.tsx`, `ready-panel.tsx`, `stopped-panel.tsx`.
- `components/studio/interview/build-card.tsx`; `components/studio/brief/brief-document.tsx` (the Brief body, extracted
  from `brief/page.tsx`) and `brief-sheet.tsx`; `components/studio/home/typewriter.tsx`, `starter-cards.tsx`.

Changed:
- `app/(app)/p/[slug]/spec/page.tsx`: the theater when `oneRunOf()` is on; **Details** shows today's views.
- `components/studio/shell/project-frame.tsx`: a stage mode for the one-run Build tab (full width, slim header).
- `app/(app)/p/[slug]/page.tsx`: build card, Brief sheet, live coverage ring, no auto-redirect; `NextStep` copy.
- `app/(app)/p/[slug]/brief/page.tsx`: renders `BriefDocument`.
- `app/(app)/page.tsx`: composer polish.
- The reused components above: exports only, no behaviour change.
- `app/globals.css`: theater keyframes, `@property --theater-accent`, reduced-motion rules.
- `studio/web/package.json`: `motion` (same major as `studio/sitekit`), for overlays, counters and the card/composer
  sequences only; in-node reveals stay CSS.
- Docs: `docs/superpowers/specs/2026-11-21-studio-build-theater-design.md` (this design), the motion exception in
  `docs/superpowers/specs/2026-10-30-studio-design.md` §8, and the Build page paragraph in `studio/README.md` §3.3.

## Build order (each step verified by replaying a real past build; backup refreshed after every step)
0. Save this design as `docs/superpowers/specs/2026-11-21-studio-build-theater-design.md` and turn it into the
   step-by-step plan (`superpowers:writing-plans`), per the repo's pipeline.
1. Timeline + clock + director, with a replay harness on a finished run (PawMarket / Handset Hub, no spend).
2. The world canvas: regions, camera following the director, scene rail, agents rail (real data), now-line, Skip,
   Follow live, Details.
3. The four performed scenes (data model, workflows, look + accent change, demo data).
   **Checkpoint with you:** a GIF and a live replay link before the rest is built.
4. Live scenes: site map, the pages wall morph + close-up, launch + finale, Ready / Stopped panels, Watch the build.
5. Interview: build card, Brief sheet, coverage ring, no auto-redirect.
6. Home composer.
7. Reduced motion, dark mode, 390 px, 60-page performance pass.
8. Docs; one real build end to end (with your go-ahead).

Working rules: edit the main checkout on the current branch; no commits unless asked; refresh
`.git/claude-backups/<time>/` after every step; nothing in `studio/api`, `studio/builder`, `studio/shared`.

## Risks and how they are handled
- **Re-animating on remount.** Nodes mount when the camera brings them into view; their reveal animation is keyed to the
  time the director revealed them, not to mounting, so anything older renders its end state.
- **The camera fighting the person.** A move started by the person (`onMoveStart` with an input event) stops following;
  **Follow live** resumes it. Programmatic flights never start while the person is dragging.
- **Late look.** If the LOOK job is still running at Approve, the look scene shows the existing "Deciding" state with the
  LOOK job's live thinking, and the director moves on and returns when `spec.look` lands.
- **Big apps (60+ pages, 25+ tables).** Performed beats have caps; the camera holds a region instead of hopping; only
  visible nodes render; sketches below a zoom threshold draw as plain cards.
- **Reload mid-run.** The clock is time since Approve, so a reload continues the performance at the beat it would be on,
  or lands straight on the live scene once the performance window has passed; **Watch the build** replays it all.
- **Stopped / failed / continued.** The Stopped panel offers Continue from here / Build again; continuing stays in the
  theater, which follows the newest Build.
- **Old briefs without a skeleton** keep today's two-step Spec page untouched.

## Verification
- `bun --cwd studio/web lint`; `bunx tsc --noEmit -p studio/web`.
- Replay real past runs in the browser (no spend): a finished one-run project's `/p/<slug>/spec` → **Watch the build**;
  screenshots + a GIF of each scene (Chrome extension), light and dark, 1440 and 390 px, reduced motion forced via a debug
  param.
- One real build of a small brief to see the live path end to end (≈$4 API-equivalent) — with the person's go-ahead.
- Regression: non-skeleton briefs (two-step Spec page), History job page, Preview untouched.

## Non-goals / anti-goals
- No engine, API, builder or shared-package change; no new events.
- Not a re-skin of Studio; no change to the interviewer's wording.
- Anti-goal: a performance that lies — the scene may be paced, but the agents rail and the now-line are always real, and
  nothing is shown as done before it is.
- Anti-goal: motion that slows the person down — Skip, Follow live and Details are always one click away.
