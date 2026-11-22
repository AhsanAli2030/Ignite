# Gather and Bisque, enhanced: Implementation Plan

**Status:** built, reviewed and merged into the studio branch at b99b2397 on 2026-11-22. Every decision made while
building is in `2026-11-22-gather-and-bisque/rulings.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the approved Gather and Bisque work into Studio:
- two characters;
- a blue Gather with frosted glass;
- Bisque as a little android;
- flights and landings that linger;
- light and touch on what they hit;
- each character's own trip;
- each character's own emotes, drowsiness, sleep and wake.

**Architecture:** Two foundation tasks run one after the other:
1. The cast and the blue palette.
2. The shared contracts: types, the split of `bodies.ts`, stubs, and the moved call sites.

Then seven lanes run in parallel, each in its own worktree and branch. The foundation's interfaces are frozen, and no
two lanes edit the same file. An integration task merges the lanes in a fixed order. The last task brings the test
suites up to date and runs the full checks, including a visual pass, side by side with the approved prototype.

**Tech Stack:**
- Next.js app router with TypeScript (`studio/web`);
- three.js 0.187 (the creature);
- Kiln.motion springs (`window.Kiln.motion`);
- `bun test` (unit) and Playwright (e2e);
- Kiln tokens through `bun run kiln:sync`.

**Spec:** `docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md`, approved 2026-11-22. Its UI Contract (§11)
and the two character contracts it links are binding:
- `docs/superpowers/specs/2026-11-22-gather-and-bisque/contract-gather.md`
- `docs/superpowers/specs/2026-11-22-gather-and-bisque/contract-bisque.md`

**Code map:** `docs/superpowers/plans/2026-11-22-gather-and-bisque/code-map.md`. It is a read-only survey at e98cc7f0:
file:line for every change, the seams, the tests that break, and hazards H1 to H24. Tasks cite it as `map §n` or
`map Hn`.

**The approved prototype:** `studio/design/kiln/prototypes/characters/` (`index.html`, `gather.js`, `bisque.js`, and
the builders' notes in `notes/`). Open `index.html` from disk in Chromium; three.js loads from cdnjs. Its scene
buttons replay every behaviour.

## Global Constraints

- **Generated files.** Never hand-edit `studio/web/src/kiln/kiln.css` or `studio/web/public/kiln/bundle.js`. Tokens
  change in `studio/design/screens/kiln/tokens.css`, then `cd studio/web && bun run kiln:sync`.
- **No new dependencies.**
- **Motion.** Kiln.motion springs, gravity and drag only; never tweens. Squash keeps volume (`sx = 1/sqrt(sy)`). Nothing
  pops in or out. Per frame: transform, opacity and the CSS `translate`, `rotate` and `scale` properties only. No
  allocations in frame loops.
- **Timing (spec §4.9).**
  - Anticipation 120 to 250 ms, except Bisque's head-first trip lead of .44 s (§11.6).
  - Flights 0.5 to 0.9 s, except Bisque's shots: `clamp(d / 820, .22, .4)` s.
  - Aftermath 1.5 to 2.5 s.
- **Values.** Every value comes from §11 or a character contract, converted by that contract's section 0. The
  prototype draws the body at 120 px (Gather) or 115 px (Bisque); the product draws it at 76 px. Page px (light z,
  distances, Bisque's shot speed) carry over unchanged. Where a contract and §11.6 disagree, §11.6 wins.
- **Not ported.** Prototype-only items (comparison toggles, "Next emote", captions, `window.__stages`) are never
  ported.
- **Cinder stays exactly as today.** That covers its play, sparks, ember, doze and the no-WebGL path, byte for byte in
  behaviour.
- **Bodies.** No code outside `creature/body.ts`'s types reaches into a body (`body.ts:6`). Characters differ through
  frame fields, `CreatureBody` members and `Manner.ways`, never through a fork of shared code.
- **Saved choices.**
  - The rule, everywhere: a stored choosable value (`gather`, `bisque`) wins; then `studio-body === 'cinder'` means
    Cinder; then Gather. It must be identical in `readCharacter` and `PALETTE_INIT` (map H1).
  - With `studio-body=cinder` on a WebGL browser, the picker shows Gather and Bisque, with neither marked as in use.
    Choosing one clears `studio-body`.
- **Reduced motion.**
  - No hit motion and no emotes.
  - Asleep is each character's still pose: Gather's `asleep` mood; Bisque's own standby pose (§11.6).
  - Nothing is thrown.
- **The two clocks (§11.6).**
  - Explicit activity restarts the idle clock: pointer down, a key, scroll or wheel, typing, and every Studio API call
    (`mood`, `work`, `point`, `react`, `say`, `speak`, `attend`, `juggle`, `glideTo`, `home`).
  - A pointer move wakes the character to `t = 20 s`, holds `t ≤ 60 s`, and lets the pointer-aware emote win.
- **Hits.**
  - `touch.hit` never moves an element that is, or contains, an `iframe`.
  - It composes with an element's own stylesheet `translate`, `rotate` and `scale`: it reads them once when a give
    starts, adds to them, and restores them (not `''`) when settled (map H8).
- **Landing class.** Lingering landings (beads, rings, brackets) use the class `s-land`. Interview invariants that
  count `.s-spark` count `.s-spark, .s-land` (map H10).
- **Tests.**
  - Project rule: no new tests except `lib/studio/touch.test.ts` and `creature/emote.test.ts`, which pin the
    non-trivial maths and the "never repetitive" rule. Existing suites are brought up to date.
  - Every lane proves its look and motion by a side-by-side screenshot check against the prototype. Screenshots and
    scripts go in the lane's scratch folder, never in the repo.
- **Ports.**
  - Each worktree runs its own mock server: `NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299
    ./node_modules/.bin/next dev --port <port>` from `studio/web`.
  - Ports: F0 3262, L1 3263, L2 3264, L3 3265, L4 3266, L5 3267, L6 3268, L7 3269, integration and T 3270.
  - e2e uses `E2E_PORT=<that port>`.
- **Repository.** Commit on the lane's branch only. Never push, never merge into `abdulrehman/2026-11-05-studio-redesign`,
  and never run `~/.config/studio-real/update.sh` without the person's word.
- **Comments.** Comments follow the repo's voice: plain sentences saying what and why, with spec section references
  where a value comes from the contract.

## Review Focus

1. **Stored choices.**
   - Cases: `studio-character` of `clinker`, `cinder` or garbage, with and without `studio-body=cinder`, and storage
     that throws.
   - Expected: the right character, and the right room from the first paint, with no palette flash.
   - Tests: Task 1's palettes.spec cases.
2. **A target that leaves while its landing lingers.**
   - Cases: the page scrolls, the piece unmounts, the preview frame goes.
   - Expected: the landing follows while the target is connected, then fades over 0.3 s where it last was. It never
     jumps to the window's centre.
   - Tests: Task 6's `to() → null` handling, and Task 11's e2e.
3. **A hit on an element that already has a stylesheet translate, rotate or scale, or that hosts an iframe.**
   - Expected: it composes, or it is skipped. The preview never skews.
   - Tests: Task 5's `hostsFrame` and `composeGive` unit tests.
4. **Studio talking to the character during a quiet stretch.**
   - Expected: no emote starts mid-turn, and it never drowses while someone moves the pointer.
   - Tests: Task 9's `emote.test.ts` ladder cases.
5. **An idle page.**
   - Expected: the perch glow writes nothing when nothing changed, and the motion gates stay under their limits.
   - Tests: Task 5's `paintKey` test, and Task 11's `bun run motion`.

---

## Task 0: Setup (controller, not a subagent)

- [x] Worktree `/home/festerduck/dev/chi/CodeCraftStarter-chars` on branch `abdulrehman/2026-11-22-gather-bisque`,
  from e98cc7f0.
- [ ] **Step 1: Install.**
  - `bun install` at the worktree root.
  - Then `cd studio/web/e2e && bun install && ./node_modules/.bin/playwright install chromium`.
- [ ] **Step 2: Baseline.**
  - `cd studio/web && bunx tsc --noEmit && bun run lint`.
  - Then `cd e2e && E2E_PORT=3262 ./node_modules/.bin/playwright test --project=desktop` and `--project=creature`.
  - Record the pass and fail counts in the ledger. Failures that exist before any change are noted, not fixed here.
- [ ] **Step 3: Commit** the spec, its contracts, the prototype and this plan:
  `git add docs/superpowers studio/design/kiln/prototypes/characters && git commit -m "docs(spec): Gather and Bisque, enhanced: the approved design, its UI Contract and the plan"`

## Task 1 (F0a): The cast and Gather's blue

Runs first and alone. Model: Sonnet, xhigh.

**Files:** map §1 "§4.1" and "§4.2" tables, every row. In short:
- `lib/studio/{palette,character,heat}.ts`
- `creature/{body,bodies,floating}.ts` (Clinker removed) and `creature/README.md`
- `components/studio/characters/{manner,cast,characters-view.tsx,characters.css,lineup}.ts`
- `components/studio/thread/{play.ts,play.css}`
- `app/(studio)/dev/creature/playground.tsx` and `app/(studio)/dev/interview/wait-lab.tsx`
- `components/studio/home/glass.ts` (the guard)
- `studio/design/screens/kiln/tokens.css`, `studio/web/scripts/kiln-sync.mjs:29` and `studio/design/kiln/README.md`
- the generated `kiln.css` and `bundle.js`, through `kiln:sync` only
- e2e rows T1 to T9 of map §4

**Interfaces produced:**
- `CHARACTERS = ['gather', 'bisque', 'cinder'] as const`
- `CHOOSABLE = ['gather', 'bisque'] as const`
- `type Choosable = (typeof CHOOSABLE)[number]`
- `Palette = 'kiln' | 'gather' | 'bisque'`
- `CreatureName = 'bisque' | 'gather'`
- `chooseCharacter(name: Choosable): boolean`
- `readCharacter(): Character`, with the precedence in Global Constraints

- [ ] **Step 1: Tests first.**
  - `e2e/tests/palettes.spec.ts`:
    - `ROOMS` without Clinker; Gather's values become today's Clinker values (map T1);
    - new cases: `studio-character='clinker'` gives `data-palette="gather"` from the first paint;
      `studio-character='cinder'` alone gives Gather; `studio-character='cinder'` plus `studio-body='cinder'` gives no
      `data-palette` (Kiln);
    - garbage gives Gather.
  - `app-view.spec.ts:156-182`: the new ring colour, and Cinder through `studio-body`.
  - Run: `cd studio/web/e2e && E2E_PORT=3262 ./node_modules/.bin/playwright test --project=desktop palettes app-view`.
  - Expected: FAIL on the Gather values and the stored-clinker case.
- [ ] **Step 2: Implement the cast.**
  - Palette, character and heat, as in Interfaces.
  - `PALETTE_INIT` tests `CHOOSABLE`, then `BODY_KEY`, then Gather.
  - Remove Clinker from every file in map §4.1.
  - characters-view: `cast = drawn === 'no' ? ['cinder'] : CHOOSABLE`. `moved` starts at `mine` only when `mine` is
    choosable; otherwise nothing is marked in use (map H17).
  - characters.css: two columns; one row on narrow screens.
- [ ] **Step 3: Implement the blue.**
  - tokens.css: the `gather` dark and light blocks take the `clinker` blocks' values verbatim, then the `clinker`
    blocks go.
  - kiln-sync.mjs: drop `'clinker'`.
  - Run `bun run kiln:sync`. The only diff in `kiln.css` is the palette blocks.
  - `HEAT.gather` = today's `HEAT.clinker`; delete `HEAT.clinker`.
  - glass.ts: guard `HEAT[room] ?? HEAT.kiln` (map H18).
- [ ] **Step 4: Update the creature-project specs** (map T3 to T7).
  - Two characters; Gather 'blue'.
  - Cinder through `studio-body`.
  - With `studio-body=cinder`, the picker marks neither as in use.
  - Clinker's poke tests are gone.
  - Bisque's other-tab case is violet.
- [ ] **Step 5: Verify.**
  - `bunx tsc --noEmit`, `bun run lint`.
  - `--project=desktop` and `--project=creature` pass, matching the Task 0 baseline plus the updated cases.
  - `grep -rni clinker studio/web/src studio/web/e2e studio/design/screens/kiln/tokens.css` returns nothing.
- [ ] **Step 6: Look.**
  - Screenshot `/characters`, Home and the build view in Gather's room, dark and light, on port 3262.
  - Check: blue, not aqua; two characters; nothing is cut off on a phone (390 px).
- [ ] **Step 7: Commit**
  `git commit -am "feat(studio-web): two characters, Gather and Bisque; Clinker goes, Cinder is the fallback; Gather's room is blue"`

## Task 2 (F0b): Contracts, the split, stubs and the moved call sites

Runs after Task 1, alone. Model: Opus, xhigh. Nothing may look different after it.

**Files:** map §3 "F0b", items 1 to 13. In short:
- Create `creature/gather.ts` and `creature/bisque.ts`, moved out of `bodies.ts` with no change to behaviour.
  `bodies.ts` becomes the registry and keeps `centred`.
- Create `creature/emote.ts` (the exports, stubbed), `lib/studio/touch.ts` (no-op stubs),
  `components/studio/thread/{fling.ts,play-style.ts,fling.css,play-bisque.css}` and
  `components/studio/characters/{gather-ways.ts,bisque-ways.ts}` (empty `Ways`).
- Modify:
  - `creature/{body,floating,drive,live,stage,index}.ts`;
  - `components/studio/characters/{manner,body-of,lineup}.ts`;
  - `kiln/kiln.d.ts` and `hooks/character.ts`;
  - the call sites in `brief-view.tsx`, `wait-lab.tsx`, `use-pointing.ts` and `play.ts` (`throwSpark` becomes a wrapper
    on `fling`);
  - `workspace/ember.ts` (a wrapper on `fling`);
  - `playground.tsx`.

**Interfaces produced (frozen after this task):** exactly the TypeScript in map §2, "Minimal interface additions",
with these changes:
- `touch.ts` exports:
  - `light(color: string, on?: readonly Element[]): Light`, where
    `Light = { set(x, y, z, power): void; on(els): void; color(c: string): void; off(): void }`;
  - `hit(el: Element, x: number, y: number, vx: number, vy: number, mass: number, card?: Element | null): void`;
  - `rectOf(el: Element): DOMRect`;
  - the pure maths: `peak(power, z)`, `falloff(d, z)`, `massOf(w, h)`, `cap(v, amp, response)`, `hostsFrame(el)`,
    `composeGive(base, give)`, `paintKey(lights)`.
- `cap` is the prototype's, which is what §11.4 states:
  `const m = amp * 2 * Math.PI / response; return m * Math.tanh(v / m)`. Map H15 misread §11.4; the two are the same.
- `ladder(dozeAfter: () => number, o?: { emoteAt?: number; drowsyAt?: number; gap?: [number, number] })`.
  - The thresholds are fractions of `dozeAfter()`, so the playground's compressed clock scales them.
  - Defaults: `emoteAt` `1/6` (20 s of 120), `drowsyAt` `.75` (90 s), and `gap`, the spacing between emotes,
    `[.1, 25/120]` (12 to 25 s). Asleep is at `1`.
  - The lineup passes its showcase clock (§11.6): `dozeAfter` 30 000, with
    `{ emoteAt: .2, drowsyAt: 25/30, gap: [.2, 13/30] }`. That gives emotes from 6 s, 6 to 13 s apart, drowsy at 25 s
    and asleep at 30 s.
- `CreatureLive` adds `cue`, `top` and `emote` (map §2), on all three hops (map H4).
- `hooks/character.ts` carries `dozeAfter` only when a page set it (map H2).
- `withManner` forwards every new frame field and optional member through getters (map H3).
- Gather is wrapped in a true identity manner (map H13).

- [ ] **Step 1:** Do map §3 F0b items 1 to 13, in that order, compiling after each:
  `cd studio/web && bunx tsc --noEmit`.
- [ ] **Step 2: Verify nothing changed.**
  - `bun run lint`.
  - The desktop and creature e2e suites pass exactly as at the end of Task 1.
  - Side by side with Task 1's screenshots (characters page, Home, wait-lab `/dev/interview` mid-play, the playground
    with each body), there is no visible difference.
- [ ] **Step 3: Write the frozen-interfaces note.** Path: `docs/superpowers/plans/2026-11-22-gather-and-bisque/interfaces.md`.
  - Every exported signature added in this task, with file:line.
  - Which lane owns which stub.
  - The frame fields each lane writes and reads.
- [ ] **Step 4: Commit**
  `git commit -am "refactor(studio-web): the characters' seams: frame fields, ways, touch, fling and the emote ladder, stubbed"`

## Parallel lanes (Tasks 3 to 9)

- **Branching.** Every lane branches from Task 2's tip, in its own worktree:
  `git worktree add /home/festerduck/dev/chi/CodeCraftStarter-chars-L<n> -b tmp/chars-L<n> <task 2 tip>`, then
  `bun install`.
- **Files.** A lane edits only the files it owns. The frozen files (`body.ts`, `kiln.d.ts`, `hooks/character.ts`,
  `manner.ts`, `body-of.ts`, `play-style.ts`, and `touch.ts`'s export list) change only through the controller (map
  §3). A lane that needs a change stops and asks.
- **What each lane leaves:**
  - its commits;
  - a report with what it built, values that differ from a contract and why, and its screenshots' path;
  - its README notes, as text in the report.
- **The look check.** Each lane's last step is a side-by-side check against the prototype:
  1. Drive the product to each moment the lane owns, on the playground `/dev/creature` or the wait-lab
     `/dev/interview`, both in mock mode.
  2. Drive the prototype to the same moment.
  3. Screenshot both at the same body size. Use the prototype's scene buttons, or `api.emote()` and the playground's
     cue buttons.
  4. Fix differences, or report them with a reason.

### Task 3 (L1): Gather's body: frost, face and its own sleep

Model: Opus, xhigh.

**Owns:**
- `creature/gather.ts`;
- `creature/stage.ts` (backdrop placement and blending);
- new `creature/frost.ts`, exporting
  `placeFrost(el: HTMLElement, frost: NonNullable<CreatureBody['frost']>, unit: number, cx: number, cy: number): void`;
- `components/studio/characters/gather-ways.ts`.

**Builds:**
- contract-gather §2 (colours) and §3 (`FROST_FS` and uniforms, the face, the backdrop blur, the stage extras);
- the Gather parts of §7 and §8: the visuals of the seven emotes, drowsy, asleep and wake, all as frame shaping in
  `GATHER_WAYS.shape`;
- `emotes` metadata (ids, weights, durations, `pointer`);
- `trip` metadata (today's numbers);
- `lights` (its glow by heat);
- `knock` (the spark-to-itself bounce and the reflection).

**Rules:**
- The blur is `blur(bodyPx / 120 * 5 px) saturate(1.2)`.
- The backdrop element lives outside `.k-creature-layer`, in its own fixed container with the layer's `clip-path` and
  opacity (map H6, contract-gather H1).
- Colour space: frost uniforms are `Vector3` sRGB from the hex bytes (H3).
- Hands are a unit sphere scaled by .19 (H4). Each hand is a `THREE.Group` holding the scaled mesh, because
  `floatingBody` writes `hand.scale.x` for stretch. L1 never edits `floating.ts`, which belongs to L2.
- Draw order as H6.
- The face key gets `lid`, `dim` and the ink flag (H7).
- Remove the `light(isLight)` hook's `uRim.set` (H2).
- Retune the halo, floor glow and shadow against the prototype (map H21).
- The light theme: §11.6.
- An emote spark that leaves the body is a DOM spark through `fling`, requested via `knock` and the play. It is never
  drawn in the 170 px canvas (map H20).

- [ ] **Step 1:** frost shader and uniforms; compile; screenshot the playground at rest, dark and light.
- [ ] **Step 2:** the backdrop blur, placed every draw. Check it in Chromium on a perch inside a scroller and while
  sunk: the blur must sample the page.
- [ ] **Step 3:** the face rule and lid cut; the ways' drowsy, asleep and wake; the emotes as frame shaping.
- [ ] **Step 4: Look.** Side by side with the prototype:
  - rest (dark and light);
  - hot;
  - each of the 7 emotes, through `api.emote(id)`;
  - drowsy; asleep; wake.
- [ ] **Step 5: Commit** `feat(creature): Gather in frosted blue glass, with its own emotes, sleep and wake`.

### Task 4 (L2): Bisque's body: motor hands, the lid as a head, the antenna, and its own sleep

Model: Opus, xhigh.

**Owns:**
- `creature/bisque.ts`;
- `creature/floating.ts` (the `motion.servo` behaviour, run on `f.aim`);
- `components/studio/characters/bisque-ways.ts`.

**Builds:**
- contract-bisque §2: hands, lid chain, knob lens, eyes and face, and the body deltas, including no lid rattle;
- §8: its trip values as `trip` metadata (`lead .44`, damping `.72`);
- §9 and §10: the visuals of the seven emotes, low battery, standby (with its reduced-motion pose), dream and boot, as
  `BISQUE_WAYS.shape`;
- its response to `frame.cue` (blink, hatch open and shut, recoil);
- `emotes` metadata;
- `lights` (knob and eyes);
- `knock` (tidy).

**Rules:**
- The servo is under-damped and snapped dead, `servo(s, dt, hold)` as in contract-bisque §0.
- Springs in px, degrees and percent, never in world units (contract-bisque §0).

- [ ] **Step 1:** the lid chain and the knob lens; no behaviour change at rest. Screenshot.
- [ ] **Step 2:** the servo hands. Compare a hand move frame by frame with the prototype: a crisp start, a firm stop,
  a tiny settle.
- [ ] **Step 3:** cues, the ways' emotes, low battery, standby and boot.
- [ ] **Step 4: Look.** Side by side:
  - rest;
  - a cue blink and the hatch;
  - each of the 7 emotes;
  - drowsy, standby, a dream and boot;
  - the reduced-motion standby.
- [ ] **Step 5: Commit** `feat(creature): Bisque as a little android: motor hands, a lid that is a head, an antenna, standby and boot`.

### Task 5 (L3): Light and touch

Model: Sonnet, xhigh.

**Owns:** `lib/studio/touch.ts` and `lib/studio/touch.test.ts`.

**Builds:** spec §11.3 and §11.4, porting `stage()` from the prototype's `index.html`.
- One fixed layer under the sparks (z-index 69), created on first use.
- A patch per lit element, placed on `rectOf(el)` every frame while lit.
- Face and rim gradients, with the blend by theme (§11.3).
- The springs' give through `composeGive` (Global Constraints).
- `rectOf` takes the element's own live give out.
- One `requestAnimationFrame` loop that stops when nothing is lit or giving.

**Tests** (`bun test`; load the Kiln runtime the way `lib/studio/motion.test.ts:9-13` does):
- `peak(1, 45) === 1`; `peak(1, 90) === .25`; `peak(2, 10) === 1` (clamped).
- `falloff(0, 20) === 1`; `falloff(20, 20)` ≈ `.3536` (±1e-4).
- `massOf(250, 190)` ≈ `5.45` (±.01); `massOf(10, 10) === .6`.
- `cap(1e6, 5, .42)` ≈ `5 * 2π / .42` (±.01); `cap(10, 5, .42)` ≈ `10` (±.05); `cap(-1e6, 5, .42) < 0`.
- `hostsFrame({ tagName: 'IFRAME' })`, and an element whose `querySelector('iframe')` returns an element: `true`; a
  plain div: `false`.
- `composeGive({ translate: [10, 0], rotate: 3, scale: 1.1 }, { tx: 2, ty: 1, rz: .5, p: 5 })` returns
  `{ translate: '12px 1px', rotate: '3.5deg', scale: '1.089' }`. The scale is `base * (1 - p / 500)`, rounded to 4
  places.
- `paintKey` is equal for the same lights rounded to .5 px and .005 power, and differs when one moves by 1 px.

- [ ] **Step 1:** write the tests; run `cd studio/web && bun test src/lib/studio/touch.test.ts`. Expected: FAIL, the
  stubs return nothing.
- [ ] **Step 2:** implement; run the tests again. Expected: PASS.
- [ ] **Step 3: Look.** A scratch page in the playground, or `page.evaluate` on `/dev/creature`, lights a card and hits
  a chip. Side by side with the prototype's shared stage on the same light and hit: the pool, the rim and the give
  match.
- [ ] **Step 4: Commit** `feat(studio-web): light and touch: what a character throws lights what it nears and moves what it hits`.

### Task 6 (L4): Fling: flights, lingering landings, the ember, and Bisque's straight shot

Model: Sonnet, xhigh.

**Owns:**
- `components/studio/thread/fling.ts` and `thread/fling.css`;
- `components/studio/workspace/ember.ts`;
- `workspace/pointing.css`, only for `.s-ember`.

**Builds:**
- **Gather's flight:** contract-gather §4.1 to §4.3, a projectile at `MANNER.gather.g`, then a bead lingering about
  2.3 s, in class `s-land`.
- **Bisque's shot:** contract-bisque §4, a straight shot `clamp(d / 820, .22, .4)` s, with tight tails, recoil (through
  `cue('recoil', dir)`), and a ring and lock-on bracket in `s-land` that fade over about 2.2 s.
- **Following the target:**
  - `to()` is read every frame through the linger;
  - a throw solves once and then follows a moving target smoothly (§11.6 D10);
  - when `to()` returns null, the landing fades over .3 s where it was.
- **Light and hit:**
  - lights per contract-gather §5.2 and contract-bisque §6;
  - hits per contract-gather §5.3, with velocity × 1.579 (§11.4), and contract-bisque §7;
  - the ember on an app's pin is lit and lands, but never hits (spec §4.6).
- **Cinder:** today's code path, unchanged.

- [ ] **Step 1:** Gather's projectile and bead. Compare in the wait-lab side by side with the prototype's think scene
  (a throw at the piece). Check flight time, arc, the bead's spread and cooling, and that it is gone by 2.3 s.
- [ ] **Step 2:** Bisque's shot, ring and bracket. Compare with the prototype's think-scene volley.
- [ ] **Step 3:** `to()` returning null mid-linger, by removing the target in the wait-lab with `page.evaluate`: it
  fades where it was. And scrolling the page during a linger: the landing follows.
- [ ] **Step 4:** the ember in use-pointing on a mock app page: lit, lands, no hit.
- [ ] **Step 5: Commit** `feat(studio-web): flights by gravity and landings that stay, each character's own`.

### Task 7 (L5): The play shell and Gather's juggle

Model: Opus, xhigh. It moves Cinder's play, which must not change.

**Owns:**
- `components/studio/thread/play.ts` and `thread/play.css`;
- new `components/studio/thread/play-juggle.ts`.

**Builds:**
- `createPlay` keeps its API, schedule, shelf, stray, homed, roof and ceiling, and trip. Today's frame and tricks move
  into `play-juggle.ts` as the juggle `PlayStyle`.
- `createPlay` dispatches by `readCharacter()`:
  - `cinder` and `gather` use the juggle; `bisque` uses `play-bisque.ts`'s style (Task 8).
  - Until Task 8 merges, `bisque` uses the juggle.
- Gather's enhancements: contract-gather §4.4 (the bounces) and the skip's light and small-part hit on each chip, with
  `data-touch` kept (§11.6 D11).
- Cinder: identical behaviour.

- [ ] **Step 1:** move the code; wait-lab in Cinder's room is unchanged, checked by frame screenshots before and after
  at the same seeded moments.
- [ ] **Step 2:** Gather's enhancements; compare with the prototype's think scene.
- [ ] **Step 3:** `--project=desktop interview-states` stays green.
- [ ] **Step 4: Commit** `refactor(studio-web): one play, a style per character; Gather's juggle lights and nudges what it touches`.

### Task 8 (L6): Bisque's play

Model: Opus, xhigh.

**Owns:** `components/studio/thread/play-bisque.ts` and `thread/play-bisque.css`.

**Builds:** contract-bisque §3 and §5, as a `PlayStyle`:
- arrival onto its ring, and the orbit rings;
- the scan, the probe and the still stack;
- shots through `fling` (Task 6's interface);
- bat, low, pocket and the glad ring.

**Rings:**
- SVG ellipses, split into a back half under the creature layer (z-index 29) and a front half over it (z-index 71).
- A thought changes layer when its ring's z crosses 0 (map H11).
- Thoughts are `.s-spark`; marks are `.s-land`.
- `MANNER.bisque.size` is checked by eye against the 76 px body (§11.6). It is lowered to 10 only if the rings look
  heavy.

- [ ] **Step 1:** develop against the stub dispatch, by temporarily selecting the style in the lane's own `play.ts`
  copy. Do not commit that change; Task 10 wires it.
- [ ] **Step 2: Look.** Side by side with the prototype's think scene: arrival, orbit, scan, stack, volley. Then the
  table moments the prototype lacks, against contract-bisque §5's values.
- [ ] **Step 3: Commit** `feat(studio-web): Bisque thinks like a little robot: orbits, a scan, a still stack and straight shots`.

### Task 9 (L7): The ladder, trips and the perch

Model: Opus, xhigh.

**Owns:**
- `creature/emote.ts` and `creature/emote.test.ts`;
- `creature/live.ts` and `creature/drive.ts`;
- `components/studio/characters/lineup.ts`;
- `creature/README.md`;
- `app/(studio)/dev/creature/playground.tsx`.

**Builds:**
- **The ladder and picker:** §11.5 and §11.6, with the two clocks, and every Studio API call as activity (map H19).
- **`dozeAfter`** of 120 s.
- **The trip:** `glideTo` reads `body.trip`. For Bisque, the head goes first: `frame.trip = 'look' | 'go'`.
- **On arrival:** a hit on the perch through `rectOf`, mass 2.5 (contracts).
- **The perch glow:**
  - comes from `body.lights` through `touch.light`;
  - is skipped when `paintKey` is unchanged (map H12);
  - in the lineup, it lights the stage's floor glow instead (§11.6).
- **The frame rate:** `fullRate()` is true while an emote, drowsy, waking, a landing or a light runs (contract-gather
  H8).
- **The lineup:** the same picker on its showcase clock, and a pointer within 260 px wakes it.
- **The playground:** buttons for each emote, each cue and "doze soon", using `bodyOf` (map H14).

**Tests** (`cd studio/web && bun test src/creature/emote.test.ts`):
- **The picker.** Over 2000 picks with a seeded `rnd` over a 7-emote set:
  - never the same id twice running;
  - never an id from the last 3 picks;
  - every id picked;
  - a weight-1 emote picked at least twice as often as a weight-.5 one;
  - with `pointerNear` true and an emote due, the `pointer: true` emote is returned.
- **The ladder at `dozeAfter = 120000`.**
  - Idle 19.9 s: `rest 'awake'`, `emoteDue false`.
  - At 20 s: emotes may be due.
  - At 90 s: `drowsy`. At 120 s: `asleep`.
- **Activity and wake.**
  - `step` after `wake()` returns `waking`, then `awake`.
  - A pointer move while asleep sets the idle clock to 20 s.
  - A stream of pointer moves holds the clock at no more than 60 s for 10 minutes: never drowsy.
  - Explicit activity at 100 s returns the clock to 0.
- **Scaling.** At `dozeAfter = 3000` (the playground's), the thresholds are 0.5, 2.25 and 3 s.

- [ ] **Step 1:** write `emote.test.ts`; run it. Expected: FAIL against the stubs.
- [ ] **Step 2:** implement `emote.ts`; the tests pass.
- [ ] **Step 3:** live.ts and lineup.ts integration, the trip and the perch.
- [ ] **Step 4: Look.**
  - On Home: the ladder, compressed by the playground's "doze soon".
  - Pointer wake and explicit wake.
  - A trip for each character, side by side with the prototype's move scene.
  - The lineup: emotes, sleep and wake.
- [ ] **Step 5: Commit** `feat(creature): left alone, each character plays, drowses, sleeps and wakes in its own way, never on a loop`.

## Task 10: Integration

Controller, with an Opus subagent for conflicts.

- [ ] **Step 1: Merge** into `abdulrehman/2026-11-22-gather-bisque`, in this order: L3, L4, L1, L2, L5, L7, L6. Use
  `--no-ff`, one lane at a time. After each merge:
  - `bunx tsc --noEmit && bun run lint`;
  - `bun test src/lib/studio/touch.test.ts src/creature/emote.test.ts`;
  - a quick look at `/dev/creature` and `/dev/interview`.
- [ ] **Step 2: Wire the dispatch.** After L6 merges, `createPlay` selects `play-bisque.ts` for `bisque`. Wire
  Bisque's hatch, antenna and recoil cues from the play and fling to the body. Commit
  `feat(studio-web): Bisque's play is its own`.
- [ ] **Step 3: Interface requests.** Frozen-interface changes the lanes asked for are made here, each as its own
  commit, before the lane that needs it merges.

## Task 11 (T): The suites, the docs and the full look

Model: Sonnet, xhigh, for the specs; the controller for the look.

**Files:**
- `e2e/tests/interview-states.spec.ts`:
  - `playing('bisque')`;
  - invariants count `.s-spark, .s-land`;
  - a new case: a landing whose target is removed fades where it was;
  - `made = 0` under reduced motion.
- `characters.creature.spec.ts`: the ladder via `emote()` and "doze soon", and the two characters.
- `creature.spec.ts`: the frost element is present for Gather and absent for Bisque; it wakes on a key.
- `palettes.creature.spec.ts` and `palettes-canvas.creature.spec.ts`: measure Gather's hue while hot (after a poke),
  not at frosted rest (map H7).
- `creature/README.md` and `studio/design/kiln/README.md`: the lanes' notes.

- [ ] **Step 1:** update the specs; run `--project=desktop` and `--project=creature`. Expected: all pass, except the
  baseline failures recorded in Task 0.
- [ ] **Step 2:** `bun run shots`, then read every `e2e/out/*.png` for both characters, dark and light.
- [ ] **Step 3:** `bun run motion` (AC power, `performance` profile). The Cinder gates are unchanged and green.
- [ ] **Step 4: The full look, side by side with the prototype**, at the real body size and at the prototype's
  close-up:
  - each scene and every emote, for both characters;
  - both themes; reduced motion;
  - a phone width (390 px).
  Fix or record every difference.
- [ ] **Step 5: Commit** `test(studio-web): the suites follow two characters, the lingering landings and the ladder`.

## Task 12: Final whole-branch review and handoff

- [ ] **Step 1:** a final review by Opus on `e98cc7f0..HEAD`, against the spec, §11 and the contracts. One fix wave.
- [ ] **Step 2:** remove the lane worktrees and `tmp/chars-L*` branches, once merged.
- [ ] **Step 3:** report to the person.
  - Ask before merging into the studio branch, pushing, or updating the real Studio.
