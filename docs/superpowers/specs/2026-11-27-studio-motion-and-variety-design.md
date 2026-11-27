# Studio: one smooth flow for apps and websites, and generators that choose the right elements and look different

Date: 2026-11-27. Branch `ahsan/2026-11-24-studio-canvas` (main checkout, uncommitted). Plan:
`~/.claude/plans/i-wanted-you-to-twinkly-cook-of-d07c601d-c1af-434a-acf2-7e8a055ee95c.md`.
Extends (and where they differ, overrides for what it names): `2026-11-24-plan-mode-interview-and-film-design.md`,
`2026-11-26-websites-plan-mode-and-film-design.md`, `2026-11-23-one-canvas-design.md`, `2026-11-21-studio-build-theater-design.md`.

## 1. What the person asked for

Ahsan (2026-11-27), two things in order:
1. Walk the whole flow for an app and for a website (typing the idea on Home, Start, entering the project, how Studio's words
   appear in the chat, the canvas film, Approve, the build film, Ready), find what is wrong with the animations and the rest and
   fix it, then make all of it smooth and professional: the intro the same for every project with only the words changing,
   motion that reads as "AI is making this", roles that look right on the canvas and in the chat. Test and verify it.
2. The generators use the right kit elements for what was asked, and generated apps and websites look different from each other
   (not one kind of layout): generate several, measure, improve the prompts in rounds.

## 2. What the audit found (baseline, 2026-11-27, mock Harbour at 1440 px)

- Home → project: the view transition held Home's frozen picture while the route and its data loaded; the workspace then drew
  without the project, so the thread head popped in and the per-turn interview drew before plan mode replaced it.
- The interview film's first seconds: the poster sat at the bottom edge of the canvas, its band showing, for about 12 s before
  the camera framed it (the camera aimed at the scene's region before its card had a size).
- At rest after the answers, the camera framed the workflow lane with its head cut by the canvas head and its right side off the
  canvas.
- Approve: the Brief canvas stayed for ~2 s, then the Build canvas came in with the database card at the bottom edge for seconds.
- Chat: the dock appeared and vanished with `display:none` (the thread jumped); the question box remounted between "being
  written" and the card; questions changed with a hard cut; words rose by animating `top` with a blur each.
- The full list of code findings is in the plan's Context.

## 3. UI Contract (approved with the plan)

### 3.1 Motion vocabulary (`studio/web/src/app/globals.css`, beside Kiln's tokens)

| Token | Value | For |
|---|---|---|
| `--film-enter` | 560ms | a film piece arriving (cards rise and fade) |
| `--film-enter-sm` | 380ms | a small part arriving (chips, a fact, a badge) |
| `--film-move` | 640ms | something moving on screen (a card resizing, a node moving) |
| `--film-wash` | 1200ms | a colour wash (the app's or the site's look landing, an accent) |
| `--film-draw` | 760ms | a line drawing itself |
| `--film-stagger` | 70ms | between siblings arriving together |
| `--film-word` | 32ms | between words of a line being written (chat and canvas alike) |
| `--ease-film` | `cubic-bezier(.2, .8, .2, 1)` | film entrances (a smooth ease-out) |
| `--ease-quiet` | = `--ease-film` | (the canvas's old name, kept as an alias) |

UI chrome keeps Kiln's tokens (`--dur-*`, `--ease-out`, `--ease-in-out`, `--ease-drawer`, `--ease-cool`). Entrances ease out, moves
ease in and out, colour cools with `--ease-cool`; nothing eases in. Only `transform`, `opacity` (and colour, for cooling) animate;
no `top`, `width`, `height`, `max-width`, `padding`, `font-size` or `flex-grow`. Blur only on a few small things at once (the newest
words), never on a whole pane or panel. Reduced motion (the OS setting or `?motion=reduce`, one switch:
`lib/studio/theater/use-reduced-motion.ts` `reducedMotion()`): no movement, opacity and colour only, the end state at once.

### 3.2 Words being written ("fresh ink", `components/kiln/typed.tsx`)

- One pace everywhere: a word every `--film-word` (32 ms); a long backlog catches up (at most ~80 words behind).
- A word arrives by rising 0.3em and fading in over 360 ms (`--ease-film`), with a 2 px blur that clears; it arrives warm (the
  heat colour, `--ember-text`) and cools to its ink over `--dur-cool` (1600 ms, `--ease-cool`): the line being written glows at
  its newest words and settles behind them. The caret (Kiln's ember caret) follows the last word while the line is written.
- The spaces sit between the word spans (each word is an inline-block of its own), so lines wrap as plain text does.
- A line seen before (this tab), or any line under reduced motion, appears whole and cool.
- Used by: the chat's `StudioLine` (read-back, recaps, the ready line), `Streamed` (build and plan threads), the canvas's `Words`
  (the app's and the site's one-liner, the person's idea).

### 3.3 The chat

- **Entering from Home:** the project is in the cache before the page changes (created project seeded, its messages and Brief
  prefetched for at most 500 ms while Home lifts), so the workspace draws in plan mode, with its head, at once. The view transition
  waits at most ~400 ms, for the composer only; the idea glides to the first message; the canvas fades and scales in from 0.985
  (no blur).
- **The dock:** the question box enters by rising 12 px and fading in (`--dur-enter`, `--ease-out`) and leaves by fading and
  sinking 8 px (`--dur-exit`); it never animates height and never clips (the character stands on its top edge). The thread above
  glides to its new place (FLIP, `thread/settle.ts`).
- **The box is one element** from "questions being written" to the round's card: the arriving questions crossfade into the card
  (no unmount, no fade from zero).
- **Between questions:** the step slides 24 px in the direction of travel and fades (200 ms, `--ease-out`); the box's height
  settles with the FLIP glide; the step bar fills with `scaleX`. Review and Other move the same way.
- **The think row** hands over to the recap with a 200 ms crossfade; the task line swaps with a 200 ms blur-free fade in every
  thread (Kiln's `.k-turn`-only rule made general). While Studio works, the live task text carries a soft sheen sweeping across
  it (a light band over the text, 2.4 s, linear, through `background-clip: text`): the chat's "AI at work" cue, the same sheen
  as the canvas's "being written" skeletons. None under reduced motion.
- **Plan steps:** the bar fills with `scaleX`; a step that completes gets a check that pops (scale .9 → 1, 180 ms) and its live dot
  moves to the next.
- **Roles in the chat head:** each role is a chip with a 20 px avatar of the role's initials in its colour (`--role-n`), the name
  in the chip ink; they enter one by one (`--film-stagger`), and hovering one lights that role on the canvas (as today).
- **Ready:** the ready line types in while the canvas head's Approve grows in (scale .96 → 1 and fade, no `max-width`), one beat.

### 3.4 The canvas film (apps and websites alike)

- **Scene grammar.** Every scene is a glass card group under one band: `Step N of 4 · <Scene>` (20 px, the scene's number and name),
  then the title at display size, then its parts. The same band, title sizes, paddings and entrance order in every scene of both
  films; only the words change. App scenes: Your app · What it covers · Who uses it · The workflows. Website scenes: Your site ·
  The pages · What visitors do · How it feels.
- **The poster (scene 1, `theater/poster.tsx`)**, one component for both kinds, in this order: the band (step) → the mark and the
  name typed in → "Your idea" (the person's words) → "What Studio understood" (Studio's line, written in fresh ink) → the facts row
  (tiles: for apps For · Field · Size; for websites Who it's for · Trade · Main action) → the closing part (apps: the "Today" →
  "With <name>" story; websites: the main action drawn as a button). Its labels are sentence case (no tracked capitals). The app's
  and the site's own look wash in the same way: colours crossfade over `--film-wash`, faces swap under a short fade once loaded.
- **Being written.** A part that Studio is still writing shows two or three skeleton lines with a slow sheen (1.6 s, linear,
  `--line` to `--surface-hover`), which give way to the real words as they arrive; the piece being written carries a light scan
  along its top edge (a 1 px heat line travelling left to right, 2.4 s). Nothing sparkles, glows purple or bounces.
- **Who uses it (role cards):** an avatar of the role's initials in its colour, the name (30 px, 700), a badge "On the team" or
  "From outside", the one-line description, then three aligned rows with icons: *Gets in* · *Starts on* · *Can* (at most four
  things). Cards in a row share their height from the measured parts (no jump). The same colour and initials as the chat's chip.
- **Timing.** A reveal lands on its time (the canvas clock wakes at the next due reveal, not every 100 ms); siblings are staggered
  `--film-stagger`; a scene holds 900 ms after its last piece before the camera moves on.
- **The camera.** The first frame of a scene shows its whole card (or its head with 48 px of air when it is taller than the
  canvas) within 700 ms of the card having a size; at rest it never cuts a card's head or a lane's head; opening or closing the
  Brief drawer reframes in the drawer's own 240 ms; small size changes (under 24 px) don't start a flight; the conversation's fold
  holds the camera and reframes once when it ends; a flight is never cut to a snap.
- **No replays.** A piece that is already drawn never replays its entrance because of a re-render (no remount keys on drawn text).

### 3.5 Approve → Build

Approve is one beat: the button presses (scale .97), the Brief canvas's last frame dissolves into the Build view inside a view
transition (old picture fades 240 ms, the new one fades and settles from 0.985 over 360 ms), the Build stage's frame and rail are
drawn at once (no "Opening the build" or "Laying out the canvas" in between; the viewport fades in once fitted, 240 ms), the first
caption reads "Approved. First, the database.", and the conversation folds after the stage is drawn.

### 3.6 The build film and Ready

- Apps and websites share one stage crossfade and one set of pacing constants (`lib/studio/theater/pace.ts`): page tiles drafted
  `TILE_DRAFT` 320 ms apart, revealed in steps of `TILE_STEP` 140 ms, a reveal capped at 4 s, released 240 ms apart.
- A page card goes sketch → its sections filling → Checking → the real picture fading in over the sketch (opacity and transform
  only); the live window follows the newest ready page without a jump.
- **The app's Ready card** (like the website's): a seal, "<Name> is ready", one line of what was built (N pages in M areas, R
  roles, the demo data), the demo sign-ins (avatars in role colours, "Sign in as …"), and *Open the app*; its entrance plays once.
- The build header's caption changes crossfade (no remount).

## 4. Generation (Part B)

Planned in the plan's Part B (B0–B6). The contract changes are:
- An app's mapped section may name `uses` (≤ 4 element names from the app's usable elements); the writer builds that section
  with them.
- A website's composed section may name `kit` (kit export names allowed for its style); the section writer imports and uses them.
- "Use saved looks only" spreads its reuse over the saved looks rated within a point of the best (least worn lately first); the
  saved look gives the finish only (character, shape, density, element presets); frames, first screens, the page header and page
  shapes are drawn per app.
- Website briefs describe sections as jobs for the visitor, not layouts; a page opens and ends as its design family's page shape
  says; the main action lives in the nav and closes only the pages whose job it is.

## 5. As built

Built in lanes (subagents in separate files), integrated in the main checkout, uncommitted; backups in `.git/claude-backups/motion-*`.

### 5.1 Foundation (A1)
- Film tokens in `studio/web/src/app/globals.css` (`--ease-film` (.2,.8,.2,1), `--film-enter` 560, `--film-enter-sm` 380, `--film-move` 640,
  `--film-wash` 1200, `--film-draw` 760, `--film-stagger` 70, `--film-word` 32, `--film-ink` 360 ms); `--ease-quiet` is now the film curve (the old
  (.2,0,0,1) started from rest).
- One reduced-motion switch: `lib/reduced-motion.ts` `reducedMotion()` (system setting or `?motion=reduce`), used by every script check (30 files);
  the hook stays in `lib/studio/theater/use-reduced-motion.ts`.
- Fresh ink: chat words are boxes of their own with the space outside (`kiln/msg.tsx` `WordBoxes`, `data-new`), rising by transform and cooling from
  the heat colour (Kiln `k-msg-word` + `k-msg-ink`, edited in `studio/design/kiln/parts/conversation.css`, merged with `merge.py`, `kiln:sync`); the
  last words keep their boxes while they cool (`useCooling`); `Streamed` uses StudioLine's pacing; the canvas's `.world-word` + `world-ink` are
  the same; `PACE.word` 32 (chat `WORD_MS` 32). The task line's swap animates in every thread (no longer `.k-turn` only).
- Mock Studio beside the real one: `next.config.ts` `distDir: process.env.STUDIO_DIST_DIR || '.next'`, the mock on `.next/dev-mock`, its production
  build on `.next/dev-mockprod`, type globs pre-added to `tsconfig.json`, Playwright's `MOCK_ENV`.

### 5.2 The flow (A2–A7)
- **The Brief film (L2):** `theater/poster.tsx`, one poster for both kinds; the scene band "Step N of M · <Scene>" with count titles; new role cards;
  "being written" skeleton sheen (`world-skel`) and heat scan (`world-writing`); the canvas clock wakes at the next due reveal; camera: the drawer
  reframes in ~200 ms, under 24 px no flight, flights glide on instead of snapping, at rest a card is framed from its head with 48 px of air; no
  backdrop blur on film glass; nodes animate transform only; website cards sized from their markup. Apps have three scenes ("Step N of 3": Your app,
  Who uses it, What it covers, the workflows inside the module cards).
- **Approve → Build and the build film (L3):** `frame/enter-build.ts` (one view transition, the address by `history.replaceState`, the fold in the
  same picture), `lib/studio/theater/pace.ts` (one pacing for apps and websites), `views/stage-swap.tsx`, `views/cross-text.tsx`, the app Ready
  card (`build-end.tsx`), page cards transform/opacity only, `?theater=debug` mounts `TheaterDebug`, the project poll no longer re-renders the
  workspace when only its cost or times moved (`api.ts` `quietProject`), the project list polled only while the switcher is open.
- **The mock's website interview in plan mode (L4):** `lib/mock/studio/site/plan-mode.ts`; `_scenario` `{slug:"marrowgrain", status:"DRAFTING",
  interview: reading|asking|done|stalled, pace?, followUp?, fail?}`; a website from Home reads the same way.
- **Home → project and the chat (L1):** Start fills the cache before moving (`api.ts` create: the project seeded under `keys.project(slug)`, its
  messages and brief prefetched against a 500 ms race), so the workspace draws in plan mode at once (no TurnsInterview swap, the thread head
  there); `frame/enter.ts` waits only for the composer (cap 1.5 s); Home's project list holds still while a project is made; the plan-mode thread
  glides (`thread/settle.ts` `Settle`); the question box stays one element from "being written" to the card, moves between questions by a 24 px
  slide while its height settles (`useSettleBox`), sends with `Outgoing`, and counts answered questions right; the think row hands over to the
  recap (`msg.tsx` `leaving`); plan steps fill by scaleX with marks; the thread head's roles are 20 px initial avatars in the canvas's role
  colours, entering one by one; the ready line and Approve's grow (by scale) land as one beat; `.s-spark` above tooltips; Kiln `ask.css`
  (`k-made__row` fixed, enter/leave) and `conversation.css` (the thinking sheen).
- **Build pictures (lead):** a page still showing only a spinner after its wait is not pictured (`shoot.ts` `busy`/`stillLoading`); it is tried again,
  then left to the late pictures, which wait up to 20 s for spinners (`build-shots.ts`). Every picture of 11 builds in a row had been a blank spinner
  page, shown on the Build's page cards.
- **Fonts (lead):** `studio/shared/src/map/fonts.ts` names the catalog keys whose family is not their words title-cased (EB Garamond, DM Sans,
  IBM Plex Sans, Source Serif 4, Bebas Neue …): the film had fallen back to Studio's face.

### 5.3 Generation (B0–B5)
- **Tools:** `studio/builder/src/app-sameness.ts` (declared, structure, picture layers; `--recent`, `--new`), `fit-check.ts` (APP_CAPS / SITE_CAPS,
  `--results`), the website campaign tools from 907e0f88 ported (`site/sameness.ts`, `site-e2e.ts` on plan-mode questions, `e2e-common.ts`),
  `studio-e2e.ts` `--cases`, `design`, and the one-run Build found by `ref`.
- **Apps, relevance (L5):** an element digest by job (`pack.ts` `elementDigest`, ≤ 8 KB) for the screens agent and the mappers; `uses` on mapped
  sections (strict schema, checked by `usesProblems`: unknown, chrome, not usable, public pieces on staff pages); writers build sections "with: …";
  business unlocks in `usableElements` (bookable records → slotPicker, availabilityGrid, recurrence; signed-for → signaturePad; stock → scanner,
  barcode, labels; check-ins → qrCode; self-links → tree; the map from any lat/lng pair, E6 pair or geo field); the writers' reference built from the
  plan too (frame blocks and public sections had been missing in one-run builds); industry notes for the screens agent, mappers and writers; a
  Brief board/calendar screen planned as a custom page built with that element (repaired in code); titles in the business's words, no "Today …" by habit.
- **Apps, variety (L6):** saved looks only spread (shortlist top 8 + the 4 worn least lately; near-best least-worn wins); the tailor starts without
  the saved layout and must agree with the drawn direction (`tailorStart`, `layoutWanted`, `tailorProblems`); saved style names renamed
  (`renameStyles` via `applySwaps`); the design seed draws for fit (`traitsOf`, `fitting`), a `pageHeader` axis, canvas temperature
  (`canvasTemperature`, `habitCanvases`); distinctness checks L12 (habit canvas) and L13 (shared style names); design note H4 ("Today …" headings).
- **Websites (L7):** `site/kit-digest.ts` (composer and content digests, `checkKit`, `kitAsk`); `industry-needs.json` kit hints for 50 of 62 kinds;
  `kit` on composed sections, checked and imported (`missingKit`, one send-back); section intents as visitor jobs; the family decides openings and
  endings; `structureProblems` (a `cta` only on action pages; a home may not open with the kind the last three sites used), `opening.json`;
  saved-design spread for websites; `plan-run.ts --show-prompts --slug <slug>`.

### 5.4 Round 1 (measured, `studio-data/campaign/2026-11-27/r1`)
Six apps (gym-dark, homework-playful, purchasing-bank, maintenance-helpdesk, delivery-dispatch, physio-invoices) and six websites (cafe-loud,
law-classic, dental-default, wedding-default, farm-urdu, coding-kids), interviews answered by the client model, rated by the rater.

| Measure | Before (last 30 on disk) | Round 1 | Target |
|---|---|---|---|
| App element fit (`fit-check.ts`) | 50% (4 apps) | **94%** (6 apps; 5 at 100%) | ≥ 80% |
| App sameness vs recent (mean · p90 · max) | 0.198 · 0.30 · 0.46 | 0.170 · 0.23 · 0.33 | mean ≤ 0.149, no pair ≥ 0.7 |
| Website kit fit | 40% (4 sites) | 67% | ≥ 80% |
| Website homes opening with a hero | 100% | 50% | ≤ 60% |
| Website pages ending on a call to action | 79% | 34% | ≤ 50% |
| Website sameness within the round (median · p90) | 0.41 · 0.51 | 0.30 · 0.42 | lower |
| Rated (apps · websites, /10) | – | 5.2 · 6.3 | – |

What round 1 showed, and what changed before round 2:
- **Build pictures were blank spinners** for pages that load slowly: such a page is no longer pictured; the late pass waits up to 20 s for spinners,
  takes three rounds (budget 300 s), and the worker lets it run 360 s (it was killed at 180 s after 3 of 27 shots).
- **Composers gave up naming kit** after their signature pieces were refused: signature pieces (matched by file stem and exported names, kebab
  or Pascal) now pass through `checkKit` as `fixed`.
- **Ready-made sections squeezed to one word a line** (a testimonials block given grid column classes): `checker.ts` `blockLayoutProblems` sends the
  section back once; `kitAsk` says a block's classes are type, colour and spacing only.
- **Every page ended on a call to action:** the action-page test read the page's purpose words too generously (a visit or pricing page counted);
  it now reads only the key, path and title.
- **A person's own canvas was ignored** (ivory asked, blue-grey made): `seed.ts` `canvasAsked` and a `lookProblems` check when the design came
  from the person.
- **"Completely plain and static" still got depth:** a pick on the movement question now counts as the person's words (`kit-choice.ts`
  `answerUtterances`, plus the phrase in the plain list).
- **A playful homework app came out dark although bright was asked:** the design seed's colour strategies carry a tone, and the person's words
  pick it (`design-seed.ts` tone traits).
- **A map was an empty panel in pictures** (lazy iframe never in view): `MapEmbed` shows a pin and the address under the map.
- **Animated headlines were never read for legibility:** SplitText's visible words are `aria-hidden` (the heading carries the name), and the
  inspector skipped everything aria-hidden; a farm hero at 1.08:1 passed. `inspector.ts` `markDecoration` now reads words drawn under a name, and
  per-word findings of one heading are one line for the fixer. Note: the polish round that acts on these is off in this machine's
  `studio/api/.env` (`STUDIO_QUALITY=off`, "build speed, for now").

### 5.5 The e2e specs, before and after
The desktop specs for Home, home-forming, the interview, the conversation, the mock, the Brief view, the Build view, the build plan and
readable canvases ran on the mock (321 tests): 207 passed, 114 failed. The 114 were run again on the code as it was at 465db283 (a copy outside
the workspaces, on its own port):
- 32 are `home-forming.spec.ts`, the first read on Home that was removed on 2026-11-25 (`home-start.tsx`); its spec was never removed.
- 79 fail on the original code too. 68 of them fail on the same first error; the other 11 fail at another point (mostly the same helpers
  timing out sooner or later under load).
- 3 passed on the original and failed here, and pass when run alone: timing under the load of the generation rounds.
- Two that failed on the original pass now, after two changes: the Build's head button is found in the head (the Ready card has its own
  "Open the app", and one "Open the app signed in as …" per demo person), and the mock preview answers the live window's `favicon.ico` check
  (a 404 in the console).

### 5.6 The motion audit, before and after
Production builds of the mock (`next build && next start`), the code at 465db283 and the code now, run back to back on an idle machine,
the app flow (Harbour) at 1440 px, Home to Ready (scratchpad `audit.ts`):

| Step | fps (before → after) | Worst frame, ms | Layout shift | Long tasks |
|---|---|---|---|---|
| Home → project | 56.9 → 59.0 | 317 → 150 | 0.053 → 0.054 | 2 (144 ms) → 1 (50 ms) |
| The film | 59.2 → 59.7 | 100 → 50 | 0.151 → 0.124 | 1 → 1 |
| The answers | 59.9 → 60.0 | 33 → 33 | 0.081 → 0.046 | 0 → 0 |
| The drawer | 59.7 → 60.0 | 33 → 17 | 0 → 0 | 0 → 0 |
| Approve → Build | 59.9 → 59.5 | 50 → 250 | 0.003 → 0.001 | 0 → 1 (65 ms) |
| The build film → Ready | 60.0 → 59.9 | 50 → 50 | 0.249 → 0.101 | 0 → 0 |

Console errors over the flow: 24 → 0. The one regression is a single 256 ms frame at Approve: the Build view mounts inside the view
transition (one frame, once per project). The build's remaining shift is many small ones: page cards settling and the head's end group when
Open the app arrives; the 0.120 jump of the live window is gone. (A dev-server run of the same flow under the load of two generations
measured 12–48 fps: machine load, not the code; the like-for-like numbers above are the ones that count.)

### 5.7 Round 2 (measured, `studio-data/campaign/2026-11-27/r2`)
Five apps (homework-playful, vet-clinic, coworking, food-truck, site-inspections) and six websites (law-classic, dental-default, cafe-soft,
law-playful, architect-swiss, watch-cinematic). The Mac hibernated on a flat battery mid-round (05:01–12:15 local) and the Claude plan's usage
limit stopped answering for about an hour (08:28–09:22 UTC): the watch site's build died of it (rated 1, not counted), the coworking app's rating
waited it out, and the vet clinic was built again.

| Websites | Round 1 | Round 2 |
|---|---|---|
| Kit fit | 67% | 49% (law 75, dental 50, café 67, law-playful 50, architect 0) |
| Homes opening with a hero | 50% | 50% |
| Pages ending on a call to action | 34% | 22% |
| Sameness within the round (median · p90) | 0.30 · 0.42 | 0.38 · 0.43 |
| Rated (/10, the failed build left out) | 6.3 | 6.1 (7.5 · 5.5 · 7.5 · 5.5 · 4.5) |

What kit fit misses is mostly honest: PriceTable is refused unless two items carry a real price, and briefs with fees in words get hand-written
lists; a gallery needs pictures or drawings, and an architect who asked for "no photos on the home page" got none anywhere; a team asked to
be "set in type" is not a photo grid. The fit-check counts all of these as missing.

What round 2 showed, and what changed:
- **A calm ask got 70 px headings** (two dental practices, both on the saved design "Big windows, off-centre" with the `editorial` scale):
  `seed.ts` `scaleAsked` and a look check: calm, gentle or reassuring words take the `calm` type scale. The café that asked for "soft and gentle"
  got `calm`.
- **Named colours went missing** ("electric blue and sunny yellow" got navy and yellow; round 1's "hot pink and acid green" got only the green):
  `seed.ts` `coloursAsked` reads the colours a person names, with their modifiers (electric, hot or acid → saturated; pastel, mint, butter →
  pale; navy → dark; words after "not" are not asked), and the look is sent back until each is in the palette. Three cases in the plan self-test.
- **"Sharp" got rounded cards** (the architect): `seed.ts` `cornersAsked` and a look check (sharp or square → radius ≤ 2; rounded or pill → ≥ 8).
- **Words broken inside** ("apartme|nts", "Seefelds|trasse", "Hussai|n"): the page visit now finds a word of five letters or more drawn on two
  lines, on desktop, and makes it an error the fixers take (not addresses or links, not hyphenated text, not hidden text such as a form's
  honeypot). On the architect site it names exactly what the rater saw; on the café it finds nothing.
- **The app fit-check counted stickers wrongly:** a sticker book is a gallery; rewards are met by `gallery` too (round 1 re-scored: unchanged).

Left as they are, with the reason:
- **Bilingual sites** (Urdu and English in round 1, German and English in round 2) are not built: Studio has no second language or language
  switch. A feature of its own.
- **Dark mode** follows the visitor's system setting; there is no switch on the page. A kit piece and every header would change.
- **The homework app's stickers** all show one icon: demo records have no picture of their own.
- **Marking with feedback** (the homework apps) is a board and a form, never `comments` or `rating`.

### 5.8 Round 2's apps, and the real runs
| Apps | Before | Round 1 | Round 2 |
|---|---|---|---|
| Element fit | 50% | 94% | 93% (homework 67; vet, coworking, food truck, site inspections 100) |
| Sameness against recent apps (mean · p90 · max) | 0.198 · 0.30 · 0.46 | 0.170 · 0.23 · 0.33 | 0.177 · 0.26 · 0.35 |
| Rated (/10) | – | 5.2 | 5.4 |

App sameness is about 11% lower, not the 25% aimed for: with saved looks only, apps that share a saved look keep its finish (element
presets), and most pages still take the `standard` page header. The ratings are held down by business rules the generator does not
enforce yet (late fees, capacity limits, one hand-in each) and two front-end faults worth their own fix: references shown by record code
("SLT-00009") where a time or name belongs (the label field the spec picks), and demo records with an empty picture.

**Real runs through the UI** (Studio on :3200, from Home, the round decided by Studio, to Ready; scratchpad `audit.ts --real`):
- Website "Neon Spoon" (a ramen bar: hot pink and acid green on near-black, sharp square corners, big condensed type): look 77 s, plan
  75 s, build 166 s, 0 console errors. The look took the near-black page, acid green, radius 0, the display scale and Bebas Neue; its pink
  was a dark wine (#7a0f45), so a saturated colour word now also needs lightness ≥ 35. Its home headline came out near-black on a dark photo:
  the legibility check now reads it, but the polish that fixes it is off on this machine.
- App "Stillwater Sessions" (a yoga studio: book from the timetable, places left, attendance, the month's numbers; calm sage green):
  look 74 s, spec 157 s, build 202 s; 36 pages, 3 roles, 64 demo rows; built with `schedule`, `meter`, `chart`, `figures`, `avatars`; the
  Ready card, sign-in-as buttons and real page pictures all present; only console noise is the app's own 401 before sign-in.

### 5.9 Recommended next
- Turn the website polish back on (`studio/api/.env` `STUDIO_QUALITY=off`): with 5.4's fix it catches unreadable heroes.
- A second language with a language switch; a dark-mode switch in the kit.
- The Approve frame (one 256 ms frame where the Build view mounts) and the head fold's size animation.

### 5.10 Record codes and empty pictures (fixed after the rounds)
- **A moment reads as its time, not its number.** `studio/shared/src/skeleton/schema.ts` `labelOf`: after a name or title, a numbered
  record that is not a document (`NAMED_BY_NUMBER`: invoice, order, payment, report …) is labelled by its own required or unique
  date/time (`OWN_TIME`: startsAt, date, visitDate …), so slots, sessions, appointments and inspections show "Fri 4 Dec, 12:30" in lists,
  pickers and references where they showed "SLT-00009"; invoices and orders keep their numbers. `spec-schema.md` says the same to the
  spec agent. On six recent briefs: CollectionSlot, Booking and Appointment → `startsAt`, Inspection → `visitDate`, the documents unchanged.
- **No blank pictures in demo data.** `tools/modctl/src/app/autoseed.ts`: an image field (one or a list) is never one of the optional
  fields left empty at random.
- **No `src=""`.** `tools/modctl/src/app/views/compile.ts` `img`: a picture from a record that has none renders no `src`, an empty `alt`
  and the muted colour in its frame (its size kept); the kit's own elements already did this. VOLT's view fingerprints updated (`views.ts
  --update`, the change is the `<img>` lines only); `views-negative.ts` 129/129, `autoseed.dates.ts` 1455 pairs, shared 379 tests pass.
- **Proved on a new generation** (the food-truck case again, `studio-data/campaign/2026-11-27/fix-labels`): CollectionSlot labelled by
  `startsAt`; 21 of 21 menu items with a picture (16 of 21 before); the page checks found 12 issues, none about pictures (60, 48 of them
  empty-`src` console errors, before); the rater reads "collection times" now, not codes.

### 5.11 Ready card removed (2026-11-27, the person did not want it)
Neither an app nor a website shows a card when its build is ready; the head (Live, Open the app/site) and the live window say so. This overrides
the app Ready card of §3.6. The cards for a stopped or failed build stay (they hold Carry on and Fix it for me).

### 5.12 No conversation on Build (2026-11-27)
The Build view never shows the conversation (apps and websites, desk and phone): the stage has the whole width, no Show/Hide chat, no
Conversation tab on a phone, no Conversation row in the Layout menu. It stays on the Brief and on the App/Site view. A plan that waits (an older
project) has Approve and build in the Build head. Overrides §3.5 (the conversation folding at Approve). e2e specs that read the thread on the
Build view are now out of date.
