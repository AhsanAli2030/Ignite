# Bisque: UI Contract values

For the builder. Every number the approved prototype uses, where it lands in the product, and what to do about scale.
Design = `docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md`. Prototype = `studio/design/kiln/prototypes/characters/bisque.js` (v4), cited `bisque.js:<line>`. Host = `.../characters/index.html`, cited `index.html:<line>`. Product paths are under `studio/web/src/`.

## 0. How to read this

**Basis codes** (a value in px, px/s or a length says which it is):

| Code | Meaning | What the builder does |
|---|---|---|
| T | time, angle, percent, weight, spring response/damping, unitless | unchanged |
| U | world units from the body (drive.ts units) | unchanged. Draw as units x live unit (`lay().unit` in `creature/live.ts`; it already follows `sizeAt`'s sizes 1 to .6) |
| B | px that belong to the body (a hand's reach, the hatch lift, a recoil kick) | multiply by .66 for product px, or better divide by 50 and use as U |
| P | px on the page (a shot's speed, a bracket, the page's gravity, a light's z) | unchanged. The prototype pane is real CSS px, the same as the page |
| S | px that belong to a spark (stack spacing, a spark's size) | derive from `MANNER.bisque.size` (12; the head is `size + 1` = 13), not from the body |

**Scale.** Prototype: body box 2.3 U tall at S = 50 px/U = 115 px (knob to foot 2.4 U = 120 px; about 130 px with hands or lid up). S is `clamp(floor((pieceTop - 14) / 2.91), 36, 50)` by the room over the piece (`bisque.js:374`). Product: `BODY_PX` = 76 px in a 170 px `BOX` (`creature/place.ts`); `stage.layout.unit` = 32.9 px/U (computed from `stage.ts fit()`, FOV 22, read it at run time). So f = 32.9 / 50 = **.66**. One body height (BH) = 115 px prototype = 76 px product; px / 115 gives BH.
**Rule:** write every B value as U (px / 50) and multiply by the live unit, never as a constant, so the product's size steps (1, .9, .8, .7, .6) scale it like the prototype's S clamp. Where a cell says "B" it shows both the prototype px and the product px at size 1.
**Springs.** Kiln spring `{response s (period), damping}` is the same closed form in both (`bisque.js:34-54`; product `window.Kiln.motion.spring`). The prototype runs its springs in px, degrees and percent so Kiln's `.05` settle threshold is invisible. Product springs must stay in px, deg and percent (not in world units, where .05 U is 1.6 px and shows).
**`servo(s, dt, hold)`** (`bisque.js:68`): step the spring, then snap it dead when `|value - target| < hold` and `|velocity| < hold x 30`. This is the "firm stop".
**Reduced motion helpers:** `step` = jump to target; `damp` = jump to target; `ease` (fades) still runs (`bisque.js:63-66`).

**Actions the scripts below call** (all in the prototype's state block):
- `blink(k)` = `blinkAntenna(k)`: `ant.blink = max(ant.blink, k)` (`bisque.js:415`).
- `joy(s)`: eyes go happy arcs for s seconds, rate 14/s (`:414`, `:554`).
- `nod()`: `nodS.push(260 deg/s)` plus `hop(2.2)` (half-heights/s); under reduced motion `blink(.5)` only (`:417`).
- `hop(v)`: `airV = max(airV, v)`, none under reduced motion (`:416`); `drive.ts hop` is the same.
- `wide`: eyes x1.18 for a time (`wideUntil`).
- `reach(h, eps, max)`: wait a frame, then until the hand is within eps of its target (`:722`).

**Colours.** The product's `HEAT.bisque` (`lib/studio/heat.ts`) equals the prototype's (`index.html:101`): ramp `#3a3259 #6959a3 #917cdb #b09cfe #e3a5f9 #faeffe`, glow `#b09cfe #9c80f8`, spark `#e3a5f9`, bounce `#b09ff9`. Derived, all from the ramp (`heatCol(h)` = linear along it):

| Colour | Value | Source |
|---|---|---|
| idle thought light | glow[0] `#b09cfe` | `:120` |
| shot, ember, landing light | spark `#e3a5f9` | `:120` |
| knob light | ramp .75 = `#d6a3fa` | `:120` |
| eye light | ramp .62 = `#b59dfe` | `:120` |
| ring colour (orbit) | ramp[3] `#b09cfe` | `:301` |
| mark ring | ramp .7 = `#caa0fc` | `:326` |
| muzzle flash | ramp .8 = `#e3a5f9` | `:1420` |
| face and heat line | ramp .3 + heat x .7 (face); ramp .06 + h x .86 (line) | `:182`, `:611` |
| bracket, scan head, spark core | `--spark` (dark `#faeffe`) | `:116`, `:361` |
| spark ring, scan glow, bar glow start | `--ember` (dark `#9c80f8`) | `:116` |
| tails, bar glow end | `--amber` (dark `#e3a5f9`) | `:116` |

Light theme: `--spark` stays `#faeffe` (near white). The prototype is dark only. **Recommended, not in the prototype:** on the light theme draw the lock-on bracket in `--ember` (`#8b6ee3`) and the scan head core in `--ember`; the ring keeps its heat colour. `touch.ts` follows design §8 for light patches.

## 1. Where the prototype and the design disagree

| # | Item | Prototype | Design | Recommend |
|---|---|---|---|---|
| 1 | Lens dot on the knob | knob has an emissive lens: base `rgb(34,34,34)` on the whole knob plus a radial spot at the front (`bisque.js:163-171`), lit by `ant` level; dark when off | §4.5 and §8: "No lens dot" | Prototype wins: it is approved, and at level 0 the knob is the product's. Tell the person. Dropping the radial spot is one line if they overrule |
| 2 | Trip anticipation | lid looks .3 s, then hands tuck and hatch unlatches .14 s: .44 s before the move (`:731-733`) | §4.9: anticipation 120 to 250 ms | Prototype wins for a trip (the head turn first is the signature, §4.7). Shot anticipation is .21 s (.12 + .09), inside §4.9 |
| 3 | Shot speed | flight time `T = clamp(n / 820, .22, .4)` s (`:828`): 820 px/s holds only for 180 to 328 px; shorter is slower (.22 s), longer is faster (.4 s) | "about 820 px/s", "about .3 s" | Keep the clamp: it gives the design's "about .3 s" on real distances. Do not hold 820 px/s as a constant |
| 4 | Drowsy to asleep | drowsy at 20 s, asleep at about 25 s (5 s apart) | drowsy 90 s, asleep 2 min (30 s apart) | Design wins. Hold the drowsy end pose 3.4 s to 120 s (section 10) |
| 5 | First dream | 3 to 5 s after sleep begins (so a 30 s tour shows one) | every 6 to 10 s | Design wins: first also 6 to 10 s |
| 6 | Ladder clock | compressed: calm 3 s, emotes 4.5 to 7 s apart, max 4 | calm 20 s, emotes 12 to 25 s apart | Design wins (section 10 maps each) |
| 7 | What wakes it | pointer only within 260 px of the face (`:1432-1433`) | "Activity means today's wake signals in `live.ts`" | Design wins: any pointer move, key, wheel, click, typing, Studio event (`live.ts` listeners) |
| 8 | Lid rattle and breathing lift | not present: `lid.position.y = -SEAT + hatch.lift / S + hop x .2` (`:603`) | silent | Prototype wins: drop `.035 x breathe x ...`, `abs(sin(23t)) x .02 x hot` and `rotation.z = sin(31t) x .022 x hot` from `bodies.ts bisque().heat` (a crisp android does not rattle; asleep the lid is seated) |
| 9 | Reduced-motion asleep | its own still pose: flat eye bar, hands docked, sunk, steady standby LED (`:1364`) | "the still `asleep` pose" (drive.ts: arcs shut, hands 'tuck') | Prototype wins for Bisque: it is Bisque's own sleep (§4.8) |
| 10 | Pointer-aware emote vs the ladder clock | pointer near keeps emotes running and only pushes the drowsy deadline back; the wave wins when near and moving (`:1197`, `:1327`) | pointer is "activity" (resets the ladder) and also makes the wave win | Contradiction as written (a moving pointer resets 20 s, so the wave could never come up). Recommended: see section 10, "Two clocks" |
| 11 | Spark size | head 12 px, core drawn from `dab(12)` (`:284`) | n/a | Product wins: head is `MANNER.bisque.size + 1` = 13 px (`play.ts`), because the thoughts are page DOM. Relative to the body this is about 1.6x bigger than in the prototype (13 / 76 vs 12 / 115); check by eye, and if the rings feel heavy lower `MANNER.bisque.size` to 10, not the ring radius |
| 12 | Tail looseness | tails follow on springs `.035 / .06 / .085` s, damping 1 (`:277`) | n/a | Prototype wins for Bisque: `play.ts throwSpark` today uses `.5 / .62 / .76` (loose, for a pulled arc). A straight shot needs tight tails. Gather keeps its own |
| 13 | Rings drawn behind the body | rings and thoughts are 3D with depth: the part behind the body is hidden (`:301-302`, sprites depth-tested) | §10: rings go in the play's DOM layer (SVG ellipses) | Both: SVG ellipses, split into a back half (below the creature canvas) and a front half (above it), and a thought changes layer when its ring z crosses 0 (section 3) |
| 14 | `touch.light` handle | prototype also calls `light.color(c)` (`:541`; host `index.html:141`) | §4.6 lists only `set` and `off` | Add `color(c)` to `touch.ts light()` (or use two lights per thought) |

## 2. The body: motor hands, lid as head, antenna knob, eyes (§4.5)

### 2.1 Motor hands

Lands: `Manner` gets `motor: { response, damping, hold }` (`characters/manner.ts MANNERS.bisque`), applied in `withManner.draw` to `f.hands` (each axis x, y, z) before `body.draw`. Hand poses stay drive.ts's, plus the new ones below.

| What | Value | Basis | Source | Lands |
|---|---|---|---|---|
| Hand servo spring | response .14, damping .66 (about 6.3% over, settled in about .2 s) | T | `:77`, `:639` | `MANNERS.bisque.motor` |
| Firm stop | hold .45 px on x, y, z; also needs speed under hold x 30 = 13.5 px/s. Product: .3 px and 8.9 px/s | B | `:68`, `:640` | `withManner` |
| No drift | Bisque's `rest` is static. drive.ts `HANDS.rest` adds `.03 x sin(1.3t)` (about 1 px): leave it out for Bisque. Other poses keep their own terms | U | `:216` | `drive.ts HANDS` (a per-character flag) or `withManner` (hold the pose's mean) |
| Pose `rest` | L [-1.2, -.3, .27], R [1.2, -.3, .27] (same as drive.ts) | U | `:216` | `drive.ts` |
| Pose `ready` (up at its sides while it thinks; replaces `juggle` for Bisque) | L [-1.16, .5, .34], R [1.16, .5, .34] | U | `:217` | new `HandPose` in `creature/body.ts`; `drive.ts HANDS.ready`; `live.ts juggle(true)` selects it for Bisque |
| Pose `tuck` (trip). Differs from drive.ts `tuck` [-.73, -.72, .5] | L [-1.18, -.08, .04], R [1.18, -.08, .04] | U | `:218` | name it `tucked` |
| Pose `proud` | L [-1.08, -.42, .4], R [1.08, -.42, .4] | U | `:219` | new pose |
| Pose `dock` (docked flush, asleep) | L [-1.1, -.4, .05], R [1.1, -.4, .05] | U | `:220` | new pose |
| Pose `mid` (half unfolded, boot) | L [-1.14, -.2, .12], R [1.14, -.2, .12] | U | `:221` | new pose |
| Pose units | x in half-widths, y in half-heights, z in half-widths from the body's middle; then `manner.reach` .88 multiplies x (prototype: `x x W x REACH x S`) | U | `:71`, `:637` | already how `withManner` works |
| One hand points | `[dx/n x 1.85, dy/n x 1.85 + .15, .32]` (same as drive.ts `pointAt`) | U | `:635` | `drive.ts pointAt` unchanged |
| Hand turn (base) | `rz = side x atan2(y/u + .1, side x x/w) x .8` (same as floating.ts) | T | `:643` | unchanged |
| Wrist turn | spring {response .1, damping .62}, degrees, hold .5. `SNAP` {.1, .62}; `SNAPQ` {.08, .7} (snap back) | T | `:231`, `:645`, `:1012` | `floating.ts` adds to `rotation.z`; `BodyFrame.wrist: [deg, deg]` (suggested) |
| Flex | percent longer along the hand, volume kept: `scale(1 + f/100, 1/sqrt(1 + f/100), same)`; spring {.1, .6}, hold .6; the emotes use 36 | T | `:231`, `:645` | `floating.ts` (replaces `stretch`); `BodyFrame.flex: [%, %]` (suggested) |
| Hand arrives (tolerance) | within 1.5 px on x, y; 3 px on z; `abs(vx) + abs(vy)` under 60 px/s. Product: 1.0 px, 2.0 px, 40 px/s | B | `:235` | the play/emote scripts |
| Hand to a point on the page | the point in px is brought into the body's turned frame: local = rotate by -turn about y; then `x/S`, `(y - lift - bob x .6)/S`, `z/S` in U | B/U | `:628-630` | `live.ts` (viewport px to U with `lay().unit`, face = pos.x, pos.y - stand) |
| Hand placement | `y + lift + bob x .6` (same as floating.ts) | U | `:642` | unchanged |
| Emote hand targets are absolute U from the body's middle (`at(x, y, z)` = middle + x S) | not multiplied by `manner.reach` | U | `:1025` | apply after `reach`, or divide x by .88 |

### 2.2 The lid as a head

Lands: `creature/bodies.ts bisque()` (geometry and groups), new `BodyFrame.lid` fields (suggested: `yaw` deg, `lean` deg, `tilt` deg, `hatchLift` U, `hatchTilt` deg), the springs in `withManner` (state) or a Bisque `heat()` callback.

| What | Value | Basis | Source | Lands |
|---|---|---|---|---|
| Geometry | the clay sphere is open under the lid: `SphereGeometry(1, 64, 48, 0, TAU, .37, PI - .37)`; inside wall `SphereGeometry(.996, 48, 6, ..., .37, .16)` back-faced `0x2b2731` rough .9; mouth disc `CircleGeometry(.48, 40)` `0x0a090d` at y .87 facing up; glaze dip and heat line and foot unchanged | U | `:150-154`, `:172-174` | `bodies.ts bisque()` |
| Lid group chain | `lidYaw` (y = SEAT), `lidLean` (z = RIM), `lidHinge` (z = -2 RIM), `lid` (y = -SEAT, z = RIM); RIM = sin(.37) x 1.008, SEAT = cos(.37) x 1.008; lid shell `SphereGeometry(1.008, 64, 16, 0, TAU, 0, .37)` glaze; clay underside `CircleGeometry(RIM - .004)` at y SEAT - .003 facing down | U | `:156-161` | `bodies.ts` |
| Head turn (yaw) | lid heading follows the look: `clamp((target.x - face.x) / 150, -1, 1) x 62` deg; spring {.16, .62}, hold .4. 150 is a page distance | T + P | `:397`, `:565-571` | `withManner` |
| Head turn from a script | `headOverride` degrees (emotes: radar +-58/48/62, wave 26, dance +-28 to 50, look-around -50, 44, 0; boot -40/-50/44; startled 34) | T | `:569` | emote scripts |
| Lean (tip toward look) | `clamp(9 x abs(lookX) - 10 x lookY, -9, 12)` deg, spring {.18, .64}, hold .3; with an override: `9 x min(1, abs(deg)/40)` | T | `:570` | `withManner` |
| Total tip | `lean + nod x .9 + droop x 16 + sink x 5` deg. Positive tips the near rim down (`lidLean.rotation.x`); negative tips back on the hatch hinge (`lidHinge.rotation.x`) | T | `:598-602` | `bodies.ts` |
| Lid keeps its own heading | `lidYaw.rotation.y = headYaw x DEG - bodyTurn` | T | `:597` | `bodies.ts` |
| Body follows the lid a beat late | `bodyAim` damped to headYaw at rate 6/s; body turn target = bodyAim x .4, spring {.3, .85} | T | `:572-573` | `withManner` (replaces `manner.lag` for turn) |
| Eyes follow quicker | eye look damped at rate 16/s (drive.ts uses 9; `manner.lag` .05 adds a .03 s tau) | T | `:567` | per-character look rate in `drive.ts`, and set Bisque `lag` to 0 for the eyes |
| Hatch lift / tilt springs | each {.2, .55}, start 0; hold: seat clamp below | T | `:399` | `withManner` |
| Open hatch (thought stow) | lift 7 px, tilt 26 deg. Product 4.6 px = .14 U | B | `:849` | stow |
| Open hatch (ember pop) | lift 6 px (4.0 px), tilt 30 deg | B | `:979` | shot |
| Open hatch (unlatch for a trip) | lift 2.4 px (1.6), spring {.12, .6}, no tilt | B | `:732` | trip |
| Open hatch (yawn) | lift 3 px (2.0) {.55, .9}, tilt 11 deg {.6, .9}, held 1.05 s | B | `:1225` | drowsy |
| Open hatch (boot) | lift 3.2 px (2.1) {.12, .6} for .16 s | B | `:1288` | wake |
| Default open | `lift.to(px, {.18, .5})`, `tilt.to(deg, {.2, .5})` | T | `:418` | |
| Close (the click) | `lift.to(0, {.14, .75})`, `tilt.to(0, {.15, .75})` | T | `:419` | |
| Seat click | when lift or tilt goes below 0: clamp to 0; if speed v > 30 keep .2 v as a bounce; if v > 20 and it is the lift: `knobDip.push(-min(60, v x .25))` and `wobV -= min(.25, v / 900)` | B | `:421-424` | `withManner` |
| Hop pops the lid | `lid.position.y = -SEAT + lift/50 + hopLift x .2` (hop height in U x .6 x .2) | U | `:603` | `bodies.ts` |
| Lid knocked off level | `lidTilt`: spring {.14, .6} degrees, hold .2, rotation about z with a pivot at the far rim: `lta = tilt x DEG; ltx = -sign(lta) x RIM x (1 - cos lta); yaw = lid heading; lidYaw.position.set(ltx cos yaw, SEAT + RIM x abs(sin lta), -ltx sin yaw)` | T/U | `:409`, `:599-600` | recalibrate emote; `BodyFrame.lid.tilt` |
| Mouth glow while open | mouth colour `lerp(0x0a090d-ish (.04, .035, .05), heatCol(.5), clamp(lift / 6, 0, 1) x .55)`; lift here in prototype px (lift/6 means "full at a 6 px hatch"): use `hatchLift / .12 U` | B | `:619` | `bodies.ts` |
| Nod | `nodS` spring {.2, .55}, push 260 deg/s; adds to pitch `x DEG x .45` and to lid tip `x .9` | T | `:398`, `:591`, `:598` | `withManner` |

### 2.3 The antenna knob

Lands: `bodies.ts bisque()` (knob material, glow sprite), `BodyFrame.knob` (suggested: `level` 0..1, `hue` as a ramp index 0..1, `dip` U), the level logic in `withManner` or a Bisque `heat()`.

| What | Value | Basis | Source |
|---|---|---|---|
| Knob mesh | `SphereGeometry(.13, 24, 16)`, y 1.09, scale.y .8 (as today); material = clay clone with `emissive`, `emissiveMap` = lens canvas (128 x 64: fill `rgb(34,34,34)`, radial gradient centre (32, 33) r 17: `#fff` at 0, `rgba(255,255,255,.7)` at .5, 0 at 1), `emissiveIntensity = level x 2.4` | U/T | `:163-171`, `:663` |
| Dip | `knobDip` spring {.1, .5}, px, hold .1; `knob.y = 1.09 + dip / 50 x .5`. Pushes in px/s (B, x .66): land of a thought -min(70, .12 v); tap -28; dance -16; tidy knock -20; recalibrate glitch -30; power-down -18, -18, -34; boot -14, -14; seat click above | B | `:398`, `:604` |
| Blink | `ant.blink` set to k, then `x exp(-dt / .14)`: at .14 s it is .37 k, at .3 s .12 k, at .5 s .03 k. k per use: thought lands 1; locked on ring .4; stack set .5; scan bar done .35; shot land .9; twitch .8; self-check .5 to .9; glad ring (recommended) 1 twice | T | `:656` |
| Think glow | `ant.think` eased to its target at rate 3/s; level `think x (.42 + .16 sin(clock x TAU x .8))` (period 1.25 s; no sine under reduced motion) | T | `:655`, `:657` |
| Pulse | `ant.pulse` spring {.25, 1}, 0..100; level = pulse/100. The `pulse` fidget: to 100 {.22, 1} over .38 s, back to 0 {.6, 1} over .5 s | T | `:400`, `:876-882` |
| Seek | `clamp(abs(headYaw - turn) / 45, 0, 1) x .3`: a head turned off its body shows the lens dimly | T | `:658` |
| Standby LED | `stby x (.05 + .2 x (.5 - .5 cos(TAU x clock / 3)))`: 3 s cycle between .05 and .25 (reduced motion: steady .12) | T | `:660` |
| Level | `max(think x dimA, blink x (1 - .3 dim), pulse x dimA, seek x dimA, stby)`, `dimA = 1 - .6 dim` | T | `:659-661` |
| Colour | emissive = `heatCol(blink > think ? .5 + .5 blink : .62 + .2 pulse)`: a full blink starts white-violet (`#faeffe`) and cools through `#e3a5f9` | T | `:662` |
| Glow sprite | additive `SOFT` disc, 30 px in front of the knob, colour as above, opacity level x .7, size `14 + 30 level` px. Product: 9 + 20 level px | B | `:664-666` |
| Light | `knobLt.set(x, y, 46, level x .9 x IZ(46))`, colour `#d6a3fa` | P | `:665` |
| Tip point (where a thought sits) | `knob.localToWorld(0, .14, 0)`; a resting thought sits 7 px above it (S: `size / 2 + 1`) | S | `:667`, `:428` |

### 2.4 Eyes and face

Lands: `bodies.ts drawBisque()` and `floating.ts FaceState/makeFace` (the face key list grows from 9 to 12 fields), `BodyFrame` (`flat`, `dim`, `sweep`).

| What | Value | Basis | Source |
|---|---|---|---|
| Face painter | today's `drawBisque` plus: `dim` (global alpha `1 - .55 dim`), `flat` (a narrow or shut eye stays a bar: height `max(eh, H x .028)`, width `ew x (1 + .3 x clamp(1 - eh / (H x .2), 0, 1))`, rotated by droop), `sweep` (0..1: scan line 2.4 px wide, centre height `cy +- H x .2`, eyes are bars on one side and open on the other; x from `cx - W x .17 - ew` to `cx + W x .17 + ew`) | T | `:181-204`, `:195-200` |
| Repaint key | round each of the 12 fields x 400 | T | `:205-211` |
| Blink | length .16 s, every `2.2 + random x 4` s, a sine dip (same as drive.ts) | T | `:560` |
| Saccades | 35% centred, else random +-.65 x, +-.3 y, every `1.4 + random x 3` s (same as drive.ts); none in reduced motion and none when asleep | T | `:562-564` |
| Eye openness | `open x blink x (1 - eyes) x (1 - lids)`, wide x1.18 for .35 s (thought lands), .3 s (recalibrate snap), .6 s (start) | T | `:607` |
| Eye light | `eyeLt.set(mid.x + lx x 6, mid.y + 4 - ly x 3, 56, ((.1 + .6 x faceHeat) x clamp((open + flat x .12) / .9, 0, 1.2) + dream x .3) x IZ(56))`, colour `#b59dfe`. Offsets 6, 4, 3 px (B: 4, 2.6, 2); at rest about .15 brightness, thinking about .4 | B/P | `:670` |
| Face point (what the head turns about) | `[pos.x + kickX, pos.y - (MID + lift) x S + 4]`; MID 1.61 U; +4 px is B (2.6) | B/U | `:431` |

### 2.5 Body deltas from today (drive.ts and manner.ts)

| What | Prototype | Product today | Lands |
|---|---|---|---|
| Squash spring damping | `wobV += (-90 wob - 11.8 wobV) dt`, and snap `wob = wobV = 0` once `abs(wob) < .006` and `abs(wobV) < .08` (no jelly tail) (`:579-580`) | `-9 wobV`, no snap (`drive.ts`) | per-character drive option (e.g. `createDriver({ wobDamp: 11.8, snap: true })`); the rest of the squash maths is already the same |
| Mood rates | 8/s, heat 3/s (`:551`, `:555`) | same | none |
| Squash / pitch / roll | `squash = (wob + min(.8, speed/1800) x .8) x .7`; roll `(roll + lean + sin(.7t) x .02) x .45 + .16 lx`; pitch `pitch - ly x .2 + leanY` (+ nod, sink, droop) | same through `MANNERS.bisque` (squash .7, upright .45, tilt .16) | none |
| Sway | `sin(t x TAU x .07) x .13` rad | same (`sway`) | none |
| Sleep sink | `lift -= sink x .14 x U` (-.16 U); `sy x= 1 - .045 sink`; `pitch += sink x .1 + droop x .08`; bob x `(1 - .85 sink)`; heat x `(1 - .6 dim)` | n/a | `withManner` (`BodyFrame.sink`) |
| Thinking mood | heat 1, smile .15, open .9, no yaw or pitch, hands `ready` | `working`: heat 1, open .72, yaw .32, pitch .1, smile 0, look [.3, -.5], hands `work` | **Recommended:** while `play` runs Bisque uses the prototype's (a manner/mood override), so it does not squint and turn its body |

## 3. Thinking: arrival, orbit rings, scan, still stack (§4.5)

Lands for all of this: `components/studio/thread/play.ts` (+ `play.css`). A thought = one `play.add()`. The thoughts are page DOM (`i.s-spark`); only the rings and the layer split are new DOM.

### 3.1 A thought arrives and is set on its ring (`thought(i)`, `:748-769`)

| Step | Value | Basis |
|---|---|---|
| Spawn | beside and above the antenna tip: x +-6 px (B, 4), y +74 px (B, 49) over `antRest`; size spring 0 to 100 {.14, .75} (it grows from a point) | B |
| Fall to the antenna | spring {.2, .62}; first touch bounces with restitution .22 (stops when speed < 25 px/s) | T/P |
| On first touch | `blink(1)`, `knobDip.push(-min(70, .12 v))`, eyes wide .35 s. State is `antenna` when speed < 15 px/s and within .8 px | T |
| Look | lid and eyes follow the thought the whole time | |
| Beat, then hand | wait .1 s; the hand on side `i % 2 ? left : right` goes to the antenna: `(+-15, -2, tipZ + 4)` px (B: 9.9, -1.3, 2.6), within 1.2 px, max .6 s | B |
| Grab | thought held at the hand with its offset; wait .05 s | |
| Set on ring | hand goes to the ring's side point (`r.side[0 or 1]`, left or right extreme) minus the grab offset, z - 14 px (B 9.2), within 1.5 px, max .7 s | B/U |
| Release onto the ring | angle springs to its phase slot: offset `e` degrees from `slot`, spring {.42 + abs(e0)/360 x .45, .78}, with the thought's own velocity along the ring tangent; the leftover position offset springs away {.3, .78} (x and y), z offset decays `exp(-dt/.12)`. Locked when `abs(e) < 1 deg` and `abs(e') < 20 deg/s`; then `blink(.4)` | T |
| After | hands pose `ready`; wait .25 s | |
| Spacing in the prototype scene | thoughts 0, 1, 2 at +.3, +.75, +1.2 s into the wait | not product: the product runs one per `play.add()`, queued if the next arrives before this one releases (about 1.3 to 1.6 s each, my estimate) |

### 3.2 The orbit rings

| What | Value | Basis | Source |
|---|---|---|---|
| Rings | three; R (U) 1.62, 1.86, 2.08; tilt about x (a) 20, 27, 15 deg; about z (b) 13, -15, 27 deg (Euler 'ZYX': x = a, z = b); then the whole group tipped by the camera's .1 rad about x | U/T | `:289`, `:298-300` |
| In px | R: prototype 81, 93, 104 px; product 53, 61, 68 px (R x 32.9) | B | |
| In BH | .70, .81, .90 BH (R / 2.3) | | |
| Screen ellipse (what SVG draws) | centre = body middle. Semi-major = R, rotated 13.6, -15.9, 27.8 deg (math sense, y up; for SVG y down use -13.6 etc.). Semi-minor 0.70, 1.00, 0.71 U (product 23, 33, 23 px). Extents above the middle: .78, 1.09, 1.16 U (26, 36, 38 px); half-width 1.58, 1.81, 1.87 U | U | computed from `:300` and `:298` |
| Point on ring i at angle th (screen, y up, before scale) | with `ca/sa = cos/sin(a)`, `cb/sb` of b: `x = R(cb cos th - sa sb sin th)`, `y2 = R(sb cos th + sa cb sin th)`, `z2 = -R ca sin th`; then `y = y2 cos(.1) - z2 sin(.1)`, `z = y2 sin(.1) + z2 cos(.1)` | U | `:307-308` (via the Three transform) |
| Sides (where the hand sets a thought) | `th = atan2(-sa sb, cb)`; left `th + PI`, right `th`: ring 0 175.5 / -4.5 deg, ring 1 186.9 / 6.9, ring 2 172.5 / -7.5 | T | `:304-305` |
| Speed and phase lock | one turn in 2.6 s (`OMEGA = TAU / 2.6`); ring i's slot `OMEGA x clock + i x TAU / 3` (120 deg apart) | T | `:78`, `:309` |
| Centre follows the body | spring {.22, .82} on x and y of the body's middle (so a trip drags the rings a little behind); z of the middle | T | `:290`, `:687-690` |
| Drawn | a 160-segment loop, 1 device px, colour ramp[3] `#b09cfe`; per-point alpha `uA x (.2 + .8 x uTail x exp(-d / .8))`, `d = mod(head - angle, TAU)`: a comet tail trails the thought (e-fold .8 rad = 46 deg), base .2; `uTail` 1, 0 under reduced motion | T | `:291-292`, `:695` |
| Ring alpha | `a0` eases to .5 when its thought is locked, .3 when it is on the ring but not yet locked (rate 6/s), 0 when no thought (rate 4/s); x the thought's alpha; hidden under .01 | T | `:693-694` |
| Product drawing | SVG ellipses in the play's DOM layer (§10): one `<ellipse>` per ring with the transform above, plus the comet as per-segment opacity (about 32 segments per ring) or a masked gradient. Builder's choice for the tail | | design §10 |
| Depth split | a point is behind the body when its `z` (above, after the .1 rad tip) is under 0. Draw the back half and any thought with z < 0 in a layer below the creature canvas (z 29), the rest above (the front half at z 70, before its thoughts: *amended at build, 2026-11-22, the plan said 71, which draws a ring over its own thought*) | U | prototype uses depth testing (`:301`, sprites `:273`) |
| Reduced motion | no orbit and no tail: the thought is placed on its ring at angle `slot + .6 rad`, fades in (rate 10/s), stays still | T | `:909` |

### 3.3 The scan (`scanAnswers`, `:773-785`; `stepScan`, `:699-715`)

Lands: `thread/play.ts` plus `touch.ts` for the chip's light (replaces the 420 ms `data-touch`). Chips: `deps.chips()` (oldest first); the prototype walks the rail's bars top to bottom.

| What | Value | Basis |
|---|---|---|
| Per answer | `scan.bar = i`, head at the left edge; lid and eyes look at the head's point; wait .22 s for the first, .1 s after (a saccade to its start); then `scan.x` spring to the right edge {.3, 1} until within 4 px (max .8 s); head off; `blink(.35)` | T |
| Time per answer | about .26 s of travel (critical spring, time set, not speed set: the same for a wide or narrow chip), plus the .1 to .22 s wait | T |
| Head | 3 x 12 px, radius 2, centred on the answer's vertical middle, background `--spark`, `box-shadow: 0 0 8px 2px --ember`; opacity = `scan.a` eased at rate 20/s on, 8/s off; moved by `translate3d` | P |
| Answer glow | a clone of the answer's box (same radius) filled `linear-gradient(90deg, --ember, --amber)`, revealed left to right by `clip-path: inset(0 (1 - lit)% 0 0 round h/2)`, `lit = clamp((head.x - left) / width, 0, 1)`; opacity eased to .85 at rate 24/s while scanned, held .25 s after, then eased to 0 at rate 2.2/s (gone in about 1.4 s) | P |
| Light | `scanLt.set(head.x, middle.y, 16, scan.a x .6 x IZ(16))`, colour glow[0]: a small bright pool riding the head | P |
| Hit | none (it reads as reading). Optional, per answer: `hit(chip, x, y, 400, 0, .3)` | |
| Caption | `'Thinking: it scans your earlier answers'` | prototype only |

### 3.4 The still stack (`stackThoughts`, `:788-810`)

Lands: `play.ts tower()` (3 s long today; this runs about 3 s).

| Step | Value | Basis |
|---|---|---|
| Lid | looks at the middle slot | |
| Move to slots | each thought `free()` to its slot on {.19, .68}, started .13 s apart; done when all are within .8 px (max 1 s) | T |
| Slot k | `x = tip.x + stackOff x [.06, .35, 1][k]`, `y = tip.y + 7 + 13 k` px. Spacing is S: use `size + 1` (13 px), the tip offset `size / 2 + 1` (7 px) | S |
| Set | state `stack`; `blink(.5)`; dead still .6 s | T |
| Wobble | `stackOff = +-.7 px` then an inverted pendulum, `x'' = x / .25^2` (growth e-fold .25 s), until `abs(stackOff) > 4.2 px` (max 1.4 s; about .45 s). Amplitudes are S (spark-relative) | S |
| Servo twitch | at the limit: `rollK.push(-sign x 90 deg/s)`, `headYaw.push(-sign x 260 deg/s)`, `blink(.8)`; the stack springs straight on {.07, .5} until `abs(x) < .02` and `abs(v) < .5` (about .2 s) | T |
| After | `joy(.3)`, wait .4 s, look off, release each thought to its ring .08 s apart, wait .2 s | T |
| MANNER | `sway` 1.7 is unused by Bisque (its stack is still); keep `g` 1050, `pace` .72, `shape` 'dab', `size` 12 | |

## 4. Straight shots, lock-on, the ember (§4.5, §4.6)

Lands: shots in `thread/play.ts` (`throwSpark` for Bisque), the ember in `workspace/ember.ts throwEmber`, marks in the play's DOM layer (new), recoil in `live.ts`/`withManner`.

### 4.1 One shot (`shootAt`, `:813-842`; `fire`, `:450-454`; `stepBit` shot, `:485-496`)

| What | Value | Basis |
|---|---|---|
| Aim | `markFor(spot)`, lid looks at the spot, bracket comes in (4.2), right hand points along the line (`h.aim`, drive.ts `pointAt`) | |
| Thought to the hand | `free(b, tipOf(h), {.13, .7})`, done when within 1.6 px of the tip and the hand within 2 px (max .55 s); tip = glaze tip + 15 px out along the hand's angle, z + 14 (B: 9.9, 9.2) | B |
| Beat | .12 s aimed | T |
| Draw back | hand offset `-dir x 5 px` (B 3.3) away from the target, .09 s | B |
| Flight | `T = clamp(n / 820, .22, .4)` s, n = distance in px. Position `x0 + vx t`, `y0 + vy t - g t^2 / 2` with `vx = (tx - x0)/T`, `vy = (ty - y0 + g T^2 / 2) / T`, `g` = `MANNER.bisque.g` 1050 px/s^2. The arch above the straight line peaks at `g T^2 / 8`: 6 px (.22 s), 12 px (.3 s), 21 px (.4 s). Speed 820 px/s for n in 180 to 328 px | P |
| Recoil | at fire: hand offset to 0 and `hand.push(-dir x 380 px/s)` on x and y (B: 251); body `kickX.push(-dx/n x 70 px/s)` (spring {.26, .6}, B: 46); `rollK.push(dx/n x 70 deg/s)` {.24, .6}; `headYaw.push(-dx/n x 120 deg/s)`; `wobV -= .25` | B/T |
| Muzzle flash | additive `SOFT` sprite at the thought, 40 px in front; opacity `a x .9`, `a *= exp(-dt / .07)` from 1; size `16 + 22 (1 - a)` px (B: 10.6 + 14.5 (1 - a)); colour `#e3a5f9` | B |
| Volley | next shot starts .2 s after the previous fire (total about .41 s between fires) | not product: the product fires when Studio writes each piece |
| Land | at t = T: `onLand`: ring + bracket hit (4.2), `joy(.32)`, `blink(.9)`, `flashHeat = .6`, hit mass 1.5 (section 7); the thought stays as a bead (below) | T |
| After a lone shot | wait until landed (max T + .3), wait .14 s | |
| Bead after landing | head stays on the spot; size spring: set 100, push +900 %/s, to 72 {.16, .55}; colour multiplier `rgb(lerp(.62, 1, c), lerp(.5, 1, c), lerp(.98, 1, c))`, `c = exp(-age / .45)` (white-hot to violet); alpha `1 - smooth((age - .9) / 1.3)`; gone at 2.2 s | T |
| Tails | 3 trailing heads on springs {.035, .06, .085} damping 1; opacity .55, .38, .21 x alpha; sizes 10, 9, 8 px (product's `size - 2/-3/-4` already); in the bead state opacity x `exp(-age / .07)` | T/P |
| Sizes | head 12 px prototype, 13 px product (`size + 1`); ember head 11, tails 7, 6, 5 (product already) | P |

### 4.2 The ring and the lock-on bracket (`:312-357`)

Page px, unchanged. One element per mark, a pool of 4. Draw: four L-shaped corners plus a circle, in the play's fixed DOM layer (same z as the sparks), transform and opacity only.

| What | Value |
|---|---|
| Quad | 72 x 72 px |
| Bracket | four corners of a square of half-size `br`; each arm 5 px long, 1.6 px thick; colour `--spark` (dark; use `--ember` on the light theme); rotation `rot` about the centre |
| Aim (when the hand starts to aim) | `br` 26 px, `rot` 45 deg, then `br` to 13 {.2, .6} and `rot` to 0 {.22, .7} (comes in wide and turned, locks tight); alpha eased to .6 at rate 14/s |
| Hit (when the shot lands) | `br` to 10 {.12, .55} with `push(-120 px/s)`; `rot` 0; ring: radius set to 3 px then to 17 {.26, .62}; ring alpha 1 |
| Fade | bracket alpha: `lerp(1, .8, t / .9)` for t < .9 s, then `.8 (1 - smooth((t - .9) / 1.3))`; ring alpha: `exp(-t / .62)` with a .02 s ramp in; ring width `.8 + 1.2 exp(-t / .5)` px; off at t = 2.3 s after the hit |
| Ring colour | ramp .7 `#caa0fc` |
| Light under it | only in reduced motion: `set(x, y, 16, bracketAlpha x .55 x IZ(16))` |
| Reduced motion | no flight; the mark fades in over .2 s, holds, fades out from 1.6 s over .5 s (ends 2.3 s), ring alpha x.8 |

### 4.3 The ember (`shoot`, `:964-997`; `stepPop`, `:999-1006`) and Bisque's `workspace/ember.ts`

| Step | Value |
|---|---|
| Lead | look at the spot; wait .2 s |
| Hatch pops | lift 6 px / tilt 30 deg (section 2.2); wait .08 s |
| Ember out | appears at the mouth (size 100); ballistic arc to `mouth + (30, 30)` px (B: 20) in T = .3 s under `g` 1050; right hand goes to `(+14, -4, mouthZ + 6)` of that point and catches it (until it arrives, max .6 s); the hand gives: `y.push(-90 px/s)` (B: 60) |
| Close | hatch closes; wait .12 s; hand off |
| Shot | `shootAt` as 4.1 (ember head 11, tails 7, 6, 5); on land `hop(2.6)` |
| After | hands rest; look at the spot .7 s; calm |
| On the app's pin (in the preview iframe) | light, the lingering bead and the mark are drawn over the frame at the pin's point; no hit (design §4.6). `throwEmber(from, to, landed)` keeps its signature; Bisque replaces the head spring (response .38, kick `-820`) with this ballistic shot |
| Reduced motion | no throw; it points, the mark fades in and out (4.2) |

## 5. Every moment of today's play, in Bisque's manner (§4.5 table)

Cadence is today's: `MANNER.bisque.pace` .72 (`play.ts`): skip 3.6 s, high 6.9 s, tower 10.0 s, trip 14.4 s into a wait, then from 22.2 s every 5.0 s the cycle high, skip, tower, (trip every 8th else high). In the prototype only the first five moments are shown.

| Today (`play.ts`) | Bisque | Values | In the prototype? |
|---|---|---|---|
| Holding its sparks | each thought on its ring | 3.1, 3.2 | yes |
| `skip` | the scan | 3.3 | yes |
| `tower` | still stack and twitch | 3.4 | yes |
| `trip` | its trip | section 8 | yes |
| Studio starts writing (`take()` and `throwSpark`) | straight shots | 4.1 | yes |
| `high` | **probe** | below | **not in the prototype** |
| `bat` (pointer bats a spark) | **hand snaps it back** | below | **not in the prototype** |
| `homed` (play low once the next question is chosen) | **rings flatten and shrink** | below | **not in the prototype** |
| `end()` pocket (the question arrives) | **stow** | below | prototype shows `stow()`; the speed-up is not in it |
| Glad ring (`end(true)` after 12+ s) | **rings spin once, double blink** | below | **not in the prototype** |

**Probe (recommended; not in the prototype).** One orbiting thought is taken by the hand on its side, then shot straight up on a vertical line and caught by the same hand at the same point.
- Take: as 3.1 "grab" (hand to the thought on its ring, within 1.5 px, max .5 s).
- Aim: `h.aim` straight up; look at the thought; wait .12 s; draw back 5 px (B 3.3) for .09 s.
- Launch: `vx = 0`, `vy = -sqrt(2 g H)` with `g` 1050 and `H = clamp(room above the hand, 70, 110) px` (P). Flight (up and down) = `2 sqrt(2H / g)` = .73 s at 70 px, .92 s at 110 px: inside §4.9's .5 to .9 s. (`MANNER.bisque.toss` 1.05 is not used; today's 70 to 240 px would give up to 1.5 s.)
- Recoil as a shot but weaker: hand `push(-190 px/s)` (B 125), `kickX.push(-35)`; `blink(.8)`.
- While up: lid follows it (its lean tips back on the hatch as the thought passes above, section 2.2); light as an idle thought (z 62, .22), no lead.
- Catch: the hand stays at the launch point (offset back to 0); on return the thought is held again, hand `push(-90 px/s)` (B 60), `nod()` (today's `watch` nod), `blink(.4)`; then release onto its ring (3.1 "release").

**Bat (recommended; not in the prototype).** Trigger, force and bounces are today's (`play.ts bat`: pointer within 30 px; `q = 460 / max(10, d)`; `vx = dx q kx + movementX x 16`, `vy = dy q - 300 ky + movementY x 16`; restitution .6 at the rail's sides, .5 top, .55 floor with `vx x .8`; `g` 1050; loose for .95 s). Then, instead of the pull spring `{.36, .8}`:
- the thought stays loose until .95 s; the lid looks at it; a hand (the nearer) goes to it (reach 1.5 px, max .5 s; the servo's own speed), grabs it, `blink(.9)`, and sets it on its ring side point as in 3.1 (about .7 s more);
- a stack hit by the pointer topples as today (all loose), then each is fetched the same way, .1 s apart;
- hit on each bounce: `hit(el, x, y, vxBefore, vyBefore, 1.2)`, once per contact, not under reduced motion.

**Low (recommended; not in the prototype).** At home, with the rail's words close over its head: the rings flatten and shrink so every thought stays under `roof`.
- Ring radius x .85 (1.38, 1.58, 1.77 U: still clear of the body's 1.0 radius) and tilts x .3 (a, b multiplied), spring {.35, 1}. Top extent above the body's middle then about .3, .4, .4 U (10 to 13 px), which is inside the body's own height (1.15 U), so it never reaches the roof.
- The scan and the stack do not run. Every trick becomes a low probe, as today's tricks become a low toss in place: `H = min(H, room under roof)`; with under 5 px of room it holds its thoughts and tries again in .3 s (today's `launch`).
- Rate and phase unchanged.

**Pocket (recommended speed-up of the prototype's `stow()`, `:845-856`).** The prototype: look at the mouth minus 20 px (B 13); hatch 7 px / 26 deg; wait .12 s; each thought `free()` to `mouth + (0, 2)` on {.17, .75} `.1 s` apart, shrinking to 0 {.1, 1} when within 4 px (until size < 2, max 1.2 s); hatch closes; wait .25 s. About 1.1 s. Today's pocket is .26 to .32 s (`end()`: 200 ms plus 30 ms x i) because the answers are drawn right above. Recommended for the product: hatch opens .06 s before, thoughts `.05 s` apart on {.13, .75}, close as the last goes: about .5 s. The glad ring (below) runs before it.

**Glad ring (recommended; not in the prototype).** After a wait over 12 s, with thoughts still on their rings: the rings spin once together, with a double blink of the antenna, then the pocket.
- Spin: a shared extra angle offset on all three rings, spring from 0 to 360 deg {.6, 1} (about .65 s to settle; 0 and 360 look the same, so reset to 0 after), added to every thought's angle and every ring's comet head.
- Antenna: `blink(1)` at 0 s and again at .2 s.
- Eyes `joy(.7)`; hands `proud` (section 2.1) until the pocket.
- Not under reduced motion (today's `start` returns early under reduced motion, so there is no wait play at all).

## 6. Light (§4.6)

Lands: calls into `lib/studio/touch.ts light()`. Colour switches use `light.color()` (see 1.14). z is P (px in front of the page). `IZ(z) = (z / 45)^2`: the prototype sets power as `brightness x IZ(z)`, so each "brightness" below is the wanted brightness at that z (1 = full). The host clamps `I = min(1, power x (45 / z)^2)` and `z >= 4` (`index.html:136-145`); pool radius `4 z`, profile `(1 + u^2)^-1.5` (`:135`). Easing rates are per second, applied to a thought's brightness and z (the knob, eyes, scan head and glint are set directly each frame from their own eased level).

| Light | z (px) | Brightness | Rate | Source |
|---|---|---|---|---|
| Thought or ember before a shot (arrive, antenna, stack, held, orbit, stow, pop) | 62 | `.22 x alpha x clamp(size / 100, 0, 1)`: ramps in as it grows, fades as it is stowed. Colour glow[0] (the ember is always `#e3a5f9`, `:540`) | 14 (22 off) | `:525-531` |
| Shot, in flight | 78 to 18 along `p = ((t + .07) / T)^2`: `z = lerp(78, 18, p)` | `lerp(.22, .9, p) x alpha`. Colour `#e3a5f9` | 45 | `:531-534` |
| Shot, the lead | position on the shot's own path at `t + LEAD`, `LEAD = .07 s` (about 57 px ahead at 820 px/s), clamped at the spot, so the pool is on the target before the shot | | | `:123`, `:532-533` |
| Muzzle | on fire `spk = .6`; adds `.35 x spk` to brightness, `spk *= exp(-dt / .08)` | | | `:452`, `:542-544` |
| Landing impact | `spk = 1` on the landing frame (adds .35, gone in about .25 s) | | | `:489` |
| Landed bead | z `18 + 12 (1 - c)` (18 opening to 30), `c = exp(-age / .45)` | `(.25 + .65 c) x (1 - smooth((age - .9) / 1.3)) x alpha`: .90 at 0 s, .49 at .45 s, .34 at .9 s, .14 at 1.55 s, 0 at 2.2 s. Below z 14 the pool hides under the bead and mark | 40 | `:535-537` |
| Knob (antenna) | 46, at the knob | `level x .9`. Colour `#d6a3fa` | direct (the level is eased by the antenna logic) | `:665` |
| Eyes | 56, at the face (follows look) | `(.1 + .6 x faceHeat) x openness (+ dream x .3)`: about .15 at rest, .4 thinking, dips on a blink. Colour `#b59dfe` | direct | `:670` |
| Scan head | 16, on the head | `.6 x scan.a` | direct (`scan.a` eased at 20/8) | `:706` |
| Polish glint | 70, on the glint | `a x .25`, `a = sin(PI t)`; colour `#e3a5f9` | direct | `:682` |
| Marks (reduced motion only) | 16 | `bracketAlpha x .55` | | `:353` |

Created once per glowing thing; only scalars set per frame. Colour is changed only on state change (cool glow[0] to hot spark when a thing becomes shot, ember, landing) (`:540-541`).
Coordinates: prototype pane px, y down (DOM). The product uses viewport px.
Which elements are lit: the shot's target (`targetOf(m)`), the answers the scan passes, the perch (rail) for the knob and eyes (design §4.6).

## 7. Touch: hits per moment (§4.6)

Lands: `touch.ts hit(el, x, y, vx, vy, mass, card?)`. The prototype's host finds the element under the point; the product passes it (design §4.6). Velocities px/s, y down, P (page-space impulses; `touch.ts` caps bound the effect).

| Moment | Mass | Point | Velocity | Source |
|---|---|---|---|---|
| A shot lands (3 thoughts, the ember) | 1.5 (design: 1.2 to 1.6) | the spot | exactly what it had: `(f.vx, -(f.vy - g T))` (the DOM y flip of the velocity just before landing) | `:490` |
| Arrival after a trip (the perch, and home) | 2.5 (design: 2 to 3) | `(perch x, perch y + 6)` | `(0, clamp(peak x .22 + 80, 0, 500))`, `peak` = the glide's top speed | `:744` |
| Tidy emote knock | 1.2 | the bar at the press x | per press: v0 `(+-150, 240)`; v1 `(+-120, 220)` then `(+-150, 260)`; v2 `(+-90, 170)` x3. `+-` = `dir`: +1 when the bar is right of the body | `:1119`, `:1122-1125` |
| Scan head over an answer | none (optional .3 at (400, 0)) | | | |
| Thought on the antenna, hand tapping the lid | none (on the character, not a card) | | | |
| Batted thought bounce | 1.2, once per contact | at the bounce | speed just before it | not in the prototype |
| Probe, glint, ember on an app's pin | none | | | |

Measured by the report, for scale: a shot on a small tile gives 1.6 px push, scale .981, 2 deg; the card side .66 px; a tile reaches the host's caps at any mass above about .3, so 1.2 to 1.6 is as crisp as it gets; arrival: bar about 1.6 px, 2 deg, scale .98; card about .8 px; rail about 2.3 px.
Reduced motion: no hits, no lights from throws.

## 8. The trip (§4.7)

Lands: `creature/live.ts glideTo`, `arrive`; `thread/play.ts trip` unchanged (it calls `c.work`). A new manner field, e.g. `MANNERS.bisque.glide = { lead: .3, tuck: .14, damping: .72 }`.

| Step | Value | Source |
|---|---|---|
| 1. Head first | lid and eyes look at `(target.x, target.y - 70 px)` (B: 46) for .3 s (lid spring {.16, .62}; the body follows at rate 6/s) | `:730-731` |
| 2. Tuck and unlatch | hands to pose `tucked`; hatch lift 2.4 px (1.6) {.12, .6}; wait .14 s | `:732-733` |
| 3. Crisp move | position spring `response = clamp(.3 + dist / 2600, .3, .62)`, **damping .72** (live.ts uses .86 for work trips, .78 for throws): about 3.8% overshoot of the trip distance, one small overshoot | `:734-735`, `live.ts:215` |
| 4. Lean | `lean = clamp(-vx / 1100, +-.4)`, `leanY = clamp(vy / 2600, +-.16)`, rate 10/s; squash `min(.8, speed / 1800) x .8` (same as drive.ts; `upright` .45 and `squash` .7 from the manner) | `:581-582` |
| 5. Arrive | squash kick `wobV -= clamp(peak / 650, .35, 3)` (drive.ts `land`); hit mass 2.5 (section 7); `closeHatch()` (the lid clicks); hands to `rest` (or `ready` while thoughts are out) | `:741-745`, `:738-739` |
| 6. Look and nod (the `move` scene) | look at the piece's middle .45 s; `nod()`; wait .95 s; then glide back | `:956-958` |
| Thoughts in tow | the rings follow the body's middle on {.22, .82} (3.2) | `:290` |
| Reduced motion | no glide: today's `fadeTo` (180 ms), and the prototype looks at the piece and stays home | `:953`; `live.ts fadeTo` |

## 9. Emotes (§4.8)

Lands: scripts in a new `creature/` module run by the ladder in `live.ts` (the lineup uses the same picker); hand, lid and knob actions go through the new `BodyFrame` fields (section 13). Hand targets are absolute U from the body's middle: `at(x, y, z)` = middle + (x, y, z) U (`:1025`). All times are seconds; `k` is the speed jitter (shortens or lengthens every wait it multiplies). Each run: random side or direction where it says so; variant 0, 1 or 2, never the last variant used for that emote (`:1192`). After each emote everything is put back (`settle`, `:1027-1030`): calm mood, hatch closed, lid tilt to 0 {.08, .7}, face sweep off, glitch 0, glint off, hand offsets 0, wrist and flex to 0 {.08, .7}.

Picker (`pick`, `:1194-1206`):

| Emote | id | Weight | `dur` (s; "longest it takes", used only for the fit rule) | Order in "Next emote" |
|---|---|---|---|---|
| Servo self-check | `check` | 1 | 3.4 | 1 |
| Radar sweep | `radar` | .8 | 3.6 | 2 |
| Polish | `polish` | .45 | 4.4 | 3 |
| Tidy | `tidy` | .5 | 3.4 | 4 |
| Dance | `dance` | .3 | 3.8 | 5 |
| Wave | `wave` | .6 | 2.6 | 6 |
| Recalibrate | `recal` | 1 | 2.6 | 7 |

- Rule: bag = emotes with `dur <= room` (room = time left before drowsy minus .3 s) and not in the last `floor(n / 2)` = 3 picks (`hist`, kept to 12). Pick by weight. This also means never the same twice running.
- Context first: if the pointer is present (within 260 px of the face, moved within the last 1.2 s), the last pick was not `wave`, and room >= wave's dur: the pick is `wave`.
- Measured by the report over 400 picks: 0 repeats, 0 within the last 3; counts check 61, recal 66, radar 59, tidy 56, wave 58, polish 58, dance 42 (before a final weight tweak; dance is the rarest).
- `dur` is not exact: radar v0 at the slowest jitter runs about 5.4 s (`N = 4 / k` s, k down to .8), the others within about .5 s of `dur`. For the fit rule use the computed length or add 1.5 s. In the product the room is 30+ s, so it rarely binds.
- Product only (not in the prototype): emotes that need a page element (`tidy`: a chip; radar variant 2: a piece to lock on) are left out of the bag when the page has none (Home, characters page). `pieceMid` has no product equivalent: use the play's `about()` element or, with none, a point 200 px to the side the character faces.
- Lineup: not in the prototype or the design. Recommended: the lineup's `fidgetAt` timer (first at `5 + i x 2.3 + random x 4` s) starts emotes through the same picker, then every 12 to 25 s per character (not every 6 to 13 s: an emote is 3 to 4 s long).

### 9.1 Servo self-check (`selfCheck`, `:1034-1058`)

Jitter: `k` .85 to 1.15; first hand random.

| Variant | Script |
|---|---|
| v0 | per hand (random first): look at it; hand to `at(side x 1.5, .2, .75)` (reach 3 px, max .5 s); `blink(.5)`; wait .1; wrist to +75 then -75 on SNAP, `blink(.5)`, wait `.2 k` each; flex to 36 then 0 twice, wait `.12 k` each way; wrist to 0 on SNAPQ, `blink(.9)`, wait `.2 k`; hand off; wait .12. Then `joy(.25)`, wait .2 |
| v1 | as v0 but wrist click-stops 30, 60, 90, 120 (wait `.15 k` each) and one flex |
| v2 | both hands at once, mirrored, to `at(+-1.5, .2, .75)`; wrist to +-65 then -+65 (`.2 k` each, `blink(.6)`); two flexes (36, `.12 k` each way); wrist to 0; wait .15; three `blink(.9)` .14 s apart ("all clear"); `joy(.3)`; wait .25 |

### 9.2 Radar sweep (`radar`, `:1061-1079`)

Jitter: `k` .8 to 1.2; direction random; `A = [58, 48, 62][v] x (.88 to 1.08)` deg. Antenna thinking glow on, smile .15, wait .15.

| Variant | Script |
|---|---|
| v0 | lid heading `dir x A x sin(TAU t / T)` with `T = 2 / k` for 2 periods (4 / k s); `blink(.85)` at each zero crossing of the cosine (each end) |
| v1 | stepped: heading `dir x A x f` for f in -1, -.33, .33, 1, .33, -.33, -1, `blink(.8)` and wait `.3 / k` per stop |
| v2 | as v0 with `T = 1.5 / k`, 1.5 periods, amplitude 62; then it locks on: look at the piece .35 s, three `blink(1)` .11 s apart, `nod()`, `joy(.4)`, wait .5 |
| End (all) | heading 0, wait .25 |

### 9.3 Polish (`polish`, `:1082-1104`)

Jitter: `k` .85 to 1.15; hand side random; circle centre `cx = side x [.4, .12, .36][v]`, `cy = [.62, .78, .55][v]` U.

| Step | Value |
|---|---|
| Hand path | on the glazed dome: `x = cx + .17 cos th`, `y = cy + .17 x .75 sin th`; `q = max(.05, 1 - x^2 - ((y + .07) / 1.06)^2)`; z = `.97 sqrt(q) + .2` U (a hand's depth in front of the clay); all U from the body's middle |
| Spin | `th += 8.5 k rad/s` for [2.5, 3, 2][v] turns (1.9, 2.2, 1.5 s at k = 1) |
| Face | pitch -.06; eyes look up at the hand; v2 starts with a breath: mouth .22 for .35 s |
| Reach | hand to the first point (reach 3 px, max .6 s) before the spin |
| End | hand off, pitch 0, wait .15 |
| Glint | direction random; `gl.dur = .55 / k` s; additive streak sprite 11 x 34 px (B: 7.3 x 22.4), rotation `-dir x .45` rad, opacity `sin(PI t) x .95`; position `x = mid.x + dir (-.62 + 1.24 t) U`, `y = mid.y + (.36 + .44 sin(PI t)) U`, z 0.9 U in front; eyes follow it; light 4 (section 6); wait .6 |
| Proud | lift +.1, pitch -.08, smile .6, hands `proud`, `joy(.7)`; wait .55; `nod()`; wait .8 |

The glint is drawn in the body's canvas (a stage sprite): `BodyFrame.glint` (suggested), its light through `touch.ts`.

### 9.4 Tidy (`tidy`, `:1107-1129`)

Lands: needs a chip (`chips()`) and `touch.hit(chip, ...)`.

| Step | Value |
|---|---|
| Choose | a random answer bar; x0 = `left + width x (.6 to .85)`; hand = the side nearer the bar (left if x0 is left of the body); `dir` = +1 if x0 is left of the body else -1 |
| Reach | look at the bar end; hand above it: y = bar middle - 26 px (B 17), z 15 px (B 10); wait .2; reach 4 px (max .7 s) |
| One press | hand to y = bar middle - 3 px (B 2) (wait until within 5 px, max .3 s); `hit(bar, px, y, vx, vy, 1.2)`; `blink(.6)`; `knobDip.push(-20)`; wait .1; hand up to y - 24 px (B 16); wait .14 |
| v0 | one press at x0, `(dir x 150, 240)` |
| v1 | press at x0 `(dir x 120, 220)`; wait .1; press at `x0 - dir x 8` px (B 5) `(dir x 150, 260)` |
| v2 | three presses at `clamp(x0 - dir (n - 1) x 26, left + 12, right - 8)` px (B: 17, 8, 5), `(dir x 90, 170)` |
| End | look off, wait .25, `nod()`, `joy(.5)`, wait .7 |

### 9.5 Dance (`dance`, `:1132-1151`)

Jitter: `k` .82 to 1.18, `beat = .4 / k` s (.34 to .49); mirror `m` random (mirrored: left = right's x negated and swapped). Mood smile .5. Poses are `[left hand, right hand, lid degrees]`, hands in U from the body's middle (absolute, not `reach`-scaled).

| Variant | Beat 1 | Beat 2 | Beat 3 | Beat 4 | Held (1 s) |
|---|---|---|---|---|---|
| v0 | L[-1.55, .75, .4] R[1.55, .75, .4] lid 45 | L[-1.15, -.75, .3] R[1.15, -.75, .3] lid -45 | L[-1.4, .95, .3] R[1.5, -.1, .35] lid 45 | L[-1.5, -.1, .35] R[1.4, .95, .3] lid -45 | L[-1.6, .85, .4] R[1.6, .85, .4] lid 0 |
| v1 | L[-.55, -.4, .95] R[.55, -.4, .95] lid 0 | L[-1.5, .6, .4] R[1.5, .6, .4] lid 50 | as beat 1 | L[-1.5, .6, .4] R[1.5, .6, .4] lid -50 | L[-1.2, .95, .35] R[1.6, .2, .4] lid -28 |
| v2 | L[-1.5, .9, .35] R[1.2, -.5, .3] lid 40 | L[-1.2, -.5, .3] R[1.5, .9, .35] lid -40 | L[-1.5, .9, .35] R[1.5, .9, .35] lid 0 | L[-1.15, -.75, .3] R[1.15, -.75, .3] lid 0 | L[-1.6, -.2, .4] R[1.6, -.2, .4] lid 0 |

Script: pre-roll to the first pose, wait .22; per beat: pose, `blink(.7)`, `knobDip.push(-16)`, `hop(1.2)`, wait beat; held: `blink(1)`, `joy(.9)`, `hop(2)`, wait 1. Total 2.6 to 3.2 s.

### 9.6 Wave (`wave`, `:1154-1169`) (the pointer-aware emote)

Jitter `k` .85 to 1.15. Aware when the pointer moved within 2.5 s: side = the pointer's side of the face; else random. Mood smile .55. Lid looks at the pointer, or turns 26 deg to its side with none.

| Variant | Script |
|---|---|
| v0 | hand to `at(side x 1.55, .95, .5)` (reach 3, max .5 s), `blink(.7)`; four wrist swings +-26 deg on SNAP, `blink(.45)`, wait `.15 / k` each; wrist 0 SNAPQ; `joy(.4)`; wait .4 |
| v1 | as v0 with two swings of +-38 deg, wait `.22 / k` |
| v2 | salute: hand to `at(side x .75, 1.2, .55)`, `blink(.8)`, wait .45; then `at(side x 1.6, .9, .3)`, wait .3; `joy(.3)`; wait .3 |

### 9.7 Recalibrate (`recalibrate`, `:1172-1185`)

Angle `a = (18 to 24) x side` deg (side random).

| Step | Value |
|---|---|
| 1 | wait .25 |
| Glitch | 3 frames at 60 fps (50 ms; use .05 s, not frames) of jitter: body x +-3 px (B 2), roll +-.045 rad, eyes' openness random .25 to 1.15, look x +-.6; `lidTilt.set(a)` (the lid knocked off level, no spring); `knobDip.push(-30)`; `blink(1)`; wait .4 |
| v1 | a second glitch of 2 frames (33 ms), `lidTilt.set(-.8 a)`, `blink(1)`, wait .3 |
| Error squint | open .55; `blink(.7)`; wait .14; `blink(.7)`; wait .25 |
| v2 | the other hand comes up to `at(-side x .9, 1.15, .55)`, taps it level (offset -4 px, B 2.6), wait .12 |
| Snap level | `lidTilt.to(0, SNAPQ)`; open .9; `blink(1)`; `nodS.push(120)`; wide .3 s; wait .35; `joy(.3)`; wait .25 |

## 10. The ladder: calm, emotes, drowsy, asleep, wake (§4.8)

Lands: `creature/live.ts` (the clock, the gate, the wake signals), `creature/drive.ts`, `characters/manner.ts`, `characters/lineup.ts`. `dozeAfter` moves from 25 s to 120 s (`live.ts:567`); add `drowsyAfter` 90 s and `emotesAfter` 20 s. Gate (same as `dozing` today, `live.ts:346`): mood idle, no work element, pointing, follow, speech, reaction, press, attention, mode rest. A wait (`play`) is never idle.

| Phase | Prototype clock | Product clock | Source |
|---|---|---|---|
| Calm: breathing, blinks, glances, look at the pointer (lid first, then body, for 1.6 s after the last move) | until `rnd(2.7, 3.3)` s | until 20 s (jitter 18 to 22 s) | `:1324`, `:411` |
| Emotes, one at a time | start to start `max(rnd(4.5, 7), its length + 1.2)`, 3 or 4 of them, never one that would not end before drowsy | `max(rnd(12, 25), length + 1.2)`; no count cap (the cap of 4 is prototype-only); same fit rule | `:1329-1337` |
| Drowsy act | at 20 s, lasts about 3.4 s | at 90 s, same act | `:1011` |
| Drowsy hold | none (power-down follows at once) | hold the drowsy end pose (eyes .35 slits, dim .4, hand 0 down .2 U, hand 1 down .1 U) from about 93.4 s to 120 s. **Recommended, not in the prototype:** a slow blink (`slowBlink`, .85 s) every 8 to 14 s so it does not freeze | `:1232-1244` |
| Standby (power-down 1.6 s) | asleep at about 25 s | starts at 120 s (`dozing` flips true), asleep at about 121.6 s | `:1245-1259` |
| Dream moment | first 3 to 5 s after falling asleep, then every 6 to 10 s | every 6 to 10 s, the first too (design wins) | `:1270-1277` |
| Woken | boot about 3.1 s (or start from drowsy about 1.7 s), then a look at the pointer, then the ladder restarts from calm | same | `:1310-1319` |

**Two clocks (resolves disagreement 10; recommended).** Keep today's `lastInput` (any pointer move, key, wheel, click, typing, scroll, Studio event: `live.ts` listeners) for drowsy, asleep and waking, as the design says. Keep a second `lastActive` that every one of those sets except a plain pointer move; the emote clock (calm 20 s, emote gaps) reads `lastActive`. Then a wandering pointer wakes it and delays drowsy but does not stop the emotes, and "near and moving" (within 260 px of the face, moved within 1.2 s: P) at pick time makes it wave. In the prototype a near pointer only caps the drowsy clock at 12 of 20 s (`:1327`); the product's version is that a near pointer resets `lastInput` fully (as today).

Phases the driver needs: awake, drowsy, asleep, waking. While waking, further wake signals are ignored (the boot or start plays out). `drv.startle(.45)` on wake (`live.ts:491`) is replaced by the boot or the start.

### 10.1 Z values (`:401-406`)

`Z = { eyes, dim, sink, stby, droop, lids }`, each eased to its target at its rate per second (`ease`; default 4; under reduced motion 10): `zTo(k, target, rate)`.

### 10.2 Drowsy, "low battery" (`drowsyAct`, `:1232-1244`)

| t (s) | Step |
|---|---|
| 0 | heat .05, smile .12, antenna think 0; eyes to .3 (rate 2), dim to .4 (rate 1.4) |
| .4 | hand 0 down .1 U (B: `S x .1` = 5 px; .043 BH; product 3.3 px); `blink(.3)` |
| .7 | slow blink: lids to 1 (rate 4), .45 s; lids to 0 (rate 3.5), .4 s |
| 1.55 | hand 1 down .1 U; `blink(.3)`; wait .2 |
| 1.75 | yawn (1.55 s): eyes to .6 (rate 4); lift +.05; pitch -.06; hatch lift 3 px {.55, .9}, tilt 11 deg {.6, .9}; antenna pulse to 55 {.5, 1}; hold 1.05 s; then pulse to 0 {.5, 1}, eyes to .35 (rate 2.5), lift 0, pitch 0, hatch closes {.4, .85} / {.45, .85}; wait .5 |
| 3.3 | hand 0 down .2 U in total; wait .15 |

### 10.3 Standby, "asleep" (`powerDown`, `:1245-1259`)

| Step | Value |
|---|---|
| Hand 0 docks | offset 0; pose `dock`; `blink(.3)`; `knobDip.push(-18)`; eyes to 1 (rate 3.2), dim to 1 (rate 2.4), heat 0, smile 0; wait .35 |
| Hand 1 docks | the same; wait .3 |
| Sink | sink to 1 (rate 3), droop to .3 (rate 2.4); wait .45 |
| Lid seats | `knobDip.push(-34)`, `wobV -= .35` (a click); wait .25 |
| Standby LED | `stby` to 1 (rate 2.2); wait .25; asleep |
| Asleep look | eyes a thin dim bar (face `flat`, `dim`), body sunk .14 U and bowed (2.5), lid seated, hands docked; antenna a 3 s LED (2.3) |
| Dream (`dream`, `:1261-1268`) | blink pattern chosen from on/off lengths `[.12, .14, .12]`, `[.1, .16, .4, .16, .1]`, `[.4, .15, .1, .12, .1]` (even index = on: `blink(.85)` and the eye line brightens: `dream = 1`, decays tau .14 s, adds .35 to face heat and .3 to the eye light); 35% of the time one hand also twitches (`y.push(-170 px/s)`, B 112, `rollK.push(18 x side)`); then wait .3 |

### 10.4 Wake (`wakeUp`, `:1310-1319`)

Chosen by depth: boot if `sink > .4` or `eyes > .8`, else the start.

**Boot, "wake" from standby** (`boot`, `:1280-1297`), about 3.1 s:

| Step | Value |
|---|---|
| 1 | standby LED off (rate 9); lids to 0 (rate 9); three `blink(1)` .19 s apart |
| 2 | dim to 0 (rate 6); eyes scan open left to right over .5 s (`sweep` 0 to 1 linear); eyes to 0; `blink(.6)` |
| 3 | hatch lift 3.2 px (2.1) {.12, .6} for .16 s; sink to 0 (rate 4.5); droop to 0 (rate 5); then it closes; heat .12, smile .25 |
| 4 | unfold, hands in random order: pose `mid` (`blink(.35)`, `knobDip.push(-14)`, wait .2), then `rest` (`knobDip.push(-14)`, wait .2) |
| 5 | look around: with a scene waiting `[-40, .35], [0, .2]` x dir; else `[-50 x dir, .45], [44 x dir, .5], [0, .22]` |
| 6 | from the pointer: look at it .9 s |
| 7 | `nod()`, `joy(.4)`, wait .3 |

**Start, "drowsy wake" (embarrassed start)** (`startled`, `:1298-1309`), about 1.7 s: droop to 0 (rate 26), eyes to 0 (9), dim to 0 (5), lids to 0 (12); wide .6 s; hand offsets cleared, pose `rest`; hatch closed; `hop(2.2)`; `blink(1)`; `headYaw.push(-dir x 220 deg/s)`; `wobV -= .5`; heat .12, smile .05; wait .45; lid to `dir x 34` deg for .5 s (looks away, embarrassed); smile .35; from the pointer: look at it .7 s; `blink(.5)`; wait .2.

## 11. Reduced motion

Design §4.8: no emotes, asleep is a still pose, mood changes use a short fade. The prototype (`aloneRM`, `:1358-1371`):

| What | Value |
|---|---|
| Emotes | none; "Next emote" says so |
| Ladder | calm 3 s; drowsy: eyes to .4 and dim to .35 (rate 10), heat .05, hands down .15 U, for 2.5 s; asleep: eyes 1, dim 1, sink 1, standby LED 1 (rate 10), heat 0, smile 0, hands `dock`; stays until a wake signal. Product clock: same stages at 20 s calm (no emotes), 90 s, 120 s |
| Standby LED | steady .12 (no 3 s breathing) |
| Wake | all Z values to 0 (rate 10), hands rest, wait .35 s (a short fade), no boot |
| Moods | fade, never jump: mood values `ease` at rate 10 (`:551`) |
| Pointer look | none; saccades none; head and lid still follow a scene's `lookAt` |
| Hands, lid, hatch springs | `step` jumps to target (`:66`) |
| Orbits and tail | none (3.2) |
| Thoughts (think scene) | placed on their rings (angle `slot + .6`), fade in (rate 10), 1 s then 2.4 s apart; at "start writing" they fade out and a mark per piece (4.2 reduced) |
| Shots | none; the hand points; the mark fades in and out |
| Light and hit | lights fade with their effects (marks lit); no hits |
| Trip | no glide: `fadeTo` (180 ms); it looks at the piece |
| Nod | `blink(.5)` |

## 12. Not for the product (prototype scaffolding)

| Item | Where |
|---|---|
| "Today's timing" toggle and everything it drives: `today`, `b.today`, state `burst`, `burst` spring, the burst light (z 14 to 24) | `bisque.js:280`, `:491`, `:498`, `:509`, `:519`, `:538`, `:1427` |
| "Next emote" button, `requestEmote`, `nextI`, `emoteReq`, `M_EMOTE`, the `emote` scene and its order | `:1014`, `:1219`, `:1372-1381`, `:1426` |
| Captions: `say`, `esay`, every `say('...')` string | `:723`, `:1020` |
| Scene directors and their cycle: `rest`, `think`, `move`, `shoot`, `alone`, `director`, `SCENES`, the 13.5 s think cycle, the host's `AUTO` list | `:859-997`, `:1342-1391`; `index.html:101-103` |
| Check hooks `_ladT`, `_pick`, `emote(id)`; `again` (press "Left alone" twice to restart) | `:1436-1440` |
| The compressed ladder constants: `DROWSY_AT` 20, first dream 3 to 5 s, `did < 4`, the 12 s pointer cap | `:1011`, `:1270`, `:1329`, `:1327` |
| Pane scaffolding: `L.bars`, `L.blocks`, `shotSpot`, `thoughtSpot`, `pieceMid`, `perch()`, `home()`, `measure()`, S clamp 36 to 50 | `:366-386` |
| Mock page pieces and the host's `stage()` (the product's `touch.ts` replaces it; keep its maths, `index.html:118-209`) | `index.html` |
| The three `rest` fidgets (`lookAround`, `pulse`, `tapLid`), shown only in the "At rest" scene; not in the ladder and not in the design. Recommended: do not port as separate behaviour (calm is today's idle). If wanted: look-around lid -50, 44, 0 deg holding .6, .7, .25 s; antenna pulse (2.3); tap the lid twice (hand over the lid at `mouth + (14, 19)`, press 6 px, `knobDip.push(-28)`, `blink(.45)`, .16 s each) | `:871-899` |
| WebGL renderer, camera, light rig, PMREM room: product's `stage.ts` already has them (the same rig) | `:83-110` |
| A `console` and `window.Scenes` registration | `:56-57` |

## 13. Suggested new surface (names are mine)

| Where | Addition |
|---|---|
| `creature/body.ts BodyFrame` (optional fields) | `lid: { yaw, lean, tilt, hatchLift, hatchTilt }`, `knob: { level, hue, dip }`, `wrist: [deg, deg]`, `flex: [pct, pct]`, `face: { flat, dim, sweep }`, `sink`, `glint: { x, y, a, dir }` |
| `HandPose` | `ready`, `tucked`, `proud`, `dock`, `mid` |
| `creature/live.ts CreatureLive` / `CinderApi` | hand to a viewport point per frame (`reach(side, () => [x, y] or null)`), lid look target, `blink(k)`, `nod()` (exists as `react('nod')`; Bisque's has the lid dip), `joy(s)`, `lookAt(el or point)` (exists: `attend`) |
| `characters/manner.ts Manner` | `motor { response, damping, hold }`, `glide { lead, tuck, damping }`, `squashDamp`, `lookRate` |
| `lib/studio/touch.ts` | `light(color)` with `set`, `off`, `color`; `hit(el, x, y, vx, vy, mass, card?)` |
| `thread/play.ts` | per-character style object for Bisque (orbits, scan, stack, shots, marks), as design §10 allows |

## 14. What I could not pin down

- Product `dur` of each emote and of a thought's arrival (3.1): estimated from the scripts, not measured.
- The comet tail's SVG form and the front/back split are the builder's call; the prototype's depth test has no one-to-one DOM equivalent.
- How a pointer move relates to the emote clock: design and prototype conflict; section 10 gives a recommendation, the person may want to confirm.
- "Product value" of B px is by f = .66 at size 1; the live unit decides at the other sizes.
- Bisque's `working` mood override while a wait runs (2.5) and the product's `tidy` and `pieceMid` equivalents (9) are recommendations, not in either source.
