# Frozen interfaces: Gather and Bisque (after Task 2, F0b)

Written by Task 2 (F0b) and its fix round 1. Everything below is frozen for Tasks 3 to 9: a lane builds against it, and
a change goes through the controller. Paths are under `studio/web/src/` (S). Line numbers are at Task 2's last commit.

The design is map §2 ("Minimal interface additions"), with the brief's changes and the additions listed in
"Added beyond map §2" at the end. Where this file and the map differ, this file is right.

## 1. Exported signatures added in this task

### S/creature/body.ts (frozen)

| Line | Signature |
|---|---|
| 20 | `export type Rest = 'awake' \| 'drowsy' \| 'asleep' \| 'waking'` |
| 23 | `export interface EmoteDef { id: string; weight: number; dur: number; pointer?: boolean; needs?: 'bar' \| 'perch' }` (`dur`: seconds, the longest it takes; `needs`: added after the lanes started) |
| 37 | `export interface EmoteNow { id: string; t: number; dir: 1 \| -1; size: number; speed: number; kind: number }` (`t`: seconds on its own clock, real time × `speed`) |
| 58 | `export interface Cues { blink; open; shut; recoil; wind; joy; wide; dip; twitch: number }` (counted since the body was made: a swap starts from 0) |
| 60 | `export type CueKind = keyof Cues` (every kind: what `cue()` takes) |
| 62 | `export type Cue = Exclude<CueKind, 'twitch'>` (the first eight kinds, kept so the lanes' code compiles; new code uses `CueKind`) |
| 72 | `export interface OwnFrame {}` (each character adds its own fields; see §3) |
| 121 | `BodyFrame.aim: [Vec3, Vec3]` |
| 123 | `BodyFrame.gaze: [number, number] \| null` (added after the lanes started; see the last section) |
| 125-126 | `BodyFrame.rest: Rest; restT: number` |
| 128 | `BodyFrame.emote: EmoteNow \| null` |
| 130 | `BodyFrame.trip: 'look' \| 'go' \| null` |
| 132 | `BodyFrame.cue: Cues & { v: Cues; dir: number }` |
| 134-137 | `BodyFrame.lid, dim, glow, shiver: number` |
| 139 | `BodyFrame.head: { turn: number; lean: number; hatch: number; light: number }` |
| 141 | `BodyFrame.reach: [Vec3 \| null, Vec3 \| null]` |
| 143 | `BodyFrame.own: OwnFrame` |
| 147 | `export const newFrame = (): BodyFrame` (every field at rest; the driver and the manners make their frames with it) |
| 206 | `CreatureBody.emotes?: readonly EmoteDef[]` |
| 213 | `CreatureBody.trip?: { lead: number; damping: number; thrown: number; press?: { mass; vx; vy; base: number; max?: number; dy: number } }` (`press`: added after the lanes started) |
| 215 | `CreatureBody.top?: Vec3` (as placed) |
| 217 | `CreatureBody.mouth?: Vec3` (as placed) |
| 222 | `CreatureBody.drive?: { look?: number; wob?: { damp: number; snap: boolean }; blink?: boolean }` |
| 224 | `CreatureBody.palms?: readonly [Vec3, Vec3]` (as drawn) |
| 226 | `CreatureBody.frost?: { x; y; rx; ry; sx; sy; roll; a: number } \| null` (as drawn) |
| 228 | `CreatureBody.lights?: readonly { at: Vec3; power: number; color: string }[]` (as drawn) |
| 230 | `CreatureBody.knock?: { at: Vec3; v: [number, number]; mass: number } \| null` (as drawn) |
| 232 | `CreatureBody.bits?: readonly { at: Vec3; d: number; a: number }[]` (as drawn) |

S/creature/index.ts exports the new types: `Cue`, `CueKind`, `Cues`, `EmoteDef`, `EmoteNow`, `OwnFrame`, `Rest`.

The two ways to give a point (body.ts:188): every point is in world units from the middle of the body at rest.
- **As placed**: as `BodyFrame.hands` are given. The stage's owner adds the frame's lift when it projects one. `top` and
  `mouth` are as placed.
- **As drawn**: where the thing really is in the body's object after a draw, with the lift, the bob, the turn and the side
  step already in. `palms`, `frost`, `lights`, `knock` and `bits` are as drawn.
- One world unit is `stage.layout.unit` px at size 1 (about 36 px).

Meanings:
- `lights[].at[2]` is the light's height in front of the page, in world units. The stage's owner multiplies it by px per
  unit for `touch.light().set(x, y, z, power)`.
- `knock` is non-null only after the draw in which the touch happens. `v` is px/s, y down. The stage's owner hits the
  perch (Bisque's tidy nudges its perch).
- `bits`: `d` is a diameter in page px; `a` is opacity.
- `drive`, for its driver (contract-bisque §2.4 and §2.5): `look` is the rate its eyes follow (default 9; Bisque 16);
  `wob` is its squash spring's damping (default 9; Bisque 11.8) and whether it stops dead (`|wob| < .006` and
  `|wobV| < .08`); `blink` false means the driver makes no blinks of its own (Gather's sleep: its ways draw them).
  - **L7 does the work**: drive.ts reads it, and live.ts and lineup.ts hand it to their drivers. L2 sets it, in
    `bisqueWays().drive` or on its body.

**How a body adds getters (L1, L2).** Wrap `floatingBody`'s result with
`Object.defineProperties(b, { lights: { get: () => myLights } })`. Never use `Object.assign` or a spread of a getter:
both copy the value once.

### S/creature/floating.ts (L2 owns the file; the parts below are frozen, L1 relies on them)

| Line | Signature |
|---|---|
| 25 | `FaceState` gains `lid: number; dim: number; own: OwnFrame` |
| 46 | `makeFace(draw: FacePainter, extra?: (f: BodyFrame) => string)`: the key now has `lid` and `dim`; `extra` adds what else the painter reads |
| 66 | `export const centred(dy)` (moved here from bodies.ts: no import cycle) |
| 84 | `FloatingParts.motion.servo?: { response: number; damping: number; hold: number }` (type only; L2 builds it, run on `f.aim`) |
| 86 | `FloatingParts.place?(d: Placing, f: BodyFrame): void`: the body's own say in how it is placed, before anything is placed |
| 98 | `export interface Placing { bob; squash; breath; stretch; lift; x: number }` |
| 122, 148 | `floatingBody` returns `palms`: the hands' positions as drawn, read off the hands at the very end of `draw` and turned with the body. A check over 2000 random frames gave a largest difference from three.js's own world positions of 7e-16. |

- `floatingBody` places the body with height `(1 + squash + breath) * (1 + stretch)` and width `1 / sqrt` of that, the
  body at `lift + bob`, the hands at `lift + .6 bob`, and everything at `x`.
- Gather's sleep level, stretch and side step (contract-gather §3.6, §9) and Bisque's sleep sink (contract-bisque §2.5)
  go through `place`.
- Hands may be any `Object3D`. L1's frost hands are `Group`s holding the .19 mesh, so `hand.scale.x` scales the group.
- **L2 keeps the `palms` read last in `draw`, after the servo**, so the palms are where the servo put the hands.

### S/creature/drive.ts (L7 owns it)

| Line | Signature |
|---|---|
| 73 | `DriveInput.reach?: [Vec3 \| null, Vec3 \| null]` (world units, as placed) |
| 171-173 | the driver writes `frame.aim` (the pose's targets before easing) and `frame.reach` |

A reaching hand's target replaces its pose's, and it is eased as a pose is (rate 11). L7 adds `CreatureBody.drive` here.

### S/components/studio/characters/manner.ts (frozen)

| Line | Signature |
|---|---|
| 17 | `export interface Ways { readonly emotes: readonly EmoteDef[]; readonly trip?: CreatureBody['trip']; readonly drive?: CreatureBody['drive']; shape(out: BodyFrame, f: BodyFrame, dt: number): void }` (`drive` includes `blink`) |
| 48 | `Manner.ways?: () => Ways` (made once for each body that wears the manner) |
| 55 | `export const MANNERS: Record<CreatureName, Manner>` (Gather is an identity manner) |
| 71 | `withManner(body, m)`: hands on every frame field and forwards every optional member as a getter; calls `ways.shape(out, f, dt)` after its own shaping |

- The getters: `emotes`, `trip` and `drive` come from the ways first, else the body; `top`, `mouth`, `palms`, `frost`,
  `lights`, `knock` and `bits` come from the body.
- A reaching hand (`f.reach[i]`) and its `aim` are not scaled by `Manner.reach`. A posed hand's `aim` is scaled like the hand.
- `heat.cool` 0 means no heat is held.
- Gather's manner is a true identity: 0 frames differed over 20 000 random frames, rechecked after this round.

### S/components/studio/characters/{gather-ways,bisque-ways,body-of}.ts

| File:line | Signature |
|---|---|
| gather-ways.ts:7 | `export const gatherWays = (): Ways` (stub: no emotes, `shape` does nothing). L1 owns it. |
| bisque-ways.ts:7 | `export const bisqueWays = (): Ways` (stub). L2 owns it. |
| body-of.ts:12 | `bodyOf(name)` wraps both characters: `withManner(BODIES[name](HEAT[PALETTE_OF[name]]), MANNERS[name])` (frozen) |

### S/creature/live.ts: `CreatureLive` (L7 owns the file; the members are frozen)

| Line | Signature |
|---|---|
| 65 | `cue(kind: Cue, v?: number): void` (L7 widens it to `CueKind`, below) |
| 67 | `top(): [number, number] \| null` |
| 69 | `mouth(): [number, number] \| null` |
| 71 | `at(p: Vec3): [number, number] \| null` (`p` as placed) |
| 78 | `reach(side: 0 \| 1, to: (() => [number, number] \| null) \| null, z?: number): [number, number] \| null` |
| 80 | `emote(id: string \| null, o?: { dir?: 1 \| -1; size?: number; speed?: number; kind?: number }): void` |
| 82 | `emotes(): readonly EmoteDef[]` (CreatureLive only) |
| 84 | `rest(r: Rest \| null): void` (CreatureLive only) |
| 126 | the stage's `backdrop` goes in the page just before the creature's layer, and `front` just after it |
| 463 | every frame, drawn or not: `stage.follow(group.style.transform, group.style.opacity, clip, layer.hidden)` |
| `state()` | gains `rest` |

What live.ts does with them now:
- **`juggle` and `reach` answer where the hand is drawn.** They read the body's `palms` when it has them (322
  `handOnPage`), else the driver's hands as placed. Gather and Bisque both have palms through `floatingBody`, so a
  juggled spark sits in the drawn hand, with the servo, the manner's reach and the turn all included.
- **`cue`** counts into every drawn frame's `cue`. `v` is stored per kind, and `dir` is the last recoil's `v`. A body
  swap zeroes the counts (715), as `emote` is ended.
- **`emote`** plays a body's emote (by `CreatureBody.emotes`) until `t > dur`, at the full draw rate. It does nothing
  under reduced motion.
- **`rest`** holds `frame.rest`. Without a hold, `rest` is `asleep` while today's doze is on, else `awake`. `restT`
  counts drawn seconds since `rest` changed. While drowsy or waking it draws at the full rate.
- **`reach`** turns the page point into world units, as placed, each drawn frame and hands it to the driver. It leaves
  out what the body adds to a hand as it draws it: .6 of its bob and the turn, about a px at Bisque's sway (map M9).
- **`top`, `mouth` and `at`** project points as placed (the lift added). Like `juggle` before, they do not turn the
  point with the body.
- The projection reuses one object (`middle`): no allocation besides the answer itself.

### S/creature/stage.ts (L1 owns the file; these members and calls are frozen, live.ts calls them)

| Line | Signature |
|---|---|
| 88 | `backdrop: HTMLElement`, `front: HTMLElement`: the stage's own layers (`div.k-creature-backdrop`, `div.k-creature-front`), hidden and empty; `dispose()` removes them |
| 115 | `follow(transform: string, opacity: string, clip: string, hidden: boolean): void` (no-op) |
| 122 | each draw: `placeBits(front, body.bits, layout.unit, BOX / 2, layout.bodyY)` when the body has `bits` |

- The layers sit beside `.k-creature-layer`, not in it. A clip or a fade on the layer would make it a backdrop root,
  blind to the page (map H6, contract-gather H1).
- A hidden layer fades over 180 ms (Kiln's `.k-creature-layer[hidden]`), and `follow` says `hidden` at once.
- `front` is laid out like the body's box (`BOX` px square). L1's `follow` keeps it there, so `placeBits` draws in box
  px, with the body's middle at `(BOX / 2, layout.bodyY)`.

### S/creature/frost.ts (new stubs; L1 owns it; both hosts call it)

| Line | Signature |
|---|---|
| 12 | `placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void` (no-op) |
| 15 | `placeBits(el: HTMLElement, bits: NonNullable<CreatureBody['bits']>, unit: number, cx: number, cy: number): void` (no-op; an empty list shows nothing) |

- **lineup.ts** calls both for every body that has `frost` or `bits` (181-182). The layers are fixed divs made on first
  use: the frost just before the canvas, the bits just after it. It passes `unit = zoom * fit * size` and
  `(cx, cy) = middle(c)` in page px.
- **stage.ts** calls `placeBits` (above). L1 places the frost there itself.
- So Gather's frost and bits are drawn by one piece of code in both places.
- **The stage extras (map H21: halo, floor glow, shadow).** stage.ts and lineup.ts build their scenes differently (a
  perspective box, an orthographic window), so no helper is shared. L7 copies L1's retune into lineup.ts, as
  lineup.ts:8-10 already says.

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
| 44-54 | optional `cue?` (`kind: CueKind`), `top?`, `mouth?`, `at?`, `reach?`, `emote?`, with the same signatures as `CreatureLive` |

### S/hooks/character.ts (frozen)

| Line | Signature |
|---|---|
| 11, 39-47 | getters `point`, `stands`, `juggle`, `cue`, `top`, `mouth`, `at`, `reach`, `emote`, bound once per body (`ownOf`) and not on every call (map H4) |
| 22, 35, 56 | `dozeAfter` is carried to the next body only when a page set it (map H2) |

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

### S/components/studio/thread/sparks.ts (new; L5 owns it; L4 and L6 read it)

| Line | Signature |
|---|---|
| 7 | `export type Shape = 'pixel' \| 'drop' \| 'dab'` |
| 9 | `export const MANNER: Record<Character, { g; toss; pace; sway; shape: Shape; size: number }>` (moved from play.ts, unchanged) |
| 16 | `export function sparkEl(shape: Shape, d: number, head: boolean): HTMLElement` (moved from play.ts; fling.ts uses it too) |

play.ts and fling.ts both import it, so neither imports the other for these. A change to a value (L6's "size 10 if the
rings look heavy") goes through the controller.

### S/components/studio/thread/fling.ts (new; L4 owns it, with fling.css and workspace/ember.ts)

| File:line | Signature |
|---|---|
| fling.ts:14 | `interface Fling { kind: 'spark' \| 'ember' \| 'catch'; from: Pt; to: () => Pt \| null; target?: Element \| null; lit?: readonly Element[]; landed: () => void }` |
| fling.ts:34 | `export const catchAt = (c: CinderApi) => (): Pt`: where a caught answer goes, 22 px over where the character stands (today's point). The two catch call sites use it. |
| fling.ts:37 | `fling(who: Character, f: Fling): () => void` (returns stop) |
| play.ts:37 | `throwSpark(from: Pt, to: () => Pt \| null, landed: () => void, who: Character, target?: Element \| null): void` (wrapper; L5 owns play.ts) |
| ember.ts:11 | `throwEmber(from, to: () => [number, number] \| null, landed, who: Character, lit?: readonly Element[]): () => void` (wrapper) |

- The behaviour now is today's two throws, moved unchanged.
  - A `spark` or a `catch` is today's spring-pulled spark. It keeps going to its last point when `to()` is null.
  - An `ember` is today's ember. It goes to the window's middle when `to()` is null, as use-pointing's old `to` did.
- `catchAt` is L4's to change, so the catch's end can move without touching the frozen call sites. Map §2's `top` is
  where the play's thoughts come to the body; the spec says nothing of the catch, so it keeps today's point.

### S/components/studio/thread/play-style.ts (new, types only, frozen)

| Line | Signature |
|---|---|
| 11 | `export type Pt = [number, number]` |
| 14 | `interface PlayCtx { c; who; t; h; palms; top; homed; roof; fly; rail; railEl; floor; floorEl; chips(); nod() }` |
| 45 | `interface PlayStyle { add; skip; high; tower; readonly busy; readonly hands; frame(x, dt); bat(x, e); take(x): Pt \| null; light?(): Light \| null; home; end(x, glad): boolean; dispose() }` |
| 58 | `PlayStyle.hands: boolean`: it has something in its hands or coming to them |
| 68 | `PlayStyle.light?(): Light \| null`: the light of what `take` just gave up (added after the lanes started; see the last section) |
| 77 | `export type MakeStyle = () => PlayStyle` |

- **One rule, in the shell.** Before each `frame`, the shell calls `c.juggle(!fly && style.hands)` and puts the answer
  in `PlayCtx.palms`. A style never calls `juggle`.
- The style modules, by name:
  - `thread/play-juggle.ts` exports `juggleStyle: MakeStyle` (L5);
  - `thread/play-bisque.ts` exports `bisqueStyle: MakeStyle` (L6);
  - Task 10 wires `bisqueStyle` into the shell's dispatch.

### The call sites (moved in this task; frozen after it)

| File:line | Now |
|---|---|
| views/brief-view.tsx:355 | `throwSpark(p.take(), () => (to.isConnected ? spotOf(to) : null), ..., readCharacter(), to)` |
| views/brief-view.tsx:391 | the catch: `fling(who, { kind: 'catch', from, to: catchAt(c), landed: give })` |
| dev/interview/wait-lab.tsx:88 | the catch, the same way |
| dev/interview/wait-lab.tsx:106 | `throwSpark(p.take(), () => (el.isConnected ? midOf(el) : null), ..., readCharacter(), el)` |
| workspace/use-pointing.ts:523 | `throwEmber(from, to, landed, readCharacter(), app ? [app] : undefined)`; `to` returns null when the frame or the pin's place is not known (map H9) |

The CSS is imported where the code runs:
- `thread/fling.css`: brief-view, wait-lab and use-pointing;
- `thread/play-bisque.css`: brief-view and wait-lab.

### The playground (`app/(studio)/dev/creature/playground.tsx`; L7 owns it after this task)

- Its bodies come from `bodyOf` (map H14), loaded when asked for.
- It has a Cue row (each kind, sent with its `v`), an Emote row (`emotes()` of the body it wears; "none yet" until the
  ways have emotes), and a "Left alone" switch that holds `rest`.
- `window.creature.emote(id, { kind, dir })` and `window.creature.rest('drowsy')` work from the console.

## 2. Which lane owns which stub

| Stub | Owner | It fills |
|---|---|---|
| creature/gather.ts (moved from bodies.ts) | L1 | frost, face, `top`, `mouth` (optional), `lights`, `knock`, `bits`, `place` hook |
| creature/stage.ts `backdrop`, `front`, `follow`, the `placeBits` call | L1 | placing and blending the frost; placing `front` |
| creature/frost.ts `placeFrost`, `placeBits` | L1 | Gather's frost and bits, for both hosts |
| characters/gather-ways.ts | L1 | emotes and their metadata, drowsy, asleep, wake, `trip` metadata |
| creature/bisque.ts (moved from bodies.ts) | L2 | lid chain, knob, eyes, `top` (antenna tip), `mouth` (the hatch's opening), `lights`, `knock` |
| creature/floating.ts `motion.servo` | L2 | the servo on `f.aim` (keep `place`, `Placing`, `centred`, the face fields, and `palms` read last) |
| characters/bisque-ways.ts | L2 | the lid leads, the hatch and the antenna, cues, emotes, low battery, standby, boot; `trip` and `drive` metadata |
| lib/studio/touch.ts | L3 | everything |
| thread/fling.ts (+ `catchAt`), fling.css, workspace/ember.ts | L4 | each character's flight, the landings (`s-land`), lights and hits; Bisque's ember from `mouth()` |
| thread/play.ts, play.css, thread/sparks.ts, new play-juggle.ts | L5 | the shell's dispatch and its `juggle(!fly && style.hands)`; `juggleStyle` |
| new thread/play-bisque.ts, play-bisque.css | L6 | `bisqueStyle` (the pocket goes to `mouth()`) |
| creature/emote.ts, live.ts, drive.ts, lineup.ts, playground.tsx, README | L7 | the ladder and picker, trips, the perch glow (from `lights`), the arrival hit, `knock` into `touch.hit`; `drive` into the driver; the lineup's copy of L1's H21 retune |

## 3. Frame fields: who writes them, who reads them

| Field | Written by | Read by |
|---|---|---|
| today's fields (`open` … `carried`) | the driver (drive.ts, L7) | the manner; the ways may change any in `out` |
| `aim` | the driver: the pose's raw targets | floating.ts servo (L2); the ways |
| `reach` | the driver, from `CreatureLive.reach` (live.ts) | the ways (leave a reaching hand alone) |
| `rest`, `restT` | live.ts (L7, the ladder; now: doze or the hold); lineup.ts for its own | the ways (L1, L2) |
| `emote` | live.ts (L7: the picker; now: `emote()`); lineup.ts for its own | the ways |
| `trip` | live.ts (L7, `glideTo` from `body.trip`) | the ways (Bisque's head first) |
| `gaze` | the driver (L7): `frame.gaze = aimed ?? null` | the ways (L2: Bisque's lid turns to it, never with the saccades) |
| `cue` (+ `v`, `dir`) | live.ts, from `CreatureLive.cue` (sent by L4 and L6); zeroed on a body swap | the ways (L2; L1 for `wind` and `recoil` at the ember) |
| `lid`, `dim`, `glow`, `shiver` | the ways | the bodies (Gather's face key has `lid` and `dim`) |
| `head` | Bisque's ways | bisque.ts |
| `own` | the character's ways | the character's body (and its face, through `FaceState.own` and `makeFace`'s `extra`) |

Body members and who reads them:
- `top`, `mouth` (as placed; L1, L2): live.ts `top()` and `mouth()`, then L6 (thoughts to the antenna, the pocket) and
  L4 (Bisque's ember).
- `palms` (as drawn; floatingBody): live.ts `juggle` and `reach`, then the shell's `PlayCtx.palms`.
- `drive` (L2): the drivers (L7).
- `frost`, `bits` (as drawn; L1): frost.ts through stage.ts (L1) and lineup.ts (L7).
- `lights`, `knock` (as drawn; L1, L2): live.ts and lineup.ts (L7).
- `emotes`, `trip`: the ways (L1, L2); read by live.ts and lineup.ts (L7).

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
| `twitch` | L6 | side, -1 or 1: Bisque's servo twitch when its still stack tips (contract-bisque §3.4: `headYaw` −side·260 °/s, `rollK` −side·90 °/s, no sideways kick); L2 shapes it |

A character's own channels: declare them in its own file, under its name.
```ts
declare module '@/creature/body' { interface OwnFrame { gather?: { sl: number; xsy: number; dx: number; dy: number; glassP: number; refl: number } } }
```
The ways make the object once (`out.own.gather ??= { … }`) and write it every frame. The body reads
`f.own.gather?.sl ?? 0`. The ways' counts of cues should start from their first frame (a swap zeroes the page's counts).

## Added beyond map §2

| Addition | Lane that needs it | Why |
|---|---|---|
| `Manner.ways` is a factory, `() => Ways`, not a `Ways` (`gatherWays`, `bisqueWays`) | L1, L2 | Emotes and sleep need per-body state (springs, eased layers, a dream clock). Two bodies of one character can draw at once (the lineup and the live creature), so a shared object would mix them. |
| `BodyFrame.own` and `OwnFrame` (declaration merging) | L1, L2 | The contracts need more ways-to-body channels than map §2 lists: Gather's `sl`, `xsy`, `dx`, `dy`, `glassP`, `refl` and ripple; Bisque's yaw, lean, tilt, hatch lift and tilt, knob level, hue and dip, wrist, flex, sweep, flat, sink. Each lane can add its own without a frozen change. |
| `Cues` adds `shut`, `wind`, `joy`, `wide`, `dip`, and `cue.v` (each kind's value) | L4, L6 to L2, L1 | `cue('shut')` had no count in map §2's frame. The ember's and the shot's wind-up (contract-gather §4.2, contract-bisque §4.1), Bisque's `joy(s)`, wide eyes and knob dip come from the page. A blink has a strength. |
| `BodyFrame.reach`, `DriveInput.reach`, `CreatureLive.reach` (+ kiln.d.ts, hooks/character.ts) | L6, L4 | Bisque's hands take a thought at the antenna, set it on a ring, aim and probe (contract-bisque §3.1, §4.1, §5, §13). The driver eases the hand, so it works for both bodies at once. |
| `CreatureLive.at` (+ kiln.d.ts, hooks/character.ts) | L6 | The rings' middle and px per unit follow the body (contract-bisque §3.2). |
| `CreatureBody.mouth`, `CreatureLive.mouth` (+ kiln.d.ts, hooks/character.ts) | L4, L6 (filled by L2; L1 may) | Bisque's ember leaves from its mouth and the pocket goes into it (contract-bisque §4.3, §5). This uses the body's own point, not a world point hard-coded in fling or the play. |
| `CreatureBody.palms`, filled by `floatingBody`; `juggle` and `reach` answer from it | L6, L5 | A thought held at Bisque's hand must sit in the drawn hand. The servo (.14 s), the manner's reach (.88) and the turn all move it from the driver's eased hand (fix round I2). |
| `CreatureBody.drive` (+ `Ways.drive`) | L2 needs, L7 builds | Bisque's squash damping 11.8 with a snap and its eye-look rate 16 live in the driver. The ways see only the eased results (fix round I1). |
| `PlayStyle.hands` | L5, L6 | The spark list moves into the style, so only the style knows when its hands are full. The shell keeps the one `juggle` call (fix round I3). |
| `CreatureLive.emote(id, o?)`: `o` picks the variant | L1, L2 (look checks), T | "Each of the 7 emotes" has 2 or 3 kinds and a side to compare with the prototype. |
| `CreatureLive.rest(r)`, `CreatureLive.emotes()` (CreatureLive only) | L1, L2 (look checks), L7 (playground) | Drowsy, asleep and waking must be seen before L7's ladder exists. The playground lists the body's emotes. |
| `CreatureBody.bits`, and `placeBits` in frost.ts for both hosts | L1 (spark to itself), L7 (lineup) | An emote's spark leaves the 170 px canvas (map H20), and Studio's play does not run while the character is left alone, so `fling` cannot throw it. One function draws it in both places (fix round I4). This differs from task-3's "through fling, requested via knock and the play". |
| `floating.ts` `place` hook, `Placing`, and `makeFace`'s `lid`, `dim`, `own` and `extra` | L1 (L2 owns floating.ts) | Gather's sleep level, stretch with the underside held, side step, lid and dim on the face key (contract-gather H7) are in floating.ts's maths. Without these, L1 would need L2's file. |
| `stage.backdrop`, `stage.front`, `stage.follow()` (stage.ts L1, called from live.ts L7) | L1 | The frost and the bits are outside the creature's layer, and only live.ts knows where it is drawn each frame. |
| `creature/frost.ts` stubs and the lineup's calls | L1, L7 | The map says F0b adds the call in lineup.ts, so the functions must exist. |
| `PlayCtx.railEl`, `PlayCtx.floorEl`; `MakeStyle`; the style names `juggleStyle`, `bisqueStyle` | L5, L6 | Hits on the rail and the composer need the elements (contract-gather §5.3, contract-bisque §5 bat). The dispatch needs a fixed way to make a style. |
| `thread/sparks.ts` (`MANNER`, `Shape`, `sparkEl` moved from play.ts); `centred` moved to floating.ts | L4 to L6; L1, L2 | No import cycles, and one spark element for the play and the throws (fix round M2, M8). |
| `catchAt` in fling.ts | L4 | One definition of the catch's end, and L4 can change it without the frozen call sites (fix round M1, M8). |
| `Pt` exported from play-style.ts | L4 to L6 | One point type for the throws and the styles. |
| `newFrame()` in body.ts | all | One place gives every field its default. The driver, the manner and the lineup make frames the same way. |
| `EmoteDef.dur` ends a played emote | L7, L1, L2 | live.ts cannot see when the ways have finished. A body's emote must have eased out by `dur`. |
| `MANNERS.gather.heat.cool` is 0 (no heat held), not .05 | L1 | .05 still holds heat for one frame at dt 0, and drops faster than 20 per second. 0 is a true identity (map H13). |

## Added after the lanes started (2026-11-22)

Two additive commits on the feature branch, which the lanes merge into their own branches. They touch only the frozen
files (`creature/body.ts`, `creature/index.ts`, `characters/manner.ts`, `thread/play-style.ts`, `kiln/kiln.d.ts`) and
this file. Every addition is one of:
- a new optional member;
- a new field with a default in `newFrame()`;
- a new cue kind behind the new `CueKind`, with `Cue` kept as it was.

So each lane's code compiles unchanged. This was checked by merging the first commit into all seven lane branches
(tsc clean in each) and the second into L2 and L7.

| Addition | Asked by | Written by | Read by |
|---|---|---|---|
| `BodyFrame.gaze: [number, number] \| null` (body.ts:123; `newFrame` `gaze: null`; `withManner` hands it on, manner.ts:122) | L2 | the driver, L7 | Bisque's ways (L2) |
| `Cues.twitch` (body.ts:58), `CueKind` (body.ts:60, every kind; `Cue` stays the first eight, body.ts:62, so the lanes' code compiles); its count and `v` in `newFrame`; manner.ts:59 copies it; kiln.d.ts `cue?` takes `CueKind` | L6 for L2 | `cue('twitch', side)` through the `CinderApi`, sent by L6 | Bisque's ways (L2) |
| `CreatureBody.drive.blink?: boolean`, and so `Ways.drive.blink` (body.ts:222) | L1 | Gather's ways or body (L1) | the driver, L7 |
| `CreatureBody.trip.press?` (body.ts:213), and so `Ways.trip.press` (second commit) | L7 | L1 (Gather, optional: absent is Gather's), L2 (Bisque) | live.ts `arrive()` (L7) |
| `EmoteDef.needs?: 'bar' \| 'perch'` (body.ts:34; second commit) | L7 | L2 (tidy: `'bar'`) | the picker (L7) |
| `PlayStyle.light?(): Light \| null` (play-style.ts:68) | L4, L5, L6 | each style (L5's juggle, L6's Bisque) | the shell (L5), then `fling` (L4) |

- **`gaze`.** The driver's aimed look before easing (as `look`): what it looks at on purpose. It is null while it only
  glances. `f.look` also carries the saccades and the glances, so Bisque's lid, which must turn to what it attends to and
  never with a saccade, reads `gaze`.
- **`twitch`.** Bisque's still-stack servo twitch. `v` is the side the stack tipped to: the head snaps back at −side·260 °/s,
  the body rolls back at −side·90 °/s, and there is no sideways kick. live.ts's `cue()` counts every kind the same way, so
  it needs no change.
- **`drive.blink`.** False means the driver makes no blinks of its own; the ways draw every blink. This is for Gather's
  sleep, where today's blinks let a dip of about 7 % through.

The contract for a light handed to a throw:
- **L6 and L5 (each style):** `light()` answers the light of the thing `take()` just gave up (null: none). From then on the
  style never moves it or turns it off.
- **L5 (the shell, play.ts):** right after `style.take(x)` answers a point, keep `handed = style.light?.() ?? null`. The
  next `throwSpark` passes `light: handed` to `fling` and clears it. The frozen call sites call `throwSpark(p.take(), …)`,
  so the two run back to back. A light still kept at the next `take`, or at `end`, is turned off there.
- **L4 (fling.ts):** add `light?: Light \| null` to `Fling`. The throw adopts it instead of making its own: it moves it,
  recolours it and turns it off when the landing is gone.

The exact lines the owners add:
- **L7, drive.ts `step()`**, right after `const aimed = …`:
  `frame.gaze = aimed ?? null;   // what it looks at on purpose (not a glance or a saccade): Bisque's lid turns to this`
- **L7, drive.ts:** honour `drive.blink === false` by making no blink (no `s.blink`, and `blinkAt` held off), the same
  way the other `drive` numbers are honoured.
- **L7, playground.tsx:** add `['twitch', 1]` to its `CUES` list.
- **L7, live.ts:**
  - `cue()` is generic, and `cues` comes from `newFrame()`, so `twitch` already counts.
  - To take it on `CreatureLive` too (the playground calls it there), change the member to
    `cue(kind: CueKind, v?: number): void;` and the import from `Cue` to `CueKind`. The `CinderApi` (kiln.d.ts) already
    takes `CueKind`, so L6 sends it today.
- **L7, playground.tsx:** with that, type `CUES` as `[CueKind, number][]`.
- **L4, fling.ts:** in `interface Fling`,
  `/** A light already lit for what is thrown (a juggled spark's, a Bisque thought's): the throw adopts it instead of making its own, and turns it off at the end. */ light?: Light | null;`
- **L5, play.ts:**
  - `let handed: Light | null = null;`
  - in `take()`, after the style answers a point: `handed?.off(); handed = style.light?.() ?? null;`
  - in `throwSpark`: `fling(who, { kind: 'spark', from, to, target, landed, light: handed }); handed = null;`
- **L6, play-bisque.ts:** `light: () => { const lt = given; given = null; return lt; }`, where `given` is the light of
  the thought `take()` just gave up, kept by `take`. The style then drops it from its own thought list.

Second commit, the same day:
- **`trip.press`** (contract-gather §5.3, contract-bisque §7, §8). How a character's arrival presses its perch: a hit of
  `mass` at `dy` px under the perch's top edge, at the body's x, with velocity
  (`vx` × the glide's x speed as it lands, min(`max`, `base` + `vy` × the glide's top speed)) px/s, y down.
  - When it is absent, the press is Gather's: `{ mass: 2.5, vx: .25, vy: .175, base: 0, dy: 4 }`, with no cap.
  - Bisque's is `{ mass: 2.5, vx: 0, vy: .22, base: 80, max: 500, dy: 6 }`.
- **`EmoteDef.needs`.** What an emote needs on the page, so the picker leaves it out where there is none:
  - `'bar'`: an answer's bar near it to nudge. Bisque's tidy needs one (contract-bisque §9: "left out of the bag when
    the page has none (Home, characters page)").
  - `'perch'`: an element it stands on. The line of characters has none.
  - Nothing else in either contract needs one:
    - Gather's reflection lights the stage's floor glow where there is no perch (§11.6).
    - Gather's spark kind 1 and Bisque's radar kind 2 are variants, which their ways adapt (contract-bisque §9:
      `about()`, else a point 200 px to the side).
  - For a `'bar'` emote, `knock` hits the bar under its point, not the perch.

The exact lines for these:
- **L7, live.ts `arrive()`:**
  - Before the hit: `const p = stage.body.trip?.press ?? GATHER_PRESS;`, with the module constant
    `const GATHER_PRESS = { mass: 2.5, vx: .25, vy: .175, base: 0, dy: 4 };   // contract-gather §5.3: today's press, and any body's without its own`.
  - The hit itself:
    `hit(seat.el, x, r.top + p.dy, p.vx * vx, Math.min(p.max ?? Infinity, p.base + p.vy * peak), p.mass);`
    where `x`, `r`, `vx` and `peak` are the values live.ts already has at arrival.
- **L7, emote.ts and its callers:** the picker leaves out what the page cannot give. Extend
  `next(room, pointerNear, has?: { bar: boolean; perch: boolean })` with `defs.filter((d) => !d.needs || has?.[d.needs] !== false)`.
  - live.ts passes `{ perch: !!seat, bar: !!seat && !!document.querySelector('.k-trail__chip') }`. The bar is the
    rail's answer chips; narrow it to one near the body if wanted.
  - lineup.ts passes `{ perch: false, bar: false }`.
  - When a `'bar'` emote's `knock` comes, hit the chip nearest its point (`document.elementFromPoint`, then
    `closest('.k-trail__chip')`), else the perch.
- **L1, Gather:** nothing is needed, because absent is Gather's press. If L1 wants it spelled out, add
  `press: { mass: 2.5, vx: .25, vy: .175, base: 0, dy: 4 }` to its `trip`.
- **L2, bisque-ways.ts:**
  - `trip: { lead: .44, damping: .72, thrown: .78, press: { mass: 2.5, vx: 0, vy: .22, base: 80, max: 500, dy: 6 } },`
  - add `needs: 'bar'` to the tidy `EmoteDef`.
