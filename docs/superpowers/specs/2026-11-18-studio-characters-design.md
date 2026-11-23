# Studio characters: design

Date: 2026-11-18. Branch `abdulrehman/2026-11-18-characters` (off `abdulrehman/2026-11-05-studio-redesign` at ff5716ae, local only).
Status: design approved by the person (2026-11-18, "go ahead"); the prototype approved by them the same day ("I lke this
look nwo go ahead prpoerply merge it"). The UI Contract is at the end.

## Why

Studio has one character, Gather. Two more were built in 3D when the creature was chosen (Clinker, cleaved coal; Bisque,
a glazed jar) and Cinder is still there in 2D, but nobody can see them or choose one. The person wants to swap
characters, in a place that shows each one in real 3D, standing free on the page with no box around it, alive, able to
be touched, and with a character of its own.

## Goals

1. One page shows every character at once, alive, with nothing drawn around them.
2. Each can be played with: it watches the pointer, answers a poke, can be picked up and put down.
3. Each has a manner of its own that is plain within a few seconds of watching it.
4. Choosing one makes it the person's character everywhere in Studio, at once.

## Not in this work

- New characters, or the person's own avatar. The body contract already allows them; nothing here stands in the way.
- Different words or voices for each character (asked and decided: manner only, for now).
- A choice kept on the server. It is kept in this browser, as the choice of Cinder already is.

## What would make it a failure

- A row of cards with a 3D thumbnail in each. The characters stand on the page itself.
- Characters that only differ in how they look.
- Changing how the creature works in the product, or making the other session's creature work harder to merge.

## Constraints

- The creature's code (`studio/web/src/creature/`) is being changed by another session on the live-creature branch.
  This work edits none of its files: it imports from them. See "Merge notes".
- `live()` gives the page its one creature and is not made to give several. The page of characters therefore draws
  the bodies itself.
- Kiln owns every `k-` class; this page's stylesheet uses its own `s-` classes (the boundary test).

## Approaches considered

1. **The page draws the bodies itself. Picked.** One transparent canvas across the page with the three bodies in one
   scene, each driven by the creature's own behaviour (`createDriver`) and its own manner. All alive at once, any size,
   sharp, no change to the creature's files. Costs a small renderer of its own (light, camera, soft shadows).
2. **Several live creatures.** Make `live()` give one per character, each with the product's full behaviour. The truest
   to the product, but it rewrites the middle of `live.ts`, which is exactly the file the other session is changing.
3. **One at a time.** The page's own character changes body as the person browses; the rest are still pictures. Almost
   no new code, but only one is ever alive, which is not what was asked.

## The design

### 1. The page

`/characters`, in the signed-in area, under the page head that Home and Settings use. Reached from the account menu
("Characters") and from the command menu ("Choose your character"); open to every signed-in person.

```
Studio                                              [search] [Simple|Technical] [IV]

  Your character
  Each one does the same work. Poke them, pick one up, throw it, and keep the one you like.

            G  a  t  h  e  r            <- the name of the one shown, very large, behind them

      (GATHER, large)     Clinker      Bisque      Cinder
        Gather            Clinker      Bisque      Cinder
        Molten glass      Cleaved coal Glazed clay A spark
  ───────────────────────────────────────────────────────────────────────────
  Gather  Molten glass                                  Bounce  ▮▮▮▮▮▮
  Soft, quick and curious. It glows when                Pace    ▮▮▮▮▮▮
  something goes well.                                  Heat    ▮▮▮▮▮▯
  In use            (or the button: Use Clinker)        Weight  ▮▮▯▯▯▯
```

The one being shown is the hero of the page: drawn half as large again as the others, with its name set very large
behind the line they stand on. Moving the pointer or the arrow keys to another brings that one forward and shows its
words and its manner as four measures (Bounce, Pace, Heat, Weight, each of six), the same four for each, so one can be
told from another at a glance. Enter or the button chooses it. (The person found the first version of this page
"very bland": the large name and the measures are the answer to that.)

On a narrow page (760px and under) they stand two to a row in two rows, each row on a line of its own, at a size that
can still be read as a body (built this way instead of a row that scrolls sideways: all four stay in sight). A tap is a
poke and brings that one forward.

### 2. Alive

Every character on the page:
- watches the pointer, and the others watch whichever is being carried;
- perks up under the pointer;
- answers a poke (a click, or Space when it is the one brought forward) in its own way;
- can be picked up and carried anywhere in the window (the canvas is the whole window: the person found a canvas the
  size of the line "looks bad", it held them in). Let go while the hand is moving, it is thrown: it flies on, comes off
  the edges of the window, lands on its line as hard as it came, and hops back to its place;
- comes down onto its line when the page opens, one after another;
- does something by itself now and then when left alone (a small hop, a look at one of the others), and looks round
  when another is poked;
- dozes after half a minute alone, and wakes when the pointer comes near.

### 3. Manner (what makes each one itself)

A manner is a small table of numbers that shapes the frame the shared behaviour hands to a body, before the body draws
it (`withManner(body, manner)`, a wrapper that is itself a `CreatureBody`). The same wrapper is used on this page and
in the product, so a character behaves the same in both.

| | Gather | Clinker | Bisque |
|---|---|---|---|
| In one line | Soft, quick, curious | Heavy, slow, steady | Calm, neat, a little proud |
| Looks | at once | a beat late | at once, with a tilt of the head |
| Hops | high and springy | barely, and lands hard | small and tidy |
| Squash and stretch | a lot | almost none | a little |
| Heat | warms fast when pleased | flares on a poke, cools slowly | never gets very hot |
| At rest | sways, hands drift | still, settles now and then | turns slowly from side to side |
| A poke | a delighted hop and a glow | a shake and sparks | a slow proud turn |
| In the hand | dangles and wriggles | hangs heavy | holds itself upright |

Cinder is Kiln's own 2D character and keeps its own manner: it is on the line as it is. Gather is the measure the
shared behaviour was written to, so it has no manner layer: in the product it is exactly what it was.

### 4. Choosing

"Use <name>" keeps the choice in this browser (`localStorage['studio-character']`: `gather`, `clinker`, `bisque` or
`cinder`) and the page's character everywhere becomes that one: on the next page, and at once in any other tab that is
open (the `storage` event; the live creature changes body in place with `creature()`). The old
`localStorage['studio-body'] = 'cinder'` still means Cinder (tests and anyone who set it).

### 5. States

| Case | What happens |
|---|---|
| The 3D code is still loading | Names and words are there at once; each body fades in when it can be drawn. |
| No WebGL, or the context is lost | Cinder alone is on the line, with one sentence: the others need a browser that can draw them. A stored choice of a 3D character falls back to Cinder, as today. |
| Reduced motion | No sway, hops, walks, throws or entrance: one that is let go is back in its place at once. They still look, answer a poke with a change of face and glow, and can be chosen. |
| Keyboard | Arrow keys move along the line, Enter chooses, Space pokes; every character is a real button with its name. |
| Screen reader | Each character is a button with its name, what it is made of and whether it is in use; the words and the four measures of the one shown are read politely when it changes. The canvas is hidden from it. |
| 400 px wide | Two rows of two; the words and the button under them. |
| Light theme | The same; shadows are lighter. |
| The page is left | The canvas and its context are given back. |

### 6. Where it goes

New, outside the creature's folder:
- `studio/web/src/app/(studio)/characters/page.tsx`
- `studio/web/src/components/studio/characters/` (`characters-view.tsx`, `lineup.ts` the renderer, `manner.ts`,
  `cast.ts` the names, lines and measures, `characters.css`)
- `studio/web/src/lib/studio/character.ts` (the stored choice)
- `studio/web/e2e/tests/characters.spec.ts`

Changed: `hooks/use-cinder.ts` (the product's creature is made with the chosen body and its manner), the account menu
and the command menu (one row each).

No API and no database model: nothing is kept on the server.

## Merge notes: the creature's code

Kept here so that whoever merges this with the live-creature branch knows what to look at. True as built on 2026-11-18.

- **No file in `studio/web/src/creature/` is edited by this work.** If a merge shows a conflict there, it is not from
  this branch.
- **What this work imports from it** (a change to any of these on the other branch needs a look here):
  - `body.ts`: the types `BodyFrame`, `CreatureBody`, `CreatureName`, `BodyFactory`, `Vec3`, `Heat`, and the value
    `KILN_HEAT`. `manner.ts` reads and writes `BodyFrame` fields by name and builds a frame of its own: a field that is
    added, renamed or dropped there is to be mirrored in `manner.ts` (`withManner`).
  - `bodies.ts`: `BODIES` (in `body-of.ts`).
  - `drive.ts`: `createDriver`, `DriveInput`, `DriveMood`, and the driver's `poke`, `hop`, `startle`, `brace`, `land`,
    `flashHeat` and `step` (in `lineup.ts`). A new field of `DriveInput` has to be given in `lineup.ts`.
  - `floating.ts`: `disc` (the shadow) and `glowDisc` (the glow, in `lineup.ts`).
  - `@/creature` (`index.ts`): the type `CreatureLive`, and its `creature()` to change body in place (in
    `hooks/use-cinder.ts`).
- **What is copied, not imported:** the light and the room the bodies reflect, and how the floor glow, the halo
  and the sparks answer to heat (the amounts are copied; the colours come from `body.heat`). `lineup.ts` sets them up
  the way `creature/stage.ts` does (that file gives one small canvas for one body and exports no parts). If that look changes there, bring it to `lineup.ts` (`room`, `relight`,
  and the lines after `c.body.draw(f)`).
- **The one shared file that is edited:** `studio/web/src/hooks/use-cinder.ts`. Three places: `skipsCreature` now asks
  `readCharacter()`; a new `dress()` and the two variables above it; in the effect, the creature is dressed before it
  takes Cinder's place, and `onCharacter` is listened to. If the other branch has changed that file, keep theirs and
  put these three back.
- **Tests:** `e2e/tests/characters.creature.spec.ts` runs in the `creature` project because its name ends as that
  project's pattern does. No change to `playwright.config.ts`.
- **Other files touched outside the creature's folder:** `components/studio/frame/account-menu.tsx` and
  `command-menu.tsx` (one row each).
- **A hook added by the interview's wait (2026-11-20, `2026-11-20-interview-v3-design.md`, "Decided for the person" 4).**
  While Studio thinks, the character juggles sparks the page draws (`components/studio/thread/play.ts`), and a body
  with hands has to hold them up and say where they are. This is the second edit this side makes under
  `studio/web/src/creature/` (the first is the palettes' heat value). Every touched place, all additions:
  - `body.ts`: `HandPose` gains `'juggle'`.
  - `drive.ts`: `HANDS.juggle` (both hands raised beside the head, one up as the other comes down); `DriveInput`
    gains the optional `juggle?: boolean`; the pose line reads it after `carried` and `point` and before the mood's
    own pose. It is optional, so `lineup.ts` needs nothing.
  - `live.ts`: `BodyFrame` joins the type import; `lastFrame` is kept beside `inp` and set right after `drv.step`;
    `CreatureLive` gains `juggle(on)`, which sets `inp.juggle` and answers where the two hands are on the page
    (from the hit box, `L.unit`, `size` and the frame's `hands` and `lift`), or null.
  - Outside the folder: `kiln/kiln.d.ts` (`juggle?` on `KilnCinderLive`) and `hooks/character.ts` (forwarded to
    the current body, as `stands` is).
  If the other branch has changed the pose line in `drive.ts` or the tick in `live.ts`, keep theirs and put these
  additions back. Nothing here changes what the creature does when `juggle` is never called.
- **One value in `live.ts` (2026-11-23, `2026-11-20-interview-v3-design.md`, "Decided for the person" 32).** `lastClick`
  begins at `-1e9`, not `0`. A click on the character is answered with a hop at most once a second, counted from the
  last one; counted from 0 on the page's own clock, a click in the first second of a page's life was not answered at
  all. Nothing else in the folder is touched by it.

### Character palettes: the creature's code is edited

Added 2026-11-20 from `2026-11-18-character-palettes-design.md`. This supersedes the first bullet above: the palettes work does edit the creature's folder (five files, listed below) and `hooks/use-cinder.ts` (more than the three places above).

- **Edited by this work, in `studio/web/src/creature/`:**
  - `body.ts`: the `Heat` type, `KILN_HEAT`, and `heat?` on `CreatureBody`.
  - `index.ts`: exports `Heat` and `KILN_HEAT`.
  - `floating.ts`: `HEAT` replaced by `rampOf`, and the ramp as a parameter of `heatCol`; `glowDisc(heat)`; the parts
    passed to `floatingBody` carry `colours?: Heat` (named so, because the parts already have a `heat()` method), and
    the body it returns carries it as `heat`.
  - `bodies.ts`: `heat = KILN_HEAT` on each factory.
  - `stage.ts`: `named(name, heat?)`, and glow, sparks and bounce from the body's `heat`; one `PMREMGenerator` for the
    stage's life (disposed in `dispose`) and the temporary room's geometries and materials disposed after each `fromScene`;
    `setBody` does not rebuild the room while the context is lost (the restore does, from the body it finds).
- **Outside that folder:**
  - `hooks/use-cinder.ts`: the first body through `bodyOf`; the stand-in stays invisible and takes no pointer input in
    a non-Kiln room (palettes spec §3), and shows again on every path where Cinder is the character (load failed, WebGL lost,
    Cinder chosen while the creature loads). Its creature load is a local `load()`, also started when another tab
    chooses another character while Cinder stands in (a page that mounted with Cinder chosen). `hooks/character.ts`:
    `say` drops the stand-in's lines while `hold(true)` (set by `holdPlace`).
  - `components/studio/characters/manner.ts`: `withManner` carries `heat`.
  - `body-of.ts`: passes each character's `Heat`.
  - `components/studio/characters/lineup.ts`: imports `glowDisc` (`@/creature/floating`), and `KILN_HEAT` and `Heat`
    (`@/creature/body`). Each body's halo and floor glow are `glowDisc(body.heat ?? KILN_HEAT)`, one texture per heat
    in a `GLOWS` map; its sparks take `heat.spark`. Its reflected room stays warm and unchanged.

  Every default is today's colour. If the other branch changed these files, keep theirs and put these back.
- **Before landing:** dry-run a merge with `abdulrehman/2026-11-15-live-creature` and record the result. Done
  2026-11-20 (`git merge-tree --write-tree`, which touches no working tree, from the palettes branch at `6a9a0aa5`):
  clean, no conflicting path. That branch has three commits the studio branch lacks (`f58007ff`, `875daf26`,
  `e0403cf0`: pointing at a container, one e2e wait, one spec); none touches `studio/web/src/creature/` or
  `hooks/use-cinder.ts`. Run it again at landing, since either branch can move.

## Decided by the person (2026-11-18)

- Manner only: each character moves and reacts its own way; the words stay the same for all.
- The creature's code is touched as little as possible, and what is touched is written down for the merge.

## Left to the builder

- The numbers in each manner, tuned by eye.
- Where exactly each stands and how large, at each width.
- The exact words of each character's line and the values of its measures (in `cast.ts`).

## UI Contract: characters
UI approved: 2026-11-18

| Screen | Route | Key components |
|--------|-------|----------------|
| Characters | `/characters` (signed-in area; from the account menu and the command menu) | `CharactersView` (`components/studio/characters/characters-view.tsx`): the page head, the line of four places (a real button each), the large name behind them, the words and four measures of the one shown, "Use <name>". `createLineup` (`lineup.ts`): the three 3D characters on one clear canvas the size of the window. Kiln's `k-cinder` portrait for Cinder. |
| The page's character, everywhere else | every page that calls `useCinder` (Home, the workspace) | `hooks/use-cinder.ts` gives the creature the chosen body in its manner (`body-of.ts`, `manner.ts`), or Cinder. |

### Data contracts

No endpoint and no database model. The one piece of state is in the browser:

- `localStorage['studio-character']`: `'gather' | 'clinker' | 'bisque' | 'cinder'` (`lib/studio/character.ts`: `readCharacter`,
  `chooseCharacter`, `useCharacter`, `onCharacter`). Missing or not one of these: Gather, unless the older
  `localStorage['studio-body'] === 'cinder'`, which still means Cinder. Choosing writes the first and removes the second.
- A choice reaches other open tabs by the `storage` event.
- If the choice is one day kept on the server it is one field on the user (the same four values) behind the same four
  functions; nothing else on the page would change.

### What was approved

The stage as built: the canvas is the whole window and holds no character in; the one shown is half as large again with
its name very large behind the line; manner shown as Bounce, Pace, Heat and Weight; poke, carry, throw, entrance,
fidgets; two rows of two under 760px; Cinder alone where 3D cannot be drawn; nothing that moves by itself with reduced
motion.
