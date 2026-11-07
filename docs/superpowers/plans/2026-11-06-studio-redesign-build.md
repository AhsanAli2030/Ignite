# Studio redesign: build it in studio/web — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Studio's web app (`studio/web`) looks and behaves like the approved screens: Kiln v3, one workspace per project with Brief · Plan · Build · App on one flow map, the brief written in place, the live Cinder, Home as a bench of projects — on real data, in mock mode and against the real API.

**Architecture:** Kiln is vendored from `studio/design/kiln` (CSS + `window.Kiln` runtime) and rendered by thin React components that emit Kiln's exact markup. The workspace becomes one route (`/p/[slug]?view=`) whose frame (top bar, panes, conversation) stays mounted while views change. The artifact's flow-map engine is ported to TypeScript and fed by pure derivations of the real Brief, ScreensPlan, SpecModel and build page states.

**Tech Stack:** Next.js 16 app router, React 19, Tailwind v4 (layout utilities only), tanstack-query, zod, next-themes, cmdk; Kiln CSS/runtime; Playwright 1.64.1 in the standalone `studio/web/e2e` package; `bun test` for pure functions.

**Spec:** `docs/superpowers/specs/2026-11-05-studio-redesign-design.md` — §11 (UI Contract) wins over §1–10. Visual reference: `studio/design/screens/*.html` (render them; they are the pixel truth) and `studio/design/kiln/project/components/*/{README.md,preview.html}`.

## Global Constraints

- Every Kiln component is rendered with the classes, attributes and structure of its `preview.html`; never restyle a `k-` class. Screen-specific CSS is layout only, in CSS modules or `s-` classes next to the component.
- Words come from the screens verbatim where the screens have them. Sentence case, no exclamation marks, no "AI", one short line for empty states, one sentence for errors and approvals.
- Dark is the default theme; light is complete. `data-theme` on `<html>` (Kiln) and the `dark` class (shadcn) are both set by next-themes.
- Simple/Technical is `data-view="simple|technical"` on `<html>`, remembered in `localStorage['studio.view']`, toggled by the top bar and ⇧⌘T. It replaces every ADMIN check on technical detail (spec §6.1); ADMIN keeps only Settings and seeing every project.
- Heat (ember) only on what is being made right now. Motion per Kiln README "Motion"; nothing animates on keyboard-initiated or frequent actions; `prefers-reduced-motion` keeps fades only.
- One live Cinder per page (`Kiln.cinder.live`), mood true to Studio's state, never covering text.
- Data only through `lib/studio/api.ts`. Mock mode and real mode both work. No new runtime dependencies in `studio/web/package.json`; do not run `bun install` at the repo root in a way that commits `bun.lock` changes (restore it with `git checkout bun.lock` if it changes).
- Layout widths that must hold: 1440×900, 1280×800, 1100×760 (desktop), 390×844 must not break.
- Keep: the bridge postMessage protocol, `?ask=`, localStorage `studio.workspace.follow`, `auth-storage`, `studio-session-renewed`.
- Every task ends green on: `bun --cwd studio/web x tsc --noEmit`, `bun --cwd studio/web lint`, its own e2e spec, and the screenshots it captures read side by side with the matching artifact screen (the implementer opens both PNGs and fixes visible differences that aren't data).

## Review Focus

1. **Long and odd text** (a 60-character project name, a screen title of 40 characters, a role with no screens): nothing overflows its container; cut text uses `data-trunc` and shows whole in a tooltip. Tests in Tasks 3, 8, 13.
2. **Empty and partial data** (a brief with no roles or screens yet, a plan with no records, a build with zero pages written): every view renders a calm empty state, no crash, no console error. Tests in Tasks 6, 9, 10.
3. **Stream interruption** (the SSE drops mid-run and reconnects with `Last-Event-ID`): steps and map states are not duplicated or regressed. Test in Task 9.
4. **Status changing under the person** (a build starts while they read the Brief): Studio switches the view only on the status-change rule (spec §5.3), locks and their tooltips update, nothing else jumps. Test in Task 3.
5. **Keys while typing** (typing "1", "[", "]" or Esc in the composer or a brief sentence): no answer is picked, no view or screen changes, Esc only stops a running job when the composer is focused. Tests in Tasks 4 and 7.

---

### Task 1: Kiln in studio/web, fonts, themes, test harness

**Files:**
- Create: `studio/web/scripts/kiln-sync.mjs`, `studio/web/src/kiln/kiln.css` (generated), `studio/web/public/kiln/bundle.js` (generated), `studio/web/src/kiln/kiln.d.ts`, `studio/web/src/components/kiln/icon.tsx`, `studio/web/src/components/kiln/kiln-script.tsx`
- Create: `studio/web/e2e/{package.json (exists),playwright.config.ts,fixtures.ts,tests/foundation.spec.ts,.gitignore}`
- Modify: `studio/web/package.json` (script `"kiln:sync": "node scripts/kiln-sync.mjs"` only), `studio/web/src/app/layout.tsx`, `studio/web/src/app/globals.css`, `studio/web/src/components/theme/ThemeProvider.tsx`

**Interfaces:**
- Produces: `Icon({ name: string; size?: 'sm'|'md'|'lg'; className?: string })` → `<svg class="k-i k-i--sm…" aria-hidden><use href="#ph-{name}"/></svg>`; `window.Kiln` typed in `kiln.d.ts` (`version`, `icon`, `swap`, `tooltips`, `write`, `cinder.live/mount/all/settle`); CSS variables `--font-sans`, `--font-mono` from next/font; e2e fixtures `test` (auth-seeded page), `shot(page, name)`, `artifact(name, opts)`, base URL `http://localhost:3220`.

- [ ] **Step 1: Write `e2e/tests/foundation.spec.ts`**: `kiln runtime loaded` (`window.Kiln.version === 3`, `#ph-check` exists in the DOM); `dark by default` (`html[data-theme="dark"]`, computed `--canvas` is `#0c0c0d`); `type` (body `font-family` starts with the Schibsted Grotesk next/font family); `theme persists` (switch to light via the account menu or `localStorage`, reload, `html[data-theme="light"]`); `no console errors` on `/`.
- [ ] **Step 2: Run** `cd studio/web/e2e && bunx playwright test tests/foundation.spec.ts` — Expected: FAIL (Kiln not loaded).
- [ ] **Step 3: Harness.** `playwright.config.ts`: `webServer` runs `NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:9 ../node_modules/.bin/next dev --port 3220` from `studio/web` (unreachable API → `AuthProvider` lets the persisted user through); projects `desktop` (1440×900) and `shots`. `fixtures.ts` seeds `localStorage['auth-storage']` with a persisted ADMIN user in the exact shape `lib/stores/auth.store.ts` persists, exports `shot()` (writes `e2e/out/<name>.png`) and `artifact()` (renders `studio/design/screens/<name>.html` via `file://` at the same viewport/theme/view into `e2e/out/<name>.artifact.png`). `.gitignore`: `node_modules`, `out`, `test-results`.
- [ ] **Step 4: Kiln sync.** `kiln-sync.mjs` copies `studio/design/kiln/project/components/bundle.css` → `src/kiln/kiln.css` with the Google Fonts `@import` line removed and `studio/design/screens/kiln/tokens.css` prepended; copies `bundle.js` → `public/kiln/bundle.js`. Run it.
- [ ] **Step 5: Wire it.** `layout.tsx`: `Schibsted_Grotesk` (400/500/600) and `JetBrains_Mono` (400/500) from `next/font/google` as `--font-sans`/`--font-mono` on `<html>`; `<html class="k-root">`; `<KilnScript/>` = `next/script` `src="/kiln/bundle.js" strategy="beforeInteractive"`. `globals.css`: `@import '../kiln/kiln.css'` and remap the shadcn/custom token names (`--background`, `--foreground`, `--card`, `--card-raised`, `--popover`, `--primary`, `--primary-foreground`, `--muted`, `--muted-foreground`, `--border`, `--border-strong`, `--ring`, `--success/-soft`, `--danger/-soft`, `--warning/-soft`, `--info/-soft`, radii) onto Kiln tokens (`--canvas`, `--surface`, `--surface-raised`, `--ink`, `--text`, `--text-muted`, `--line`, `--line-strong`, `--focus`, …) for both themes; delete the cream/oxblood values and the `studio-eyebrow`/`studio-display` serif classes' visual rules (keep the class names working as plain text until their users are rewritten). `ThemeProvider`: `attribute={['data-theme','class']}`, `defaultTheme="dark"`, `enableSystem={false}`.
- [ ] **Step 6: Run** the spec — Expected: PASS. `tsc --noEmit` and `lint` clean.
- [ ] **Step 7: Commit** `feat(studio-web): vendor Kiln v3, fonts, dark-first themes, e2e harness`.

### Task 2: One owner for status → view, and mock data that matches the screens

**Files:**
- Create: `studio/web/src/lib/studio/views.ts`, `studio/web/src/lib/studio/views.test.ts`
- Create/Modify: `studio/web/src/lib/mock/studio/fixtures.ts` (Harbour Clinics), `store.ts`, `job-scripts.ts`, routes under `studio/web/src/app/api/mock/studio/**` (`spec/model`, `spec/edit`, `spec/look`, `spec/approve`, `changes`, `changes/[id]/undo`, `usage`, `jobs/[id]/qa`, `jobs/[id]/continue`, `preview/wake`, `app-preview/[slug]`, `_scenario`)
- Test: `views.test.ts` (bun test), `e2e/tests/mock.spec.ts`

**Interfaces:**
- Produces (`views.ts`): `type View = 'brief'|'plan'|'build'|'app'`; `defaultView(p: Project): View`; `viewLocks(p: Project): Partial<Record<View, string>>` (today's `lockOf` wording); `liveView(p: Project): View | null` (where the ember dot goes: SPECCING/READY→plan, BUILDING→build); `composerMode(p: Project): 'answer'|'edit-plan'|'stop'|'change'|'fix'|'wake'|'none'`; `readOnly(p: Project): boolean`; `statusWords(p: Project, detail: 'simple'|'technical'): { label: string; icon: string; tone: 'heat'|'ok'|'danger'|'muted' }`; `viewHref(slug: string, v: View, extra?: { job?: string; ask?: string }): string`; `homeHref(p: Project): string`.
- Produces (mock): `POST /api/mock/studio/_scenario { slug, status }` sets a project's status (and the jobs that status implies) for tests; `GET /api/mock/studio/app-preview/harbour` serves the Harbour "Today" page (markup and data from `studio/design/screens/assets/live-app.*`) so the App view has a real preview in mock mode; app projects can be in every status of spec §11.4.

- [ ] **Step 1: Write `views.test.ts`** with one assertion per row of spec §11.4 (status → `defaultView`, `composerMode`) and §5.3 locks (e.g. DRAFTING without `briefReady` → `viewLocks(p).plan === 'Approve the brief first'`), `liveView` for SPECCING/BUILDING/LIVE, `viewHref('harbour','plan',{ask:'x'}) === '/p/harbour?view=plan&ask=x'`.
- [ ] **Step 2: Run** `bun test src/lib/studio/views.test.ts` (in `studio/web`) — FAIL.
- [ ] **Step 3: Implement `views.ts`** by moving the logic from `(app)/page.tsx:236`, `shell/project-frame.tsx:30-63`, `(app)/p/[slug]/page.tsx:79`, `site/interview.tsx:71`, `workspace/top-bar.tsx:30`, `primitives.tsx:28-43`, `site/build.tsx:265`; leave those call sites importing from `views.ts` (they are rewritten later).
- [ ] **Step 4: Harbour fixtures** mirror the artifact: brief (roles patient/frontDesk/physio/manager, records appointments/clinics/patients/invoices with the fields shown in `technical-plan.html`, appointment lifecycle booked → checked in → seen | cancelled | missed, the 8 screens of `studio/design/screens/SCREENS.md` with their landing roles), ScreensPlan pages, SpecModel, a SPEC job script and a BUILD job script emitting `build.page` states for the 8 pages, people and numbers from `live-app.*`. Add the missing mock routes listed above.
- [ ] **Step 5: Write `e2e/tests/mock.spec.ts`**: for each status in §11.4, `_scenario` then `GET /api/mock/studio/projects/harbour` returns that status; `app-preview/harbour` returns HTML containing "Today at Harbour Quay".
- [ ] **Step 6: Run** both tests — PASS; tsc/lint clean.
- [ ] **Step 7: Commit** `feat(studio-web): views module owns status → view; mock covers every app status`.

### Task 3: The workspace frame — one route, top bar, Simple/Technical, panes, menus, Cinder

**Files:**
- Create: `src/app/(studio)/layout.tsx` (AuthProvider + AuthGuard, no old TopBar), move `/` and `/settings` pages under it; `src/app/(studio)/p/[slug]/page.tsx`; `src/components/studio/frame/{workspace-frame.tsx,top-bar.tsx,layout-menu.tsx,account-menu.tsx,command-menu.tsx,phone-tabs.tsx}`; `src/components/kiln/{seg.tsx,menu.tsx,split.tsx,rail.tsx,kbd.tsx,tooltip-attrs.ts}`; `src/lib/studio/detail.ts`; `src/hooks/use-cinder.ts`; `src/hooks/use-split.ts`
- Modify: `next.config.ts` (`redirects` for every old route in spec §11.2)
- Delete (after the move): `src/app/(app)/layout.tsx`, `src/app/(app)/p/[slug]/layout.tsx`, `src/app/(workspace)/**`, `components/studio/shell/project-frame.tsx` (keep files still imported elsewhere until their task)
- Test: `e2e/tests/frame.spec.ts`

**Interfaces:**
- Consumes: Task 1 `Icon`, `window.Kiln`; Task 2 `views.ts`.
- Produces: `<WorkspaceFrame slug>` renders top bar + `<Split>` (conversation | panel) and exposes `useWorkspace(): { project, view, setView(v), detail, setDetail, swapped, toggleSwap }`; `useSplit({ key, min:{a,b}, def, fold:{a?,b?}, kind:'gap'|'line' })` returning `{ containerProps, handleProps, railProps(side), folded(side), open(side), reset() }` with the exact rules of `studio/design/screens/shell.js` `split()` (drag, fold past half the minimum, rails, keyboard window-splitter, fit/auto-fold, localStorage `studio-pane-<key>`); `useCinder(home: string): CinderApi | null` (one `Kiln.cinder.live` per page, typed); `detail.ts`: `useDetail(): ['simple'|'technical', (d) => void]` writing `html[data-view]` + `localStorage['studio.view']`.

- [ ] **Step 1: Write `frame.spec.ts`**: `?view=` selects the view and defaults by status (scenario DRAFTING → Brief pressed); locked views are `aria-disabled` with the lock sentence in `data-tip`; old URL `/p/harbour/spec?ask=x` lands on `/p/harbour?view=plan&ask=x`; ⇧⌘T flips `html[data-view]` and persists across reload; Layout menu folds/opens the conversation and the rail opens it again; drag the edge 120px → conversation width +120 and persists; ⌘\ swaps sides; 390px shows two tabs; **(Review Focus 1)** scenario with a 60-character project name: top bar name truncated, tooltip shows it whole; **(Review Focus 4)** while on `?view=brief`, `_scenario` → BUILDING: the Build view's live dot appears, the view stays Brief until the status-change rule moves it, and the Build lock is gone; screenshots `frame-1440-dark`, `frame-1280-light`, `frame-technical` + `artifact('interview-v2')`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** the frame from `studio/design/screens/shell.{js,css}` and Kiln TopBar/Menu/Segmented/Panes/Tooltip previews. The view switch is `router.replace` (no remount of the frame); the panel renders the view component lazily; Cinder home is `.k-composer, .s-body > .k-rail .k-rail__foot`. The command menu (cmdk) lists: switch view, Simple/Technical, theme, swap sides, approve/stop when available. Old `ProjectFrame` header and tabs go away.
- [ ] **Step 4: Run** — PASS; compare the screenshots with the artifact; tsc/lint clean.
- [ ] **Step 5: Commit** `feat(studio-web): one workspace frame with Kiln top bar, panes and Simple/Technical`.

### Task 4: Conversation components (Kiln)

**Files:**
- Create: `src/components/kiln/{composer.tsx,msg.tsx,question.tsx,answered.tsx,approval.tsx,steps.tsx,error-card.tsx,change-card.tsx,mention.tsx,notice.tsx,toast.ts}`, `src/components/studio/thread/thread.tsx`, `src/app/(studio)/dev/kiln/page.tsx` (mock-mode only gallery used by tests; returns `notFound()` unless `NEXT_PUBLIC_STUDIO_MOCK=1`)
- Test: `e2e/tests/conversation.spec.ts`

**Interfaces:**
- Produces: `Composer({ mode, value, onChange, onSend, onStop, chip?, placeholder, busy })` (Send ↔ Stop swap, mic via existing `useDictation`, ↵ sends, ⇧↵ newline, Esc stops only when focused and `mode === 'stop'`); `StudioLine({ text, streaming })`; `YouMsg({ text, page? })` (page names rendered as `Mention`); `Question({ title, options: {t:string}[], onPick(i), locked })` with keys 1–N handled by the thread (not while typing); `AnsweredFold({ items:{q:string;a:string;shows?:string}[] })`; `ApprovalCard({ kind:'brief'|'plan'|'risk', state:'open'|'busy'|'done', title, facts, onApprove, onSecondary? })`; `Steps({ steps:{label:string;state:'todo'|'doing'|'done'|'failed';sub?:string;tech?:string}[] })`; `ErrorCard({ title, sentence, onFix, onRetry, details })`; `ChangeCard({ state:'applying'|'applied'|'undone'|'stopped'|'failed'|'data', title, pages, when, tip, latest, onUndo, onCompare, onRestore })`; `Mention({ ref, children, isNew?, hot? })`.

- [ ] **Step 1: Write `conversation.spec.ts`** against `/dev/kiln`: each component's states render with the classes of its Kiln `preview.html` (`.k-change[data-state="stopped"]`, `.k-approval[data-state="done"]`…); Send becomes Stop when busy; ↵ sends, ⇧↵ adds a line; **(Review Focus 5)** typing "1" in the composer does not pick option 1, pressing "1" outside does; Esc in the composer calls stop only in stop mode; screenshot `kiln-gallery` dark and light.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** by copying markup from each Kiln `preview.html`. **Step 4: Run** — PASS; tsc/lint clean.
- [ ] **Step 5: Commit** `feat(studio-web): Kiln conversation components`.

### Task 5: The flow map engine in TypeScript

**Files:**
- Create: `src/components/studio/map/flowmap.ts` (port of `studio/design/screens/assets/flowmap.js`), `src/components/studio/map/flowmap.css` (port of `flowmap.css`, imported by the component), `src/components/studio/map/flow-map.tsx`, `src/components/studio/map/types.ts`
- Test: `e2e/tests/flowmap.spec.ts` (against `/dev/kiln?map=harbour`)

**Interfaces:**
- Produces: `types.ts` `MapData` (exactly the shape of `FlowMap.HARBOUR` in `flowmap.js`: `name, cols, lanes:[label,key][], keeps, gate?, nodes:MapNode[], records:MapRecord[], edges:MapEdge[], verbs:MapVerb[], notes?, look?, layout?:'lanes'|'tree'`); `<FlowMap data stage state look content onPick onLight ref>` whose ref exposes the engine API documented in `flowmap.js`'s header (`setStage, state, fill, hot, wear, setLook, redraw, slot, node, record, edge, light, fade, layout, orient, states`).

- [ ] **Step 1: Write `flowmap.spec.ts`**: mounting with the Harbour data renders 8 nodes, 4 records and the Sign in gate; positions are equal across `setStage('brief'|'plan'|'build')` (bounding boxes identical); hovering record Patients adds `is-lit` to its pages and dims others; `state('today','firing')` adds the ember edge and cooling removes it; at 1100×760 no node text is below 11px and nothing overflows the panel; screenshots vs `artifact('plan-ready')`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Port** `flowmap.js` line by line to strict TypeScript (no behaviour changes; DOM-imperative inside the class; the React component only mounts/unmounts and forwards props to the API). **Step 4: Run** — PASS. **Step 5: Commit** `feat(studio-web): flow map engine`.

### Task 6: Map data from the real brief, plan and build

**Files:**
- Create: `src/lib/studio/map/{from-brief.ts,from-plan.ts,build-states.ts,icons.ts}` and `*.test.ts` beside them

**Interfaces:**
- Consumes: Task 5 `MapData`; `studio-shared` `Brief`, `ScreensPlan`, `SpecModel`, `PageState`.
- Produces: `mapFromBrief(b: Brief): MapData`; `mapFromPlan(b: Brief, plan: ScreensPlan, model: Partial<SpecModel>): MapData`; `nodeStateOf(s: PageState): 'raw'|'firing'|'built'|'failed'`.
- Rules (pinned): lanes = roles, non-staff first, then brief order; keeps lane `['What it keeps','tables']`; a node's lane = its first role that exists, else lane 0; within a lane the role's `landsOn` screen comes first, then brief order (`col`); the Sign in gate spans the staff lanes when there is at least one staff role; icons by kind (`dashboard`→`squares-four`, `list`→`list-bullets`, `record`→`identification-card`, `board`→`kanban`, `calendar`→`calendar-blank`, `form`→`note-pencil`, `public`→`globe`, `auth`→`lock-simple`, `home`→`house`, `content`→`file-text`, `inbox`→`envelope-simple`, `settings`→`gear-six`); journey edges and verbs from the first lifecycle: each move whose `roles[0]` differs from the previous move's links the previous role's landing screen to this role's landing screen, verb = move label (Technical: move key); soft edges link consecutive nodes in a lane; records from `b.records` (`cols` from fields, Simple rows from the spec's seed when present, else none); node sections from `page-sketch.ts` by page kind; websites (`layout:'tree'`): home page depth 0, others depth 1, forms in the records band.

- [ ] **Step 1: Write the tests**: Harbour fixture brief → 4 lanes in the order patient, frontDesk, physio, manager; Today is the first node of the frontDesk lane; edge `book → today` exists with verb "books"; **(Review Focus 2)** an empty brief → zero nodes, zero edges, no throw; a role with no screens keeps its lane; a screen whose roles are all unknown goes to lane 0.
- [ ] **Step 2: Run** `bun test src/lib/studio/map` — FAIL. **Step 3: Implement.** **Step 4:** PASS. **Step 5: Commit** `feat(studio-web): derive the flow map from the brief and the plan`.

### Task 7: The brief, written in place

**Files:**
- Create: `src/lib/studio/brief/sentences.ts` (+ test), `src/components/studio/brief/brief-doc.tsx`, `src/hooks/use-kiln-write.ts`
- Test: `e2e/tests/brief-doc.spec.ts`

**Interfaces:**
- Consumes: Task 4 `Mention`; `usePatchBrief`, `useBrief`, `sendAnswer` from `api.ts`; `Kiln.write`.
- Produces: `briefSentences(b: Brief, detail): { group: 'people'|'how'|'screens'|'messages'|'look'; id: string; text: string /* [[words|ref]] markup */; bind?: BriefPath; tech?: [string,string][] }[]` where `bind` is set only when the sentence is exactly one text field (`app.oneLiner`, `roles[i].description`, `rules[i].text`, `screens[i].purpose`, `notifications[i].when`, `design.direction`, `openQuestions[i]`); `<BriefDoc slug brief onRead(piece)>`.
- Rules: leaving a changed sentence with `bind` → `usePatchBrief` with that field's new text; leaving a changed sentence without `bind`, or a new sentence ("Add a detail") → `sendAnswer(slug, text)` as the person's words (Studio applies it, the reply streams into the thread); the name and the one line are single-line; mention refs are `role:<key>`, `rec:<key>`, `page:<key>`; lint findings (`studio-shared lint`) render as LintNotes under the section they concern with "Ask me about it" → `sendAnswer` with the lint text; no tint on the person's own words, mentions linked on leave come in hot (Kiln behaviour).

- [ ] **Step 1: Write the tests**: `sentences.test.ts` (Harbour brief → the people sentence contains `[[front desk|role:frontDesk]]`; oneLiner sentence has `bind`); `brief-doc.spec.ts`: click into a sentence and type, no Save button exists; leave it → PATCH `/brief` called with the new text (bound) or POST `/messages` (unbound); `@ph` opens the menu with Physio, ↵ places a mention; ↵ splits, ⌫ joins, ⌘Z undoes the join; **(Review Focus 5)** typing "[" in a sentence does not navigate; screenshot vs `artifact('interview-v2')` (brief column).
- [ ] **Step 2–4:** FAIL → implement (`use-kiln-write` mounts `Kiln.write` on the doc element once and re-renders the doc only when the brief version changes, by key) → PASS.
- [ ] **Step 5: Commit** `feat(studio-web): the brief is written in place`.

### Task 8: Brief view — interview thread + brief + map

**Files:**
- Create: `src/components/studio/views/brief-view.tsx`, `src/components/studio/thread/interview.tsx`; retire `(app)/p/[slug]/page.tsx` interview UI, `interview/brief-outline.tsx`, `brief/*` pages (keep pure helpers they export if still used)
- Test: `e2e/tests/brief-view.spec.ts`

**Interfaces:**
- Consumes: Tasks 3–7; `useMessages`, `sendAnswer` (SSE `brief.patch`, `question.delta`, `question.done`), `useApproveBrief`.
- Produces: `<BriefView slug>` (panel: `<Split key="brief">` of `<BriefDoc>` | `<FlowMap stage="brief">`, rails, Brief · Map tabs on phones) and the interview thread (fold "N answers", Studio's line streaming, `Question` with suggestions + "Decide for me", free answers in the composer, ApprovalCard "Approve the brief" when `briefReady`).
- Rules: on `brief.patch`, the map pieces and sentences the patch touched fire then cool, Cinder works on the touched node then nods and waits by the next question's piece (or at home); answer-hover previews are not built (the API has no effect before answering — record this deviation in the commit message).

- [ ] **Step 1: Write `brief-view.spec.ts`** (scenario DRAFTING): answer with key 1 → a message POST and the answered fold count +1; the brief gains the patched sentence; the touched node gets `data-state="firing"` then cools; "Approve the brief" appears when `briefReady` and approving goes to `?view=plan`; **(Review Focus 1)** a 40-character screen title truncates in its node; screenshots at 1440/1280/1100, light, Technical vs `artifact('interview-v2')`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): Brief view on the map`.

### Task 9: Plan view

**Files:**
- Create: `src/components/studio/views/plan-view.tsx`, `src/components/studio/views/plan-spec-panel.tsx` (Technical spec beside the map, reusing `spec/files` content in Kiln SpecDoc look); retire `(app)/p/[slug]/spec/page.tsx` UI, `agent-lanes.tsx`, `spec/erd-live.tsx`/`workflow-live.tsx` usage in Simple
- Test: `e2e/tests/plan-view.spec.ts`

**Interfaces:**
- Consumes: `useSpec`, `useSpecModel`, `subscribeJob` (with `spec-state.ts` `foldSpec`), `useEditSpec`, `useTryLook`, `useApproveSpec`, Task 6 `mapFromPlan`.
- Produces: `<PlanView slug>`; thread pieces: steps ("Set up what the app keeps", "Planned the eight pages", "Chose a look", "Checked that it all fits together" — from the SPEC job events), Stop/Carry on, ApprovalCard "Approve the plan and build" + "Try another look".
- Rules: the run maps events to map calls (`state(id,'firing')` on the page being planned, `fill(id,n)` as sections land, records fill, `wear()` when the look lands); record ↔ page lighting dims the rest; `?ask=` prefills the composer; SPEC_FAILED keeps the last good plan and shows the ErrorCard in the thread.

- [ ] **Step 1: Write `plan-view.spec.ts`**: scenario SPECCING plays to SPEC_READY with steps ticking and exactly one node firing at a time; hover record Patients lights pages and dims others; `?ask=emergency%20contact` prefills the composer; approve → `?view=build`; **(Review Focus 3)** close the EventSource mid-run (`page.evaluate` closing it, then reconnect) → no duplicated steps and no node goes back to raw; **(Review Focus 2)** a plan with no records shows the map without the records lane and no error; screenshots vs `artifact('planning')`, `artifact('plan-ready')`, `artifact('technical-plan', {view:'technical'})`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): Plan view on the map`.

### Task 10: Build view

**Files:**
- Create: `src/components/studio/views/build-view.tsx`, `src/components/studio/views/build-tech-panel.tsx` (checks + log, Technical); reuse `build/page-sketch.tsx` (app's own look) as node content, `build/build-state.ts` `foldBuild`, `build/describe.ts`; retire `(app)/p/[slug]/build/**` UI, `build-stage.tsx`
- Test: `e2e/tests/build-view.spec.ts`

**Interfaces:**
- Consumes: `useJobs`, `useJob`, `subscribeJob`, `useJobAction`, Task 6 `nodeStateOf`, Task 5 `content()` hook.
- Produces: `<BuildView slug job?>`; thread steps "Made the <Page> page" per page, "Check that every page works", "Start <App>"; Stop; ErrorCard for FAILED with Fix it for me (`continue`) / Try again (`retry`); first build: nodes cool along the journey, `cinder.react('done')`, "Open the app" → `?view=app`.
- Rules: follow the Build screens in `studio/design/screens/{building,first-build,needs-help,technical-build}.html` (their final versions land in the repo before this task starts; re-read them).

- [ ] **Step 1: Write `build-view.spec.ts`**: scenario BUILDING: pages go raw → firing → built in order with one firing at a time and their sketch in the app's palette; Stop cancels (POST `/jobs/:id/cancel`) and the thread says what didn't change; scenario FAILED: the failed node has the danger edge and the ErrorCard's Fix it for me POSTs `continue`; LIVE first build shows "Open the app"; **(Review Focus 2)** a build with zero pages written shows every node raw and no error; screenshots vs the four Build artifact screens.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): Build view on the map`.

### Task 11: App view

**Files:**
- Create: `src/components/studio/views/app-view.tsx`; restyle (Kiln markup) `workspace/{chat.tsx,turn.tsx,top-bar.tsx}`, `preview/device-frame.tsx`, Compare, Versions; keep `workspace/bridge.ts`, `use-job-stream.ts`, `preview/change-state.ts`
- Test: `e2e/tests/app-view.spec.ts`

**Interfaces:**
- Consumes: `useRequestChange`, `useUndoChange`, `useWakePreview`, `useBridge`, Task 4 `ChangeCard`, `YouMsg`, `Composer`.
- Produces: `<AppView slug>` per `live.html`/`asleep.html`: preview header (device seg, reload, page picker, Follow Studio switch, open in a new tab), older changes folded to one line, each exchange = request → "Thought for Ns" → one sentence → ChangeCard; Compare; Versions popover; asleep card "The preview is asleep" / "It sleeps after 30 minutes unused" / "Wake it"; sending while asleep wakes first.

- [ ] **Step 1: Write `app-view.spec.ts`** (scenario LIVE, preview `app-preview/harbour`): send a change → ChangeCard applying → applied with Undo; Undo → undone; Stop during a change → `stopped` card and the sentence "Stopped. Today hasn't changed."; device seg arrow keys switch frame width; scenario STOPPED shows the asleep card and Wake POSTs `/preview/wake`; screenshots vs `artifact('live')`, `artifact('asleep')`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): App view`.

### Task 12: Home

**Files:**
- Modify/replace: `src/app/(studio)/page.tsx`; create `src/components/studio/home/{home-start.tsx,project-tile.tsx,project-list.tsx}`; retire `app-thumb.tsx` uses on Home
- Test: `e2e/tests/home.spec.ts`

**Interfaces:**
- Consumes: `useProjects`, `useCreateProject`, `views.ts` (`homeHref`, `statusWords`, `liveView`), `build/page-sketch.tsx`.
- Produces: Home per `home.html`: compact composer (App/Website, depth only in Technical) → `useCreateProject` → `/p/<slug>`; In progress bench (larger tiles, the building one spans two columns and is the only one with heat; one next step per tile); Live shelf; Archived toggle with plain rows; first visit per `home-first.html` ("What do you want to make?", three idea tiles that fill the composer); Cinder at home on the composer, working on the building tile.
- Rules: a tile's picture is the project's landing page sketch in its own look (`page-sketch`), dashed when drafting, a danger edge when FAILED.

- [ ] **Step 1: Write `home.spec.ts`**: every project appears once in the right group; clicking a tile opens `homeHref`; the building tile has the heat class and spans two columns; ↵ in the composer creates a project and navigates; with zero projects the first-visit layout shows and an idea fills the composer without sending; **(Review Focus 1)** a 60-character project name truncates in its tile; screenshots vs `artifact('home')`, `artifact('home-first')`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): Home bench`.

### Task 13: Settings and Sign in

**Files:**
- Modify: `src/app/(studio)/settings/page.tsx`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/layout.tsx`
- Test: `e2e/tests/settings-signin.spec.ts`

**Interfaces:** Kiln SettingsRow/Switch/TextField/Segmented markup from their previews; existing `useSettings`/`useUpdateSettings`/`useContainers`; login keeps react-hook-form + zod and the demo buttons.

- [ ] **Step 1: Write the spec**: switches apply at once with a toast; text fields apply on Save; demo button fills the form; screenshots vs `artifact('settings')`, `artifact('signin')`. **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): Settings and Sign in in Kiln`.

### Task 14: Websites on the same workspace

**Files:**
- Modify: `components/studio/site/*` into the four views (Brief: site interview + site brief doc; Plan: map `layout:'tree'` per `site-plan.html`; Build: site build on the map; Site: preview with Inbox and attachments)
- Test: `e2e/tests/site.spec.ts`

- [ ] **Step 1: Write the spec** (ateliertejo LIVE, marrowgrain SPEC_READY, lumenweddings BUILDING, northfield DRAFTING): each opens on its default view with "Site" as the fourth view; marrowgrain's plan is a tree with Home on top and its forms in the band; screenshots vs `artifact('site-plan')`. **Steps 2–5:** FAIL → implement → PASS → commit `feat(studio-web): websites in the same workspace`.

### Task 15: Remove what the redesign retired

**Files:** delete the old components and routes no longer imported (`shell/project-frame.tsx`, `shell/top-bar.tsx`, `agent-lanes.tsx`, `primitives.tsx` visuals, `components/{charts,data-table,form}`, theme presets and their provider/hook/store, `ui/sidebar.tsx`, broken `not-found` link) — only what `next build` proves unused.

- [ ] **Step 1:** `bunx knip`-free approach: grep imports for each candidate; delete; **Step 2:** `bun --cwd studio/web run build` succeeds; tsc/lint clean; full e2e suite passes. **Step 3: Commit** `chore(studio-web): remove retired UI`.

### Task 16: Full UI sweep against the screens

**Files:** `e2e/tests/sweep.spec.ts`

- [ ] **Step 1:** For every route and status scenario × dark/light × Simple/Technical × 1440/1280/1100 (and 390 smoke): no console errors, no element overflowing `document.documentElement` width, no text node under 11px outside map miniatures, every interactive element reachable by Tab with a visible focus, `prefers-reduced-motion` run without errors; capture app + artifact pairs.
- [ ] **Step 2:** Review every pair; fix differences that aren't data; rerun until clean. **Step 3:** run the suite once against the real API (`bun run dev:studio`, seeded DB) for Home, Brief, Plan and App if the API is available; record what could not run.
- [ ] **Step 4: Commit** `test(studio-web): full UI sweep`.

---

## Addendum (2026-11-07): the person's standard

The person asked for:
- proper physics for Cinder and for every element that moves;
- very deep attention to each element;
- every error, bad state and unexpected state handled, so the UI reads as professional work;
- anything missing added or fixed properly, never worked around.

This changes the order and adds four tasks. Execution order from here: 12 → 13 → 14 → 20 → 15 → 17 → 18 → 19 → 16 → final review.

### Global constraints added (they bind Tasks 12–20 and the final review)

**State matrix.** Every screen handles each of these states:
- loading, both the first load and a refetch, with no layout jump;
- empty and partial data;
- errors: network down, 401 after the refresh fails, 403, 404, 409, 422, 500, timeout;
- data that changed elsewhere;
- offline, then back online;
- an SSE drop, followed by a reconnect;
- a malformed payload: when zod parsing fails, show a one-sentence state and never crash;
- long text and many items;
- a slow network;
- a double submit;
- back and forward navigation;
- two tabs open on the same project;
- the session expiring in the middle of an action.

Each state uses the screen's own Kiln component and words. Where the screens give none, use a one-sentence state. Nothing goes blank. Words the person typed are never lost.

**No workarounds.** Where something the design needs is missing, add the missing piece end to end: studio-shared, studio/api, studio/builder, mock parity, then the UI. Do not stand something else in its place.

**Physics.** Things the person moves (drag, fling, drop) use physics, not fixed tweens. Every motion is interruptible. Reduced motion keeps fades only. Frequent and keyboard actions don't animate.

**Fluid interfaces (Apple, *Designing Fluid Interfaces*, WWDC 2018; adopted by the person 2026-11-07).** Tasks 17, 18 and 19 are reviewed against these rules:
- Feedback comes on pointer-down and stays continuous through the gesture. No input is locked out during a transition.
- Touchable motion runs on springs. Each spring starts from the live on-screen value and carries its velocity through a re-target. X and Y are separate springs.
- Spring defaults: damping 1.0, response 0.3–0.4 s. Damping is about 0.8 only after a flick or a throw.
- On release, the pointer's velocity is handed to the spring. The snap target is the one nearest the projected endpoint, `current + (v/1000)·d/(1−d)` with `d = 0.998`. The sign of the velocity decides commit or reverse.
- A drag tracks the pointer 1:1 and keeps the grab offset (Pointer Events + `setPointerCapture`). There are about 10 px of hysteresis before a direction commits.
- Edges rubber-band.
- A thing leaves by the path it came in. A popover or sheet grows from its trigger.
- One small spring + projection helper lives in the Kiln runtime beside `cinder-runtime.js`. Cinder and every other moving element share it, and it adds no new runtime dependency.

### Task 17: Cinder physics in the app

**Files:**
- `studio/design/kiln/tools/cinder-runtime.js`: the source. Rebuild `public/kiln/bundle.js` with `bun run kiln:sync`.
- `src/hooks/use-cinder.ts`
- Test: `e2e/tests/cinder.spec.ts`

**What must hold.** Every behaviour of the approved live Cinder works in the app:
- `studio/design/screens/cinder-live.html` and the runtime's own header;
- it perches on top edges (`data-cinder-perch`);
- it hops on a parabola with crouch, stretch and squash pixel frames;
- it goes to where the work is (`work`, `follow`, `attend`);
- the attention order is drag > hover > typing > nearby hover > work > idle fidgets, and it dozes after about 25 s;
- drag and drop works, with gravity and the release velocity;
- the reactions are nod, delight, startle and done;
- it never covers controls or text, and never sits in buttons, menus or the top bar;
- there is one per page, and its mood is always true;
- reduced motion gives fades only.

**Where it must hold:**
- every workspace view and Home;
- scrolling its perch's scroller;
- the perch moving or resizing: map relayout, pane drag or fold, window resize;
- the perch being removed: view switch, node gone, tile changing group;
- theme switch and Simple↔Technical;
- the tab going hidden then visible;
- route change;
- StrictMode double mount.

**Tests.** Sample positions over frames and assert:
- the hop apex sits above both endpoints;
- the landing frame is the squash pose;
- a drop accelerates under gravity;
- a fling carries its velocity;
- it never comes to rest inside a control's rect or over text glyphs. Use the glyph-overlap approach from the design checks;
- no long task over 50 ms during a hop, and only transform and opacity are animated;
- with reduced motion, only opacity changes.

Fix the runtime source, never the app around it.

Commit `feat(kiln): Cinder physics hold everywhere in the app`.

### Task 18: Motion and interaction physics for every other moving element

**Files:** fixes wherever they land, Kiln source parts first. Test: `e2e/tests/motion.spec.ts`.

**Inventory and fix**, against Kiln README "Motion" and the emil-design-eng rules:
- **Splitter:** pointer capture, rubber-banding past the minimum before it folds, fold and unfold, double-click reset, keys.
- **Rails.**
- **Menus and popovers:** origin-aware. They enter with ease-out in at most 200 ms and exit faster. A popover opened from the keyboard doesn't animate.
- **Dialogs and sheets:** Usage, Restore, Confirm.
- **Toasts:** they enter and exit in the same direction, can be swiped away (velocity counts), and pause on hover.
- **ChangeCard states:** a crossfade with a 2 px blur.
- **Steps** ticking.
- **The map's heat:** it breathes, then cools over `dur-cool`.
- **Simple↔Technical:** a crossfade.
- **Seg indicator.**
- **Press feedback:** scale .97 on every pressable control.
- **Question options.**
- **The brief's fresh tint.**
- **Home tiles.**
- **Interruptibility:** use CSS transitions, not keyframes, for states that can be interrupted.

**Tests:** sample the computed transform and opacity mid-transition, and add a reduced-motion variant.

Commit `fix(studio-web): every moving element moves the same way`.

### Task 19: Resilience — the state matrix on every screen

**Files:** `e2e/tests/resilience.spec.ts`, plus additions to each view's spec. The fixes land wherever they belong.

**Screens.** Run the full matrix through route interception on every route: Home, Brief, Plan, Build, App, Settings, Sign in, and the website views.

**The matrix:**
- the API is down;
- 401 → the refresh fails → Sign in, keeping the return path and the person's words;
- 403;
- a 404 project, deleted while it is open;
- 409 and 422 on actions;
- 500 on load and on action;
- a slow network, with loading states and no layout jump;
- malformed JSON or a schema mismatch;
- an SSE error, a reconnect, and a server restart;
- offline, then online;
- a double click on every primary action;
- back and forward in the middle of a flow;
- two tabs editing the brief;
- the session expiring while the person types;
- the preview iframe failing to load;
- clipboard access denied;
- fonts blocked;
- 200% zoom;
- keyboard-only through every flow;
- landmarks and labels (axe);
- unknown status values from the API;
- huge data: 60 projects, 30 pages, 2,000-character sentences.

**Expected in every case:**
- a one-sentence state in the screen's own component;
- nothing blank;
- no console errors beyond the intercepted request;
- no lost words;
- focus lands somewhere sensible.

Commit `test(studio-web): every screen holds every state`.

### Task 20: Close the workarounds

Each ruling below stood in for something missing. For each one, add the real piece end to end and remove the workaround:
1. Add the shape to spec §11's addendum first.
2. Then studio-shared types.
3. Then studio/api, with tests.
4. Then mock parity.
5. Then the UI, with e2e.

The workarounds:
1. Remaining-questions count. The Brief head shows "About N more questions", from the interviewer.
2. Spec versions. The spec header gets its version picker and Compare.
3. App asset upload, for "Add images" in the App composer. Reuse the website assets upload path.
4. Reasons on events. The Build lead line gets its "because …" and the ErrorCard gets its reason, emitted by the builder and passed through by the API.
5. Answer-hover previews in the interview. A dry-run endpoint shows an option's effect on the brief and map without sending it.
6. Open questions as notes on the map.
7. `/projects` carries each tile's picture data, so Home makes no per-tile fan-out.
8. A remove op in the brief patch, so removals have no read-then-write window.
9. Brief words sent while a question is open are not taken as its answer: the interview gets an intent for edits.

Commit per item: `feat(studio): <item>`.

### Task 16 change

Step 3, running against the real API, is now required, not optional.
