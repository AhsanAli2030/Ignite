# Gather and Bisque: the rulings made while building

The build ran without stopping to ask. Where the spec, the plan and the code left a choice open, the controller decided,
recorded why, and went on. This file is every one of those decisions, in the order they were made, with what it costs if
it is wrong. The spec (`docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md`) and the contracts carry the ones
that changed what they say, each marked "amended at build, 2026-11-22".

## What you will see differently from the prototype or the spec

1. **Gather's glow no longer breathes with its idle bob.** The prototype's pool pulsed about ±19% with the bob. On an
   idle page that pulse repainted a full-viewport blended layer about 20 times a second; now an idle page with a lit
   perch costs nothing. If wrong: a subtle detail is lost.
2. **Gather's light-theme frost is tuned blue.** As first built it read near-white with a cyan rim (hue 202). Its milk,
   shade and rim now come from the heat's glow (rim hue 215), and the hot ramp is dimmed ×.55 in the light theme only.
   The dark theme is unchanged.
3. **Gather's hot heart keeps the heat's own ramp** (`#5cc8ff`, hue ≈191–202) in both themes, as in the prototype you
   approved after asking for "blueish not cyan". If wrong: the hot heart leans cyan.
4. **Bisque goes home without its head-first look**, on every trip home (also back from a piece), and at home its rings
   stay within its own width and nothing is thrown up. Before, it reached home 1.0–1.7 s after Studio started the next
   question and its rings could touch the new Send button; now 0.2–0.5 s and nothing covers the control. If wrong: one
   beat of the prototype's glide on returns.
5. **Bisque's tidy presses its own perch's edge** rather than reaching down to a bar, and it needs a perch to be picked.
   As first built it needed a bar that is never near it on today's pages, so it never played.
6. **Bisque keeps today's "help" shake**, now as a shake of its lid, and builds the contract's thinking face (eyes .9,
   face up) while it works.
7. **Bisque's thoughts are drawn at size 10** (§11.6's own rule, the rings looked heavy at 76 px) and their glow at .66 of
   the prototype's (the body-size ratio 76/115).
8. **Bisque's front ring layer sits at z 70, not 71**, so a ring never draws over its own thought, as in the prototype.
9. **The light layer sits at z 28**, under everything that casts light and under the creature (the spec said 69, "under
   the sparks"); pools now lie under their bead, ring or spark.
10. **Gather's juggled lights light the answers only**, not the composer (spec §4.6 "nothing else"); the composer still
    gives when a spark lands on it.
11. **A skip's light follows a falling spark directly**, easing only upward, so it is tight (z 14–18) at each answer;
    a skip that starts close to an answer reaches only z ≈ 27 at its first touch, so nothing pops.
12. **The frost and the bits fade on Kiln's own 180 ms CSS fade** with the body, not on a spring, so the frost never
    lingers after the body has gone.
13. **A thrown spark keeps the light it was juggled in**; the handed light can step about 10% for one frame at the
    hand-over (its height is not readable through the frozen light interface).
14. **No hop for Bisque as its ember lands**, and **no fading bead under reduced motion** (nothing is thrown then).
15. **Bisque's ember leaves from the side of the target**, mirroring the prototype's always-right hand.
16. **Bisque's emotes run a little longer** than the contract's table, so each ends inside its own time at the slowest
    speed.
17. **On a browser without WebGL, the picker shows Cinder as "In use"** with no button: Cinder is what runs there, and a
    "Use Cinder" button would store a value that now reads as Gather.
18. **The "left alone" ladder:** a pointer move wakes the character and holds the clock at 60 s at most; typing, a key
    or a press now also cuts an emote that is playing; a character seen first already asleep plays its fall-asleep on
    first sight.
19. **One rare Cinder difference:** a bat on a spark during a trip no longer erases the trip (a latent bug in the old
    play). Everything else in Cinder is unchanged, frame for frame.

## How it was built

20. The ladder's thresholds are fractions of `dozeAfter` (defaults 1/6, .75, [.1, 25/120]); the lineup passes its
    showcase clock. If wrong: one optional parameter.
21. Gather's hands are each a group holding the scaled mesh, so L1 never touched L2's file.
22. Long suites ran in a separate checkout while the next task ran.
23. Small extras kept: `isChoosable`; the stored-`clinker` test cases and three comments still name Clinker (the legacy
    value).
24. Minors in files about to freeze were fixed before the freeze; the interface review's small fixes went with them.
25. The juggled sparks for Gather and Bisque sit 2–5 px differently, in the hand as drawn.
26. The fling lane ran on Opus (it carries your first ask: landings that stay, by real physics).
27. The plan's `cap(10, 5, .42) ≈ 10` was wrong arithmetic; the test pins the formula's 9.940.
28. Small follow-ups went back to lanes that were waiting anyway.
29. No full suites ran while seven lanes shared the machine (renderers were killed by low memory); they ran on the
    merged tree with the machine quiet.
30. Lane reviews for the judgment lanes ran on Opus.
31. The picker never passes an emote kind; each body picks its own (`kind: -1`).
32. New frozen fields were added mid-build, additively, so the running lanes could use them: `gaze`, a `twitch` cue,
    `drive.blink`, a light handed to a throw, `trip.press`, an emote's `needs`, `woke`, `drawn`.
33. A new thought that arrives while a stack holds the antenna grows straight onto its ring.
34. The lanes merged the interface commits while their reviews ran.
35. Four small follow-ups shared one review.
36. A patch whose light leaves it fades over .15 s instead of vanishing (one fix for every caller).
37. L5 merged L4's finished branch to stay green.
38. The driver's gaze is set only from explicit targets (`inp.look`), never its own glances.
39. The e2e suites and docs were written beside the integration, in another checkout.
40. Gather's hot colour is read as blue + aqua ≥ .95 with no orange or violet (the approved ramp ends at `#5cc8ff`).
41. The idle fix keys the perch's middle finely (so a patch follows layout) and an emote's lights finely (so Gather's
    reflection still shimmers), and restarts on a theme change.
42. The dead `'bar'` path was deleted once tidy needed a perch.
43. Task 2 started before the re-review of Task 1's small fixes came back; those fixes were in files Task 2 did not touch.
44. The fling's ninth small finding (split `fling.ts` into files) was not done: the file reads well as one.
45. No spark is thrown before any character exists (`play.ts:168`). That window is only the time before the first layout
    effect.
46. When the page hides the layer, the frost fades on a fitted `cubic-bezier(.3, .425, .1, 1.125)` so that it matches the
    body's fade; the two stay within .016 of each other.
47. The idle check counts a perch lamp as moved only on a step in its colour, its perch or its power (> .05), never on a
    move of its position.
48. Bisque's rings and scan (`.s-orbits`, `.s-scan`) are inside the tests' "never cover the words or the new control"
    checks. A real overlap is reported, never exempted.
49. The probe and the fetch count a thought as reached at 12 body px; the fetch still snaps it into the hand.
50. An ember goes next after the shot that holds the hand, not last in the queue. Below about 14 fps, Studio's 2.5 s safety
    shows the pin before the ember lands, which is what that safety is for.

## Known, and left as it is

Each of these is real, small, and nothing builds on it. Each line says what closes it.

- A perch that changes size while the character does not move keeps its old light patch until the light loop next runs
  (alpha about .01 at the stale edge). A `ResizeObserver` on the perch closes it.
- The light's code allocates small objects every frame through the frozen signatures (`rectOf`, `paintKey`,
  `composeGive`, and the body's `at`, `top`, `mouth`). Change this only if the long-task gate shows it.
- The light re-reads each patch's clipping ancestors every 150 ms with `getComputedStyle`, and patches made in the same
  frame re-read together. Seed `walked` with a random offset if the motion gate shows a spike.
- A lit patch does not copy an element's own stylesheet `rotate` or `scale`. No Studio stylesheet sets them today.
- `smooth` is written twice (`creature/gather.ts`, `creature/stage.ts`). Move it to `creature/math.ts` when either
  file is next opened.
- In `fling.ts`, when `off()` throws inside a failure that is already being reported, that second error is not shown, so
  the first error stays the one reported.
- `touch.ts` `place()`: an inner `fading` shadows the outer one. It is correct; rename it for readability.

## Found, and not this work's to fix

- On the brief interview and the site brief (1440 × 900), the screenshot sweep finds the character far from the note it
  should perch beside. It fails the same way on the studio branch before this work (e98cc7f0).
- The motion gate's "Simple to Technical and back" crossfade has a 33 ms frame against its 20 ms budget; it fails 3 of 4
  runs on the studio branch before this work too.
- The plan zoom's "with reduced motion the camera does not move" check (`plan-zoom.spec.ts:247`) sees the frame in 2–3
  places. It fails 5 of 6 runs on the studio branch before this work (e98cc7f0) and 2 of 6 at this branch's tip; this
  branch changes nothing on the plan page.
- Checked in Chromium only: the frost's backdrop blur and fling's `transform-box: view-box` (no Safari or Firefox here).
