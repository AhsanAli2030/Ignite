# Studio workspace: a Lovable-style editor where you can watch Studio work

## Context

The person wants Studio's Preview to work like Lovable's editor (reference screenshot: Image #23). The running app and a chat sit side by side. You ask for an update, and the agent works in the open: its thinking, its steps, and the page it is editing. The preview goes to that page and you watch it change. All updates run on **Claude Sonnet 5.5 at medium effort**.

**What Studio already has** (the research turned up most of the plumbing):
- `/p/[slug]/preview` shows the app in an iframe on the left and a "Live changes" chat on the right, but cramped inside the project header and tab bar.
- A change is a `BuildJob` with kind CHANGE. Its events stream over SSE (`GET /studio/jobs/:id/events`). Undo exists.
- The preview jumps to the changed page, but only once the whole change has finished.
- Generating the app takes about 7–8 s; a whole change takes 30–47 s (measured in studio_db).

**What's missing:**
- A full-screen workspace.
- Showing the agent's thinking and steps. Today it is a fixed five-step checklist.
- Following the agent live.
- Memory between messages: each change starts from nothing.
- Knowing which page the person is looking at. Clicks inside the iframe aren't seen, because it is on another origin.
- Sonnet 5.5 for page changes. Today:
  - `pages-run.ts` uses `WRITER = 'claude-opus-5-5'` for changes, behind a Haiku router.
  - `builder.ts` change mode already uses Sonnet 5.5 at medium.

**Decisions made with the person:**
- A full-screen workspace.
- Follow the agent live, with a before/after view at the end.
- The agent handles **everything on screen** in one chat: pages, new pages, menus, look and wording. It remembers the conversation, shows its steps, and knows which page you're on. Data-model changes still go to the Spec tab.
- **Chat on the right, preview on the left**, as the person wrote (Lovable's screenshot has it the other way round).
- Lovable's floating visual-edit toolbar is a follow-up, not part of this plan.

## Approach

### 1. Full-screen workspace (studio/web)

**Route.** Move `app/(app)/p/[slug]/preview/page.tsx` to a new route group, `app/(workspace)/p/[slug]/preview/page.tsx`.
- The URL and every existing link stay the same: the ProjectFrame tab, and build-stage's "Fix it", which sends the person to the Preview.
- Add `app/(workspace)/layout.tsx`, which has `AuthProvider` and `AuthGuard` (as in `(app)/layout.tsx`) inside an `h-dvh overflow-hidden` shell. It has no `TopBar` and no `ProjectFrame`.

**Layout.** A split you can resize, using `react-resizable-panels` (already a dependency).
- Add shadcn's `components/ui/resizable.tsx` with `bunx shadcn add resizable`, then check the wrapper works with v4 of the library.
- The preview is on the left and the chat on the right. The chat panel defaults to about 30% (min 340px, max 45%). The size is remembered with `autoSaveId`.
- The chat can be collapsed with the panel button.
- Below `lg` the screen becomes two tabs: Chat and Preview.

**Top bar** (one slim row, after Lovable):
- Back to the project.
- The project name, with a menu that switches to the Brief, Spec, Build or Usage tab.
- A versions button (a popover).
- The chat panel toggle.
- Centre: the device toggle, then Reload, then a page dropdown that reads like an address bar (current page title plus path, grouped by area).
- Right: a "Follow Studio" switch, Sign-ins (a popover; moved from the panel's tab), and Open ↗.

**Components.** New ones go in `components/studio/workspace/`:
- `workspace.tsx`: the state, meaning path, device, follow, reloadKey, and the live change state.
- `top-bar.tsx`.
- `preview-pane.tsx`.
- `chat.tsx`: the thread and the composer.
- `turn.tsx`: one exchange.
- `bridge.ts`: the iframe link (§2).

They reuse what already exists:
- `DeviceFrame`, changed to fill its parent instead of the `calc(100dvh-28.5rem)` heights, and to pass the iframe ref out.
- The `Updating` overlay, the voice components, `CopyButton`, `useRequestChange`, `useUndoChange`, `useJobAction`, `subscribeJob`, and `foldChange`.

**Chat turn** (after the screenshot):
1. Your message bubble.
2. "Thinking…" while the agent reasons, then "Finished thinking", which you can expand to read the summary.
3. Short lines of narration from the agent.
4. A step list that grows as it works, for example "Read Home", "Edited Home", "Changed the look", "Checking", "Updating your app". A step that names a page is a link that opens that page in the preview.
5. A **version card**:
   - It shows the change's short title, its pages as chips, Compare, Undo (or "Restore to before this" on older ones), and time · cost.
   - The badges are as today: Live, Undone, and so on.
   - The "Needs new data" card and its link to `/spec?ask=` stay as they are.

**Composer:**
- Keeps voice input and Enter to send.
- Adds a chip, "On: Home · /", showing the page you're looking at. It is sent with the message and can be removed.
- While a change runs, you can keep typing, but Send is disabled and a Stop button appears.
- A "jump to the latest" button shows when you scroll up.

**Versions popover.** Lists the passed builds and every applied change. "Restore to before this" uses the existing `POST /changes/:id/undo`, which already accepts any passed change; today only the UI limits it to the latest one.

**Fixes to existing behaviour:**
- After a change, also invalidate `keys.specModel(slug)`, so a new page shows up in the dropdown.
- Define `--shadow-md` in `globals.css`. It is used by DeviceFrame but never defined.

### 2. Two-way link between the preview and Studio (the generator's runtime)

**The script.** Add `tools/modctl/runtime/web/studio-bridge.tsx`, a client component. Render it in the root layout the generator writes (`tools/modctl/src/app/emit/web.ts`, around lines 1118–1134, beside `<AppBoot />`).
- It does nothing unless the page is framed (`window.parent !== window`).
- App → Studio: `{source:'studio-app', type:'ready'|'route', path}`, sent on load and whenever `usePathname` or the search params change.
- Studio → app: `{source:'studio', type:'navigate', path}`, which calls `router.push` (soft navigation, no reload), and `{type:'refresh'}`, which calls `router.refresh()`.
- Security: it accepts messages only from the origin of `document.referrer`, and only paths starting with `/`. It sends only paths.

**In Studio**, `bridge.ts` exposes `useBridge(iframe, appOrigin) → { ready, path, navigate(p), refresh() }`.
- The page dropdown and address bar follow clicks made inside the app.
- An app generated before the bridge never sends `ready`, so Studio falls back to today's behaviour of changing `src` and remounting.

**Rollout.** Each app gets the bridge on its next `app:gen`, and every change runs one. Never hand-edit `[gen]` files.

### 3. One agent for updates: Sonnet 5.5, medium effort (studio/builder)

**`pages-run.ts` change mode** (`change()`, around lines 866–939) becomes one agentic session.
- **Model.** `CHANGE_MODEL = 'claude-sonnet-5-5'`, `effort: 'medium'`, `summarize: true` for the thinking summary, `cache: '1h'`.
  - It keeps the same system text as today (`studio-data/prompts/<slug>.writer.md`), so changes made within the hour reuse Sonnet's cache.
  - In change mode, fixers run on Sonnet for all three attempts (today the third is Opus).
- **No router.** `routeOf()` (the Haiku pass) and the `NOT_MINE` hand-off for new pages, menus and the look are removed. The agent decides for itself and answers questions directly: calling `done` with nothing changed means "unchanged".

**New tools**, added to `writerTools`. They are allowed in change mode only, and every one is checked by `checkAll()` like the existing tools:
- `add_page({id, surface, path, title, roles?, kind, entity?, about})`: adds the page to the plan and to `screens.json`, so `put_page` accepts it next.
- `remove_page({id})`.
- `set_frontend({pointer, value})`: a JSON-pointer write anywhere under an allowlist (`/menus`, `/navbar`, `/text`, `/brand`, `/theme`, `/design`, `/surfaces/<s>/menu`).
  - It is checked with `FrontendSchema` and then the checker, and rolled back if either refuses.
  - This covers menus, wording, the look and the brand.
  - In change mode `put_style` may also replace an existing style.
- `needs_data_change({what})`: emits `reply{needsSpec}` and stops. This replaces the router's `spec` route.

**Task text** (`changeTask`) also gets:
- The page the person is looking at, matched against the plan (including `[param]` pages).
- A `<conversation>` block: the last 8 exchanges (what you asked, Studio's reply, the outcome, and whether it was undone).
- "Read before you change: the app may have changed since then."
- `done` takes `{ summary, title }`, where `title` is a 3–6 word name for the version card.

**Memory works by passing the transcript in, not by resuming the session.** Undo and failed changes would make a resumed session's memory of the pages wrong, and the transcript is small.

**Live preview while it works:**
- **Debounced regeneration (`liveGen`).**
  - After a piece passes the checker, and once no fixer is running and nothing has errors, write the assembled manifest and run `app:gen <slug>` (no seed). The worker has already saved `manifest.before.json`.
  - Runs are one at a time and merged, with a 1.5 s debounce.
  - When done, emit `live {pages}`.
  - The final `app:fmt` + `app:check` + `app:gen` stay at the end.
- **Before shots.** Before a page's first `liveGen`, take a picture of it from the running app, which is still the old version.
  - Use one playwright-core browser kept open for the whole change. Reuse the `shoot()` logic from `snap.ts` (move it into a shared module).
  - Sign in through the app's API (`apiPort`) as a demo user whose role may open the page (seed `users.json` + `plan.roles`).
  - At most 4 pages; skip pages with `[param]` in the path.
- **After shots.** Taken after the final generation.
- Both are written to `studio-data/jobs/<id>/shots/{before,after}-<pageId>.png`, and the builder emits `change.shot`.

**Events.**
- Add to `studio/shared/src/events.ts`:
  - Stored:
    - `step {id, verb, label, page?:{id,title,path}, state:'run'|'ok'|'fail'}`, from tool calls such as `get_page` → "Read X" and `put_page` → "Edited X"; `liveGen`, check and generate become steps too.
    - `say {text}`: the agent's text between tool calls.
    - `live {pages}`.
    - `change.shot {page, title, when, url}`.
  - Live only: `change.thinking {text}`, from the existing `onThinking` hook.
  - `reply` gets an optional `title`.
- Add an `onSay` text-delta hook to `agent.ts`, next to `onThinking`.
- Add the new types to the worker's `FORWARD` and `LIVE` sets (`worker.service.ts` around lines 52–58).

**`builder.ts --mode change`** stays as the fallback for apps that have no `screens.json`. It is already Sonnet 5.5 at medium. It also gets the page and history arguments, and emits `step` from its PostToolUse hook (`file` → "Edited the app") so the chat looks the same.

### 4. API (studio/api)

**Endpoints:**
- `POST /studio/projects/:slug/changes` takes `{ prompt, page? }`. `JobsService.requestChange` stores it in a new `BuildJob.pagePath String?` column.
- New: `GET /studio/jobs/:id/shots/:file`, which serves the before/after PNGs, with the same project checks as `/:slug/shots/:page`.

**Worker** (`executeChange` / `builder()`):
- Writes `history.json`, built from earlier CHANGE jobs (prompt, reply, title, status, undone), and passes `--history <file> --page <path>`.
- Saves `reply.title` to a new `BuildJob.title String?` column (done in `JobsService.write`, which already mirrors reply).
- **Bug fix:** when a change fails or is cancelled, the worker restores the manifest **and runs `regenerate()`**. With live regeneration, the generated code would otherwise stay half-changed. Today only the manifest is restored.

**Schema:** two nullable columns on `BuildJob` in `studio/api/prisma/schema/studio.prisma`. Push them to `studio_db`, then run `prisma:generate`.

**Caution (from memory):** saving a file in studio/api or studio/shared restarts the Studio API and kills any running job. Check `select count(*) from BuildJob where status in ('RUNNING','QUEUED')` before editing, and do the web and builder work first.

### 5. Following live, in the web

`foldChange` (`components/studio/preview/change-state.ts`) also folds:
- `step` into the step list and the current focus page;
- `say` into the narration;
- `live` into the last update time and its pages;
- `change.shot` into before/after pairs;
- `change.thinking` into the thinking text.

**When Follow is on:**
- On a `step` in state `run` with a page path that has no `[param]`, go to that page with the bridge. Pause following for 10 s after the person navigates by hand.
- On `live`, if the open page is among `live.pages`, call `bridge.refresh()`. Next's dev hot reload usually gets there first, so this is a safety net. Then flash an "Updated" outline on the frame.
- A page with a param is announced in the step instead ("Changed Order details — open one from its list").

**While a change runs:** the existing sweep plus a pill showing the current step ("Editing Home…").

**Compare:** a button on the version card covers the preview with a before/after slider for each page with shots.

### 6. Docs

- Update `studio/builder/README.md` (the model choices), `docs/superpowers/specs/2026-10-30-studio-design.md` §3.6 (how changes work), and the file header comments.
- After approval, commit this design as `docs/superpowers/specs/2026-11-03-studio-workspace-design.md` on a new `ahsan/2026-11-03-studio-workspace` branch.

## Order of work, with a check-in

1. The workspace UI (§1), using today's events plus a replay of a past change job's events. **Check in with the person, with screenshots.**
2. The bridge (§2).
3. The builder's agent, events and live generation (§3).
4. The API and schema (§4), at a time when no job is running.
5. Following live, Compare, and the new chat pieces (§5).
6. Docs.

No new tests (CLAUDE.md); verify end to end instead.

## Verification

**Types and build:**
- `bun --cwd studio/web tsc --noEmit` and `bun --cwd studio/web lint`.
- `bun --cwd studio/api build`.
- `bunx tsc -p studio/builder --noEmit`.
- `bun run app:gen <slug>` on one app, and confirm the bridge is in its root layout.

**End to end:**
1. Start Studio (`bun run dev:studio`) and sign in as `admin@studio.dev` / `admin123`.
2. Open a live project's `/p/<slug>/preview` (for example the bookshop app from the recent change jobs) in Chrome. Use claude-in-chrome or a playwright-core script, signing in with fetch plus `addCookies` (memory: studio-test-drivers).
3. Click a link inside the app: the page dropdown follows.
4. Send "Make the footer text a little larger":
   - Thinking and steps stream in.
   - The preview goes to a page and refreshes once the footer lands, before the job ends.
   - The version card shows a title, Compare works, and Undo puts it back.
5. Send "Add an About page with our story", then "Make it shorter". The second message should use the conversation: no "which page?".
6. Send "Add a phone field to customers": the "Needs new data" card appears.
7. Ask a question: it is answered, and nothing changes.

**Checks in the data:**
- In `UsageEntry`, the change rows say `claude-sonnet-5-5`.
- In `builder.log` / the job logs, effort is medium.

**Failure path:** Stop a change halfway. The app goes back to how it was, both the manifest and the generated code.

## Not in this plan (follow-ups)

- Lovable's floating visual-edit toolbar: pick an element in the preview and attach it to the message. It needs the generator to stamp data attributes that point back to the manifest.
- Attachments (the "+" button), and a Chat/Build mode switch.
- Queueing messages while a change runs.
