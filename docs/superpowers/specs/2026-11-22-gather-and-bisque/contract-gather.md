# UI Contract: Gather (values a builder needs; the approved prototype is the contract)

Prototype: `studio/design/kiln/prototypes/characters/gather.js` (v4, 1435 lines) with host `index.html` (`stage()` = `api.light` / `api.hit`). Design: `docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md`. Builder reports: `gather3-report.md`, `gather4-report.md` (same dir as this file).
References are `gather.js:<line>`. "P" = product value. "Proto" = prototype value.
Gather only. Bisque, the shared `touch.ts` module, the cast and Clinker's removal are other parts. §5.1 repeats the host constants Gather's numbers depend on.

---

## 0. Scale: read this first

| Quantity | Proto | Product | Source / note |
|---|---|---|---|
| Body height | 120 px | **76 px** at size 1 (`place.ts` `BODY_PX`; canvas `BOX` 170). The live creature shrinks to .6 by CSS scale on the group (`live.ts` `sizeAt`); the picker lineup draws 56 to 150 px (`characters-view.tsx` `tall`), x1.5 front / x.92 back (`lineup.ts` `FRONT`/`BACK`) | `gather.js:151` |
| World unit = 1/2.1 body height | U = 57.14 px | U = 36.19 px (stage `layout.unit`, about 36.0 with the camera tilt; read `stage.layout.unit`; lineup: `zoom * fit * size`) | `gather.js:151` |
| Z (proto/product) | 1.5789 (120/76) | — | `gather.js:152` |
| GAP (hover over shadow, .2 bh) | 24 px | 15.2 px | `gather.js:154`, `stage.ts` `GAP` |
| 1 body height (bh) | 120 px = 2.1 units | 76 px = 2.1 units | |

**Conversion rules (apply to every number below):**

| Rule | Prototype writes | Product value |
|---|---|---|
| A. Body-scaled px | `n * Z` (and `/ Z` when reading back) | `n` unchanged (the prototype multiplies by Z only to draw the product's 76 px sizes in a 120 px close-up). `MAN.g = 1450 * Z` is product `MANNER.gather.g = 1450`. |
| B. Bare px that measure the body (the `dx`, `dy` channels, hand shimmer, shadow/caustic ellipses, frost box) | `n` px at 120 px body | page px: `n / 1.579`; world units: `n / 57.14`; body heights: `n / 120`. Use **world units** inside `BodyFrame`/`drive.ts`, page px in `play.ts`/`live.ts`. |
| C. Page-scale px (light `z`, distances to bars/targets/rail, pointer distances, host constants) | `n` px | `n` unchanged. The mock rail/piece/bars are product-sized page objects; only the body was enlarged. |
| D. Seconds, rates `1/s`, radians, fractions, springs (response/damping), world units, weights, masses | — | unchanged. Values already in product units (`MANNER.gather.g`, `drive.ts` `G = 18` half-heights/s², springs) stay as they are. |

Where a row below says "P:" that is the final product value after the rule. When it says "same", the product already has it.

---

## 1. Where prototype and design disagree, and hazards

| # | Item | Prototype | Design | Recommend |
|---|---|---|---|---|
| D1 | Flights "spin" (§4.4) | Round drop; no rotation anywhere (the head's highlight is fixed at 34%/30%) | "It spins" | **Prototype wins**: no spin (a round drop shows none; adding one is a redo of the approved look). |
| D2 | Trip "truer arcs on its hops" (§4.7) | Nothing changed: `G = 18`, `hop()`, `land()` are today's (`gather.js:387,423-428`); the only trip change is the arrival hit and the lights | Truer arcs | **Prototype wins**: nothing to do; `drive.ts` hops are already ballistic (`airV -= G dt`). |
| D3 | Glide spring | `response = clamp(.3 + dist / Z / 2600, .3, .62)` (`gather.js:469`, a close-up artefact: it divides a page distance by Z) | "today's glide" unchanged | **Product's own formula wins**: `clamp(.3 + dist / 2600, .3, .62)`, damping .86 (`live.ts` `glideTo`). Do not port `/ Z`. |
| D4 | Frost blur | `blur(5px) saturate(1.2)` at a 120 px body | `blur(5px) saturate(1.2)` | **Scale it with the body**: `blur(bodyPx / 120 * 5 px)` = 3.17 px at 76 px, `saturate(1.2)` unchanged, so the frost reads as approved. 5 px at 76 px is a stronger frost than was approved (6.6% of the body, not 4.2%). Check side by side. |
| D5 | Calm fidget | Glance (55%) or nod (45%) every 2.2 to 3.6 s (compressed `lad.glanceAt`, `gather.js:1358`) | Today's calm idle 0 to 20 s | **Design wins**: today's fidgets only (saccades and blinks in `drive.ts`; lineup `fidgetAt` 6 to 13 s). The 2.2 to 3.6 s cadence is prototype compression. |
| D6 | Reduced-motion sleep | Asleep pose at 8 s of calm (`gather.js:1339`) | Asleep at 2 min, `dozeAfter` 25 s to 2 min | **Design wins**: still asleep pose at the ladder's asleep time (2 min), not 8 s. |
| D7 | Wake distance | A pointer wakes it only within `NEAR = 230` px (`gather.js:940`) | Any wake signal (`live.ts`: pointer, keys, wheel, input, Studio events) wakes | **Design wins**: any wake signal, no distance. Distance exists only because the mock pane holds the pointer. |
| D8 | Landing follows target / fades 0.3 s when the target leaves | Not in the prototype (static mock target) | §4.4: reads `to()` every frame; if the target leaves, fades out over 0.3 s where it last was | **Design wins** (a product requirement the prototype cannot show). Fade = opacity 1 to 0 over .3 s (ease-out), light power to 0 with it. |
| D9 | Emote cadence | 4 to 7 s apart | 12 to 25 s apart from 20 s | **Design wins** (§8.4 gives the product clock). |
| D10 | Throw drift | Target fixed at throw time | `to()` may move (scroll) | Builder decision: solve `vx, vy` once at launch, then add `(to() - to0) * (t / T)` to the position each frame so a scrolling target is met without a snap. Not in the prototype. |
| D11 | Skip lights each chip | `g2-lit` child, opacity .9 for 420 ms (`gather.js:224,575`) | extends today's `data-touch` | Keep today's `data-touch` set/clear (420 ms, `play.ts:209`) and add the hit + light pool. Do not port `g2-lit`. |

| # | Hazard | Why | Fix |
|---|---|---|---|
| H1 | `backdrop-filter` is blind inside a Backdrop Root | `live.ts` sets `clipPath` on `.k-creature-layer` (`live.ts:402`) and `opacity` on the group (`:394`); `clip-path`, `opacity < 1`, `filter`, `mask`, `mix-blend-mode` make an ancestor a backdrop root, and the blur then samples only that ancestor's contents (nothing) | Put the frost element in its **own fixed container beside** `.k-creature-layer` (before it in DOM order), same `clip-path` string as `cp`, and a wrapper with the group's transform and transform-origin and mirrored opacity. Never inside `.k-creature-layer` or `group`. Verify in a browser once (Chrome and Safari). |
| H2 | `light(isLight)` hook mutates `uRim` as a `THREE.Color` (`bodies.ts:183`) | `uRim` becomes a `Vector3` (sRGB) in the frost shader; `Color.set(string)` on it gives NaN | Remove the Gather `light` hook (or set the frost's own light-theme values, §3.7). |
| H3 | Colour space | `FROST_FS` outputs raw sRGB (no `#include <colorspace_fragment>`, no tone mapping). `new THREE.Color('#hex')` converts to **linear** | Frost uniforms are `Vector3` from the hex bytes /255 (`gather.js:161`), not `Color`. Do not add the include. The face texture is already sRGB. |
| H4 | Hands are `SphereGeometry(.19)` in the product | `FROST_FS` assumes a unit sphere (`through` uses a 1.05 disc, noise is `vP * 30`) | Hands = unit sphere (40 x 28 segments) with `mesh.scale = .19` (`gather.js:333-336`), and `uSpread = lerp(.22,.5,h) / .19`. |
| H5 | Hits move the elements that perches and targets are measured from | `live.ts` seats on `seat.el.getBoundingClientRect()`; `settle()` re-searches whenever the box key changes (`live.ts:244`); the arrival hit presses the very perch it stands on | `touch.ts` must give `rectOf(el)` = `getBoundingClientRect` with the element's own live give (translate/scale/rotate) removed, and `live.ts`, `play.ts` (chips, bar centres, targets) and the light read through it. The prototype solved it with the layout-box offset chain (`box()`, `gather.js:237`); that does not work in scrollers. |
| H6 | Draw order | Frost materials are `depthTest:false, depthWrite:false`, so order is `renderOrder` only | Body mesh 4, face 5, hand in front 6 or behind 3 (`-h.x * sin(turn) + h.z * cos(turn) > 0 ? 6 : 3`, `gather.js:790`), heat sparks 7, halo 2, shadow/caustic/floor 0 (`gather.js:274,280,353,356,363`). |
| H7 | `makeFace` repaint key | Key is `[open, look, arc, droop, mouth, wide, smile, heat]` rounded to 1/400 (`floating.ts:53`) | Add `lid`, `dim`, and the ink flag (`F.dark`) to the key and to `FaceState`, or lids and sleep will not repaint. |
| H8 | Draw rate | `live.ts` `fullRate()` is false at rest; it draws about 30/s (`live.ts:325,413`) | `fullRate()` must be true while an emote runs, while drowsy/waking runs, and while a landing or light is lingering (they are springs and events). Asleep breathing may stay at 30/s. `drv.live` must count the new layers. |
| H9 | `dozing` is cleared only by input | `driveMood()` returns asleep while `dozing` (`live.ts:311`); `work()`/`point()`/`say()` do not clear it | Every Studio event that today calls `setMood`/`work`/`point`/`react`/`say` is a wake signal (design §4.8): clear the ladder there. |

---

## 2. Colours (§4.1, §4.2): Gather is blue

Palette `gather` takes Clinker's values exactly (design §4.2). Source for the canvas heat: `lib/studio/heat.ts` `HEAT.gather` (replace the teal block), `gather.js` host `CLINKER_BLUE` (`index.html:98`).

| What | Value | Where |
|---|---|---|
| `ramp` | `#0f2a5c #1846a8 #2468ec #3f8fff #5cc8ff #e6f6ff` | `HEAT.gather.ramp` |
| `glow` | `#3f8fff #2b7fff` | `HEAT.gather.glow` |
| `spark` | `#5cc8ff` | `HEAT.gather.spark` |
| `bounce` | `#4c8fff` | `HEAT.gather.bounce` |
| `glass` | `#08183a #2b7fff #5cc8ff #e6f6ff` | `HEAT.gather.glass` |
| Room tokens `--ember #2b7fff`, `--amber #5cc8ff`, `--spark #e6f6ff` | = Clinker's block | `tokens.css` (design §4.1) |

**Colours derived from the heat** (all `mix(a, b, k)` = componentwise lerp in sRGB bytes, as `THREE.Vector3`, `gather.js:161-166`). Compute from `heat`, do not hard-code, so any palette works; hex shown is the result for Gather:

| Name | Formula | Result | Used for |
|---|---|---|---|
| `MILK` | `mix(white, glass[1], .42)` | `#a6c9ff` | frost veil colour, `uMilk` |
| `RIM` | `mix(white, glass[1], .50)` | `#95bfff` | frost rim, `uRim`; edge caustic colour |
| `SHADE` | `mix(glass[1], white, .10)` | `#408cff` | frost shade, `uShade` |
| `HOTL` (light + spark tint) | `mix(glow[0], spark, .25)` | `#469dff` | spark body and tails (`--tint`), all spark lights |
| `COLDL` | `ramp[2]` | `#2468ec` | what a landed bead's light cools toward |
| `COOL[0..5]` | `mix(HOTL, COLDL, i/5)` | `#469dff #3f93fb #3988f7 #327df4 #2b73f0 #2468ec` | bead light colour steps (§4.4.3) |
| heat-spark colour | `mix(glow[0], spark, .30)` | `#48a0ff` | the sparks rising off a hot head (the raw `spark` `#5cc8ff` drifts teal when dimmed additively) |
| glass light colour | `glow[1]` | `#2b7fff` | the glass's own light |
| reflection light colour | `glow[0]` | `#3f8fff` | Reflection emote light |
| halo disc | `glow[0]` | `#3f8fff` | stage halo (kept) |
| floor glow | `glow[1]` | `#2b7fff` | glow on the perch edge (kept) |
| face white | `#efe8dc` lerped (in `THREE.Color`, linear) toward `ramp[5]` by `f.heat` | same as today (`bodies.ts:142`) | face ink |
| face dark ink | `#131316` | same as today | face ink on hot glass |
| face halo (new) | ink dark: `rgba(232,240,255,.7)`, ink light: `rgba(4,10,28,.6)`, `shadowBlur 7` | | `gather.js:292` |

**Why the frost colours were chosen:** the first tries (10%, 40%) read slate grey, 30% still grey in the middle; 42% reads cool blue frosted glass, mid-tone, never dark (`gather3-report.md`). Never use teal, never `#1d1d21` or `#aab4c8` (those two stay only in the "Today's glass" toggle, which is not for the product).

**CSS tint (sparks and beads):** `--tint = HOTL`. The room's `--amber` (#5cc8ff) goes teal when a dim spark is composited, so Gather's spark body uses `--tint`. Set it as an inline custom property from `HEAT` in `sparkEl()` / bead creation (no new token, no `kiln:sync`).

---

## 3. Gather at rest: frosted glass (§4.3)

### 3.1 What replaces what

| Today (`bodies.ts`) | New | Source |
|---|---|---|
| `GLASS_FS`: `mix(uGlass #1d1d21, ramp, ...)`, alpha 1, `uRim #aab4c8`, opaque ball | `FROST_FS` (below): translucent, no `uGlass`; veil colour from `uShade`/`uMilk`; `uRim` is the pale-blue `RIM` | `gather.js:103-141` |
| `ShaderMaterial` opaque | `transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false` | `gather.js:264` |
| `GLASS_VS` (`vV = normalize(-mv.xyz)`) | **keep the product's VS**; in the FS use `V = normalize(vV)`, `ndv = clamp(dot(N, V), 0., 1.)` instead of `N.z`, and `H = normalize(Ld + V)` instead of `Ld + vec3(0,0,1)` (the prototype's camera is orthographic, so V was (0,0,1); the product camera is perspective at FOV 22, difference under 5 degrees) | `gather.js:88-89,114,120` |
| `heat()`: `uSpread = lerp(1.05, 2.7, h^1.5)` | body `lerp(.95, 1.9, h^1.5)`; hands `lerp(.22, .5, h) / .19` | `gather.js:796,792` |
| `light(isLight)` rim hook | removed (H2) | |

`FROST_FS` and the `NOISE` helper: **copy `gather.js:103-141` verbatim** (apart from the `V` edit above). Do not paraphrase. Key constants, so a reviewer can check the port:

| What | Value |
|---|---|
| Light direction `Ld` | `normalize(-.45, .75, .5)` (view space) |
| Ground-glass normal jitter | `Nf = normalize(N + (vec3(vnoise(vP*30. + uSeed), vnoise(vP*30. + 9.1), 0.) - .5) * .05)` |
| Fresnel | `pow(1 - ndv, 2.2)`; `edge = smoothstep(.6, 1, 1 - ndv)` |
| Veil alpha | `veil = .19 + .07 * thick`, `thick = pow(ndv, .7) * uThick` |
| Veil colour | `mix(uShade, uMilk, smoothstep(.25, .95, wrap))`, `wrap = clamp(dot(Nf, Ld) * .5 + .5, 0, 1)` |
| Highlights | `hi = pow(nh, 5) * .3 + pow(nh, 28) * .14` |
| Light "through" the glass | `smoothstep(1.05, 0, length(vP.xy - (.26, -.56))) * (.35 + .65 * ndv)` |
| Heart | `core = pow(smoothstep(uSpread, 0, length(vP - uHeart)), 1.6) * pow(ndv, .8)`; `t = core * (.3 + uHeat * .95)`; `heart = ramp(t) * smoothstep(.04, .5, t) * (.36 + .7 * uHeat)` |
| Lit colour | `veilCol * veil * (.8 + .5 * wrap) + uMilk * through * .42 + uRim * (fres * .75 + edge * .3) + hi` |
| Output alpha | `clamp(clamp(veil + fres*.45 + edge*.12 + hi*.4 + through*.14 + abs(ring)*.05, 0, 1) + max(heart) * .45, 0, 1)`; colour is premultiplied (`outc = lit + heart`) |
| Asleep dull blue | `outc = mix(outc, vec3(dot(outc, (.3,.55,.15))) * (.74,.96,1.3), uDim * .5) * (1 - .3 * uDim)` |
| Ripple | `rw = uRipT * 2.4 - length(vP - uRipO)`; `ring = sin(rw*9) * exp(-rw*rw*3.2) * uRipA * exp(-uRipT*1.2)`; bends `Nf` by `.6`, adds `uMilk * abs(ring) * .2` |

### 3.2 Uniforms and materials

| Uniform | Body | Hand i (0, 1) |
|---|---|---|
| `uHeat` | `f.heat` | `f.heat` |
| `uSpread` | `lerp(.95, 1.9, f.heat^1.5)` | `lerp(.22, .5, f.heat) / .19` |
| `uHeart` | `(0, -.3, .35)` | `(0, 0, 0)` |
| `uSeed` | 3.1 | `7.3 + 3 i` |
| `uThick` | 1 | .6 |
| `uMilk, uShade, uRim` | `MILK, SHADE, RIM` | same |
| `uC0..uC3` | `heat.glass[0..3]` as `Vector3` | same |
| `uDim` | `f.dim` | `f.dim` |
| `uRipT`, `uRipA`, `uRipO` | body only: shared ripple state (`uRipT` = seconds since the ripple began, advance by `f.dt`; `uRipA` = strength while `age < 3`, else 0; `uRipO` a `Vector3` in the body's own space) | hands: `uRipA` 0 |

Geometry unchanged (drop sphere 64 x 48, seam to the back; face patch `patch(1.02, 1.215, .98, .84)`; `centred(.12)`; `FW,FH = 256,176`). `floatingBody` stays; add the per-frame hand `renderOrder` (H6).

### 3.3 The face on frosted glass (`gather.js:286-322`, replaces `drawGather`; port verbatim)

| Rule | Value |
|---|---|
| Ink | white (`#efe8dc` to `ramp[5]` by heat) on pale glass; dark `#131316` only once the hot heart fills the face |
| Dark-ink switch (hysteresis) | on when `heat > .8`, off when `heat < .72` (`gather.js:798`); today flipped at `.55` |
| Halo on every line | `shadowBlur 7`, colour opposite to the ink (above), so lines read through the flip and on any glass |
| Eye shapes | open ellipse, happy arc, closed arc **cross-fade** (`cl = max(smooth(.58,.95,lid), 1 - smooth(.03H,.09H,ry))`, `aw = smooth(.3,.75,arc)*(1-cl)`, `ew = (1-aw)*(1-cl)`); a blink or lid never flips shape |
| Lid | a straight cut descending from the top of the eye by `lid` (0 to 1) plus a lid line, `lineWidth .03 H` |
| Asleep | all lines `globalAlpha = 1 - .35 * dim` |
| Mouth | as today, plus the throat glow `heatCol(.45 + heat * .4)`; interior `#2a0a04` |

### 3.4 The backdrop-blur layer (D4, H1)

| What | Value | Source |
|---|---|---|
| Element | one `div`, `pointer-events:none`, `will-change: transform`, `transform-origin: 50% 50%`, `left:0; top:0` | `gather.js:204-206` |
| Shape | `border-radius: 50% 50% 50% 50% / 60% 60% 40% 40%` | `gather.js:206` |
| Filter | `backdrop-filter: blur(5px) saturate(1.2)` (+ `-webkit-`); **P blur = `bodyPx/120 * 5` px** (3.17 px at 76), saturate 1.2 | D4 |
| Size | `W = 2 * U * .92`, `H = 2.08 * U * .91` (a little inside the glass so blur never shows past its edge): Proto 105.1 x 108.2 px; **P 66.6 x 68.5 px at 76 px** (`1.84 U` by `1.893 U`; `U` = px per unit at the body now: live `layout.unit * size`, lineup `zoom * fit * size`) | `gather.js:207` |
| Stacking | under the WebGL canvas (canvas z 3, frost z 2) | `gather.js:203-205` |
| Follows the body every frame | `transform: matrix(a, b, c, d, e, f)` with `a = cos(roll) * sx`, `b = -sin(roll) * sx`, `c = sin(roll) * sy`, `d = cos(roll) * sy`, `e = cx - W/2`, `f = -cy - H/2` (y flipped to page-down; `cx, cy` = body middle with `lift + bob` included; written as in `gather.js:804-805`: `matrix(m00, -m10, -m01, m11, cx - W/2, -cy - H/2)` where `m00 = cos r * sx`, `m01 = -sin r * sy`, `m10 = sin r * sx`, `m11 = cos r * sy`) | `gather.js:803-806` |
| `sx, sy`, `roll` | the body group's own squash: `sy = syB0 * (1 + f.xsy)`, `sx = 1 / sqrt(sy)`; `roll = f.roll` (not pitch, not yaw) | `gather.js:779-782` |
| Product plumbing | `floatingBody.draw` computes squash, bob and lift; expose them (a `CreatureBody.frost?: { sx, sy, roll, lift, bob }` or the like) so `stage.ts` / `lineup.ts` write the matrix. Page position = body middle on screen (`layout.bodyY - (lift + bob) * unit` for the live creature). | |
| Where | the live creature on every page and the lineup's three/two characters; never in the "Today's glass" toggle (not for product) | design §4.3 |
| Reduced motion | stays (it is the look); `will-change` kept | |

### 3.5 Stage extras for Gather (`stage.ts`; the product's own flat shadow, floor and halo stay, the 2D ellipses of the prototype are not ported)

| What | Value | Source |
|---|---|---|
| Shadow opacity for frosted Gather | x .8 of today's (`.5 * k * .8` proto; P: `(light ? .2 : .6) * .8 * clamp(1.5 - air*.45, .3, 1)`) | `gather.js:812` |
| Edge caustic (new) | a soft additive disc (`SOFT`: white radial `1 0, .35 @ .4, 0 @ 1`) coloured `RIM`, on the perch edge, offset x +9 px proto (= +.157 units), `.55 * bodyW` wide, depth as the shadow's (flat on the ground), opacity `.2 * k * (1 - .5 * heat)` (`k`: the contact factor the shadow uses); hidden where the shadow is | `gather.js:813,353` |
| Floor glow extra term | opacity `max(heat^2 * (light ? .32 : .5), refl * .5)`; visible when `heat > .15 or refl > .02` (today: `heat` only) | `gather.js:814-815` |
| Heat sparks on a hot head | colour `#48a0ff`; each spark `a = hot * smooth(0,.15,ph) * (1 - smooth(.6,1,ph))` as additive vertex colour (fade in and out; today the point set pops), `ph = (t*.55 + i/14 + hash(i)*.4) % 1` (as today); size `.075 * 1.5` units (1.5x today's), `SOFT` map, additive; `hot = clamp((heat - .6)/.4, 0, 1)`; none under reduced motion | `gather.js:359-363,823-833` |
| Halo | the product's own (opacity `heat^2 * (light ? .16 : .3)`); do not port the proto's .26 | |

### 3.6 Face-channel and body-frame additions (see also §9)

`lid`, `dim`, `sl` (sleep level), `dx`, `dy`, `xsy`, `glassP`, `refl`: new `BodyFrame` fields (units in §9).
Idle body maths gains `sl`: `bob *= (1 - .95 sl)`, breathing amplitude `*= (1 - sl)` (`gather.js:778-779`). Underside held: `lift += 1.04 * syB0 * xsy` (`:781`).

### 3.7 Light theme (not pinned, see §11)

The prototype has no light-theme frost. Keep `RIM`/`MILK`/`SHADE` in both themes, confirm by eye on a white page (the blurred page behind a milky blue veil should read as pale frosted glass); if the rim is too bright there, darken `uRim` for light only (today's hook moved it `#aab4c8` to `#8e97aa`, about 14% darker).

*Amended at build, 2026-11-22:* the frost only adds light (out = lit + (1 − a) · page), so on a light page its blue clips first. Kept as in the dark theme, the body read paper-white and the rim and the hands' rims turned cyan (hue about 202). The light theme therefore sets, from the heat's `glow[0]` (`creature/gather.ts`, light only):

| Uniform | Light-theme value | Gather |
|---|---|---|
| `uMilk` | `glow[0]` .4 of the way to white, × .42 | `#3b4f6b` |
| `uShade` | `glow[0]` | `#3f8fff` |
| `uRim` (the hands share it) | `glow[0]` × .5 | `#204880` |
| `uC0..uC3` (the hot ramp) | × .55 | the heat's own ramp, dimmed |

The hot heart keeps the heat's own ramp in both themes, as in the approved prototype. On Home at rest the rim measures at hue about 215 and the shade side at about 215, a clear pale blue. The dark theme is unchanged.

---

## 4. Gather's motion (§4.4)

Today's play stays: four tricks, hands raised to juggle, squash and jiggle (`drive.ts`), glide (`live.ts`). Juggled-spark physics is **today's** (`play.ts:186-227` == `gather.js:551-598`); the prototype only adds lights, hits and Z. Differences are listed here.

### 4.1 Flights: thrown thoughts (`throwSpark`) and the ember (`throwEmber`)

Gather and Bisque use the new path; Cinder keeps today's spring-pulled flight and its 0.2 s burst unchanged (design §4.1).

| What | Value | Source | Lands |
|---|---|---|---|
| Model | projectile: `x = x0 + vx t`; `y = y0 + vy t + ½ g t²` | `gather.js:730` | `play.ts` `throwSpark`, `ember.ts` `throwEmber` |
| Gravity `g` | **1450 px/s²** (`MANNER.gather.g`, product units, unchanged; proto 1450 Z = 2289) | `gather.js:158,691` | `MANNER.gather.g` |
| Flight time `T` | `clamp(.42 + d / 1100, .5, .8)` s, `d = |target - start|` in **viewport px** (Rule C; no Z) | `gather.js:690` | |
| Launch | `vx = (tx - x) / T`; `vy = (ty - y - ½ g T²) / T` | `gather.js:691` | |
| Level throw (same height) | apex above the line = `g T² / 8`: T .8 gives 116 px (1.5 bh); T .5 gives 45 px; T .65 gives 77 px | derived | |
| Impact | when `t >= T` (time, not distance); then `bead()`, `hit()`, `landed()`, and today's burst runs as the impact flash | `gather.js:731-733` | |
| Followers (tails) | 3 springs, response `.5 .62 .76`, damping 1, toward the head in flight (as today) | `gather.js:684` | same |
| Sizes (px) | spark head/tails `[12, 9, 8, 7]` (`MAN.size` 11: +1, -2, -3, -4); ember `[11, 7, 6, 5]` | `gather.js:676-677` | same as today |
| Restitution (flight) | none (it lands, it does not bounce). Batted sparks keep today's: sides `.6` of `|vx|`, ceiling `.5`, floor `.55` of `vy` and `vx * .8`, expiry after .95 s then spring back `.36 / .8` | `gather.js:583-589` | `play.ts:214-218` same |
| Drag | none on drops (true gravity only) | | |
| Spin | none (D1) | | |
| Ember origin | the product's own (`use-pointing.ts:521`: `st.x +- 14, st.y - 22`); the prototype's wind-up and hand are §4.5 | | |

### 4.2 The ember's anticipation (`gather.js:902-933`, scene `shoot`)

| t from start | What | Value |
|---|---|---|
| 0 to .25 s | it looks at the spot (attend, 300 ms refresh) | |
| .25 s | squat: `drv.wobble(-1.5)`; right hand to `(.82, -.55, -.25)` with hand rate 18/s, left at rest `(-1.2, -.3, .27)`, `roll .07` | anticipation .22 s (inside the design's 120 to 250 ms) |
| .47 s | snap: `drv.wobble(1.9)`; right hand `pointAt` the spot (`dx` at least 40, rate 34/s), `roll -.05` | |
| .53 s | release: ember leaves the hand; it watches it (attend 1400 ms) | release 530 ms from start |
| 1.05 s | follow-through ends, hand returns (rate 11/s) | |
| On landing | `react('delight')` (poke 1.2 + hop 4.6, today's) | |

Product today waits 70 ms (`use-pointing.ts:681`, "after the character has crouched to leave"). Prototype wins: release about .53 s after the note is placed, the first .25 s being the look. Reduced motion: no throw, no anticipation, hand `point` toward the spot, bead fades in and out.

### 4.3 The bead (what lands stays): `gather.js:697-772`

| What | Value | Source |
|---|---|---|
| Element | `i.g2-b`, size = the head's size (12 px spark, 11 ember), two child discs: cold (gradient) and hot (the head's look); inserted **below** the live sparks | `gather.js:698-705` |
| Cold gradient, spark | `radial-gradient(circle at 34% 30%, rgba(255,255,255,.8) 0 9%, ramp[3] 24%, ramp[2] 62%, ramp[1] 100%)` = `#3f8fff 24%, #2468ec 62%, #1846a8 100%` | `gather.js:702` |
| Cold gradient, ember | `radial-gradient(circle, ramp[3] 0 22%, ramp[1] 62%, ramp[0] 100%)` = `#3f8fff, #1846a8 62%, #0f2a5c` | `gather.js:703` |
| Hot layer | spark: the head look (`radial-gradient(circle at 34% 30%, #fff 0 16%, var(--spark) 42%, var(--tint) 100%)`, `box-shadow 0 0 0 1.5px var(--ember), 0 0 14px 3px var(--ember)`); ember: `var(--ember)` + `0 0 10px 2px var(--ember)` + inner `::after` `inset 27%` `var(--spark)` | `gather.js:219-223` |
| Spread (radius `r`) | spring, value .85, target 1.25, response .3, damping .36, `push(4)` | `gather.js:707` |
| Smear `el` | spring, value `1 + clamp(speed / 2000, 0, .45)` (speed in product px/s), target 1, response .26, damping .32; drawn as `translate rotate(ang) scale(r*el, r/el) rotate(-ang)`, `ang = atan2(vy, vx)` of the impact | `gather.js:709,746` |
| Slide | `so += sv dt`, `sv *= exp(-dt / .05)`, `sv0 = speed * .22` along the impact direction | `gather.js:710,741` |
| Cooling `temp` | `exp(-age / .5)`; hot-layer opacity = `temp` | `gather.js:743` |
| Fade | `1 - smooth(1.5, 2.3, age)` on the whole bead; removed at `age > 2.35` s | `gather.js:743,759` |
| Followers | the 3 tails keep springing to the bead (response `.5 .62 .76`); each merges when within **4 px**: kick `r.push(1.6 - .3 i)`, then fades out over .12 s; opacity `(.55 - .17 i) * merge * fade`, scale `.6 + .4 * merge` | `gather.js:748-753` |
| Impact flash | head: scale `1 + grow * b`, opacity `1 - b`, `b` = burst spring (response .22 spark / .2 ember, damping 1), `grow` 1.8 / 1.6 | `gather.js:758,676-677` |
| Ember sheds 3 bits | `an = -pi/2 + a - sign(vx) * .35` for `a = -.95, -.15, .7`; speed **`[300, 360, 240] / Z` = [190, 228, 152] px/s** (Rule B, keeps apex at about .36 bh); life `[.55, .7, .5]` s; gravity `.45 * g`; drag `exp(-1.6 dt)`; size 3.2 px; scale `1 - .5 * smooth(0, life, age)`, opacity `1 - smooth(.12, life, age)`; not lit | `gather.js:712-717,754-757` |
| Total life | bead 2.35 s; light gone with it | |
| Follows target (D8) | read `to()` every frame; bead, tails, bits' origin, light use the new point; target gone: opacity to 0 over .3 s where it last was | design §4.4 |
| Reduced motion | no flight; bead fades `smooth(0, .25, a) * (1 - smooth(1.7, 2.2, a))`, `temp` fixed .6, no tails, no bits, no flash, size scale fixed 1.15, gone at 2.25 s; light p about .30 plateau, off by 2.25 s | `gather.js:683,743,759` |

### 4.4 Juggled sparks, tricks, batting (today's physics; what is new)

| What | Value | Source | Lands |
|---|---|---|---|
| Trick order and times | steps `[[2.6,skip],[5,high],[7.2,tower],[10.4,trip]]`, then from 16 s every 3.6 s: `[high, skip, tower, n%8==7 ? trip : high][n%4]`, all divided by `pace` (1) | `gather.js:634-635` | same as `play.ts:253-254`, unchanged |
| `MAN` | `g 1450, toss 1.2, pace 1, sway 1.25, size 11` | `gather.js:158` | `MANNER.gather` unchanged |
| Skip hop | `dur = (.15 + d/1500)/pace`, `h = 12 + .16 d`, `d` in product px | `gather.js:569` | same as `play.ts:204` |
| Skip contact | `data-touch` 420 ms (D11) **plus** hit + light | `gather.js:575-577` | `play.ts:209` |
| Spark add | fades in 160 ms (200 ms reduced motion) | `gather.js:644` | same |
| Pocket (end of wait) | each spark to `(head x, head y + 30)`, scale .4, opacity to 0, 200 ms, `cubic-bezier(.4,0,1,1)`, delay `i * 30` ms; its light retires to the same point over .2 s (position ease `u^2`, power linear to 0) | `gather.js:657-667,191-199` | same as `play.ts:289-292` plus light |
| Pointer bat | as today (d < 30 px, `q = 460 / max(10, d)`, `movementX * 16`) | `gather.js:615-626` | same |

### 4.5 Trip hand-offs of the juggle (unchanged): `fly > 14 px`, sparks trail on springs `.16 + .07 i`, damping .85, then `back`.

---

## 5. Light and touch as Gather uses them (§4.6)

### 5.1 Host constants Gather's numbers depend on (shared `touch.ts`; `index.html:118-203`)

| What | Value |
|---|---|
| Brightness | `I = min(1, power * (45 / z)^2)`, `z` clamped to at least 4 |
| Falloff | `(1 + (d / z)^2)^-1.5`, profile stops (u = d/z: 0, .5, 1, 1.5, 2, 3, 4) = `1, .716, .354, .171, .089, .032, 0`; gradient radius `4 z` |
| Face / rim peak | .6 / 1 (`I * peak`); rim = 1.5 px masked ring; `mix-blend-mode: screen` (dark theme) |
| Hit caps | push: `.3 * v k` soft-capped at 5 px card / 3 px small part; press: `1.3 * speed * k` capped 7/500 card (1.4%), 18/500 small (3.6%); twist `.35 * torque * k`, capped 1.2 deg card / 4 deg small; `k = share * m / (m + M)`, `M = max(.6, sqrt(w h) / 40)`; springs response .42 / damping .55 (card), .3 / .5 (small); 35% to the containing card |
| Light colour | set at acquisition; `color(c)` allowed later (bead cooling) |

### 5.2 Gather's lights (one per glowing thing; pooled, never created per frame). `lite(g, x, y, z, p, dt, kz, kp)` eases `z` toward the target with rate `kz` (default 8/s) and `p` with `kp` (default 14/s): `v += (target - v) * (1 - exp(-k dt))` (`gather.js:185-188`). z is Rule C (page px) except the glass.

| Moment | z (px) | power | Rates | Colour | Source |
|---|---|---|---|---|---|
| Juggled spark, in the air | `54 + 24 * clamp((headY - b.y) / 140, 0, 1)` (`headY` = just over the head) | `.42 * lv` (`lv` 0 to 1 over .16 s) | kz 9 | `HOTL` | `gather.js:609-611` |
| Juggled spark, held, stacked, back | 60 | same | kz 9 | | `:610` |
| Juggled spark, skip hop | leg active: `clamp(12 + .5 * dist(spark, bar target), 12, 70)` (tightens as it lands); else 16 | same | kz 9 | | `:607` |
| Juggled spark, batted | `clamp(12 + .5 * max(0, floorY - b.y), 12, 78)` | same | kz 9 | | `:608` |
| Thrown thought | keeps the juggled spark's light (no hand-over pop); in flight `clamp(14 + .5 * dist left, 14, 78)` | `.40` | 8 / 14 | `HOTL` | `:680,767` |
| Thrown ember | same z; fresh light starts at z 78 (reduced motion 14); ramps in from 0 over about 70 ms (that is `kp = 14`) | `.46` | 8 / 14 | `HOTL` | `:682,767` |
| Landed bead or ember | `14 + 14 * (1 - temp)^.7` (14 at contact, about 28 cool) | `lp * (.15 + .85 * temp) * fade`, `lp` .4 spark / .46 ember | kz 10, kp 16 | `COOL[min(5, floor((1 - temp) * 6))]`, step only when the index changes (at most 5 `color()` calls per bead) | `:189,768` |
| Landing, observed (spark) | z 16 at .2 s p .34; p .21 at .55 s; .14 at .9 s; .09 at 1.5 s; .01 at 2.2 s | | | | gather3-report |
| Why contact z is 14 | the host pool at z 10 is about 10 px wide and hides under the bead; at 14 growing to 28 it shows round the bead for its whole cooling. (The product bead is 12 px, so it shows more.) | | | | gather3-report |
| Glass (the character's own, kept for good) | `z = 20 + max(.6 * GAP, hgt)` evaluated in **proto px**: `GAP = 24`, `hgt` = body bottom height over its perch edge; P: `z = 20 + max(14.4, 1.579 * hgtP)` (`hgtP` in product px). Rest: **41 to 49** following the bob; hop or glide: **80 to 90** | `(.1 + .7 * heatP^1.3) * (1 - .6 * dim) + glassP`, `heatP = clamp((heat - .12) / .88, 0, 1)`: .10 at rest, about .6 delight, .8 hot | kz 6, kp 12 | `glow[1]` `#2b7fff` | `gather.js:818-819` |
| Glass position | x = body middle x; y = `lerp(cy, bottom, .55)` = body middle + `.572 * sy * U` toward the bottom (its pool sits on the edge it hovers over); it lights the **perch** (`seat.el`) | | | | `:819` |
| Reflection (emote) | 17 | `f.refl` (0 to .85 with a shimmer) | kz 8, kp 10 | `glow[0]` `#3f8fff` | `:821` |
| Reflection position | x = body middle + `3 * sin(3.1 t) * clamp(3 refl, 0, 1)` px (P about 2 px); y = perch top + 4 | | | | `:821` |
| Emote spark (a spark to itself) | `clamp(16 + .45 * max(0, perchTop - b.y), 14, 78)` | `.42 * lv` | kz 9 | `HOTL` | `:1152` |
| Not lit, on purpose | the 3 bits an ember sheds; the heat sparks over a hot head | | | | gather3-report |
| Reduced motion | no throws: no flight lights; the landing/ember pool follows its fade (p about .30 plateau, off by 2.25 s); glass light stays | | | | gather3-report |

Which elements are lit: the throw's target piece, each answer chip a skip touches, the perch (glass and reflection). Nothing else (design §4.6).
The glass light needs `heat`, `dim`, `glassP`, `refl`, the body's middle, bottom and perch edge: computed in `live.ts` after `stage.draw`, from the frame and `layout`; the lineup does the same per character against its own stand-in edge or none (not pinned, §11).

### 5.3 Hits (`touch.hit(el, x, y, vx, vy, mass, card?)`; velocities in **product px/s**)

| Moment | el, point | Velocity | Mass | Rule | Source |
|---|---|---|---|---|---|
| Skip touches a chip | chip; its middle | `((x1-x0)/dur, ((y1-y0) + 4h) / dur)` = the end of the arc (x even, y the parabola's slope); card = the chip's rail | .8 | once per hop end | `gather.js:577` |
| Thought lands on its piece | piece; the target point | `(vx, vy + g T)` at contact | .8 | once | `:733` |
| Ember lands | none in the product (the pin is inside the preview iframe; the pin's entrance is its motion); prototype: mass 1 | | 1 (proto only) | | `:733`, design §4.6 |
| Batted spark bounces on the rail edge | the edge element; `(b.x, rail top + 3)` | `(vx, vy)` just before the bounce | .7 | only if `vy > 60` px/s | `:587` |
| Arrival of a trip | the perch it lands on; `(x, perch top + 4)` | `(.25 * vx, .5 * .35 * peak)` = `(about 0, .175 * peak)` | **2.5** | once per arrival, home and piece (the cushion of its hover); `peak` = glide's peak speed in product px/s | `:480` |
| Emote spark bounces off the rail | the edge; `(b.x, perch top + 3)` | `(b.vx, b.vy)` | .7 | each bounce (kind 1 only) | `:1147` |
| Reduced motion | no hit calls where nothing flies or arrives | | | | gather3-report |

A thing resting on an element hits it once per contact, not every frame.

---

## 6. Trip (§4.7)

| What | Value | Source | Lands |
|---|---|---|---|
| Glide | today's (`live.ts` `glideTo`): spring `response = clamp(.3 + dist/2600, .3, .62)`, `damping .86` (D3: not the prototype's `/ Z`) | `gather.js:469` | unchanged |
| Mood while travelling | `working` | `:534` | unchanged |
| Lean and squash while moving | `lean = clamp(-vx/1100, -.4, .4)`, `leanY = clamp(vy/2600, -.16, .16)`, `squash += min(.8, speed/1800) * .8` | `:430-431,441` | `drive.ts` unchanged |
| Arrival | `drv.land(peak)` (squash `clamp(peak/650, .35, 3)`, jiggle) **plus** the cushion hit (§5.3, mass 2.5) | `:477-480` | `live.ts` `arrive()` |
| Glass light across the trip | z follows height over the edge (80 to 90 in the air), eases 6/s so a seat change fades rather than jumps | `:819` | live.ts |
| Piece lit by its own approach | the glass light's pool; no extra light | | |
| Hops | unchanged (D2) | | |
| Reduced motion | a fade in the product (`fadeTo`), no hit | | |

---

## 7. Machinery for emotes, sleep and the layers (`gather.js:934-1318`)

Port the structure, not a re-derivation. Three additive layers eased into the driver's frame so nothing pops and an emote can be let go of at any moment.

| What | Value | Source | Lands |
|---|---|---|---|
| Layers | `XE` (emote), `XS` (drowsy/asleep/waking), `XF` (eased sum) | `:949` | `drive.ts` (the layer and `applyX`); steps in a new emote module |
| Channels (units) | `dx, dy` (page px at 120 body; P: world units `px / 57.14`), `xsy` (fraction of height, volume kept), `yaw, pitch, roll` (rad), `lift` (about world units), `heat, mouth, smile, arc` (additive), `open` (multiplier, `f.open *= 1 + open`), `glassP, refl, dim` (0 to 1), `lid` (0 to 1, max-blended) | `:946-950,1305-1313` | new `BodyFrame` fields (§9) |
| Follower rates (1/s) | `dx 25, dy 25, xsy 30, yaw 100, pitch 22, roll 60, lift 30, heat 18, mouth 22, smile 12, open 20, arc 14, glassP 12, refl 12, dim 10`; `lid 28`; every channel **7/s** under reduced motion | `:947,1307-1308` | |
| Emote gain `EM.k` | `k += (kT - k) * (1 - exp(-11 dt))`; abort sets `kT = 0`; done when `k < .04` (about .3 s) | `:1185-1186` | |
| Spin abort | never unwinds: `y.to(tgt, .38, .8)`, finishes the turn in about .5 s | `:1008` | |
| Emote clock | `t += dt * v.speed` (variant `speed` scales the whole emote) | `:1185` | |
| Hands | pose + weight `inp.xh, inp.xw` blended into the driver's own targets (`hand += (xh - hand) * xw`), from the emote or the sleeper, whichever asks more; `HANDS.rest = L(-1.2,-.3,.27) R(1.2,-.3,.27)`; hand follower rate 11/s (shoot overrides 18 / 34 / 11); drowsy/asleep/waking sets both to 6/s | `:389,446,1233,1314-1318` | `drive.ts` `DriveInput` gets `hands`, `rate`, `roll`, `xh`, `xw`, `noBlink` |
| Shoot roll follower | `roll += (inp.roll - roll) * (1 - exp(-14 dt))` when set, else `roll *= exp(-10 dt)` | `:1406` | |
| `noBlink` | while drowsy/asleep/waking: `blinkAt = time + 1` (lids belong to the sleep layer) | `:415,1387` | |
| Look when idle asleep | `(0, -.25)` (looks down at nothing) | `:1399-1400` | |

Variants, per emote start (`emoteStart`, `gather.js:1175`): `dir = ±1`, `size = rnd(.82, 1.18)`, `speed = rnd(.86, 1.14)`, `kind = floor(rand * kinds)`.

---

## 8. Left alone: emotes, drowsy, asleep, wake (§4.8)

### 8.1 The picker (`gather.js:1164-1189`)

| What | Value |
|---|---|
| Set and order (the Next-emote button order; not for product) | Stretch, Spark, Peek, Shiver, Spin, Hum, Reflect (n = 7) |
| Weights | Stretch 2.2, Spark 1.3, Peek 2.5, Shiver 2.5, Spin 1.1, Hum 1.8, Reflect 1.6 (small 2.2 to 2.5, medium 1.6 to 1.8, big 1.1 to 1.3) |
| No-repeat rule | exclude the last `floor(n/2) = 3` picks (so also the one just done); history kept 8 deep; pick by weight from the rest |
| Pointer-aware | pointer moved within .7 s **and** within **420 px** of the body's middle (Rule C) **and** no Peek in the last 2 picks: Peek wins |
| Intervals | jittered (§8.4) |
| Where | picker in `live.ts`; the lineup uses the same picker (design §4.8) |

### 8.2 The seven emotes (port `gather.js:961-1162`; `fine(response, damping)` = the same exact spring step as Kiln's but with no early snap to rest (Kiln's snaps within .05, too coarse for 0..1 values), `gather.js:33-45`)

Helpers: `env(t, t0, up, hold, down)` = `smooth(t0, t0+up, t) * (1 - smooth(t0+up+hold, t0+up+hold+down, t))`; `pulse(t, t0, a, d)` = `(1 - exp(-(t-t0)/a)) * exp(-(t-t0)/d)`; `smooth` = smoothstep (`gather.js:24,29-31`).
`dx`/`dy` below are proto px; P world units = `/ 57.14`.

**1. Stretch** (w 2.2, 3 kinds, 2.4 s; kind 2 3.0 s). Kind 0 straight; 1 leaning (roll `-dir * .1`, `dx = dir * 5` px = .0875 u); 2 two goes.
- Spring `fine(.36, .7)` timeline `[t, target, response, damping]`: kinds 0 and 1: `[.16, 1, .38, .72]`, `[1.3, 0, .34, .3]`. Kind 2: `[.1, .4, .26, .55]`, `[.55, 0, .3, .5]`, `[1, 1, .38, .7]`, `[2, 0, .34, .3]`.
- `xsy = .3 * size * e - .05 * env(t,0,.1,.05,.12)` (small crouch first; the drop overshoots below rest: a squash and a jiggle); `lift = .1 * clamp(e, 0, 1.3)`; tremor `.012 sin(2 pi 9 t) * hold` on roll; `lid .95 hold`, `mouth .3 hold`, `smile .5 hold`, `heat .14 hold`; `hold = env(t, .5, .2, .6, .2)` (kind 2: `env(t, 1.15, .25, .65, .3)`).
- Hands (weight `env(t, .06, .3, .95, .35)`, kind 2 `env(t, .85, .3, .85, .35)`): V, `L(-1.12, 1.05 + .04 sin 7t, .3)`, `R(1.12, 1.05 + .04 sin(7t + 1.4), .3)`.

**2. A spark to itself** (w 1.3, 3 kinds, 3.2 to 3.6 s, safety end 9 s). Real gravity `g = 1450` (product px/s²).
- Plans (leg = `[where, apex above the higher end point in product px]`; 0 left hand, 1 right hand, 2 head, 3 rail; apex x `size`): kind 0 `[0,88] [2,40] [1,50]`; kind 1 `[0,88] [3,50] [0,45]`; kind 2 `[0,88] [1,60] [2,40] [0,50]`.
- Steps: drop forms in the right hand at `t >= .1` (fade 200 ms); at `.42` wind-up done: right hand kick `push(15)`, `wobble(1.1)`, first leg. Leg: `vy = -sqrt(2 g H)`, `H = b.y - (min(b.y, ty) - apex * size)`, `T = (-vy + sqrt(vy^2 + 2 g (ty - b.y))) / g`, `vx = (tx - b.x) / T`. Targets: hand = palm - 3 px; head = `body x + dir * 7 px, head top - 6 px`; rail = `left palm x - 20 px, perch top - 5 px`.
- Catch in a hand: wait .26 s then next leg; that hand dips `push(-12)`, `wobble(-.7)`, first catch `flashHeat`. Off the head: `wobble(-1.7)`, `ripple(0, 1, .2, .55)`, next leg. Off the rail: hit (.7), next leg. Throwing hand `push(15)` each leg. Hand springs `fine(.22, .45)`.
- End of plan: pocket: spark to `(body x, body middle - 6 px)` scale .4 opacity 0 in 220 ms (`cubic-bezier(.4,0,1,1)`), its light retires .22 s, `flashHeat`, `wobble(.8)`; hands then release over .5 s; ends at `tDone + .55 s`.
- Hands pose: `L(-.98, .74 + hk0 + .04 sin 4t, .3)`, `R(.98, .74 + hk1 + .04 sin(4t + 2), .3)`, weight `smooth(0,.3,t) * (1 - smooth(tDone+.05, tDone+.5, t))`. Body: `heat .1`, `smile .5`, `mouth .1` while a spark is held; `roll = clamp((b.x - fx) / (3 U), -1, 1) * -.04` (it leans after the spark). Eyes follow the spark (attend `T * 1000 + 250` ms).

**3. Peek** (w 2.5, 3 kinds, 2.5 s; kind 2 2.9 s; **pointer-aware**). `dir` = side of the pointer if it is more than 30 px off the body's x, else `v.dir`; target = pointer, else `(body x + dir * 280, body y - 20 - rnd(0, 70))`.
- Lean spring `fine(.32, .62)`: kind 0 `[.12,1,.3,.6] [1.6,0,.42,.55]`; kind 1 `[.5,1,.34,.5] [1.9,0,.42,.55]`; kind 2 `[.1,1,.3,.6] [.95,.25,.3,.6] [1.4,1.1,.3,.55] [2.2,0,.42,.55]`.
- With `l` = lean: `roll = -dir * .17 l size`, `yaw = dir * .38 l`, `dx = dir * 15 l size` px (.2625 u), `pitch .06 l`, `lift (kind 1 ? .2 : .1) * l`, `xsy = .04 l - .11 duck`, `dy = 4 duck` px, `duck = kind 1 ? env(t,0,.22,.2,.3) : 0`, `open += .22 l`, `mouth .12 * smooth(.25,.5,t) * (1 - smooth(1.5,1.8,t))`, `smile .6 * smooth(1.7,2.2,t)`.
- Ripple `ripple(dir * .8, .1, .55, .75)` at `t > .26` (kind 1: `.6`). Eyes follow the live pointer (attend `2900 / speed` ms). Hands: rest pose but the hand on its side `(1.3 dir, .1 + .3 clamp(l,0,1), .3)`; weight `env(t,.2,.3,1.3,.4)`.

**4. Shiver** (w 2.5, 2 kinds, 2.0 s). Ripple `ripple(0, .95, .3, 1)` at `.1` + `wobble(-.8)`; kind 1 also `ripple(.2, .9, .3, .85)` at `.62` + `wobble(-.5)`.
- `d = exp(-max(0, t - .05) * 1.8) * smooth(0, .06, t)`; `roll = .05 size sin(2 pi 13 t) d`, `dx = 1.6 sin(2 pi 17 t + .6) d` px (.028 u), `xsy = .02 sin(2 pi 19 t) d - .03 env(t,0,.1,1,.4)`; `heat = .4 pulse(t,.44,.04,.22) - .09 pulse(t,.28,.03,.12)` (a hair dim, then one flicker); `glassP = .3 pulse(t,.44,.04,.22)`; `lid .4 env(t,.04,.1,1.1,.4)`, `mouth .1 env(t,.08,.1,1,.3)`, `smile -.35 env(t,.06,.1,1.1,.4)`.
- Hands (weight `env(t,0,.12,1.1,.4)`): pulled in and trembling: `L(-.7 + jx, -.1 + jy, .62)`, `R(.7 - jx, -.1 - jy, .62)`, `jx = .03 sin(2 pi 15 t) d`, `jy = .04 sin(2 pi 18 t + 1) d`.

**5. Spin** (w 1.1, 3 kinds: 0 and 1 one turn, 2 a double; 2.2 to 3 s; end when `|yaw - tgt| < .02` and `|vel| < .15`, or at 3.4 s, then yaw reset to 0 with nothing to see).
- Yaw spring `fine`: wind-up `to(-dir * .38, .3, .6)` (counter-rotation); at `t >= .4` go: `to(TAU * turns * dir, (turns == 2 ? 1.1 : .8) / speed, .55)` + `drv.hop(3.4)` + `wobble(1)`.
- With `w` = yaw velocity: `lag = clamp(.055 w, -1.1, 1.1)`, spread `fl = 1.5 + .3 min(1, |w| / 8)`, `e = env(t,.3,.2,1.5,.5)`; `roll = -dir * .06 min(1, |w| / 10)`; `arc .95 e`, `smile .8 e`, `mouth .3 e`, `heat .3 e`, `glassP .15 e`.
- Hands (weight `env(t,.1,.25,1.7,.4)`): arms out and trailing: with `c = cos(-lag)`, `s = sin(-lag)`: `L(-fl c + .1 s, .3, fl s + .1 c)`, `R(fl c + .1 s, .3, -fl s + .1 c)`.

**6. Hum** (w 1.8, 3 kinds, 3.6 s). Six beats `T0 = .45` s apart from `B0 = .4`; accents: kind 0 `[2,1,1,2,1,1]`, kind 1 `[2,1,1.4,1,2,1]`, kind 2 `[1,2,1,2,1,2]`.
- Each beat: `wobble(-accent * 3)` (squash kick); `beat += accent * .5 * pulse(t, tk, .03, .17)`. `e = env(t,.2,.3, 6 T0 - .1, .5)`, `ph = (t - B0) / T0 * pi`, `sw = sin ph`.
- `roll = -.085 sw e * (kind 0 ? 1.3 : .8)`, `dx = 4 sin(ph + .6) e` px (.07 u), `heat = .08 e + .24 beat`, `glassP = .06 e + .3 beat`, `dy = 5 beat e` px (.0875 u), kind 1 `arc .9 e` else `lid .9 e`, `mouth = (.13 + .12 beat) e`, `smile .6 e`.
- Hands (weight `e`): `L(-1.2 + .12 sw, -.1 + .34 max(0, sw), .3)`, `R(1.2 + .12 sw, -.1 + .34 max(0, -sw), .3)`. No notes, no bubbles. Ends at `B0 + 6 T0 + .5 = 3.6 s`.

**7. Reflection** (w 1.6, 3 kinds, 3.3 s; kind 1 3.7 s). It leans to look at its own glow on the perch edge, and the edge lights.
- Lean spring `fine(.42, .7)`: kinds 0 and 2 `[.1,1,.42,.7] [2.8,0,.5,.7]`; kind 1 `[.1,1,.42,.7] [1.5,.12,.3,.55] [2,1.05,.4,.55] [3.1,0,.5,.7]` (double-take). Eyes at the edge 150 px under it (attend `(kind 1 ? 3.6 : 3.2) / speed` s).
- `pitch = .5 l`, `dy = 9 l` px (.1575 u), `lift = -.05 l`, `xsy = -.045 l`, `open += .1 l`; kind 2 `roll .07 sin(3.4 t) clamp(l,0,1)`.
- `R = .85 * smooth(.35,.9,t) * (1 - smooth(2.6,3.3,t)) * (kind 1 ? .4 + .6 clamp(l,0,1.1) : 1) * (1 + .07 sin 7.3 t)`; `refl = R`, `glassP = .18 R`, `heat = .16 R / .85`; `smile .9 * smooth(.75,1.2,t) * (1 - smooth(2.7,3.3,t))`; `arc .7 env(t,1.4,.3,1,.4)`.
- At `t > 1`: `wobble(1.1)` + `ripple(0, -.85, .4, .55)` (delighted bounce, ripple from below).
- Hands (weight `env(t,.35,.3,2.1,.4)`): kind 0 one points: `L(-1.2,-.3,.27)`, `R(.6, -1.45 + .05 sin 3t, .38)`; kinds 1 and 2 cup both: `L(-.62,-1.25,.55)`, `R(.62,-1.25,.55)`.

**Ripple origins** (`ripple(x, y, z, a)`, body space, `a` strength; sets age 0): shiver `(0,.95,.3,1)` and `(.2,.9,.3,.85)`; peek `(dir*.8,.1,.55,.75)`; reflect `(0,-.85,.4,.55)`; spark off head `(0,1,.2,.55)`; dream glow `(0,-.2,.8,.55)`.

### 8.3 Drowsy, asleep, wake: the values (`gather.js:1190-1302`; sleep level `sl`, drowse level `dr`)

| State | What | Value |
|---|---|---|
| Sleep spring | `fine(.5, .5)`; falling asleep `to(1, 1.25, .55)` (a little plop); wake from asleep `to(0, .5, .4)` (overshoots about 6% taller); wake from drowsy `to(0, .4, .8)` | `:1193,1202,1210` |
| Drowse level `dr` follower | rate drowsy 1.1/s; asleep 2/s; waking from drowsy 7/s; waking from asleep 3/s (7/s reduced motion) | `:1224` |
| Body (both) | `xsy += -.06 dr (1 - sl) - .2 sl`; `lift += -.3 sl`; `heat += -.1 dr - .03 sl`; `dim += clamp(.4 dr (1 - sl) + .95 sl, 0, 1)`; face lines alpha `1 - .35 dim` | `:1229` |
| Hands | SAG `[-1.12,-.5,.27] [1.12,-.5,.27]` blended to TUCK `[-.98,-.2,.38] [.98,-.2,.38]` by `sl`; weight `max(sl, .6 dr (1 - sl))`; hand rate 6/s | `:953,1231-1233` |
| **Drowsy** (5 s in the prototype; 30 s in the product) | eyes half shut `lid = .36 dr`; first slow blink at `.6 s`, then every `rnd(3, 4.2)` s (P: `rnd(3, 5)`): `lid = env(t - b0, 0, .5, .25, .45)` | `:1237-1239` |
| Yawn (2.4 s long) | at `1.3 + rnd(-.1, .2)` s: `open = env(y,0,.8,.6,.7)`, `tall = smooth(0,.8,y) * (1 - smooth(1.4,2.1,y))`, `sink = smooth(1.5,2.1,y) * (1 - smooth(2.1,2.4,y))`; `mouth += 1.1 open`; `xsy += .08 tall - .05 sink`; `pitch += -.12 tall`; `lift += .03 tall`; `lid max .95 env(y,.1,.4,1.3,.5)`; right hand to `MOUTH_H = (.16,-.26,1.22)` by `env(y,.45,.35,.9,.4)` (weight up to .9). (The hand pose is a guess: a hand near the mouth, not a full cover.) | `:1240-1247` |
| Nod-off (1.6 s long) | at 3.5 s: `sagN = smooth(0,.9,n) * (1 - smooth(1,1.1,n))`; `pitch += .3 sagN`; `dy += 4 sagN` px (.07 u); `lift += -.04 sagN`; `lid max .9 sagN`; jerk back `open += .2 env(n,1.08,.05,.15,.3)` | `:1248-1252` |
| **Asleep** | eyes closed as arcs: `lid = smooth(0, .8, t)` (to 1; the face cross-fades to the closed-arc), look `(0, -.25)`; low dome: height `-20%` (width follows, volume kept), sunk toward the edge (`lift -.3` plus the underside rule), glass dull cool blue (`dim 1`), hands tucked, `heat -.03`; no Zzz, no bubbles, no text | `:1229,1256` |
| Breath | `ph += dt * TAU / (4.5 * (1 + .05 sin(.37 time)))` (4.5 s +-5%); `b = .5 - .5 cos ph`, `a = smooth(.7, 2.2, t)`; `xsy += .05 (b - .5) a` (+-2.5% height); `lift += .03 (b - .5) a`; `heat += .04 b a`; `glassP += .035 b a` | `:1258-1260` |
| Dreams | first at `rnd(2.8, 4)` s after asleep; then every `rnd(6, 10)` s from the previous start; never the same kind twice running (`k = (k + 1 + floor(rand * 2)) % 3` if equal) | `:1201,1261-1263` |
| Dream 0, a soft glow (1.9 s) | `e = env(d,0,.55,.25,.95)`; `heat += .34 e`, `glassP += .3 e`, `smile += .4 e`; `ripple(0,-.2,.8,.55)` | `:1269` |
| Dream 1, a twitch (1.2 s) | `q = exp(-9d) sin(2 pi 7 d) + .5 exp(-10 max(0, d - .45)) sin(2 pi 8 max(0, d - .45)) * (d > .45)`; `roll += .07 q`, `xsy += .03 q`, right hand `y += .2 q`, `x += .05 q`, `heat += .06 exp(-6d)`; `wobble(1.1)` | `:1270-1272` |
| Dream 2, a murmur of light (1.7 s) | `heat += .2 pulse(d,0,.05,.25) + .24 pulse(d,.55,.05,.3)`; `glassP += .15 pulse(d,0,.05,.25) + .18 pulse(d,.55,.05,.3)`; `mouth += .14 env(d,.05,.2,.8,.4)`, `smile += .3 env(d,.05,.2,.8,.4)` | `:1274-1275` |
| **Wake from asleep** (2.5 s; 1.75 s when woken by Studio and not the pointer) | roll shudder `.1 exp(-6.5 t) sin(2 pi 11 t)`; `xsy += .035 exp(-7t) sin(2 pi 14 t + 1)`; `heat += .3 env(t,.3,.12,.1,.7)`; lid open `1 - smooth(.5, .82, t)` then two blinks (`blink = env(t, t0, .08, .03, .12)` at 1.05 and 1.4); `smile += .4 env(t,1.6,.4,.5,.5)`; at 1.5 s (pointer wake only) look at the pointer 1.5 s; sleep spring as above | `:1282-1289` |
| **Wake from drowsy** (1.9 s) | a start at 0: `hop(2.8)`, `wobble(1.1)`, `flashHeat`, `open += .28 env(t,0,.05,.25,.5)`, `roll += .06 exp(-7t) sin(2 pi 9 t)`; hands toward `START_H = [-1.32,.62,.25] [1.32,.62,.25]` by `env(t,0,.08,.2,.45)`; `smile += .5 env(t,.6,.3,.8,.5)`; `mouth += .08 env(t,.6,.3,.6,.4)`; look at the pointer at .2 s (600 ms) if pointer; sheepish glance away at .85 s (side * 240 px, +70 px, 700 ms; page px) | `:1291-1300` |

### 8.4 The ladder: prototype clock vs product clock (design §4.8; D5 to D9)

| Event | Prototype (scene `alone`, measured) | **Product** | Where |
|---|---|---|---|
| Calm | 0 to about 3 s | **0 to 20 s** of no activity: today's idle (breathing, blinks, saccades, a look at the pointer) | `live.ts` |
| Emotes | first at `rnd(2.8, 3.6)`; 3 or 4 of them (50/50); start to start `rnd(4.5, 5.5)` (four) or `rnd(5, 7)` (three) | **first at 20 s; each next `rnd(12, 25)` s after the previous start**; unlimited until drowsy (about 4 by 90 s) | `live.ts` |
| Drowsy | 20.5 s `+ rnd(-.3, .5)`, after any running emote ends | **90 s** (after a running emote ends) | |
| Slow blinks | `.6 s`, then `rnd(3, 4.2)` | `.6 s` into drowsy, then `rnd(3, 5)` | |
| Yawn | `+1.3 s` | **+6 s** (and a second at about +18 s) | |
| Nod-off | `+3.5 s` | **+25 s** | |
| Asleep | drowsy + 5 s (25.5 s) | **120 s** (drowsy + 30 s); `dozeAfter` 25 s becomes 2 min | `live.ts` `dozeAfter` |
| First dream | asleep + `rnd(2.8, 4)` | same | |
| Dream cadence | `rnd(6, 10)` | same | |
| Activity | pointer within 230 px pushes drowsy back to 20.5 s; the emotes carry on | **any wake signal** (pointermove, pointerdown, keydown, wheel, `input`, Studio events: `mood`, `work`, `point`, `react`, `say`, a drag) restarts the idle clock to 0 and wakes a drowsy/asleep creature (D7, H9). A running emote is not cut by a pointer move; a Studio event aborts it (kT = 0, about .3 s) | |
| Wake from a pointer | wake from asleep 2.5 s / from drowsy 1.9 s | same | |
| Reduced motion | no emotes, no drowsy; asleep still pose at 8 s with a .4 s fade (7/s follower); pointer fades it back (`wake` done at .6 s) | no emotes, no drowsy; asleep still pose at **2 min** with a short fade (D6); no breath, no dreams, arcs + dome + dull glass + tucked hands | |
| Lineup | not shown | Same picker; its own clock is not pinned (§11) | `lineup.ts` |

The still asleep pose (reduced motion): `Zs.slr` eases at 7/s to 1 (a short fade, not the plop spring); arcs, dome, dull glass, tucked hands, no breath, no dreams (`gather.js:1221,1256,1281`).

---

## 9. New fields the body and driver need (units)

| Field | Where | Meaning | Unit |
|---|---|---|---|
| `lid` | `BodyFrame`, `FaceState` | eye lid cut from the top | 0 to 1 |
| `dim` | `BodyFrame` | frost dull-blue amount (also on the face lines) | 0 to 1 |
| `sl` | `BodyFrame` | sleep level (kills bob and breathing sine) | 0 to 1 |
| `xsy` | `BodyFrame` | extra height fraction, volume kept | about -.3 to .35 |
| `dx`, `dy` | `BodyFrame` | body offset right / down | **world units** (proto px / 57.14) |
| `glassP`, `refl` | `BodyFrame` | extra power of the glass light; power of the reflection light | 0 to about 1 |
| ripple trigger | body API | `ripple(x, y, z, a)` + `f.dt` advance of `uRipT` | body units, seconds |
| `DriveInput.hands, rate, roll, xh, xw, noBlink` | `drive.ts` | §7 | |

---

## 10. Prototype-only (not for the product)

| What | Where |
|---|---|
| "Today's glass" toggle, `TODAY_FS`, `todayMat`, the `today` flag and its face branch | `gather.js:91-102,261-262,285,291,1417-1423` |
| "Today's timing" toggle and the whole `today` flight path (`s.today`, spring-pulled `s.head`) | `:672,685-688,724-727,769,1424` |
| "Next emote" button, `man`, `nextEmote`, manual ladder | `:1166,1329-1333,1425` |
| Captions (`cap()`, `TRICK`, `NUM`, `api.caption`) | `:837-841` and every `cap(...)` |
| Scene scheduler (`REST`, `THINK`, `MOVE`, `SHOOT`, `ALONE`, `SCENES`, `pending`, `leaving`, `AUTO` in the host) | `:844-933,1341-1392` |
| The compressed ladder `lad`, `ladPlan`, 8 s reduced-motion sleep, calm glance cadence (D5, D6) | `:1334-1340,1358-1361` |
| Mock geometry: `SPOTS`, `thoughtSpot`, `shotSpot`, `L.piece`, `L.home`, `L.bars` | `:234,255-257` |
| `g2-lit` bar highlight (D11), `ownMotion`, `ResizeObserver`/`measure`, `box()` offset-chain (H5) | `:47-84,224-225,235-253` |
| Prototype pane pointer wiring, `NEAR` (D7), `ptr` | `:615,940-944,1321` |
| `window.__gather2` debug hooks, `tick(dt, skipRender)` | `:1428` |
| The flat 2D shadow/caustic/floor/halo ellipses (the product's own stage draws these) | `:341-356,807-822` |
| The host's `stage()` implementation (replaced by `touch.ts`) | `index.html:118-203` |

---

## 11. Not pinned down

1. Light-theme frost (§3.7): the prototype is dark-only; verify by eye.
2. Backdrop blur inside the live creature's layer (H1): the sibling-container design is mine; verify in Chrome and Safari that the blur samples the page with the layer's `clip-path` and the group's opacity at 1.
3. Lineup: its own clock (`DOZE_MS` 30 s, `fidgetAt` 6 to 13 s, `NEAR` 260) against the ladder; where the glass light and reflection land there (no perch edge). Design says only "the lineup uses the same picker".
4. Which element is `card` for the skip chips and for a piece (design signature `card?`).
5. Whether the blur should scale with the body (D4): recommended, but not approved in those words.
6. Flight `T` constant `1100` with `d` in viewport px (Rule C): unpinned for very short throws (T floors at .5 s, as the design's 0.5 to 0.9 s allows).
