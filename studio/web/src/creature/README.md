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

- `live.ts`: the behaviour. Where it is, trips between perches, what it looks at, being carried, dozing, speaking. It never looks inside a body.
- `drive.ts`: mood and events turned into the numbers of one `BodyFrame`. `place.ts`: how much room there is above a perch's edge (up to the text or control over it), and where on the edge there is most.
- `stage.ts`: the three.js scene, camera and canvas. It is a chunk of its own (loaded by `live()`), so none of three.js is in a page's first load.
- `body.ts`: the contract. `bodies.ts`: Bisque, Clinker and Gather. `floating.ts`: what the three share (two hands floating beside a painted face).
- `says.ts`: the tag. Its layer (`.k-creature-layer`, body `.k-creature`, hit box `.k-creature__hit`) is Kiln's, in `design/kiln/parts/01-cinder.css` with the Cinder README; `live.ts` builds the elements.

## Tight spots: it peeks

Where there is less room above the perch's top edge than its height (up to the nearest text or control, or the top of the window, less a 6 px gap), it sits lower by the difference and nothing of it is drawn under that edge: it stands behind the piece and looks over it, and never covers anything.
The room is `roomAt` in `place.ts` (the same "text or a control" as `covered`); the cut is the layer's `clip-path`, the hit box is the part that shows, and `sink` in `live.ts` is the one spring that sinks and rises it (set, under reduced motion). A hop never lifts it above its room; carried, it is whole.
`peek` is in `BodySize` (world units from the top of the body down through the bottom of its eyes, wide open; default all of it), and is `layout.peek` in px: how much must show for its eyes to be seen.
If they would not at full size it is drawn smaller: the largest of 1, .9, .8, .7 and .6 at which they show (`sizeAt`, the room measured for that footprint), else .6. A size it already has is kept until the room passes its threshold by 3 px (a fresh choice needs the exact one). `size` in `live.ts` is a spring (set, under reduced motion) scaling the canvas about the point it stands on, and `lay()` is the one place the page reads the body's layout at that size; in the air it is 1.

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

`/dev/creature` (mock mode only: a 404 elsewhere) is a small workspace with a control strip that makes every call of `live()` and every body, and `window.creature` for the console.

## When it cannot run

`live()` rejects with `CreatureUnavailable` and a reason: `kiln` (no `window.Kiln.motion`), `chunk` (its code did not load), `webgl` (no context), `body` (the body's factory threw).
The hook then keeps Cinder and does not try again until the page is reloaded. A WebGL context lost once comes back; lost a second time, the creature takes itself off the page,
calls `onUnavailable`, and the hook swaps Cinder back in where the work is. In none of these does the person see an error: Cinder is there.
