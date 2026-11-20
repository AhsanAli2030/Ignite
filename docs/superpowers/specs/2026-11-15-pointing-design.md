# Pointing: show Gather what you mean

Date: 2026-11-15. Branch `abdulrehman/2026-11-15-live-creature`. Builds on `2026-11-15-live-creature-design.md`.

## Intent

The person wants to point Gather at a part of the page and say what to do, and have the agent start with exact context for that thing instead of guessing from words. Their words: "just point it to some part of the page or something to work on then we would have the most accurate and proper context and all the relevant info".

Today a request carries text, up to six images, and the page on screen. Nothing names an element, a section or a component, and no agent is given a picture of what the person sees.

## Decided by the person (2026-11-15)

| Question | Decision |
|---|---|
| What can be pointed at | All three: things inside the running app, pieces of Studio's own screen, and any area by drawing a box |
| How the agent learns what it is | The generator marks every piece of a built app with its plan id; a picture is the backup for boxes and for anything unmarked |
| How to point | Drop Gather on the thing, or use the pointing arrow (an arrow with click sparks) |

Everything below is the design proposed from those three rows.

## Goals

- A request made after pointing names its target exactly, and the agent is handed the piece of the plan behind it.
- Pointing feels physical: what is under the pointer lights up, Gather goes there and points, and stays on it while the work runs.
- A request with no target works exactly as it does today.

## Not in this work

More than one target in a request (the app's notes, below, are the many-in-one; a Studio piece is still one). Pointing at things by voice. Editing the thing in place (resize handles, inline text edits). Picking by keyboard inside the running app (see Open questions).

## Anti-goals

- A target that is wrong but looks exact. When Studio cannot resolve a pick to a piece of the plan, it says "this area" and sends a picture; it never names a piece it is not sure of.
- A request that fails because pointing failed. Every failure falls back to the page, as today.
- Text from the built app being read by the agent as an instruction. It is quoted as data and capped in length.

## What exists (survey of 2026-11-15)

- **Change requests:** `POST /projects/:slug/changes` takes `{ prompt, page?, assets? }` (`studio/api/src/studio/projects.controller.ts:300`, `jobs/jobs.service.ts:296`). `BuildJob` stores `prompt`, `pagePath`, `assets` (`studio/api/prisma/schema/studio.prisma:142`). The page sent is the route pattern (`/orders/[id]`), not the real address, and the query is dropped.
- **Plan edits:** the Plan view already sends `{ prompt, page, section }` to `/spec/edit`; the API reads only `prompt` (`projects.controller.ts:295`).
- **What the change agent sees:** the page's id, title and route, the page list, records, and attached images (`studio/builder/src/pages-run.ts` `changeTask`, 1884). It edits manifest pieces through tools (`set_frontend` by JSON pointer and others), not source files. A website's agent gets the page's source files (`studio/builder/src/site/change-run.ts:313`).
- **The preview:** an iframe on the same host and another port, so another origin (`views/app-view.tsx:269`, `preview.service.ts:16`). A `postMessage` bridge exists and carries only routes: Studio side `components/studio/workspace/bridge.ts`, app side `tools/modctl/runtime/web/studio-bridge.tsx` and the identical `studio/sitekit/src/components/studio-bridge.tsx`. Mock previews speak the same protocol.
- **Marks in built apps:** a website wraps each section in `data-section="<id>"` (`builder/src/site/generate.ts:79`). An app's DOM has no page id; blocks have no ids at all and are keyed by array index (`runtime/web/page.tsx:194`).
- **Studio's own pieces:** map nodes `data-key="node:<id>"`, sections `sec:<node>/<sid>`, records `rec:<id>`, notes `note:<id>` (`map/flowmap.ts`); brief sentences `data-line` and `data-bind` (`brief/brief-doc.tsx:47`); mentions `data-ref`.
- **Screenshots:** `studio/builder/src/shoot.ts` drives a browser, signs in a demo user and takes pictures; served from `GET /studio/jobs/:id/shots/:file`.
- **Gather:** can be picked up and dropped (`studio/web/src/creature/live.ts:388`), has a pointing mood and a point hand pose, but reports nothing on drop and can perch only on elements of Studio's own document.

## Approaches

1. **Marks plus a bridge, picture as backup (chosen).** The generator writes each piece's plan id into the built app's DOM. Pointing reports the marks under the pointer; the API resolves them to the exact piece of the plan. Exact, and cheap per request. Costs a generator change, and projects built before it get element-level pointing only after a rebuild.
2. **Picture and description only.** No marks; the agent works out the piece from the element's text and a cropped picture. Works on every project today, but the agent guesses, and every request pays for a picture. Kept as the fallback inside approach 1.
3. **React source locations.** Read file and line from React's development data. Rejected: React 19 no longer exposes it, and for apps the files are generated from the manifest, which is what the agent edits.

## Design

### The flow

1. **Start.** Pick Gather up, or start pointing: a Point button in the composer, the `.` key when no text field has focus, or "Point at something" in the command menu. A click on Gather keeps the meaning it has today (it says where things stand).
2. **Aim.** What is under the pointer lights up with one outline. On Studio's screen that is the nearest piece with an identity. Over the preview, Studio covers the iframe with a transparent shield so the pointer stays in Studio's document, and sends the position to the app, which draws the outline itself.
3. **Pick.** Letting Gather go, or a click with the pointing arrow, picks what is lit. A drag with the pointing arrow draws a box. Esc leaves without a pick. Dropping Gather where nothing can be picked just moves it, as today.
4. **Say.** Gather glides to the target and points. The target stays lit. The composer gets a chip naming it ("Book online › Confirm button", "Appointments › Table", "This area") in place of the page chip, and takes focus. Removing the chip removes the target.
5. **Send.** The request carries the target. It goes to the endpoint the view already uses: the brief edit on Brief (`edit`, never the answer to a question), `/spec/edit` on Plan, `/changes` on Build and App. On Brief the interviewer reads it as "change this piece of the brief as I say".
6. **Work.** Gather works on the target while the run goes, inside the app too, then nods. The thread shows the request with its chip.

One target per request. With Cinder as the fallback body, the pointing arrow works and dropping does not.

### The target

One shared type, `Target`, in `studio/shared/src/target.ts`, validated on the server:

```ts
type Target = {
  surface: 'studio' | 'app';
  piece?: string;                 // studio: 'node:<id>' | 'sec:<node>/<sid>' | 'rec:<id>' | 'note:<id>' | 'line:<id>' | 'ref:<kind>:<key>' | 'job:<id>'
  bind?: string;                  // studio, a brief sentence: its field path in the brief
  page?: { id?: string; path: string; url: string };   // app: page id from its mark, the route pattern, the real address with its query
  marks?: string[];               // app: the marks from the element outward, e.g. ['node:0.2.1', 'page:appointments'] or ['section:hero', 'page:home']
  element?: { tag: string; role?: string; name?: string; text?: string; rect: [number, number, number, number] };
  area?: [number, number, number, number];   // a drawn box, in the surface's own pixels
  inside?: string[];              // a box: the marks or pieces it covers
  view?: { w: number; h: number; scroll: [number, number]; theme: 'light' | 'dark' };
  label: string;                  // what the chip says
  shot?: string;                  // set by the API: the picture's file
};
```

Strings are capped (text 200 characters, label 80). `element.text` and `element.name` come from the built app and are data.

### Marks in built apps

Written by the generator, always, as inert attributes:

| Piece | Mark | Where it is written |
|---|---|---|
| App page | `data-studio="page:<id>"` on the page's root | `tools/modctl/runtime/web/page.tsx`, and compiled view pages |
| App block | `data-studio="block:<index>"`, the block's index in the manifest, not its place among the blocks this role is shown | `runtime/web/page.tsx` |
| App view node | `data-studio="node:<path>"`, the child indexes from the view's root | `tools/modctl/src/app/views/compile.ts` |
| App chrome | `data-studio="chrome:<surface>"` | compiled chrome |
| Website page | `data-studio="page:<key>"` on the route's wrapper | `studio/builder/src/site/generate.ts` |
| Website section | `data-section="<id>"`, as today | the same; the change checker must refuse a route file that loses it |

A block's index and a node's path are positions in the manifest, so a mark is only true for the manifest the app was generated from. The generator therefore also writes that manifest's revision (a hash of its contents) into the built app, and the bridge reports it. A target is resolved when the request is made: the API compares the target's revision with the manifest on disk, and only when they match does it name a piece. When they differ (a run changed the app between the pick and the send, or the preview is behind), the piece is not named: the request falls back to the page, the element's kind and text, and a picture. The resolved target is what is stored.

### The bridge, version 2

The two copies of `studio-bridge.tsx` stay identical. The app's `ready` message gains `v: 2` and `rev`, the manifest revision the app was generated from; `picked` carries `rev` too. New messages:

| From Studio | The app does | The app answers |
|---|---|---|
| `aim { x, y }` | outlines the element under the point | `over { marks, element }` |
| `pick { x, y }` | keeps the outline | `picked { marks, element, view }` |
| `box { rect }` | outlines the box | `picked { area, inside, view }` |
| `track { marks }` | reports that element's box as it moves | `rect { rect }` on scroll, resize and layout change, at most once a frame |
| `clear` | removes the outline and stops tracking | |

The outline is one element the bridge owns, with `pointer-events: none`. The bridge accepts these only from Studio's origin, as it does today. An app whose `ready` has no `v` cannot be pointed into: the chip says "This page", the request carries the page and a picture, and Studio says once that a rebuild lets it point at parts.

### Resolving a target into context

A resolver in the API (`studio/api/src/studio/target.ts`) turns a target into what the agent is given, written to `<jobDir>/target.json` and passed to the runner as `--target`:

- **App:** the page; the JSON pointer of the block or view node in the manifest and that fragment (for a pick in the chrome, the chrome piece of that surface, which the agent already edits with `set_chrome`); the record it shows and its fields; who may see it; the record's id, read from the real address against the route pattern; the element's kind and text.
- **Website:** the page key, the section id and its file, `src/sections/<pageKey>/<sectionId>.tsx`; the element's kind and text.
- **Studio piece:** the plan page, section or record behind a map key; a brief sentence's field path and text; for a failed run's error card (`job:<id>`, a `data-key` the card gains), the run's kind, where it stopped and its error. A piece whose key is no longer in the plan is not named.
- **Box, or nothing resolved:** the page, the pieces the box covers, and a picture.

The prompts gain one block, "What they pointed at", stating that "this", "it" and "here" mean it: `changeTask` in `pages-run.ts`, `changeContext` in `builder.ts`, `<their_target>` in `site/change-run.ts`, and the spec edit's task. The picture, when there is one, is given as an image.

Two faults found by the survey are fixed here because the target depends on them: the real address is sent for a record page, and a website's page is matched without its query or trailing slash.

### The picture

Taken on the server with `shoot.ts` when the request is made: the real address, the same window size and scroll, cropped to the box or the element with a margin. Only for a box, an unresolved pick, or an app without marks. It is signed in as a demo user of the page's first role, so it can differ from what the person sees when their own data differs; the chip does not claim otherwise. Three seconds at most; if it fails, the request goes without it.

### Gather

Additions to `studio/web/src/creature/live.ts`, behind the same interface:
- a drop reports where it was let go, so the page can turn a drop into a pick;
- `work`, `attend` and `follow` accept a moving box as well as an element, so Gather can stay on something inside the app, fed by the bridge's `rect` messages;
- `point(target)`: go there, turn, extend a hand.

Pointing itself (the pointing arrow, the shield, the outline on Studio's pieces, the chip) lives in the workspace, in one hook, not in the creature, so it works with either body.

### Storage (draft)

```prisma
model BuildJob {
  // …
  target Json?   // the Target as sent, resolved, with its picture's file
}
```

The earlier requests given to a later change include each one's target label. Interview messages carry the target in the request only; storing it there waits until a view shows it.

### States to handle

- The picked piece is gone before sending (a run removed it): the chip says so, and the request falls back to the page.
- The preview is asleep or still starting: pointing into it is off, with the reason.
- The app moves to another page after a pick: the target keeps the page it was picked on.
- The app does not answer an `aim` or `pick` within 400 ms: the pick becomes "This area" with the box under the pointer.
- A pick while a run is under way: allowed, and kept in the composer. Sending follows today's rule (the API refuses a request while a job runs; no queue is added). At send the revision check above decides whether the piece can still be named.
- Reduced motion: no glide, a fade; the outline does not animate.
- Touch: the Point button starts pointing, a tap picks, a drag draws a box.
- Two tabs, an expired session, a dropped connection: as for any request today.

## Order of work

1. **Gather in the product** (step 5a of the creature spec). Dropping to point needs Gather on Home and in the workspace.
2. **Targets and Studio's own pieces.** The shared type, the pointing arrow and the drop on Studio's pieces, the chip, `target` accepted and stored on `/spec/edit` and `/changes`, the resolver for Studio pieces, the prompt block, the two fixes.
3. **Inside the app.** The marks, bridge version 2, the shield and outline, the resolver for marks, Gather staying on the thing while it is worked on.
4. **Boxes and pictures.**
5. **Voice** (creature spec, step 5b), when a text-to-speech key is available.

Each step follows the repo's process and gets its own plan: prototype in `/dev/creature` against the mock preview, approval and UI Contract, the API and schema pass, then the plan. Step 1 is planned from the creature spec, not from this one. Within step 2, Plan and Build come first and Brief last.

## Step 2, server side: Studio's own pieces (design pass of 2026-11-17)

Written from a survey of the API and the builder on 2026-11-17. It is the contract the step 2 plan is written from. Nothing of it is built; the prototype sends `target` and only the mock keeps it.

### What the survey changed

- **An app's plan has no sections.** A plan page is `{ id, surface, path, title, roles, kind, entity, about }`. The sections the map draws inside an app's page come from a sketch of the page's kind (`SKETCH` in `shared/src/map/from-brief.ts`), and `sec:<node>/<sid>` is a position in that sketch. So a pick of an app's section is resolved to its page, plus "the part of this page's sketch that shows <record>", and the agent is told that the plan holds no separate piece for it. A website's section is a real piece (`PlanSection.id`). Real parts of an app's page exist only after it is built (step 3).
- **Some ids are positions.** `note:q-<i>`, the sentences `rule-<i>`, `open-<i>`, `report-<i>`, `notify-<i>`, and any bind path with an index shift when an earlier item goes. A target therefore carries the words the piece showed (`text`), and a position is believed only when the words there still match. When they do not, the words are searched for; when they are not found, the piece is not named.
- **A page's id differs by stage.** On Brief it is the screen's key in kebab case, on Plan and Build the plan page's id. The resolver looks in the plan first, then matches the brief's screen as `from-plan.ts` does.
- **No lookup by key exists on the server**, but the builders that give the pieces their keys (`mapFromBrief`, `mapFromPlan`, `mapFromSite`, `questionNotes`) are pure and shared. The resolver builds the same map the person saw and finds the key in it, so a key means on the server what it meant on screen.
- **A brief edit is stored nowhere** (no job, no message). Its target travels with the request and is not kept.
- Confirmed: `/spec/edit` reads only `prompt` (the Plan view's "About" page and section are dropped today), `/changes` keeps a trailing slash on the page, and a website's page is matched by exact string.

### The request

| Endpoint | Body | Change |
|---|---|---|
| `POST /projects/:slug/spec/edit` | `{ prompt, target? }` | `target` is read. The web turns the Plan view's "About" page or section into a target (`node:<id>`, `sec:<node>/<sid>`) when nothing was pointed at, so `page` and `section` leave the body. |
| `POST /projects/:slug/changes` | `{ prompt, page?, assets?, target? }` | `target` is read. The page loses a trailing slash. |
| `POST /projects/:slug/brief/edits` | `{ text, target? }` | `target` is read and passed to the interviewer. |

`target` is checked with `targetSchema` (`studio/shared/src/target.ts`). One that does not pass is dropped with a warning in the log and the request goes on without it: pointing never fails a request. The mock answers the same way (today it answers 400).

Two fields join `Target`:

```ts
text?: string;    // the words the piece showed when it was picked, at most 200 characters: checked against the plan before a position is believed
found?: boolean;  // set by the API: the piece was found, and the agent was given it
```

### Storage

```prisma
model BuildJob {
  // …
  target Json?   // the Target as sent, with `found`
}
```

One nullable column, no index (it is read with its job, never searched). A job's view returns it, so the thread shows the chip from the server's copy; a target that was not found shows its label quietly, with "not found". The earlier requests handed to a later change gain each one's target label (`history.json`, `{ asked, target? }`).

### The resolver

`studio/api/src/studio/target.ts`: `resolveTarget(project, target): Resolved | null`, called by `editSpec`, `requestChange` and the brief edit before the job is queued.

```ts
type Resolved = {
  label: string;
  kind: 'page' | 'part' | 'section' | 'record' | 'question' | 'sentence' | 'mention' | 'run';
  /** False for a part of an app page's sketch: the plan holds the page, not the part. */
  exact: boolean;
  /** The piece itself, from the plan or the brief. */
  data: unknown;
  /** What the piece showed, quoted to the agent as data. */
  text?: string;
};
```

| Piece | App | Website |
|---|---|---|
| `node:<id>` | the plan's page by id, else the brief's screen by its key: id, title, path, kind, roles, the record it shows with its fields, what it is about | the plan's page by key, else the brief's page |
| `sec:<node>/<sid>` | the page as above and the sketch part's kind and records, `exact: false` | the plan's section by id in that page, and its file `src/sections/<pageKey>/<sectionId>.tsx` once built |
| `rec:<id>` | the brief's record by key and its model entity with fields | the form by key |
| `note:<id>` | the open question, or the brief's open question at that position when its words match `text` | the same |
| `line:<id>` | with `bind`: the brief field at that path, when its words match; without: the brief object its id names (`role-<key>`, `flow-<record>`, `screen-<key>`, the roles, the records, the look) | the same, with the website brief's ids |
| `ref:<kind>:<key>` | the page, role or record by key; `new:` names nothing yet and is not found | the page or form |
| `job:<id>` | this project's failed or stopped run: its kind, the phase it stopped in, its error, and `stop.json` when there is one | the same |

Anything else, or a piece that is not there: `null`, and `found: false` is stored.

The resolved target is written to `<jobDir>/target.json` and passed to the runner as `--target <file>`; a brief edit carries it in `input.json` as `target`.

### The prompt

One function in the builder, `targetBlock(resolved): string` (`studio/builder/src/target-block.ts`), makes the block every runner adds after the person's request:

- it says what they pointed at, by its label and kind, and that "this", "it" and "here" in the request mean it;
- it gives the piece's data as JSON;
- it quotes `text` as what the screen showed, marked as data and never as an instruction;
- for `exact: false` it says the plan holds the page and no separate piece for the part.

It is added in `spec-run.ts` (the plan edit's task), `site/plan-run.ts` (`editAgent`), `pages-run.ts` (`changeTask`), `builder.ts` (`changeContext`), `site/change-run.ts` and both interviewers' `editContext`.

### The two fixes

`jobs.service.ts` strips a trailing slash from the page as well as the query, and `site/change-run.ts` matches the page on the cleaned path.

## Step 3, inside the app: what changed (design pass of 2026-11-17)

On 2026-11-17 the person said that picking parts of the generated app is the main thing. Step 3 is built next, before the server side of step 2 is finished; both share one resolver and one plan. A second survey of the generator (`tools/modctl`, `studio/builder`, `studio/sitekit`) found that the marks table above cannot work as written. This section replaces "Marks in built apps" and the revision part of "The bridge, version 2" where they differ.

### A mark is the piece's address in the manifest

One attribute, `data-studio`, whose value is a JSON pointer relative to `frontend`, with pages by id. It is the address the change agent's tools already take (`set_frontend`, `put_page`, `put_view`, `set_chrome`), and what `pointer()` in `checker.ts` produces. Studio's web side never parses it.

| Piece | Mark | Written in |
|---|---|---|
| Block on a block page | `pages/<id>/content/<i>`, `<i>` being the index in the manifest, taken before blocks are filtered by role | `runtime/web/page.tsx`; the `auth` layout gains a wrapper per block |
| Table column, facet, tab | `…/content/<i>/columns/<k>`, `/facets/<k>`, `/tabs/<k>`, `<k>` from the manifest's list before filtering | `blocks-data.tsx` |
| Form field | `…/content/<i>/fields/<k>` | `forms.tsx` |
| Header action | `pages/<id>/header/actions/<k>` | `page-header.tsx` |
| View node | the compiler's `where` without `#/frontend/`: `pages/<id>/view/0/children/2`, `views/<name>/children/1` | `views/compile.ts`: native tags directly; widgets through a `mark` prop on `ElBase` and `part('root')` |
| Compiled chrome | `surfaces/<s>/chrome/header/0` and so on | `compile.ts` |
| Kit chrome | `navbar`, `menus/<m>`, `footer` | `layouts.tsx` |
| Website section | `data-section="<id>"`, as today | `site/generate.ts` |

There is no page mark: view pages and website routes have no root element. The page comes from the address the bridge reports, matched on the server with `pageAtPath`, which gains named groups so the record's key is read from it too (the key may be a unique field other than the id).

Pieces that are not marked, and what a pick on them means:

- Text, `use`, `each` without a tag, `block` without a class: no element of their own. The pick lands on the nearest marked ancestor.
- Menus, dialogs and select lists render in a portal, outside every mark. The pick carries the page and the element (role, name, text) with no marks. The resolver names the page and quotes the element; `exact` is false.
- A row action whose definition lives in the workflow, a stats tile whose label lives in `labels/states`: the mark is the block; the resolver adds the workflow or label the element's text matches.
- A website has nothing smaller than a section. A pick inside one names the section, its file `src/sections/<page>/<id>.tsx`, and the element.

### The revision

A hash of the manifest parsed and written again as JSON (not of the file's bytes), emitted into `web/src/app-gen/spec.ts` and rendered as `data-studio-rev` on the app's root; a website writes the hash of its plan the same way. The bridge reads it from the DOM for every `over` and `picked`, so the two copies of the bridge stay identical and a hot reload is seen without a new `ready`.

### The bridge

The prototype of 2026-11-17 settled the messages. This table replaces the one in "The bridge, version 2" (`box` comes with step 4). Every message carries `source` (`'studio'` or `'studio-app'`) and `type`; where Studio sends `n`, the answer repeats it, and a late answer is dropped. Pixels are the frame's own.

| From | Message | Fields | Answer |
|---|---|---|---|
| Studio | `hello` | | `ready` |
| Studio | `navigate` | `path` | `route` |
| Studio | `refresh` | | `ready` |
| Studio | `aim` | `n`, `x?`, `y?`; with no point: where the app's pointer last was, if it is still inside | `over` |
| Studio | `pick` | `n`, `x?`, `y?`; with no point: the part now lit | `picked` |
| Studio | `step` | `n`, `dir` (±1), `fresh?` | `over`, with `wrapped` at the end of the page |
| Studio | `widen` | `n`, `dir` (+1 to the parent, −1 back) | `over`; the page is `element: null`, `marks: []` |
| Studio | `track` | `marks`, `at?` (a point, for a part with no mark) | `rect` |
| Studio | `scroll` | `x`, `y`, `dx`, `dy`, `fling?` (`[vx, vy]`, px/ms) | |
| Studio | `reveal` | | `rect` follows |
| Studio | `clear` | `keep?` (true drops only the aimed outline) | |
| App | `ready` | `path`, `v: 2` | |
| App | `route` | `path` | |
| App | `over` | `n`, `marks`, `element` (`{ tag, role?, name?, text?, rect }` or null), `within?` (the marked part it sits in), `rev?`, `clear?`, `wrapped?`, `outside?` | |
| App | `picked` | `n`, `marks`, `element`, `within?`, `rev?`, `view`, `clear?` | |
| App | `rect` | `rect` or null, `aimed`, `gone`, `clear?`; at most once a frame, on change | |
| App | `key` | `key: '.'`, `at?`; `.` pressed inside the app, outside a field | |

- `scroll` exists because the shield swallows the wheel and the finger. A touch drag scrolls, a tap picks, a flick hands its speed to the app.
- `clear` is `[[x, px], …]`: at points along the part's top edge, how far up nothing has text of its own and nothing is a control. Gather stands on a part only inside that room, with the fit it already has, and points from home when there is none. It never covers the app's text or controls.
- `rev` is read from `data-studio-rev` at each `over` and `picked`.
- The app outlines a section by measuring the children of its `display: contents` wrapper.
- An app that is silent for 3.5 s after its frame loads is taken as built before the link.

While a change runs on a picked part, the part keeps its outline in the app (no tint) until the run ends, fails or is stopped, and Gather works at it when there is room.

### In Studio

While aiming, the outline carries a name tag ("Table · Appointments"), so the person sees what a click will pick. `↑` widens to the parent mark and `↓` narrows; the top of the chain is the page. The chip names the page and the piece. All of it lives in `use-pointing.ts`.

### One more check on a website change

`checkFile` refuses a route file that drops a section id the plan has, so a change cannot remove the marks.

## Comment mode in the app (design pass of 2026-11-17, after the first prototype was refused)

The person's words: "we want a dragging functionality that we can drag at any of the elements freely and we are not limiting user and we could also have intuitive container selection just like we have in the claude artifact canvas where we can comment by selecting any elements." Asked what dragging means, they chose: **drag a box to select**, and **drag Gather onto anything**. This replaces the single pick, the fixed list of pickable parts and the chip for an app pick. Studio's own pieces keep their chip.

### The flow

Hover, click, write the note where the element is, add more, send them together.

- **Any element.** While aiming, whatever element has a box under the pointer lights up (a paragraph, a cell, a number, an icon, a plain container) with the name tag ("Cell · 07700 900142", "Text · 312 patients", "Container"). An element with no box is skipped. An icon (an `svg`) is one piece.
- **Containers.** `↑` is the parent element, `↓` back the way it came. Every real ancestor is a step, except one whose box equals its child's (within 2 px), so each step is visibly bigger; the top is the page.
- **The note is written at the element.** A click or Enter selects it and opens a popover (`workspace/note-popover.tsx`, drawn in Studio's document; the app draws only outlines) beside the selection, inside the frame's visible area, never over it: right, left, below, above; in the frame's corner where none fits (the whole page is the selection). It grows out of the selection on a spring (from the tip of its tail, which points at the selection; interruptible; none by a key or with reduced motion). In it: a head with the number the note will have and what it is about, and under it the crumbs (page › each ancestor › element, each a container to move to; quiet, and still reached by the keyboard); the words, which are the hero (no box round them; they grow up to eight lines, then scroll; the count shows from 800 of 1000); one main button, Add note (↵); Send now (⌘/Ctrl+↵) adds the note and sends everything at once; Cancel (Esc) is quiet, and an added note being changed keeps Delete. The key hints are small and not shown to a finger. Another click while it is open moves the note to that element and keeps its words. On a phone it is a sheet above the keyboard, and the app brings the selection above it.
- **Several notes, one request.** An added note leaves a numbered pin (ring and number, drawn by the app, following scroll and resize). Aiming stays on. The composer lists the notes as numbered chips (the tip shows the words; × removes; a press reopens the popover to change or delete). Send sends the composer's own words, if any, and every note as one request. While the change runs the pins stay; they clear when it ends, fails or is stopped. A send that does not go gives every note back. Words typed in a popover when aiming ends are kept as a note.
- **Drag a box.** A press that moves more than 4 px draws a box (Studio draws the band: the pointer is Studio's while aiming). On release the app answers with the outermost elements wholly inside it, draws them with a light outline and the area with a ring, and the popover opens at the box ("Area · 3 elements"). A touch drag scrolls and a tap picks; a hold of 350 ms then a drag draws the box. An app that cannot answer gives the area by its box alone ("Area").
- **Gather in the note.** The head has a seat for it: a ledge on its floor, inside the card (so it never covers the app or the selection), where it stands at its smallest size (`data-cinder-small`). When the note opens it comes to the seat (hopping from where it was let go, if the hand dropped it on the element), listens (`listening`) and its eyes are on the cursor (`attend` on a field looks where the cursor is); it nods once when the person stops for a moment after writing some words, and does nothing on a key. Add note: it reacts, and an ember (drawn by Studio, springs, over the frame) goes from its hand to where the pin will be (the app holds the pin back and says where its number goes; failing that, the corner of the part), and the pin pops in as it lands; it says "Noted". Reduced motion: no ember, the pin fades in. Cancel, Esc or Delete: it goes home. Send now: it reacts, then goes to work. A note opened from its chip takes the seat again. With Cinder as the body the seat works the same; with no character on the page the seat is not drawn and the head closes up. During a run it works at the first pinned part with the clear-room rule.
- **States.** A note whose element is gone (pin gone, the chip says so, its words still go); the app on another page (pins only on their own page, chips name the page); an app with no version or no answer; asleep, starting or not answering (the line over the frame); reduced motion (no scale, no fade of the rings); phone width; light and dark; the mock website; keyboard only (`.`, Tab through marked parts and controls, `↑` `↓`, Enter, Esc, Esc).

### Names

One name for a thing, used by the name tag, a note's chip, the thread's list of notes, the popover and the screen reader: **what it is, then what it holds** ("Cell · 07700 900142", "Text · 14", "Group · Booked 14", "Section · Next up"). What it is is a plain word from its role and tag (Button, Link, Field, Image, Heading, Text, Row, Cell, Column, Table, List, Item, Menu, Form, Section, Nav); a div or a span with tags inside it and no role is a Group, never "Container" or "Content". Text is words and nothing else. What it holds is its accessible name, else the one heading inside it, else its first words (the app says it, up to 80 characters), which Studio cuts on a word at about 32. A chip shows the cut name; its tip has the whole name and the note's words.

The way down in the popover is the page, then only the ancestors worth a step: not one that holds the whole page (the main landmark, or a role-less group that is a direct child of the body), not a wrapper whose name is its child's or its parent's, not anything named as its child is. The element and the level picked are always there. At most four crumbs, on one line (each is the kind and a short name; its tip has the whole one); past four, the middle is one "…" that opens the rest as a menu.

A pin's number sits on the corner of its ring where it covers no text and no control, top left first, then the others, then outside the left edge, chosen when the pin appears and again once it has stood still.

### What a note carries

The `Target` as before (`page`, `marks`, `element`, `view`, `rev`, `label`), with `element.path`: the child index at each step from the nearest marked ancestor (or the body) down to the element; for a box, `area` (frame pixels), `inside` (the marks of what lies wholly in it) and `element`: the element it is measured from (its first caught element, else the one at its centre). The request is `{ prompt, page?, assets?, target?, notes?: { text, target }[] }`: `prompt` is the composer's own words and may be empty when there are notes. Caps: 12 notes, 1000 characters of words each, 32 path steps, plus the existing caps. An address finds its element again by marks and path and says it is still the one by its tag and the start of its words, because a path is only a position.

### The bridge, version 3

This table replaces the one in "The bridge" above where they differ; the rest stands. Only the prototype's mock previews speak it: the two copies of `studio-bridge.tsx` (modctl's runtime, sitekit) must, before a real app can be pointed into again (a version 2 app is "the page" until they do).

| From | Message | Fields | Change |
|---|---|---|---|
| App | `ready` | `v: 3` | was 2 |
| Studio | `aim`, `pick` | as before | any element, not the marked parts and controls |
| Studio | `box` | `n`, `x`, `y`, `w`, `h` (frame px) | new; answered by `picked` with `area`, `inside`, `count` and the element it is measured from |
| Studio | `widen` | `n`, `dir` or `to` (a level; the chain's length is the page) | `to` is new; answered by `over` with `chain` and `level` |
| Studio | `step` | as before | steps through marked parts and controls |
| Studio | `track` | `marks`, `path`, `tag?`, `text?`, `off?` | finds a selection again after a reload; `off`: the box in its element |
| Studio | `notes` | `list: { id, n, marks, path, tag?, text?, off? }[]`, `work?` | new: the pins to draw on this page, and the note being worked on |
| Studio | `reveal` | `note?`, `pad?` | `pad`: bring it above this much covered at the bottom (a phone's sheet) |
| App | `over`, `picked` | adds `path`, `chain`, `level` (`chain`: the element and its ancestors as `{ tag, role?, name? }`); a box adds `area`, `inside`, `count`; `within` is gone | |
| App | `noted` | `gone: id[]`, `work?: { id, rect, clear? }` | new: the notes not found, and the box (and clear room) of the one being worked on |

## UI Contract: pointing
UI approved: 2026-11-18

The person tried the prototype on the mock and wrote: "it is much better and we need to now continue deveop it" (after "I like the comment mode"). Read as approval of what the sections "Step 2", "Step 3" and "Comment mode in the app" describe, as built at `d0e2849f`. What they asked for on the way is part of it: any element can be selected, a box can be dragged, Gather can be dropped on anything, the note is written at the element, the pointing icon and cursor are an arrow with click sparks, and Gather sits in the note and listens.

| Screen | Route | Key components |
|---|---|---|
| Workspace, every view: point at one of Studio's own pieces | `/p/[slug]` | `workspace/use-pointing.ts` (the one hook), `workspace/pointing.css`, `workspace/pointing-hint.tsx`, `kiln/composer.tsx` (`ComposerPoint`, the Point button, the target chip), `frame/command-menu.tsx` ("Point at something"), `frame/workspace-frame.tsx` (the target rides with what is sent) |
| App view: comment mode in the running app | `/p/[slug]`, App tab | `workspace/note-popover.tsx`, `workspace/point-app.ts`, `workspace/bridge.ts` (Studio's side of the link), `workspace/ember.ts`, `views/app-view.tsx`, the app's side of the link (`studio-bridge.tsx` in a built app; `lib/mock/studio/preview-bridge.ts` in the mock) |
| Thread: what was asked, with what it is about | `/p/[slug]` | `kiln/msg.tsx` (the chip, the numbered list of notes), `thread/change.tsx`, `thread/plan.tsx`, `thread/build.tsx`, `thread/interview.tsx`, `kiln/error-card.tsx` (`piece`) |
| The character | every screen it is on | `creature/live.ts` (`point`, `onDrop`, `clearance`, the seat), `hooks/character.ts` |

### Data contracts

`Target`, `Note`, `targetSchema`, `notesSchema` are in `studio/shared/src/target.ts`. A target or a note that does not pass its schema is dropped with a warning in the log, and the request goes on: pointing never fails a request.

| Screen | Endpoint the real API must satisfy | Body | Answer |
|---|---|---|---|
| Plan | `POST /projects/:slug/spec/edit` | `{ prompt, target? }` | the job, with `target` (and its `found`) |
| Build, App | `POST /projects/:slug/changes` | `{ prompt, page?, assets?, target?, notes? }`; `prompt` may be empty when there are notes | the job, with `target` and `notes` (each note's target with its `found`) |
| Brief | `POST /projects/:slug/brief/edits` (a stream) | `{ text, target? }` | the stream as today |
| Thread | the job views the thread already reads | | each job carries `target?` and `notes?` |

The app's side of the link must speak version 3 as in "The bridge" and "The bridge, version 3", and a built app must carry the marks of "A mark is the piece's address in the manifest" and `data-studio-rev`.

## A container holds pieces (2026-11-18, from the first real use)

The person used comment mode on the real server for the first time on 2026-11-18. Job 9 of GlowDesk: they picked the page's outer wrapper ("Group · The menu Treatments Every…") and wrote "improve the ui of the page". The wrapper has no mark of its own and sits outside every mark, so the agent was given the page and the wrapper's words only, under the reason "a menu, a dialog or a list the page opens", which was not true. A container is the most natural thing to pick for "this whole part", and it is exactly what the agent then knows least about.

- **The app says what a container holds.** `studio-point.ts` (three copies): for a pick whose element has no mark of its own, `picked` also carries `inside`: the marks of the outermost marked elements under it (an element whose mark is found is not looked into), in document order, at most 24. The same for each caught element of a dragged box that has no mark of its own, so a box round an unmarked wrapper of marked tiles names the tiles.
- **Studio passes it on.** `bridge.ts` reads `inside` for every `picked`, not only for a box; `point-app.ts` puts it on the target.
- **The server resolves it.** `target-app.ts`: an element pick with no marks of its own and a non-empty `inside` resolves like a box: the page, `parts` (each address found with its piece, under the shared size budget), `exact: false`, and a fixed reason: "This part holds the plan pieces listed; it is not one itself." An element pick with neither marks nor `inside` keeps the menu or dialog reason only when the element's role is a menu, a dialog, a listbox, an option or a menu item; otherwise: "This part is not a piece of the plan: only the page and the element's words are known."
- **Only shown parts are named (2026-11-20).** `inside` lists a marked part only while it is drawn: a box with both a width and a height, and not `display: none` or `visibility: hidden` (a mobile menu kept in the page is not named). The same test holds in a pick and in a box; in a box a part must also lie wholly inside the drawn area, and a marked element caught directly counts only when shown. Never more than 24 for a pick, nor more than 48 for a box (each caught element's walk stops at 24, and the box's list is cut at 48), in document order, outermost first (a part left out does not use a slot). The pieces of one request, the target and every note together, come to at most 32000 characters of JSON; a piece that does not fit is named and left out, with a note that says why: "The piece is large" when it is over its own target's 8000, "This piece did not fit" when the request's other pieces used the budget first. A part inside the piece that is sent goes as its address only (the piece holds it). A wrapper picked on another revision of the app says the app changed, not that it is no piece.
- Checked on the real server, not only on the mock: the same pick as job 9 hands the agent the pieces of the Treatments page.

## Open questions

- **Marks in a deployed app.** They are written always, which also puts plan ids in a published app's markup. They could be written only for previews.

## Verification

- Prototype and product driven in a browser with Playwright, recorded as frames: drop to pick, pointing-arrow pick, box, Esc, the chip, Gather on a moving thing inside the preview, an app without marks, an app that does not answer.
- For each kind of target, the job's `target.json` and the agent's first message are read to confirm the piece named is the piece picked.
- One real change per kind against a real build: an app element, a website section, a map piece, a box.
