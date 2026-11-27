# One canvas: Ahsan's theater replaces our map

> **2026-11-27:** the motion, the poster, the scene grammar, the role cards, Approve → Build and the app Ready card are now set by `2026-11-27-studio-motion-and-variety-design.md` §3 (UI Contract); where this note differs, that one wins.

Date: 2026-11-23. Branch: `abdulrehman/2026-11-23-one-canvas`, cut from the brief-to-build line at `8b22aab1`
(`2026-11-23-brief-to-build-design.md` is what it builds on).

## 1. What the person asked for

Their words: "we would be using the canvas that is from Ahsan's branch that is very very animated and show workflows and
how animations happens between things. we would take that from there into ours. and replace our canvas. but we would do
that very very clearly and efficiently." Then, asked where: "Both views, one canvas ... we would want to make the
workflows as we are in the interview. we want colors in the workflow diagram and in the canvas and make it more color
oriented with bigger bolder titles and proper headings. for the database table we would also show those at some point
we need to see that." Then, after seeing his theater replay a real build: "we want the workflows to feel like the same we
have in the theater and just add colors for different roles (like we have in the swimlane diagrams)"; "the color should
be not very saturated and they should have different saturation based on the role"; "make a bit more saturated one and
like the first one"; "i like now go ahead".

So:

1. **One canvas for both views.** His theater (one React Flow world with a camera that flies between regions: the data
   model, the workflows, the look, the demo data, the site map that becomes the wall of pages, the launch) is the canvas
   of the Brief view and of the Build view. Our flow map engine (`components/studio/map/flowmap.ts`) leaves both views
   for apps.
2. **It is drawn while the interview runs.** Tables and workflows draw in as the interview writes them (the skeleton
   compiles in the browser in under a millisecond), the look and the demo rows when the `LOOK` job lands, the screens
   per kind of person. After Approve the same world carries on: the site map lands, the pages are written live.
3. **Workflows as in his theater**, with a colour per role.
4. **More colour, bigger and bolder titles, proper headings.**
5. **The database tables are shown.**
6. **The workflows lead.** Their words: "when we are in the interviews, we are basically deciding the workflows and how
   the functionality needs to work in the generating application so we would want to show the workflows being modified
   [and] built, then we will move to the data models, etc and other things and we want as much animations as possible."

## 2. The role colours (approved by the person on the running spike)

One colour per role, the same everywhere the role appears: a move a role makes in a workflow (its line and its label's
border), the role's chips, its lane or area on the site map, its pages, its demo people. The roles take the colours in
the Brief's own order of roles, so a role keeps its colour for the life of the project.

| Role (in the Brief's order) | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Hue | 262 (violet) | 165 (green) | 30 (amber) | 335 (rose) | 205 (blue) | 90 (olive) |
| Saturation | 64% | 50% | 38% | 56% | 44% | 32% |

- Line: `hsl(h s 52%)`. Chip: ground `hsl(h s 90%)`, words `hsl(h min(60, s + 10)% 28%)`.
- Dark mode (my call, to be checked by eye): line `hsl(h s 62%)`, chip ground `hsl(h s 22%)`, words `hsl(h s 85%)`.
- A seventh role takes the first colour again. These are tokens in the Kiln theme (`--role-1` ... `--role-6`, with
  their chip pairs), not literals in components.
- The live spike (`CodeCraftStarter-theater-spike`, his branch with the colours added) is the reference:
  `studio/web/src/components/studio/spec/workflow-model.ts` `roleTone`, `roleChip`.

## 3. Decisions taken here (mine, the person's to overturn)

1. **Redrawn in Kiln, not copied.** His theater is in our tree (`components/studio/theater/*`, `lib/studio/theater/*`,
   parked in the `exclude` of `studio/web/tsconfig.json`), drawn with components our tree deleted (shadcn `ui/*`,
   `primitives`, his drawn avatar) and nine renderers that are only on his branch (`erd-live`, `workflow-live`,
   `seed-view`, `look-view`, `build-stage`, `run-stage`, the avatar). They come from `git show 5daa526c:<path>` and are
   redrawn with Kiln's components, tokens and type. His logic (layout, director, schedule, clock, timeline, milestones,
   agents, fold) is kept as it is.
2. **Headings.** Kiln's sans, weight 700: a region's heading 48 px, a card's title (a table, a workflow, an area) 28 px,
   its line under it 15 px. His serif display face is not used.
3. **Motion: his, on the canvas only.** The person asked for "very very animated": the canvas keeps his motion (strokes
   draw, titles type, rows rise, counters count, the look washes in, the camera flies, a token walks each workflow). This
   replaces, on the canvas only, the earlier rule that heat is the only slow motion. Everything outside the canvas keeps
   Kiln's durations. Reduced motion: end states, camera cuts with a short crossfade, counters jump.
4. **One character.** His drawn avatar is not used. Gather or Bisque (the person's chosen character) stays the one
   character, sitting on the canvas's pieces as it does on today's map (`data-cinder-perch`). The agents rail shows
   each agent with a Kiln icon. No model name is shown anywhere ("Sonnet 5.5" in his rail becomes what the agent does,
   with his honest "no AI" for the generator).
5. **Simple and Technical.** Simple: a table shows its fields in words (`owner → Owner`), no `id`, no types. Technical:
   columns and types, as his table card does. The rest of the canvas is the same in both.
6. **Where his HUD goes.** The scene rail (Workflows, Data model, Look, Demo data, Site map, Pages, Launch) is the Build
   view's head, in place of today's counts. The now-line is the thread's job (our thread already says what is
   happening); it is not drawn on the canvas. The agents rail is a fold at the canvas's right edge (open from 1280 px,
   a button below that). Skip, Follow, Overview and Watch the build sit at the canvas's foot, as his controls do.
7. **The Brief view during the interview** is a performance of what each turn decided, workflows first (1.6). The first
   whole write of the skeleton (turn one: the workflows, the tables and the screens arrive together) is played in order:
   the workflows draw (states appear along the happy path, moves draw, a token walks it), then the data model (tables
   draw in and link up), then the screens per role; the look and the demo rows when the `LOOK` job lands. Every later
   turn plays its change: the camera flies to the workflow (or table, or screen) the answer changed, an added state or
   move draws in, a removed one leaves, a move whose roles changed takes its new colour, a renamed state retypes, and the
   token walks the new happy path. Then the camera returns to fit what exists (fit the canvas by default: scaled to fit, centred, re-fitted on change). It keeps what the Brief view does today, on the new canvas: lighting both ways
   between the brief's sentences and the canvas's pieces (`data-key`), a press on a piece opens its sentence, an
   answer's preview as ghost pieces (dashed; what is real does not move), the open questions' notes beside their piece,
   read-only once approved.
   *Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (for apps the Brief canvas plays the interview film: the app, its modules, its roles, then each module's workflows; the data model, look, demo rows and screens are prepared but not drawn).*
8. **The Build view** runs his director, clock and live events, starting from the world the Brief view drew (nothing is
   drawn again from blank at Approve: the brief-to-build rule stands). The Ready and Stopped panels are our Build view's
   own end states; his `ReadyBody` and `Stopped` are not ported. "Watch the build" replays a finished run (his `watch`
   mode) on the Build view.
9. **The page zoom stays.** A press on a page card opens our page zoom (`plan-page-zoom.tsx`), started from the card's
   box on the canvas.
10. **Region order: workflows first.** The world's first row is Workflows, Data model, Look, Demo data (his has the data
    model first), and his Build performance plays the workflows before the data model too.
    *Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (row one is the film's App, Modules and Roles, then Workflows, Database, Demo data, Look; after Approve the Build plays the database, the demo data and the look, in that order).*
11. **The site map is lanes per role.** His areas (one per surface, which is one per role or the public site) take their
    role's colour on their head and border: the swimlanes the person referred to. Before Approve, the Brief's screens
    are drawn in the same areas, by the roles each screen is for.
    *Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (before Approve an app's screens are not drawn; the site map and its lanes arrive in the Build, at its Site map scene).*
12. **Not in this piece:** websites (their Brief and Build views keep today's map; his site theater is a later piece),
    Home's tile pictures (they keep today's drawing), his build card, Brief sheet and home composer.

## 4. How it is built

Three lanes, in a worktree of their own (`CodeCraftStarter-canvas`; the person's test Studio runs from
`CodeCraftStarter-ahsan` and must not be rebuilt under them):

- **C1, the canvas** (first, alone): the world and its nodes redrawn in Kiln and type-checked (out of the `exclude`),
  the role colour tokens, the headings, a canvas that renders a static world from a `SpecState` and a Brief, with its
  camera fitting the pane. A dev page (`/dev/canvas`) shows it on the mock's Harbour and on a real run's events.
- **C2, the Brief view** (after C1): the canvas during the interview (7), with the checks of `brief-view.spec.ts` and the
  other Brief specs rewritten to hold it.
- **C3, the Build view** (after C1, beside C2): the director and the live run on the Build view (6, 8, 9), the mock
  emitting the events the theater reads (the real event types are listed in the brief-to-build design, 7.5 and lane R's
  table), with `build-plan`, `build-view`, `build-zoom` and the character's checks rewritten.

Then the whole suite, a real build watched end to end, and the person's look on the test Studio.

## 5. Checks before it lands

- Typecheck and unit tests of every package; the world's layout and the role colours unit-tested.
- The browser suite whole (`desktop` on a production build; `creature` and the motion gates on a quiet machine).
- The canvas looked at, in screenshots read by eye: the Brief view at the start, mid interview, with the look, approved;
  the Build view at Approve, mid run, live, stopped, failed, replayed; light and dark; 1440, 1100 and 390 wide; reduced
  motion; Simple and Technical.
- One real interview and build on the test Studio.

## 6. As built so far (2026-11-24)

| Lane | Commit | What |
|---|---|---|
| C1, the canvas | `05880cf4` | `components/studio/theater/canvas.tsx` (its contract in the head comment: `input`, `reveal`, `t`, `camera`, `follow`, `live`, arrive/change/leave by itself), his nodes and HUD redrawn in Kiln, `lib/studio/theater/roles.ts` and `--role-1..6` tokens (light and dark), headings 48/28/15 px weight 700, Simple field words, the world's first row Workflows, Data model, Look, Demo data, the site map from the Brief's screens before Approve, `/dev/canvas` with the mock's Harbour and a real run's events (`lib/mock/studio/pawtrim-run.json`) |
| C2, the Brief view | `e37be291` | `views/brief-canvas.tsx` and `lib/studio/brief/stage.ts`: the first write played as acts (each workflow close: states along the happy path, moves, the token; then the tables and their links; then the site map; then fit), every later turn one act per changed workflow, then tables, then pages; the look as its own act; previews dashed, notes on pieces, lighting both ways, a `stack` layout for tall panes, kebab page ids; the mock's opening is a first write and three answers change a workflow |
| C3, the Build view | `25c4636c` | `views/build-canvas.tsx` and `lib/studio/theater/from-brief.ts`: his director fed from the turn's plan and builds, workflows first (rail, queue, intro camera), the first frame at Approve is the Brief's world and only what the plan brings is played, a replay plays it all; the scene rail is the head, Skip/Follow/Overview/Watch the build at the foot, the agents fold at the right; page zoom from a card in Simple, the piece's file in Technical; one shared event stream per job; the mock's one run emits the theater's events |
| Merge | `c486a336`, `d385375b` | both views on one canvas; the scene rail's count class kept off Kiln's |

Decisions taken in the lanes (the person's to overturn): a table in Simple lists every field in words, in Technical every column with its type (his card showed only keys); the canvas accent is Kiln's ember until the look washes in; a role neither the Brief nor the Spec knows is grey; region headings always show; a person's Stop is not shown as a failure on the rail; the planner's live draft is not drawn over the Brief's world (replays and Briefs without a skeleton keep it); a preview of an answer is drawn dashed over the real world with nothing moving; in a pane taller than wide the regions stack; Brief page ids are kebab so cards keep their place at Approve.

Seen on real data and being fixed (lane C4): at rest the whole world is fitted at about 0.2 (unreadable), the character covers tables, the Build head's rail is cut off, the foot's controls crowd; 10 `creature` checks fail; the `motion` project was not run on the canvas; space left under the site map; the look card's "Not yet"; the interview's wait rail says nothing of a workflow change; a person's Stop shown as failed among the agents.
