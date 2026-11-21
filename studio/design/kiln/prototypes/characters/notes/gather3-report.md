# Gather v3 report

File: `/home/festerduck/dev/chi/CodeCraftStarter/.superpowers/brainstorm/10763-1795291980/content/gather3.js` (v2 behaviour, timing, scenes, toggles and captions untouched; host page and bisque3.js not touched).

## Blue, not cyan

Everything derives from `api.heat` (no teal left in the file):
- Frosted glass: `MILK`, `RIM`, `SHADE` were `#e4f6f7 / #c2eef4 / #4d9fa4`. Now `MILK = white thinned 42% toward heat.glass[1]` (about `#a1c4ff`), `RIM = 50%` (about `#95bfff`), `SHADE = glass[1]` lightened 10% (about `#54 8c ff`). First try (10%/40%) read slate-grey, second (30%) still grey in the middle; 42% reads as cool blue frosted glass, mid-tone, never dark. Checked at 2x at rest.
- Face halo (the soft shadow behind the eye lines): `rgba(236,250,250,.7)` / `rgba(4,16,16,.6)` to `rgba(232,240,255,.7)` / `rgba(4,10,28,.6)`.
- Edge caustic `#bff3f7` to the RIM blue. Heat sparks that rise off the head: were `heat.spark` (`#5cc8ff`), which drifts teal when dimmed additively; now glow[0] mixed 30% toward spark (about `#4aa6ff`).
- Spark body and tails used the room token `--amber` (`#5cc8ff`, also teal when dim, seen in the trailing dots). Now `--tint` = glow[0] mixed 25% toward spark (about `#469dff`), set on `.g2-s, .g2-b`. Bead's cold gradient stop `R[4]` to `R[3]`.
- Left as is on purpose: Today's glass (`#1d1d21`, `#aab4c8`, the product's own), warm cream face ink, the mouth interior `#2a0a04`, black shadow, white sprites.
- The hot (thinking) fill follows the heat ramp (now blue): checked.

## Lights (one pooled `api.light` per glowing thing; z and power eased every frame, nothing pops, no per-frame allocation)

The host keeps every light it is given, so lights come from a pool (4 in a full run, nothing stuck after 70 s of Play everything). Colour is set once at acquisition: `heat.glow[0]` mixed 25% to spark. A landed bead's pool steps its colour through 6 precomputed blues toward `ramp[2]` as it cools (at most 5 `color()` calls per bead).
- Juggled sparks (one each, on the skip, high, tower, loose, back states): power 0.42 (ramps in with the spark's 160 ms fade-in). z: 54 to 78 in the air (higher = wider), 60 held or stacked, 12 to 70 on a skip hop (12 + 0.5 x distance to the bar it is going to, so it tightens as it lands), 12 to 78 when batted and falling (distance to the rail edge). Easing 9/s on z.
- A thrown spark or the ember, in flight: power 0.40 (spark) / 0.46 (ember), z = 14 + 0.5 x distance left to the target, clamped 14 to 78 (so a wide dim wash far out, a pool closing in). A thrown thought keeps the juggled spark's light (no hand-over pop). The ember's light ramps in from 0 over about 70 ms at the hand.
- Landed bead or ember: power = lp x (0.15 + 0.85 x temp) x fade, using the bead's own `temp = exp(-age/0.5)` and its fade; z = 14 + 14 x (1 - temp)^0.7, so tight (14) at contact, opening to about 28 as it cools; gone by about 2.3 s with the bead. Observed (shoot): z 16 at 0.2 s, p .34, then p .21 at .55 s, .14 at .9 s, .09 at 1.5 s, .01 at 2.2 s.
- Why contact z is 14, not 10: the host's pool at z 10 is about 10 px wide, which is hidden under the 19 px bead; at 14 closing to 28 the pool shows round the bead for the whole cooling.
- Today's timing: the landing vanishes as before and the light goes with it (power x (1 - burst), z 14). Hits still happen.
- Reduced motion: the bead fades in and out (v2's fade) and the light follows: p about .30 plateau, off by 2.25 s. Checked.
- The glass's own light (kept for good): power `0.1 + 0.7 x heat'^1.3` where heat' = (heat - .12)/.88 (.10 at rest, .8 hot; delight about .6); at the lower part of the body (55% from middle to bottom, so its pool sits on the edge it hovers over); z = 20 + max(GAP x .6, height of the body over its perch edge): about 41 to 49 at rest (follows the bob), 80 to 90 on a hop or glide (wide and dim), easing 6/s so a seat change (a trip) fades rather than jumps. Glow colour = glow[1].
- Not lit, on purpose: the three small embers shed by the ember on landing (3 px, 0.5 s), the heat sparks over its head. The glass and the bead lights cover them.

## Hits (`api.hit(x, y, vx, vy, mass)`, one per contact)

- Skip touches a rail bar: at the end of each hop, at the bar's centre, velocity = the end of its arc ((x1-x0)/dur, ((y1-y0)+4h)/dur), mass 0.8. The bar's blue highlight (`g2-lit`) is now a child of the bar, so it moves with it.
- Thought or ember lands on the piece: target point, velocity at contact (non-today: its vx and vy + g x T; today's timing: the head spring's velocity), mass 0.8 (spark) / 1.0 (ember).
- Bounce on the home edge (batted spark): point (x, rail top + 3), the velocity just before the bounce, mass 0.7, only if the downward speed > 60 px/s so the settling micro-bounces do not count.
- Arrival after a trip (move, think trip, shoot never moves): a soft press on the card it lands over, at (its x, card top + 4), mass 2.5, velocity = (0.25 x its x velocity, 0.5 x 0.35 x the glide's peak speed), i.e. mostly downward: the cushion of its hover, once per arrival, home and piece. Kept: on the piece it lands on the title bar and gives about 1.6 px down, 1.6% shrink, 1.4 deg twist, which reads as a cushion. The host's caps decide the size.
- Reduced motion: no hit calls where nothing flies or arrives.

## Other changes you may want to know about
- `box()` now measures the layout box (offset chain, as the host does) instead of `getBoundingClientRect`: with hits the cards move by transforms, and the perches, shadows and targets must not shift when `measure()` runs at a scene start.
- `window.__gather2` has `glows` (all lights, with z/p/x/y) and `glass` for checking.

## Host changes I would want (not made)
1. `light.color(c)` takes only a hex string and builds an array each call. Accepting an `[r, g, b]` array (or reusing the array) would allow a colour that cools every frame at no cost; I stay at 5 calls per bead.
2. The host has no way to release a light. Fine with pooling, but a light that is `off()` still sits in the `lights` array and in the per-frame `filter`; a `light.dispose()` would be cleaner.
3. The pool profile at z below about 14 hides under any bead of 19 px or more. If the contact pool should read as a tight bright spot, a broader skirt (say a faint second term out to 3z) would show it around a bead.
4. The tile and bar borders do not pick up the light, only the face and the card edge do. A pool over a tile edge looks slightly flat. Optional.

## What the screenshots showed
Checked headless at 2x with the scene frozen at the moments (script in the scratchpad: `g3check.js`, `g3snap.js`, `g3crop.js`; shots in `g3shots/`): approach (the wash grows on the piece as the ember comes over its corner), contact (tight pool plus the bead and the tile pushed), aftermath at 0.5 s (wide soft blue pool, cooling) and 1.5 s (a faint pool, going with the bead); the skip lights the rail card and the bar it touches and the bar gives; the glass's glow draws a blue streak along the rail's top edge and the piece's title bar when it hovers there; the thinking fill is blue; frosted rest is cool blue. Console: only the favicon 404. No browser left running.
