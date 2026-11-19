# Character palettes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each character brings its own palette. Choosing one re-themes all of Studio, and each character glows in its own colours: Cinder Kiln orange, Clinker blue, Gather aqua, Bisque Jun violet.

**Architecture:** The page's colours are Kiln CSS tokens, overridden per palette by `[data-palette]` blocks on `<html>`. An inline script sets the attribute before first paint; a small client listener keeps it in step with the chosen character. Canvases cannot read CSS, so a `Heat` value (ramp, glow, spark, bounce, glass) goes into every body through `bodyOf`. Home's glass reads the page's palette.

**Tech Stack:** Next.js App Router, Kiln CSS (`studio/design` → `kiln:sync`), three.js (creature), raw WebGL (Home glass), Playwright (mock mode).

**Spec:** `docs/superpowers/specs/2026-11-18-character-palettes-design.md`. Every colour value comes from its UI Contract. Read §1–§7 and the merge notes before Task 1.

## Global Constraints

- Never hand-edit `studio/web/src/kiln/kiln.css` or `studio/web/public/kiln/bundle.js`. Regenerate them with `bun run kiln:sync` (from `studio/web`).
- In `studio/web/src/creature/`, change only what the spec's merge notes list: `body.ts`, `index.ts`, `floating.ts`, `bodies.ts`, `stage.ts`.
- Every Kiln default equals today's literal. Cinder's room and a body made without `heat` look exactly as today.
- No unit-test suites (CLAUDE.md). The checks are: Playwright in mock mode, the token-set check in `kiln:sync`, and the grep in Task 5.
- No new words in the UI. The toast "This browser would not keep the choice." is unchanged.
- Never connect to the databases on 3306 or 4406. Everything here runs in mock mode.
- E2E in the new worktree: set `E2E_PORT=3262`. Otherwise Playwright reuses another checkout's server and tests that code.
- Commit on the feature branch only. Do not merge into the studio branch, push, or update the real Studio: that is the person's call at the end.

## Review Focus

1. **A new visitor (nothing stored, so Gather):** aqua room, and an aqua creature from its first frame. Today the first body is Gather made by name with Kiln heat, which would glow orange. → Task 3, `the live creature glows in the room's colour from its first frame`.
2. **Someone with only the old `studio-body = cinder` key:** this is also the e2e fixture's default. The room is Kiln's with no `data-palette`, so every existing spec keeps its orange. → Task 2, `nothing stored is Gather's room; the old cinder switch is Kiln's`.
3. **A light page in a non-Kiln room:** every token is light. The spike lost a button's text through a missing `--on-primary`. → Task 1's token-set check, plus Task 2, `a light page in each palette has light tokens`.
4. **Fast changes of mind:** Use Clinker, then Use Bisque, then Use Gather within a few hundred ms, while a cross-fade is still running. The page must end on Gather, with no transition left running. → Task 2, `quick choices end on the last one`.
5. **Home's glass when another tab changes character:** it recolours without a reload. → Task 4, `Home's glass follows the room, also from another tab`.

---

### Task 1: The palettes in Kiln (CSS), the person's marks, the token-set check

**Files:**
- Modify: `studio/design/screens/kiln/tokens.css` (Kiln theme blocks at lines 1 and 55; append palette blocks at the end)
- Modify: `studio/design/kiln/parts/00-core.css:24,26`, `parts/home.css:16,119`, `parts/navigation.css:134,178`
- Regenerate: `studio/design/kiln/bundle.merged.css`, then copy it over `studio/design/kiln/project/components/bundle.css`
- Modify: `studio/web/scripts/kiln-sync.mjs`
- Regenerate: `studio/web/src/kiln/kiln.css`, `studio/web/public/kiln/bundle.js` (the second should not change)
- Modify: `studio/design/kiln/README.md`
- Modify: `studio/web/src/components/studio/workspace/pointing.css` (`.s-point` line 11, `.s-point-band` line 55, `.s-point-n` line 62)
- Modify: `studio/web/src/app/(studio)/dev/creature/playground.css:8`

**Interfaces:**
- Produces: CSS tokens `--on-focus` and `--focus-edge` (new, on every theme and palette); `[data-palette="clinker"|"gather"|"bisque"]` on `<html>` re-themes the page; `kiln:sync` exits non-zero when the token sets differ.

- [ ] **Step 1: Make the worktree, install, commit the spec and the plan**

```bash
cd /home/festerduck/dev/chi/CodeCraftStarter
git worktree add ../CodeCraftStarter-palettes -b abdulrehman/2026-11-20-character-palettes abdulrehman/2026-11-05-studio-redesign
cp docs/superpowers/specs/2026-11-18-character-palettes-design.md ../CodeCraftStarter-palettes/docs/superpowers/specs/
mkdir -p ../CodeCraftStarter-palettes/docs/superpowers/plans && cp docs/superpowers/plans/2026-11-18-character-palettes.md ../CodeCraftStarter-palettes/docs/superpowers/plans/
cd ../CodeCraftStarter-palettes/studio/web && bun install && (cd e2e && bun install)
cd ../.. && git add docs/superpowers && git commit -m "docs(spec): character palettes: every character brings its own room"
```

All later paths are in `../CodeCraftStarter-palettes`.

- [ ] **Step 2: Add Kiln's two new tokens.** In `tokens.css`, add `--on-focus: #0b1220;` and `--focus-edge: transparent;` to both `:root, [data-theme="dark"]` and `[data-theme="light"]`. `#0b1220` is the pin text hard-coded in `pointing.css` today.

- [ ] **Step 3: Append the three palette block pairs** at the end of `tokens.css`. Use exactly these selectors (spec §1):

```css
[data-palette="clinker"], [data-palette="clinker"] [data-theme="dark"] { … }
[data-palette="clinker"][data-theme="light"], [data-palette="clinker"] [data-theme="light"] { … }
```

Do the same for `gather` and `bisque`. Each block declares all 38 tokens of its UI Contract table, with the values exactly as written there. Copy each table row by row; don't retype the values.

- [ ] **Step 4: Move raw orange onto `--ember`** in the six part rules. Each `rgba(255, 90, 0, A)` becomes `color-mix(in srgb, var(--ember) N%, transparent)`, where N = A × 100 (`.18` → `18%`, `.25` → `25%`, `.85` → `85%`, `.6` → `60%`). In sRGB this gives exactly today's colour in Kiln's room.

- [ ] **Step 5: Add the token-set check to `kiln-sync.mjs`**, before it writes anything:
  - From `tokens.css`, collect the `--name`s declared in each rule whose selector contains `[data-palette="X"]`.
  - Key each set by palette and theme. The theme is `light` when the selector contains `data-theme="light"`, else `dark`.
  - Throw if any set differs from the others. The error names the palette, the theme and the missing or extra tokens, e.g. `kiln-sync: gather/light lacks --on-primary`.
  - Throw too if fewer than 6 palette sets are found, so a selector typo fails instead of passing empty.

- [ ] **Step 6: Publish and sync**

```bash
cd studio/design/kiln && python3 merge.py && cp bundle.merged.css project/components/bundle.css
cd ../../web && bun run kiln:sync
```

Expected: `kiln-sync: src/kiln/kiln.css, public/kiln/bundle.js`. Then check `git diff src/kiln/kiln.css`. It must hold only:
- the palette blocks;
- the two new tokens, twice;
- the six `color-mix` lines.

Anything else means `bundle.css` had drifted from `parts/`. Stop and report it, don't commit it. Also check that `git diff --stat public/kiln/bundle.js` is empty.

- [ ] **Step 7: Prove the check bites.** Delete `--on-primary` from the gather light block, run `bun run kiln:sync`, and expect it to fail with a message naming `gather/light` and `--on-primary`. Put the token back and run the sync again: it passes.

- [ ] **Step 8: The person's marks.** In `pointing.css`:
  - `.s-point`, `.s-point-band` and `.s-point-n` each get `box-shadow: 0 0 0 1px var(--focus-edge)`. None has a box-shadow today. The hairline sits outside their `--focus` border.
  - `.s-point-n`: `color: #0b1220` becomes `color: var(--on-focus)`.
  - Update the comment on line 8 ("focus blue (the only blue in Kiln, never heat)"). It should now say the outline is the person's colour: blue in Kiln, ink with an edge in the other rooms.

- [ ] **Step 9:** In `playground.css:8`, `var(--ember, #ff5a00)` becomes `var(--ember)`.

- [ ] **Step 10: Add a "Palettes" section to the Kiln README.** It covers:
  - what a palette may change: the token list in spec §1;
  - the same-token-set rule, and that `kiln:sync` enforces it;
  - which character wears which palette;
  - the rule the values were made by (spec §1, "How the values were made");
  - a pointer to the spec's UI Contract.

- [ ] **Step 11: Commit**

```bash
git add studio/design studio/web/scripts/kiln-sync.mjs studio/web/src/kiln/kiln.css studio/web/src/components/studio/workspace/pointing.css "studio/web/src/app/(studio)/dev/creature/playground.css"
git commit -m "feat(kiln): a palette per character: clinker, gather, bisque blocks; the person's marks in ink with an edge"
```

---

### Task 2: Which palette the page is in

**Files:**
- Create: `studio/web/src/lib/studio/palette.ts`
- Modify: `studio/web/src/lib/studio/character.ts`
- Create: `studio/web/src/components/studio/palette-sync.tsx`
- Modify: `studio/web/src/components/kiln/kiln-script.tsx`
- Modify: `studio/web/src/app/layout.tsx`
- Modify: `studio/web/src/app/globals.css`
- Create: `studio/web/e2e/tests/palettes.spec.ts` (`desktop` project)
- Create: `studio/web/e2e/tests/palettes.creature.spec.ts` (`creature` project: `/characters` draws with WebGL)

**Interfaces:**
- Consumes: Task 1's `[data-palette]` blocks.
- Produces, from `lib/studio/palette.ts`, with no `'use client'` and no imports:
  - `CHARACTERS` and `type Character`, moved here from `character.ts`;
  - `CHARACTER_KEY = 'studio-character'`, `BODY_KEY = 'studio-body'`, `DEFAULT_CHARACTER: Character = 'gather'`;
  - `type Palette = 'kiln' | 'clinker' | 'gather' | 'bisque'`;
  - `PALETTE_OF: Record<Character, Palette>`;
  - `PALETTE_INIT: string`;
  - `applyPalette(p: Palette, fade?: boolean): void`.
- `character.ts` re-exports `CHARACTERS`, `Character` and `CHARACTER_KEY`, so its importers don't change.

- [ ] **Step 1: Write `palettes.spec.ts`**. It runs in the `desktop` project, with `test.use({ body: 'gather' })` so the fixture removes `studio-body`. Each test stores its character with `page.addInitScript((c) => localStorage.setItem('studio-character', c), name)`, and its theme with `localStorage.setItem('theme', 'dark' | 'light')`. Put the Contract values the tests read in a table at the top of the file. The tests:
  - `each character's room is on <html> before first paint`
    - Loop over the characters, in dark and light.
    - An init script records `document.documentElement.dataset.palette ?? null` at `DOMContentLoaded` into `window.__palette`.
    - Expect `gather → 'gather'`, `clinker → 'clinker'`, `bisque → 'bisque'`, `cinder → null`.
    - Expect `getComputedStyle(document.documentElement).getPropertyValue('--ember').trim()` to equal the Contract's `--ember` for that palette and theme. Cinder's is Kiln's `#ff5a00`.
  - `nothing stored is Gather's room; the old cinder switch is Kiln's`
    - With nothing stored, expect `'gather'`.
    - With the fixture's default (`body: 'cinder'`, which stores `studio-body = cinder`), expect no attribute.
  - `a light page in each palette has light tokens`
    - For clinker, gather and bisque in light, check `--on-primary` (`#ffffff`), `--canvas` and `--focus` against the Contract's light table.
  - `the build in progress glows in the room's colour`
    - Clinker dark on `/p/lumenweddings?view=build`.
    - The first `.k-live` computes `background-color` `rgb(43, 127, 255)`.
    - No element in the document has a computed `color`, `background-color`, `border-*-color` or `box-shadow` containing `255, 90, 0`.
  - `an inner dark log keeps the room's heat`
    - Clinker light, Technical view (`localStorage['studio.view'] = 'technical'`), build view.
    - The `[data-theme="dark"]` element inside the Technical build panel (`build-tech-panel.tsx`) computes `--ember` = `#2b7fff`.
  - `the person's marks are ink with an edge`
    - Gather dark, then gather light. Insert `<div class="s-point" data-on></div><span class="s-point-n">1</span>` into `body`.
    - `.s-point` `border-color` equals the room's `--focus` (`rgb(223, 229, 229)` dark).
    - Its `box-shadow` contains the `--focus-edge` colour (`rgba(11, 12, 15, 0.85)` dark, `rgba(255, 255, 255, 0.9)` light).
    - `.s-point-n` `color` equals `--on-focus`.
    - Tab onto the first button: its `outline-color` equals `--focus`.

- [ ] **Step 2: Run it and see it fail**

Run: `cd studio/web/e2e && E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.spec.ts --project=desktop`
Expected: FAIL. `window.__palette` is `null` where `'gather'` is expected.

- [ ] **Step 3: Write `lib/studio/palette.ts`.**
  - `PALETTE_OF`: `{ gather: 'gather', clinker: 'clinker', bisque: 'bisque', cinder: 'kiln' }`.
  - `PALETTE_INIT` mirrors `readCharacter`. Build it from the constants so it cannot drift:

```ts
export const PALETTE_INIT = `try{var c=localStorage.getItem(${JSON.stringify(CHARACTER_KEY)});if(${JSON.stringify(CHARACTERS)}.indexOf(c)<0)c=localStorage.getItem(${JSON.stringify(BODY_KEY)})==='cinder'?'cinder':${JSON.stringify(DEFAULT_CHARACTER)}}catch(e){c=${JSON.stringify(DEFAULT_CHARACTER)}}var p=${JSON.stringify(PALETTE_OF)}[c];if(p!=='kiln')document.documentElement.dataset.palette=p`;
```

  - `applyPalette(p, fade = false)`:
    - Keep the last palette asked for in a module variable. It starts as what `<html>` carries, or `'kiln'`.
    - Return at once when `p` equals it.
    - Otherwise record `p`, then set or remove `document.documentElement.dataset.palette` (remove it for `'kiln'`).
    - Do the set inside `document.startViewTransition(set)` only when `fade` is true, `startViewTransition` exists, and `matchMedia('(prefers-reduced-motion: reduce)')` does not match. Otherwise set at once.
    - Recording `p` before the deferred set is what stops the listener (Step 5) from setting the attribute instantly ahead of the fade's snapshot.

- [ ] **Step 4: Update `character.ts`.**
  - Import the moved names from `./palette` and re-export them.
  - Use `BODY_KEY` and `DEFAULT_CHARACTER` from there.
  - In `chooseCharacter`, after the `localStorage` writes succeed and before `subs.forEach`, call `applyPalette(PALETTE_OF[name], true)`.

- [ ] **Step 5: Write `palette-sync.tsx`** (`'use client'`): `export function PaletteSync(): null`. It holds one `useEffect(() => onCharacter(() => applyPalette(PALETTE_OF[readCharacter()])), [])`.
  - It does not use `useCharacter`. During hydration that returns the server snapshot (Gather), which would flash Gather's room for a person who chose someone else.
  - The inline script already set the first palette, so the listener only handles later changes.
  - Mount `<PaletteSync />` once in `app/layout.tsx`, inside `<body>`.

- [ ] **Step 6: Run the script before paint.** In `kiln-script.tsx`, add `<Script id="studio-palette" strategy="beforeInteractive">{PALETTE_INIT}</Script>` next to `studio-detail`, with the same eslint comment. If `each character's room is on <html> before first paint` still fails because the attribute arrives after `DOMContentLoaded`, render `<script dangerouslySetInnerHTML={{ __html: PALETTE_INIT }} />` as the first child of `<head>` in `layout.tsx` instead.

- [ ] **Step 7: The cross-fade's timing**, in `globals.css`:

```css
::view-transition-old(root), ::view-transition-new(root) { animation-duration: var(--dur-enter); animation-timing-function: var(--ease-out); }
```

- [ ] **Step 8: Write `palettes.creature.spec.ts`** (`test.use({ body: 'gather' })`, nothing stored). Before `goto`, an init script wraps `document.startViewTransition` to count calls in `window.__fades`. `Use X` appears only for the character being shown: first move the mouse onto its place (`.s-chars__place[data-character="x"]`), as `characters.creature.spec.ts` does, then click the button.
  - `choosing a character changes the room, and another tab follows`
    - Two pages in one context: A on `/characters`, B on `/`.
    - On A, click `Use Clinker`. Both `<html>` reach `data-palette="clinker"` (poll), B with no reload. A's `__fades` is 1, B's is 0.
    - `Use Cinder`: both lose the attribute.
    - `Use Gather`: both reach `'gather'`.
  - `quick choices end on the last one`
    - Show Clinker and click `Use Clinker`, then the same for Bisque and Gather, with no wait between them.
    - After 1 s, `data-palette` is `'gather'` and `document.getAnimations().length` is 0.
  - `no cross-fade under reduced motion`
    - `page.emulateMedia({ reducedMotion: 'reduce' })`, then click `Use Clinker`.
    - The attribute changes and `__fades` stays 0.

- [ ] **Step 9: Run both files and see them pass**

Run: `E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.spec.ts --project=desktop && E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.creature.spec.ts --project=creature`
Expected: all pass. In `the build in progress glows`, the no-orange scan passes because Task 1 moved the raw orange. A hit names the element: fix it at its source (a Kiln part goes through Task 1's Steps 4 and 6).

- [ ] **Step 10: Typecheck, then commit**

Run: `cd studio/web && ./node_modules/.bin/tsc --noEmit`. Expected: no errors.

```bash
git add studio/web/src/lib/studio studio/web/src/components/studio/palette-sync.tsx studio/web/src/components/kiln/kiln-script.tsx studio/web/src/app/layout.tsx studio/web/src/app/globals.css studio/web/e2e/tests/palettes.spec.ts studio/web/e2e/tests/palettes.creature.spec.ts
git commit -m "feat(studio): the room is the chosen character's palette, set before first paint, cross-faded on choosing"
```

---

### Task 3: The creature's hook, and the live creature in its colours

**Files:**
- Modify: `studio/web/src/creature/body.ts`, `index.ts`, `floating.ts`, `bodies.ts`, `stage.ts`
- Create: `studio/web/src/lib/studio/heat.ts`
- Modify: `studio/web/src/components/studio/characters/body-of.ts`, `manner.ts:46-83`
- Modify: `studio/web/src/hooks/use-cinder.ts`
- Modify: `studio/web/e2e/creature-kit.ts` (add `hotHues`)
- Modify: `studio/web/e2e/tests/palettes.creature.spec.ts`

**Interfaces:**
- Consumes: `Palette` and `PALETTE_OF` (Task 2).
- Produces, from `creature/body.ts`, re-exported from `creature/index.ts`:
  - `interface Heat { ramp: readonly string[]; glow: readonly [string, string]; spark: string; bounce: string; glass: readonly [string, string, string, string] }`;
  - `KILN_HEAT: Heat`;
  - `CreatureBody.heat?: Heat`.
- From `creature/floating.ts`:
  - `rampOf(heat: Heat): THREE.Color[]` (cached per `Heat` in a `WeakMap`);
  - `heatCol(h: number, out: THREE.Color, ramp?: THREE.Color[])`;
  - `glowDisc(heat: Heat): THREE.CanvasTexture`;
  - `FloatingParts.heat?: Heat`.
- `BODIES: Record<CreatureName, (heat?: Heat) => CreatureBody>`.
- `named(name: CreatureName, heat?: Heat): CreatureBody`.
- `HEAT: Record<Palette, Heat>` (`lib/studio/heat.ts`).
- `hotHues(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<{ n: number; share: Record<'orange' | 'aqua' | 'blue' | 'violet', number> }>` (`e2e/creature-kit.ts`).

- [ ] **Step 1: Add `hotHues` to `creature-kit.ts`.**
  - Take `page.screenshot({ clip })`, decode it on a scratch page's canvas (the way `film-kit.ts` `luma` does), and keep the pixels with HSL saturation ≥ .3 and lightness from .25 to .92.
  - `n` is their count. `share` is the fraction of them whose HSL hue falls in each family:
    - orange: [0, 60) or [330, 360);
    - aqua: [160, 200);
    - blue: [200, 235);
    - violet: [235, 300).

- [ ] **Step 2: Write the tests** in `palettes.creature.spec.ts`. For each, wait with `isShown(page, CREATURE)` and clip the creature's layer (`CREATURE`, `bodyBox`).
  - `the live creature glows in the room's colour from its first frame`
    - Nothing stored (Gather): `n` > 30, `share.aqua` ≥ .7, `share.orange` ≤ .05.
    - Clinker stored: `share.blue` ≥ .7.
    - Bisque stored: `share.violet` ≥ .7.
    - Take the clip from the first frame the creature layer shows, not after it settles.
  - `in another character's room Cinder never stands in`
    - Clinker stored, `delayChunks(page, 3000)`.
    - While the creature's code is held back, the Cinder layer (`CINDER`) computes `opacity` `0`. Then the creature shows.
    - With `cinder` stored, Cinder shows at opacity 1 and no creature layer is shown.

- [ ] **Step 3: Run them and see them fail**

Run: `E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.creature.spec.ts --project=creature -g "live creature|stands in"`
Expected: FAIL. Gather's `share.orange` is high, and Cinder shows at opacity 1 during the delay.

- [ ] **Step 4: Change `body.ts`.** Add `Heat` and `KILN_HEAT` (values: the spec's Contract, "Canvas heat", Kiln column; `ramp` is today's `HEAT` in `floating.ts:10`), and `readonly heat?: Heat` on `CreatureBody`. Keep the file's only three.js import type-only: Home's glass reaches `KILN_HEAT` through `lib/studio/heat.ts` (spec §4). Export `Heat` and `KILN_HEAT` from `index.ts`.

- [ ] **Step 5: Change `floating.ts`.**
  - Delete `HEAT`. Add `rampOf`.
  - `heatCol`'s third parameter defaults to `rampOf(KILN_HEAT)`, held in a module constant.
  - Add `glowDisc(heat)`, which builds today's GLOW disc from `heat.glow` with today's stops and alphas: `[0, glow[0] at .9]`, `[.4, glow[1] at .32]`, `[1, glow[1] at 0]`.
  - `floatingBody` returns `heat: p.heat`.

- [ ] **Step 6: Change `bodies.ts`.**
  - Each factory takes `heat: Heat = KILN_HEAT`, makes `const ramp = rampOf(heat)`, and passes `heat` to `floatingBody`.
  - `drawBisque`, `drawClinker` and `drawGather` take `ramp` (Gather also needs `heat`) as a fifth parameter. Their factory hands `makeFace` a closure over it, and every `heatCol` call passes `ramp`.
  - `lineMat` and `seamMat` start at `ramp[0]` instead of `0x5c2810`.
  - Gather's `uC0..uC3` come from `heat.glass`. `drawGather`'s white-hot `'#fff3d1'` becomes `heat.ramp[5]`.
  - Unchanged: `#efe8dc` (eye white) and `#2a0a04` (near-black throat).
  - `BODIES` gets its new type.

- [ ] **Step 7: Change `stage.ts`.**
  - `named(name, heat?)` → `BODIES[name](heat)`.
  - Build `GLOW` with `glowDisc(h)`, the sparks' colour from `h.spark`, and `env()`'s bottom panel from `h.bounce`, where `h = body.heat ?? KILN_HEAT`.
  - `setBody(next)`: when `(next.heat ?? KILN_HEAT) !== (body.heat ?? KILN_HEAT)`, rebuild in place:
    - dispose the old glow texture;
    - set the new one as `floor` and `halo`'s `map`, with `needsUpdate`;
    - `sparks.material.color.set(h.spark)`;
    - dispose `scene.environment` and set `env()` again.
  - `webglcontextrestored` already calls `env()`; it must use the current body's heat.
  - `dispose` frees the current glow texture.

- [ ] **Step 8: Write `lib/studio/heat.ts`**: `HEAT: Record<Palette, Heat>`, with `kiln: KILN_HEAT` and the other three from the Contract's Canvas heat columns. Import `KILN_HEAT` and `Heat` from `@/creature/body`, never from `@/creature` (that pulls in `live.ts`).

- [ ] **Step 9: `body-of.ts` and `manner.ts`.**
  - `bodyOf(name)` makes `const heat = HEAT[PALETTE_OF[name]]`, then `BODIES.gather(heat)`, or `withManner(BODIES[name](heat), MANNERS[name])`.
  - `withManner`'s returned object gains `heat: body.heat`.

- [ ] **Step 10: Change `use-cinder.ts`.**
  - **The first body:** load `@/creature` and `@/components/studio/characters/body-of` together.
    - Let `start` be `readCharacter()`, narrowed to a `CreatureName`. That branch only runs when the character is not Cinder; narrow `'cinder'` to `'gather'` for the type.
    - Set `wearing = start` and call `gather({ home, creature: bodyOf(start), onUnavailable: backToCinder })`.
  - **The stand-in:** where the creature is about to load (`!skip && !gaveUp && c.current() === k`), set `k.el.style.opacity = '0'`.
    - Use opacity, not `hidden`: Cinder's loop shows a hidden layer again (`hooks/character.ts:46`).
    - `swap` clears it when the creature takes over.
    - On the load's rejection path, set `k.el.style.opacity = ''` so Cinder shows.
    - `backToCinder` already goes through `swap`, which clears it.

- [ ] **Step 11: Run the tests and see them pass**, plus the creature specs that already exist:

Run: `E2E_PORT=3262 ./node_modules/.bin/playwright test --project=creature`
Expected: all pass. The fixture's default `body: 'cinder'` keeps the existing specs in Kiln's room. Specs using `body: 'gather'` now run in Gather's room. A spec that expected orange there is a real finding: report it, don't loosen the test.

- [ ] **Step 12: Typecheck, then commit**

Run: `cd studio/web && ./node_modules/.bin/tsc --noEmit`. Expected: no errors.

```bash
git add studio/web/src/creature studio/web/src/lib/studio/heat.ts studio/web/src/components/studio/characters studio/web/src/hooks/use-cinder.ts studio/web/e2e
git commit -m "feat(creature): a body's heat is a value; each character glows in its own palette, from the first frame"
```

---

### Task 4: The lineup and Home's glass

**Files:**
- Modify: `studio/web/src/components/studio/characters/lineup.ts:59,63-72,257-258`
- Modify: `studio/web/src/components/studio/home/glass.ts:46,81,130-131`
- Modify: `studio/web/e2e/tests/palettes.creature.spec.ts`

**Interfaces:**
- Consumes: `glowDisc`, `KILN_HEAT`, `CreatureBody.heat` (Task 3); `HEAT` (Task 3); `Palette` (Task 2); `hotHues` (Task 3).

- [ ] **Step 1: Write the tests.**
  - `each character on the lineup glows in its own colours`
    - `/characters` with nothing stored, so the room is Gather's. Wait for the lineup to be drawn, as `characters.creature.spec.ts`'s `ready` does.
    - Clip each `.s-chars__place[data-character=X]` with `hotHues`. Expect:
      - `clinker`: `share.blue` ≥ .7;
      - `gather`: `share.aqua` ≥ .7;
      - `bisque`: `share.violet` ≥ .7;
      - all three: `share.orange` ≤ .1. The lineup's reflected room stays warm (spec, My calls), so allow a little.
    - Then click Clinker (startle and sparks) and clip again within 300 ms: `share.blue` ≥ .7.
  - `Home's glass follows the room, also from another tab`
    - `/` with nothing stored: the glass's canvas (the one `glass()` mounts in `piece.tsx`'s host) has `share.aqua` ≥ .7.
    - A second page in the same context runs `localStorage.setItem('studio-character', 'clinker')`.
    - Poll the first page's glass until `share.blue` ≥ .7.

- [ ] **Step 2: Run them and see them fail**

Run: `E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.creature.spec.ts --project=creature -g "lineup|glass"`
Expected: FAIL. The glow and the glass are orange.

- [ ] **Step 3: Change `lineup.ts`.**
  - Replace the shared `GLOW` with a `Map<Heat, THREE.CanvasTexture>` filled by `glowDisc(body.heat ?? KILN_HEAT)`, one texture per heat.
  - Each holder's `halo` and `floor` use its body's texture. Its sparks' `PointsMaterial` color is `(body.heat ?? KILN_HEAT).spark`.
  - Dispose every texture in the map where `GLOW.dispose()` is today.
  - Don't change `env()`'s warm bounce (spec, My calls).

- [ ] **Step 4: Change `glass.ts`.**
  - Drop `uC0..uC3` from `COLOURS`.
  - Add `paint()`:
    - read the palette as `(document.documentElement.dataset.palette ?? 'kiln') as Palette`;
    - make sure the program is in use;
    - set `uC0..uC3` from `HEAT[palette].glass` through the existing `lin`.
  - Call `paint()` after the `COLOURS` loop. In the `MutationObserver`, call it before `kick()`, and add `'data-palette'` to `attributeFilter`.

- [ ] **Step 5: Run the tests and see them pass**

Run: `E2E_PORT=3262 ./node_modules/.bin/playwright test tests/palettes.creature.spec.ts --project=creature`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add studio/web/src/components/studio/characters/lineup.ts studio/web/src/components/studio/home/glass.ts studio/web/e2e/tests/palettes.creature.spec.ts
git commit -m "feat(studio): the lineup's glow is each character's own; Home's glass takes the room's palette"
```

---

### Task 5: Sweep, look, merge notes

**Files:**
- Create: `studio/web/e2e/tests/shots/palettes.spec.ts`
- Modify: `docs/superpowers/specs/2026-11-18-studio-characters-design.md` (its merge notes section)
- Modify: `docs/superpowers/specs/2026-11-18-character-palettes-design.md` (merge notes: the dry-run result)

- [ ] **Step 1: The grep check.** Run from `studio/web`:

```bash
grep -rn -E "ff5a00|ffb020|ff8a4c|ff8a1f|ffa040|5a1606|5c2810|255, ?90, ?0|255, ?138, ?31" src | grep -v -E "^src/kiln/kiln\.css:|^src/creature/body\.ts:|^src/components/studio/characters/lineup\.ts:.*panel\(6, 2, '#ff8a4c'"
```

Expected: no output. In `kiln.css`, hits are allowed only in Kiln's own theme blocks: check with `grep -n` that none falls inside a `[data-palette` block.

- [ ] **Step 2: The full suites**

```bash
cd studio/web && ./node_modules/.bin/tsc --noEmit && bun run lint
cd e2e && E2E_PORT=3262 ./node_modules/.bin/playwright test --project=desktop --project=creature
```

Expected: all pass. If a spec fails, run it once on `abdulrehman/2026-11-05-studio-redesign` (in `CodeCraftStarter-home` or a fresh worktree) to tell an old failure from a new one. Report old ones; fix new ones.

- [ ] **Step 3: The four rooms by eye.** Write `shots/palettes.spec.ts`:
  - For each character and each theme, shoot `/`, `/p/lumenweddings?view=build` (mid-build) and `/characters`: 24 PNGs, named `<page>-<character>-<theme>.png`, written where the `shots` project writes.
  - Run `E2E_PORT=3262 ./node_modules/.bin/playwright test --project=shots tests/shots/palettes.spec.ts` and look at every picture.
  - Compare against the approved comparison shots in the main checkout's `.superpowers/brainstorm/*/content/` (`build-cool-*.png` for Clinker, `build-gather-aqua-*.png`, `build-bisque-jun-*.png`).
  - Look for: orange anywhere in a non-Kiln room; a mark in the palette's colour; unreadable text; Cinder's room changed from today.

- [ ] **Step 4: Merge notes.** Copy the spec's "Merge notes: the creature's code" block into the merge notes section of `2026-11-18-studio-characters-design.md`.

- [ ] **Step 5: The merge dry-run**

```bash
git merge --no-commit --no-ff abdulrehman/2026-11-15-live-creature; git status --short; git merge --abort
```

Expected: no conflicts. The branch was one spec commit ahead on 2026-11-18. Record the result and the date under "Before landing" in the palettes spec.

- [ ] **Step 6: Commit**

```bash
git add docs studio/web/e2e/tests/shots/palettes.spec.ts
git commit -m "docs: character palettes: merge notes, dry-run with the live creature; shots of the four rooms"
```

Then hand over to superpowers:finishing-a-development-branch. Merging into the studio branch and updating the real Studio are the person's call.
