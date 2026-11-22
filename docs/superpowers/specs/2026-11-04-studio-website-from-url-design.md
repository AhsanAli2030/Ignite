# Studio: start a Website from a URL, and the agent avatar

Status: UI approved 2026-11-04; API and data pass done (§12a). Extends `2026-11-03-studio-websites-design.md` (cited below as
"the websites design").

## 1. Intent

A Website project can only start with the interview today. People who already have a site, or who can point at one, want
to say "like this, but darker, with a pricing page" and skip the questions. This adds a second way in: a URL and a
prompt. Studio explores the site in a real browser, gathers its logo, images, words, colours and structure, applies the
prompt, and writes the Brief. From the Brief onward the existing pipeline runs.

Separately, Studio's agents do long, invisible work. An animated character that acts out what the agent is doing makes
that work legible and gives the product some warmth.

## 2. Goals, non-goals, anti-goals

**Goals**
- From a URL and prompt to a reviewable Brief with no questions asked, showing the logo, images, colours and words found.
- The built site is recognisably like the source, with the prompt's changes applied.
- The person sees what is happening throughout: pages visited, things found, the brief filling up.
- The same animated character on every Website stage.

**Non-goals**
- A pixel-exact mirror. The site is rebuilt on the site kit (`studio/sitekit`), as close as the kit allows.
- Logged-in areas, checkout flows, or anything behind a wall.
- Video import, downloading a whole large site, or keeping a site in sync after import.
- The avatar on App projects.
- Deploying or exporting (already out of scope in the websites design).

**Anti-goals** (a failure even if everything technically works)
- Getting past a site's bot protection, or disguising the crawler.
- A generated site that collects credentials or card numbers because the source did.
- Text on a crawled page steering Studio's agents, for example changing where form messages go.
- Stating as fact something that was on neither the source site nor in the person's prompt.

## 3. Decisions made with the person

- **What comes across:** everything (logo, photos, words, contact details) from any URL, behind one required tick-box:
  "I own this site or have permission to use its logo, photos and words." Stored with who and when.
- **Avatar:** a small drawn character with its own pose per activity. Not an abstract mark.
- **Approval stops:** Explore → Brief (approve) → Plan (approve) → Build → Preview. Same stops as the interview path.

## 4. Builder's calls, accepted with the plan

1. Sign-in and payment forms never come across: a form with a password or card field is dropped before any model sees it.
2. A site that blocks automated visits or sits behind a login stops the run with a clear message. No stealth: the browser
   keeps its default user agent. `robots.txt` governs pages Studio discovers; the URL the person typed always loads.
3. Own logo beats the site's. Own uploads are never removed by re-exploring.
4. Extras: explore depth; uploads while exploring; "How Studio read your request" on the Brief; "Explore again" before
   approval; "Use the interview instead" on failure.
5. Fix an existing hole: `applyPatch` and `applySitePatch` (`studio/shared/src/patch.ts`, `site/patch.ts`) follow
   `__proto__`, `constructor` and `prototype` path segments. Refuse those segments.

## 5. The flow

1. Home page, kind "A website": two options, "Tell Studio about it" (today's interview) and "Start from a website".
2. The second: URL (required), prompt (optional), depth (default Standard), tick-box (required), Begin.
3. `POST /studio/projects` validates, creates the project and queues an EXPLORE job, then the person lands on `/p/<slug>`.
4. The first tab, labelled "Explore" on these projects, shows the run live.
5. The job passes: the person reviews the Brief, fills what is missing, and approves. The Plan runs, with the reference as
   input. They approve. Build and Preview run as they always do.

A project is "from a URL" exactly when its brief has `source.url`. The interview path is untouched for everything else.
Switching to the interview clears `source`.

## 6. Module breakdown

| Module | Where | What |
|---|---|---|
| Shared types | `studio/shared/src/site/brief.ts`, `events.ts` | `source` on the brief, phases, events, `JobKind` |
| Explorer runner | `studio/builder/src/site/explore-run.ts`, `site/explore/{guard,crawl,extract,images,agents}.ts`, `prompt/site/explore-*.md` | Crawl and write the brief draft, inside the job folder only |
| Job wiring | `studio/api/src/studio/site/site-worker.ts`, `jobs/jobs.service.ts`, `usage.service.ts`, `projects.service.ts`, `projects.controller.ts`, `site/site.service.ts` | The EXPLORE job, saving results, statuses, endpoints |
| Plan wiring | `studio/builder/src/site/plan-run.ts`, `prompt/site/plan-*-source.md`, `common.ts` | Reference as input to the Plan |
| Checker | `studio/builder/src/site/checker.ts` | Extra bans for agent-written code |
| Entry UI | `studio/web/src/app/(app)/page.tsx`, `components/studio/site/from-url.tsx` | The home form |
| Explore UI | `components/studio/site/explore.tsx`, `app/(app)/p/[slug]/page.tsx`, `shell/project-frame.tsx` | The live page, the tab |
| Brief UI | `components/studio/site/brief.tsx` | Source section, Look additions, wording |
| Avatar | `components/studio/avatar/{agent-avatar.tsx,agent-stage.tsx,activity.ts}`, `app/globals.css` | Character, stage, event folds |
| Mock seam | `studio/web/src/lib/mock/studio/site/*`, `src/app/api/mock/studio/**` | Prototype data and scripted job |

## 7. Data

### Draft Prisma changes (`studio/api/prisma/schema/studio.prisma`)

```prisma
enum JobKind    { SPEC BUILD CHANGE EXPLORE }             // appended
enum UsageStage { INTERVIEW SPEC BUILD CHANGE EXPLORE }   // appended
```

No new tables or columns. `BuildJob` already carries `prompt`, `ref`, ports and events; `Project.status` stays derived.

### The brief (`siteBriefSchema`)

```ts
source: z.object({
  url: z.string(),                         // normalised, as loaded
  request: z.string().default(''),         // the person's prompt, verbatim
  permission: z.object({ by: z.string(), at: z.string() }),   // user id, ISO time of the tick
  changes: z.array(z.string()).default([]),   // the prompt as Studio understood it, one change per line
  exploredAt: z.string().default(''),
  skipped: z.array(z.string()).default([]),   // what was left out, and why
}).optional()
```

`PATCH /brief` can't change `source`: `writeBrief` copies it from the stored brief unless the caller is the explore save.
`briefText` (`builder/src/site/common.ts:53`) passes only `source.changes` into prompts.

### On disk

`site-specs/<slug>/reference/`:
- `reference.json`: the source URL, per-page data (url, path, title, card shot, slice files, sections with heading,
  text and image refs), colours, fonts, motion signs, and the per-page layout notes.
- `slices/<page>-<n>.jpg`: the pictures models see.
- `ingested.json`: `{ sha256: assetKey }`, so a later run can remove exactly what it brought in.

`studio-data/jobs/<id>/`: the runner's working folder. Card pictures go in `shots/page-<id>.png`, served by the existing
`GET /jobs/:id/shots/:file`. It also holds `result.json`.

### Events (`shared/src/events.ts`)

```ts
| { type: 'site.visit'; url: string; path: string; title?: string; state: 'visiting' | 'read' | 'skipped' | 'failed'; shot?: string; note?: string }
| { type: 'site.found'; kind: 'logo' | 'image' | 'colour' | 'font' | 'form' | 'contact'; label: string; thumb?: string; value?: string }
| { type: 'site.brief'; path: string; value: unknown }   // top-level brief key filled, for the live outline
```

All stored (added to `FORWARD`, `site-worker.ts:51`), so a reload replays them. `site.brief` only feeds the page: the runner
emits it, and the project's stored brief isn't touched until the save (§9), so a cancel leaves it as it was. Phases: `SITE_EXPLORE_PHASES` =
queued, visit ("Visiting the site"), collect ("Collecting the logo and images"), read ("Reading what it says"), done.

### Statuses

`projects.service.ts view()` adds `EXPLORING` (an EXPLORE job is active) and `EXPLORE_FAILED` (the newest job is an EXPLORE
that didn't pass). A passed EXPLORE falls through to `DRAFTING`. `briefReady` is also true when the latest EXPLORE passed,
even under 65%, and false while one runs. Approval is unchanged (80% and nothing blocking). The view gains
`source: { url } | null` and `explore: { jobId, status } | null`.

A thin brief is filled in on the Brief page. Every section there already has Edit and lint lists what blocks, so no new
gap-filling screen is needed, only wording that doesn't mention the interview.

## 8. API

| Route | Behaviour |
|---|---|
| `POST /studio/projects` | New optional body `source: { url, request?, permission: true }`, with `kind: 'SITE'` and `depth`. 400 without the tick, on a malformed or non-http(s) URL, a URL with credentials, or a host resolving to a private address. Name from the hostname, no namer call (the explore save sets the real name). Queues EXPLORE; no `openInterview`. |
| `POST /studio/projects/:slug/explore` | Body `{ url?, request? }`. Refused once the brief is approved or while a job runs. A new brief version if the last run wrote one (a run that stopped wrote nothing, so its version is reused), then a new EXPLORE job. Removes every image in `ingested.json`, even one the person relabelled or marked as the logo (the button warns), and never the person's own uploads. The earlier brief stays in the version list. |
| `POST /studio/projects/:slug/interview` | Clears `source`, opens the interview. Refused once the brief is approved or while a job runs. |
| `POST /studio/jobs/:id/retry` | For EXPLORE: no approved brief needed, refused once one is. |
| `GET /studio/projects/:slug/site` | Gains `reference: { pages: [{ path, title, shot }], colours, fonts } | null`. |

`jobs.service.ts` also needs: `:152` wording for a busy explore; `:168` exclude EXPLORE from `first`.
`usage.service.ts`: labels at `:28-30`, `turns: 0` at `:109`; `USAGE_STAGES` reports EXPLORE only when it has rows, and
`STAGE` in `usage-view.tsx` gains `Explore`, sharing a colour with Interview since a project normally has one or the other.

## 9. The explorer

`bun studio/builder/src/site/explore-run.ts --job --slug --dir --url --request <file> --depth --max-cost [--allow host:port]`.
Prints NDJSON; exit 0 passed, 2 gave up with a reason, 1 crashed. It writes only inside `--dir`. Long calls are raced
against timeouts, and it emits an event per page rather than a timer heartbeat, so a real Claude stall still trips the
12-minute watchdog.

Budget: `--max-cost` is the lower of the depth's cap (below) and what remains of the job's `limits.costUsd` from Settings, the
limit every job has. It covers all the run's agents. Reaching it stops the run with exit 2 and reason `cost`: nothing is
saved, and the page suggests a lower depth.

### Guard (`explore/guard.ts`)

A local proxy on `node:net`, handling CONNECT and plain HTTP. For each host it looks up all addresses, refuses if any is
private, loopback, link-local, CGNAT or otherwise non-public, and connects to the checked IP so a later DNS answer can't
change it. Needed because Playwright's `context.route` doesn't see redirects (`crNetworkManager.js:297`); proxying loopback
is on by default (`chromium.js:304`). `launch()` gains a proxy option; contexts use `serviceWorkers: 'block'`; Chrome gets
`--force-webrtc-ip-handling-policy=disable_non_proxied_udp`. Normalises `[::ffff:7f00:1]`, `localhost.` and similar itself.
It applies to every request Chrome makes, sub-resources included. A refused sub-resource just fails and the page carries on
(a CDN is public, so it passes). A refused document stops the run as `unreachable`.
Downloads use Bun `fetch` with `proxy`, manual redirects, at most 5 hops, aborted at 8 MB. The worker passes `--allow` only
outside production and only when `STUDIO_EXPLORE_ALLOW` is set (child processes don't inherit env). `--self-test` covers the
address rules.

### Crawl (`explore/crawl.ts`)

Home first, then same-origin nav and footer links, then the sitemap. Two tabs. A long run of alike pages is sampled at two, so a
thousand blog posts count as two. Never follows a link by clicking, types or submits. Blocks common analytics hosts.

| Depth | Pages | Time | Images | Cost cap (estimates; tune after first runs) |
|---|---|---|---|---|
| Quick | 5 | 2 min | 12 | $1.50 |
| Standard | 12 | 5 min | 24 | $3 |
| Thorough | 25 | 10 min | 40 | $6 |

The cost cap is the lower of this and the remaining job limit. The Brief keeps at most 12 pages; the rest go in `skipped`.

**Stops with a clear reason** (exit 2, `result.json { reason, message }`):
- `unreachable`: DNS failure, refused, timeout, or the guard refusing the document.
- `cost`: the budget above ran out.
- `blocked`: document 401, 403, 429 or 503 with `cf-mitigated`, or a captcha frame.
- `login`: a login path or a password field with under 150 words on the home page.
- `empty`: under 40 words and no images.

Under 150 words on a page, the Reader also gets its slices.

### Extraction (`explore/extract.ts`, in `page.evaluate`)

Status, language, meta and Open Graph, JSON-LD. Nav, footer, main action. Sections with heading, `innerText`, box,
background, columns, links and images. Contact details from `mailto:`, `tel:`, JSON-LD and address blocks; hours. Forms,
with any form holding a password or card field dropped here. Area-weighted colours; button, type and radius styles.
Motion signs: `getAnimations()`, GSAP, AOS, Lenis and Framer markers.

### Images (`explore/images.ts`)

- **Sources:** `currentSrc`, largest `srcset` or `data-src`, computed backgrounds on large or header boxes.
- **Logo:** the header's home-link image or SVG, `[class*=logo]` backgrounds, JSON-LD. A text logo is recorded as text. A
  favicon is never promoted: no logo means a wordmark and an open question.
- **Filters:** 64 px or smaller, ratios beyond 6:1, trackers.
- **Dedupe:** normalised URL, then sha256. **Rank:** rendered area, position on the page, home first, sitewide repeats down.
- **Ids:** an image's id is `img-<first 12 hex of its sha256>`, used in `reference.json`, events and thumbnails
  (`shots/page-found-<id>.png`). The save rewrites each id in `reference.json` to `asset:<key>`.
- **Formats:** PNG, JPEG, WebP and AVIF are kept as they are if under 8 MB. GIF, ICO and larger files are re-encoded in
  Chrome. SVG is rasterised to PNG (`svgInfo` is a blacklist, and SVG text otherwise reaches prompts).

### Screenshots

1280×1600 JPEG slices for models (home: 4 desktop plus 1 phone; other pages: 2), because one tall page shrunk to fit is
unreadable. A PNG card per page in `shots/`. 512 px thumbnails for the labeller and the live tray.

### Agents (`explore/agents.ts`, on `builder/src/agent.ts`)

Typed tools only; no web, shell or files.

| Agent | Model | Sees | Writes |
|---|---|---|---|
| Request reader | Sonnet 5.5 | Only the person's prompt | `source.changes` |
| Reader | Sonnet 5.5 | Extracted text, `<site_text untrusted>`, the prompt | `set_overview`, `set_pages`, `set_content`, `set_contact`, `set_voice` |
| Design eye | Opus 5.5 | Slices, extracted styles, the prompt | `set_design`, `set_motion`, per-page layout notes |
| Image labeller | Haiku 5.5, batches of 10 | Thumbnails | Label and alt per image |

### Untrusted content

Crawled text can carry instructions aimed at models, so these are enforced in tool handlers, not only in prompts:
- Emails and phones are `z.enum` of what extraction found.
- Addresses, names, quotes, prices and hours must be a normalised substring of the visible text or the prompt; otherwise
  they become `openQuestions`.
- URLs must be http(s) and found on the site.
- `sendTo` is filled by code from a published address; the person sees it before approving.
- Labels and alts are length-capped.
- `checker.ts:54-66` also bans `javascript:`, `<form`, `<object|embed|base|meta|link`, `WebSocket`.

### Colour

`contrastIssues` fails a Plan (`plan-run.ts:541`), so the explorer nudges ink and muted to 4.5:1, keeping the hue, and records
that in `source.skipped`. A "darker" request has to land in the light palette: `palette.light` is the only palette unless
`darkMode` adds an OS-following one (`shared/src/site/generate.ts:24-25`).

### Saving (`SiteWorker.explore`)

After exit 0, and only if not cancelled:
1. Ingest images with `SiteService.addAsset`, recording `ingested.json`. Skip the site's logo if the person uploaded one.
2. Publish `reference/`, with image ids mapped to asset keys.
3. Write the brief last.

A cancelled or failed run has written only inside its job folder.

## 10. The Plan on these projects

Only when the brief has `source.url`:
- `plan-run.ts:525`: a `Direction` built from the reference replaces `drawDirection` (`ids: {}` is safe, `seed.ts:111-112`).
- `design.fromPerson = true`, which also skips the "distinct from recent sites" check (`:126`).
- The art director and each page's composer get that page's slices via `Agent.images`.
- The content agent gets real per-page text with image keys, so real words stay. The prompt's changes win.
- `plan-content-source.md`, `plan-compose-source.md` and `plan-look-source.md` are appended; the base prompts' headline
  limits, banned words and "break the grid" otherwise fight real copy and real layouts.
- Relaxed: the one-typeface refusal (`:119`), copy limits and same-kind neighbours (`:65-70`).
- "Try another look" (`:509-518`) keeps colours, type and logo, and redraws hero, header and rhythm.
- Websites design §16 gains: "a fact on their site or in their request counts as given".

## 11. The avatar

One hand-built SVG character, animated by CSS keyframes on its parts and props, no new dependency. `currentColor` plus the
primary colour, so it works in light and dark. Sizes: 28 px (lanes), 40 px (chat), about 110 px (stage). Under reduced motion
it holds its pose and the text still updates.

| State | Pose | Driven by |
|---|---|---|
| thinking | hand on chin, dots | queued, interview wait, `site.thinking` |
| exploring | walks, magnifier sweeping | `site.visit` |
| collecting | drops finds into a bag | `site.found` |
| reading | scans an open page | explore `read` phase, change step `read` |
| designing | dabs colour swatches | Plan's art director lane |
| writing | scribbles on a page | Plan's content lane, Build's `site.section` writing |
| building | stacks blocks | Build scaffold, composers |
| checking | ticks a clipboard | `site.gate`, check phases |
| fixing | turns a wrench | `fixing` states |
| done | small jump | `done` ok |
| stuck | sits with a question mark | `done` failed |

- `activity.ts`: pure functions from stored events to `{ state, text }`, so a reload shows the right pose. No new live
  event, no change to `agent.ts`. `site.thinking` already exists (`shared/src/events.ts:187`, live only, from the Plan's agents).
- `AgentStage`: avatar plus sentence in an `aria-live` region, on Explore, Plan and Build.
- `AgentLanes`: optional mini avatar per lane; App pages don't pass it.
- Also in the interview's "Reading your answer…" and in Preview's chat turn while a change runs.
- Design rule exception: `2026-10-30-studio-design.md:229-230` bans robot icons and caps motion at 150–200 ms. This
  character is not a robot, and its loops are transform-only. The exception gets written there.

## 12. UI Contract: Website from a URL

UI approved: 2026-11-04

The prototype is the frontend: approval swaps the data seam (`NEXT_PUBLIC_STUDIO_MOCK`), and these screens don't move.

| Screen | Route | Key components |
|--------|-------|----------------|
| Home form | `/`, kind "A website", start "Start from a website" | `StartChoice` (`app/(app)/page.tsx`), `FromUrl` (`site/from-url.tsx`) |
| Explore | `/p/[slug]` when `project.source` | `SiteExplore`, `Run`, `PageCard`, `FoundTray`, `ExploreAgain` (`site/explore.tsx`), `describeExplore`, `exploreActivity` (`site/explore-state.ts`), `AgentAvatar`, `AgentLanes avatars`, `SiteBriefOutline` |
| Brief | `/p/[slug]/brief` | `SiteBriefPage`, `SourceView`, `LookView` (`site/brief.tsx`), `AssetGrid` |
| Plan | `/p/[slug]/spec` | `SitePlanPage` plus `AgentStage`, `planActivity`, `AgentLanes avatars` |
| Build | `/p/[slug]/build/[job]` | `SiteBuildJob` plus `AgentStage`, `buildActivity`, `AgentLanes avatars` |
| Interview (unchanged path) | `/p/[slug]` without `project.source` | `SiteInterview` plus `AgentAvatar` in its two waits |
| Preview chat | `/p/[slug]/preview` | `StudioTurn` with `changeActivity` on a website |
| Project frame | every `/p/[slug]/*` | `ProjectFrame`: first tab reads "Explore", gates, `NextStep`; `StatusMark`: `EXPLORING`, `EXPLORE_FAILED` |
| Usage | `/p/[slug]/usage` | `STAGE.EXPLORE` |

### Data contracts

Schemas are in `studio/web/src/lib/mock/studio/schemas.ts`, `.../site/schemas.ts` and `studio/shared`. The real API must satisfy them.

**`POST /apis/v1/studio/projects`**
- Body: `{ line: string, depth: 'quick' | 'standard' | 'thorough', kind: 'SITE', source: { url: string, request: string, permission: boolean } }`.
- `201`: `projectSchema`, with `source: { url }` and `explore: { jobId, status }`.
- `400` with `{ message }`, shown under the address field. The wording is the person's next step:
  - no tick: "Confirm that you own this site or have permission to use its content"
  - not a URL: "That doesn't look like a website address. Try something like https://www.example.com"
  - not http(s): "Use an address that starts with https:// or http://"
  - credentials: "Use the address without a name or password in it"
  - private or local: "That address is on this computer or a private network. Studio only visits public websites."

**`GET /apis/v1/studio/projects` and `/projects/:slug`:** `projectSchema`, with
- `status` including `EXPLORING` and `EXPLORE_FAILED`;
- `source: { url } | null`: null means the first tab is the interview;
- `explore: { jobId, status } | null`: the latest Explore job, null when `source` is null;
- `briefReady`: true once the latest Explore passed, whatever the coverage, and false while one runs. `lockOf` and `NextStep` rely on this.

**`GET /apis/v1/studio/projects/:slug/brief`:** `siteBriefVersionSchema` plus `detail`, `lint`, `versions`. `data.source` is `siteSourceSchema`: `{ url, request, permission: { by, at }, changes[], exploredAt, skipped[] }`. `data.openQuestions` feeds "What Studio couldn't find".

**`PATCH /apis/v1/studio/projects/:slug/brief`:** unchanged, except that `data.source` can't be changed by it.

**`GET /apis/v1/studio/projects/:slug/site`:** `siteViewSchema`, plus `reference: { pages: [{ path, title, shot }], colours: [{ label, value }], fonts: [{ label, value }] } | null`. `shot` is an API path `srcUrl` can load. Null until an Explore has passed, and on a site started with the interview.

**`POST /apis/v1/studio/projects/:slug/explore`**
- Body: `{ url?: string, request?: string, permission?: boolean }`. `permission: true` is required when the host changes.
- `201`: `jobSchema` with `kind: 'EXPLORE'`.
- `400` with `{ message }`: the URL errors above; "The brief is approved: change it on the Brief page instead"; a run already going.
- The page then follows `project.explore.jobId`, so the project view must show the new job at once.

**`POST /apis/v1/studio/projects/:slug/interview`:** no body. `200`: `projectSchema` with `source: null`, and the interview's first question is on its way or already in `/messages`. `400` as above.

**`POST /apis/v1/studio/jobs/:id/cancel`, `/retry`:** unchanged shapes. Retrying an EXPLORE needs no approved brief and is refused once one exists.

**`GET /apis/v1/studio/jobs/:id`:** `jobSchema`, `kind` including `EXPLORE`.

**`GET /apis/v1/studio/jobs/:id/events` (SSE), for an EXPLORE, replayed in order after a reload:**
- `phase`: `visit`, `collect`, `read`, `done`.
- `site.visit { url, path, title?, state: 'visiting' | 'read' | 'skipped' | 'failed', shot?, note? }`, keyed by `path`. `note` is shown on a skipped or failed card.
- `site.found { kind: 'logo' | 'image' | 'colour' | 'font' | 'form' | 'contact', label, thumb?, value? }`. `thumb` is an API path `srcUrl` can load; a colour's `value` is `#rrggbb`.
- `site.brief { path, value }`: `path` is a top-level brief key, applied with `applySitePatch` for the live outline.
- `build.agent { id: 'request' | 'reader' | 'eye' | 'labeller', label, model, state, text? }`: `exploreActivity` and `laneAvatar` read these ids.
- `usage { turns, costUsd }`.
- `error { message, phase }`: `message` is shown as the stage's sentence, so it must say what to do next. `"Cancelled by you"` is read as the person's own stop.
- `done { ok, summary, gaps: [] }`.

**`GET /apis/v1/studio/jobs/:id/shots/page-<name>.png|.jpg`:** the existing route, serving page cards and thumbnails.

**`GET /apis/v1/studio/projects/:slug/usage`:** `stages` may include `{ stage: 'EXPLORE', ... }`, only when it has rows.

## 12a. Decisions from the API and data pass

The pass checked this spec against the code and ran the risky parts for real. Where these differ from the sections above, these win.

**Jobs and the project**
- An EXPLORE job carries what it reads in `BuildJob.prompt`, as JSON `{ url, request, permission? }`. `POST /explore` changes nothing on the project. Only a run that passes writes, so a stopped re-explore leaves the earlier brief as it was, with nothing to roll back.
- Its ports are 0: it serves nothing and takes none from the pool.
- `EXPLORE_FAILED` and the `briefReady` exception apply only while the brief has `source`. `briefReady` is true once any Explore has passed and none is running.
- For an EXPLORE the job is marked finished before `done` is emitted, so a page that refetches on `done` sees the final state.
- The save writes pictures, then the reference, then the brief last. A new brief version only if the last run wrote one. The depth and the person's permission stay the stored ones.
- `GET /site` hides what the last run brought in while another runs, so the tray starts from nothing.
- `POST /interview` is allowed only while nothing has come across (`exploredAt` is empty). The screen offers it only then.

**Permission**
- The tick covers one site. `POST /explore` with another host (ignoring `www.`) needs `permission: true`, and records it. `ExploreAgain` shows the same tick only when the host differs. This is the one line added to the approved screens.

**The explorer**
- `images`, `slices`, `shots` and `result.json` stay in the job folder until the save. Page ids are `p01`, `p02`…; crawled paths are never file names.
- Chrome runs with its sandbox on, through the guard, with WebRTC removed by an init script (the flag does nothing), no downloads, service workers blocked, popups closed.
- Every picture is re-encoded in a blank offline Chrome page, so only fresh pixels reach the site. An inline SVG logo is an element screenshot; its markup never leaves the page.
- Downloads never decompress on the client. Text fields are capped. Picture paths in events must be this job's own, or the worker drops the event.
- `sendTo` is filled only from an address whose domain matches the site's host. Otherwise it stays blank, which lint already blocks on, and an open question says why.
- No colour nudge: the art director moves a colour the least it can if a pair fails contrast.
- Not built: a byte cap per run (the page and time budgets bound it), perceptual image dedupe, re-using a crawl on retry, facts checks on the Plan's `put_page` (the reader's checks and the link and recipient checks stay).

**The Plan and the checker**
- A plan page matches a reference page by path. No match means `no_reference`, for a page the person added.
- Links in a rebuilt page's words must be the site's own pages or addresses in the brief. A change from the Preview can't redirect a form's messages to an address the person didn't give.
- The checker walks the code's syntax tree instead of matching text, so "our process" in the words is fine and `process.env`, dynamic `import()`, `globalThis`, `fetch`, raw forms and `javascript:` links are refused.
- The generated stub puts plan strings in JS-expression position, so a crawled heading can't become code.

**A new design, or the same site (added 2026-11-04, after the person's first real run)**
- The request reader, which sees only the person's words, sets `source.design`: `new` when they want a redesign or revamp, `follow` when they want it the same or similar, ask only for particular changes, or say nothing. The Brief's Source section shows which, and "Explore again" with other words changes it.
- On `new`, only the information, logo and pictures come across. There is no design eye and the brief holds no colours or type (only what the person named). The Plan draws a fresh direction, gets no slices or layout notes, and is told what the old site used, only so it can move away from it. The content agent keeps every fact but decides the structure itself.
- Everything else in sections 9 to 11 about following the site's look applies to `follow` only.

**What the first real sites changed (2026-11-05)**
- Clicks: the crawler now opens closed panels to read them (`details`, and buttons with `aria-expanded="false"` outside the header, nav, forms and links). It still never follows a link by clicking, types or submits. FAQ answers are usually in such panels.
- Sampling: only a run of more than 6 alike pages is sampled at two. A small section like `/programs/*` is read in full, up to the depth's page limit.
- A captcha counts as a block only on a page with almost no text: contact forms often have one.
- Picture dedupe ignores only sizing parameters, because image proxies serve many pictures from one address.

**Known limit, not addressed here:** previews run on `localhost`, the same site as Studio's API in cookie terms. The checker is what stands between agent-written code and that session.

## 13. What's left to the builder

Component structure, exact copy, pose artwork, the layout of the Explore page within the Studio design language, prompt
wording, analytics host list, and tuning the budgets in §9 after first runs.

## 14. Verification

- Type-check `studio/shared`, `api`, `web`, `builder`. Guard `--self-test`.
- Explorer on a local fixture: right pages, logo, images, forms; password form dropped; a planted "ignore your instructions"
  line has no effect on contact details.
- Scripted run in the replica on a site the person names and has permission to use, from URL to a running Preview.
- Failure paths: unreachable URL; `http://localhost:26201` and `http://169.254.169.254` refused; a blocked site; tick missing
  (400); cancel mid-run leaves no images; re-explore keeps the person's uploads.
- Regressions: an interview-started website; an App project's Usage tab and pages; reduced motion.

After merging, the main checkout needs `bun run prisma:push` in `studio/api` (additive enum values).
