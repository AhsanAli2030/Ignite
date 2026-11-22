# The creature (Gather)

Studio's on-screen character, drawn in 3D with three.js. It does what Cinder (Kiln's 2D sprite, `design/kiln/project/components/Cinder/`) does:
it sits on perches, works on a piece, listens, sleeps, is picked up, and says short true lines in a tag. A page cannot tell which of the two
it is talking to. Cinder is what shows first, and what shows whenever the creature cannot run.

## Pages reach it only through `useCinder`

`hooks/use-cinder.ts` is the one door. A page calls `useCinder('<home selector>')` and gets a `KilnCinderLive` (`work`, `home`, `sit`, `follow`,
`mood`, `react`, `attend`, `say`, `hush`, `state`). `hooks/character.ts` keeps one character for the page whose calls go to the current body: Cinder
first, then the creature once its code has loaded and WebGL works (`swap` carries over the home, mood, place and follow, and waits while Cinder is
in a hand). Never import `@/creature` from a product page or component: only the hook does (the playground below drives `live()` itself, to show every call). `{ only: 'cinder' }` keeps the creature off one page.

## Pointing

The body has two calls for it, and the page's own code (`components/studio/workspace/use-pointing.ts`) does the rest. `point(el)` goes to the nearest `data-cinder-perch` around `el` (so a section is pointed at from its page), else to `el` itself, as `work` does, and holds the pointing pose along the edge it stands on, toward `el`; where it cannot show itself standing there (no room above that edge), it points from home. It lasts until a later `work`, `home` or `follow`. `onDrop(x, y)` is asked when it is let go (x, y: the pointer): the element it answers is a piece pointed at; it lands on the nearest `data-cinder-perch` around that piece if it can show itself standing there, else where it would land by itself and points at the piece from there; null is where it would land by itself. Cinder has neither: the hook then uses `work`, and nothing is asked on a drop. A perch marked `data-cinder-small` is stood on at the smallest size whatever the room (the spot where the person let it go, and the seat in the note being written), and it shrinks on the way there, not after it lands. A perch marked `data-cinder-top="12"` keeps that many px under the window's top clear: its room above is measured from there, so the body is never cut by the window. `stands(el)` says whether it can show its eyes standing on `el` at its smallest size; the page keeps it at home when it cannot (the line over a pane, follow-work.ts). A field it is asked to `attend` is looked at where the cursor is (the end of the words), not at its middle, and no hand points at it.

## Files

- `live.ts`: the behaviour. Where it is, trips between perches, what it looks at, being carried, being left alone, speaking. It never looks inside a body.
- `emote.ts`: left alone, the same for every character (pure): the ladder and the picker of emotes. `live.ts` and the line of characters (`components/studio/characters/lineup.ts`) run it.
- `drive.ts`: mood and events turned into the numbers of one `BodyFrame`. `place.ts`: how much room there is above a perch's edge (up to the text or control over it), and where on the edge there is most.
- `stage.ts`: the three.js scene, camera and canvas. It is a chunk of its own (loaded by `live()`), so none of three.js is in a page's first load.
- `body.ts`: the contract. `bodies.ts`: Bisque and Gather. `floating.ts`: what the two share (two hands floating beside a painted face).
- `says.ts`: the tag. Its layer (`.k-creature-layer`, body `.k-creature`, hit box `.k-creature__hit`) is Kiln's, in `design/kiln/parts/01-cinder.css` with the Cinder README; `live.ts` builds the elements.

## Tight spots: it peeks

Where there is less room above the perch's top edge than its height (up to the nearest text or control, or the top of the window, less a 6 px gap), it sits lower by the difference and nothing of it is drawn under that edge: it stands behind the piece and looks over it, and never covers anything.
The room is `roomAt` in `place.ts` (the same "text or a control" as `covered`); the cut is the layer's `clip-path`, the hit box is the part that shows, and `sink` in `live.ts` is the one spring that sinks and rises it (set, under reduced motion). A hop never lifts it above its room; carried, it is whole.
`peek` is in `BodySize` (world units from the top of the body down through the bottom of its eyes, wide open; default all of it), and is `layout.peek` in px: how much must show for its eyes to be seen.
If they would not at full size it is drawn smaller: the largest of 1, .9, .8, .7 and .6 at which they show (`sizeAt`, the room measured for that footprint), else .6. A size it already has is kept until the room passes its threshold by 3 px (a fresh choice needs the exact one). `size` in `live.ts` is a spring (set, under reduced motion) scaling the canvas about the point it stands on, and `lay()` is the one place the page reads the body's layout at that size; in the air it is 1.

## Left alone

Each character plays, drowses, sleeps and wakes in its own way (design `docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md` §4.8, §11.5, §11.6). `live.ts` runs one ladder (`emote.ts`) on an idle clock:

- calm until 20 s; then an emote every 12 to 25 s (start to start), one at a time; drowsy at 90 s (after an emote playing then ends); asleep at 2 min (`dozeAfter`, 120 000 ms). Every time is a fraction of `dozeAfter`, so the playground's "Doze soon" (3 s) and "Alone, 30 s" compress all of it.
- Two clocks. Explicit activity (a press, a key, scroll or wheel, typing, a resize, and every Studio call: `mood`, `work`, `point`, `home`, `follow`, `react`, `attend`, `say`, `speak`, `juggle`, `reach`, `cue`) starts the clock over and wakes a drowsy or sleeping character; Studio's calls also let go of an emote playing. A pointer move is presence: it wakes a sleeper back to the emote phase (20 s) and otherwise holds the clock at no more than 60 s, so someone moving the pointer never sees it fall asleep.
- The clock holds while something holds the character (work, speech, a trip, a hand, the play) and while it wakes. Studio's `asleep` mood puts it to sleep until Studio lets go.
- Out of sight it is not drawn: an emote playing is let go, the ladder goes on, and it is looked at every 250 ms (drowsy, waking, a reaction or a light moving draw at the full rate only while it is seen).
- The picker (one per body): by weight (each drawn by the square of its weight, which the no-repeat rule otherwise evens out), never one of the last `floor(n / 2)` picks, never one that would not end before drowsy, never one that `needs` a bar where the page has none (no `.k-trail__chip`; the line of characters has none), and the pointer-aware one (`EmoteDef.pointer`) when the pointer is within 260 px and moved in the last 1.2 s, turned to the pointer's side. Each pick has its own side, size and speed; it names no kind (`kind` -1), so the body's ways pick one (an explicit `emote(id, o)` may name it).
- It writes `rest`, `restT` and `emote` into every frame, and `woke` ('pointer' or 'studio') on the one frame it starts waking; the body's ways draw them (`components/studio/characters/<name>-ways.ts`). An emote ends at its `EmoteDef.dur`. A body with no emotes dozes as before: the driver's `asleep` mood, a startle when the pointer wakes it. (Having emotes is what says a body draws its own drowsy, asleep and waking: `CreatureBody` has no member for that, so a body given emotes must also draw its rest from the frame.)
- Reduced motion: no emotes; the rest of the ladder runs, and each character's asleep is its own still pose.

The line of characters runs the same picker on its showcase clock: emotes from 6 s (the first between 6 and 10.5 s), 6 to 13 s apart, drowsy at 25 s, asleep at 30 s; a pointer moving within 260 px (or anywhere, for the one brought forward) is presence, and a hand on one or the pointer on its place is activity.

## Trips, the perch and light

- A trip (`glideTo`) reads the body's `trip`: from rest, its head goes first for `lead` seconds (the frame's `trip` is `'look'`, and its eyes go to just over where it is going), then it moves (`'go'`) on the position spring with its `damping` (today's .86, .78 thrown; Bisque's .72, a small overshoot). No `trip`: today's glide.
- Arriving, it presses its perch softly through `touch.hit`, once per trip (not when it shuffles along an edge): by the body's `trip.press` (Bisque's: straight down, 80 + .22 of the glide's peak speed, at most 500 px/s, 6 px under the perch's top), else Gather's (mass 2.5, 4 px under the top, a quarter of its speed across and .175 of the peak speed down).
- The body's `lights` (as drawn) light its perch through `touch.light`, one light each; a frame where none moved or changed writes nothing (`touch.paintKey`). The body's `knock` hits the perch, once. Perches are measured with `touch.rectOf`, so a hit never moves what it measures. The line of characters has no perches: the lights brighten each one's floor glow, and a knock has nothing to hit.
- The driver takes the body's own numbers (`drive`): the rate its eyes follow, its squash spring's damping with a snap still, and `blink: false` (no blinks of its own: the body draws them). It writes `gaze`, what it looks at on purpose (`inp.look`), never its glances or a mood's stand-in look.
- `reach` sends a hand where it will be drawn on the page point: it undoes the turn and the side step of the body's `object` and the height the body adds to a hand as it draws it (read off a hand that has arrived: its `palms` against where it was sent). `attend` never makes it point while the page holds its hands (`juggle(true)`, or a hand sent by `reach`): only its eyes go.

## `CreatureBody`

A body is `{ object, size, draw(frame), setLight?(light), dispose() }` and nothing else reaches into it.

- `object`: a three.js `Object3D`, its middle at the origin, +y up, +z toward the viewer. `size`: its box in world units; the camera, the hit box and the clear-spot check come from it.
- `draw(frame: BodyFrame)`: called every frame it is on screen. Read the frame, do not keep it. It carries eyes (`open`, `look`, `arc`, `droop`), mouth (`mouth`, `mouthWide`, `smile`), `heat`, `breathe`, the turn of the head (`turn`, `pitch`, `roll`), `lift`, `hop`, `squash`, the two `hands` (or `pose` by name) and `carried`. `time` is held at 0 for reduced motion.
- `dispose()` frees everything the body made.

A new body implements this directly (`src/app/(studio)/dev/creature/plain-body.ts` is a pearl that does, with no hands) or with `floatingBody` in `floating.ts`.
To register one, add it to `BODIES` in `bodies.ts` and to `CreatureName` in `body.ts`; `live({ creature })` also takes a function that makes the body (it may load a model first).

## Forcing Cinder

`localStorage['studio-body'] = 'cinder'` keeps the creature off every page, and its code is not even requested. Remove the key to let it take over again.
The e2e fixtures set it for every spec except the ones that look at the creature (`body: 'gather'`).

## Playground

`/dev/creature` (mock mode only: a 404 elsewhere) is a small workspace with a control strip that makes every call of `live()` and every body: each cue, each emote of the body it wears, a hold on the ladder ("Left alone"), and "Doze soon" (3 s) and "Alone, 30 s" to watch the ladder. `window.creature` is the creature, and `window.dressed(name)` makes a character's body for `creature.creature(...)` from the console.

## When it cannot run

`live()` rejects with `CreatureUnavailable` and a reason: `kiln` (no `window.Kiln.motion`), `chunk` (its code did not load), `webgl` (no context), `body` (the body's factory threw).
The hook then keeps Cinder and does not try again until the page is reloaded. A WebGL context lost once comes back; lost a second time, the creature takes itself off the page,
calls `onUnavailable`, and the hook swaps Cinder back in where the work is. In none of these does the person see an error: Cinder is there.
