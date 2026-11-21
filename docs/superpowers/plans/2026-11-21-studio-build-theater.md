# Studio Build Theater Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> This repo's rules replace two of the skill's defaults: **no tests** (CLAUDE.md: verification is replays in the browser
> plus type/lint checks) and **no commits** (the person keeps work uncommitted: refresh the backup instead).

**Goal:** Make Studio's app path engaging and professional: a livelier home composer, a build card with Approve in the
interview chat (the Brief in a side sheet), and a Build "theater" — one canvas with a moving camera that performs the
ready-made data model, workflows, look and demo data, then shows the site map and the pages being written live, with
every agent visible.

**Architecture:** UI only, in `studio/web`. A pure director turns the run's stored/live job events (SPEC + BUILD chain +
LOOK) and a clock into a frame (scene, reveal times, camera target, captions, rail). One `ReactFlow` instance is the
world and the camera; nodes are the existing renderers lifted into shared modules; a HUD sits over it. The Brief page's
body is extracted so the interview can open it in a sheet.

**Tech Stack:** Next.js 16 app router, React 19.2, TanStack Query 5, zustand 5, `@xyflow/react` 12.11.2
(`@xyflow/system` 0.0.79), `elkjs` 0.12, Tailwind 4, `studio-shared` (workspace).

**Spec:** `docs/superpowers/specs/2026-11-21-studio-build-theater-design.md` (its "Review corrections" win over the rest).

## Global Constraints
- Only `studio/web/**` and docs change. Nothing in `studio/api`, `studio/builder`, `studio/shared` (editing those
  restarts the dev API and kills running builds). No new events, no engine change.
- No new dependencies (no `motion`); CSS keyframes + small hooks.
- No commits. After every task: `bash .git/claude-backups/backup.sh`.
- Look: Studio's tokens (`globals.css`), Newsreader / Geist / Geist Mono, hairlines. Motion vocabulary on the Build stage
  only: draw (stroke 400–900 ms, `pathLength=1`), type (stepped clip-path), rise (`spec-node-in`), count (≤800 ms), wash
  (one clip-path sweep), camera flights (600–1800 ms, `interpolate: 'smooth'`). Transforms, opacity, stroke, clip-path
  only. No glows, gradients, sparkles, emoji, "AI" badges.
- Reduced motion: end states, instant camera cuts (≤150 ms crossfade), counters jump, still avatar poses; performed
  scenes scaled to 0.25 (each ≥1.5 s).
- Copy: sentence case, plain words, active voice; honest labels ("From your brief · no AI" for generator lanes).
- Timing constants (from the spec): pace = clamp(50 / Σ natural, 0.85, 1.4); site map never > 10 s late; Pages enter at
  max(frameShown + 8 s, firstWriter), never later than firstWriter + 10 s; close-up cycles every 4 s, a new screenshot
  holds it 2.5 s; drafts throttled to 250 ms per page; clock ticks 10 Hz performed / 2 Hz live.
- Verification targets: a finished one-run project (PawMarket, SPEC job `cmwqny7ir04rae9r9npycg71s`; Handset Hub
  `cmwqnnfuj042xe9r9p14crpzo`) through the real API (Studio web :3200, API :3201), with the Chrome extension.
- Type/lint: `cd studio/web && bunx tsc --noEmit -p .` and `bun run lint` — no new errors in touched files.

## Review Focus
1. **Reload mid-run** (t≈20 s and t≈150 s, and `?watch&sim=1` reloads): the performance continues at the right beat or
   lands on the live scene; nothing already revealed replays its entrance. → Task 3, Task 6 checks.
2. **Late look** (LOOK job still running at Approve): demo plays before the look; the caption says writers wait for it;
   sketches re-skin when it lands. → Task 3 check (synthetic milestones), Task 5 check.
3. **The person grabs the camera mid-flight:** following stops at once, no snap-back, Follow live resumes. → Task 4.
4. **Big apps** (≥40 pages, ≥20 tables, `?stress=60`): no jank during flights (≥50 fps target), the camera holds
   regions instead of hopping, far zoom shows screenshots or flat cards. → Task 9.
5. **Stopped / continued build:** the Stopped panel; Continue from here stays in the theater following the newest Build;
   a failed SPEC offers Build again. → Task 6.

---

### Task 1: Shared renderers and helpers (no visual change)

**Files:**
- Create: `studio/web/src/components/studio/spec/erd-model.ts`, `studio/web/src/components/studio/spec/workflow-model.ts`,
  `studio/web/src/lib/studio/skeleton.ts`
- Modify: `components/studio/spec/erd-live.tsx`, `spec/workflow-live.tsx`, `spec/sitemap-view.tsx`,
  `build/build-stage.tsx`, `build/page-sketch.tsx`, `run/run-stage.tsx`, `brief/skeleton.tsx` (all under
  `studio/web/src/`)

**Interfaces — Produces:**
- `erd-model.ts`: `erdDoc(state: SpecState, opts: { showBase: boolean }): { tables: {table: ErdTable; entity?: RawEntity}[]; relations: ErdRelation[] }`,
  `shownColumns(t: ErdTable, detail: 'keys'|'all'): ErdTable['columns']`, `tableSize(t: ErdTable, detail): {width; height}`,
  `ERD_LAYOUT` (the ELK options now in erd-live), `MONO`, `ROW`, `HEAD`.
- `erd-live.tsx` exports `TableFace` (the body of `TableCard`, props `{table, entity?, detail, enter, fresh, issues, dim, selected, ghost}`) and `RelationLine`.
- `workflow-model.ts`: `happyPath(m: Machine): MachineTransition[]`, `nodeWidth(label: string): number`, `NODE_H`,
  `labelWidth(t)`, `rounded(points, r?)`, `arrowHead(points, size?)`, `layoutMachine(m: Machine): Promise<{ positions: Record<string,{x;y}>; routes: Record<string, {points; label?}>; size: {w;h} }>`.
- `workflow-live.tsx` exports `StatePill`, `MoveLine`.
- `sitemap-view.tsx` exports `SectionWire`, `KindWire`, `cardState`, `plainTitle`, `asPage`, `routine`, `whoSees`, `byWords`.
- `build-stage.tsx` exports `BrowserFrame`, `PagePicture`, `PageBadge`, and `ReadyBody` (ReadyCard's right column).
- `page-sketch.tsx`: `PageSketch` gains `width?: number` (skips its ResizeObserver when given); `Part` memoised.
- `run-stage.tsx` exports `partsOf`, `nowOf`, `WEIGHT`.
- `lib/studio/skeleton.ts`: `compileSkeleton(b: Brief): { roles; entities: RawEntity[]; workflows: RawWorkflow[]; problems: {where; message}[] } | null` (moved from `brief/skeleton.tsx`, which now imports it).

- [ ] **Step 1:** Move the pure parts out as listed; the components import them back. No behaviour change.
- [ ] **Step 2:** Verify: tsc/lint clean for touched files; in the browser, PawMarket's `/p/<slug>/spec` (today's page)
  Schema, Workflows and Sitemap tabs and the Brief's skeleton section look as before (screenshots before/after).
- [ ] **Step 3:** Backup.

### Task 2: Run events, timeline and milestones

**Files:**
- Create: `studio/web/src/lib/studio/theater/types.ts`, `timeline.ts`, `milestones.ts`, `use-run-events.ts`
- Modify: none

**Interfaces — Consumes:** `subscribeJob`, `useJobs`, `useJob`, `oneRunOf` (`lib/studio/api.ts`, `lib/studio/one-run.ts`);
`foldSpec` (`lib/studio/spec-state.ts`), `foldBuild` (`components/studio/build/build-state.ts`).
**Produces:**
- `types.ts` (every theater type lives here; Task 3 adds `Sizes`, `RevealPlan`, `Schedule`, `Frame`, `RunEnd =
  { kind: 'running'|'ready'|'stopped'|'failed'; at: number|null }`): `SceneKey = 'intro'|'data'|'workflows'|'look'|'demo'|'sitemap'|'pages'|'launch'`;
  `RegionKey = 'data'|'workflows'|'look'|'demo'|'pages'|'launch'`; `Milestones` (ms since
  t0: `plan, schemaDone, workflowsDone, look, seedMade, seedLoaded, frame, mapsDone, firstWriter, firstShot,
  allPagesReady, app, done, stopped`, each `number|null`, plus `mapAt: Record<string,number>`, `shotAt:
  Record<string,number>`, `lookMode: 'brief'|'prep'|'designing'|null`); `RunEvents = { t0: number; spec: StoredJobEvent[];
  builds: { job: Job; events: StoredJobEvent[] }[]; look: StoredJobEvent[]; drafts: { pages: PageDrafts; screens:
  ScreenPage[]|null; look: DesignTokens|null; thinking: string|null }; ended: boolean; skew: number }`.
- `timeline.ts`: `visible(events: StoredJobEvent[], tAbs: number): number` (count by binary search on precomputed `at`);
  `compressTimeline(times: number[], protect: [number, number], maxGap = 6000, shown = 2000): { toVirtual(ms): number; toReal(ms): number; end: number; breaks: {at: number; skipped: number}[] }`;
  `costAt(events, tAbs): number` (usage events stripped into a series).
- `milestones.ts`: `milestonesOf(ev: RunEvents): Milestones` (seed lane: first `done` = made, later "rows in the database" = loaded; frame = first `spec.screens`; mapAt from diffing `pages[].map` across `spec.screens`; firstWriter = first `build.page` writing; shotAt from `build.shot`).
- `use-run-events.ts`: `useRunEvents(slug: string, opts: { watch?: string; sim?: boolean }): RunEvents | null` —
  subscribes to the SPEC, every BUILD of the run (`ref` chain: companion and continuations up to the next SPEC) and the
  LOOK job overlapping the SPEC's start; buffers per animation frame; drafts throttled to 250 ms per page; `watch` uses a
  finished run's stored events; `sim` releases them by `at` at 1×. t0 = `spec.approvedAt`.

- [ ] **Step 1:** Implement the four modules.
- [ ] **Step 2:** Verify: a temporary debug panel (`?theater=1&debug=1`, removed in Task 7) on PawMarket prints
  milestones; they match the job folder's file times (frame ≈ sitemap.done minus mapping, data.ready ≈ seedLoaded).
- [ ] **Step 3:** Backup.

### Task 3: Schedule, director, clock, agents

**Files:**
- Create: `studio/web/src/lib/studio/theater/schedule.ts`, `director.ts`, `use-theater-clock.ts`, `agents.ts`,
  `use-reduced-motion.ts`

**Interfaces — Consumes:** Task 2 types; `SpecState`, `BuildState`.
**Produces:**
- `schedule(s: Sizes, m: Milestones, o: { skipAt: number|null; reducedMotion: boolean }): Schedule` with
  `Sizes = { tables; relations; machines: {key; states; moves}[]; other; art: boolean; featured: {model; rows}[]; people }`,
  `Schedule = { beats: {scene; start; end; mode: 'performed'|'live'|'hold'|'cut-in'}[]; reveal: RevealPlan; performedEnd }`,
  `RevealPlan = { data: {tables: {id; at}[]; relations: {id; at}[]; baseAt}; flows: {machines: {key; at; states: {id; at}[]; moves: {id; at}[]; tokenAt?}[]}; look: {directionAt; swatches: {key; at}[]; typeAt; cardAt; washAt}; demo: {countsAt; rows: {model; i; at}[]; people: {email; at}[]} }`.
  Natural durations (s): intro 2 (holds for `plan`; "Starting…" after 8); data `3.6 + min(n·clamp(9/n, 0.4, 1.5), 12)`
  (n > 16: waves of `ceil(n/14)`, key columns only); workflows per machine `clamp(0.9 + 0.3·S + 0.2·T, 2.2, 5)`, after the
  4th 0.7 each, total [4, 16]; look 7 (+1 with art); demo [5, 10] (count bars 1.4, ≤3 tables × 4 rows at 0.22, ≤6 people at
  0.5, hold 1). Rules: never early, frame squeeze with floors (data 3, workflows 3, look 2.5, demo 2.5, else a 2 s
  montage), late look ⇒ demo before look + live look beat, Skip collapses the rest.
- `direct(i: { t; spec: SpecState; build: BuildState|null; drafts; m: Milestones; brief: Brief|null; ended: RunEnd }, s: Schedule): Frame`
  with `Frame = { scene; camera: {region: RegionKey; focus?: string; zoom: 'storyboard'|'region'|'item'}; caption: {title; line; who?}; map: {phase: 'drafting'|'frame'|'mapping'|'mapped'}; pagesFocus: string|null; launch: 'joining'|'checking'|'assembling'|'starting'|'ready'|'stopped'; rail: {scene; status: 'upcoming'|'playing'|'waiting'|'live'|'done'|'failed'|'skipped'; text}[]; hz: 10|2|0; canSkip: boolean; announce: string|null }`.
- `useTheaterClock(o: { mode: 'live'|'replay'|'sim'; t0: number; skew: number; end?: number; hz: number; compress?: ReturnType<typeof compressTimeline> }): { t; playing; speed; play(); pause(); seek(ms); setSpeed(1|2|4) }`
  (live: `t = max(prev, now − skew − t0)`, paused while hidden).
- `agentTracks(...)`: `{ id; group: 'data'|'map'|'pages'; label; who; kind: 'ai'|'generator'; intervals: {from; to: number|null}[] }[]`
  and `concurrency(tracks, buckets: number): {ai: number[]; gen: number[]}` (labels per the spec's table).
- `useReducedMotion(): boolean` (`useSyncExternalStore` on `(prefers-reduced-motion: reduce)`; `?motion=reduce` forces it).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Verify with the debug panel: `?watch=<PawMarket spec>&speed=4` steps through every scene in order;
  the performed scenes take ≈45–52 s at 1×; a seek to 20 s shows Workflows, to 150 s shows Pages; a synthetic
  `?debug-late-look=1` milestone override plays demo before look (Review Focus 2).
- [ ] **Step 3:** Backup.

### Task 4: The world canvas, camera and HUD shell (behind `?theater=1`)

**Files:**
- Create: `studio/web/src/components/studio/theater/build-theater.tsx`, `world-canvas.tsx`, `camera.ts`, `store.ts`,
  `world.ts` (region layout + node/edge builders), `nodes/region.tsx`, `hud/scene-rail.tsx`, `hud/caption.tsx`,
  `hud/now-line.tsx`, `hud/controls.tsx`, `hud/agents-rail.tsx`
- Modify: `app/(app)/p/[slug]/spec/page.tsx` (render `BuildTheater` when `?theater=1`), `app/globals.css` (theater section)

**Interfaces — Produces:**
- `world.ts`: `layoutWorld(input: { erd; machines; look; demo; site; stage: {w; h} }): Promise<{ regions: Record<RegionKey, {x; y; w; h}>; nodes: Node[]; edges: Edge[] }>`
  (rows packed by aspect, top-aligned, gaps 240 / 320; reserved boxes only grow; ELK via `elkjs/lib/elk-api` worker,
  fallback `elk.bundled.js`).
- `camera.ts`: `flyTo(rf, rect, o: { insets: {top; right; bottom; left}; duration?; reduced }): number` (flight id;
  `getViewportForBounds` + `setViewport(..., { interpolate: 'smooth' })`, duration 600–1800 ms by distance) and
  `cut(rf, rect, insets)`; `.world-flying` toggled for `will-change`.
- `store.ts` (zustand): `{ drafts: Record<pageId, Sketch[]>; zoomBand: 'far'|'mid'|'near'; follow: boolean; flight: number|null }`.
- `BuildTheater({ slug, project, run }: { slug: string; project?: Project; run: { spec: Job; builds: Job[] } })`.

- [ ] **Step 1:** Build the shell: grid `xl:grid-cols-[minmax(0,1fr)_20rem]`, height `calc(100dvh - 3.5rem - <slim header>)`;
  stage = `ReactFlow absolute inset-0` + HUD overlay (`pointer-events-none`, children opt in); agents rail as the second
  column (a Sheet below xl). ReactFlow props: `minZoom={0.05}`, `nodesFocusable={false}`, `edgesFocusable={false}`,
  `nodesDraggable={false}`, `onMove={(e) => e && stopFollowing()}`, `onMoveEnd` clears the flight.
- [ ] **Step 2:** Regions render as labelled backdrops; the camera follows `frame.camera`; scene chips fly to regions
  and pin; Follow live / Overview / Skip / Details / Stop controls; the now-line uses `nowOf()`; the agents rail lists
  tracks with avatars (`laneAvatar`) and the sparkline.
- [ ] **Step 3:** Verify (Chrome): replay PawMarket with `?theater=1&watch=…&speed=4`; the camera flies region to
  region; dragging mid-flight stops following with no snap-back, Follow live resumes (Review Focus 3); light and dark.
- [ ] **Step 4:** Backup.

### Task 5: The four performed scenes — **checkpoint with the person**

**Files:**
- Create: `components/studio/theater/nodes/table.tsx`, `nodes/state.tsx`, `nodes/look.tsx`, `nodes/seed-table.tsx`,
  `nodes/person.tsx`, `nodes/actor.tsx`, `edges/relation.tsx`, `edges/move.tsx`
- Modify: `app/globals.css` (`world-draw`, `world-type`, `world-wash`, `@property --stage-accent`)

**Interfaces — Consumes:** `TableFace`, `RelationLine`, `StatePill`, `MoveLine`, `layoutMachine`, `Swatch`/`LOOK`
(`look/look-view.tsx`), `useGoogleFonts`, `PageSketch` (+ `width`), seed `cell()` formatting (export from `seed-view.tsx`),
`RevealPlan`.

- [ ] **Step 1:** Data model: tables reveal at `reveal.data.tables[i].at` (outline draw, name type, key columns 40 ms
  apart), relations draw at their `at`; built-in tables join at `baseAt`; n ≤ 8 camera eases to the first tables then
  frames the region, n > 8 holds the region and highlights the table being drawn.
- [ ] **Step 2:** Workflows: states along the happy path, moves draw, one token run; extra machines as thumbnails.
- [ ] **Step 3:** Look: swatches + names + hex, "Aa", the app name in its heading face, an ink-drawn sample page washed
  in the app's colours (`world-wash`), then `--stage-accent` → the app's primary across the HUD and edges.
- [ ] **Step 4:** Demo data: count bars, rows from `brief.demo.seed.catalog` (when `spec.seed.counts` match, else
  `useSpecModel().seed.sample`), personas as people cards (name, role, story); the drawing avatar beside the item on stage.
- [ ] **Step 5:** Verify: replay PawMarket at 1×, record a GIF of the first 50 s (Chrome `gif_creator`), reduced-motion
  pass (`?motion=reduce`), dark mode. Send the GIF and the replay link to the person and wait for their reaction before
  Task 6.
- [ ] **Step 6:** Backup.

### Task 6: Live scenes, launch, finale and panels

**Files:**
- Create: `components/studio/theater/nodes/area.tsx`, `nodes/page.tsx`, `hud/close-up.tsx`, `hud/ready-panel.tsx`,
  `hud/stopped-panel.tsx`
- Modify: `app/globals.css` (`world-grow`)

**Interfaces — Consumes:** `SectionWire`, `KindWire`, `cardState`, `asPage`, `routine`, `whoSees`, `byWords`,
`BrowserFrame`, `PagePicture`, `ReadyBody`, `Stopped`, `useJobQa`, `Frame.map`, `Frame.pagesFocus`, `Frame.launch`.

- [ ] **Step 1:** Site map: area backdrops with an SVG bus, page cards appear from the live draft (`drafts.screens`)
  then the frame; mapper avatars on the pages they map; mapped pages fill with section wires.
- [ ] **Step 2:** Pages: the one-beat morph (card 288×198 → frame 384×264, `world-grow`, header/footer crossfade into the
  browser bar) when the first writer starts; frames show draft → checking → fixing → screenshot; the close-up (bottom
  left) follows `pagesFocus`; level of detail by zoom band.
- [ ] **Step 3:** Launch: checklist from `Frame.launch`, the home page frame forward, finale pull-back to the storyboard,
  Ready panel (ReadyBody + **Watch the build**) / Stopped panel (Continue from here stays in the theater; a failed SPEC
  offers Build again).
- [ ] **Step 4:** Verify: full PawMarket replay at 2×; `&sim=1` reload at ~20 s and ~150 s (Review Focus 1); a stopped
  build's project shows the Stopped panel (Review Focus 5); Handset Hub replay.
- [ ] **Step 5:** Backup.

### Task 7: Route integration and the project frame

**Files:**
- Create: `studio/web/src/lib/studio/theater/use-theater-on.ts`
- Modify: `app/(app)/p/[slug]/spec/page.tsx`, `components/studio/shell/project-frame.tsx`,
  `components/studio/run/run-stage.tsx` (resume stays on `/spec`)

**Interfaces — Produces:** `useTheaterOn(slug: string): boolean` (app project, one-run, `?view` ≠ `details`).

- [ ] **Step 1:** The theater is the default for one-run builds; `?view=details` (router.replace, scroll false) shows
  today's RunStage, Issues, tabs and ChangeBox unchanged; the debug panel is removed; `?watch` / `&sim` / `&speed` stay.
- [ ] **Step 2:** `ProjectFrame`: when on, one 52 px row (name, status, compact tabs) and full-width children.
- [ ] **Step 3:** Verify: a LIVE one-run project opens on the finished storyboard with Ready + Watch the build; Details
  round-trips; a project whose Brief has no skeleton shows today's two-step page; History job pages unchanged.
- [ ] **Step 4:** Backup.

### Task 8: Interview build card and the Brief sheet

**Files:**
- Create: `components/studio/interview/build-card.tsx`, `components/studio/brief/brief-sections.tsx`,
  `components/studio/brief/brief-sheet.tsx`, `lib/studio/brief-prep.ts`, `lib/studio/use-approve-and-build.ts`
- Modify: `app/(app)/p/[slug]/brief/page.tsx` (uses `useBriefEditor` + `BriefSections`), `app/(app)/p/[slug]/page.tsx`,
  `components/studio/interview/brief-outline.tsx` (`onOpen`), `components/studio/shell/project-frame.tsx`
  (`NextStep`, `lockOf` copy)

**Interfaces — Produces:**
- `lookStateOf(b: Brief, jobs?: Job[]): { kind: 'ready'; tokens: DesignTokens } | { kind: 'preparing'|'stale'|'none' }`
  (`lookKey`); `demoStateOf(b: Brief): { ready: boolean; rows; people; logins }` (`demoKey`).
- `useApproveAndBuild(slug): { approve(): Promise<void>; pending: boolean }` (approve → seed the jobs/project caches →
  `router.push('/p/<slug>/spec')`, toast on error).
- `useBriefEditor(slug, version?)`, `BriefSections({ b, editable, onSave, look, preparing, idPrefix })`,
  `BriefSheet({ slug, open, onOpenChange })` (`side="right"`, `w-[min(72rem,100vw)] sm:max-w-none`, sticky compact
  ApprovePanel), `BuildCard({ slug, done, onOpenBrief })` (states ready / short / blocked / approved).

- [ ] **Step 1:** Extract the Brief body; the Brief page looks and works as before.
- [ ] **Step 2:** Build card at the end of the interview (skeleton briefs), counts tick in, look strip by state,
  Approve via `approveState()`; no redirect to `/brief`; scroll to and announce the card; the outline's link and
  `?brief=open` open the sheet; the live coverage ring beside "Writing the brief" uses the page's `cov`.
- [ ] **Step 3:** Verify (no spend): a DRAFTING project with a finished interview shows the card and opens the sheet;
  a short/blocked brief shows its reason; do **not** click Approve on a real project without the person's go-ahead.
- [ ] **Step 4:** Backup.

### Task 9: Home composer, polish and performance

**Files:**
- Create: `components/studio/home/typewriter-placeholder.tsx`, `components/studio/home/starter-cards.tsx`
- Modify: `app/(app)/page.tsx`, `app/globals.css`

- [ ] **Step 1:** Composer: typewriter placeholder (35 ms/char type, 1.6 s hold, 18 ms/char erase; pauses on focus,
  typing, hidden tab, reduced motion), three starter cards (`AppThumb` + line; a click types the line then begins), the
  steps aside draws its line once, honest starting steps.
- [ ] **Step 2:** Performance: `?stress=60` synthesises 60 pages / 30 tables into a replay; measure flights (≥50 fps),
  drafts update (<8 ms); fall back to screenshots/flat cards off screen if missed (Review Focus 4).
- [ ] **Step 3:** 390 px pass (chips scroll, one-line caption, no close-up, Ready as a bottom sheet, "Explore" enables
  canvas gestures); dark mode; reduced motion across the theater, card and composer.
- [ ] **Step 4:** Backup.

### Task 10: Docs and the real run

**Files:**
- Modify: `docs/superpowers/specs/2026-10-30-studio-design.md` (§8: the Build stage motion exception),
  `studio/README.md` (§3.2–3.3: the build card, the sheet, the theater, `?watch` / `?view=details`)

- [ ] **Step 1:** Update the docs.
- [ ] **Step 2:** Ask the person before one real build of a small brief (≈$4 API-equivalent); if yes, watch it live
  end to end, reload once mid-run, record a GIF.
- [ ] **Step 3:** Backup; report what changed, where, and what was verified.
