# Gather v4 report: left alone (emotes, drowsy, sleep, wake)

File: `/home/festerduck/dev/chi/CodeCraftStarter/.superpowers/brainstorm/10763-1795291980/content/gather4.js` (v3 kept whole; v4 is additive). Host and bisque4.js untouched.

## How it is built (so nothing pops)
- Two additive layers over the v3 driver: `XE` (what an emote asks of the body) and `XS` (what drowsy/asleep/waking ask). `applyX` eases both into the driver's frame, one follower per channel (rates 12 to 100 per s; 7 per s under reduced motion). An emote can be let go of at any moment: its output is scaled by a gain `EM.k` that falls to 0 in about .3 s (`emoteAbort`). Spin is the exception: it finishes its turn quickly (never unwinds).
- Channels: dx, dy (px), xsy (height fraction, volume kept: width = 1/sqrt, and the underside stays put by lifting `f.lift` by 1.04*syB0*xsy), yaw/pitch/roll, lift, heat, mouth, smile, open (multiplier), arc, lid, glassP (extra power of the glass's light), refl (power of a second light), dim (frosted glass dulls).
- Hands: a pose + weight (`inp.xh`, `inp.xw`) blended into the driver's own hand targets; from an emote or from the sleeper, whichever asks more.
- Face: eyes got a lid (a straight cut coming down, a lid line) and the open ellipse / happy arc / closed arc now cross-fade (a blink or lid never flips). Asleep, the lines dim with the glass.
- Shader (`FROST_FS`): `uDim` (dull cool blue: output thinned and leaned blue, never grey or dark) and a ripple (`uRipO/T/A`: a ring runs out over the glass bending the normals and brightening as it passes; used by peek, shiver, reflection, the spark's bounce off its head, and the glow dream).
- New small things: `fine()` spring (Kiln's settles within .05, too coarse for 0..1 values), `env`, `pulse`.
- Reduced motion: no emotes (the button says so in the caption), no drowsy: at 8 s of calm it fades (about .4 s) to the still asleep pose (arcs, dome, dull glass, tucked hands, no breath, no dreams); the pointer fades it back.
- Debug hooks on `window.__gather2`: `tick(dt, skipRender)` (the checks step frames by hand), `EM`, `Zs`, `lad`, `EMOTES`, etc.

## The emotes (fixed order of the Next emote button)
Each emote gets, at its start: dir +-1, size .82 to 1.18, speed .86 to 1.14 (scales its clock), kind (variant). Weights in brackets.
1. **Stretch** [2.2], 3 kinds: straight; leaning (roll .1, 5 px sideways); in two goes (a small .4 one, then the big one). A 5 % crouch, then a spring (response .36, damping .7) to 30 % taller * size (volume kept), up on tiptoe (lift .1), arms up in a V, eyes shut content, a small "aah" mouth, tremor at the top; the drop is an underdamped spring (response .34, damping .3): it goes below rest (a squash) and jiggles. 2.4 s (3.0 s in two goes).
2. **A spark to itself** [1.3], 3 kinds, real gravity (MAN.g = 1450 * Z px/s^2): a drop forms in the right hand (fade 200 ms), a wind-up, then legs of true ballistic arcs solved for apex and landing: kind 0: right hand to left hand (apex 88 px product), then up onto its head (the head dips: wobble, ripple, a bounce with apex 40), caught in the right hand, pocketed. Kind 1: hand to left hand, then down onto the rail edge (an `api.hit` mass .7 with its real velocity, a tight bright pool, the rail edge lit), bounced back into the left hand, pocketed. Kind 2: juggles it across, bounces it off its head, catches. Throwing hand gets a kick (spring), catching hand a dip, a nod and (first catch) a flash of glow. The spark has its own `api.light` from the pool (z = 16 + .45 * its height over the rail, 14 to 78; power .42, ramps in over 160 ms; retired with a fade when pocketed). Eyes follow it. 3.2 to 3.6 s.
3. **Peek** [2.5], pointer-aware, 3 kinds: lean toward the pointer (or to a random side with no pointer): roll .17, yaw .38, dx 15 px, lift .1, eyes 22 % wider, a hand on that side lifts, a ripple from that side (.75) at .26 s, a small "oh" mouth, back with a smile. Kind 1 ducks first and rises over the edge (more lift); kind 2 looks twice (lean 1, back to .25, lean 1.1). Eyes follow the live pointer. 2.5 to 2.9 s.
4. **Shiver** [2.5], 2 kinds: a ripple from the top runs down (strength 1; a second at .62 s in kind 1), a tremor (roll 13 Hz, dx 17 Hz, height 19 Hz) decaying, hands pulled in and trembling, eyes narrowed a little, a frown, and one flicker of the glow: a dim (-.09) then a quick +.4 with the glass light. 2.0 s.
5. **Spin** [1.1], 3 kinds (one turn, or a double): counter-rotation wind-up, a hop (`drv.hop(3.4)`), yaw on an underdamped spring (response .8 s / speed, damping .55: overshoots and wobbles back), arms flung out (spread 1.5 to 1.8) and turned back by lag = .055 * angular velocity so they trail, a lean into the turn, happy arcs, a wide smile, glow +.3. At the end a whole turn is the same pose, so yaw is reset to 0 (and its follower) with nothing to see. 2.2 to 3 s.
6. **Hum** [1.8], 3 kinds: six beats .45 s apart (local clock): 3-beat accents [2,1,1,2,1,1], 4-beat [2,1,1.4,1,2,1], off-beat nods [1,2,1,2,1,2]. Each beat: a squash kick (wobble -3 * accent), a dip (dy 5 px), a glow pulse (heat .24 and glass light .3, quick attack, 170 ms decay). Roll sway one cycle per two beats, hands alternate rising, eyes shut content (kind 1: happy arcs), a small humming mouth. About 3.6 s. No notes, no bubbles.
7. **Reflection** [1.6], 3 kinds: eyes drop to the rail, it leans down (pitch .5, 9 px, lift -.05), a second light (`reflL`, at the rail edge under it, z 17, power up to .85 with a small shimmer) plus the glass light +.18 and a soft ellipse on the edge: the rail visibly lights. It smiles (arcs), a small delighted bounce and a ripple from underneath at 1 s. Kind 0 one hand points at it; kinds 1 and 2 cup both hands (kind 1 double-takes: pulls back to .12, leans again; kind 2 sways). 3.3 to 3.7 s.

## The picker
By weight (above: small ones 2.2 to 2.5, medium 1.6 to 1.8, big 1.1 to 1.3). Never the one just done, never one of the last floor(7/2) = 3 picks. A pointer near (< 420 px) and moving (< .7 s ago) brings the peek, unless a peek was one of the last 2 picks. The button goes through the set in order, ignoring the picker; pressing while one plays lets it go first (about .3 s; a spin finishes its turn, about .5 s).

## The ladder (scene `alone`), prototype clock (measured by a stepped run)
- 0 to about 3 s calm (breathing, blinks, a glance or a small hop every 2.2 to 3.6 s, a look at the pointer when it moves).
- Emotes: the first at 2.8 to 3.6 s; 3 or 4 of them; 4 to 5.5 s apart for 4 (observed starts at 3.2, 8.3, 14.0, ...), 5 to 7 s apart for 3.
- Drowsy at about 20.5 s (after any running emote ends): half-lidded, a slow blink at .6 s then every 3 to 4 s, the yawn at about 1.3 s (mouth to 1.1 over .8 s, body stretches tall then sinks, a hand rises to the mouth, eyes squeezed), a nod-off at 3.5 s (forward and down slowly, a jerk back with wide eyes), glow dims, glass sags 6 %, hands lower. 5 s long. A pointer move near (< 230 px) brings it back with a small embarrassed start (a hop, eyes wide, hands up, a flash of warmth, a look at the pointer, then a sheepish glance away; 1.9 s).
- Asleep at about 25.5 s: melts into a dome over about 1.25 s (spring response 1.25 s, damping .55: a little plop), height -20 % (width follows, volume kept), sunk toward the rail, eyes closed as arcs, hands tucked, frost dull cool blue, breath 4.5 s (+-5 %: height +-2.5 %, glow +-.04). It stays until woken. Dreams: the first 2.8 to 4 s after, then every 6 to 10 s, never the same kind twice running: a soft glow pulse with a ripple, a twitch (roll, jiggle, a hand kick, twice), a murmur of light (two small flickers, a tiny mouth). No Zzz, no bubbles.
- Wake from sleep (pointer): the dome springs back underdamped (response .5, damping .4: it overshoots about 6 % taller), a shudder (roll 11 Hz decaying), the glow flares, eyes open at .5 to .8 s, two blinks, a look at the pointer, a smile; 2.5 s. When a button or another scene wakes it: the same without the look, 1.75 s. Choosing another scene or Next emote wakes it first, then goes on. Choosing "Left alone" again restarts the ladder (waking first if needed).
- A pointer moving near (not far) while awake pushes the drowsy time back to 20.5 s from then (company), and the emotes carry on.
- Under "Play everything": calm, 3 or 4 emotes, drowsy at 20.5, asleep at 25.5, one or two dreams, woken by the next scene at 36 s.

## Product clock I would use (not built)
- Calm until about 20 s of no activity; emotes every 12 to 25 s, jittered, same picker (about 4 by 90 s).
- Drowsy at about 90 s: the same events stretched: slow blinks every 3 to 5 s, the yawn at about +6 s (a second at about +18 s), the nod-off at about +25 s; asleep at about 2 min.
- Dreams every 6 to 10 s as built (it matches the product's pace). Any pointer movement near it (or any activity in Studio) wakes it; the wake-up is the same.

## Decided myself
- Added the lid, the cross-faded eye shapes, the ripple and dim in the shader: needed for drowsy, sleep and peek.
- Pointer counts as activity only near the character (< 230 px); a far pointer only draws a look (for 1.5 s).
- The Next emote button, pressed from another scene, switches to `alone` in a manual mode: the ladder is frozen (no auto emotes, no drowsy) until "Left alone" is pressed again.
- Spin cannot be unwound: letting go of it means finishing the turn (about .5 s).
- A scene change waits for a running emote to end (at most about .5 s after letting go) before the next scene starts.
- In reduced motion the sleep comes at 8 s, not 25 s (nothing else to show there).
- Wake-ups from a scene or a button skip the look at the pointer and are shorter (1.75 s, 1.9 s from drowsy).

## Checks run (Playwright, headless, stepped frame by frame, plus real time)
- Contact sheets of every emote and variant (stretch, spark kinds 0 and 1, peek, shiver, spin kind 2, hum, reflect kind 1), the drowsy sequence, asleep (12 s), the wake from sleep, the startle from drowsy; 2x close-ups of peek, shiver ripple, the spark skimming the rail, reflection, stretch.
- A stepped 70 s run of the ladder logs the times above; flows: asleep then another scene (wakes first, then rest), Next emote from rest (stretch, spark, peek, shiver, spin, hum, reflect, stretch), Next emote while asleep, a spin interrupted by a scene change (no unwinding), "Left alone" twice, far pointer look.
- Real-time runs through rest, think, move, shoot, alone (forced ahead to drowsy, asleep) and a real mouse move waking it; reduced motion too (still asleep pose, fade back). Today's glass with all emotes and sleep: no errors.
- Console: only the favicon 404.

## Concerns
- The frosted glass in "Today's glass" mode does not dim when asleep (its shader is the old opaque ball; it still takes the dome, the arcs and the dim of the face).
- The yawn's hand to the mouth is a guess at a pose; it reads as a hand near the mouth, not a full cover.
- Spin's trailing hands and the hum's bob are best judged moving, not in stills.
- Headless runs slowly, so timing was judged by stepping at 1/60 s, not by watching at 60 fps. No allocation in the frame loop except the spark's transform string (the same as v3's sparks).

## Host changes I would want
None needed. (Optional: `api.extra` buttons currently toggle aria-pressed on every press; for a plain action button like Next emote it should not.)
