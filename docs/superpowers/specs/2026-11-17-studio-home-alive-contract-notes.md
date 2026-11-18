# Studio Home, alive: contract notes

Working notes from the prototype, kept until the UI Contract is appended to the design doc (then this file goes).

# Contract notes: lane A, "forming" (Home's first read, the piece, the idea tiles)

Everything the first visit reads or writes beyond today's `GET /projects` and `POST /projects`. Schemas live in
`studio/shared/src/first-read.ts` (exported from the index); the web reads them through `fetchFirstRead` in `studio/web/src/lib/studio/api.ts`.

## 1. The first read: `POST /apis/v1/studio/first-read` (new)

Asked while a person is still writing on Home. A small, fast model call (Haiku 5.5, role variable `STUDIO_MODEL_FIRSTREAD`); never Opus.

Request (`firstReadRequestSchema`):

```ts
{ line: string /* 1..600 chars: the first 600 characters of the composer, as typed, untrimmed */, kind?: 'APP' | 'SITE' /* what the person has chosen: a hint only */ }
```

Response 200 (`firstReadAnswerSchema`):

```ts
{
  kind: 'APP' | 'SITE',                         // what the words describe (the switch on Home follows it until the person touches it)
  pages:   { name: string /*1..40*/, shape: 'list'|'calendar'|'form'|'detail'|'board'|'dashboard'|'page', span: [start, end] }[],   // max 24
  people:  { name: string, span: [start, end] }[],                                                                                 // max 12
  records: { name: string, span: [start, end] }[],                                                                                 // max 16
  pauseMs?: number                              // 200..3000: how long the page should wait after the last key before the next call. 500 on a key, 900 on the subscription (the page assumes 900 until an answer says)
}
```

- `span` is `[start, end)` into the `line` that was sent (character offsets, UTF-16 as JavaScript counts them). The server must check each span against `line` (a span past the end, empty, or on blank text is dropped or the item is) and should snap a span to whole words. The page defends too: an item whose span ends past the line is not drawn, and an answer that fails the schema is "malformed" (see below).
- Items are keyed by name, case-insensitive, per group (`page:bookings`): a name appears once per group. Two groups may share a span (the same word read as a page and as a record). Order is not significant: the page orders by where each is first understood.
- The page draws at most 8 pages, 5 people and 6 records and says "+N more" for the rest, so the server may send up to the held limits.
- A sentence it understands nothing of is `{ kind, pages: [], people: [], records: [] }`, never invented parts.
- Errors: any non-2xx, a body that is not JSON or does not match the schema, a call that takes longer than 6 s (the page aborts it), a 429 (refused: more than 20 a minute per person, one call in flight per person) are all one thing to the page: the last good read stays and the quiet line says "Couldn’t read that just now. You can start: the interview asks about everything." 401 follows the usual session renewal (`renewSession`).
- The page cancels a call (fetch abort) when the words change or Home is left: the server should stop the model call when the connection closes.
- Whether a first read is written to usage (there is no project yet) is open for the API pass (design §9).
- Role: any signed-in person (the same guard as `POST /projects`).

Mock: `studio/web/src/app/api/mock/studio/first-read/route.ts` reads with `lib/mock/studio/first-read.ts` (`readLine`) at the pace `_firstread` set.

## 2. `POST /apis/v1/studio/projects`: one optional field (exists, extended)

```ts
{ line, depth, kind, hint?: FirstRead }   // hint: the last first read the person saw beside the composer (kind, pages, people, records with their spans into `line`'s first 600 characters), absent when nothing was understood
```

So the interview's first question does not contradict the sketch. How the interviewer uses it is for the API pass. The real route must accept the field (validate with `firstReadSchema`, drop it if invalid: it must never fail a start). The mock accepts and ignores it.

## 3. Stored reads for the starter ideas (no endpoint)

The three ideas carry a `FirstRead` each, written next to their text in `studio/web/src/components/studio/home/home-start.tsx` (`IDEAS[].read`, built with `readIn(text, …)` so each span is found in the text and a wrong phrase throws at load). Choosing an idea makes no call. If the ideas change in the product, their reads change with them. (`readIn` lives in `lib/mock/studio/first-read.ts`; it is a helper, not mock data, and can move to `studio-shared` in the API pass.)

## 4. Mock-only (test doubles, no real counterpart)

- `GET|POST /api/mock/studio/_firstread` (folder `%5Ffirstread`, as `_scenario`): `{ pace }` with `key` (answers in about 1 s, `pauseMs` 500), `subscription` (about 3.5 s, `pauseMs` 900, the default: the owner's server has no key yet), `fail` (502 after 1.2 s), `refuse` (429 after 0.25 s), `malformed` (200 with something that is not a read), `hang` (never answers; ends when the page aborts). GET answers `{ pace, answersInMs, pauseMs, paces }`.
- `/dev/first-read`: Home's first visit with a switch for the pace (mock mode only, a 404 elsewhere).

## 5. Fields added to mocks that the real API lacks

- `pauseMs` on the first-read answer (the page needs the pause per server mode; the real route must send it, or the page keeps 900).
- `hint` on `POST /projects` (mock ignores it).
- The route `POST /first-read` itself.

## 6. What the page keeps on the client (no API)

- The last read (module state in `components/studio/home/first-read.ts`, `useFirstRead()`), per page load.
- Kind follow: `App | Website` follows `kind` until the person has touched the switch (per Home mount).

# Contract notes: lane B, "tiles" (project tiles, the page walk, carrying, the archive tray, the tile menu)

Everything here goes through the mock seam (`NEXT_PUBLIC_STUDIO_MOCK=1`); hooks call the API paths, mock handlers under
`studio/web/src/app/api/mock/studio/` answer them. Nothing was built in NestJS.

## What the screens read

### 1. `GET /studio/projects` (the list), exists, one field new

Zod: `projectSchema` in `studio/web/src/lib/mock/studio/schemas.ts` (unchanged except the field below). The tile also reads, as it did before:
`status`, `kind`, `coverage`, `lastBuild {id, number, status, startedAt, endedAt}`, `spec`, `thumb`, `picture` (studio-shared `TilePicture`), `updatedAt`, `name`, `slug`, `briefApproved`, `preview`.

**New field, on the list only** (the list "does not yet say which pages have a picture"):

```ts
shots: z.array(z.object({ id: z.string(), name: z.string(), url: z.string() })).optional()
```

- `id`: the page's id, the same id the plan's page (the `MapNode.id` of `picture.map`) has; `name`: the page's name as the plan says it;
  `url`: the API path of its picture (`/studio/projects/:slug/shots/:id`, as `thumb` is a path: the web passes it through `srcUrl`); a `?v=<mtime>` suffix is welcome (the picture is cached for a day).
- In the app's own page order. Only pages that have a picture; absent (or empty) for a project that has none: its tile then walks the pages of its drawn picture.
- Today's mock gives it for Harbour Clinics only, when it is LIVE or STOPPED (`lib/mock/studio/home-tiles.ts` `shotsOf`): the 7 pages of its running app except the gate.
- For the real API: `GET /projects/:slug/shots/:page` already serves `<thumbs>/<slug>/<page>.png` (page matches `[A-Za-z0-9_-]+`). The list needs `preview.shotFile`'s folder read once per built project: the names of its `*.png`. For the walk to name pages properly these files have to be named by the plan's page ids (the build's crawl names them `<role>__<page>` today: `anonymous__home.png`), or the list maps them.

**For the API pass (not needed for the prototype):** a planned, live or failed project's `picture` (`tileNeed` `page`) carries only its landing page whole, and the others by name. The walk shows those other pages as the dashed sketch of their name. If the tile should draw them from the plan, the list's `picture` would have to carry every page for those states (as `full` does for a build). Size: the test in `tile-picture.test.ts` caps a `full` picture at 24 KB.

### 2. `GET /studio/projects/:slug/shots/:page`, exists

`200 image/png` (mock: `image/svg+xml`, `harbourShotSvg`), `404 { message }` when there is no such picture. Loaded by an `<img>` with the session cookie (as `thumb` is). The tile decodes it before it shows it (`img.decode()`); a 404 or a broken file falls back to the drawn page, and the tile remembers (per URL, per page load) that it does not load.

### 3. `GET /studio/jobs/:id/events` (stream), exists, unchanged

The lead tile follows its build as before (`subscribeJob`, `BuildRun`); the white-hot line is drawn from the part the run says is `hot`.

## What the screens write

### 4. `PATCH /studio/projects/:slug` with `{ archived: boolean }`, exists

Hook: `useArchiveProject(slug)` in `lib/studio/api.ts` (not changed). Response: the project (`projectSchema`). Used by:
the tray (`archived: true`), Undo on its toast (`false`), the Archived row's drag-out and its menu's Restore (`false`), a tile's menu Archive (`true`).

What the UI needs the API to say:
- `409 { message }` / `503 { message }` with a sentence for the person when it will not archive: the toast shows `actionFailed(e, …)`, which uses the API's own words for 400, 409, 422 and 503. (The mock's failing archive, `_scenario { archiveFails: true }`, answers `409 "Studio is busy with this project. Try again in a moment."`.)
- `404` when the project is gone: the tile goes, with its toast ("This project isn’t here any more.").
- It is not known whether the API refuses to archive a project whose build is running. The UI lets a building tile be dropped on the tray; if the API should refuse, it must say why in a 409 sentence.

After a success the web patches the list in its cache (`status: 'ARCHIVED'`, until the next read says the same) and invalidates `keys.projects` / `keys.project(slug)`. Restoring only invalidates: the status it goes back to is the API's to say.

### 5. `?ask=<sentence>` on `/p/:slug`, exists (`workspace-frame.tsx`), no API

"Ask about" does not call the API: `viewHref(slug, defaultView(project), { ask })` opens the project with the sentence waiting, unsent, in its own composer (the existing `useKeptWords(slug, ask)` path).

## Added to the mock and not in the API

- `shots` (above), served from `store.ts` `listed()` and `GET /api/mock/studio/projects/[slug]/shots/[page]`.
- `_scenario`: `{ crowd: n }` adds `n` projects to the list (clones of the list's own, named `<name> <n>`, slugs `crowd-<n>`, one with a very long name; they can be archived and restored and go when `crowd` is 0), `{ archiveFails: true }` makes every archive/restore PATCH fail with a 409. Both in `lib/mock/studio/home-tiles.ts`; `_scenario` alone otherwise.
- Nothing else of the API is assumed: no new endpoints, no new Prisma models.

## What a tile says about a project (Gather's line)

Built in the browser from the list: `status`, `lastBuild.number` and `.status`, `coverage`, the plan's state (`SPEC_READY`, `SPEC_FAILED`), and, only when the project's brief has been read in this session (the query cache holds `BriefView.left`), the number of questions the interview has left. No new field.

# Contract notes: lane C, "since" ("Since you were here", the returning layout, the join of the three lanes)

Everything here goes through the mock seam (`NEXT_PUBLIC_STUDIO_MOCK=1`). Nothing was built in NestJS. This lane reads what Home already reads (`GET /studio/projects`) and
writes nothing to the API: what the person has seen is kept in the browser.

## What the screens read

### 1. `GET /apis/v1/studio/projects` (the list): exists, one field new

"Since you were here" is worked out in the browser from the list, one line per project (`components/studio/home/since.ts`). Fields it reads, all of `projectSchema`
(`lib/mock/studio/schemas.ts`): `slug`, `name`, `kind`, `status`, `updatedAt`, `briefReady`, `changing`, `lastBuild {id, number, status, startedAt}`, `spec {number, status}`.
`homeHref(p)` (`lib/studio/views.ts`) says where a line opens.

**New field, on the list only** (the list "needs a short note of where a build stopped": design §9):

```ts
lastBuild: { id, number, status, startedAt, endedAt,
  stop?: { page: string | null; ready: number; total: number } | null }
```

- Present when the last build is `FAILED` or `CANCELLED`. `page`: the name of the plan's page the build stopped at (`null`: it stopped before or between pages); `ready`: how many of
  the plan's pages were made; `total`: how many pages the plan has. Absent or `null` is allowed and read as "no note": the line then says only `Build 6 failed.` / `Build 6 was stopped.`
- Zod: `lastBuild.stop` in `projectSchema`. For the real API: the build's `done.stop` event already carries `ready` and `total` (`JobEvent`), and the page that failed is the one
  with `state: 'failed'` in the run's `build.page` events; the list has to read them once for a project whose last build did not pass.
- Mock: `lib/mock/studio/home-tiles.ts` `stopOf(pages)`, called from `store.ts` `listed()`. The mock's failing run writes no pages, so a stopped build there has made the first two pages of its
  plan and stopped on the third (Northwind Kitchen: "Build 6 failed at Route. 2 of 5 pages made."). A website's list (`site/store.ts`) has no note: its line says only that the build failed.

What each line says (every one built from those fields, never invented):

| Kind | Status | Line | Action (opens `homeHref`) |
|---|---|---|---|
| needs | `FAILED` | `Build {n} failed|was stopped[ at {stop.page}].[ {stop.ready} of {stop.total} pages made.]` | Open the build |
| needs | `SPEC_FAILED` | `The plan didn’t finish.` | Open the plan |
| ready | `SPEC_READY` | `The plan is ready to read.` | Read the plan |
| ready | `DRAFTING` and `briefReady` | `The brief is ready to approve.` | Read the brief |
| done | `LIVE`/`STOPPED`, differs from the snapshot | `It is live. Build {n} passed.` | Open the app / the site |
| busy | `BUILDING` | `Build {n} is under way.` | Watch the build |
| busy | `SPECCING` | `The plan is being written.` | Watch the plan |
| busy | `READY` | `The brief is approved. The plan is next.` | Open the plan |
| busy | `LIVE`/`STOPPED` and `changing` | `A change is being made.` | Watch the change |

At most four, most important first (needs, ready, done, busy), the newest `updatedAt` first among equals. With no snapshot on this browser: only needs and ready.

## What the screens write

### 2. The snapshot per project: browser only, no API

`localStorage['studio-home-seen']` = `{ [slug]: { status, build: { id, status } | null, plan: { number, status } | null } }` (zod `snapSchema` in `since.ts`; an entry that is not one is dropped,
anything else under the key reads as "nothing kept"). Written when the person opens a project (`components/studio/frame/workspace-frame.tsx`, on every change of the project it
shows, so that watching a build go live is not news afterwards), when a line's action is used, and, for a project with no entry, when Home first draws it. A project is news when its
status (Live and Stopped counting as one), its last build or its plan differs. `ponytail`: per browser; a server-side "last seen" (`PUT /projects/:slug/seen`) is the upgrade for people on two devices.

### 3. Said once: browser only, Kiln's own

Gather says the first line when Home opens with news, with `say(text, { once: 'since:{slug}:{status}:{build id}:{plan number}' })`: said one time ever in this browser per line, so a build that has
been stopped for days is not said on every visit (`kiln-cinder-said` in localStorage, Kiln's).

### 4. `?ask=` on `/p/:slug`: exists, unchanged (lane B). Nothing new: addressing the composer to a project is state in the page (`ask-about.tsx`).

## Mock-only (test doubles, no real counterpart)

- `_scenario { empty: true }` (alone): `GET /studio/projects` answers `[]`, a new person; `{ empty: false }` puts the projects back (`home-tiles.ts` `setEmpty`, `projects/route.ts`).
- `public/home-demo.html`: the demo launcher (not linked from the product). Signs the browser in, sets the mock through `_scenario` and `_firstread`, sets `studio-home-seen`, opens Home.
- `/dev/first-read` (lane A) is unchanged.

## Fields added to mocks that the real API lacks

- `lastBuild.stop` (above).
- Nothing else: the news is the list and a snapshot.
