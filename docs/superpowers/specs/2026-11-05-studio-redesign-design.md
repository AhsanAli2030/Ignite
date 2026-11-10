# Studio redesign — design

**Status:** draft for review (2026-11-05). Branch `ahsan/2026-10-21-app-generator`. Supersedes the visual language
(§8 "Editorial studio") and the screen structure (§3, §10) of `2026-10-30-studio-design.md`, and the layout parts of
`2026-11-03-studio-workspace-design.md`. Behaviour, data contracts, the API and the builder pipeline are unchanged.

## 1. Intent

Studio turns a conversation about someone's business into a running app or website. Today every screen feels like
vibecoded AI output with no purpose. An audit of all 14 screens (mock mode, 1440×900) found the cause is structural,
not cosmetic:

- Screens are organised around the builder's own pipeline (Interview → Brief → Spec → Build → Preview tabs), not
  around what the person is trying to do at that moment.
- A 230px project header (eyebrow, giant serif name, one-liner, oxblood button, tabs) repeats on every page, so the
  page's actual job starts a third of the way down.
- Nothing leads. Home alone shows App/Website cards, Quick/Standard/Thorough cards, starter links and a 1–4 explainer
  around a thin input. Coverage appears three times on one screen.
- The most interesting moment, watching the app get made, is the dullest screen: a progress bar and cards labelled
  "Writer 1 · Opus", "Fixer · Sonnet".
- The Preview workspace is a different visual system from the rest.
- Slop signs everywhere: uppercase tracked mono labels, a greeting headline, cream paper + serif + oxblood (the most
  common AI default look), decorative 01/02 numbering, a sparkle icon in a tinted tile, model names in the UI.

The redesign gives every screen one job, puts the thing being made at the centre, and makes Studio feel as fast and
crisp as Linear or Raycast, in dark and light.

## 2. Who it is for

Both, equally:
- **Developers** who want to see and check the real thing: schema, files, spec, checks, logs, cost.
- **Non-technical people** (business owners, ops managers) describing their own business, who must never be made to
  read a schema or a stack trace.

## 3. Goals, non-goals, anti-goals

**Goals**
- Every screen has one clear purpose and one leading element; everything else on it is quiet.
- One workspace per project where the conversation and the thing being made are always side by side.
- Playful and interactive through things you can touch and shape, not through decoration.
- Fast and smooth like Linear and Raycast: keyboard-first, instant response, motion only where it explains something.
- Dark by default with a complete light theme.
- One visual system across every screen, including the workspace, Settings and sign-in.

**Non-goals**
- Changing the builder, the API, the data model or the zod contracts in `studio/web/src/lib/mock/studio/schemas.ts`
  and `studio-shared`. This is a UI redesign over the existing data seam.
- Features the product does not have. Kiln shows Deploy, per-app secrets and "Try it" before the app starts; Studio
  has none of these. Design only what the real pipeline can show. They can come back when the backend does.
- A marketing site.

**Anti-goals** (a failure even if it works)
- Looks like any other AI tool: purple, gradients, glows, sparkles, robot icons, "AI" badges, emoji, greeting
  headlines, uppercase tracked labels, cream paper with a serif.
- Playfulness that slows people down: bouncy springs, confetti on routine actions, animation on keyboard actions,
  mascots.
- Machinery instead of outcomes: model names, agent lanes and phase jargon shown to someone who did not ask for them.
- Two products in one: the workspace and the rest of Studio must read as the same system.

## 4. Decisions made with the person

1. **One workspace per project.** The conversation on one side and the thing being made now on the other. The old
   pipeline tabs become views of that panel, not separate pages.
2. **Two views, Simple and Technical,** for the same work (Kiln's model). Picked on first use, remembered, switchable.
3. **The feel is Linear and Raycast:** fast, smooth, keyboard-first.
4. **Dark by default,** with a complete light theme.
5. **Direction** (proposed, accepted without objection):
   - Product: Studio turns a conversation about someone's business into a running app or website, and lets them
     watch it being made.
   - Character: candid, exact, hands-on.
   - World: a maker's workshop. Neutral graphite chrome; colour only where something is being made.
   - Moments: on each screen, the one thing being made (the brief filling in, the build stage, the running app).
   - Signature: Kiln's heat. Only the thing being made right now glows; it cools to solid when done.
6. **Design happens in claude.ai first** (the Kiln design system artifact and the "Kiln — First run" canvas), then
   gets built in `studio/web`. Kiln may be changed freely.

## 5. Structure

### 5.1 Screens

| Screen | Route (kept) | Purpose |
|---|---|---|
| Sign in | `/login` | Get in. Demo accounts stay. |
| Home | `/` | Start something, or get back to it. |
| Project workspace | `/p/[slug]` and every `/p/[slug]/*` | Shape, build and change one app or site. |
| Settings (admin) | `/settings` | Keys, limits, concurrency, running previews. A plain settings page. |

Every existing project URL (`/brief`, `/spec`, `/build`, `/build/[job]`, `/preview`, `/usage`) must keep working and
open the workspace with the matching view selected (`/spec` opens Plan, `/build/[job]` opens Build on that job,
`/preview` opens App, `/usage` opens the usage sheet), so links from builds, toasts and the builder keep landing in the
right place. How (route group, search param, parallel routes) is left to the builder.

### 5.2 Home

- One large composer is the leading element: "Describe the app or site you want". App vs Website and the depth
  (Quick, Standard, Thorough) are small controls attached to the composer, defaulting to App and Standard. They are
  not cards above it.
- Starter ideas sit under the composer as quiet one-line suggestions.
- Below: the projects list. Each row shows name, one line, status in words with a glyph, and when it last changed. A
  project that is building shows the heat mark. Filters (All, In progress, Live, Archived) stay.
- No greeting headline, no "how it works" explainer column. First-time help belongs to the first exchange in the
  workspace.
- Empty state (no projects): the composer alone, with starters.

### 5.3 Project workspace

**Top bar (one slim row).** Back to Home, the project switcher (name plus menu: Usage, Archive, Settings for
admins), the view switcher for the right panel, the Simple/Technical switch, a live dot only while Studio is working,
and the theme toggle. The big project header is gone; the one-liner moves into the Brief view.

**The conversation** sits on the left by default. The person can swap the two sides at any time (a button in the top
bar and in ⌘K), and the choice is remembered. The panel split is resizable and remembered too. One continuous thread
for the whole life of the project:
- the interview (one question at a time, suggestions as tappable answers, keys 1–9, "Skip", "Decide for me");
- answered questions collapse to one line each;
- two approvals, as cards in the thread, exactly where the pipeline has them today: "Approve the brief" when it is
  complete enough (coverage ≥ 85 % and no blocking lint, the existing rule), which starts the plan (the SPEC job for
  apps, the plan job for websites); then "Approve the plan and build" once the plan has passed, which starts the BUILD
  job. Approving the brief does not approve the plan; the gates stay as they are;
- progress as a short list of outcome-shaped steps, not phases: while planning, "Set up a place to keep work items";
  while building, "Made the Board page";
- every later change request with its change card (pages touched, Compare, Undo, time · cost), as today;
- errors in plain words with what happens next, and the raw error behind "Show technical details".
The composer is always at the bottom. While Studio works, Send becomes Stop. Voice input and the "On: page" chip
stay.

**The other side: the thing being made.** Exactly one of these is the leading element at a time:

Apps and websites get the same four views, so both tracks read the same way: **Brief · Plan · Build · App** (Site for
a website). For apps, Plan is today's Spec stage; for websites it is today's Plan page.

| Project status (API) | Default view | What it shows |
|---|---|---|
| `DRAFTING` | Brief | The brief filling in live as answers arrive; coverage shown once, here; lint inline at the section it concerns; each section editable in place. |
| `READY` (brief approved, plan not started) | Plan | The plan about to be made, every piece raw (§6.3). |
| `SPECCING` / plan running | Plan | The plan being made, on the stage: for apps the data model forming, then the look and the screens plan; for websites the sitemap, words and look. In Simple, apps show the things the app keeps as cards with sample records; in Technical, tables, columns, relations, the spec files (tree, markdown, Mermaid, JSON, ERD) and the checker's issues. |
| `SPEC_READY` | Plan | The finished plan with "Try another look", edit in words, and "Approve the plan and build". |
| `SPEC_FAILED` | Plan | The last good plan kept visible, the failure findable, recovery in the conversation. |
| `BUILDING` | Build | The build stage: every planned page appears raw, fires while its writer works (`build.page` sketches in the app's own colours, `build-state.ts`), then cools to solid after the checks. |
| `LIVE` | App | The running app or site in the device frame, following the agent while it changes things. |
| `FAILED` | Build | The last good state kept visible, the failure findable, recovery in the conversation. |

A live app that needs new data goes back to `SPEC_READY` (the newest job is a SPEC job) and opens on Plan. The
"Needs new data" card (today a link to `/spec?ask=`) opens the Plan view with the ask in the composer, in both views.

The person may switch views at any time; Studio never switches the view on its own except when the status changes
(e.g. approve the brief → Plan, approve the plan → Build, build passes → App). Views that have nothing yet are shown
but disabled, with the reason in a tooltip (today's `lockOf` wording).

Usage (cost by phase) is in the project menu in both views, not a tab.

**Small screens:** the conversation and the panel become two tabs.

### 5.4 Settings and sign-in

Plain, consistent with the system: section nav beside setting groups; switches apply at once with a toast; text
fields apply on Save. Sign-in is a single centred form on the canvas with the demo accounts as quick buttons; no
"brief specimen" decoration.

## 6. Interaction

### 6.1 Two views

Kiln's rules apply as written in the Kiln README ("Two views: Simple and Technical"): same work, different words;
technical detail always one click away with "Copy for a developer"; approvals, Stop and failures identical in both;
the app preview identical. Model names, agent lanes, turns and phase names appear in Technical only.

**Technical is for everyone.** The view switch replaces today's UI-only admin checks on technical detail ("Behind the
scenes" in `build-stage.tsx`, the checker's wording in the spec page and `erd-live.tsx`). A USER in Technical sees the
full detail of their own projects: phases, gates, Claude's notes, the checker's issues, usage. ADMIN keeps only what is
really admin: Settings and seeing every project.

### 6.2 Speed and keyboard

- ⌘K opens one command menu (`cmdk` is already a dependency): switch project, switch view, approve, stop, undo the
  last change, toggle Simple/Technical, toggle theme, open the app in a new tab.
- Single keys for frequent moves where they don't fight typing: 1–9 to answer, Esc to stop while the composer is
  focused, ⌘↵ to approve. Hints show in Technical, hidden in Simple (keys still work).
- Clicks respond in the same frame. Edits and answers appear optimistically.
- The last good state stays on screen while new work loads; no full-page skeletons after the first load.
- Menus and the command menu open with no animation.

### 6.3 Playful, through touch

- **The brief is touchable.** Click any piece of it to change it in place (today's brief PATCH). The changed piece
  highlights briefly in the Brief view. Nothing is written to the conversation: the interviewer already reads the
  current brief on its next turn, and a note would need an API change. (My call.)
- **The stage is the show,** in Plan and in Build. Pieces appear first as outlines (raw), glow while being made
  (firing), and cool to solid (fired). In Plan, Simple shows records arriving as sample data with names and avatars;
  Technical shows tables, columns and relations. In Build, pages fire section by section in the app's own look.
  Narration in the footer says what is happening now, with live counters.
- **Replay** (if time allows): once a build finishes, scrub back through it. Job events are already stored with a
  sequence number, so this is UI-only.
- **Delight is rare.** The first build lighting up and cooling, and the app appearing for the first time, may
  celebrate (Kiln's `spark`, once). Routine actions never do.
- Kiln's WhileYouWait and TryIt appear only where the real pipeline supports them (e.g. the website look is chosen
  before the build; the app runs only after its start phase). Don't fake them.

### 6.4 Motion

Follow the Kiln README "Motion" section, which already matches the Linear/Raycast feel: no animation on things done
hundreds of times a day; 120–250ms for UI; one easing family (`ease-out` for entering and press, never `ease-in`);
transform and opacity only; press scale 0.97; state swaps crossfade with a 2px blur; `prefers-reduced-motion`
removes movement and keeps fades. The only slow motion is heat, on the build stage.

## 7. Visual system (Kiln, revised)

Kiln stays the design system and is revised, not replaced. Keep:
- the "quiet chrome, hot work" principle and the heat vocabulary (ember → amber → spark, raw / firing / fired);
- the stage, dark in both themes, so heat always reads as light — this also gives light mode some of the dark drama;
- the two views, the voice and content rules, errors and recovery, destructive-action friction, the accessibility
  rules, Lucide icons at one stroke;
- the component list, minus what Studio does not have (Deploy, EnvVarTable, Connections, secrets in Settings).

Change:
- **Neutrals:** a graphite ramp, neutral with at most a faint warmth. No cream, no clay-tinted surfaces.
- **Dark is the default theme;** light is complete, not an afterthought. Every pairing meets AA in both.
- **Primary action:** off-white with dark text in dark, ink with light text in light. Selection is a surface step
  with a hairline, not a colour. Focus is a distinct, non-heat colour.
- **Type:** weights 400–600 only (Kiln uses 700 for big type); hierarchy from size and colour. The family is chosen
  in the design phase with a trial board (the same screens set in three or four candidates, flipped in place), as was
  done for PrevHealth. Defaults nobody chose (Inter, Geist, DM Sans) need to win the trial to stay. One interface
  family plus one mono for machine names, numbers and keys.
- **No uppercase tracked labels,** no decorative numbering, no greeting headlines anywhere.
- **Density** like Linear: 13–14px UI text, 28–32px rows, hairlines over shadows, small radii.

The tokens land in `studio/web/src/app/globals.css` under the existing shadcn token names, so the kit components
restyle from one file, as they do today.

## 8. How it gets made

Steps 1–3 come before any plan for code; the person approves the screens before the plan is written. The person picks
the typeface from the trial.

1. **Revise Kiln**, the claude.ai design system artifact "Kiln" (slug `234ccf8b-1c85-48b3-9901-b83fe1fc84a9`,
   https://claude.ai/artifact/5Mpg9EJwB8y7VJYkrP2Loi): tokens (graphite, dark-first, type trial, weights), README
   changes from §7, drop the components Studio doesn't have. The Kiln README is the reference for every rule this
   document cites (two views, motion, voice, errors, heat).
2. **Design the screens** on the claude.ai design canvas "Kiln — First run" (slug
   `1d4cfe56-2f5e-4067-9d7f-9ed11fb20856`, https://claude.ai/artifact/4crZmy2mKDyQ4y8fTzUEa1), or a new Studio canvas:
   app shell first, then Home, the workspace in each status of §5.3, in Simple and Technical, dark and light; then
   Settings and sign-in. The person reviews and approves there.
3. **UI Contract** appended to this document on approval (screens, routes, key components), per CLAUDE.md.
4. **Plan** (`superpowers:writing-plans`), then **build** in `studio/web` against the existing hooks in
   `lib/studio/api.ts`, verified in mock mode (`NEXT_PUBLIC_STUDIO_MOCK=1`) and against the real API. No new tests
   (CLAUDE.md).

## 9. Constraints

- `studio/web`: Next.js 16 app router, React 19, Tailwind v4, shadcn `components/ui`, tanstack-query, zod. Already
  installed and to be used: `cmdk`, `sonner`, `vaul`, `react-resizable-panels`, `next-themes`, `lucide-react`,
  `@xyflow/react`, `mermaid`. No new animation library; CSS transitions and WAAPI are enough.
- Data comes only through the hooks in `lib/studio/api.ts`; mock and real modes must both keep working.
- The generated apps' own look (the Brief's Design section, `sitekit`) is not part of this redesign.
- Existing behaviour listed in `2026-11-03-studio-workspace-design.md` (bridge, follow, versions, undo, change cards,
  "Needs new data") stays.

## 10. Left to the builder

- How existing project URLs map to workspace views (§5.1).
- Component decomposition in `components/studio/`, and which current components are reused or retired.
- Exact token values, within §7 and the type trial result.
- Whether Replay ships in the first pass.

## 11. UI Contract (approved screens, 2026-11-06)

The person approved the screens in the claude.ai artifact "Studio screens" (slug `7d74c197-98cc-4c72-80c3-417e543e296d`,
https://claude.ai/artifact/GVXb8KCnr7eYoQFJZN5EsN) and the design system "Kiln" (slug `234ccf8b-1c85-48b3-9901-b83fe1fc84a9`).
Their sources are in the repo: `studio/design/screens/*.html` (+ `assets/`, `shell.*`) and `studio/design/kiln/`
(`project/components/<Name>/{README.md,preview.html}`, `project/components/bundle.css` and `bundle.js`, `parts/*.css`).
**They are the reference for every pixel, word and behaviour below.** Where this contract and §1–10 disagree, this contract wins.

### 11.1 What changed since §1–10 (decided with the person while designing)
- **Kiln v3:** dark first, graphite neutrals, heat ember → amber → spark only on what is being made. Type **Schibsted
  Grotesk** (400/500/600) + **JetBrains Mono**. Icons **Phosphor Light** (Kiln's sprite `#ph-<name>`), not Lucide.
  Kiln is CSS-only `k-` classes + a small runtime (`window.Kiln`: tooltips, segmented arrows, `write`, `cinder`).
- **Cinder**, a pixel-art coal, is Studio's mascot: one *live* Cinder per page (`Kiln.cinder.live`), its mood always
  true to what Studio is doing; it never covers text.
- **Panes:** the conversation, and inside the Brief view the brief and the map, are resizable by their edges and
  foldable into 40px rails; a Layout menu in the top bar replaces the Swap button (Swap ⌘\ and Reset live in it).
- **One map from Brief to Build:** the flow map (a lane per role, the screens as nodes, the journey as edges, the
  records as a lane) is drawn during the interview and stays, in the same places, through Plan (each screen grows into
  its page plan) and Build (each page fills with the real page).
- **The brief is written in place:** every sentence is text you click into (no editor, no Save); ↵ new sentence, ⌫
  joins, ⌘Z undoes; `@` mentions a person, page or record; Studio reads a changed sentence when you leave it.
- **Testing:** the person asked for every screen and interaction to be tested in the UI. Playwright checks live in
  `studio/web/e2e` (a standalone package, so the workspace lockfile is untouched). This overrides §8's "No new tests".

### 11.2 Routes
| Route | Screen (artifact file) | Notes |
|---|---|---|
| `/login` | `signin.html` | Kiln form, demo buttons, Cinder. |
| `/` | `home.html`; `home-first.html` when there are no projects | Composer + In progress bench + Live shelf + Archived toggle. |
| `/p/[slug]` | the workspace | `?view=brief\|plan\|build\|app` (default from status, 11.4); `&job=<id>` (Build on a job); `&ask=<text>` (Plan composer prefilled); `&sheet=usage`. |
| `/settings` | `settings.html` | Admin only (unchanged rule). |
| old `/p/[slug]/brief`, `/spec`, `/build`, `/build/[job]`, `/preview`, `/usage` | — | Permanent redirects to `/p/[slug]?view=…` keeping `job`/`ask` (next.config `redirects`). |

### 11.3 The workspace frame (`interview-v2.html`, `shell.css`, `shell.js`)
- **Top bar** (Kiln TopBar): back to Home · project crumb (switcher menu: Usage, Archive) · Versions (App view only) ·
  centre segmented **Brief · Plan · Build · App** (`Site` for websites; locked views disabled with a reason tooltip;
  an ember live dot on the view where Studio is working) · Search (⌘K) · **Simple/Technical** (⇧⌘T, remembered,
  `data-view` on `<html>`) · **Layout** menu (pane toggles, Swap sides ⌘\, Reset layout) · account menu (theme, sign out).
- **Body:** conversation | panel, a Kiln Splitter between them (8px gap) and a PaneRail when folded; widths and folds
  remembered (`studio-pane-chat`, `studio-pane-brief`); `swapped` remembered; below 760px two tabs (Conversation · panel).
- **Conversation:** one thread for the project's whole life, composer always at the bottom (Send ↔ Stop), live
  Cinder at home on the composer (or the folded rail's foot).

### 11.4 Status → view and composer
| Status | Default view | Composer does | Cinder |
|---|---|---|---|
| `DRAFTING` | Brief (interview) | answers the question (`sendAnswer`), or a free sentence | listening; waits by the question's piece on the map |
| `READY`, `SPECCING` | Plan (planning run) | `useEditSpec` once a plan exists; Stop cancels the job | works on the node being planned |
| `SPEC_READY` | Plan (plan ready) | `useEditSpec` (re-plans touched nodes) | idle at home |
| `SPEC_FAILED` | Plan | recovery in the thread (ErrorCard) | attends the error |
| `BUILDING` | Build | Stop cancels | works on the page being written |
| `FAILED` | Build (needs help) | ErrorCard: Fix it for me / Try again | attends the failed node |
| `LIVE` | App | `useRequestChange` (with the "On: page" chip) | hops onto what is changing |
| `STOPPED` | App (asleep) | sending wakes first | asleep on the sleep card |
| `ARCHIVED` | the last view, read-only | disabled | asleep |
View locks keep today's flags (`briefReady`, `briefApproved`, `specApproved`, `preview`) and `lockOf` wording.
**One module owns all of this** (`lib/studio/views.ts`); Home, the top bar, locks, read-only checks and labels use it.

### 11.5 Views (panel)
- **Brief** (`interview-v2.html`): the brief document written in place (Kiln BriefPanel/BriefPiece/Mention/LintNote,
  `Kiln.write`) beside the flow map (stage `brief`), in a split with rails. Thread: answered questions fold to "N
  answers", Studio's line, the Question with 1–N answers (hover previews the effect on the map), "Approve the brief"
  (ApprovalCard) when the existing rule allows. Notes Studio raises from an edit queue a question in the thread.
- **Plan** (`planning.html`, `plan-ready.html`, `technical-plan.html`; websites `site-plan.html`): the map at stage
  `plan`: page plans in nodes, the Sign in gate across staff lanes, the records lane; record ↔ page lighting that dims
  the rest; the run plays from SPEC job events; "Approve the plan and build", "Try another look" (`useTryLook`);
  Technical adds routes/tables/columns and the spec files beside the map (existing SpecFiles content, Kiln SpecDoc look).
- **Build** (`building.html`, `first-build.html`, `needs-help.html`, `technical-build.html`): the map at stage `build`;
  each node fills with the page sketch in the app's own look as `build.page` events arrive (planned → writing (heat)
  → ready (cooled) | failed (danger edge)); steps in the thread; Stop; ErrorCard on failure; first build ends with
  `react('done')` and "Open the app"; Technical adds checks and the log.
- **App** (`live.html`, `asleep.html`): Kiln DeviceFrame with the preview header (device, reload, page picker, Follow
  Studio, open in a new tab), Versions, Compare, change turns (request → "Thought for" → one sentence → ChangeCard),
  asleep card with Wake; the bridge, follow and undo keep today's behaviour.
- **Home** (`home.html`, `home-first.html`): Kiln HomeStart composer (App/Website; depth only in Technical), ProjectTile
  bench (in progress) and shelf (live), Archived as plain rows; tiles show the app's page sketch in its own look;
  only a building project has heat; Cinder works on the building tile.
- **Settings** (`settings.html`), **Sign in** (`signin.html`): Kiln SettingsRow / TextField as in the artifact.

### 11.6 Engineering rules
- Kiln is vendored, not re-implemented: `bun run kiln:sync` (in `studio/web`) copies `studio/design/kiln/project/components/bundle.{css,js}`
  and `studio/design/kiln/tokens` into `studio/web/src/kiln/`; React components render Kiln's markup and classes
  exactly as in `preview.html`; behaviour comes from `window.Kiln` through small hooks. shadcn tokens in
  `globals.css` map to Kiln tokens so the remaining kit components (dialogs, menus) match.
- The flow map engine (`studio/design/screens/assets/flowmap.js`) is ported to TypeScript as one module
  (`components/studio/map/flowmap.ts`) behind a `<FlowMap>` component; its data comes from `studio/shared/src/map/*.ts` (studio-shared: the web and the API derive the same map; moved there by Task 20, item 7)
  derivations of the real Brief, ScreensPlan, SpecModel and build page states — never from fixtures.
- Data only through `lib/studio/api.ts`; mock mode (`NEXT_PUBLIC_STUDIO_MOCK=1`) and the real API both keep working.
  Mock fixtures for Harbour Clinics mirror the artifact so the app can be compared screen by screen.

### 11.7 Addendum: shapes added by Task 20
Each item of Task 20 ("Close the workarounds") adds its shape here before any code. One subsection per item, in the order they land.

#### Item 8 — remove op and `Brief.rev`
Removing something from the Brief (a rule, an open question, a field) is one request that names the thing by its words. The server does the read and the write; the client never reads first, retries or merges.

**`BriefPatch`** (studio-shared, `patch.ts`):
```ts
type SetPatch = { op?: 'set'; path: string; value: unknown };     // as before: set, or append when the last segment is "-"
type RemovePatch = { op: 'remove'; path: string; match?: string };
type BriefPatch = SetPatch | RemovePatch;
class PatchConflict extends Error {}                              // a removal found nothing to remove
const REMOVE_CONFLICT = 'That sentence changed, so it wasn’t removed.';
```
- `path` is dot-separated as before (`rules.3`, `openQuestions.0`, `design.palette.accent`).
- `remove` on a list item: with `match`, remove the item at the index when its words (`itemText`) equal `match`, otherwise the first item of that list whose words equal `match`, otherwise `PatchConflict`. Without `match`, remove the item at the index, or `PatchConflict` when there is none.
- `remove` on an object path deletes the key (`PatchConflict` when the path does not exist).
- `itemText(item)` is the words of a list item: the string itself, or an object's `text`, or its `when`. It moves from `brief-doc.tsx` to studio-shared, so the client and the server read an item the same way.
- One walker serves the app Brief and the website Brief; each validates the result against its own schema.

**`PATCH /projects/:slug/brief`** takes `{ patches: BriefPatch[] }` or `{ data }` (kept for old clients; the app no longer sends it).
- The patches apply, in order, to the latest version as the server has it when the request is handled. A change that does not fit the schema is 400, as before.
- A body that is not patches is 400 with the sentence that fits what is wrong: "Patches are a list", "Each patch needs a path", "Each patch that sets needs a path and a value", "A patch is a set or a remove" (an unknown `op`), "A removal’s match is the words of what it removes". `parseBriefPatches` in studio-shared does this check; the API and the mock both call it.
- `remove` on an object path deletes an own key of the brief only: a name every object has (`toString`) is not in the brief, so it is a `PatchConflict`.
- **409** when a removal finds nothing: `{ message: "That sentence changed, so it wasn’t removed." }`. The same sentence is the toast in the UI.
- A path through a node that is missing **or null** is a removal that finds nothing (409), not a server error; a set through one makes the node.
- A change the schema refuses is **400** "That change doesn’t fit the brief — <where>: <why>" (up to three problems). It is one function, `refusal` in studio-shared: the API and the mock both answer with it, so they cannot drift.
- When the latest version is approved, the change makes a new version, as before.

**`Brief.rev`** (Prisma): `rev Int @default(0)`, additive. Every write to an unapproved version is `updateMany({ where: { id, rev }, data: { …, rev: { increment: 1 } } })`. A count of 0 means another writer (an interview turn, another PATCH) got there first: the server reads the latest again, applies the same patches to it and tries again, up to 3 times, then answers 503 "Studio is changing this brief right now. Try again in a moment." Creating the next version after an approval retries the same way when the version number is taken. `rev` is also the cache key of the map derivation (item 7).

**The brief document (UI)**: taking a list item out sends `{ patches: [{ op: 'remove', path: '<list>.<index>', match: '<its words>' }] }` and nothing else.
- On 409 the document reads the brief from the server and rebuilds from it, so nothing stale stays on screen.
- When the server's list is the one the page already shows (a double submit, or the sentence went elsewhere first), nothing is said. Otherwise the toast says the 409 sentence.
- Any other failure is the existing "That change didn’t save." toast and a rebuild.

**Approval and the interview use `rev` too.**
- Approving a brief reads it (lint, coverage), then approves only if `rev` is still what was read and the version is not yet approved (`updateMany({ where: { id, rev, approvedAt: null }, … rev + 1 })`). A turn or an edit that landed in between would otherwise be approved without being checked. A refused approval is **409** "The brief changed while you were approving it. Have a look, then approve again." The approval card shows that sentence, the brief is read again, and the card is ready to approve again.
- An interview turn whose patches cannot be saved (the brief too busy, or it refuses them) fails: the stream ends with the existing `error` event, now with `code: 'unsaved'` and the message "Studio couldn’t save that to the brief."; no next question is asked. The page shows that sentence, then reads the brief again, so what was shown live is taken back. Other `error` events keep "Studio couldn’t read that."

#### Item 7 — `/projects` carries the tile picture
Home's tiles draw a miniature of the page their project opens on. Each tile used to fetch the brief, the spec model or the site, and the jobs, then derive a whole map to draw one page: about two requests per tile (55–60 at 30 projects, ledger #157). The list now carries what each tile draws, and Home makes no per-tile request.

**The derivation moves to studio-shared** (`studio/shared/src/map/`), one for the web and the API, with no re-export left behind: `types.ts` (was `components/studio/map/types.ts`), `from-brief.ts`, `from-plan.ts`, `from-site.ts`, `icons.ts`, `check.ts`, `build-states.ts`, `fields.ts` (`formFields`, was `build/fields.ts`) and `fonts.ts` (`familyOf`, from `site-fonts.ts`). Two names change because studio-shared already had them: the map's `Stage` is `MapStage`, and the map's `roleName` is the contract's (the two agree on every valid role key). Their tests move to `shared/test/map/`.

**`TilePicture`** (studio-shared, `map/tile.ts`):
```ts
type TilePicture =
  | { kind: 'sketch'; pages: string[] }   // up to 5 screen names: nothing is settled enough to draw a page
  | { kind: 'page'; map: MapData; node: string; me: Record<number, string>; email: string };
type TileNeed = 'sketch' | 'page' | 'full';
type TileInput =
  | { kind: 'APP'; brief: Brief; model?: TileModel | null }          // model: the spec model on disk, as GET /spec/model reads it
  | { kind: 'SITE'; brief: SiteBrief; site?: { plan: SitePlan | null; look: SiteLook | null } | null };
tilePicture(input: TileInput, need: TileNeed): TilePicture
tileNeed(status: string, built: boolean): TileNeed
```
- `tileNeed` is what the tile used to decide in the web: `SPECCING` and `BUILDING` are `full`; `SPEC_READY`, `LIVE` and `STOPPED` are `page`; `SPEC_FAILED` and `FAILED` are `page` when a build was ever made (the last version made is drawn), else `sketch`; `DRAFTING`, `READY` and `ARCHIVED` are `sketch`.
- `tilePicture` is `sketch` for `need: 'sketch'`, or when the map has no page to open on (a brief with no screens). Otherwise it is a `page`, drawn from the plan when there is one (an app's model with screens; a site's plan) and from the brief when there is not yet (an app's brief map; a site's pages by name, without sections), as the tile always drew it. A sketch lists the names of the brief's pages (a site's pages), not the sign-in gate, at most five.
- `page.node` is the page the project opens on (`landing`): a site's home page; an app's page for the first role that signs in, the one that role lands on (the plan's `auth.landing`, else the Brief's `landsOn`; `landsOn` finds it), else the top page of that role's lane. (The tile used to take the top page of the lane, which is not where the role lands: Harbour's front desk lands on Today, whose row sits below Appointments.) `me` is who is signed in on each lane's pages (the seed's demo person for the role, else the role's initials) and `email` the gate's; `miniWho` computes them. A site has `me: {}` and `email: ''`.
- `page.map` is trimmed to what `PageMini` reads: `name`, `cols`, `lanes`, `keeps`, `gate`, `look` and `layout`; the landing page whole; the other pages of its lane (for a site, every other page) as menu stubs (`id`, `lane`, `col`, `depth`, `idx`, `name`, `icon`, `route`, `secs: []`); only the records its sections use; no `edges`, `verbs` or `notes`.
- `full` keeps every page whole (and the gate), with the records they use, so the lead tile can draw the page being written.
- A website's map carries its header as its plan has it: **`MapData.nav?: { links: string[]; cta?: string }`** (the labels of `plan.nav.links` and of `plan.nav.cta`; absent while the site has only its brief). It is kept in the trimmed map. A plan-ready tile draws it as the site's nav.
- Budget: Harbour's `page` picture is under 4 KB of JSON (a test holds it); `full` is about 6 KB.

**`GET /projects`** adds `picture?: TilePicture | null` to every `ProjectView` of the list. `GET /projects/:slug` does not carry it. `null` when there is no brief or the picture will not draw (a log line says why, once): the tile draws its sketch. `lastBuild` adds `id` and `startedAt` (null until the job starts), so a building tile follows its stream and ticks its clock without polling the jobs.

**The list cache** (`api/src/studio/pictures.ts`, `PictureCache`): one entry per slug, `{ key, pic }`. The key is `${brief.id}.${brief.rev}|${need}|${mtimes}`, where `mtimes` are stat calls on `specs/<slug>/{<slug>.manifest.json, screens.json, look.json, seed/catalog.json, seed/users.json}` (APP) or `site-specs/<slug>/{plan.json, look.json}` (SITE), each `missing` when the file is not there, and nothing for `sketch`. A hit returns the stored picture; a miss reads the model with `readSpecModel(slug)` (extracted from `SpecService.model` into `spec-disk.ts`, so Projects does not need Spec) or the site's plan and look (`site/site-disk.ts`), derives, and stores it, a failure included (it is not tried again until the key changes). Files that are gone (`missing` in the key) leave the picture to the brief alone. No schema change.

**The mock** attaches the same `picture` (from the same `tilePicture`, the mock brief, `planOf` and the site fixtures) to `listProjects()` and `listSites()`, and `lastBuild.{id,startedAt}`.

**What a tile draws, by state.** `PageMini` has a part state `plan` beside `raw`, `hot`, `in` and `failed`: the plan before anything is written, each part drawn by kind in the app's look with bars where the words go, a pill where the button goes and a crossed box where a picture goes (home-tiles.css `.s-home-m--plan`); its top is a website's nav (name, links, the call to action) or an app's bar and its page's name over a line. A plan-ready tile (`SPEC_READY`, a website or an app) draws its parts in this state, on its stacked sheets. A tile lays its page out at 176px wide and 200px tall (the lead's wide window keeps the Build map's 288px scale) and its window crops below, so a one-column tile's type is the share of its width that the artifact's is (a title line is at least 6% of the tile's width); the Build map is unchanged.

**The mock's website screenshots** (`site/shots/<slug>.webp`, made by `e2e/tools/site-shots.ts` from the Preview's own page at the crawl's 1280×800, kept at half size): the `site-shot` route serves a site's home page (desktop) from its file while the site's plan and look are the seed's, as the real API serves the crawl's PNG. Any other page, the mobile shot, and a site whose plan or look has changed in the mock are drawn as before (the stand-in sketch of the site as it is now); the change cards' before and after shots are the home page's top, which the scripted footer change does not touch.

**The tile (UI)** reads `p.picture`: `sketch` draws the dashed sketch with the project's name; `page` draws `PageMini` with `ctx = { app: p.name, data: picture.map, me, email, tech }`. The lead building tile streams the build by `p.lastBuild.id` and draws the page being written (`run.current`) from the `full` map; its clock counts from `p.lastBuild.startedAt`. A tile still loads fonts and starts its stream only once it has been on screen. No picture (null or absent) and a picture that does not draw (a malformed payload, caught by the tile's guard) both draw the sketch. Home's network is the list, the lead's event stream and the screenshots.

#### Item 1 — the remaining-questions count
The Brief head says how many questions are left ("About 3 more questions", "One more question", as `interview-v2-screen.js` `setLeft`), where it showed `p.coverage%` as a stand-in. The number is the interviewer's own pacing, worked out in code: the model does not count, so it cannot jump between turns.

**studio-shared** (`coverage.ts`, `site/coverage.ts`):
```ts
const DEPTH_QUESTIONS = { quick: [4, 6], standard: [8, 12], thorough: [15, 20] } as const;   // [least, most]: replaces the interviewer's DEPTH_TARGET strings
questionsLeft(b: Brief, answered: number): number
const SITE_DEPTH_QUESTIONS = { quick: [3, 5], standard: [6, 8], thorough: [12, 15] } as const;   // the website interview's own targets (it asks fewer)
siteQuestionsLeft(b: SiteBrief, answered: number, asked?: Iterable<string | null | undefined>): number   // asked: the dimensions of Studio's questions so far
siteReady(b: SiteBrief): boolean                                                                          // siteCoverage ≥ SITE_REVIEW_AT
```
- `answered` is the questions the person has answered so far (the one-liner is not an answer); a negative or fractional number counts as 0.
- `0` when the brief is ready: an app's `coverage ≥ APPROVE_AT && !isBlocked(lint(b))` (what `briefReady` says); a website's `siteReady` (`siteCoverage ≥ SITE_REVIEW_AT`, 65: what the API's `briefReady` says for a site, where the interview hands over to the Brief page; the API, the mock and the count all use this one function).
- Otherwise `max(1, need, least − answered)`. `need` is what is open: for an app, each stage with a dimension under 100% (or the business stage without an industry) counts 1, the work stage counts its open dimensions (records and lifecycles are two questions), and the batched stages (screens, alerts and reports; look and demo) count 1 each; for a website, each open dimension counts 1 (one question per topic), plus 1 for the organisation stage when only its industry is missing, and **a topic that has had its question counts nothing**: the site interview asks one question per topic and never goes back (`siteStageOf`'s `asked`), so an answer that leaves its topic under 100% still lowers the count, and the `asked` topics, with `siteStageOf`'s `!asked.has('purpose')` clause for the organisation stage, are left out exactly as `siteStageOf` leaves them out. The app interview has no such list (`stageOf` reads coverage only, and sends the interview back to a stage that is still under 100%), so an app's count has none. The first stage that stands open is the same one `stageOf` / `siteStageOf` names: one helper decides "open" for each.
- A heuristic (`ponytail:`): if it reads off, tune the weights in these two functions; no model call is needed. An app's `b.openQuestions` join `need` (item 6); a website's do not: they are facts and undecided points the person settles on the Brief page, which the site interview never asks twice.

**API**: `GET /projects/:slug/brief` (app and website) adds `left: number | null` to the view: `null` once the version is approved, else `questionsLeft(data, answered)` (a website: `siteQuestionsLeft(data, answered, asked)`) with `answered = count(PERSON messages) − 1` and `asked` = the `dimension` of the STUDIO messages **that have had their answer**, from one read of the project's messages, in the order they were made, beside the read of every version (`ProjectsService.interviewed`). `readInterview(messages)` in studio-shared reads both numbers, for the API and the mock alike. The question that is still open (Studio's last message, with nothing of the person's after it) is not in `asked`: the count includes it, as the artifact's N does ("About 3 more questions" while the first of the three is open), so a website says "About 6 more questions" with its sixth topic's question open and "About 5" once it is answered, as an app does. No Prisma change.

**The interviewer** (`builder/src/interviewer.ts`, `site/interviewer.ts`): `<progress>` reads "N questions asked so far; about L more questions to go (the person sees this estimate); target lo–hi for <depth> depth …". `answered` is the number of questions asked so far (each has been answered when this turn runs); a website's also gets `dimsOf(asked)`, the topics it has asked about. No new event: the page reads the brief again after each turn, and that carries the number.

**The mock**: the brief route's `GET` adds `left` from the same functions (`answered` = the PERSON messages of the project minus 1, and for a website `asked` = the STUDIO messages' dimensions). The mock's website `briefReady` is the API's: `siteReady` (it was `≥ SITE_APPROVE_AT` with no blocking lint, which left a website between 65% and 79% with a blank head); approving still needs `SITE_APPROVE_AT`.

**The head (UI)**: `BriefView` (`lib/studio/api.ts`) adds `left?: number | null`. The head's state element, in order: "Version N · approved" once approved; "Ready to plan" (the check) when the brief is ready; else `About <k-num>N</k-num> more questions` / `One more question` in a `k-briefpanel__meta` with `aria-live="polite"`. No `left` (an old API), `null` or `0` without being ready: no count, never the percentage. While the brief refetches the last value stays: same element, text only. The "% covered" branch is gone from the head; the approval card keeps "88% covered" (the artifact's words).

#### Item 9 — an edit is not an answer
Words the person writes into the brief (a sentence of their own, "Take out: …") used to go to the interview as `POST /messages`, so they consumed the open question: the interviewer took them as the answer to it (ledger #93). An edit is not part of the conversation (the artifact does not echo it either, `interview-v2-screen.js`), so it gets its own endpoint, and **no `Message` row**: the thread's pairing (`readThread`), the retry dedupe of `answer()` and "the latest PERSON message" stay correct without a special case, and the open question stays the same question (same id, same answers).

**`POST /projects/:slug/brief/edits { text }`** (`text`: 1–8000 characters; longer is cut) → server-sent `InterviewEvent`s: `brief.patch`\*, `coverage`, then `{ type: 'edit.done'; applied: number }` or `error`.
- 400 "Write the change first" when the text is empty; 503 (Claude's own sentence) when Claude is not available; 404 for no such project. There is no 409: the writes are rev-safe (item 8), so an edit and an interview turn at the same time both land.
- It routes by kind like `POST /messages` (an app's or a website's interviewer). The page closing does not cancel the run: its patches are saved when it ends, and the page reads the brief again when its stream ends.
- `applied` is the number of patches saved (0 when the words decide nothing).

**`InterviewEvent`** (studio-shared): `brief.patch` carries a whole `BriefPatch` (a set, or a `remove` with its `match`), and gains `| { type: 'edit.done'; applied: number }`. `patchOfEvent(e)` reads the patch out of an event, one way for the API, the page and the mock.

**The interviewer** (`builder/src/interviewer.ts` and `site/interviewer.ts`) gets `--mode edit`:
- input `{ brief, version, transcript, edit, open }`, `open` being the open question's text, or null;
- its only tool is `update_brief`; no `ask`. `update_brief` takes `op` (`set`, the default, or `remove`) and `match` beside `path` and `value_json`, in both modes, so "Take out: …" removes the item by its words instead of rewriting a list;
- when the depth was chosen by the person (`depthLocked`), nothing may change it in either mode: `keepDepth` (studio-shared) refuses a path at or under `context.depth` / `context.depthLocked`, **and the removal of `context`** (the schema would put back the default depth and unlock it), and keeps the depth on a `context` that is set;
- the system prompt gets: "This turn is an edit the person wrote into the brief. Record it. Don’t ask anything; the open question stays open. Record only what the words decide; don’t guess the rest.";
- the context ends "Record what the edit tells you with update_brief, then stop. Don’t ask anything." and carries `<edit>` and `<open_question>` instead of `<latest_answer>`;
- it exits 0 when the run ends, with or without patches; a run that failed without patches is an `error`.

**`InterviewService.edit(project, text, emit, signal?)`** (and the website's) spawns that run, relays its `brief.patch` and `coverage` events, saves the patches with `writeBrief` through `saveTurn` (a brief that will not take them is the `unsaved` error, as for a turn), records the usage as "Interview · brief edit", and ends with `edit.done`. No message is created and no question is written. A run that failed after it had patches saves them and ends with `edit.done`; one that failed with none is an `error`. A run stops after `INTERVIEW_TURN_LIMIT_MS` (studio-shared, 240 s, a turn's too) with "The interviewer took too long." and the person's next step in its own words: "Try the change again." for an edit, "Send your answer again." for an answer.

**The mock** has the same route (`/api/mock/studio/projects/:slug/brief/edits`, apps and websites): it streams the patches the scripted interviewer makes of the words and ends with `edit.done`. "Take out: X" becomes a `remove` of the list item that says X; any other words become a rule (an app) or a motion idea (a website). No message is created, and the interview's scripted "closed" special case is gone.

**The page.** `editBrief(slug, text, signal?)` (`lib/studio/api.ts`, beside `sendAnswer`) streams the same events. The interview host adds `edit(text)` on the same chain as `ask`, so an edit and an answer never interleave; it applies `brief.patch` to the live brief (the brief and the map change as Studio writes) and, when the stream ends, reads the brief and the project again, not the messages. How it ended is one toast (`readEdit`, used by the host and by BriefDoc without one), and the brief is read again so nothing unsaved stays:
- recorded (`edit.done` with patches): none;
- nothing to record (`edit.done` with 0 applied): "Studio read that, but it changed nothing in the brief.";
- an `error` event with `code: 'unsaved'`: "Studio couldn’t save that to the brief.";
- any other `error` event, or a non-2xx: "Studio couldn’t read that.";
- a stream that **dropped**: it ended with neither `edit.done` nor `error`, or the network failed on the way (a request that never got an answer included: the server may have it). That is not a failure, because the server keeps reading the edit and may still save it: "The connection dropped. Check the brief before writing that again." The page reads the brief and the project again at once, and once more when the server's run would have timed out and saved (`INTERVIEW_TURN_LIMIT_MS + INTERVIEW_RUN_GRACE_MS` after the drop; the 5 s grace covers the API's up to 1 s wait for a stopped run to die, and the save), so a late save shows without a reload.
`BriefDoc` takes `edit` beside `ask`:
- a sentence of the person's own that is not one field, a new one ("Add a detail"), and "Take out: …" go to `edit`;
- "Ask me about it" stays `ask`: it asks for a question in the conversation, and waits until the open question is answered;
- the composer and the answers stay `ask`.
Edge states: an edit while a turn streams waits its turn on the chain, with the words kept on the page; an edit that is not recorded (any of the toasts above) leaves the sentence on the page until the person stops writing, and then the document is built again from the server, so the page never keeps a sentence the brief does not have; two tabs are safe (rev); an expired session is renewed by `authed()`; a read-only brief has no edit. Old clients still send sentences to `/messages`, which is harmless.

#### Item 6 — open questions as notes on the map
What the interview has left undecided used to be a sentence in the brief and nothing else. The artifact draws it on the map as a dashed piece beside the screen it is about ("Who hears about changes?", `interview-v2-screen.js` `ASKS`), brighter while it is the question being asked. The map takes a note for each: a decided note (a rule, a message) stays what the plan draws. A question still open at approval is not dropped (final review I3): the approval card says "N questions still open", the Plan and Build maps (`withOpenQuestions`, `lib/studio/brief/map-notes.ts`) hang the same notes, each in the cell the Brief view gave it when that cell is still free, and the schema, screens and workflows prompts say they are undecided: choose the plainest default for each and record it where the agent writes (the screens agent names it in the plan's lead; the other two say so where they use it).

**`openQuestions`** (studio-shared, `brief.ts`; the website Brief, `site/brief.ts`, uses the same `openQuestionSchema`):
```ts
type OpenQuestion = { text: string; label: string; about: string };
const openQuestionSchema = z.preprocess((v) => (typeof v === 'string' ? { text: v } : v),
  z.object({ text: z.string().min(1), label: z.string().default(''), about: z.string().default('') }));
openQuestions: z.array(openQuestionSchema).default([])
```
- A stored string parses as `{ text }`, so nothing is migrated: the first write after the change stores objects. `PATCH /brief` bodies, `{ data }` and an interviewer's `value_json` that still send a string are read the same way (every write reads the stored brief through the schema before it applies a patch). `itemText` already reads `.text`, so a removal by its words (`match`) finds an object.
- `label`: 2–5 words ending in "?", what the map says ("Who hears about changes?"). `about`: a mention ref, `page:<screen key>` (a website's page key, or its path), `role:<role key>` or `rec:<record key>` (a website's: its form key), or ''. A ref that names nothing is not an error: it anchors nothing (below).
- The brief document binds the sentence to `openQuestions.<i>.text` (`sentences.ts`, `site-sentences.ts`); `m.items` already matches the prefix, so taking it out is the same remove by its words. Words the person rewrites in the sentence clear its `label` (the old label would describe other words); `about` stays.
- **The count** (item 1): an app's `questionsLeft` adds `b.openQuestions.length` to what is open (`need`), when the brief is not ready; a ready brief is 0 with questions held, as before. A website's `siteQuestionsLeft` adds nothing: its open questions are facts and undecided points the person settles on the Brief page, and the site interview never asks a fact twice, so they are not questions left to ask. The map still draws them.

**The question in the conversation.** The `ask` tool takes two more fields, `label` and `about` (both optional), and the interviewer prints them in its `ask` line. `Message` (Prisma) gains `label String?` and `about String?` (additive, nullable); the API keeps them as the model wrote them, a `label` trimmed and cut at 60 characters and an `about` only when it is a ref's shape (`/^(page|role|rec):\S+$/`) and at most 120 characters (a longer one is not cut into another ref; `cleanAsk` in studio-shared, beside `patchOfEvent`), else null. `GET /messages` returns `label: string | null` and `about: string | null` on every message; `question.done` carries `label` and `about` (strings, '' for none); the thread's `Line` carries them (`''` for none).
- The interviewer prompt: the schema line is `openQuestions [{text, label, about}]` (both). The app's: "When something stays undecided that you’ll ask later, add it to openQuestions (label for the map, about what) and remove it once settled; ask them before wrapping up." The website's: "When a fact is missing or something stays undecided, add it to openQuestions (label for the map, about the page) and remove it once settled; the person settles it on the Brief page." (its own rule, never to ask a fact twice, stands, and its example is an object). The `ask` instruction asks for its `label` and `about` too.
- **The edit prompt**: `EDIT_ADDENDUM`'s last sentence, "Record only what the words decide; don’t guess the rest.", is now "If the words leave something undecided, add it to openQuestions (label for the map, about what) instead of guessing." (both interviewers).

**`MapNote`** (studio-shared, `map/types.ts`):
```ts
type MapNote = { …; kind: 'rule' | 'badge' | 'ask'; col?: number; asking?: boolean }
```
For `ask`: `t: [label, label]`, `tip` the whole question, `uses` the records its ref names, `anchor` the node it is about, `lane` and `col` its cell (a website's tree has neither), `asking` true for the open question. `id`: `q-open` for the open question, else `q-<i>` (its index in `b.openQuestions`).

**`questionNotes(b, d, open?, match?)`** (`map/notes.ts`; pure; `b` needs only `openQuestions`) → `{ notes: MapNote[]; edges: MapEdge[]; cols: number }`, which the caller adds to the map (`cols`: the map's columns, grown when a note needs one).
- **Sources**, in this order: `open` (`{ text, label, about }`, the question waiting for an answer: state `ask`, `asking`) and then each `b.openQuestions[i]` (state `raw`), leaving out one whose text equals `open`'s.
- **Anchor**, `nodeOfRef(d, ref)`: `page:<key>` is the node whose id is the key (or its kebab case, or whose route is the key); `role:<key>` the node with the lowest `col` in that role's lane; `rec:<key>` the first node with a section about it (`uses[0]`), else the first with a section that uses it. The gate is never an anchor. `about` first; when it names nothing, `match(text)` (the caller's text match: brief-view builds it from the mention linker the document uses, and `nodeAbout` for Cinder reads the same function), else no anchor: **no note**, and the question stays a sentence and a line in the thread.
- **Cell** (lanes), searched outward from the screen: its column first, the nearest lane first (a tie goes to the lane below); then the neighbouring columns, nearest first (a tie goes to the later), each in the same lane order. The screen's own lane is not a place (the link would run along the lane, under its screens) unless the map has no other lane. A cell is a place when it holds no screen, no earlier note, no line of the journey or of a lane and no earlier link, **and the same holds for every cell the link to it crosses**: the cells of the note's row between the screen's lane and its own. When no cell on the board qualifies, a new column is made (the nearest to the board that has one) and the note goes there; its link crosses nothing either. A website's tree has no cells: its note hangs under its page (centred on it), notes of one page stacking, a quiet line from the page, or from the note above, to each. The home page's keep left of the line that runs down from it to its pages (so none sits on it), and the row of pages moves down when they would reach it; the board grows to hold a page's stack. The question being asked keeps 44px of air above it, for Cinder, as a screen's top does.
- **Link** `{ id: 'qe-<id>', a: anchor, b: 'note:<id>', path: 'note', kind: 'soft' }` (a tree's note: `path: 'u'`). The engine draws **every question's link dashed**, as interview-v2 draws q3c, in the state of its note: `ask` for the question being asked, `raw` for a held one (its own state, never the screens' or a blanket rule of the stage: the journey's links stay solid). The route: in the note's own row, straight across the lanes out of the screen's side (the artifact's q3c); in another row, out of the screen's side into the gutter beside its lane (4px inside it), along the gutter to the note's row, and across the lanes between to the note's near side. So the link passes over exactly the cells counted above, and over no screen or note.
- **Label**: the Brief's `label`, else `askLabel(text)`: the text's first clause (up to a colon, semicolon or dash) less its closing `?.!`, cut at a word at most 32 characters in and ended with "…" when it was longer, plus "?". The piece is cut by CSS (one line, ellipsis; upright, two lines) and its tooltip is the whole question.
- `problems()` (`map/check.ts`) accepts `note:<id>` as an edge's end and checks the notes: a known anchor, a cell inside the grid, no two on one cell, none on a node. It checks no grid for a website's tree (it has none).

**The map engine** draws an `ask` note as `<span class="s-fm-piece s-fm-ask" role="note" tabindex="0" data-note="<id>" data-key="note:<id>" data-state="ask|raw" data-trunc data-tip="<question>" data-cinder-perch>`; the state is the note's own (`asking` → `ask`, else `raw`) and the engine never derives it from the anchor. CSS is the artifact's (`interview-v2-screen.css` `.s-iv2-pending`): 11px, `--text-muted`, a dashed `--line-strong` border and no fill; `ask`: `--text-secondary` and a `--line-control` border (the brighter one). Layout: the note sits at its cell, level with the node strips (`at(lane, col)`, the brief strip's height), centred on the lane; its dashed link is drawn as the Link bullet says. A lit record that the note uses, or a lit screen it is about, lights it; pointing at a note lights its screen; and a note not lit steps back with the other pieces (`.s-fm-ask` joins the lighting rule).

**Cinder** waits by `note:q-open` when the map has it and it can perch there (the artifact: "waits by the question's piece"), else by the screen `nodeAbout` finds, under the same check, else at home. It can perch by a piece only when that piece is wholly inside the visible map and Cinder's body above it covers no screen, note, lane name or verb (never covering text); the check runs again when the map pane scrolls, resizes, folds or unfolds, and Cinder moves only when the answer changes.

**The mock** has the same shapes: the Harbour transcript's open questions carry `label` and `about` (the artifact's `ASKS`: "If they miss it?", "Their first screen?", "Who hears about changes?"); the scripted interviewers' `QUESTIONS` gain `label` and `about` per dimension (notifications: "Who hears about changes?" about `rec:<first record>`; screens: "Their first screen?" about `role:<first staff role>`; a website's likewise by page); the fixture's open question is `{ text, label: 'Leave counts as covered?', about: 'rec:attendanceDay' }`. **The "?" rule**: words written into the brief (`POST /brief/edits`) that end with "?" are recorded as an open question instead of a rule or a motion idea: `{ text: <the words>, label: askLabel(words), about: <the first thing the mention linker finds in them> }`, because a question decides nothing. The e2e pins it.

**Edge states.** An empty map has no notes. Ten open questions each find a cell whose link crosses no screen or note, the board growing a column when no cell on it qualifies. A long label is cut and its tooltip is whole. A bad `about` falls back to the text match, then to nothing. When the answer arrives (the person answers: no open question while the turn runs) `q-open` is gone and the answer's patches fire the map as before; the next question's note comes with it. Two tabs derive the same notes from the same server data. Phones and upright maps use the same cell rule (lanes are columns). A stale tab of the old client would choke on an object item (`link(q)`): web and API deploy together.

#### Item 5 — answer previews in the interview
The artifact previews the answer under the pointer (then the focused one) on the map as a ghost, and as a dashed sentence when only the brief is in view (`interview-v2-screen.js` `syncPreview`, `ghostLine`). The product's answers are written by the model, so the interviewer writes each suggestion's effect itself, once, right after the question. **There is no dry-run endpoint and no model call on hover or focus**: the preview is a pure function of the brief, the stored patches and `applyPatch` in the browser. The same patches are applied when that suggestion is picked, so the preview is the outcome (the model may add more). **Typed words are never previewed.** A website previews the same way as an app.

**Effects** (studio-shared, `patch.ts`):
```ts
type AnswerEffects = (BriefPatch[] | null)[];   // one entry per suggestion, by index: its patches, or null when it has none to show
previewEffects(brief, apply, guard, count, raw): { effects: AnswerEffects; dropped: { suggestion: number; reason: string }[] }   // what `preview_answers` sends, checked: the builder calls it, and writes a stderr line (`preview: suggestion N dropped: <reason>`) for each dropped suggestion
readEffects(raw: unknown, count: number): AnswerEffects | null    // a stored or relayed value, checked: the API, the mock and the page call it
```
- `previewEffects` takes the tool's `{ suggestion: number; patches: { path; op?; value_json?; match? }[] }[]`. A suggestion's patches are read as `update_brief` reads them (`value_json` is JSON text), passed through `guard` (the interviewer's own refusals: a depth the person chose, a website's uploads), and applied in order with `apply` (`applyPatch` / `applySitePatch`) to the turn's brief as it stands when `ask` was called. A set that is not valid in every respect (a bad index, an unreadable value, a patch refused or that does not apply, no patches) is `null`: **a suggestion is previewed whole or not at all**. The first set for an index wins; a suggestion that is not one of the `count` is dropped.
- `readEffects` is `null` unless `raw` is a list; each entry is parsed with `parseBriefPatches` and is `null` when it is not an array of patches, is empty, or does not parse. The result has exactly `count` entries.

**The interviewer** (`builder/src/interviewer.ts`, `site/interviewer.ts`; not `--mode edit`, which keeps `update_brief` only):
- `ask`'s result reads "ok — now call preview_answers, then stop." (the website's closing line, which offers only "Review the brief", keeps "ok — the turn is over; stop here.").
- New tool `preview_answers({ effects: { suggestion: number; patches: { path, op?, value_json?, match? }[] }[] })`: called once, after `ask`. It prints `{ type: 'effects', effects: AnswerEffects }` and answers "ok — the turn is over; stop here." Before `ask` it is refused ("Call ask first"); a second call is refused as already sent.
- `update_brief` after `ask` is refused: "The question is asked, so the Brief is closed for this turn. Call preview_answers, or stop."
- The prompt's "Each turn" gets step 3: after `ask`, call `preview_answers` with, for each suggestion, exactly the `update_brief` patches you would make if the person sent that suggestion as written, and skip a suggestion you can't predict; nothing after it. `maxTurns` is 10 (it was 8).
- A pick's context (below): `<picked option="N">The person picked this suggestion; its effect is already in the brief (<the patches>); record only what it implies beyond that.</picked>`.

**API** (`interview.service.ts`, `site/site-interview.service.ts`). A turn no longer waits for the run to end before it asks:
- On the `ask` line, in one serialized chain (so the question is always saved before its effects): 1. the patches written so far are saved (`writeBrief`, rev-safe, as the end of a turn did); 2. the STUDIO message is created (`label`, `about`, `effects: null`); 3. `question.delta`\* and `question.done { id, dimension, suggestions, label, about }` are emitted. The question appears while the model is still writing the previews. A failure to save fails the turn as before (`unsaved`), and the run is stopped.
- On the `effects` line (after the message exists): `readEffects(line.effects, suggestions.length)`; when it has any set, the message's `effects` is stored, then `question.effects { id, effects }` is emitted. No sets (or malformed) stores and emits nothing. The stream ends when the process ends; `usage` is recorded then.
- The fallback question (the run ended without `ask`) is unchanged: patches saved after the run, the question made up from the stage.
- **Once the question is saved the turn stands**: an abort (the page closing, or its own limit) afterwards makes no "cancelled" error and does not stop the run, which finishes writing the previews (its limit, `INTERVIEW_TURN_LIMIT_MS`, still applies); a stream that drops after `question.done` is not a failure. An abort before it is as before: nothing saved, "The answer was cancelled."
- **`Message.effects Json?`** (Prisma, additive). `messageView` returns `effects: AnswerEffects | null` (null when absent or not readable).
- A failure to store the previews once the question is saved is **not** a failed turn: it is logged with the message's id, nothing about the previews is sent, and the run goes on (and reports its usage); the page reads the previews when it next reads the messages. A hook that fails before the question is saved stops the run and fails the turn as before. The hook bodies and their chain live once, in `interview-ask.ts` (`questionHooks`, `hookChain`), for apps and websites.
- **No per-project turn lock exists, and none is added.** The old run may still be writing previews when the person picks: that pick finds no stored effects and is handled as typed (below). The old run's effects then land on its own, now older, message and are never applied: a pick applies only the effects of the latest STUDIO message.

**`POST /projects/:slug/messages { text, pick?: { message: string; option: number } }`**: `pick` says the text is the suggestion `option` of the message `message`. The turn applies it only when **all** hold: `message` is the STUDIO message the answer replies to (the latest one), `text` is that message's suggestion `option` as written, `effects[option]` is a set, and the set still applies, that is `writeBrief` takes it (a conflict, a refusal or a busy brief is not an error here). Then the effects are written at once (one `writeBrief`), `brief.patch` is emitted for each, the message's `effects` is cleared (a retry after a failed turn does not apply them twice), and the interviewer is run on the brief as it now stands with the pick's context line (`picked: { option, applied }` in its input). In every other case the answer is treated as typed: no effects are applied, no error is raised, and the interviewer reads the answer as it always did. A malformed `pick` is ignored.

**Shared types** (`events.ts`): `InterviewEvent` gains `| { type: 'question.effects'; id: string; effects: AnswerEffects }`.

**The mock** (`messages/route.ts`, the site's too) has the same shapes. After `question.done` it sends `question.effects` with `suggestions.map(s => the patches its scripted turn would make)`, kept only where they apply to the brief as it stands, and stores them on the message (`effects`; `null` when none). A `pick` of the latest question's suggestion whose stored set applies makes that turn's patches the stored set, the same way. The seeds' open question (a drafting Harbour, a drafting Marrow & Grain) carries stored effects. **`DRAFTING` reads like the artifact mid-interview**: the brief is partly filled (Harbour as the artifact leaves it after its sixth answer, a website as it stands two answers in) so the head counts the questions left (`questionsLeft`), the brief holds two open questions with a label and what they are about (dashed notes on the map), and the last message is a question with its label, what it is about, its suggestions and their effects. The scenario's `finished: true` gives the finished interview that the other tests start from (the full brief, the closing line).

**The page.**
- `Message` and `Line` carry `effects` (read with `readEffects`; malformed is ignored, so no preview). `sendAnswer(slug, text, { pick })`.
- **The host** (`useInterviewHost`): `run()` resolves at `question.done`: it reads the messages, the brief and the project again, unlocks the options (`locked={!!t && !t.asked}`) and ends the turn. The stream is read on, detached, for `question.effects`, which is written into the messages cache at once (`setQueryData`) and the messages are read again (the server stored the effects before it sent them, so a read that was in flight cannot take them back out). A drop after `question.done` is not an error and says nothing: the previews come with the next messages read. The next pick never waits for the previews. A drop before `question.done` is handled as before.
- The host exposes `preview: { id: string; i: number } | null` and `setPreview`, and `ghost: BriefPatch[] | null` (the effects of the previewed option of the question being answered or waiting, less the patches this turn has already brought; none when the preview names another message, the option has none, or the patches have all landed). A pick's ghost is dropped at the first patch of the turn that is not the next of the picked answer's effects (the server read the pick as typed), and a list that opens again after a failed turn previews the answer under the pointer at once. `Line` carries `effects` and `at` beside `options`, one entry per option: what it would do, and which of the message's suggestions it is (-1 for the page's own "Decide for me"), which is how a pick names it to the server. A pick sets the preview to the picked option for the turn, so the ghost stays until its patches land and the piece goes from ghost to firing; typed words clear it.
- **`Question`** (`components/kiln/question.tsx`) gets `onPreview(i | null)`: the option under the pointer, else the focused one (`pointerenter` and `focus` on an option; `pointerleave` of the list and a blur that leaves the options clear it). The gaps between options keep the last preview. Its `k-option` markup and classes do not change; `useAnswerKeys` still picks by number.
- **The map**: the Brief view builds `ghostBrief = ghost.reduce(apply, brief)` (an error, or the same brief, is no preview) and draws the same map of it, notes included, so an option that settles an open question drops its note from the preview. **What is real does not move** (`holdPlaces`, studio-shared `map/ghost.ts`): every screen the real map has keeps its cell (a lane and a row; a website's slot in its row), with the answer's words if it changes them; a screen only the answer has takes the nearest free cell in its lane (a website's: the next slot in the row), avoiding the real screens, the real notes and the lines of the journey; a screen the answer takes out stays where it is, as a ghost; a lane the answer adds follows the real ones. The notes keep their cells (`questionNotes`' `keep`), and the others are placed around them. The engine lays the map out on the real map's grid (`MapData.held`: its lanes, rows and the pages of its row), so nothing real is resized or re-centred, and the board grows to hold what falls outside it. A screen that is new, changed or taken out (`what`) is in state **`ghost`** (`PieceState` gains `'ghost'`); a screen that is still firing keeps its heat (a preview never overrides it); a line the preview adds (an edge whose id the real map does not have: `MapEdge.ghost`, set by the page) is dashed too, and so is its verb (the engine derives it); the lines a changed screen already had stay as they are. `flowmap.css` copies the artifact's rule: `[data-state=ghost]` is dashed, `--line-control`, no fill; its name `--text-secondary`; a verb `--text-subtle`. **Heat, Cinder and motion read the real brief only**: the fire/heat comparison and Cinder's perch never change on a hover or a focus, and nothing animates (hover is a frequent action; reduced motion is unaffected). The engine redraws the board in place for a ghost, so Cinder is set back on its same perch afterwards without a hop.
- **The brief document**: whenever it is in view (beside the map or alone), each sentence of `ghostBrief` the brief does not have (a new one, or the same one with new words) is drawn as a dashed `k-briefpiece[data-state=raw]` (`aria-hidden`, not editable) at the end of its group, or after the sentence it re-words; a group the brief does not have yet is drawn too, before the next one that is there. The map can only show what it draws (screens and the journey: no rules, messages, fields or look), so the sentences say what the answer changes, and the two are shown together. On a narrow panel with the Map tab showing, the document is not in view and only the map previews. It is removed with the preview and never reaches the editable text (Kiln.write does not see it).

**Edge states.** Effects that no longer apply (an edit landed): no preview for that option, and on a pick the server treats the answer as typed. Two tabs: a pick in tab B changes the latest message, so tab A's read clears the preview (it is keyed by message id). A stream that drops after `question.done`: the question is saved, the previews arrive with the next read. Malformed `effects`: ignored. Hovering before the effects arrive previews nothing (no spinner); when they land under the pointer the preview appears in place. A pick before they land is a typed answer. Keyboard: focus previews, number keys pick. Reduced motion: unaffected. Old clients: they ignore `question.effects`, send no `pick`, and keep their options locked to the end of the stream (the stream still ends when the process does).


#### Item 4 — reasons on events
The Build thread opens with "I’m starting with Today, because the front desk opens it all day." and, when a page can’t be finished, says why: "I couldn’t finish the Patients page: appointments don’t keep a room yet." (`building.html`, `needs-help.html`: `build-run.js`). A website’s Plan thread opens with a line of Studio’s about its most notable choice (`site-plan.html`: `plan-site.js`). The build events carried none of this. **Every sentence is written by the agent that knows, or fixed by the worker from the stop’s kind; none is a template.** A reason that is missing leaves its clause out and the sentence stands without it (below).

**The lead** (the app’s Build thread). The screens agent writes it in the call it already makes (`set_screens`):
```ts
type ScreensPlan = { …; lead?: { page: string; because: string } };       // studio-shared, screens.ts
readLead(plan: { pages: { id: string }[] }, raw: unknown): { page: string; because: string } | undefined
buildLead(b: Brief, plan: ScreensPlan): { page: string; because: string | null } | null
```
- `lead.page` is the id of the page the builder writes first; `because` starts with "because " and is at most 12 words for the app’s owner (the artifact: "because the front desk opens it all day"; no field names, no code). The prompt (`prompt/spec-screens.md`) says so; `patch_screens` takes `lead` like any other key (`null` removes it); the edit run (`spec-edit.md`) keeps it, and may rewrite it when a change makes another page the first.
- `readLead` validates: `page` is one of `plan.pages`, `because` starts with "because " (any case) and is at most 140 characters, else it returns `undefined` and the lead is **dropped; the plan still passes**. A kept `because` is written "because …": a leading "Because" is lower-cased here, once, since the line reads "I’m starting with Today, because …" (the schema, the manifest round-trip and `buildLead` all read it through `readLead`). The builder reads every `screens.json` through it (`ScreensSchema`), a plan the agent sets drops a bad lead the same way (its `ok` reply says so, so the agent can patch it), and `screensFromManifest` carries `lead` over from the plan it follows, kept only while its page is still there.
- `buildLead` is `plan.lead` when `readLead` accepts it (`page` and `because`); else only the page, by the deterministic rule: the first staff role of the brief (`roles[i].staff`, in order) that `plan.auth.landing[roleName(key)]` gives a page the plan has; else the first role that has one; else `plan.pages[0]`; `because` is `null`. No pages: `null`. `roleName` stays in `contract.ts`.
- **The lead is true.** `pages-run` writes the lead page first: `groupsOf(plan, lead)` puts the lead’s area first, and its page first in that area’s pages, so the first group is the first writer in the queue (slot 0 starts first) and its first page is the lead; the cache warm-up is unchanged (slot 0 still warms first). Right after the planned `build.page` puts and what a continued build puts back (`restoreProgress`), and before any writer starts, it emits `{ type: 'build.lead', page, because? }` (`because` absent when `null`). **A continued build (`--resume-from`) whose lead page is already written emits none**: the turn’s opening line comes from the first run of the turn.
- A website’s builder emits `build.lead` too, with `page` its path and no `because`: the first page that has a section still to write (a rebuild keeps the parts written for the same plan, so it is not always the first page of the plan); none when everything is kept.

**A page’s reason.** The fixer’s `done` takes an optional `stuck: string`: "If the checker still refuses it and the cause is outside this piece (something the data model lacks, a role that can’t see it), say why for the app’s owner in at most 12 plain words: no code, no field names." The website’s fixer takes the same field with the same sentence in a site’s words (`prompt/site/build-fix.md`).
- It is kept as the piece’s `reason` (its last fixer’s word; gone when the piece is put again), and `announce` adds it to `build.page` while the page is `failed`. A website’s run puts it on the `site.page` it fails. `cleanReason(raw)` (studio-shared, `events.ts`) reads every one of them: whitespace folded, trailing `.!…:;,` cut, at most 140 characters (`REASON_MAX`, cut at a word), `undefined` when empty or not a string. The builder applies it to `stuck`, the API to every `reason` it forwards, the page to every `reason` it reads.
- `fail(…)` (the build’s end with a piece stuck: `unresolved`) writes `page` (the first stuck page’s id; a website’s: its path) and `reason` to `stop.json`: `{ kind, message, detail?, page?, reason? }`.

**The stop’s reason** (a stop that is not about one page). `StopKind` gains `start`: a website’s own server would not start (the site worker’s `startLive` and `ensureRunning`, and the site runner when the site is not up for its final checks); a website worker’s `stop()` defaults to `user`, as the app worker’s, and every caller names its kind. `StopInfo` gains `reason?: string` and `page?: string`, and the worker fills `reason` from `stopReason(kind, limits, said?)` (`api/src/studio/jobs/stop-reason.ts`; `said`: the `reason` of `stop.json`, as `cleanReason` reads it):
| kind | reason |
|---|---|
| `time` | it reached its {minutes}-minute limit |
| `cost` | it reached its ${costUsd} limit |
| `stall` | Claude stopped answering; your plan’s limit was probably reached |
| `restart` | Studio restarted while it ran |
| `generator` | the generator couldn’t turn the pages into an app |
| `crash` | Studio hit a problem of its own |
| `start` | the site didn’t start |
| `unresolved` | `said`, else one of its checks still fails |
| `user`, `setup`, `spec`, an unknown kind | none (the generic sentence) |
`BuildStop` carries `reason` and `page` from `readStop` into the `done` the catch emits (`stop: { kind, resumable, ready, total, detail, reason?, page? }`, made by `stopInfo(kind, resume?, limits, message, said)` for both workers; a website’s has no resume, so no `ready`/`total`). The website worker (`site-worker.ts`) emits a `stop` of the same shape on a build that does not pass (`kind` from how it ended: the person, a limit, a stall, the runner’s exit; `resumable` unless Claude is not set up, since a rebuild keeps the parts already written; `reason` from the same `stopReason`; `page` and `said` from the same `stop.json`, which the site’s runner now writes: `stopIn`/`writeStop`). A website’s plan and its changes are told by their error, as before.

**Shared types** (`events.ts`): `JobEvent` gains `| { type: 'build.lead'; page: string; because?: string }` (`page`: an app’s page id, a website’s path) and `| { type: 'plan.say'; text: string }`; `build.page` and `site.page` gain `reason?: string`; `StopInfo` gains `reason?: string; page?: string`. The API forwards `build.lead` (its `because` read as a reason is, dropped when its `page` is not a string: `cleanLead`) and `plan.say` (`FORWARD`); `build.page`, `site.page` and `done` pass through as stored JSON, `reason` cut as above and `plan.say`’s `text` at 280 characters (the site worker, at a word, ended with “…”). No Prisma change.

**The page.**
- `BuildRun` records `lead` once, from the first `build.lead` (a replay after a reconnect, or the stream reopening, drops a seq it has seen, so it never makes a second line), and each page’s `reason` (`foldBuild`). The turn’s opening line comes from the first run of the turn: with a lead, `I’m starting with ${title}, ${because}.` (without `because`: `I’m starting with ${title}.`); a build from before the event (it ended or stopped, or a page is already past `planned`): `I’m starting with ${first page}.`; until one of those is true there is no line (it never says one page and then another). A website’s run finds the page by its path.
- **The ErrorCard’s sentence**: the page that failed has a reason → `I couldn’t finish the ${title} page: ${reason}.`; it has none → `I couldn’t finish the ${title} page.`; no page failed (a limit or a stop left one half-written, or none) and the stop has a reason → `The build stopped: ${reason}.`; else `The build stopped before it finished.` It wraps (it is a paragraph). The work line stays "Writing the ${title} page again": Continue cannot change the data model, and it is true.
- **A website’s Plan thread**: `plan.say` is drawn as a Studio line (`k-msg`) after Studio’s intro and before the steps, where `site-plan.html` has it (between "Brief approved" and the steps); a plan with none (an app’s, another look, a change) draws nothing there. It streams in when it arrives while you watch.
- **A website’s plan** writes it: the content agent’s `done` takes an optional `say` ("One or two sentences, at most 40 words, for the site’s owner: the plan’s most notable choice, and anything you invented that they must replace before the site goes public. Plain words, no page paths."), only in a first plan (not an edit); the runner emits `plan.say` when it is set. An app’s plan threads have no `plan.say` (no artifact draws one).

**The mock** has the same shapes. Harbour’s screens plan carries `lead: { page: 'today', because: 'because the front desk opens it all day' }` and `job-scripts.ts` emits `build.lead` from `buildLead` (none for a build that continues one whose lead is made). The scripted failure carries `reason: 'appointments don’t keep a room yet'` on the failed `build.page` and `stop.reason`/`stop.page`; a scenario can end the build on a limit (`stop: 'cost'`: "it reached its $12 limit", nothing failed). Marrow & Grain’s first plan emits `plan.say` with the artifact’s sentence; a website’s failed build carries a page reason and a stop.

**Edge states.** A reconnect replays events: the lead is one line. A bad `lead` is dropped, the plan passes. An unknown stop kind: the generic sentence. A long reason is cut by the API; the sentence wraps. An old job (no `build.lead`, no `reason`): the sentences above without the clause. The fixer gives no `stuck`: no clause. A `stuck` or `say` that is not a string, or empty: none. A malformed `build.lead` is ignored.

#### Item 2 — spec versions (picker and Compare)
The Technical Plan's spec header gets Kiln SpecDoc's version picker and Compare (`technical-plan.html`, `plan-spec.js`: `VERSIONS`, `pickHtml`, `noteHtml`, `codeHtml`), where ruling #108 had left them out. The spec used to be one folder per project (`specs/<slug>/`), overwritten in place by every job that writes it, so no earlier version of a file existed anywhere. **A version is what the app's spec was when a job passed**: the person's decision is that every passed SPEC, BUILD and CHANGE job makes one (an undo or a restore that runs as its own job included), and the latest version shows the app as built. A failed or stopped job makes none. A website's Plan has no spec pane, so websites change nothing.

**studio-shared** (`events.ts`):
```ts
type SpecVersion = { version: number; jobId: string; at: string; kind: 'plan' | 'build' | 'change'; title: string | null; prompt: string | null; kept: boolean };
type SpecCurrent = { jobId: string; at: string; kind: 'plan' | 'build'; title: string | null; prompt: string | null };   // the run that stopped after the latest version (below)
JobEvent += { type: 'spec.title'; title: string }          // a SPEC edit's own name for what it changed
JobEvent += { type: 'spec.say'; text: string }             // the editor's closing sentence for the app's owner (below)
done += { version?: number }                               // a passed SPEC, BUILD or CHANGE says the version it made (below)
cleanSpecTitle(raw: unknown): string | undefined           // whitespace folded, no closing `.!…:;,`, at most SPEC_TITLE_MAX (80) characters, cut at a word
pickVersion(versions, want, stopped?): { version: number | null; from: 'snapshot' | 'live' } | { status: 400 | 404; message: string }   // which version `?version=` names (below)
rankVersions(jobs): Omit<SpecVersion, 'kept'>[]            // the passed jobs ranked by end, then id; PROMPT_MAX (200) cuts the prompt
stoppedAfter(jobs): SpecCurrent | null                     // the run that stopped after the latest version, or null
const SPEC_FILE_ABSENT = 'No such file'                    // the 404 sentence for a path the version lacks: the page reads it as "this file isn’t in version N"
```
`pickVersion`, `rankVersions` and `stoppedAfter` (`spec-versions.ts` in studio-shared, on `VersionJob` rows: id, kind, status, title, prompt, whether the job began, when it ended) are the functions the API and the mock both answer with, as `refusal` is for the brief, so the two cannot drift.
- `version` is the 1-based rank of the job among the project's passed SPEC/BUILD/CHANGE jobs, ordered by `endedAt` (its `startedAt`, else `createdAt`, when it has none) and then `id` (`rankVersions`): stable, so two tabs name a version the same, and a later job only adds one at the end.
- `at` is `endedAt` as ISO. `kind` is the job's kind (`SPEC` → `plan`). `title` is `BuildJob.title`. `prompt` is `BuildJob.prompt` cut at 200 characters (the web labels a version without a title by its prompt; one list answers, so there is no second request to join). `kept`: the version's snapshot exists and can be read.
- **The one addition to the controller's shape** is `prompt`: the label rules below need it, and `title` alone cannot say "A new look" or the person's own words.

**Storage** (`api/src/studio/spec-versions.ts`, testable without Nest):
- `snapshotSpec(slug, jobDir, specsRoot?)` copies the spec's text files (`**/*.md` and `**/*.json`, the set the tree lists: nothing that starts with a dot, no other extension) into `<jobDir>/spec/`: into `spec.tmp`, then renamed, so a half copy is never taken for a version. It never throws: a failure is logged and the version is not kept. The job folder is runtime state (`DATA`), as before.
- The worker calls it right before the job's `done` event and its `finish(…, 'PASSED')`, in `executeSpec`, the build's `execute` and `executeChange` (an undo is one). Taken before `done`, so a page that reads the list on `done` already finds the version.
- `versionRoot(jobDir)` is `<jobDir>/spec`. `kept` is "that folder exists and is a directory" (a deleted job, or a folder that cannot be read, is not kept; never an error).
- `walkSpec(root)` (the tree the service built, moved here) and `readSpecFile(root, rel)` (the path guard: inside the root, `.md` or `.json`; a result, not an exception) serve the disk and a snapshot alike, so a snapshot has the same guard rooted at its own folder. `versionsOf(jobs)` ranks the passed jobs (`rankVersions`) and adds `kept`, and `serve(versions, want, live, jobs, stopped)` is `pickVersion` with the folders it names. `readSpecFile` answers 404 "No such file" only for a path that is not there (ENOENT, ENOTDIR); a file that is there and cannot be read makes the version "not kept".
- Projects from before this item have no snapshots: their passed jobs are listed with `kept: false`, and the latest of them is served from the disk (below).

**API**:
- `GET /projects/:slug/spec?version=N` → `{ tree, builds, versions: SpecVersion[], version: number | null, current: SpecCurrent | null }`. `versions` is oldest first. `version` is the one `tree` shows. With `version=N`: N's snapshot when kept; the disk when N is the latest and is not kept; else **404 "That version wasn’t kept."**. **Without `version`:** the spec is read as it stands. When the project's newest **finished** job (one that began) is a SPEC or a BUILD that did **not** pass, that run wrote the files on disk in place and they are the freshest and the only copy of what it left (the thread's `spec.issue` links point into them): the read serves the **disk**, `version: null`, and `current` says which run (`{ jobId, at, kind, title, prompt }`). Otherwise it is the **latest** version: its snapshot when kept, else the disk. A job **running** now means no `current`, and the latest version is served: the run is rewriting the folder, and the last passed version is whole. When a later job passes, `current` is `null` again (that job's snapshot is the latest version). A job cancelled before it began never touched the spec and is not a run that stopped. **A CHANGE that did not pass never sets `current`**: the worker puts the manifest back and generates the app again, so the spec on disk is the latest version and "where it stopped" would only read as no changes. A `version` that is not a whole number is **400 "Which version?"**; one with no job behind it is **404 "There is no such version."** A project with no job that ran and no folder answers `{ tree: null, builds: [], versions: [], version: null, current: null }`; one with a folder and no version serves the disk, `version: null`. A spec that is not on disk where the disk is read says **404 "No spec yet"** (a version's snapshot that cannot be read: "That version wasn’t kept.").
- `GET /projects/:slug/spec/file?path=…&version=N` → `{ path, version, content }`, the same resolution (with no `version`, the disk when `current`, else the latest version) and the same errors; **404 "No such file"** for a path missing in that version; the path guard (400 "That file isn’t part of the spec") is rooted at the snapshot.
- `spec.title`: the SPEC editor's `done` says "what changed, past tense, 3–6 words: ‘Added an emergency contact’"; the builder emits `{ type: 'spec.title', title }` once (the first `done`: the editor's `done` in a fix round says something else), the API reads it with `cleanSpecTitle`, forwards it (`FORWARD`) and `jobs.service.write` stores it in the job's `title`. An edit that gives none has no title. No Prisma change.
- `spec.say`: the editor's `done` also takes an optional `say` ("One sentence for the app’s owner: what the plan does now that it didn’t before, in plain words; no field names."). The builder emits `{ type: 'spec.say', text }` once, with `spec.title`; the worker cleans it as a website's `plan.say` is (`cleanSay`: folded, cut at 280), forwards it and uses it as the edit's closing `done.summary`; without it, "The change is in the spec, checked and seeded." stays. The Plan thread reads "<summary> That’s version N."

**The diff** is client-side (`web/src/lib/studio/spec/diff.ts`): the two files are cached by tanstack already, so the API needs no endpoint and the mock gets it for free. `diffLines(a, b)` is a Myers line diff (the ends the two share are set aside first) → `{ rows: { op: 'ctx' | 'add' | 'rm'; text; a: number | null; b: number | null }[]; added; removed; capped }` (`a` and `b` the line's 1-based number in the old and the new text), `hunks(diff, 3)` groups the changes with 3 lines of context (`⋯ N lines` between them), and `addedLines(diff)` is the new text's added line numbers. `ponytail:` it stops at an edit distance D > 2000 and returns only the counts (`capped`, by the lines' text: a floor): the file reads "This file changed throughout", with no lines. Patience diff when a big rewrite needs line detail. A JSON file is compared as its pretty-printed text (both sides, as the artifact's `lines(JSON.stringify(o, null, 2))`).

**The mock** keeps `specSnapshots[slug][jobId] = the synthesised folder` (`lib/mock/studio/spec.ts`) for each SPEC, BUILD or CHANGE job that has passed (the clock decides, as everywhere in the mock; made the first time the version is read, from the Brief and the plan the job ran with: `JobRow.spec`). The `spec` and `spec/file` routes take `version`, choose with `pickVersion` and answer as the API does, the 404 sentences included. A job that predates versions (`JobRow.legacy`: Tidemark's two builds, Northwind's plan) is listed with `kept: false`.
- **The demo.** Harbour at `SPEC_READY` has two versions, "First plan" and "Added an emergency contact" (`plan-spec.js:11`), whose `screens.json` (+1 −0: the form lists the field) and Patients module (+1 −0: a row of its Fields table) differ; at `LIVE` it adds the build, and with `changes` the scripted changes. The first plan has no prompt; the second is "Add an emergency contact for each patient" and carries a `spec.title` ("Added an emergency contact": the editor's name for it, as the real editor writes one). `_scenario` takes `onePlan` for Harbour as it was before this history (one SPEC job, the plan without the field): the existing specs pin it in their setup, so their job numbers and plan stand.
- **Where it stopped.** The mock answers by the same rule (`stoppedAfter`; a job's files are what its `JobRow.spec` ran with). Harbour at `SPEC_FAILED` ("Plan: needs a fix") has the two passed plans, then a failed edit, "Keep a room for each appointment", whose files are on disk: they differ from version 2 (`screens.json` +1 −0, the Appointments form lists `room`; the data model and the manifest gain it too). The picker shows "Where it stopped" above Version 2, selected. The edit's `spec.say` is "Patients now keep an emergency contact, and a patient’s page shows it." (`plan-run.js:54`), so the thread closes "… That’s version 2."
- The synthesised folder is written from the plan, not only from the Brief: `data-model.md` and `<slug>.manifest.json` from the plan's model, each module of a page that has an entity with its fields table, and `screens.json` (the plan's pages, areas, menus, auth and lead, with each model's `ui` lists and forms) for every app.

**Labels** (the web). A plan version: `First plan` (the first plan in the list with no prompt), `A new look` (the prompt is `LOOK_REQUEST`), else its `spec.title`, else its prompt cut to one line (`titleOf`'s rule, `data-trunc`), else `Plan written again`. A build: `First full build` / `Full build`, as the App view’s Versions popover words it; a change: `titleOf`. One job reads the same in both places (the labels are one function, `versionTitle`, in `changes.ts`). Never "v2" or a hash. The row reads: a check on the one viewed, "Version N", the time on the right as `whenOf(at)` gives it without its comma (SpecDoc's "Today 10:42"), the label under it; a build or a change has its kind's icon (`cube`, `pencil-simple`: the Versions popover's) before the label, a plan has none (SpecDoc draws none). **The stopped row's second line** is "Not a version · " and the run's name by the same rules (`stoppedTitle`): its title, else its prompt cut as a version's is, "a new look" for a new look; with neither, the kind's word: "the plan", "the build".

**The picker and Compare (UI)**:
- `useSpec(slug, version?)` and `useSpecFile(slug, path, version?)`; `keys.spec(slug, version?)` and `keys.specFile(slug, path, version?)` carry the version (`'latest'` when none; the latest is the prefix, so an invalidation of `keys.spec(slug)` covers every version). The panel asks `useSpec(slug)` for the list and the latest tree, and a second `useSpec(slug, N)` only for another version. Both keep the data on screen while another version loads (`placeholderData`, for the same project and the same file only), and a refusal (4xx) is not asked again: only a failure of the network or the server is, twice. `useSpecDoc(slug)` (`components/studio/spec/use-spec-doc.ts`) holds which version and which file, Compare, and what the document shows; `shownVersion` and `compareOf` (`lib/studio/spec/versions.ts`) are its pure parts. A job's `done` (Plan, Build, Change) invalidates `keys.spec(slug)`; the panel also reads the list again whenever the jobs' statuses change (one started, passed or stopped: a version, or a run that stopped, or neither once another is running), so a `done` that beats the job's `PASSED` is caught within the jobs' own poll.
- **One number for each spec version, everywhere.** Every spec version number a screen says is the picker's: the rank of the job among the app's passed SPEC, BUILD and CHANGE jobs (`rankVersions`), looked up by job id in the same list (`useSpecList`: the thread and the panel read one query, read again whenever a job starts, passes or stops). That is the Plan thread's closing line "… That’s version N.", the request line "Asked for a change · version N", the plan card's technical "spec vN" (done and open), and the picker's own labels. A number needs a passed job: a run that did not pass has none, so its ErrorCard's technical line reads "not a version · failed" ("· stopped" for a stop), and no sentence names a version for it. **The number is there from the first frame:** a passed SPEC, BUILD or CHANGE job's `done` carries `version`, which the worker works out right after the snapshot as the job's rank among the app's passed jobs had it ended now (`versionAtEnd`, the same `rankVersions` the list uses, so the two agree; a read that fails leaves it out); the API stores and forwards it as it does the rest of the event, and the mock's `done` carries the job's rank the same way. The thread's closing line and the cards read `done.version` first. `versionSaid` (`lib/studio/spec/versions.ts`) is for a job whose `done` has none (a job from before this): its line waits for the list (not said at all while the list is being read, or while a list that lacks the job is being read again), then says the list's number; a list that cannot be read, or has no such job once read, says the summary alone, once. A line never shows without its number and then grows. A website's Plan keeps its own count of plans ("plan vN"); it has no versions. Brief versions ("Brief approved · version N", the Brief head) are another thing and stay as they are. After a build, a plan edit is not the plan's third but the app's fourth version: the build between is version 3.
- **Where it stopped** (`current`): a row above the versions, `check`, "Where it stopped", its time on the right, "Not a version · …" under it; it has no number and no kind icon, and it is selected by default (the button reads "Where it stopped"). Choosing a version works as before; choosing the row again returns to the disk. Compare on it reads the disk against the **latest version**: the note says "+a −r since version N" (N the latest), the tooltip "Compare with version N". The files it opens are read with no version (the disk), and are cached by the run's job id. A file the disk lacks says "This file isn’t there."; one that fails to load "This file didn’t open." When `current` goes away (a later job passed) a choice of the row falls back to the latest version.
- A list that mixes plans with builds or changes gives each plan row, and the stopped row, an empty slot as wide as the kind icon, so every label starts at the same x; a list of plan rows only has no icon slot (the artifact).
- The header: `SpecDoc`'s file icon, path, the files list, then the picker (`k-specdoc__pick`: a small secondary button "Version N" with `caret-up-down`, a listbox `k-specdoc__menu`) and the Compare iconbtn (`git-diff`, `aria-pressed`, tooltip "Compare with version N−1"). A JSON file's `k-code__head` carries the same picker and Compare, as `plan-spec.js:251`. Keyboard: Enter/Space open on the selected option, Up/Down/Home/End move, Enter picks, Esc closes and gives focus back; a menu opened from the keyboard shows no motion (`data-instant`).
- Version 1 → Compare is `aria-disabled` ("Nothing earlier to compare with"); so is a version whose earlier one was not kept ("The earlier version wasn’t kept"). A not-kept version is a disabled option (`aria-disabled`, tooltip "Made before versions were kept"); the latest is never disabled, kept or not. Picking an earlier version leaves Compare as it was, and turns it off when there is nothing to compare with.
- Compare = the viewed version against N−1, on the same file. JSON: `k-code--diff`, hunks with three lines of context, the `+a −r` stat in the head (`k-code__stat`, tooltip "a added · r removed"). Markdown: `data-compare` on the document and the note bar "+a −r since version N−1" (`k-specdoc__note`, `role="status"`; "No changes since version N−1" when there are none); the blocks that hold added lines get `ins.k-specdoc__add` (headings, paragraphs and list items) and `tr.k-specdoc__add-row` (table rows), found by their source lines: `MarkdownView` takes `added: ReadonlySet<number>` of 1-based source lines, from the line diff of the two sources. Removed lines are in the count only: a removed block is not on the page.
- A file absent in N−1: everything is added (its other side is empty). A file absent in N: "This file isn’t in version N." (the document keeps its header and the pickers, so another version or file can be chosen).

**Edge states.**
- A version loading keeps the previous body, `aria-busy="true"`, and swaps when it arrives: no height jump, no flash of an empty page, scroll kept for the same file. The picker's button already says the version asked for.
- Error: "That version didn’t load." as one sentence in the document body (any failure but "No such file"; a 404 "That version wasn’t kept." included). A refetch of the list that fails keeps the last good list and the picker usable.
- A version chosen that is no longer in the list (a job was deleted, another tab, an old state) falls back to the latest; the picker says so by showing the latest as chosen.
- A SPEC job running: the list holds passed versions only; the new one appears when its job passes. Two tabs: ranks are stable, so both name a version alike; a version that appears while a tab is open is picked up by the next refetch.
- A run that stopped: the spec on screen is what it left, named "Where it stopped" and not a version, until a later job passes; while another run is on its way the latest version is shown (the folder is being rewritten). The JSON head's Copy is `aria-disabled` ("Nothing to copy") while the body is a sentence.
- A job whose folder is gone, or unreadable, is `kept: false`, never a 500. The latest with no snapshot (a project from before this item) is one version from the disk; Compare is off.
- A very large file: the diff stops at the cap ("This file changed throughout", with the counts when known); the document is shown as it is.
- Phones: the spec pane is hidden below 760px, as before; nothing changes there.

**Tests.** `api/test/spec-versions.test.ts` (temp dirs): the snapshot copies only md and json files, nested ones too, and never a dot-file; it replaces an earlier one whole; the path guard holds inside a snapshot (`..`, an absolute path, a wrong extension); the rank is by `endedAt` then id across SPEC, BUILD and CHANGE and ignores jobs that did not pass; `kept` is false for a missing, empty-of-folder or unreadable snapshot; the latest not-kept version falls back to the disk and an earlier one is "That version wasn’t kept."; a version with no job is "There is no such version." `web/src/lib/studio/spec/diff.test.ts` (bun): add, remove, change, hunks with context and the gap line, the cap. `web/e2e/tests/plan-view.spec.ts`: the picker lists two versions with their titles at `SPEC_READY` and a build at `LIVE`; Compare shows `+1 −0` on `screens.json` and marks an added line in a module; version 1 disables Compare; Up/Down/Home/End/Enter/Esc; a 404 gives the one sentence; a version that disappears falls back. `api/test/task20.e2e.ts` (Task 16's real-API step): a SPEC edit makes a second version, `GET /spec` lists two, and `/spec/file?version=1` differs from `version=2`. Where it stopped: `shared/test/spec-versions.test.ts` (`stoppedAfter`: a failed or cancelled SPEC or BUILD as the newest job, a CHANGE that did not pass (none), a later pass, a job running, a job cancelled before it began; `pickVersion` with `stopped`); `api/test/spec-versions.test.ts` with a fake database and temp folders (a failed job after the latest version reads the disk with `current`, a running one the latest version, a later pass `current: null`, the file read follows); `plan-view.spec.ts` at SPEC_FAILED (the row selected, Compare shows the hunk, Version 2 and back, the keyboard reaches it).

#### Item 3 — app images (“Add images” in the App composer)
A website had project-scoped uploads (routes `/projects/:slug/site/assets*`, `SiteService`); an app had none, so the App composer had no paperclip (`live.html:22`) and the change agent never saw a picture. There is now **one store of a project's images for both kinds**, kind-agnostic routes, and a change request that carries up to six of them. The change agent sees them (vision, at most four of them) and can put each one on a page as `/media/<file>`. The website's own callers (the `useUploadAsset`/`usePatchAsset`/`useRemoveAsset` hooks, `attachments.ts`, the site mock routes, the site e2e) move to the new routes in the same change: the `/site/assets*` routes are removed, not kept as aliases, because every caller is in this repo. The Composer already attaches images for websites (Task 14: `ComposerImage`, `attach`, `thread/attachments.ts`); this item extends that flow to apps and does not build a second one.

**studio-shared** (`assets.ts`, and `image-info.ts`, which moved here from the API so the mock reads an upload as the API does):
```ts
type AssetView = SiteAsset & { url: string };                  // siteAssetSchema + the API path of its bytes (`assetViewSchema`)
type ChangeAsset = { key: string; label: string; url?: string };   // a change job's attachment, resolved when the job is read
type ChangeContextAsset = { key; url: string; label; alt; width?; height?; abs: string; bytes: number };   // one line of a change's assets.json (`changeContextAssetSchema`)
const MAX_ASSET_BYTES = 8 * 1024 * 1024; const MAX_ASSETS = 60;          // an upload, and a project's uploads
const MAX_CHANGE_ASSETS = 6;                                              // keys on one change request
const MAX_VISION_IMAGES = 4; const MAX_VISION_BYTES = 3.75 * 1024 * 1024; const MAX_VISION_SIDE = 8000;   // what the change agent is shown
const ASSET_GONE = 'One of the images is gone. Attach it again.';         // the 422 sentence
const TOO_MANY_ASSETS = 'Attach at most 6 images to one change.';         // the 400 sentence, and the composer's for the seventh chip
const ASSET_PENDING = 'That image is part of a change that is still being made. Wait for it to finish.';   // a 409 (below)
const REMOVED_IMAGE = 'Removed image';                                    // a removed attachment's label on a job
imageInfo(bytes): { ok: true; ext; width?; height? } | { ok: false; why }   // what a file is, from its bytes (moved from the API)
mediaUrl(file): string                                                    // `/media/<file>`
mediaRefs(text): string[]                                                 // the files a text names as `/media/<file>` (not the middle of a URL), each once
visionPicks(list): { shown: (T & { mediaType })[]; named: T[] }           // rows with `url`, `bytes`, `width`, `height`: PNG, JPEG, WebP or GIF ≤ 3.75 MB and ≤ 8000 px a side (an unknown size is shown), the first four are shown; the rest are named only
checkUpload(file, count, project) / issueKey(keys, seen, kind) / assetKindOf(kind, project) / assetLabel(own, name, key) / checkChangeKeys(raw, have)   // what an upload and a change request are checked by: the API and the mock both call them (`AssetRefusal`: a status and a sentence)
attachmentsNote(list, shownKeys): string                                  // the change task's section about the attachments (below)
```
`mediaRefs` and `visionPicks` are the functions the API's in-use check, the builder's acceptance check and its vision cap all answer with, so the three cannot drift; the checks of an upload and of a change's keys are shared the same way, so the API and the mock refuse alike.

**The store** (`api/src/studio/assets.service.ts`, `AssetsService`, extracted out of `SiteService`'s upload code; plain disk reads and writes, no Prisma: it takes its roots, so a test uses temp dirs):
- a site's uploads stay where they were: `site-specs/<slug>/assets.json` (the list) and `site-specs/<slug>/assets/<file>`. An app's are `studio-data/assets/<slug>/index.json` and `studio-data/assets/<slug>/<file>`: runtime state, **never under `specs/`**, so a spec version (item 2: `snapshotSpec` copies only `specs/<slug>`'s text files) and the generator never see an upload.
- one validation for both: 8 MB (400 “That image is over 8 MB”), the type read from the bytes, never the name or the browser's word (400 “Upload a PNG, JPG, WebP, AVIF or SVG image”; an SVG with a script, `foreignObject`, an event handler or `javascript:` is refused: 400 “That SVG contains scripts or embedded pages, so it can’t be used”), 60 images to a project (400 “A site can hold 60 images; remove one first” for a website; for an app 400 “This project holds 60 images. Remove one first.”).
- **An app's images are photos.** A logo asked for is made a photo (`assetKindOf`), so the key `logo` is never issued for an app and never comes back to leave a stale file in `public/media`; a website's first logo is `logo`.
- **A key is never issued twice.** It is `logo` (a website's first logo) or `photo<N>`, N one more than the highest number ever issued, kept in a small `assets.seq` beside the list; before this item the highest key came back after its image was removed (the highest *remaining* number plus one), so a plan, a job or a chip that once named it could show another image.
- `remove` refuses an image that is in use (**409** “That image is used on Today. Ask for it to be replaced first.”; the site's logo: 409 “That image is the site’s logo. Ask for another look or upload a new logo first.”). In use means, for a website, a plan section's media or the look's logo (as before; sites move from 400 to 409); for an app, that the manifest's text contains `/media/<file>`, and the page named is the first `frontend.pages` entry whose JSON holds it, by its title (“the app” when the reference is in a shared view, a header or the theme); or that a change which is queued or running was given it (409 `ASSET_PENDING`: it is not in the manifest yet, and the next sync would drop a file the change just used). The controller reads those keys from the jobs (`attachedToRunning`) and passes them in.
- `syncAppMedia(slug)` mirrors an app's uploads into `gen-projects/<slug>/web/public/media/`: a file is copied when it is not there, by its own name (`path.basename`; a key is never reused and an app's has no `logo`, so a file never changes) and a file there that is no upload is removed, so a removed image is no longer served. It does nothing before the app exists. `web/public` is outside what `app:gen` writes and what `prune` touches (`prune.ts`: nothing outside `web/src`), so the files survive regeneration.

**API** (`/apis/v1/studio`, for APP and SITE alike; the `/site/assets*` routes are gone):
- `GET /projects/:slug/assets` → `AssetView[]`; `POST /projects/:slug/assets` (multipart `file`; `kind?` `photo` | `logo`, default `photo`; `label?`, `alt?`) → `201 AssetView`; `PATCH /projects/:slug/assets/:key` → `AssetView`; `DELETE /projects/:slug/assets/:key` → `{ ok: true }` (409 above); `GET /projects/:slug/assets/:key` → the bytes, with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-cache`. `url` is `/studio/projects/<slug>/assets/<key>`. The multipart parser is the one the site upload used (`FileInterceptor`, 16 MB hard cut; the service refuses over 8 MB in words).
- `POST /projects/:slug/changes { prompt, page?, assets?: string[] }`: at most six keys (400 “Attach at most 6 images to one change.”), duplicates folded, each key must be an image of the project, else **422 “One of the images is gone. Attach it again.”** (the job is not made). `assets` is optional, so an older client works unchanged. A website's change takes none: it reads the whole store, as before.
- **Prisma**: `BuildJob.assets Json?` (the keys, at request time). The job view gains `assets: ChangeAsset[]` (`[]` when none), resolved from the store each time the job is read: a key whose image has been removed reads `{ key, label: 'Removed image' }` with no `url`. `view()` stays one call per job; only a job with attachments reads the list.

**The worker**:
- `syncAppMedia(slug)` runs at the start of `executeChange` and, in a BUILD, after the builder's run and before `verify` (`app:create` may have laid the project down again).
- A change with attachments writes `<jobDir>/assets.json` (`ChangeContextAsset[]`, only the images still in the store; `abs` is the file in the store, `url` is `/media/<file>`) and passes `--assets <file>` with `--page` and `--history`, to the page writers and to the single-session Builder alike. Without any, no file and no flag.
- `history()` items gain `images: string[]` (the labels of the images still in the store): the conversation the agent is told says what each earlier request attached.

**The builder**:
- `pages-run.ts` (change mode) reads `--assets`. The task gets the section `attachmentsNote`: “Images the person attached: photo3 · ‘clinic front’ · 1200×800 → use as /media/photo3.jpg”, one line per image (with its description when it has one, and whether it is shown to the agent or named only), then: use these paths for these pictures; no other `/media/` path exists.
- The change agent is shown the attached images that `visionPicks` chooses: PNG, JPEG, WebP or GIF up to 3.75 MB and 8000 px on a side (the model's API refuses a larger side, which would fail the whole change), at most four, as base64 `images` on the first message (`Agent.images`). An AVIF, an SVG, a larger file and every one after the fourth is named in the note and not shown. (The upload takes no GIF today; the list is the API's vision types, not its upload types.)
- **Acceptance check** (a builder rule, `rules()`, so it runs the moment a piece lands, in a change and in a build): a page, view or header whose JSON names `/media/<file>` for a file that is no upload of the project is refused (the uploads are read once as the run starts, before it is a build or a change), with “… uses /media/<file>, but no image like that was uploaded” and the files that are; a fixer is told it like any other finding.
- The single-session Builder (`builder.ts`, the fallback for apps the page writers cannot change) gets the prompt section only: no images are sent to it.

**The mock** keeps one in-memory list and set of bytes per slug (`lib/mock/studio/assets.ts`, pure functions over a bag that the site store and the app store each hold: the same validation, with `imageInfo`: size, the type read from the bytes, SVG scripts, 60, keys never reused, in use → 409) for both kinds: the site mock's upload functions move there and its routes become `/projects/[slug]/assets/**` (`asset-routes.ts` picks the store by slug). A scenario clears the project's images with its jobs. The `changes` route takes `assets` (the same 6-key, 422 rules) and echoes them on the job; an image of an app is “in use” once a passed, not undone change of that app has named it, on that change's page, or while a change that was given it is waiting or running. The bytes carry the API's `Content-Security-Policy`, `X-Content-Type-Options` and `Cache-Control`. The scripted change that has attachments says the image's label in its first sentence, in its step and in its reply (“Today now shows ‘clinic front’.”).

**The UI**:
- `useAssets(slug)`, `useUploadAsset(slug)`, `usePatchAsset(slug)`, `useRemoveAsset(slug)` use `/assets` (`lib/studio/api.ts`); `useRequestChange` takes `assets?: string[]`.
- **The Composer** is the one that already takes `images` and `attach`: its paperclip (`k-iconbtn`, “Add images”, a hidden `<input type=file multiple accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml">`). Pasting an image into the text, and dropping files on the composer, call the same `onFiles`. For an app the paperclip is on the **App view's composer only** (`live.html`, `asleep.html`: a live or sleeping app being asked for a change), not on the Brief, the Plan or the Build; for a website it stays where Task 14 put it.
- **Attaching** is Task 14's: each file uploads at once and shows a chip (the name, Kiln's spinner while it uploads, an image icon when it is attached, a warning icon with the reason and Try again when it failed); a refusal before the upload is a toast and no chip. An app's attachments are the project's images: removing an attached chip takes the upload out of the project, as a website's does (409 keeps it, with its sentence).
- **Sending** takes the attached chips' keys: `{ prompt, page, assets }`, and the chips go with the message. The chips of the images that will be sent are shown wherever the composer would send them (a website's on every view; an app's on the App view, where the paperclip is, and on any other view whose composer asks for a change to the running app), each with its remove button. Words sent while an image is still being added show in the thread at once and go when it has been added (Task 14's rule, for apps too: it replaces the first design's disabled Send with the tooltip “Waiting for the image”, which would make Enter do nothing and be a second rule for one composer); if it did not go, they come back to the composer with its chip, and nothing is sent without it. A message that fails to start (a 5xx, the network, a wake that fails) gives back its words **and its chips**, and so does Try again on a failed change (its images that are still there come back as chips). An app's change takes at most six images: the composer does not add the seventh chip and says “Attach at most 6 images to one change.” (once, however many were chosen); the API's 400 for it, from an old tab, is shown as that sentence. A **422** gives back the words, drops the chips whose image is gone (the list is read again) and says “One of the images is gone. Attach it again.”.
- **The thread**: the person's message shows its images as `k-msg__chip` buttons that open the image in its own tab (icon `image`, the image's label; the chip row's layout is loaded with `YouMsg`, `kiln/msg-images.css`) under the request, before the job exists (the chips that went with it) and from the job's `assets` after; a removed one reads “Removed image” as a plain label (`k-chip`) and does not open. A failed change's Try again asks for the same images (those still there).
- **Words** (an app's composer; a website's keep Task 14's, which name the file): “That image is over 8 MB.” / “Use a PNG, JPG, WebP, AVIF or SVG image.” for a file refused before the upload; “This project holds 60 images. Remove one first.” for the 60-image limit; the API's 422, 409 and 400 (too many) sentences as they are: a refused removal shows the API's sentence word for word, for a website and an app.

**Edge states** (every one holds for both kinds unless said):
- Oversize, wrong type, empty file: refused before any request. The 60-image limit, an SVG with scripts, a damaged image: the API's refusal as one sentence.
- An upload that fails (the network, a 5xx, a timeout): its chip stays with the reason and Try again, and the typed words stay (replacing the first design's “the chip goes and one toast says it”; Task 14's rule is that nothing the person did is lost).
- The session ends during an upload: `authed()` renews it and sends the file again once; the chips stay. When it cannot be renewed the person is sent to sign in and comes back to the page; nothing typed is kept by the server.
- An image removed in another tab before the send: the 422 above. The chip goes, the other chips and the words stay.
- An asleep app: sending wakes it first (the existing path) and the attachments go with the request; a second message while it wakes asks for its own images.
- Double send: one request (the composer is empty after the first; the pending guard holds a second Enter).
- Uploaded and never sent: it stays among the project's images and is shown again by `GET /assets`; nothing is orphaned on disk.
- A removed image on an old change: “Removed image”, no link, never a broken picture.

**Tests.** `shared/test/assets.test.ts` (`mediaRefs`, `visionPicks`: the cap of four, the size, side and type lines, order; `attachmentsNote`; `checkUpload`, `assetKindOf`, `issueKey`, `assetLabel`, `checkChangeKeys`); `api/test/assets.test.ts` (temp dirs: bytes decide the type, a SVG with a script is refused, a key is never issued twice even after the highest is removed, 409 for a website's plan and look and for an app's manifest, naming the page by its title, the sixty cap, an app's logo is a photo, an image given to a waiting or running change stays, `syncAppMedia` copies by the file's own name, is idempotent and drops a removed image, a list of jobs reads the images once, a build is held to the `/media` rule, an app's uploads are not in a spec snapshot, the change context's `assets.json` and the vision cap on it, a gone key is refused, the job's `assets` view says “Removed image”); `api/test/task20.e2e.ts` (upload, change with `assets`, the job view lists them); `web/src/components/studio/thread/attachments.test.ts` (an app's sentences, the 409 sentences verbatim); `web/e2e/tests/app-view.spec.ts` (the paperclip opens the picker; the chip appears and the message waits for the upload; the request carries the key; the thread shows the image chip and the reply names the image; oversize and wrong type are refused before the upload; the upload that fails keeps its chip and Try again; a removed image is a 422 that keeps the words; a seventh image is refused with its sentence; chips stay visible on the Build view; Try again that cannot start gives the images back; paste and drop; asleep; the screenshot `app-attach-1440-dark`) and `site.spec.ts` (where the paperclip is, now with the app views; the moved routes upload, list and remove; a plan's image is a 409).
