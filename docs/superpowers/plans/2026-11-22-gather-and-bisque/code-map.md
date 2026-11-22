# Code map: Gather and Bisque, enhanced

Design: `docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md`. Read-only survey, 2026-11-22, branch `abdulrehman/2026-11-05-studio-redesign` at e98cc7f0.

Path prefixes: **S** = `studio/web/src/`, **E** = `studio/web/e2e/`, **P** = `studio/design/kiln/prototypes/characters/`, **D** = `studio/design/`.

---

## 1. Per design section: what changes, where, and what it needs

### §4.1 The cast (Clinker out, Cinder hidden, saved choices)

| File:line | Now | Change |
|---|---|---|
| S/lib/studio/palette.ts:6 | `CHARACTERS = ['gather','clinker','bisque','cinder'] as const` | `['gather','bisque','cinder']`. Add `CHOOSABLE = ['gather','bisque'] as const` (what the picker offers). `Character` keeps `cinder`. |
| palette.ts:13 / :14 | `Palette` and `PALETTE_OF` include `clinker` | drop it |
| palette.ts:17 | `PALETTE_INIT`: `if(CHARACTERS.indexOf(c)<0) c = body==='cinder' ? 'cinder' : 'gather'` | test against `CHOOSABLE`. The order must stay: a stored choosable value, then `studio-body==='cinder'` means Cinder, then Gather (hazard H1). |
| S/lib/studio/character.ts:14 `isCharacter`, :17-23 `readCharacter(): Character` | same rule as above | check against `CHOOSABLE`, keep the fallback order |
| character.ts:35 `chooseCharacter(name: Character)` | callers: characters-view, wait-lab | callers pass `CHOOSABLE` only. It still removes `studio-body` (:38). |
| S/creature/body.ts:114 | `CreatureName = 'bisque' \| 'clinker' \| 'gather'` | drop `clinker`. Also the comment at :8. |
| S/creature/bodies.ts:1-5, :68-125, :187 | `drawClinker`, `clinker()`, `BODIES.clinker` | delete |
| S/creature/floating.ts:2; S/creature/README.md:1, :23 | text | text |
| S/components/studio/characters/manner.ts:2, :35-37 | `MANNERS: { clinker; bisque }` | delete `clinker` |
| characters/cast.ts:10 | `CAST.clinker` | delete. Keep `CAST.cinder`: it is used when `drawn === 'no'`. |
| characters/characters-view.tsx:18, :27, :34-35, :181 | `DRAWN` has 3 names; `useState(mine)`; `cast = [...CHARACTERS]`; the sentence names Clinker | `DRAWN = ['gather','bisque']`; `cast = drawn==='no' ? ['cinder'] : CHOOSABLE`; `moved` starts at `mine` only if it is choosable (H17); the sentence becomes "Gather and Bisque are drawn in 3D…" |
| characters/characters.css:12, :58-63 | `repeat(4, …)`; narrow is 2 by 2 | `repeat(2, …)`; narrow is one row |
| characters/lineup.ts:8 ("four"), :225 | poke branch for clinker | delete |
| S/components/studio/thread/play.ts:27, :32 | `Shape` has `'shard'`; `MANNER.clinker` | delete |
| thread/play.css:8-11 | shard rules | delete |
| S/app/(studio)/dev/creature/playground.tsx:26 | `BODIES` lists clinker | `['gather','bisque','plain']` |
| S/app/(studio)/dev/interview/wait-lab.tsx:42, :131 | `NAMES`; `CHARACTERS.map` | `CHOOSABLE` |
| S/hooks/use-cinder.ts:111 | `startBody` | compiles as it is (`Character` still has cinder) |
| D/kiln/README.md:39-47 | palette table and text | remove the Clinker row; Gather's hue becomes 259 |

### §4.2 Gather is blue

| File:line | Change |
|---|---|
| D/screens/kiln/tokens.css:169-252 (clinker dark and light), :253-336 (gather) | The gather blocks take the clinker values exactly. Delete the clinker blocks. |
| `cd studio/web && bun run kiln:sync` | regenerates S/kiln/kiln.css (the palette blocks are at :168-335). Never hand-edit it. |
| studio/web/scripts/kiln-sync.mjs:29 | `for (const palette of ['clinker','gather','bisque'])`: drop clinker, or the script throws "no token set for palette clinker/dark" |
| S/lib/studio/heat.ts:12-25 | `HEAT.gather` = the clinker values (§4.2). Delete `HEAT.clinker`. |
| Ripple: S/components/studio/home/glass.ts:87-89 | Home's glass reads `HEAT[room].glass`, so it turns blue. This is wanted. Add a guard `?? HEAT.kiln` (H18). |
| Not changed: lineup.ts:54 | its room bounce is a hard-coded warm `#ff8a4c` (stage.ts:43 uses `heat.bounce`) |

### §4.3 Gather at rest: frosted glass

| File:line | Now | Change (reference) |
|---|---|---|
| S/creature/bodies.ts:128-140 `GLASS_VS`/`GLASS_FS` | writes alpha 1 (:138); `uGlass #1d1d21` (:169) | Add `FROST_FS` (P/gather.js:107-140): premultiplied and translucent, `depthTest/depthWrite false`, renderOrder (P:264-274, 335-337). Colours come from `heat.glass[1]` (P:162-165). Add `uDim` and the ripple uniforms for drowsy, asleep and shiver. |
| bodies.ts:141-164 `drawGather` | face rule `f.heat > .55 ? dark : white` (:144) | P/gather.js:289-310: hysteresis at .8 and .72, the lid cut, dim |
| bodies.ts:165-185 `gather(heat)` | `heat()` sets uHeat and uSpread (:182) | frosted spread `lerp(.95, 1.9, …)` (P:796). After each draw, report the outline it drew (`frost`, see the seams). |
| S/creature/stage.ts:27 | `WebGLRenderer({ alpha: true })`; premultipliedAlpha defaults to true | keep. Check tone mapping on the ShaderMaterial. |
| stage.ts:24-129 `createStage`; :102 `draw(f, sunk)`; :89 `setBody` | — | Create one backdrop `div` (inline style as at P/gather.js:204-208: `backdrop-filter: blur(5px) saturate(1.2)` and an elliptical radius). Place it every draw from `body.frost` with `layout.unit`, `layout.bodyY` and `BOX/2` (P:801-806 has the matrix). Hide it when the body has no frost. |
| S/creature/live.ts:101 | `group.append(stage.canvas, hit)` | put `stage.backdrop` first, behind the canvas (H6) |
| characters/lineup.ts:64-84 (the cast is built), :164 (`c.body.draw(f)`) | one canvas for the whole window | For each body with frost, one fixed `div` under `.s-chars__canvas`, placed from `middle(c)`, `zoom`, `fit` and `size`. |
| Needs | — | `CreatureBody.frost` (F0b). `withManner` must forward it (H3). |

### §4.4 Gather's motion

| File:line | Now (signature) | Change |
|---|---|---|
| S/components/studio/thread/play.ts:50-71 | `throwSpark(from: Pt, to: () => Pt, landed: () => void, who: Character): void`: a spring pull, then a 0.22 s burst | Becomes a wrapper on `fling`. For Gather: a projectile at `MANNER.gather.g` (P/gather.js:680-696), then a bead that lingers about 2.3 s (P:697-775). It reads `to()` every frame. When `to()` returns null, the landing fades over 0.3 s. Cinder keeps today's code. |
| S/components/studio/workspace/ember.ts:7-38 | `throwEmber(from, to, landed): () => void` | the same, with `kind: 'ember'` (P/gather.js:675-678 `KIND`) |
| play.ts:192-196 (hold, air) | true gravity already: `b.vy += m.g*dt` | add spin |
| play.ts:211-219 (loose) | bounce factors .6, .5 and .55 | P/gather.js:537-601 |
| play.ts:209 (skip) | `data-touch` for 420 ms | add `touch.light` and a small-part `hit` on each chip it touches (§4.6) |
| Call sites | brief-view.tsx:353 (`to` keeps its last point), :389 (the catch onto the character); wait-lab.tsx:84, :102; use-pointing.ts:509-522 `flyPin` (its `to` returns the window centre when there is no frame, :514; H9) | `to: () => Pt \| null`. Pass the target element. |

### §4.5 Bisque, a little android

| Part | File:line now | Change (reference) |
|---|---|---|
| Body | bodies.ts:41-66 `bisque()`. The lid is one Group with the knob as a child (:47-48). `heat()` writes `lid.position.y` and `lid.rotation.z` (:59-64). | The lid chain becomes `lidYaw → lidLean → lidHinge → lid` (P/bisque.js:155-161). The knob gets an emissive lens (P:162-171; H16). `drawBisque` (:27-40) gets eyes as a thin line, a dim and a scan. The mouth glows under the hatch (P:618-619). All of these read frame fields. Nothing reaches into the body (body.ts:6). |
| Hands | floating.ts:75 `motion: { bob; hz; squash; stretch? }`; :96-101 places the hands straight from `f.hands` | Add `motion.servo?: { response: number; damping: number; hold: number }`: per axis, under-damped (.14 s, .66) and snapped dead (P/bisque.js:67-77). It runs on `f.aim`, the raw pose targets. Not on `f.hands`: drive.ts:163 has already eased those at rate 11, which takes away the crisp start. |
| Manner | manner.ts:46-85 `withManner` | Bisque's ways: the lid leads and the body follows (`lag`). Also the lean, the hatch, the antenna blink and pulse, a still rest (drive.ts:31 makes the rest hands bob), the trip's look and tuck, and its emotes. |
| Play | play.ts:167-229 `frame`, and the tricks at :144-165 | A Bisque style module: orbit rings (P/bisque.js:289-310, drawn in 3D there; in SVG or DOM in the product), thought (:748), scan (:773), still stack (:788), shots at 820 px/s with recoil (:812-843), stow (:845), probe, bat, low rings, hatch pocket, glad spin (§4.5 table) |
| Needs | — | `BodyFrame.aim`, `.head`, `.cue` and `.trip`; `CreatureLive.cue` and `.top` (F0b); fling's `'bisque'` style (L4); touch (L3) |

### §4.6 Light and touch

| What | Where |
|---|---|
| New module | S/lib/studio/touch.ts and touch.test.ts. Port P/index.html:118-202 `stage()`: light :137, paint :143-160, strike :171-179, hit :181-188, tick :190-202. The prototype measures with `offsetLeft`, relative to its pane. The product needs `getBoundingClientRect` every frame for elements in the viewport. |
| Layer | Fixed, `pointer-events: none`, z-index just under play.css:3's `z-index: 70`. Inline styles: there is no Kiln CSS route for it (H5). |
| Callers | play.ts (chips at :209; the lights of held sparks); fling.ts (light in flight and on landing, the hit on impact); live.ts (the perch glow from `body.lights` on each drawn frame, :413-430; the arrival hit in `arrive()` :262-269, from `peak`); the ways' requests (`knock`, see the seams) |
| Targets | brief-view.tsx:338-344 `targetOf(m)` (a map piece, a brief section or a pane's dot). The ember lights only the frame element (use-pointing.ts:511-517 `frameBox().f`). Perches carry `data-cinder-perch`: S/components/kiln/ask.tsx:69 `.k-made`; S/components/studio/home/home-start.tsx:239 (the composer); views/app-view.tsx:288 and :297 (the device screen and the sleep card, H8); map/flowmap.ts:244 and :257 (nodes and records, which are `<button>`s) |

### §4.7 Move animations

| File:line | Now | Change |
|---|---|---|
| live.ts:209-217 `glideTo(el, res, throwAt?)` | `pos.to(t.x, t.y, { response, damping: throwAt === undefined ? .86 : .78 })` | Read `stage.body.trip`. Bisque: the head turns first for about .44 s (look .3 s, then tuck .14 s; P/bisque.js:727-744), damping .72, and `frame.trip = 'look' \| 'go'`. Gather keeps today's numbers (P/gather.js:465-493). |
| live.ts:262-269 `arrive()` | `drv.land(peak)` | add `touch.hit(seat.el, …, mass 2 to 3)` (P/gather.js:486; P/bisque.js:741-744) |
| drive.ts:75 `G = 18`; :137-141 hop and air | — | Gather's "truer arcs on its hops" |
| lineup.ts:137-145 | the walk back to its place, with hops | per character |

### §4.8 Left alone

| File:line | Now | Change |
|---|---|---|
| live.ts:128 `lastInput`; :346 the doze rule; :487-496 a pointer move wakes it with a startle; :526-541 the listeners; :567 `dozeAfter: o.dozeAfter ?? 25000`; :310-316 `driveMood` | one doze at 25 s | The ladder: emotes from 20 s, drowsy at 90 s, asleep at 120 s, each character's own wake. Studio's own calls count as activity too (H19). |
| S/hooks/character.ts:43 `swap()` | `next.dozeAfter = cur.dozeAfter` copies Kiln Cinder's 25000 (D/kiln/project/components/bundle.js:438) onto the creature | carry it only when a page set it (H2) |
| drive.ts:24 (the `asleep` mood), :126-127 (blinks) | — | lids and a no-blink switch, through the frame (P/gather.js:389 `noBlink`) |
| lineup.ts:26 `DOZE_MS = 30_000`; :146-151 fidgets; :119 mood | — | the same ladder and picker |
| Emotes | — | P/gather.js:934-1160 (seven emotes and the XE/XS/XF overlay; `applyX` :1305-1313, `mergeHands` :1314), sleep :1193-1304. P/bisque.js:1034-1219 (emotes; the picker :1187-1206), the ladder :1221-1360, reduced motion :1358. |

**Prototype units (H24):** P/gather.js draws the body 120 px tall, `Z = 120/76` (P:152). P/bisque.js uses `S` px per unit (P:80). Divide the prototype's px lengths, speeds and gravities by these before porting.

---

## 2. Seams: where per-character behaviour plugs in

| Need | Seam that exists | Recommended addition |
|---|---|---|
| Bisque's lid, hatch, antenna, eyes line, dim; Gather's lid cut, dim, shiver | `BodyFrame` (body.ts:20-64), read by bodies. Rule: nothing outside body.ts's types reaches into a body (body.ts:6). | Frame fields that a manner's ways write and a body reads: `lid`, `dim`, `glow`, `shiver`, `head{turn, lean, hatch, light}` |
| Motor hands | `floatingBody` (floating.ts:82-115) owns the hand state; `motion` holds the body's values | `motion.servo` (a body value, not a fork), run on `f.aim` |
| Crisp starts | drive.ts:161-166 eases the hands at rate 11 | the driver also writes `frame.aim`, the pose's raw targets |
| Per-character frame shaping (emotes, drowsy, sleep, wake, head first) | `withManner` (manner.ts:46): it wraps any body, so it shows in the lineup and live | `Manner.ways?: Ways` with a `shape(out, f, dt)` hook. One file per character (gather-ways.ts, bisque-ways.ts). Gather is also wrapped, in an identity manner (H13). |
| The ladder and the picker, one for both | live.ts upkeep (:346), the lineup's fidgets (:146) | a pure `creature/emote.ts`, used by live.ts and lineup.ts. Each body says which emotes it has (`CreatureBody.emotes`); live.ts reads only that list (it "never looks inside a body"). |
| Events from the play (a thought arrives, hatch, recoil) | `juggle(on)` path: live.ts:601 → kiln.d.ts:42 → hooks/character.ts:34 → play.ts:176 | `CreatureLive.cue(kind, dir?)`. live.ts counts cues into `frame.cue`; the ways detect new counts. Wire it on all three hops (H4). |
| Where a thought comes to it | `juggle()` returns only the palms | `CreatureLive.top()`, from `CreatureBody.top` (world units), projected the way `juggle` projects (live.ts:605-610) |
| Per-character trip | `glideTo` damping (live.ts:215) | `CreatureBody.trip` metadata and `frame.trip` |
| The frost layer | stage.ts is the one renderer; the lineup copies stage.ts (lineup.ts:8-10) | `CreatureBody.frost` (an outline, after draw), placed by stage.ts and lineup.ts |
| The character's own light, and emotes that touch the page (Bisque's tidy, Gather's spark to itself) | the body draws only into its canvas; live.ts owns the DOM | after draw, `CreatureBody.lights` and `CreatureBody.knock`. live.ts and lineup.ts turn them into `touch` calls. |
| Two play styles | `createPlay(deps)` (play.ts:90), one closure. `MANNER` holds numbers only (:29). | Keep the shell: the API, the schedule (:251-254), shelf and stray (:179), homed, roof and ceiling (:113-126), the trip (:155). Add a `PlayStyle` per character: today's juggle (Cinder exactly as today; Gather enhanced) and Bisque's orbit. |
| One throw for sparks and the ember | `throwSpark` (play.ts:50) and `throwEmber` (ember.ts:7) are near-copies | `fling(who, f)` in thread/fling.ts. The two become thin wrappers. |

### Minimal interface additions (fix these first, in F0b)

```ts
// S/creature/body.ts
export type CreatureName = 'bisque' | 'gather';
export type Rest = 'awake' | 'drowsy' | 'asleep' | 'waking';
export interface EmoteDef { id: string; weight: number; /** s, the longest it takes */ dur: number; /** wins while the pointer is near and moving */ pointer?: boolean }
export interface EmoteNow { id: string; /** s, on its own clock */ t: number; dir: 1 | -1; size: number; speed: number; kind: number }
export interface BodyFrame {
  /* …today's fields… */
  /** The pose's targets before the driver eases them ([left, right], world units): servo hands follow these. */
  aim: [Vec3, Vec3];
  rest: Rest; restT: number;
  emote: EmoteNow | null;
  /** A trip: the head first ('look'), then the move ('go'). */
  trip: 'look' | 'go' | null;
  /** Counts of the page's cues since the body was made; `dir` is the last recoil's side. */
  cue: { blink: number; open: number; recoil: number; dir: number };
  /** Written by a manner's ways, read by bodies; 0 when nothing asks. */
  lid: number; dim: number; glow: number; shiver: number;
  /** Bisque's lid over its body (radians), its hatch (0 shut to 1 open) and its antenna (0 to 1). Other bodies ignore it. */
  head: { turn: number; lean: number; hatch: number; light: number };
}
export interface CreatureBody {
  /* …today's members… */
  readonly emotes?: readonly EmoteDef[];
  readonly trip?: { lead: number; damping: number; thrown: number };
  readonly top?: Vec3;
  /** After draw (world units): the frosted backdrop's ellipse, the squash and roll drawn, and its opacity. */
  readonly frost?: { x: number; y: number; rx: number; ry: number; sx: number; sy: number; roll: number; a: number } | null;
  /** After draw: its own lights, which light its perch. */
  readonly lights?: readonly { at: Vec3; power: number; color: string }[];
  /** After draw: an emote that touches what it stands on (world units, px/s); the stage's owner hits the perch. */
  readonly knock?: { at: Vec3; v: [number, number]; mass: number } | null;
}

// S/creature/floating.ts
motion: { bob: number; hz: number; squash: number; stretch?: boolean; servo?: { response: number; damping: number; hold: number } };

// S/components/studio/characters/manner.ts
export interface Ways {
  readonly emotes: readonly EmoteDef[];
  readonly trip?: CreatureBody['trip'];
  /** After the manner's own shaping. It reads f (rest, emote, cue, trip, aim) and may write any field of out. */
  shape(out: BodyFrame, f: BodyFrame, dt: number): void;
}
export interface Manner { /* today's */ ways?: Ways }
export const MANNERS: Record<CreatureName, Manner>;   // gather: identity values (lag 0, hop 1, squash 1, thud 0, heat {1, 0, .05}, smile 0, tilt 0, sway 0, upright 1, reach 1) and GATHER_WAYS

// S/creature/live.ts: CreatureLive. In S/kiln/kiln.d.ts the same members are optional on KilnCinderLive. Forward them in hooks/character.ts as getters, like `juggle` at :34.
cue(kind: 'blink' | 'open' | 'shut' | 'recoil', dir?: number): void;
top(): [number, number] | null;
/** Plays emote id now (null: none), whatever the ladder says. For the playground and the specs. */
emote(id: string | null): void;
// state(): add `rest?: Rest`

// S/creature/emote.ts (new, pure)
export function picker(defs: readonly EmoteDef[], rnd?: () => number): { next(room: number, pointerNear: boolean): EmoteNow | null };
/** Thresholds scale from dozeAfter (120 s gives 20, 90 and 120 s; the playground's 3 s compresses the ladder). */
export function ladder(dozeAfter: () => number): { step(dt: number, idleMs: number, free: boolean): { rest: Rest; restT: number; emoteDue: boolean }; wake(): void };

// S/lib/studio/touch.ts (new, no React)
export interface Light { set(x: number, y: number, z: number, power: number): void; on(els: readonly Element[]): void; color(c: string): void; off(): void }
export function light(color: string, on?: readonly Element[]): Light;
export function hit(el: Element, x: number, y: number, vx: number, vy: number, mass: number, card?: Element | null): void;
// the maths, exported for touch.test.ts
export const peak: (power: number, z: number) => number;      // min(1, power·(45/z)²)
export const falloff: (d: number, z: number) => number;       // (1 + (d/z)²)^-1.5
export const massOf: (w: number, h: number) => number;        // max(.6, √(w·h)/40)
export const cap: (v: number, amp: number, response: number) => number;   // see H15

// S/components/studio/thread/fling.ts (new)
export interface Fling { kind: 'spark' | 'ember' | 'catch'; from: Pt; to: () => Pt | null; target?: Element | null; lit?: readonly Element[]; landed: () => void }
export function fling(who: Character, f: Fling): () => void;   // returns stop
// wrappers (call sites change in F0b):
throwSpark(from: Pt, to: () => Pt | null, landed: () => void, who: Character, target?: Element | null): void;
throwEmber(from: Pt, to: () => Pt | null, landed: () => void, who: Character, lit?: readonly Element[]): () => void;

// S/components/studio/thread/play-style.ts (new, types only)
export interface PlayCtx { c: CinderApi; who: Character; t: number; h: { x: number; y: number; reach: number }; palms: [Pt, Pt] | null; top: Pt | null;
  homed: boolean; roof: number; fly: boolean; rail: DOMRect | undefined; floor: number; chips(): Element[]; nod(): void }
export interface PlayStyle {
  add(x: PlayCtx): void; skip(x: PlayCtx): void; high(x: PlayCtx): void; tower(x: PlayCtx): void;
  readonly busy: boolean; frame(x: PlayCtx, dt: number): void; bat(x: PlayCtx, e: PointerEvent): void;
  take(x: PlayCtx): Pt | null; home(x: PlayCtx): void; end(x: PlayCtx, glad: boolean): boolean; dispose(): void;
}
```

---

## 3. Lanes

### Foundation (one after the other, before any lane starts)

| Step | Owns (exclusively while it runs) | Leaves Studio |
|---|---|---|
| **F0a** Cast and blue (§9 step 1) | everything in the §4.1 and §4.2 tables, plus the e2e updates for cast and blue (§4 below: rows T1-T9) | Clinker gone everywhere. Gather blue. Suite green. |
| **F0b** Contracts, split and stubs | 1. Split S/creature/bodies.ts into S/creature/gather.ts, S/creature/bisque.ts and a `bodies.ts` registry (a pure move; `centred` stays in bodies.ts or moves to floating.ts). 2. The §2 types: body.ts, index.ts exports, floating.ts `servo` type only. 3. drive.ts:84 literal defaults and the `aim` write at :161-163. 4. manner.ts: copy every new field, forward every optional member, the `ways` hook, `MANNERS.gather` (identity). body-of.ts:14 wraps Gather. 5. Empty stubs: characters/gather-ways.ts and bisque-ways.ts. 6. live.ts: `cue` counters into the frame after `drv.step` (:424-427), `top()`, `emote()`, defaults for rest, trip and head, and `stage.backdrop` appended. 7. stage.ts: create the `backdrop` element (hidden). 8. kiln.d.ts optional members. 9. hooks/character.ts getters and the `dozeAfter` carry fix. 10. Stubs with the final exports: touch.ts (no-ops), fling.ts (today's two throws moved behind `fling`, behaviour unchanged), play-style.ts. 11. The call sites move to the new signatures: brief-view.tsx:353 and :389, wait-lab.tsx:84 and :102, use-pointing.ts:521 (pass `readCharacter()`; `to` returns null when gone). 12. Empty thread/fling.css and thread/play-bisque.css, imported at brief-view.tsx:44, wait-lab.tsx:17 and use-pointing.ts:33. 13. Playground: bodies come from `bodyOf` (H14); buttons for emote and cue. | It compiles. Nothing looks different. |

F0b's source edits can start once F0a's source commit lands. F0a's e2e updates go on alongside it (they touch test files only).

### Parallel lanes (all start after F0b; no file is shared between them)

| Lane | Sections | Owns exclusively | Depends on |
|---|---|---|---|
| **L1 Gather body** | §4.3 frost and face rule; Gather's own drowsy, asleep, wake and emote visuals (§4.8) | S/creature/gather.ts; S/creature/stage.ts (backdrop placement and blending); S/components/studio/characters/gather-ways.ts; a new S/creature/frost.ts helper `placeFrost(el, frost, unit, cx, cy)`, which stage.ts and lineup.ts call (F0b adds the call in lineup.ts) | F0b only. Its light output (`lights`) is consumed by L7. |
| **L2 Bisque body** | §4.5 body: lid, hatch, antenna, eyes, motor hands; §4.7 its trip values; §4.8 its emotes, low battery, standby, boot | S/creature/bisque.ts; S/creature/floating.ts (servo); S/components/studio/characters/bisque-ways.ts | F0b. `cue` and `trip` reach it through the frame, so it can test them in the playground. |
| **L3 Touch** | §4.6 module | S/lib/studio/touch.ts, S/lib/studio/touch.test.ts | F0b (the export list) |
| **L4 Fling** | §4.4 flights and landings, both throws; Bisque's straight shot with ring and bracket (§4.5); the ember (§4.6) | S/components/studio/thread/fling.ts, thread/fling.css, workspace/ember.ts, workspace/pointing.css (`.s-ember`, only if needed) | F0b. Real light and hits after L3 merges. |
| **L5 Play shell + juggle** | §4.4 the juggle enhancements; §4.6 the skip; the `PlayStyle` dispatch | S/components/studio/thread/play.ts, thread/play.css; a new thread/play-juggle.ts (today's frame, moved; Cinder exactly as today) | F0b |
| **L6 Bisque play** | §4.5 the thinking table: orbits, scan, probe, stack, shots, bat, low, pocket, glad | S/components/studio/thread/play-bisque.ts, thread/play-bisque.css | Developed against play-style.ts. To integrate, it needs L5's dispatch merged, plus L4 (shots) and L2 (hatch and antenna visuals; until then cues do nothing visible). |
| **L7 Ladder, trips, perch** | §4.7 generic; §4.8 the ladder, picker, activity, wake; §4.6 the perch glow and arrival hit | S/creature/emote.ts, S/creature/live.ts, S/creature/drive.ts, S/components/studio/characters/lineup.ts, S/creature/README.md, the playground after F0b | F0b. Real light after L3. Needs the `trip`, `lights` and `emotes` values from L1 and L2 (metadata only; stubs until then). |

**Merge order:** F0a → F0b → L3 → L4 → L1 → L2 → L5 → L7 → L6 → T.

**T, tests and docs (last):** E/tests/interview-states.spec.ts (`playing('bisque')`; the linger rules, H10); characters.creature.spec.ts (the ladder via `emote()`, two characters); creature.spec.ts (the frost element is present); a shots pass; README text gathered from the lanes' reports.

**Files more than one step must touch, and the order:**
- body.ts, kiln.d.ts, hooks/character.ts, manner.ts and body-of.ts are frozen after F0b. A lane that needs a change asks for it. The integrator makes it on the integration branch, and the lanes rebase.
- lineup.ts: F0a (clinker), then F0b (the frost call), then L7.
- live.ts: F0b, then L7.
- playground.tsx: F0a, then F0b, then L7.
- brief-view.tsx and wait-lab.tsx: F0a and F0b only.
- README.md: L7; the others write notes in their reports, and T merges them.
- e2e files: F0a, then T.

---

## 4. Tests

### Tests that break, and why

| # | Spec:line | Project | Why |
|---|---|---|---|
| T1 | E/tests/palettes.spec.ts:11-16 `ROOMS`, :79 loop, :114, :128, :155, :163 | desktop | `clinker` entries. Gather's values become Clinker's (#2b7fff and #1f6fff, focus #e1e4e9 and #1b1d21, canvas #f1f3f5, on-focus #0b0c0f and #ffffff). In the loop, a stored `cinder` now reads as Gather, so `palette` is 'gather', not null; test Kiln's room through `studio-body` (:99-112 does). :128 and :155 use clinker; use gather. |
| T2 | E/tests/app-view.spec.ts:156-182 | desktop | Gather's ring `rgb(223, 229, 229)` becomes `rgb(225, 228, 233)`. Cinder's room is set by `studio-character='cinder'` (:160), which now reads as Gather; use `studio-body`. |
| T3 | E/tests/characters.creature.spec.ts: 24, 35-36, 44, 51-56, 61-89, 115-146, 148-177, 179-184, 186-209, 219-241, 243-251, 253-264 | creature | Four places become two. `ready()` names clinker. Clinker's poke and heat. Choosing Cinder. Arrows wrap through Cinder. The older-switch test (H17). The no-3D sentence. "Two rows of two" at 400 px. |
| T4 | E/tests/palettes.creature.spec.ts: 19, 50-77, 79-95, 100-113, 115-133, 135-153 | creature | `ready()` names clinker. Choosing Clinker and Cinder. Hues `[null aqua, clinker blue, bisque violet]` become `[null blue, bisque violet]`. A stored clinker reads as Gather. Cinder set by `studio-character` must go through `studio-body`. `n > 30` at the first frame with frosted glass (H7). |
| T5 | E/tests/palettes-canvas.creature.spec.ts: 20, 35-46, 61-66 | creature | `ready()` names clinker. Gather 'aqua' becomes 'blue'. Clinker's poke sparks. Home's glass: Gather is blue, and the other tab's `clinker` changes nothing now: use bisque, violet. |
| T6 | E/tests/creature.spec.ts:200-217 | creature | Cinder is chosen in another tab with `studio-character='cinder'`, which now reads as Gather; use `studio-body='cinder'`. |
| T7 | E/tests/shots/palettes.spec.ts:15, :31, :63 | shots | The CHARACTERS list (cinder through `studio-character` is Gather now); the lineup names |
| T8 | E/tests/interview-states.spec.ts:57-59, :421, :830 | desktop | They stay green only if the precedence in H1 holds: fixture `studio-body=cinder` plus `studio-character=cinder` must still be Cinder. |
| T9 | E/creature-kit.ts:83-97 `hotHues` | — | The hue families are fine (blue is 200-235). The saturation floor of .3 excludes frosted pixels (H7). |
| T10 | interview-states.spec.ts:756-823 `playing()` | desktop | A Bisque run needs `playing('bisque')` (Who type :24, `open`/`hitOf` :61, :76). Gather's lingering beads must keep the invariants: no spark over the composer's words, none over the new control for 1.5 s, `made = 0` under reduced motion (H10). |

There are no unit tests that break. The `bun:test` files that say "character" are about a site's look.

### How to run

- Install: `bun install` (repo root). `cd studio/web/e2e && bun install && ./node_modules/.bin/playwright install chromium`. node_modules is not installed in this checkout.
- Types and lint (there is no script): `cd studio/web && bunx tsc --noEmit`; `bun run lint`.
- Unit: `cd studio/web && bun test src/lib/studio/touch.test.ts`. The springs are real if you load D/kiln/tools/motion-runtime.js the way S/lib/studio/motion.test.ts:9-13 does.
- Tokens: `cd studio/web && bun run kiln:sync`. Today it regenerates kiln.css and public/kiln/bundle.js byte-identical (checked), so the only diff will be the token change.
- e2e, from studio/web/e2e. No dev server may run in studio/web at the same time. Set `E2E_PORT` so this checkout does not reuse another worktree's server (playwright.config.ts:5, `reuseExistingServer`).
  - `E2E_PORT=3262 ./node_modules/.bin/playwright test --project=desktop`: every spec except shots, the timing gates and `*creature.spec.ts`. This includes palettes.spec, app-view and interview-states.
  - `E2E_PORT=3262 ./node_modules/.bin/playwright test --project=creature`: the specs matching `/creature\.spec\.ts$/`, which are creature, characters.creature, palettes.creature and palettes-canvas.creature. They run in swiftshader (config :38).
  - `bun run shots` (`--project=shots`): writes `e2e/out/<name>.png`. It asserts nothing about colours; read the shots by eye.
  - `bun run motion`: the motion-power gate, then motion.spec and cinder.spec on a production build at E2E_PORT+1. It needs AC power and the `performance` profile. These cover Cinder only and should not change.
- **Goldens:** none are committed. There is no `toHaveScreenshot`, no `-snapshots` folder, and `out/` and `test-results/` are git-ignored (e2e/.gitignore). The "goldens" are the literal values in the specs (ROOMS, hue families, ring colours, names, meters, accessible names, the no-3D sentence). Update them by hand in the T1-T7 rows.

---

## 5. Hazards

| # | Hazard |
|---|---|
| H1 | **Precedence of saved choices.** Every desktop spec sets `studio-body=cinder` (fixtures.ts:93), and interview-states also stores `studio-character=cinder` (:58). If "a stored cinder reads as Gather" is checked before `studio-body`, every Cinder suite silently becomes Gather. Keep the order: stored choosable value, then BODY_KEY, then Gather. Use it identically in `readCharacter` and `PALETTE_INIT`: palettes.spec:93 fails on any flash of another palette. |
| H2 | hooks/character.ts:43 `swap()` copies `dozeAfter` from Kiln's Cinder (25000) onto the creature. Changing live.ts:567 to 120 s does nothing on real pages until this is fixed. |
| H3 | `withManner` (manner.ts:69-80) copies frame fields one by one and forwards only `object`, `size`, `heat` and `setLight`. Any new BodyFrame field, or optional member (`frost`, `lights`, `emotes`, `trip`, `top`, `knock`), is silently lost for Bisque, and for Gather once it is wrapped. TypeScript does not catch it. Per-frame outputs need getters. |
| H4 | New creature calls must be added in three places: live.ts `CreatureLive`, kiln.d.ts `KilnCinderLive` (hand-written, :5-43) and hooks/character.ts (getters like :32-34). Otherwise play.ts gets `undefined` and the feature is a silent no-op. |
| H5 | **Generated files.** S/kiln/kiln.css and studio/web/public/kiln/bundle.js come from `kiln:sync`: never edit them. kiln-sync.mjs:29 hard-codes the palette names. `.k-creature*` classes are Kiln CSS (D/kiln/parts/01-cinder.css → bundle.css through `kiln3/merge.py`, which is not in the repo). Keep the new layers' styles (frost, touch, beads, rings) inline or in studio/web CSS. |
| H6 | **backdrop-filter inside `.k-creature-layer`.** live.ts:400-402 sets `clip-path` on the layer whenever the perch is in a scroller or the body is sunk, and the layer and group fade by opacity. In Chromium, an ancestor with clip-path, opacity below 1, a filter or a mask is a Backdrop Root, so the frost blurs nothing behind it. The prototype's pane has none of these, so it hides the problem. Check it first on a rail or pane perch. Fallback: a sibling fixed `div` with its own clip-path. |
| H7 | `hotHues` counts only pixels with saturation ≥ .3 and lightness from .25 to .92. Frosted rest glass is pale and unsaturated, and the blur shows the page behind it. The `n > 30` (palettes.creature:109) and `share ≥ .7` checks may fail at rest. |
| H8 | `touch.hit` writes inline `translate`/`rotate`/`scale` and clears them to ''. That overrides stylesheet values on elements that set them (since.css:55, home.css:27-71, tile.css:54-55, characters.css:16). It would also move `.k-deviceframe__screen` (app-view.tsx:288), which hosts the preview iframe: the iframe would scale, and the pointing bridge's mapping from the frame box would skew. Compose with the stylesheet's value, or skip such elements, and never hit a frame's host. |
| H9 | The ember's `to()` (use-pointing.ts:512-517) never says the target is gone: with no frame it returns the window centre, so a lingering landing would jump to the middle of the screen. brief-view's `to` keeps the last point. Both must return null when the target is gone. |
| H10 | The interview invariants count `.s-spark` (interview-states:94, :110, :138). Beads, rings and shots drawn with another class escape those checks. Drawn as `.s-spark`, they stay about 2.3 s longer. Decide the class policy up front. |
| H11 | A Bisque orbit that passes behind the body: the sparks are fixed at z-index 70 (play.css:3), over the creature layer (z 30, `--layer-creature`). The back half of a ring needs a z-index under that layer, changed per frame. The prototype draws its rings and marks in WebGL (P/bisque.js:289-345); the product puts them in the DOM (§10). |
| H12 | The perch glow runs on every page, every drawn frame (about 30 a second at rest). Each frame is gradient writes and `getBoundingClientRect`: a repaint even when idle. Skip a frame when nothing changed (a key, as `makeFace` does at floating.ts:53). The motion gates allow no long task over 50 ms. |
| H13 | Wrapping Gather in `withManner` changes `drawn` (lineup.ts:165 reads `body.drawn ?? f`). The identity manner must really be identity: the heat hold clamps `cool` to .05 at the least (manner.ts:62). |
| H14 | The playground swaps bodies with `api.creature(name)` (playground.tsx:133). That goes to `stage.named()`, a raw body in Kiln orange with no manner, so Bisque's hands, lid and emotes would not show there. Use `bodyOf`. |
| H15 | The spec's soft cap, `amp·tanh(v/amp)` on velocity, is not the prototype's. P/index.html:170 caps the velocity at `m = amp·2π/response`, so the displacement peaks at `amp`. Port the prototype's. |
| H16 | §4.5 and §8 say "no lens dot", but P/bisque.js:162-171 gives the knob a lens as its emissive map (dark when off). Ask the person. |
| H17 | With Cinder hidden, `studio-body=cinder` makes `mine === 'cinder'`, and Cinder has no place on the line. characters-view.tsx:27 would show Cinder's words under no button. Decide what the picker shows. characters.creature:179-184 changes with it. |
| H18 | A stale `data-palette="clinker"` makes glass.ts:89 throw (`HEAT.clinker` is undefined). Add the guard. |
| H19 | "Activity" today means only pointer, keys, wheel and input (live.ts:526-536). `setMood`, `work`, `react`, `say`, `speak` and `attend` do not reset `lastInput`, so emotes could start in the middle of a turn's quiet part. Add an activity clock to the API calls. |
| H20 | The creature's canvas is 170 px square (place.ts:6). An emote drawn in 3D beyond it (a toss, a stretch) is cut off. The lineup's canvas covers the window, so it shows there: the two places differ. |
| H21 | A builder will not expect these: Gather's frost turns translucent, so stage.ts's additive halo and floor glow (:109-110) and the contact shadow (:108) now show through the body. Retune them against P/gather.js:807-825. |
| H22 | Branches: the voice branch (`abdulrehman/2026-11-22-voice`) also edits live.ts and the mouth; whichever lands second rebases. The memory note "never edit `src/creature/`" no longer holds (§6). |
| H23 | The real Studio follows the studio branch only when `~/.config/studio-real/update.sh` is run. Do not run it without the person's word. There is no schema change. |
| H24 | The prototypes are scaled: Gather `Z = 120/76` (P/gather.js:152), Bisque `S` px per unit (P/bisque.js:80). Ported unscaled, every length, speed and gravity is about 1.6 times too large. P/gather.js's throw also takes a fixed `tx, ty` (P:680), but the product must read `to()` every frame. |
