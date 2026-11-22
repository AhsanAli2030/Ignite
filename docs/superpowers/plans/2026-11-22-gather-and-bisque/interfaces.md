# Frozen interfaces: Gather and Bisque (after Task 2, F0b)

Written by Task 2 (F0b). Everything below is frozen for Tasks 3 to 9: a lane builds against it, and a change goes through
the controller. Paths are under `studio/web/src/` (S). Line numbers are at Task 2's commit.

The design is map §2 ("Minimal interface additions"), with the brief's changes and the additions listed in
"Added beyond map §2" at the end. Where this file and the map differ, this file is right.

## 1. Exported signatures added in this task

### S/creature/body.ts (frozen)

| Line | Signature |
|---|---|
| 20 | `export type Rest = 'awake' \| 'drowsy' \| 'asleep' \| 'waking'` |
| 23 | `export interface EmoteDef { id: string; weight: number; dur: number; pointer?: boolean }` (`dur`: seconds, the longest it takes) |
| 32 | `export interface EmoteNow { id: string; t: number; dir: 1 \| -1; size: number; speed: number; kind: number }` (`t`: seconds on its own clock, real time × `speed`) |
| 51 | `export interface Cues { blink; open; shut; recoil; wind; joy; wide; dip: number }` |
| 52 | `export type Cue = keyof Cues` |
| 62 | `export interface OwnFrame {}` (each character adds its own fields; see §3) |
| 111 | `BodyFrame.aim: [Vec3, Vec3]` |
| 113-114 | `BodyFrame.rest: Rest; restT: number` |
| 116 | `BodyFrame.emote: EmoteNow \| null` |
| 118 | `BodyFrame.trip: 'look' \| 'go' \| null` |
| 120 | `BodyFrame.cue: Cues & { v: Cues; dir: number }` |
| 122-125 | `BodyFrame.lid, dim, glow, shiver: number` |
| 127 | `BodyFrame.head: { turn: number; lean: number; hatch: number; light: number }` |
| 129 | `BodyFrame.reach: [Vec3 \| null, Vec3 \| null]` |
| 131 | `BodyFrame.own: OwnFrame` |
| 135 | `export const newFrame = (): BodyFrame` (every field at rest; the driver and the manners make their frames with it) |
| 189 | `CreatureBody.emotes?: readonly EmoteDef[]` |
| 191 | `CreatureBody.trip?: { lead: number; damping: number; thrown: number }` |
| 193 | `CreatureBody.top?: Vec3` |
| 195 | `CreatureBody.frost?: { x; y; rx; ry; sx; sy; roll; a: number } \| null` |
| 197 | `CreatureBody.lights?: readonly { at: Vec3; power: number; color: string }[]` |
| 199 | `CreatureBody.knock?: { at: Vec3; v: [number, number]; mass: number } \| null` |
| 201 | `CreatureBody.bits?: readonly { at: Vec3; d: number; a: number }[]` |

S/creature/index.ts exports the new types: `Cue`, `Cues`, `EmoteDef`, `EmoteNow`, `OwnFrame`, `Rest`.

Units and meanings:
- World units are from the body's middle, x right, y up, z toward the viewer, the same space as `BodyFrame.hands`
  (the lift and the bob are added when placed). One world unit is `stage.layout.unit` px at size 1 (about 36 px).
- `lights[].at[2]` is the light's height in front of the page, in world units. The stage's owner multiplies it by px per
  unit for `touch.light().set(x, y, z, power)`.
- `knock` is non-null only after the draw in which the touch happens. `v` is px/s, y down. The stage's owner hits the
  perch (Bisque's tidy nudges its perch).
- `bits`: `d` is a diameter in page px; `a` is opacity.
- `frost` is read after a draw.

### S/creature/floating.ts (L2 owns the file; the parts below are frozen, L1 relies on them)

| Line | Signature |
|---|---|
| 25 | `FaceState` gains `lid: number; dim: number; own: OwnFrame` |
| 46 | `makeFace(draw: FacePainter, extra?: (f: BodyFrame) => string)`: the key now has `lid` and `dim`; `extra` adds what else the painter reads |
| 82 | `FloatingParts.motion.servo?: { response: number; damping: number; hold: number }` (type only; L2 builds it, run on `f.aim`) |
| 84 | `FloatingParts.place?(d: Placing, f: BodyFrame): void`: the body's own say in how it is placed, before anything is placed |
| 96 | `export interface Placing { bob; squash; breath; stretch; lift; x: number }` |

`floatingBody` places the body with height `(1 + squash + breath) * (1 + stretch)` and width `1 / sqrt` of that, the
body at `lift + bob`, the hands at `lift + .6 bob`, and everything at `x`. Gather's sleep level, stretch and side step
(contract-gather §3.6, §9) and Bisque's sleep sink (contract-bisque §2.5) go through `place`. Hands may be any
`Object3D`; L1's frost hands are `Group`s holding the .19 mesh, so `hand.scale.x` scales the group.

### S/creature/drive.ts (L7 owns it)

| Line | Signature |
|---|---|
| 73 | `DriveInput.reach?: [Vec3 \| null, Vec3 \| null]` (world units) |
| 171-173 | the driver writes `frame.aim` (the pose's targets before easing) and `frame.reach` |

A reaching hand's target replaces its pose's, and it is eased as a pose is (rate 11).

### S/components/studio/characters/manner.ts (frozen)

| Line | Signature |
|---|---|
| 17 | `export interface Ways { readonly emotes: readonly EmoteDef[]; readonly trip?: CreatureBody['trip']; shape(out: BodyFrame, f: BodyFrame, dt: number): void }` |
| 46 | `Manner.ways?: () => Ways` (made once for each body that wears the manner) |
| 53 | `export const MANNERS: Record<CreatureName, Manner>` (Gather is an identity manner) |
| 69 | `withManner(body, m)`: hands on every frame field; forwards `emotes` and `trip` (the ways' first), `top`, `frost`, `lights`, `knock`, `bits` as getters; calls `ways.shape(out, f, dt)` after its own shaping |

- A reaching hand (`f.reach[i]`) and its `aim` are not scaled by `Manner.reach`. A posed hand's `aim` is scaled like the hand.
- `heat.cool` 0 means no heat is held.
- Gather's manner is a true identity. A check over 20 000 random frames, including dt 0 and sudden heat drops, found 0
  frames that differ.

### S/components/studio/characters/{gather-ways,bisque-ways,body-of}.ts

| File:line | Signature |
|---|---|
| gather-ways.ts:7 | `export const gatherWays = (): Ways` (stub: no emotes, `shape` does nothing). L1 owns it. |
| bisque-ways.ts:7 | `export const bisqueWays = (): Ways` (stub). L2 owns it. |
| body-of.ts:12 | `bodyOf(name)` wraps both characters: `withManner(BODIES[name](HEAT[PALETTE_OF[name]]), MANNERS[name])` (frozen) |

### S/creature/live.ts: `CreatureLive` (L7 owns the file; the members are frozen)

| Line | Signature |
|---|---|
| 65 | `cue(kind: Cue, v?: number): void` |
| 67 | `top(): [number, number] \| null` |
| 69 | `at(p: Vec3): [number, number] \| null` |
| 75 | `reach(side: 0 \| 1, to: (() => [number, number] \| null) \| null, z?: number): [number, number] \| null` |
| 77 | `emote(id: string \| null, o?: { dir?: 1 \| -1; size?: number; speed?: number; kind?: number }): void` |
| 79 | `emotes(): readonly EmoteDef[]` (CreatureLive only) |
| 81 | `rest(r: Rest \| null): void` (CreatureLive only) |
| 123 | the stage's `backdrop` goes in the page just before the creature's layer, and `front` just after it |
| 454 | every frame, drawn or not: `stage.follow(group.style.transform, group.style.opacity, clip, layer.hidden)` |
| `state()` | gains `rest` |

What live.ts does with them now:
- `cue` counts into every drawn frame's `cue`. `v` is stored per kind, and `dir` is the last recoil's `v`.
- `emote` plays a body's emote (by `CreatureBody.emotes`) until `t > dur`, at the full draw rate. It does nothing
  under reduced motion, and a body swap ends it.
- `rest` holds `frame.rest`. Without a hold, `rest` is `asleep` while today's doze is on, else `awake`. `restT` counts
  drawn seconds since `rest` changed. While drowsy or waking it draws at the full rate.
- `reach` turns the page point into world units each drawn frame and hands it to the driver.
- `top` and `at` project like `juggle`. They do not turn the point with the body.

### S/creature/stage.ts (L1 owns the file; these members are frozen, live.ts calls them)

| Line | Signature |
|---|---|
| 87 | `backdrop: HTMLElement`, `front: HTMLElement`: the stage's own layers (`div.k-creature-backdrop`, `div.k-creature-front`), hidden and empty; `dispose()` removes them |
| 114 | `follow(transform: string, opacity: string, clip: string, hidden: boolean): void` (no-op) |

They sit beside `.k-creature-layer`, not in it. A clip or a fade on the layer would make it a backdrop root, blind to
the page (map H6, contract-gather H1). A hidden layer fades over 180 ms (Kiln's `.k-creature-layer[hidden]`), and
`follow` says `hidden` at once.

### S/creature/frost.ts (new stub; L1 owns it)

| Line | Signature |
|---|---|
| 11 | `placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void` (no-op) |

lineup.ts:176 calls it for every body that has `frost`. The element is made on first use: a hidden, fixed div just
before the canvas. `unit = zoom * fit * size`, and `(cx, cy) = middle(c)` in page px.

### S/creature/emote.ts (new stub; L7 owns it and every caller of it)

| Line | Signature |
|---|---|
| 11 | `picker(defs: readonly EmoteDef[], rnd?: () => number): { next(room: number, pointerNear: boolean): EmoteNow \| null }` (stub: always null) |
| 20 | `ladder(dozeAfter: () => number, o?: { emoteAt?: number; drowsyAt?: number; gap?: [number, number] }): { step(dt, idleMs, free): { rest: Rest; restT: number; emoteDue: boolean }; wake(): void }` |

The ladder stub is today's doze: `asleep` when `free` and `idleMs > dozeAfter()`, never an emote. It is not wired into
live.ts yet. L7 may add members to it, because only L7's files use it. Task 9's tests need a pointer-presence call,
since the idle clock is set to 20 s and held at 60 s.

### S/kiln/kiln.d.ts (frozen): `KilnCinderLive`

| Line | Signature |
|---|---|
| 20 | `state()` gains `rest?: Rest` |
| 44-52 | optional `cue?`, `top?`, `at?`, `reach?`, `emote?`, with the same signatures as `CreatureLive` |

### S/hooks/character.ts (frozen)

| Line | Signature |
|---|---|
| 16, 29, 49 | `dozeAfter` is carried to the next body only when a page set it (map H2) |
| 36-40 | getters `cue`, `top`, `at`, `reach`, `emote`, bound to the current body, as `juggle` is (map H4) |

### S/lib/studio/touch.ts (new stubs; L3 owns the file; the export list is frozen)

| Line | Signature | Stub |
|---|---|---|
| 11 | `interface Light { set(x, y, z, power): void; on(els: readonly Element[]): void; color(c: string): void; off(): void }` | |
| 25 | `light(color: string, on?: readonly Element[]): Light` | a light that does nothing |
| 30 | `hit(el, x, y, vx, vy, mass, card?: Element \| null): void` | nothing |
| 33 | `rectOf(el: Element): DOMRect` | `getBoundingClientRect()` |
| 40 | `peak(power, z): number` | 0 |
| 42 | `falloff(d, z): number` | 0 |
| 44 | `massOf(w, h): number` | 0 |
| 46 | `cap(v, amp, response): number`: the prototype's `m = amp * 2 pi / response; m * tanh(v / m)` | 0 |
| 48 | `hostsFrame(el: { readonly tagName: string; querySelector?(s: string): Element \| null }): boolean` (a plain object passes: touch.test.ts needs no cast) | false |
| 50 | `composeGive(base: { translate: [number, number]; rotate: number; scale: number }, give: { tx; ty; rz; p: number }): { translate: string; rotate: string; scale: string }` | empty strings |
| 55 | `paintKey(lights: readonly { x; y; z; power: number }[]): string` | '' |

### S/components/studio/thread/fling.ts (new; L4 owns it, with fling.css and workspace/ember.ts)

| File:line | Signature |
|---|---|
| fling.ts:13 | `interface Fling { kind: 'spark' \| 'ember' \| 'catch'; from: Pt; to: () => Pt \| null; target?: Element \| null; lit?: readonly Element[]; landed: () => void }` |
| fling.ts:33 | `fling(who: Character, f: Fling): () => void` (returns stop) |
| play.ts:50 | `throwSpark(from: Pt, to: () => Pt \| null, landed: () => void, who: Character, target?: Element \| null): void` (wrapper; L5 owns play.ts) |
| ember.ts:11 | `throwEmber(from, to: () => [number, number] \| null, landed, who: Character, lit?: readonly Element[]): () => void` (wrapper) |

The behaviour now is today's two throws, moved unchanged. A `spark` or a `catch` is today's spring-pulled spark, which
keeps going to the last point when `to()` is null. An `ember` is today's ember, which goes to the window's middle when
`to()` is null, as use-pointing's old `to` did. fling.ts imports `MANNER` from play.ts, and play.ts imports `fling`: a
cycle used only at call time, which is safe.

### S/components/studio/thread/play-style.ts (new, types only, frozen)

| Line | Signature |
|---|---|
| 11 | `export type Pt = [number, number]` |
| 14 | `interface PlayCtx { c; who; t; h; palms; top; homed; roof; fly; rail; railEl; floor; floorEl; chips(); nod() }` |
| 44 | `interface PlayStyle { add; skip; high; tower; readonly busy; frame(x, dt); bat(x, e); take(x): Pt \| null; home; end(x, glad): boolean; dispose() }` |
| 66 | `export type MakeStyle = () => PlayStyle` |

The style modules, by name:
- `thread/play-juggle.ts` exports `juggleStyle: MakeStyle` (L5).
- `thread/play-bisque.ts` exports `bisqueStyle: MakeStyle` (L6).
- Task 10 wires `bisqueStyle` into the shell's dispatch.

### The call sites (moved in this task; frozen after it)

| File:line | Now |
|---|---|
| views/brief-view.tsx:357 | `throwSpark(p.take(), () => (to.isConnected ? spotOf(to) : null), ..., readCharacter(), to)` |
| views/brief-view.tsx:393 | the catch: `fling(who, { kind: 'catch', from, to: () => c.top?.() ?? headOf(c), landed: give })` |
| dev/interview/wait-lab.tsx:87 | the catch, the same way |
| dev/interview/wait-lab.tsx:105 | `throwSpark(p.take(), () => (el.isConnected ? midOf(el) : null), ..., readCharacter(), el)` |
| workspace/use-pointing.ts:523 | `throwEmber(from, to, landed, readCharacter(), app ? [app] : undefined)`; `to` returns null when the frame or the pin's place is not known (map H9) |

- The CSS is imported where the code runs:
  - `thread/fling.css`: brief-view, wait-lab and use-pointing;
  - `thread/play-bisque.css`: brief-view and wait-lab.
- The catch goes to `top()` once a body has a `top`. Until then it goes to today's point: 22 px over where the character
  stands. A body's `top` is where an answer comes to it (map §2: "Where a thought comes to it").

### The playground (`app/(studio)/dev/creature/playground.tsx`; L7 owns it after this task)

- Its bodies come from `bodyOf` (map H14), loaded when asked for.
- It has a Cue row (each kind, sent with its `v`), an Emote row (`emotes()` of the body it wears; "none yet" until the
  ways have emotes), and a "Left alone" switch that holds `rest`.
- `window.creature.emote(id, { kind, dir })` and `window.creature.rest('drowsy')` work from the console.

## 2. Which lane owns which stub

| Stub | Owner | It fills |
|---|---|---|
| creature/gather.ts (moved from bodies.ts) | L1 | frost, face, `top`, `lights`, `knock`, `bits`, `place` hook |
| creature/stage.ts `backdrop`, `front`, `follow` | L1 | placing and blending the frost; drawing `bits` for the live creature |
| creature/frost.ts `placeFrost` | L1 | the lineup's frost |
| characters/gather-ways.ts | L1 | emotes and their metadata, drowsy, asleep, wake, `trip` metadata |
| creature/bisque.ts (moved from bodies.ts) | L2 | lid chain, knob, eyes, `top` (antenna tip), `lights`, `knock` |
| creature/floating.ts `motion.servo` | L2 | the servo on `f.aim` (keep `place`, `Placing` and the face fields) |
| characters/bisque-ways.ts | L2 | the lid leads, the hatch and the antenna, cues, emotes, low battery, standby, boot, `trip` metadata |
| lib/studio/touch.ts | L3 | everything |
| thread/fling.ts, fling.css, workspace/ember.ts | L4 | each character's flight, the landings (`s-land`), lights and hits |
| thread/play.ts, play.css, new play-juggle.ts | L5 | the shell's dispatch; `juggleStyle` |
| new thread/play-bisque.ts, play-bisque.css | L6 | `bisqueStyle` |
| creature/emote.ts, live.ts, drive.ts, lineup.ts, playground.tsx, README | L7 | the ladder and picker, trips, the perch glow (from `lights`), the arrival hit, `knock` into `touch.hit`, `bits` in the lineup |

## 3. Frame fields: who writes them, who reads them

| Field | Written by | Read by |
|---|---|---|
| today's fields (`open` … `carried`) | the driver (drive.ts, L7) | the manner; the ways may change any in `out` |
| `aim` | the driver: the pose's raw targets | floating.ts servo (L2); the ways |
| `reach` | the driver, from `CreatureLive.reach` (live.ts) | the ways (leave a reaching hand alone) |
| `rest`, `restT` | live.ts (L7, the ladder; now: doze or the hold); lineup.ts for its own | the ways (L1, L2) |
| `emote` | live.ts (L7: the picker; now: `emote()`); lineup.ts for its own | the ways |
| `trip` | live.ts (L7, `glideTo` from `body.trip`) | the ways (Bisque's head first) |
| `cue` (+ `v`, `dir`) | live.ts, from `CreatureLive.cue` (sent by L4 and L6) | the ways (L2; L1 for `wind` and `recoil` at the ember) |
| `lid`, `dim`, `glow`, `shiver` | the ways | the bodies (Gather's face key has `lid` and `dim`) |
| `head` | Bisque's ways | bisque.ts |
| `own` | the character's ways | the character's body (and its face, through `FaceState.own` and `makeFace`'s `extra`) |

Body outputs (after draw):
- `top`: L1, L2. Read by live.ts `top()`, then by the catch and by L6.
- `frost`: L1. Read by stage.ts (L1) and lineup.ts.
- `lights`: L1, L2. Read by live.ts and lineup.ts (L7).
- `knock`: L1, L2. Read by live.ts and lineup.ts (L7).
- `bits`: L1. Read by stage.ts (L1) and lineup.ts (L7).
- `emotes`, `trip`: the ways (L1, L2). Read by live.ts and lineup.ts (L7).

Cue meanings (`CreatureLive.cue(kind, v)`):

| Kind | Sent by | Meaning of `v` |
|---|---|---|
| `blink` | L6, L4 (shot landing .9) | strength 0 to 1 |
| `open`, `shut` | L6 (stow), L4 (Bisque's ember) | `open`: 0 the stow's opening (7 px, 26°), 1 the ember's (6 px, 30°) |
| `wind` | L4 | side, -1 or 1: Gather's squat before the ember, Bisque's draw back before a shot |
| `recoil` | L4 | side: Bisque's shot leaves; Gather's snap as the ember leaves |
| `joy` | L4, L6 | seconds of happy eyes |
| `wide` | L6 | seconds of wide eyes (a thought lands on the antenna) |
| `dip` | L6 | the knob's push, px/s (contract-bisque §2.3) |

A character's own channels: declare them in its own file, under its name.
```ts
declare module '@/creature/body' { interface OwnFrame { gather?: { sl: number; xsy: number; dx: number; dy: number; glassP: number; refl: number } } }
```
The ways make the object once (`out.own.gather ??= { … }`) and write it every frame. The body reads
`f.own.gather?.sl ?? 0`.

## Added beyond map §2

| Addition | Lane that needs it | Why |
|---|---|---|
| `Manner.ways` is a factory, `() => Ways`, not a `Ways` (`gatherWays`, `bisqueWays`) | L1, L2 | Emotes and sleep need per-body state (springs, eased layers, a dream clock). Two bodies of one character can draw at once (the lineup and the live creature), so a shared object would mix them. |
| `BodyFrame.own` and `OwnFrame` (declaration merging) | L1, L2 | The contracts need more ways-to-body channels than map §2 lists: Gather's `sl`, `xsy`, `dx`, `dy`, `glassP`, `refl` and ripple; Bisque's yaw, lean, tilt, hatch lift and tilt, knob level, hue and dip, wrist, flex, sweep, flat, sink. Each lane can add its own without a frozen change. |
| `Cues` adds `shut`, `wind`, `joy`, `wide`, `dip`, and `cue.v` (each kind's value) | L4, L6 to L2, L1 | `cue('shut')` had no count in map §2's frame. The ember's and the shot's wind-up (contract-gather §4.2, contract-bisque §4.1), Bisque's `joy(s)`, wide eyes and knob dip come from the page. A blink has a strength. |
| `BodyFrame.reach`, `DriveInput.reach`, `CreatureLive.reach` (+ kiln.d.ts, hooks/character.ts) | L6, L4 | Bisque's hands take a thought at the antenna, set it on a ring, aim and probe (contract-bisque §3.1, §4.1, §5, §13). The driver eases the hand, so it works for both bodies at once. |
| `CreatureLive.at` (+ kiln.d.ts, hooks/character.ts) | L6, L4 | The rings' middle and px per unit follow the body (contract-bisque §3.2). Bisque's ember leaves from its mouth. |
| `CreatureLive.emote(id, o?)`: `o` picks the variant | L1, L2 (look checks), T | "Each of the 7 emotes" has 2 or 3 kinds and a side to compare with the prototype. |
| `CreatureLive.rest(r)`, `CreatureLive.emotes()` (CreatureLive only) | L1, L2 (look checks), L7 (playground) | Drowsy, asleep and waking must be seen before L7's ladder exists. The playground lists the body's emotes. |
| `CreatureBody.bits` | L1 (spark to itself), L7 (lineup) | An emote's spark leaves the 170 px canvas (map H20). It is drawn on the page by the stage's owner, from the body's own simulation. Studio's play does not run when it is left alone, so `fling` cannot throw it. This differs from task-3's "through fling, requested via knock and the play". |
| `floating.ts` `place` hook, `Placing`, and `makeFace`'s `lid`, `dim`, `own` and `extra` | L1 (L2 owns floating.ts) | Gather's sleep level, stretch with the underside held, side step, lid and dim on the face key (contract-gather H7) are in floating.ts's maths. Without these, L1 would need L2's file. |
| `stage.backdrop`, `stage.front`, `stage.follow()` (stage.ts L1, called from live.ts L7) | L1 | The frost and the bits are outside the creature's layer, and only live.ts knows where it is drawn each frame. |
| `creature/frost.ts` stub and the lineup's call | L1, L7 | The map says F0b adds the call in lineup.ts, so the function must exist. |
| `PlayCtx.railEl`, `PlayCtx.floorEl`; `MakeStyle`; the style names `juggleStyle`, `bisqueStyle` | L5, L6 | Hits on the rail and the composer need the elements (contract-gather §5.3, contract-bisque §5 bat). The dispatch needs a fixed way to make a style. |
| `Pt` exported from play-style.ts | L4 to L6 | One point type for the throws and the styles. |
| `newFrame()` in body.ts | all | One place gives every field its default. The driver, the manner and the lineup make frames the same way. |
| `EmoteDef.dur` ends a played emote | L7, L1, L2 | live.ts cannot see when the ways have finished. A body's emote must have eased out by `dur`. |
| `MANNERS.gather.heat.cool` is 0 (no heat held), not .05 | L1 | .05 still holds heat for one frame at dt 0, and drops faster than 20 per second. 0 is a true identity (map H13). |
| The catch flies to `top()` when a body has one | L1, L2, L4 | The call sites are frozen after this task. Map §2 says `top` is where a thought comes to it. |
