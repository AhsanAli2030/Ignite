# Cinder

Cinder is Studio's signature, a piece of coal drawn in pixel art. It shows how Studio is doing at a glance. It comes in two forms:
- **Drawings:** a mark or a portrait placed in the layout.
- **The live Cinder:** one character per page that lives on the screen, sits on things, goes where the work is, and can be picked up.

## Drawings
- **Mark** (`data-cinder="mark"`, a 16×12 grid) for small places: the stage footer, a toast, a project row while it builds.
- **Portrait** (`data-cinder="portrait"`, a 24×19 grid) for moments shown without the live Cinder (specimens, a sleeping preview's still). Every workspace screen and Home use the live Cinder instead.
- Scale by whole numbers only, so every pixel stays sharp. Never set its size in CSS. In the interface the mark is `data-scale="2"` at minimum (32×24px): at 1 its mood can't be read, so scale 1 is for favicons only.

## Moods (`data-mood`)
| Mood | When | What it does |
|---|---|---|
| `idle` | Nothing is running | Graphite. The eyes are dim embers that blink and follow the pointer |
| `listening` | Studio is asking a question, or someone is typing | The eyes open wider and brighten |
| `working` | Studio is making something | The cracks and eyes glow and flicker, and sparks rise one pixel at a time |
| `done` | The first full build, once | It flashes white-hot with a burst of pixels, then cools to graphite |
| `help` | Studio can't get past something alone | The eye slits droop at the ends |
| `asleep` | A preview is asleep | The eyes go dark and a thin wisp of smoke rises |

Setting `data-mood` changes it at once; `done` plays from its start each time it is set.

## Interaction (drawings)
- **The eyes follow the pointer** when it is within about 480px, in idle and listening.
- **Hover** brightens the eyes.
- **Click** (portrait only) puffs a few sparks, at most once a second.
- **`data-cinder-listen="<selector>"`** makes it listen while someone types in a matching field, then settle back after 1.2 seconds. Only fields inside the same `[data-cinder-scope]` container (or themed pane) count, so two Cinders never wake each other.

## The live Cinder
One portrait per page lives in a fixed layer above the content (`pointer-events: none`; only its body takes the pointer), at scale 2 (or 3), with every position on a whole pixel.

```js
var cinder = Kiln.cinder.live({ home: '.k-composer', scale: 2, dozeAfter: 25000 });   // calling it again returns the same one
```
```html
<div data-cinder-live data-home=".k-composer"></div>   <!-- or start it from markup; data-scale, data-doze-after -->
<div class="k-recordcard" data-cinder-perch>…</div>     <!-- a place it may sit: ="left|center|right" or an x offset (negative from the right) -->
```

| Call | What it does |
|---|---|
| `cinder.work(el, { mood })` | Hops onto `el`'s top edge and works there (`mood` defaults to `working`): the cracks and eyes glow, sparks fall onto `el` and its light warms the edge. Resolves `true` when it lands. If `el` is out of sight it works from home, and goes over when `el` comes into view |
| `cinder.home()` | Goes back home (by default the top edge of the composer) and stops following. Resolves when it lands. If home is out of sight (a folded conversation, a closed tab) it stays where it is and goes once home shows |
| `cinder.sit(el)` | Already sitting on `el` at first paint, no hop (for example asleep on the sleep card). Called later, it simply moves there |
| `cinder.follow(target, { mood })` | Keeps perching on whichever element is current: a selector, an element or a function. After two seconds with no match it goes home. `follow(null)` stops |
| `cinder.mood(m)` | `idle`, `listening`, `working`, `done`, `help` or `asleep`. `done` cools back to `idle` by itself |
| `cinder.react(kind)` | `nod` (a tiny hop in place), `delight` (a higher hop, happy eyes, sparks shaken loose on landing), `startle` (jumps back, then settles into `help`), `done` (the white-hot burst, then it cools). Resolves when it's finished |
| `cinder.attend(el, ms)` | Looks at something, such as an error card, for a moment (2.4 seconds by default) |
| `cinder.say(text, { ms, once, asked })` | Says a few words, about the screen, in a small tag beside it (see "What it says"). `ms`: how long it stays once it is shown (long enough to read by default: 1.4 s and 70 ms a character, at least 2.6 s). `once`: a hint, said one time ever in this browser under that name, counted when it is first shown. `asked`: a click on Cinder, said at once, whatever is focused |
| `cinder.hush()` | It stops talking: the line is out and nothing waits (the page it was talking about is gone) |
| `cinder.dozeAfter` | Milliseconds without input before it dozes (25000) |
| `cinder.homeSelector` | Where home is. A later page's `Kiln.cinder.live({ home })` replaces it, so a route that changes the composer keeps the one Cinder |
| `cinder.state()` | `{ x, y (where it is drawn), mode, mood, pose, look, perch, work, shown, busy, hover }`, for tests |

A newer trip replaces an older one, which resolves `false`; reactions never pile up. A newer trip in mid-hop re-targets it in the air: it goes on from where it is on screen, at the speed it has, under the flight's own gravity. It does not lunge: any push beyond gravity is one vector held to a fixed bound (the same on both axes together, eased in and out), so a fall slows over several frames at most and still comes down onto the new perch's edge, landing on the nearest clear part of it it can reach and walking the rest to the place it was sent to. When no arc inside that bound reaches the new perch, the flight goes on as it was, lands on the perch it was heading for (the squash), and the hop to the new perch starts the moment that squash ends; only when there is nothing to land on (the destination is gone, a toss into empty air) does it push off in a standard arc.

### How it lives
- **It sits on things.** Its bottom row rests on the perch's top edge. It rides the perch through scroll, resize and layout changes. When the edge scrolls out of sight it hides, and when the edge comes back so does it.
- **It never covers text or controls.** Before it sits, it measures what is above the edge and nudges along it to a clear spot. If later content lands under it, it shuffles aside. A perch needs about 40px of air above it at scale 2 (Kiln's section rhythm gives exactly that).
- **It hops like it has weight.** Each hop has a crouch (anticipation), a push (the feet stay on the perch for 33 ms or as long as the legs need, never pushing harder than A_LEG, about 7 g, while the body speeds up from rest to the speed it leaves at, and the pose goes crouch, plain, stretch; a perch that moves meanwhile carries it), a stretch frame at takeoff, a parabolic arc with its eyes on where it is going, and a squash frame and settle on landing. Hops take 350–700ms, scaled by distance. A long trip takes two or three hops, using perches on the way as stepping stones. Its shadow stays on the surface it left, then appears on the one it is heading for. Along the same edge it shuffles instead, with a one-pixel bob.
- **The frames are real pixels:** squash drops two rows and doubles two columns, crouch drops one and doubles one, stretch doubles two rows and drops two columns. It leans by shifting its upper rows one or two pixels and redrawing the outline. Nothing is ever scaled.
- **Attention, by priority:**
  1. being carried or hovered;
  2. something it was asked to `attend` to;
  3. someone typing in the composer (it listens, and its eyes follow the text as it grows);
  4. a hovered control nearby;
  5. its work, below it;
  6. the pointer;
  7. otherwise, idle life.

  Its eyes look in eight directions and it leans a pixel toward what it looks at.
- **Idle life:** it looks around, stretches with its eyes shut, and shuffles along its perch. Very rarely, it hops to a nearby perch and back. It blinks at uneven intervals.
- **Dozing:** after 25 seconds with no input and nothing asked of it, it dozes: eyes shut, a wisp of smoke, and a slow breath. Moving the pointer wakes it with a little shake.
- **Direct interaction:**
  - **Hover:** it lifts a pixel and opens its eyes wide.
  - **Press:** it braces at once (the crouch frame, eyes wide), before the hand has moved, and nothing it was doing goes on while the hand is on it (a trip it is asked for waits, and so does a reaction: it runs after the click that lets go). Pressed while it is in the air, it is caught there.
  - **Click:** it hops in place with happy eyes and a few sparks, at most once a second. Rapid clicks make it roll its eyes and shake it off quietly.
  - **Drag:** press and move 4px to pick it up. Touch works the same way.
    - It follows the pointer 1:1 and keeps the grab: wherever on its body it was taken stays under the hand. It hangs two sprite pixels lower, settling there on a spring.
    - Past the window's edge it rubber-bands: the hand draws it out, and it never follows all the way (`Kiln.motion.rubberband`).
    - While carried it dangles in the stretch frame, eyes wide and looking down. It leans with the pointer's speed (the last 100 ms of it), and settles when held still.
    - A small shadow marks where it will land, from where the pointer's speed would take it.
  - **Drop:** the pointer's speed is handed to it. It lands on the perch nearest where that speed would take it (`Kiln.motion.project`): the first perch below that point, else the nearest, else home. A hand that was still lets it fall straight down; a flick throws it. The speed is the body's: past the window's edge, where it is banded, it is the band's rate, not the hand's. Down, gravity does the work; sideways, a spring carries the throw (less damped after a throw), and like every push in the air its push is bounded. A perch above or far across is a flight that leaves from where it is at the speed it has: if gravity can get it there, the speed is kept and gravity sets the time (it comes down onto the edge, never up through it); if only a bounded steering push can, it steers; if nothing in the air can (a perch above it that no push reaches), there is nothing to push against, so it falls and lands first, on the perch below it that it can reach and is nearest where it was going, and goes on from contact with a push-off (none below: it goes on falling as it fades, and comes back at the perch faded in). A toss straight up goes on up at the speed it was let go at, with nothing added or taken away but gravity and, past the window's edge, the band's spring; planning starts at the apex. A release never climbs with nothing under it: a flight that starts at a release is never pushed up. It lands with a squash and a shake, and after a moment returns to its work if it had some.

### What it says
Decided 2026-11-12: Cinder speaks. This replaces the rule "Cinder never speaks" (2026-11-05).

A small tag beside Cinder, in the mono its numbers use, holds a few words. The division is strict: **Studio's words are in the conversation; Cinder's are about the screen** (what just changed, what the person can do, where things stand). Cinder never asks or answers a question of the interview.

| When | Cinder says |
|---|---|
| The first question a person ever sees | "Pick one, or write your own" (once ever) |
| The first wait a person ever sees | "Usually 10 to 20 seconds" (once ever) |
| A wait past 25 s | "Longer than usual, still going" |
| It lands on a piece the answer changed | "New screen", "2 new screens", "Updated" (a website: page) |
| The brief gets enough in it, while the person is here | "Enough to plan now" |
| The person clicks Cinder | Where the brief stands: "62% covered, about 4 to go" |
| A note is added in the App view (pointing at the running app) | "Noted", as the ember it threw lands on the pin |

- Every line is true and comes from a real event or a real number. No small talk, no tips on a timer.
- **One line at a time.** A line that comes while another is said waits for it (the latest waiting line wins); only a line the person asked for (`asked`, a click) is said at once and replaces it. Nothing else is said while the person is typing (a line they asked for is said whatever is focused). A line that comes while the tab is hidden, or with no Cinder on the page, is dropped, and a hint is not used up by it. A line's time, and a hint's count, begin when the tag is first shown: a line that comes while Cinder is in the air or in a hand is shown when it lands, for its full time, if that is within 3 s; a line that could not be shown by then is stale and is dropped (no hint used up), and the one waiting behind it starts with its own 3 s. A page that takes the layer away hushes it, so a line about one page is never said on another.
- **Where it sits.** The tag is the runtime's own element, placed in the same call that places Cinder's body (so it is never a frame behind, and its position is a whole-pixel transform). It is to the right of Cinder, or to its left where the pane Cinder is in (the nearest `[data-pane]`, else the box of the scroller it sits in, else the window) has no room. It steps out (opacity only) while Cinder is in the air or in a hand, and comes back when it lands.
- **Outside the clipped layer.** The layer is clipped to a scroller's box and is `aria-hidden`; the tag is not in it. It has its own fixed, pointer-events-none box inside one `role="status"` region that the runtime makes at mount, above Cinder (`--layer-cinder` + 1) and under every popover, so a line that arrives is announced to screen readers. Cinder itself stays decorative. The tag carries `data-cinder-says` (and `data-side="right|left"`, `data-shown=""|"no"`) while it is the line.
- **Motion.** In over 180 ms from the side Cinder is on (opacity and a little scale, `--ease-out`), out over 120 ms. Reduced motion: the same fade, no scale.
- **Size.** A few words stay on one line; a longer one (a note of up to 48 characters) takes two, in a box at most 240 px wide, and never spills out of it.

### Wiring it to Studio's states (one line each)
| State | Call |
|---|---|
| Page loads | `var cinder = Kiln.cinder.live({ home: '.k-composer' })` |
| Home | at home on the composer; while a project builds, `cinder.work(itsTile)`; typing brings it home to listen |
| Studio asks a question | `cinder.mood('listening')` (typing in the composer makes it listen on its own) |
| A brief piece is being written | `cinder.work(piece)`; when it lands: `cinder.mood('idle'); cinder.react('nod'); cinder.home()` |
| Planning or building | `cinder.follow('.k-stagepiece[data-state="firing"]')`; when the run ends: `cinder.follow(null); cinder.react('delight')` |
| The first full build | `cinder.react('done')` |
| Something failed | `cinder.attend(errorCard); cinder.react('startle')` |
| Fix it for me | `cinder.work(errorCard)`; when fixed: `cinder.mood('idle'); cinder.home()` |
| A preview is asleep | `cinder.mood('asleep')` |
| The first question a person sees | `cinder.say('Pick one, or write your own', { once: 'pick' })` |
| A wait begins | `cinder.say('Usually 10 to 20 seconds', { once: 'wait' })`; past 25 s, `cinder.say('Longer than usual, still going', { ms: 5000 })` |
| It lands on a piece the answer changed | `cinder.say('New screen')` (or the interviewer's own `note`, when it sent one) |
| The brief has enough in it | `cinder.say('Enough to plan now')` |
| A click on Cinder | `cinder.say('62% covered, about 4 to go', { asked: true })` |
| A note is added | `cinder.react('delight')`, an ember to the pin, then `cinder.say('Noted')` (the note being written: `cinder.work(seat, { mood: 'listening' })`, `cinder.attend(field)`, and a `react('nod')` when the person stops for a moment) |
| The page it talked about is gone | `cinder.hush()` |

### Rules
- **One per page.** A page with the live Cinder drops its static marks and portraits (for example the ErrorCard's mark and the stage footer's mark), so it is never twice in one view.
- **Gather takes its place when 3D can run.** On Home and in the workspace, Gather (the 3D creature, `studio/web/src/creature/`) stands in for the live Cinder through the same calls; the live Cinder is what shows until Gather is ready and whenever it cannot run (no WebGL, its code did not load, its context lost twice). "One per page" counts both: never Cinder and Gather drawn together, and the static marks step aside for either.
- **Gather's layer is Kiln's too.** The classes Gather draws into are in Kiln's Cinder part, so the app's CSS never styles them: `k-creature-layer` (the fixed, click-through layer; `hidden` fades it out over 180 ms, and `display: none` lands at the end of the fade), `k-creature` (the body, faded in over 180 ms, moved by transform), `k-creature__hit` (the hit box over it: `grab`, `grabbing` with `data-pressed`, takes no pointer with `data-out` on the body or `hidden` on the layer), `k-creature__mark` (where it will land when let go) and `k-creature__w` (a word of a spoken line, `data-off` until it is said). The layer's z-index is `--layer-creature`, else `--layer-cinder` (30): a page that seats the character over a popover sets `--layer-creature` on an ancestor.
- **Its hit box keeps its cursor.** The live Cinder's `k-cinder-live__hit` and Gather's `k-creature__hit` carry `data-own-cursor`, so a page-wide cursor mode (the pointing arrow while a person aims at the app) leaves them their `grab`.
- **Perches are surfaces people look at:** the composer, brief pieces, record cards, stage pieces, an error card. Never a button, a menu or the top bar.
- Its mood must tell the truth about what Studio is doing.
- It is decorative (`aria-hidden`). What it says is announced by the tag's own `role="status"` region; the words in the conversation are Studio's, and the two never say the same thing twice.
- **Layer:** `z-index: var(--layer-cinder, 30)`, above sticky bars and below popovers, dialogs, toasts and tooltips.
- **A route change is a fade, never a cut:** a page that takes the layer away fades Cinder out over `--dur-base` before it is gone, and the next page's home fades it in over the same time with the same curve. In the air it goes on falling, under gravity and the band's spring, while it fades.
- **Reduced motion:** no hops (it fades out and in at the new perch), no idle fidgets, no shakes, no sparks. Moods still show, and it can still be carried.
- **Performance:**
  - Sprite frames come from the shared ticker at about nine a second, and redraw only when the frame changes.
  - rAF runs only while it moves, is carried, or its perch moves.
  - Positioning is `translate3d` in whole pixels; only transform and opacity are ever animated (its shadow is scaled, never resized).
  - Nothing runs in a hidden tab. A tab that goes hidden stops it; back, if its place moved meanwhile, it is simply there, faded in.
  - A perch that moves is followed: 1:1 while it is scrolled, dragged, animated, resized or moved by script frame after frame (a style or class change at or above the perch is noticed at once), and a perch that jumps (a relayout) is eased along on a spring, never a snap. A perch that is drawn again in the same place changes nothing (the work goes with it); one that is gone sends it home in the same frame. So anything it may sit on (a pane, a map node, the composer, a toast, a card) moves by a CSS transition, by `Kiln.motion.run` or by a live resize, which it sees from the first frame, and never by `element.animate()`: it is noticed only at its next 110 ms beat, and Cinder trails by tens of pixels. (Studio's panes, toasts and swapping sides follow this; `e2e/tests/motion.spec.ts` rides one perch of each kind.)
  - Its body, not only its edge, has to be inside the scroller it sits in, and while it rests in a scroller (or hops in place on its perch, or flies between two perches of that scroller from rest) the whole layer is clipped to the scroller's box (the wisp, the burst and a hop in place included), so nothing of it is drawn over what lies above, and it fades out clipped as the perch leaves. A body carried or dropped, or in a flight that began outside the box, is never clipped.

## Rules (drawings)
- **Where it appears:** Home's empty state, Home beside the composer while drafting, the stage footer while Studio works, the first finished build, a sleeping or failed preview, and empty states in the Technical views.
- **Where it doesn't:** never beside every message, never as an avatar for Studio, never in buttons or menus, never twice in one view.
- Cinder says a few words about the screen, in a small tag (`cinder.say`, see "What it says"); never a sentence of the conversation. The words beside it in the conversation are Studio's, in the normal voice.
- Its colours are its own and do not follow the theme; it reads on light and dark.
- **Accessibility:** it is decorative (`aria-hidden`) unless it carries `data-label`, which makes it an image with that name. What it says is in a `role="status"` region as text.
- **Reduced motion:** it holds still in its mood; done shows the cooled state.
- One shared ticker drives every Cinder at about nine frames a second. Cinders off-screen or in a hidden tab don't draw.

## Markup
```html
<span class="k-cinder" data-cinder="mark" data-mood="working"></span>
<span class="k-cinder" data-cinder="portrait" data-scale="6" data-mood="idle" data-cinder-listen=".k-composer"></span>
```
