# Studio Home, alive: design

Date: 2026-11-17. Branch `abdulrehman/2026-11-17-home-alive` (off the live-creature branch at 01fdc2e8, local only).
Status: built, and tested on the mock and on the real stack (2026-11-18). The UI Contract is appended when the person
approves the prototype in so many words; until then its notes are in `2026-11-17-studio-home-alive-contract-notes.md`.

## Why

The person who owns Studio said Home "is very bad and looks bland and dull and nothing interesting", for a new
person and for one coming back, and that Studio should "always … feel interactive". Home today is correct but still:
a composer and a grid. Nothing moves until you type, and nothing shows what Studio does before the first Enter.

Three clickable directions were built on 2026-11-17 (https://claude.ai/artifact/JfWvoXhf4THV4A6qJ62mtQ). The person
picked direction 2, "Your words form the thing", with parts of direction 1, "The workshop". It was first agreed that
only Gather is 3D. After trying the prototype the person asked for the glass of the first mock-up back (2026-11-17,
below): **Gather and the plate of glass under the piece are WebGL; everything else is DOM.**

## Goals

1. A new person watches their own sentence become a rough model of their app before they press Enter.
2. A returning person is back in their work in one move, and sees what changed and what waits for them.
3. Every element on Home answers the hand: pointer, touch and keyboard.
4. Nothing on Home is slower, less readable or less reachable than today's Home.

## Not in this work

- The 3D bench, shelf and materials of direction 1. Gather's tour of the news from direction 3.
- Re-ordering tiles by hand. The order stays "newest change first, the building one leads": it carries meaning, and a
  hand-made order would fight it. (My call.)
- Gather's voice, and pointing at pieces (their own designs: `2026-11-15-live-creature-design.md`,
  `2026-11-15-pointing-design.md`).
- Any change to the workspace pages, Settings or sign-in.

## What would make it a failure

- A glow, a halo or heat on anything that is not being made at that moment.
- A first read that is wrong or made up, shown as if Studio understood. A word list shipped as the real thing.
- Motion that delays typing, Start, or opening a project.
- A piece or tile whose text is soft, clipped or under Gather.
- Home that works with a mouse and half-works with touch or the keyboard.

## Constraints

- Kiln: graphite neutrals, dark first with a full light theme, Schibsted Grotesk, Phosphor Light, heat only on what is
  being made now, short plain sentences, no slop tells (`studio/design/kiln/project/README.md`).
- The fluid-interface rules: feedback on pointer-down, 1:1 drag with the grab offset, springs from the live value with
  the release velocity, interruptible, momentum-projected snap, rubber-band at limits, keyboard actions do not animate,
  reduced motion is cross-fades only. Use `Kiln.motion` (`studio/design/kiln/tools/motion-runtime.js`); no new library.
- Anything on a canvas or pane is measured, scaled to fit, centred, and fitted again on change.
- Every state is handled (the matrix below). Typed words are never lost.
- Models: never Opus. The first read is a small, fast call (below).
- The character is reached only through `useCinder` (`studio/web/src/hooks/use-cinder.ts`): Gather when WebGL works,
  Cinder otherwise. Every behaviour below must work with both.
- Process (CLAUDE.md): this spec, then the prototype and UI Contract, then the API contract and schema pass, then the plan.

## Approaches considered

1. **The workshop**: Home as a 3D bench, projects as made objects. The most striking, but objects say less than real
   page pictures, text in WebGL is soft, and it needs a complete 2D twin. Not picked; three parts kept (below).
2. **Your words form the thing**: a real page where nothing is still. **Picked.** It shows what Studio does before
   the first Enter and keeps the page pictures.
3. **Gather hosts**: the character runs Home. Only the character is alive; the page is not. Not picked.

Within 2, the piece that forms from the words was prototyped in WebGL, then built in DOM on a dashed sheet. The
person missed the glass ("it makes the components light up very cleanly"), so the piece is now both: **its parts are
DOM** (words and page pictures stay sharp, and a screen reader gets a list), **on a plate of glass drawn in WebGL**
under them, which leans with them, warms while the piece is made and blooms where a part lands.

Kept from 1: picking tiles up and throwing them, the archive tray, and the white-hot line on the page being written.

## The design

### 1. Layout

**Nothing is drawn where the piece will be until something is understood** (the person, 2026-11-17: a sketch that
is already there before any typing reads as a template). Until then Home gives the piece no room.

**First visit** (no projects). "What do you want to make?", the composer and three idea tiles, in the middle of the
page. When the first read understands something, from 1024px the block moves aside (a transform: it is not laid out
again, so the words in the composer keep their lines) and the **piece** forms beside it, six parts to the block's
five. Under 1024px: one column, and the piece grows from nothing under the composer, above the ideas; the composer
does not move. The block is held by its top, a little above the middle of the page: a composer that takes another
line, or a piece that grows under it, moves nothing above it, and does not move the piece.

**Returning.** One band on top, then the tiles. In the band: "What do you want to make next?" and the composer, and
beside them (from 1024px; under them when narrower) one column that holds **"Since you were here"** at rest and
cross-fades to the piece once the first read has understood something, and back when the composer is emptied. From
1024px, with news, the composer is as tall as the column, level with it at both ends, so nothing is left empty under
either; the words in it start where they always do. With no news there is no column: the question and the composer
stand in the middle of the band at their own height, and move aside as on a first visit when a piece forms (under a
narrow composer the column takes no room until there is a piece). A piece taller than the lines hangs lower (the band
has a second row for what it needs beyond the first): the composer keeps the place and the height it had, and only
the tiles under the band move. Then the tiles, grouped as today: In progress (the building one leads, two columns wide), Live, Archived
behind one quiet toggle.

Gather stands on the composer, at the end of the question's line, which the question leaves free: it is never over
the top bar or the question. It has no box of its own. Beside the question, over the column, is clear ground: that
is where its words are said.

### 2. The first read

What Studio understands from the sentence, in the three groups the Brief already uses for mentions:

- **Pages**: a name and a shape (`list | calendar | form | detail | board | dashboard | page`).
- **People**: who uses it.
- **Records**: what it keeps.

Each item carries the span of the text it came from (start, end).

**It is a real call**, not a word list: `POST` to the Studio API with `{ line, kind }`, answered by a small fast model
(Haiku 5.5) with a structured reply. (My call: the person wants it accurate, and this is the smallest model that is.)

- **How it reaches the model (open, the person's to decide; see "Open" at the end).** Studio reaches Claude in one of
  three modes (`STUDIO_CLAUDE_AUTH`, `studio/api/src/studio/paths.ts`). With a key (`api-key`, `interview-key`) the
  first read is a direct Claude API call from the API process, about a second, and counts as the interview's for
  billing. On `subscription` (the default, no key) the only way today is a spawned process per call, as the namer
  does (`studio/builder/src/namer.ts`, about 3 seconds). The model comes from a new role variable
  (`STUDIO_MODEL_FIRSTREAD`, default Haiku 5.5) like every other role (`studio/builder/src/models.ts`).
- There is no throttle in the API today: the route keeps one call in flight per person and refuses more than 20 a minute.
- It runs when typing has paused for 500ms, the text is at least 8 characters, and the text changed. Not while an
  input method is composing. Only the first 600 characters are read.
- A new call cancels the one in flight. A late answer for older text is dropped.
- The answer is applied as a difference: new items land one at a time (about 90ms apart), items no longer there leave,
  the rest do not move. Items are keyed by name so they stay put between reads.
- At most 8 pages, 5 people and 6 records are drawn; more become one "+3 more" chip per group.
- **Kind**: if the person has not touched App | Website, the switch follows what the read says. Once touched, never.
- **The three ideas** use a stored read (no call): choosing one is instant and free.
- On Start the last read goes with the line as a hint, so the interview's first question does not contradict the
  sketch. (My call; how the interviewer uses it is for the API pass.)
- One quiet line under the piece: "A rough first read of your words. The interview asks about the rest." At rest it
  says: "Your words take shape here as you type."

It never blocks Start. When the call fails, times out (6s), is refused for too many calls, or answers with something
malformed, the piece keeps the last good read and the line becomes: "Couldn’t read that just now. You can start: the
interview asks about everything." While offline no call is made.

### 2a. The first read's API (built 2026-11-18: the subscription path, then the direct call with a key)

`POST /apis/v1/studio/first-read` (signed in, as every Studio route). Request and answer are the shared schemas in
`studio/shared/src/first-read.ts`, the same ones the mock route serves, so the page did not change:

- Request: `{ line: string (1 to 600 characters), kind?: 'APP' | 'SITE', had?: string[] }`. Fewer than 8 characters
  trimmed: 400. `kind` is sent only when the person has used the App | Website switch: a switch that only followed
  the last read would tell the next read what to say (found on the real stack: an app was started as a site).
  `had` is what the page already holds ("page: Bookings (calendar)", "person: Dentist"): the model is told to keep
  those names and shapes for what the sentence still names, so the piece does not change under the person between
  two reads of a growing sentence.
- Answer, 200: `{ kind, pages: [{ name, shape, span }], people: [{ name, span }], records: [{ name, span }], pauseMs }`.
  `pauseMs` is how long the page waits after the last key before it asks again: 900 on the subscription, 500 with a key.
  A span is `[start, end)` into the line that was sent; the route answers nothing with a span outside it.
- 503: Claude could not be reached, or gave no read in time (the page says "Couldn't read that just now").
- No database model: nothing is kept, and no project exists yet.

How it is made: the route spawns `studio/builder/src/first-read.ts` the way a project is named (one model call, no
tools, on whatever Claude sign-in this Studio uses), and gives it up half a second before the page would. The model is
`STUDIO_MODEL_READ` when set (a small fast one: Haiku), else the `PLAN` model; effort `SMALL`. Measured on the
subscription on 2026-11-18 through the running API: about two seconds an answer, and about one in five between five
and seven. So the page waits ten seconds (`FIRST_READ.waitMs`), not six: a late read is still a read. The route logs
why a read gave nothing (too long, or no read in the reply). The model is asked for the words each thing came from, not
for character positions; the script finds the positions and drops a thing whose words are not in the sentence. One read
at a time for a person: a newer one ends the one before, and a request that is closed ends its read. What a read spends
is not recorded yet (usage is kept by project).

**The direct call with a key (built 2026-11-18).** The first read is paid as the interview is. With
`STUDIO_CLAUDE_AUTH=api-key` or `interview-key` the route gives the script the key and the script asks the Claude API
itself (`replyFromApi`, one Messages request, the same prompt, model and effort; thinking is left at the model's own
default, since no setting of it is taken by every model); no Claude Code process is started. On `subscription` nothing
changed. Section 2 said "from the API process": the script is kept instead, so the prompt and `readOf` stay in one
place, and starting it costs about 0.13 s (measured). A key that is refused, and a reply that was declined or cut off,
are logged by the route with the reason. Not measured yet: the time of a real read with a key (no key was on the
machine that built it); only the script against a stand-in for the Claude API.

### 3. The piece (DOM parts on WebGL glass)

A sheet in CSS perspective, on a plate of glass. People as chips along the top, pages as small page-shaped pictures drawn by shape with
the page's name under each, records as chips along the bottom. It leans a few degrees with the pointer (fine pointers
only). It is measured and scaled to fit its column (0.7 to 1.4), centred, and fitted again whenever its content or
the column changes. Names never go under 11px: when they would, the grid takes fewer columns and the sheet scrolls.

**The glass** (`glass.ts`). One plate drawn in one shader on a canvas that is a child of the sheet, so the browser
leans the two together; the shader is told the lean so that its light moves as a real plate's would. A rounded box
from its distance field, a bevel lit at the rim, and heat inside. It is dark in both themes, like Gather: an object
on the page. The parts on it are set in the stage's colours whatever the theme. It grows from a bead to the size of
its sheet on a spring when the first parts come, and keeps close to what is on it: as wide as its pages or its
longest row of chips, so it grows as parts land. A bloom stays under its part when the part slides to a new place. Where WebGL is missing or the context is lost, the sheet draws a
flat plate in CSS and everything else is the same.

**Before anything is understood** there is no piece (§1). While Studio reads, Gather listening is the sign; a plate
that is already there warms.

**Landing.** The word is marked in the composer the moment it is understood. Its part travels on a spring from the
word to its place on the sheet and lands hot: an ember edge on the part, a bloom in the glass under it, and a small
rock of the plate toward where it landed. All three cool (Kiln's cooling time). Gather looks at where it lands
(`attend`; it stays on the composer and never hops onto the piece). When typing stops, the parts are cool and the
glass keeps only a low warmth: the piece is still being made until Start.

**Leaving.** Deleting the word takes its part away on the next read.

**Start.** The piece cools, Gather gets to work, and the project opens as it does today (`HomeStart.arrive`). If
starting fails, the piece and the words stay.

Reduced motion: parts fade in where they belong. Keyboard: the piece is a labelled list for a screen reader ("Pages:
Bookings, My day…"), announced politely when it changes.

### 4. Idea tiles (first visit)

Today's three ideas with their drawings. They lean under the pointer, press in on pointer-down, and can be clicked or
dragged onto the composer. The idea then types itself in quickly (any key skips to the end) so the forming is seen.

### 5. Project tiles (returning)

- **Lean and press.** A tile leans with the pointer (fine pointers only, the hovered tile only) and presses in on
  pointer-down.
- **Walk through its pages.** Moving the pointer across a tile's picture steps through that project's pages, with a
  thin index and the page's name; leaving springs back to the cover. A built project shows its real pictures
  (`GET /projects/:slug/shots/:page`); others show their drawn picture's pages. With the keyboard, ← and → on a focused
  tile. A missing picture falls back to the drawn one; the cover stays until the next picture has decoded. Not on touch.
- **The building tile.** It already follows the build's stream. Added: pages land one at a time, and the page being
  written carries a white-hot line where it is being written. That is the only heat among the tiles.
- **Pick up and throw.** A tile is picked up after 6px of movement (touch: a 350ms press, so the page still scrolls).
  It is carried 1:1 with the grab offset and swings a little with its speed. While one is carried, two places to drop
  it show: **Gather** and the **archive tray**, which rises at the page's edge only then. Released anywhere else, or
  flung nowhere, it springs home with its release velocity. A fling whose projected end is in a target counts.
  - **Onto the tray**: the project is archived (`PATCH { archived: true }`, which exists), with a toast "Archived
    Harbour Clinics" and Undo. If it fails, the tile springs back and a toast says why. An archived row can be dragged
    back out, or restored from its menu.
  - **Onto Gather**: Gather turns to it and says one short true line about it, and the composer is addressed to that
    project ("Ask about Harbour Clinics…", with a chip that removes it). Sending opens the project with those words
    waiting in its own composer, unsent. (My call: what a sentence means differs by stage, so the project's own page
    should send it.)
- **The same without dragging.** Each tile has a menu (a quiet button shown on hover and focus, and on a long press
  that did not move): Open, Ask about it, Archive. This is the keyboard and touch path.
- While a tile is carried, the polling list does not move it or re-lay the group; changes apply when it is dropped.

### 6. "Since you were here"

At most four lines, most important first: what needs the person (a stopped build, a failed plan), what is ready for
them (a plan to read, a brief to approve), what finished (went live), what is under way. Each line has one action
that opens the right view. Hovering or focusing a line lifts its tile, and Gather looks at it.

- What changed is worked out in the browser from a **snapshot per project** kept in `localStorage`: the status, the
  last build's id and status, and the plan's number and status, as they were when the person last opened that project
  (the workspace writes it) or used its line's action. `updatedAt` is not used: it does not move when a build or a
  plan finishes. A project differs from its snapshot → it has news. So a line stays through refreshes until the person
  opens that project or it changes again. (My call. `ponytail`: per browser, not per account; a server-side "last
  seen" is the upgrade if people use two devices.)
- Lines for what needs the person or is ready for them, and "under way", come from the status itself and need no
  snapshot: they stay until dealt with or done.
- No snapshot on this browser yet: one is taken of everything as it is, the title is "Waiting for you", and only the
  first two kinds show.
- Nothing to say: the lines are not drawn and the column is not there (§1).
- When Home opens with news, Gather looks at the first line's tile and, from 1024px (where there is clear ground
  beside it for the words), says that line once, in its tag. It does not tour.
- The lines are one titled card. In a narrow column a line's action is its arrow alone.

### 7. Gather on Home

One character, on the composer. **Only the verbs it already has** (`KilnCinderLive`: `attend`, `mood`, `react`,
`say`, `follow`, `work`, `home`); no change to either runtime. (My call: new verbs in the 2D and the WebGL body are
their own piece of work.) On Home: `mood('listening')` and `attend` the composer while the person types; `attend`
each part as it lands; `attend` a carried tile while it is near; `react('nod')` and `say` one line when a tile is
dropped on it; `say` the first line when Home opens with news; `mood('working')` on Start, as today. It never covers
a control (the existing rules: it moves along the edge or peeks). With Cinder as the fallback, all of this still happens.

### 7a. The command menu on Home and Settings

⌘K (Ctrl K) opens the command menu on Home and Settings, as it does in a workspace, and the page's head has the same
Search button with the shortcut in its tooltip; the account menu has Search too. The rows that make sense with no
project: Start something new (the composer takes the focus; from Settings, Home opens), Simple or Technical, the
theme, Go to Home or Open Settings (admins), and every project that is not archived, with its status. Esc closes and
gives the focus back; ⌘K again closes it. One menu, shared with the workspace (`command-menu.tsx`).

### 8. States

| Case | What happens |
|---|---|
| First read slow | Nothing shows a spinner. Gather keeps listening. Start works. |
| First read fails, times out, refused, malformed | The last good read stays; the line under the piece says so. With no piece yet, one quiet line under the composer says it. |
| Offline | No calls. The connection note that exists today says it. |
| The composer is emptied | What was understood goes, and App \| Website is back at App unless the person chose: a next read that fails does not leave the last words' kind on the switch. |
| A read's word ranges overlap (a real read's do) | The first range keeps the mark; a part without a mark of its own comes where it belongs without travelling. The marks layer is always the composer's words, once. |
| The server has no first read at all (404, 501) | Asked once on the page, then not again. Nothing is said: Home is the composer it always was. A starter idea's stored read still forms. |
| A dialog or the command menu is open over Gather | Gather stays where it stands, under the scrim. It does not step aside for a layer above it. |
| Session ends while typing | The words are kept and come back after sign-in (`useKeptWords`, exists). |
| 2,000 characters pasted | The first 600 are read. The composer keeps all of it. |
| Text edited in the middle | Spans move with the next read; marks never sit on the wrong word (they are cleared at once when the text under them changes). |
| Two Homes open | The kept words and a start under way are shared, as today. |
| Archive fails | The tile springs back; a toast says why. |
| A tile's project changes or is deleted while carried | It is dropped where the list now says it belongs, or it goes with a toast. |
| A build ends while its tile is hovered | The picture changes when the hover ends. |
| Long names | One line, truncated, full name in a tooltip (`data-trunc`, exists). |
| Forty projects | Only the hovered tile leans; pictures load when near the screen. |
| No WebGL, or the context is lost | Cinder takes Gather's place, and the piece is on a flat plate drawn in CSS. Nothing else changes. |
| Reduced motion | Cross-fades. No travel, lean, rock, swing or throw: a carried tile follows the pointer and fades home; the composer is beside the piece at once; the plate is its size at once, and its heat still fades. |
| 400px wide | One column. No lean. Menu and long press, not hover. |

### 9. Where it goes

- `studio/web/src/components/studio/home/`: the first read's hook, the piece, the word marks on the composer, carrying
  and throwing, the archive tray, the "since" lines, the tile's page walk. `home-start.tsx`, `project-list.tsx`,
  `project-tile.tsx` and `home.css` change; they are not replaced.
- `studio/shared`: the first read's type and schema.
- `studio/api/src/studio`: the first-read route. The list may need two additions (the names of a project's page
  pictures; a short note of where a build stopped). Decided in the API pass.
- `studio/web/src/lib/mock/studio`: fixtures and a mock route for the first read, so the prototype and tests run without a model.
- **Prisma: no new models.** Open for the API pass: whether a first read is written to usage, since there is no project yet.

### 10. Checks

The person asked for real UI checks on Studio. One Playwright spec for Home in mock mode covers: forming from typed
text and from an idea, the failure line, pick up and throw to each target and to nowhere, the menu path, the page
walk by pointer and by keys, the news lines, reduced motion, 1440 / 1024 / 400, both themes. Motion is checked on a
production build. Before it is called done, every state is driven by hand on a real graphics card: the prototypes
were only ever seen at one or two frames a second.

### 11. Order of work

1. Prototype of this design at Home's real route in `studio/web`, in mock mode (CLAUDE.md: the prototype is the
   frontend, data through the mock routes; nothing is built twice). The DOM piece, the parts from 1, touch and
   keyboard paths, every state above with mock data. The person approves it; the UI Contract is appended here.
2. API contract and schema pass.
3. Plan (`superpowers:writing-plans`), then the build.

## Decided by the person (2026-11-17)

**How the first read reaches Claude.** "I will add API key tomorrow for now keep the subscription only." So: the
subscription path (a spawned call, as the namer does, parts landing about three and a half seconds after a pause,
with a 900ms pause before it fires so fewer are wasted) is built first and must feel right on its own. The direct
call with a key (about a second) is added when the key is there. The prototype's mock answers at either speed, by a
switch on the demo launcher, so both can be felt.

**Nothing before typing, and the glass back.** After trying the prototype: "we should not show the right section
before users is typing ... it feels like not a good thing to have a premade template sketch", and "i liked the 3d
pzaaasss that we had in the mockup initally and it makes the components light up very cleaningly". So: no piece and
no room for one until the first read understands something (§1), and the piece is on WebGL glass (§3). My calls
within that: the piece opens when something is understood, not at the first key (a composer that moves while it is
typed in is worse than one that moves when Studio answers); the question and composer stand in the middle until then.

## Left to the builder

Spring constants, lean angles, the drawings for each page shape, where exactly the tray rises, the wording of
Gather's lines within Kiln's voice, and file names inside the folders above.
