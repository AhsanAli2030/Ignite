# Bisque v3 report

File: `.superpowers/brainstorm/10763-1795291980/content/bisque3.js` (v2 plus lights and hits only; look, timing, scenes, toggles and captions unchanged). Host page and gather3.js untouched.

## Helpers
- `IZ(z) = (z/45)^2`. The host lights by `power * (45/z)^2`, so every light is set as `set(x, y, z, brightness * IZ(z))`: I reason in brightness at that z (1 = full).
- `LEAD = .07 s`: how far a shot's light runs ahead of the shot.
- Colours from `api.heat`: thoughts `heat.glow[0]` (#b09cfe), shot and ember `heat.spark` (#e3a5f9, hotter), knob `heatCol(.75)`, eyes `heatCol(.62)`. Colour is changed only on state change (`color()` on hot/cool), never per frame.

## Lights (one per glowing thing, created once at mount)
| Light | Where | z | Brightness |
|---|---|---|---|
| 3 thoughts + ember, any state before the shot (arrive, antenna, stack, held, orbit, stow, ember pop) | `stepLight(b)`, every frame | 62 | .22 x b.a x size spring (kS/100): ramps in as it appears, fades as it is stowed |
| Shot, in flight | same, state `shot` | 78 -> 14 | .22 -> .9 along (t'/T)^2 where t' = t + LEAD |
| Shot, muzzle | `fire()` sets `spk = .6` | | +.35 x spike, spike decays with tau .08 s |
| Landed (bead, mark, ring) | state `landed` | 12 -> 16 | (.25 + .65 c) x (1 - smooth((age-.9)/1.3)) x a: the bead's own heat c = exp(-age/.45) and fade, gone by 2.2 s |
| Landing impact | `spk = 1` on the landing frame | | +.35, falls away in about .25 s |
| Today's timing (burst) | state `burst` | 14 -> 24 | .9 x (1 - burst/100): goes with the burst |
| Knob (antenna) | `stepAntenna` at the knob's world position | 46 | .9 x lvl (lvl = blink / think breathing / pulse / seek): a flash per blink |
| Eyes | `stepAntenna`, at the face (follows look) | 56 | (.1 + .6 x face heat) x eye openness: faint at rest (~.15), up while thinking (~.4), dipped by a blink |
| Scan head | `stepScan` at (scan.x, bar centre) | 16 | .6 x scan.a: a small bright pool that rides along each bar |
| Marks (reduced motion only) | `stepMarks` | 16 | .55 x mark fade; no bead lands in reduced motion, so the mark is what is lit |

Brightness easing: rate 14/s generally, 45/s in flight, 40/s landed or burst, 22/s off. No per-frame allocations (lights created once; only scalars set per frame).

"Light before the shot": the light sits at the shot's own ballistic path at t + .07 s (about 57 px ahead at 820 px/s), clamped at the spot, with z falling from 78 to 14 and brightness rising on that same lead. Screenshots: the wash starts on the piece's left edge at launch, narrows as it comes, and a tight pool is already on the target when the spark is still 30-60 px away; the landing frame adds the spike.

## Hits (`api.hit(x, y, vx, vy, mass)`, DOM px, y down)
- Every shot landing (3 thoughts in think, the ember in shoot): in `stepBit` on the `shot -> landed/burst` transition, once per landing, at (tx, -ty) with the exact velocity just before it: (f.vx, -(f.vy - g T)). Mass 1.5. Also fires with Today's timing on.
- Arrival after a trip (move scene, both the perch and home): `arrive()`, once per arrival, at its foot (x, y + 6), velocity (0, clamp(peak x .22 + 80, 0, 500)), mass 2.5. Measured first-frame result: piece bar about 1.6 px, 2 deg, scale .98; card about .8 px; rail about 2.3 px. It reads as a soft cushion. Kept (first tuned .3 / 650, softened).
- Scan head over a rail bar: no hit. It reads as reading, not touching; the light is the contact. Add `api.hit(bar x, y, 400, 0, .3)` per bar in `scanAnswers()` if a tick is wanted.
- The antenna catch of a thought, the hand tapping the lid: on the character, not a card, so no hit.

Measured (host's new translate/scale/rotate): a shot on a tile: 1.6 px push, scale .981, 2 deg; the piece card .66 px. A tile saturates the host's caps at any mass above about .3 at this speed, so 1.2-1.6 is as crisp as the host allows; the card side is not capped and scales with mass.

## Checks
Headless, slow-motion clock (rAF time scaled .04-.2) with 16-80 ms per frame, contact sheets read: shoot (approach, contact, +.5 s, +1.5 s), think (arrivals, scan, stack, three-shot volley with overlapping pools), move (arrival hit values logged), Today's timing (pool bursts away with the bead), reduced motion (marks lit and faded, no hits, no errors). Console: only the favicon 404. No background processes left.

## Host changes I would want
None required. Optional: a cap or a `crisp` flag on `api.hit` for tiles, since the tile response saturates at any mass above about .3; the knock's feel is then set by the host's springs, not by mass.
