# Gather and Bisque, enhanced: design

Status: approved, 2026-11-22. The person, on prototype v4 and this document: "i love these continue and make sure that
we have parallelize the work as much as possible and we do not cut corners or be lazy we must do the most perfect work
for this".

Built and merged, 2026-11-22:
- Built on branch `abdulrehman/2026-11-22-gather-bisque` and merged into the studio branch
  (`abdulrehman/2026-11-05-studio-redesign`) at b99b2397. The real Studio runs it from the same day.
- Every decision made while building, with what each costs if wrong: `docs/superpowers/plans/2026-11-22-gather-and-bisque/rulings.md`.
  The parts of this document changed at build are marked "amended at build, 2026-11-22".
- Runs on the final code:
  - creature: 65 of 65, two of them on a rerun;
  - desktop: 1069 of 1072. Two passed when run alone. The third (plan zoom, reduced motion) fails the same way before this work;
  - motion: 197 of 198. The one miss (the Simple/Technical crossfade) fails the same way before this work.

Prototype (the motion reference for every number below): `studio/design/kiln/prototypes/characters/`.
The UI Contract (§11) is the approved prototype's values. The prototype is the contract wherever §11 is silent.

## 1. What the person asked, and why

On 2026-11-20 the person asked for the following (their words):

> "we need to work on the characters animations and looks. we will only show 2 characters, gather and bisque and remove
> the clinker and hide cinder. for the gather and bisque we will make them unique in every way with respect to the
> abilites they have. For example how the balls when something is thinking should be according to the characteristics
> as i feel the current is specific to Gather only and feels awkward for the bisque. we will add move animations to each
> characters to make them more unique and also make the actions stay longer on the screen such as when it shoots the
> ball on the canvas it immediatley vanishes the effect we should make things slower but not laggy feeling but according
> to the proper physics. Also Gather is not properly handled transparent as when it is doing nothing it goes black or
> dark when it should be frosted glass like feelling not something black."

The first prototype redesigned both characters: Gather blew glass bubbles, and Bisque became a jar. The person rejected
it:

> "I do not like the gather blowing bubbles instead the existing balls and its jiggly physics was good and liked ... we
> did not mean to redo the existing instead we want to be enhanced ... the bisque should be like an android robot not
> a simple jar it was good before with hands like things and feels playful"

For Bisque they chose to keep the body as it is and make it act like a little robot. After seeing the second prototype
(2026-11-22) they wrote:

> "i like these and also make the gather blueish not cyan and we need to make sure that the elements they shot at or
> touch are properly illuminated and there is a proper motion for that"

Later the same day, while v3 was being reviewed:

> "we would also want to add more animated emotes to the chars such as if there is not activity then it sleeps or
> something like this and some other good ones also. we do not want it feel very repetitive."

**Why.** They like the two characters as they are. They want each one to feel like itself in everything it does, and
today Bisque borrows Gather's play. They want what the characters do to stay on screen long enough to be seen, moving
by real physics. And they want Gather's idle look fixed, because today it reads as a dark ball.

## 2. Goals, non-goals, anti-goals

**Goals**
- Two characters in the picker: Gather and Bisque.
- Clinker is gone from the product.
- Cinder is hidden from the picker. It stays as the fallback where 3D cannot be drawn.
- Gather keeps its body, its juggling and its jiggle. Changes for Gather:
  - it turns blue;
  - at rest it is frosted glass, never dark;
  - things in flight follow true gravity;
  - landings stay and settle for 1.5 to 2.5 s.
- Bisque keeps its body and its floating hands, and acts like a little android:
  - its hands move crisply, like small motors;
  - its lid works as a head that turns and opens like a hatch;
  - its knob is an antenna light that blinks for each thought;
  - its thoughts sit in neat orbits and are fired in straight, precise shots.
- Everything a character throws or touches lights the element it nears, and moves the element it hits, by physics.
- Each character has its own move animation for a trip.
- Left alone, each character does its own little things (emotes), never in a loop the eye can learn. It grows
  drowsy, falls asleep in its own way and wakes in its own way.

**Non-goals**
- New characters or new bodies.
- Sound.
- Cinder's pixel art.
- A change to what the play means. The sparks are still Studio's thoughts, and nothing claims progress.

**Anti-goals** (any of these makes the work a failure, even if it runs)
- Redoing a character instead of enhancing it. The person rejected bubbles and a jar.
- Slow motion that feels laggy.
- Anything that pops in or out.
- Effects that vanish before they can be seen.
- Bisque still juggling like Gather.
- Touching the real Studio without the person's word.

## 3. Approaches

1. **Redo each character from its material.** Built as v1. The person rejected it.
2. **Enhance today's behaviour.** Each character gets its own play style on the same play, plus one shared layer that
   lights and moves what is thrown at or touched. This is the chosen approach (prototype v2, then v3).
3. **Retune numbers only** (`MANNER` in `play.ts`). Cheapest, but Bisque would still juggle Gather's way, which is the
   complaint.

**For Bisque**, the person chose to keep the body exactly and make it act like a robot. A new robot body was the
other option.

**For light and touch** in the product, three ways were considered:

| Way | Verdict |
|---|---|
| (a) One fixed layer over the page, with a lit patch per target element and the hit drawn with the element's own `translate`, `rotate` and `scale` properties | **Chosen.** It never adds nodes inside React's DOM, and it composes with any transform the element already has (map pieces are placed by transform). |
| (b) Overlay children injected into each target | The prototype does this, because its mock elements are static. In the product, React can remove the injected nodes or trip over them. |
| (c) Light drawn in the creature's WebGL canvas | It cannot light DOM under it convincingly, and the sparks are DOM, not WebGL. |

## 4. The design

### 4.1 The cast

- The picker on `/characters` shows Gather and Bisque.
- Where 3D cannot be drawn, it shows Cinder alone, as today (`characters-view.tsx`, `drawn === 'no'`).
- **Clinker is removed everywhere.** That covers:
  - its body: `clinker()` in `creature/bodies.ts`, and `'clinker'` in `CreatureName` (`creature/body.ts`);
  - its palette: the `clinker` token blocks in `studio/design/screens/kiln/tokens.css` (and so `kiln.css` through
    `bun run kiln:sync`), `HEAT.clinker`, and `'clinker'` in `Palette`;
  - its manner in `manner.ts`, its `MANNER` entry in `play.ts`, and the `shard` spark shape in `play.css`;
  - its entries in `CAST` and the lineup, and its mentions in `characters-view.tsx`, `floating.ts`,
    `creature/README.md`, the playground and the wait lab;
  - the tests that name it.
- **Saved choices.**
  - A stored `studio-character` of `clinker` or `cinder` reads as Gather.
  - The older `studio-body = 'cinder'` still means Cinder: no creature on any page. Tests and the no-WebGL case rely on
    it.
  - `PALETTE_INIT` (the head script) reads the same way. It is built from the same constants, so the two cannot drift.
- `Character` keeps `cinder`, as the fallback the page can be in. What the picker offers is a separate list.
- **Cinder stays exactly as today.** That covers its play, its sparks and the ember when the character is Cinder: no
  new flights, landings, lights or hits. The no-WebGL path does not change.
- **How far the Clinker sweep goes:** live code, tokens, tests and `studio/design/kiln/README.md`. Earlier specs,
  design screens (`studio/design/screens/…`) and older prototypes (`creature.html`) stay as written, as history.

### 4.2 Gather is blue

- Gather's palette takes Clinker's values exactly, in both themes and its canvas heat:
  - room tokens: dark and light blocks;
  - `HEAT`: ramp `#0f2a5c #1846a8 #2468ec #3f8fff #5cc8ff #e6f6ff`, glow `#3f8fff #2b7fff`, spark `#5cc8ff`,
    bounce `#4c8fff`, glass `#08183a #2b7fff #5cc8ff #e6f6ff`.
- **Why these values:** the palette spec makes every room from Clinker's approved room, at the palette's own hue.
  Gather's hue becomes Clinker's blue, and Clinker leaves. The values are already contrast-checked.
- Today's glass shader has no teal of its own (`#1d1d21`, `#aab4c8`, the heat ramp), so the heat-driven parts turn
  blue with the palette. The new frost (§4.3) is blue, derived from the heat.
- Tests and goldens that expect aqua in Gather's room change to blue.

### 4.3 Gather at rest: frosted glass

**Cause today:** Gather's glass shader (`GLASS_FS` in `creature/bodies.ts`) mixes from `uGlass #1d1d21` and writes
alpha 1. At low heat, the body is an opaque near-black ball.

**The fix**, as in the prototype:
- At rest the glass is frosted: cool blue-white, lit by the room, and translucent, so what is behind shows through
  softly.
- The hot fill while it works is today's, along the heat ramp (now blue). While working it fills blue, as today it
  fills aqua.
- **How the frost is drawn**, as in the prototype (`gather.js`, around lines 83 and 173):
  - the glass shader's frosted state;
  - its "face rule";
  - a DOM layer with `backdrop-filter: blur(5px) saturate(1.2)` behind the body, shaped like it (an elliptical
    radius), and moved and squashed with it every frame.
- The blur layer is what makes the frost read. It goes wherever Gather is drawn: the live creature on every page and
  the picker's lineup.
- The camera stays the product's own.

### 4.4 Gather's motion

Today's play stays as it is:
- the four tricks (skip, high, tower, trip);
- the hands raised to juggle;
- the squash and jiggle (`drive.ts`);
- the glide of a trip (`live.ts`).

What changes:
- **Flights.** Whatever is in the air is a projectile under true gravity (`MANNER.gather.g`). It spins, and a bounce
  loses energy. A spring is used only where today's code has one: the catch, and the pull onto a target.
- **Landings.** What lands leaves a bead. The bead spreads, settles and cools from hot to the glass colour, and is
  gone by about 2.3 s. Today the burst is gone in about 0.2 s. This holds for sparks on a piece and for the ember on a
  note's pin.
- **A landing follows its target while it lingers.** It keeps reading `to()` every frame, so it scrolls and pans with
  the page. If the target leaves the page, the landing fades out over 0.3 s where it last was. This holds for both
  characters.

### 4.5 Bisque, a little android

The body and its floating hands are unchanged (`bisque()`, `floating.ts`, `MANNERS.bisque`). What it does now:

- **Hands.** They move like small motors: crisp starts, a firm stop and a tiny settle. They do not drift.
- **The lid as a head.** It turns toward what Bisque attends to, and opens like a hatch to let a thought in or out.
  The dome is smooth, so a pure turn would not show. The prototype tips the lid toward where it looks instead.
- **The knob as an antenna light.** It blinks once for each thought that arrives. As in the approved prototype, the
  knob has an emissive lens, lit by the antenna's level. At level 0 it is today's knob.
- **Thinking.**
  - Each thought is set by a hand onto its own tilted orbit ring, phase-locked with the others.
  - While waiting, it scans the earlier answers in order, and each one lights as it is read.
  - It stacks its thoughts dead still, and corrects any wobble with a quick twitch, like a servo.
- **Studio starts writing.** It fires the thoughts in straight, fast shots (about 820 px/s, with recoil). Each leaves
  a ring and a lock-on bracket that fade over about 2.2 s.
- **A trip.** The lid turns toward where it is going first. Then it moves crisply and lands with one small overshoot.
- **Every moment of today's play, in Bisque's manner.** The prototype shows orbits, the scan, the stack, the shots and
  the trip. The rest is my reading:

  | Today (`play.ts`) | Bisque |
  |---|---|
  | holding its sparks | each thought on its own tilted orbit ring |
  | skip | the scan: it reads the earlier answers in order, and each lights |
  | high | a probe: one thought shot straight up on a vertical line and caught by a hand at the same point |
  | tower | the still stack, with a servo twitch for any wobble |
  | trip | its trip, as above |
  | the pointer bats a spark | the thought falls under gravity; a hand snaps out and sets it back on its ring |
  | playing low once the next question is chosen (`roof`) | the rings shrink and sit low |
  | pocketing when the question arrives | each thought goes in through the hatch |
  | the glad ring at the end of a long wait | the rings spin once together, with a double blink of the antenna |

  The escalation order and its timing are today's, set by `MANNER.bisque.pace`.
- **Where it shows.** The lid, hatch, antenna blink and motor hands belong to the body and its manner, so they show
  wherever Bisque is drawn, the picker's lineup included. The orbits, scan, stack and shots belong to the play, so
  they show only where the play runs.

### 4.6 Light and touch (both characters)

A small DOM-only module, `studio/web/src/lib/studio/touch.ts`, with no React. It is used by `thread/play.ts`,
`workspace/ember.ts` and the creature's perch. The prototype's `stage()` in its host page is the reference.

**`light(color)` returns `{ set(x, y, z, power), off() }`.**
- This is a glowing thing at viewport point (x, y), z px in front of the page.
- It lights the elements it is told can be lit: the throw's target, the answers a skip touches, and the perch.
- It works as a point light on a flat face:
  - brightness is `power * (45 / z)^2`, clamped to 1;
  - it falls off as `(1 + (d / z)^2)^-1.5` with distance d along the face.
- So a light far in front makes a wide, dim wash, and a light about to land makes a small, bright pool.
- The element's edge catches more light than its face (face peak .6, rim peak 1).
- Drawing:
  - One fixed layer over the page (pointer-events none, just under the sparks). *(Amended at build, 2026-11-22: under the creature instead, at z 28; see §11.3.)*
  - It holds a patch per lit element. Each patch is placed on the element's rect every frame while lit, and copies its
    border radius.
  - Each patch has a face gradient and a rim gradient (a 1.5 px masked ring), blended with `screen` in the dark theme.
- Every glowing object has one light:
  - a spark, a thought or a shot: z 50 to 80 in flight, down to about 14 to 18 at contact, opening to about 30 as the
    landing cools. Below about 14 the pool hides under the bead or mark;
  - Bisque's shot: its light runs 0.07 s ahead of it, so the pool is on the target before the shot arrives;
  - a landing: its power follows that landing's heat and fade;
  - the character's own glow: Gather by heat (about .1 to .15 at rest, up to about .8 hot); Bisque's knob blink and
    eyes as small flashes.

**`hit(el, x, y, vx, vy, mass, card?)`.**
- An impulse at (x, y) by something of `mass` (1 = one spark) moving at (vx, vy) px/s.
- Momentum: the element takes `m v / (m + M)`, with M from its size (`sqrt(w * h) / 40`, at least .6). Larger
  elements move less.
- What the element does:
  - it is pushed along the motion (`translate`): `.3` of that velocity, up to 5 px for a card, 3 px for a small part;
  - it is pressed (`scale`): `1.3` of that speed as depth, at most 1.4 % smaller for a card, 3.6 % for a small part;
  - it twists about its centre by torque, r × v (`rotate`): `.35` of it, up to 1.2° for a card, 4° for a small part.
- Each limit is soft (`amp * tanh(v / amp)` on the starting velocity). A harder hit always gives more, and never more
  than the limit. With hard clamps, every hit reached the limit, and Bisque's knock looked like Gather's.
- Each of these is a Kiln spring back to rest (response .42, damping .55 for a card; response .3, damping .5 for a
  small part).
- If `card` is given, 35 % goes on to it.
- It uses the CSS `translate`, `rotate` and `scale` properties, never `transform`.
- Masses: a Gather spark .6 to 1 (soft glass that gives gently); a Bisque shot 1.2 to 1.6 (a dense, crisp knock); a
  character arriving on its perch 2 to 3 (the cushion of its hover).
- A thing resting on an element hits it once per contact, not every frame.

**Where it applies in the product:**

| Moment | What is lit and hit |
|---|---|
| A skip | Each earlier answer as it is touched. This extends today's `data-touch`, which only lights for 420 ms. |
| A spark thrown when Studio starts writing | Its piece, `targetOf(m)` in `brief-view.tsx`: a map piece or a brief section. |
| The ember | The note's pin it lands on (`use-pointing.ts`). The app draws that pin inside the preview iframe, after the ember lands. Over the frame, at the pin's point, Studio draws the light and the lingering landing. There is no hit there, because Studio has no element to move; the pin's own entrance is its motion. |
| A trip, and its arrival | The piece visited and the perch arrived on. |
| The character's own glow | Its perch, on every page where the character lives, as in the prototype: faint at rest, brighter with heat. |

**Edge cases:**
- **Reduced motion:** no hits. Nothing is thrown under reduced motion, so there is no light from throws either.
- **Previews inside an iframe:** the layer is over the frame, so the light shows. Nothing inside the frame is moved.

### 4.7 Move animations

Each character has its own trip:
- **Gather:** today's glide, with its squash and jiggle, and truer arcs on its hops.
- **Bisque:** the head turns first, then a crisp, motor-like move, then one small overshoot on arrival.

The arrival presses its perch softly (§4.6).

### 4.8 Left alone: emotes, drowsy, asleep, waking

**Today**, every character does the same two fidgets when idle: a hop or a glance every 6 to 13 s (in the lineup). It
also does the same doze after 25 s (`dozeAfter`, the `asleep` mood in `drive.ts`), and a pointer move wakes it with a
startle. That stays the frame. Each character fills it in its own way.

**The ladder** (product clock; the prototype's scene "Left alone" compresses it into about 30 s):

| After this long with no activity | What happens |
|---|---|
| 0 to 20 s | Today's calm idle: breathing, blinks, glances, a look at the pointer. |
| 20 s | Emotes start: one at a time, 12 to 25 s apart, jittered. |
| 90 s | Drowsy: its own yawn, sag and slow blinks. |
| 2 min | Asleep: its own sleep, with a small dream moment every 6 to 10 s. |

- "Activity" means today's wake signals in `live.ts`: pointer, keys, scroll, Studio's own events.
- A wake signal brings it back from drowsy with a small start, and from asleep with its own wake-up.
- `dozeAfter` moves from 25 s to 2 min, because drowsy now comes first.

**Never repetitive:**
- One picker per character. It picks by weight; it never picks the same emote twice running, nor one used in the last
  `floor(n/2)` picks. Big emotes are rarer.
- Each emote has 2 or 3 variants, or about ±20% in size, speed and direction.
- Intervals are jittered.
- A pointer near and moving makes the pointer-aware emote (Gather's peek, Bisque's wave) win.

**Gather's emotes:**
- **Stretch:** tall, a beat, a jiggle back.
- **A spark to itself:** tossed, caught, bounced off its head, lighting the rail.
- **Peek:** at the pointer.
- **Shiver:** a ripple and a flicker.
- **Spin.**
- **Hum:** a bob to a rhythm.
- **Reflection:** it looks at its own glow on the rail.

Its drowsy, sleep and wake:
- **Drowsy:** the glow dims, the glass sags, one big yawn.
- **Asleep:** melted into a low soft dome, dull cool blue, deep breathing about 4.5 s per breath, a dream glow now and
  then. No text and no bubbles.
- **Wake:** a jiggle shudder, an overshoot back to shape, two blinks.

**Bisque's emotes:**
- **Self-check:** a servo test of each hand.
- **Radar sweep:** the lid sweeps like a scanner.
- **Polish:** it polishes its dome, and a glint runs across it.
- **Tidy:** it nudges a bar straight, with a `hit`.
- **Dance:** four crisp beats.
- **Wave:** at the pointer.
- **Recalibrate:** a glitch, then a precise snap to level.

Its drowsy, sleep and wake:
- **Drowsy ("low battery"):** the antenna dims, the hands lower in steps, a power-down yawn of the hatch.
- **Asleep ("standby"):** the lid closed, the eyes a thin line, the hands docked, the antenna breathing like a standby
  LED about every 3 s.
- **Wake ("boot"):** three blinks, the eyes scan open, the hands unfold with click-stops, a look around.

**Where it lives.** The ladder and the picker go in `live.ts`, and the lineup uses the same picker. Each character's
emotes belong to its body and manner (`drive.ts` poses, `manner.ts`, `floating.ts`), so they show wherever it is
drawn. Emotes that throw a spark or nudge an element use `touch.ts`.

**Reduced motion:** no emotes. Asleep is the still `asleep` pose. Mood changes use a short fade.

### 4.9 Timing rule

- **Anticipation:** 120 to 250 ms.
- **Flights:** 0.5 to 0.9 s. Bisque's straight shots take about 0.3 s, fast by design; one number sets them.
- **Aftermath:** 1.5 to 2.5 s.
- Springs and gravity only, never tweens.
- Everything that appears grows from a point or ramps in. Everything that goes cools or fades.

## 5. Where it changes

**`studio/web/src/creature/`**
- `bodies.ts`: Gather's glass (frost, blue); Clinker's body removed; handles Bisque needs for lid, knob and eyes.
- `body.ts`: `CreatureName`; any `BodyFrame` fields Bisque's lid, hatch and blink need.
- `floating.ts`: Bisque's motor-like hands, as a manner value, not a fork.
- `live.ts` and `drive.ts`: per-character trips.
- `README.md`.

**`studio/web/src/components/studio/`**
- `thread/play.ts` and `play.css`: per-character play styles (Gather's juggle, Bisque's orbits, scan, still stack and
  straight shots); true-gravity flights; lingering landings; light and touch calls.
- `workspace/ember.ts`: the lingering landing, light and touch.
- `characters/`: `cast.ts`, `manner.ts`, `lineup.ts`, `characters-view.tsx` and `characters.css`, for two characters.

**`studio/web/src/lib/studio/`**
- `palette.ts`, `character.ts` and `heat.ts`: the cast and Gather's blue.
- New: `touch.ts`.

**Elsewhere**
- `studio/design/screens/kiln/tokens.css`, then `bun run kiln:sync` (never hand-edit `kiln.css`).
- `app/(studio)/dev/creature/playground.tsx` and `app/(studio)/dev/interview/wait-lab.tsx`.
- e2e: `characters.creature.spec.ts`, `palettes*.spec.ts` and `shots/palettes.spec.ts`, plus their goldens.

## 6. The creature's code

An earlier rule said not to edit `studio/web/src/creature/`, to keep the live-creature branch easy to merge. That
branch is now fully merged into the studio branch: it was 0 commits ahead on 2026-11-22. This work therefore edits
`creature/` directly. If work on the live-creature branch starts again, it branches from the studio branch.

The voice work (branch `abdulrehman/2026-11-22-voice`, a design only so far) will also touch the creature: the mouth
and `live.ts`. Whichever of the two lands second rebases onto the other.

## 7. Checks

- The existing e2e suites pass after they are updated for two characters and a blue Gather.
- `touch.ts` gets one small test of its maths: falloff, momentum share and the caps. `creature/emote.ts` gets one small
  test of the picker and the ladder, because "never repetitive" is the person's requirement and it is pure logic.
  Nothing else gets new unit tests (the project's rule).
- Seen side by side with the prototype in a real browser, on:
  - the interview wait (skip, high, tower, trip, the throw);
  - the workspace (the ember on a note's pin);
  - the characters page;
  - Home.
- Both themes, and reduced motion.
- The real Studio is updated only on the person's word.

## 8. Calls I made (the person can overrule)

- Gather's blue is Clinker's exact palette, for the reasons in §4.2.
- A saved Clinker or Cinder choice reads as Gather. `studio-body = 'cinder'` still means Cinder.
- A hit moves the element in the plane (push, press, twist), not as a 3D tilt. A tilt needs `perspective` on the
  element's parent, which would change how fixed-position children inside it behave.
- In the light theme, `screen` cannot brighten white. There the patch blends normally at about half strength, as a
  tinted glow. To be confirmed by eye.
- Bisque's lid shows its turn as a tip toward where it looks. Its knob keeps the prototype's emissive lens (it was
  approved as seen).
- This work edits `creature/` (§6).
- Each character's set of emotes, its drowsiness, sleep and wake-up are my reading of the character (§4.8). The ladder
  is also mine: emotes from 20 s, drowsy at 90 s, asleep at 2 min, where today it dozes at 25 s.
- Bisque's moments of today's play that the prototype does not show (probe, bat, low, pocket, glad ring) are my reading
  (§4.5).
- When the ember lands on an app's pin inside the preview, there is light and a landing over the frame, but no hit
  (§4.6).
- Gather's frost includes a tracked backdrop-blur layer, as in the prototype (§4.3).
- The prototype is kept in the repo at `studio/design/kiln/prototypes/characters/`, next to `creature.html`.

## 9. Order of work

1. The cast and Gather's blue: palette, tokens, Clinker removed, saved choices.
2. Gather's frost.
3. The two play styles: Gather's truer flights and lingering landings; Bisque's manner.
4. `touch.ts` and its uses.
5. Left alone: the ladder, the picker, each character's emotes, drowsy, asleep and wake.
6. Tests and goldens.

Each step leaves Studio working.

## 10. Left to the builder

- The exact numbers. They come from the prototype files: `gather.js`, `bisque.js` and `stage()` in its host page.
- How `play.ts` holds the two styles. They might be style objects chosen by character, or two modules behind the same
  `createPlay`.
- Where Bisque's orbit rings are drawn. They should go in the play's DOM layer with the sparks (for example SVG
  ellipses), not in the body.
  *(Amended at build, 2026-11-22: built as SVG in two layers, back at z 29 and front at z 70, see §11.6.)*
- How each view tells `touch.ts` which elements can be lit.

## 11. UI Contract

The approved prototype is `studio/design/kiln/prototypes/characters/` (v4): `index.html` (the host, with the shared
light and touch in `stage()`), `gather.js` and `bisque.js`. The builders' reports and briefs are in its `notes/`
folder. This section pins the values. Where it is silent, the prototype's behaviour is the contract.

**Not for the product:** the comparison toggles ("Today's glass", "Today's timing"), "Next emote", the scene buttons,
the captions and `window.__stages`. They exist so the person could compare and step through.

**The character contracts.** Each character's values are in its own file next to this document:
- [`contract-gather.md`](2026-11-22-gather-and-bisque/contract-gather.md)
- [`contract-bisque.md`](2026-11-22-gather-and-bisque/contract-bisque.md)

Every row gives the value, its prototype line and where it lands in the product. Their section 0 says how each value
converts. The prototype enlarged only the body. Page things (the cards, light heights, distances, Bisque's shot speed)
are real page px and carry over unchanged. Body things convert to world units or product px, as each file says.
Where a contract and this document disagree, the rulings in §11.6 decide.

### 11.1 The cast

| What | Value |
|---|---|
| Picker shows | `['gather', 'bisque']`, in that order. Where 3D cannot be drawn: Cinder alone (today's behaviour). |
| `Character` | `'gather' \| 'bisque' \| 'cinder'` |
| `Palette` | `'kiln' \| 'gather' \| 'bisque'` |
| `CreatureName` | `'bisque' \| 'gather'` |
| `localStorage['studio-character']` of `clinker` or `cinder` | reads as `gather` (in `readCharacter` and in `PALETTE_INIT`) |
| `localStorage['studio-body'] === 'cinder'` | still Cinder, when no `studio-character` names a 3D character (today's rule) |
| `DEFAULT_CHARACTER` | `gather` (unchanged) |

### 11.2 Gather's palette

- Dark and light: the token values of today's `[data-palette="clinker"]` blocks in
  `studio/design/screens/kiln/tokens.css`, moved verbatim to the `gather` blocks. Then the `clinker` blocks are
  deleted, and `bun run kiln:sync` is run.
- Canvas heat: `HEAT.gather` = today's `HEAT.clinker`, as listed in §4.2.

### 11.3 Light (shared, `lib/studio/touch.ts`)

| What | Value |
|---|---|
| Brightness at the pool's centre | `I = min(1, power * (Z0 / z)^2)`, `Z0 = 45` px, `z >= 4` px (page px: unchanged from the prototype) |
| Pool radius | `R = 4 z` |
| Falloff profile (fraction of R : relative alpha) | `0 : 1`, `.125 : .716`, `.25 : .354`, `.375 : .171`, `.5 : .089`, `.75 : .032`, `1 : 0`, which is `(1 + u^2)^-1.5` at `u = d / z` |
| Face peak alpha | `.6 * I` |
| Rim | a ring `1.5px` inside the element's padding box (inside its border), same gradient, peak alpha `1 * I` (mask: content-box exclude). *Amended at build, 2026-11-22: this said "border box". The prototype's rim sits inside the border, and that is the look that was approved; the product matches it.* |
| Blend | `screen` in the dark theme. In the light theme, `normal` at half the alpha. |
| A pool that cannot reach the element | skipped: the nearest point of the element is farther than R, or `I < .004` |
| Colour | the light's own colour as `rgb`. Changing it is a call, not per frame. |
| When nothing is lit | patches are cleared once, then nothing is written until a light is on again |

*Amended at build, 2026-11-22: where a patch is cut (the row above said nothing of it).* The patch is cut at the padding box of every ancestor of the element that scrolls or clips
(`overflow` other than `visible`), as far as the element's containing block lets that ancestor reach it (a fixed element escapes them all). The walk is made again
every 150 ms, because a page changes what clips (a stage that starts to scroll). An element that is `display: contents` or inline is skipped. What the walk does not
see: `contain: paint`, an ancestor's `clip-path` or `mask`, a rotated clipper, and a transform, filter or perspective that makes a containing block (the Home stage has
`perspective: 900px`). The Home stage's `mask-image` fade is therefore cut hard, not faded. The layer is at z 28 (`calc(var(--layer-cinder, 30) - 2)`), so it draws over a sticky element with no
z-index (the page head, `.s-page-head`) that covers part of the lit element: it is cut by what clips the element, not by what merely covers it. *The layer's z moved at
build, 2026-11-22: the plan had it at 69, "just under the sparks" (§4.6), over everything that glows. At 69 a pool lay over the creature and Bisque's scan, which cast it;
at 28 it lies under them (the creature and its frost at 30, Bisque's scan at 29), with the ember at 42, the landings at 69 and the sparks at 70 over it.* Reason: the
contract said only "a fixed layer with a patch per element"; these are the limits of that choice, found while building it.

### 11.4 Hit (shared, `lib/studio/touch.ts`)

| What | Value |
|---|---|
| Element mass | `M = max(.6, sqrt(w * h) / 40)`, from its layout box (`w`, `h` in px) |
| Measuring an element that may be giving | `rectOf(el)`: `getBoundingClientRect()` with the element's own live give (translate, scale, rotate) taken out. Perches, targets, chips and lights read rects through it, so a hit never moves what is measured. |
| Share of the impulse | `k = share * m / (m + M)`, where `share = 1` for the element hit and `.35` for the card it is passed on to |
| Push (`translate`, px) | starting velocity `v * k * .3`. Limit 5 px for a card, 3 px for a small part. |
| Press (`scale = 1 - p / 500`) | starting velocity of p: `|v| * k * 1.3`. Limit 7 for a card (1.4%), 18 for a small part (3.6%). |
| Twist (`rotate`, deg) | starting velocity `(ox * vy - oy * vx) * k * .35`, where `ox` and `oy` are the hit's offset from the centre over the half-size (-1..1). Limit 1.2° for a card, 4° for a small part. |
| Velocities | page px/s. Gather's flights ran 1.579× faster in the prototype (its close-up scaled them with the body), so Gather's hit calls pass the landing velocity × 1.579, and an element gives as it was approved. Bisque's shots were already page px/s. |
| Soft limit | `limit * omega * tanh(v / (limit * omega))` on each starting velocity, `omega = 2 pi / response` |
| Springs (Kiln.motion, back to 0) | card: response `.42`, damping `.55`; small part: response `.3`, damping `.5`; twist: response `x 1.15` |
| What is a "card" | the element the caller names as the holder of the part. Today: a map piece, a brief section, the thread's rail card. |
| Written as | the CSS `translate`, `rotate` and `scale` properties, cleared when settled; never `transform` |
| Reduced motion | no hit motion |

*Amended at build, 2026-11-22: the limits are soft amplitudes, not peaks.* The "Limit" in the push, press and twist rows, and `limit` in the soft-limit row, set the
largest starting velocity, `limit * omega`: the speed that would peak at `limit` on a spring with no damping. With the springs' damping (.55 for a card, .5 for a small
part) the real peak of a very hard hit is about .52 times the limit for a card (damping .55: it moves about 2.6 px, not 5) and about .55 for a small part (damping .5). That is how the prototype behaves
(`index.html:170`), it is what was approved, and the product keeps it; the table's numbers are right as amplitudes. Reason: the table read as peaks, and the first reading
of it (a plain `limit * tanh(v / limit)` on the velocity) is not the prototype's cap.

### 11.5 Left alone (shared)

| What | Product | Prototype (scene "Left alone") |
|---|---|---|
| Calm | until 20 s with no activity | about 3 s |
| Emotes | from 20 s, one every 12 to 25 s (uniform jitter) | 4.5 to 7 s apart, 3 or 4 of them |
| Drowsy | at 90 s | about 20.5 s |
| Asleep (`dozeAfter`) | at 2 min (today 25 s) | about 25 s |
| Dream moment while asleep | every 6 to 10 s | same |
| Picker | weighted. Never the last emote, nor any of the last `floor(n / 2)` picks. A pointer near (within 260 px, today's `NEAR`) and moving makes the pointer-aware emote win. | same |
| Wake signals | today's in `live.ts`: pointer, keys, scroll, resize, Studio's moods and events | pointer over the pane, or a new scene |

### 11.6 Rulings on the character contracts

Gather (`contract-gather.md` §1 and §11):
- D1 no spin, and D2 no change to hops: the prototype wins, as approved.
- D3: the product's own glide formula wins.
- D4: the blur scales with the body: `blur(bodyPx / 120 * 5 px) saturate(1.2)`, which is 3.2 px at 76 px.
- D5 to D9: the design's product clock and wake signals win.
- D10: a throw solves its flight once and then follows a moving target smoothly.
- D11: keep today's `data-touch`, and add the light and hit.
- Hazards H1 to H9 are requirements:
  - the frost element lives in its own container beside the creature layer;
  - `rectOf`;
  - the colour space and draw order;
  - the face repaint key;
  - a full frame rate while an emote, a landing or a light runs;
  - every Studio event wakes it.
- Light theme: there is no approved light-theme frost. It is the same blue frost, tuned only in `SHADE` and the rim so
  the edge reads on a light surface. It is checked by eye, side by side with the dark theme, before the work is called
  done.
  - *Amended at build, 2026-11-22:* the frost only adds light, so on a light page its blue clips first: tuned in `SHADE`
    and the rim alone, the body read paper-white and the rim turned cyan (hue about 202). The light theme therefore also
    tints `MILK` (the veil and the light through it) and dims the hot ramp. All of it comes from the heat's `glow[0]`
    (`creature/gather.ts`): milk `glow[0]` .4 of the way to white × .42, shade `glow[0]`, rim `glow[0]` × .5, and the
    glass ramp × .55. The hot heart keeps the heat's own ramp in both themes, as in the approved prototype. On Home at
    rest the rim measures at hue about 215, and the shade side reads as a clear pale blue. The dark theme is unchanged.
- The lineup keeps a showcase clock:
  - emotes from 6 s, 6 to 13 s apart (today's fidget cadence);
  - drowsy at 25 s, asleep at 30 s (today's `DOZE_MS`);
  - a pointer within 260 px wakes it.
  It has no perch element, so the glass's light and the reflection emote light the stage's own floor glow.

Bisque (`contract-bisque.md` §1 and §14):
- Items 1, 2, 3, 8, 9, 12 and 13: the prototype wins. That covers the knob lens, the head-first trip lead of .44 s,
  the shot time `clamp(d / 820, .22, .4)` s, no lid rattle, its own reduced-motion sleep pose, tight shot tails, and
  rings as SVG split into back and front halves around the creature canvas.
- Items 4 to 7: the design's product clock and wake signals win.
- Item 11: the product spark size (13 px). If the rings look heavy beside the 76 px body, lower `MANNER.bisque.size`
  to 10, checked by eye.
- Item 14: `light()` also has `color(c)`.
- Item 13 (rings as SVG): the back half of each ring, and a thought on its far side, are drawn at z 29, under the creature layer (z 30). The front half is at
  **z 70**, the sparks' own, and is made before its thoughts, so each thought is drawn over its own ring, as the prototype draws them. *Amended at build,
  2026-11-22: the plan said 71. At 71 the ring would draw over its own thought.*
- *Amended at build, 2026-11-22: at home, Bisque's play stays within its body, and it goes home at once.* Reason: the interview's rule that nothing of
  the character covers the person's control. When Studio starts the next question it sends the character home, and that question's control is drawn
  on the composer beside it a moment later.
  - Contract-bisque §5 "Low": at home the rings shrink inside the body's own width (the outer ring to the body's half-width less a thought's half; the
    tilts .3 of theirs, as the contract has them), not to .85 of their radius, which left them a thought's width and more past the body on each side.
    No thought is thrown up there: the contract's low probe does not run at home.
  - The head-first trip lead (.44 s, item 1 above) is not used on a trip home: home is where Studio sends it back to, not a place it chooses to look
    at, and the next question must find it home. With the lead it reached home 1.0 to 1.3 s after the next question was chosen (past 1.5 s under load);
    without it, 223 to 516 ms.

Both characters, the two clocks (contract-bisque item 10):
- The ladder's idle clock `t` restarts at 0 on explicit activity: pointer down, a key, scroll or wheel, typing, and
  every Studio event.
- A pointer move is presence, not activity:
  - it wakes a drowsy or sleeping character back to the emote phase (`t = 20 s`);
  - otherwise it holds `t` at no more than 60 s, so someone moving the pointer never sees it fall asleep;
  - it makes the pointer-aware emote win when one is due.

