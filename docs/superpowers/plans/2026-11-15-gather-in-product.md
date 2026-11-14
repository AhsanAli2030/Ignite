# Gather in the Product Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gather takes Cinder's place on Home and in the workspace, silently, with Cinder as the fallback.

**Architecture:** Every page already gets its character from one hook, `useCinder`. The hook starts Cinder at once, as today, then loads the creature and hands the page over to it. Pages hold one stable object that forwards to whichever body is current, so no driver changes and nothing a driver asked for is lost in the swap.

**Tech Stack:** Next 16, React 19, TypeScript, `three` 0.187.0 (lazy chunk, already installed), Kiln's `window.Kiln.cinder` and `Kiln.motion`, Playwright 1.64.1 in `studio/web/e2e`.

**Spec:** `docs/superpowers/specs/2026-11-15-live-creature-design.md` (the design, and its "UI Contract: the live creature"). This plan is its step 5a.

## Global Constraints

- Work in `/home/festerduck/dev/chi/CodeCraftStarter-creature`, branch `abdulrehman/2026-11-15-live-creature`. Do not push.
- No new dependency. Never commit a change to the root `bun.lock` (a plain `bun install` here rewrites it).
- Do not change `studio/design/kiln/tools/cinder-runtime.js`, `studio/web/public/kiln/bundle.js`, `studio/web/e2e/tests/cinder.spec.ts` or `studio/web/e2e/tests/motion.spec.ts`.
- Do not change the drivers' calls: `views/brief-view.tsx` (except the one selector in Task 1), `thread/plan-run.ts`, `thread/build-run.ts`, `thread/change.tsx`, `views/app-view.tsx`, `home/home-start.tsx`, `frame/workspace-frame.tsx`.
- No product layout change to make room for Gather. Allowed remedy: the value of a perch's `data-cinder-perch` (`left`, `center`, `right` or a pixel offset). Anything more is reported, not made.
- `three` must be in no first-load script of `/`, `/p/[slug]` or `/login`.
- No voice, no pointing, no initiative: those are later steps.
- The repo writes no unit tests for this; the checks are the Playwright spec in Task 2 and the sweep in Task 3.
- Commit messages in the repo's style (`feat(studio-web): …`), each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. **The creature's code arrives late, after Cinder has already been sent somewhere.** Gather appears where Cinder is working, in Cinder's mood; never two characters, never Gather at home while the work is elsewhere. Test in Task 2 (`late swap keeps the work`).
2. **The swap comes while the person is holding Cinder.** It waits until they let go. Test in Task 2 (`swap waits for a held Cinder`).
3. **The 3D context is lost twice in the middle of a run.** Cinder returns and carries on following what Gather followed. Test in Task 2 (`context lost twice`).
4. **Reduced motion.** The swap is a cross-fade with no glide. Test in Task 2 (`reduced motion`).
5. **The page is left before the creature's code arrives.** Nothing is shown on the next page that the next page did not ask for, and no error is thrown. Test in Task 2 (`left before it loads`).

---

## File structure

| File | Responsibility |
|---|---|
| `studio/web/src/hooks/character.ts` (new) | The stable object pages hold, and the handover between two bodies. No React, no DOM lookups |
| `studio/web/src/hooks/use-cinder.ts` (modify) | The hook: starts Cinder, loads the creature, swaps, falls back. The body preference. The two selectors other files need |
| `studio/web/src/components/studio/views/brief-view.tsx:382` (modify) | Uses the shared hit selector |
| `studio/web/src/app/(studio)/dev/kiln/gallery.tsx:620`, `dev/creature/playground.tsx:58` (modify) | Ask for Cinder only |
| `studio/web/e2e/fixtures.ts`, `playwright.config.ts` (modify), `e2e/tests/creature.spec.ts` (new) | Checks |
| `studio/web/src/creature/README.md` (new), `studio/design/kiln/project/components/Cinder/README.md` (modify) | Docs |

---

### Task 1: The hook hands the page to Gather

**Files:**
- Create: `studio/web/src/hooks/character.ts`
- Modify: `studio/web/src/hooks/use-cinder.ts`
- Modify: `studio/web/src/components/studio/views/brief-view.tsx:382`
- Modify: `studio/web/src/app/(studio)/dev/kiln/gallery.tsx:620`
- Modify: `studio/web/src/app/(studio)/dev/creature/playground.tsx:58`

**Interfaces:**
- Consumes: `live(o: LiveOptions): Promise<CreatureLive>` and `CreatureUnavailable` from `@/creature`; `window.Kiln.cinder.live({ home }): KilnCinderLive`; `KilnCinderLive` from `studio/web/src/kiln/kiln.d.ts`.
- Produces:
  - `character.ts`: `makeCharacter(first: KilnCinderLive): { api: KilnCinderLive; swap(next: KilnCinderLive): void; current(): KilnCinderLive }`
  - `use-cinder.ts`: `useCinder(home: string, opts?: { only?: 'cinder' }): CinderApi | null` (signature otherwise unchanged), `cinderNow()`, `liveCinderShown()`, `useLiveCinderShown()` (unchanged names), `LIVE_HIT: string`, `BODY_KEY = 'studio-body'`.

- [ ] **Step 1: Write `makeCharacter` in `studio/web/src/hooks/character.ts`**

`api` is one object for the life of the page. Each method of `KilnCinderLive` forwards to the current body; `dozeAfter` and `homeSelector` are accessors that read and write the current body; `el` and `state()` read it. The object remembers the last `follow(target, opts)` it was given (cleared by `follow(null)`, `home()` and `work()`).

`swap(next)` does, in order:
1. reads `const s = current.state()`;
2. `current.hush()`, `current.follow(null)`;
3. `next.homeSelector = current.homeSelector`, `next.dozeAfter = current.dozeAfter`, `next.mood(s.mood)`;
4. places `next` without a trip: `next.sit(s.work ?? s.perch)` when one of them is connected, then `void next.work(s.work, { mood: s.mood })` when `s.work` is set;
5. replays the remembered `follow`;
6. `current.el.hidden = true`, `next.el.hidden = false`;
7. makes `next` the current body.

- [ ] **Step 2: Rewrite `useCinder` in `studio/web/src/hooks/use-cinder.ts`**

Keep the module-level store and `useSyncExternalStore` as they are; `live` now holds a character's `api`.

- `BODY_KEY = 'studio-body'`. The creature is skipped when `opts.only === 'cinder'` or `localStorage.getItem(BODY_KEY) === 'cinder'` (read inside `try`; a throw means "not skipped").
- `LIVE_HIT = '.k-cinder-live__hit, .k-creature__hit'`.
- `liveCinderShown()` is true for `.k-cinder-layer:not([hidden]), .k-creature-layer:not([hidden])`.
- In the layout effect: start Cinder exactly as today and make the character from it (once per document; a later page reuses it and sets `homeSelector`). Unhide the current body's layer.
- Unless skipped: `import('@/creature')`, then `live({ home, onUnavailable })`. When it resolves: if the effect was cleaned up meanwhile, set `creature.el.hidden = true` and stop; otherwise wait until `character.current().state().pressed` is false (check on each animation frame), then `swap(creature)` and notify subscribers. A rejection is caught and ignored: Cinder stays.
- `onUnavailable`: `swap(cinder)` and notify.
- Cleanup: hide the current body's layer and notify, as today.
- A page that mounts after the creature already took over gets the creature at once (no Cinder flash): if the character's current body is the creature, only `homeSelector` is set and its layer unhidden.

- [ ] **Step 3: Point the three call sites at the new names**

- `brief-view.tsx:382`: `closest?.(LIVE_HIT)` in place of the literal `.k-cinder-live__hit`.
- `gallery.tsx:620`: `useCinder('#thread .k-composer', { only: 'cinder' })`.
- `playground.tsx:58`: `useCinder(HOME, { only: 'cinder' })`.

- [ ] **Step 4: Check types, lint and the first load**

Run in `studio/web`: `./node_modules/.bin/tsc --noEmit -p .` and `./node_modules/.bin/eslint src/hooks src/components/studio/views/brief-view.tsx "src/app/(studio)/dev"`.
Expected: no errors.

Run: `NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299 ./node_modules/.bin/next build`, then confirm no first-load script of `/`, `/p/[slug]` or `/login` contains the string `WebGLRenderer` (grep the chunks listed for those routes in `.next/app-build-manifest.json`, or the build's equivalent).
Expected: build passes; no match.

- [ ] **Step 5: Commit**

```bash
git add studio/web/src/hooks "studio/web/src/app/(studio)/dev" studio/web/src/components/studio/views/brief-view.tsx
git commit -m "feat(studio-web): Gather takes Cinder's place through the one hook"
```

---

### Task 2: Checks for the swap

**Files:**
- Modify: `studio/web/e2e/fixtures.ts` (near line 88, where `auth-storage` is seeded)
- Modify: `studio/web/e2e/playwright.config.ts`
- Create: `studio/web/e2e/tests/creature.spec.ts`

**Interfaces:**
- Consumes: `BODY_KEY = 'studio-body'`, the classes `.k-cinder-layer`, `.k-creature-layer`, `.k-creature`, `.k-creature__hit`; the fixtures' scenario seeding as `home.spec.ts` and `build-view.spec.ts` use it.
- Produces: a fixture option `body: 'cinder' | 'gather'` (default `'cinder'`); a Playwright project `creature`.

- [ ] **Step 1: Default every existing spec to Cinder**

In `fixtures.ts`, add the option `body` (default `'cinder'`). When it is `'cinder'`, `page.addInitScript` sets `localStorage['studio-body'] = 'cinder'`; when `'gather'`, it removes the key. Existing specs then run exactly as before.

- [ ] **Step 2: Add the `creature` project**

In `playwright.config.ts`: a project `{ name: 'creature', testMatch: /creature\.spec\.ts$/, use: { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } }`; add `/creature\.spec\.ts$/` to the `desktop` project's `testIgnore`; include `'creature'` in the `runs(...)` call that starts the `next dev` server.

- [ ] **Step 3: Write `creature.spec.ts`** with `test.use({ body: 'gather' })` and these tests

Helpers in the file: `shown(page, layer)` = the layer exists, has no `hidden` attribute, and its body's opacity is above 0.9; `bodyBox(page)` = the bounding box of `.k-creature__hit`; `above(box, perchBox)` = the box's bottom is within 24 px above the perch's top edge and its centre x is inside the perch.

| Test | Steps | Asserts |
|---|---|---|
| `Home: Gather takes over` | open `/` | within 10 s `shown('.k-creature-layer')`; `.k-cinder-layer` has `hidden`; `bodyBox` is `above` the composer |
| `forced to Cinder` | `body: 'cinder'`, open `/`, wait 3 s | `shown('.k-cinder-layer')`; no `.k-creature-layer` in the document |
| `no 3D: Cinder stays` | init script makes `HTMLCanvasElement.prototype.getContext` return `null` for `webgl` and `webgl2`; open `/`, wait 3 s | `shown('.k-cinder-layer')`; no visible `.k-creature-layer`; no page error |
| `late swap keeps the work` | open a workspace in a building scenario (as `build-view.spec.ts` seeds it); once `.k-cinder-layer` is shown, delay every `/_next/static/chunks/*.js` request by 3 s with `page.route` | after the swap, `bodyBox` is `above` the page being built (the current `.s-fm-node[data-state="firing"]`, or the perch the build view marks as current), not above the composer; exactly one of the two layers is shown at every sampled moment (sample every 100 ms across the swap) |
| `swap waits for a held Cinder` | same delay; press and hold on `.k-cinder-live__hit` before the chunk arrives; wait 4 s; release | while held, `.k-cinder-layer` is shown and `.k-creature-layer` is not; within 2 s of release, `.k-creature-layer` is shown |
| `context lost twice` | workspace in the building scenario, after the swap: `canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()` on `.k-creature canvas`, wait 1.5 s, lose it again | `shown('.k-cinder-layer')`; `.k-creature-layer` hidden or gone; Cinder's body is above the page being built; no page error |
| `reduced motion` | `page.emulateMedia({ reducedMotion: 'reduce' })`, open `/` | across the swap, the creature's box never moves more than 2 px between samples once it is shown |
| `left before it loads` | same delay; open `/`, then navigate to `/settings` before the chunk arrives; wait 5 s | no visible `.k-creature-layer` and no visible `.k-cinder-layer` on Settings; no page error; no console error |
| `route change` | open `/`, wait for the swap, open a project | exactly one layer shown; within 2 s `bodyBox` is `above` the workspace's composer (or its folded rail's foot) |
| `static marks step aside` | workspace in a needs-help scenario (as `resilience.spec.ts` or `frame.spec.ts` seeds an ErrorCard), after the swap | the ErrorCard contains no `.k-cinder` mark |

- [ ] **Step 4: Run it**

Run in `studio/web/e2e`: `E2E_PORT=3260 ./node_modules/.bin/playwright test --project=creature`
Expected: 10 passed.

- [ ] **Step 5: Run the existing checks once**

Run: `E2E_PORT=3260 ./node_modules/.bin/playwright test --project=desktop`
Expected: the same result as on the commit before Task 1 (run it there first if the baseline is not known, and report any difference; do not fix an unrelated failure).

- [ ] **Step 6: Commit**

```bash
git add studio/web/e2e/fixtures.ts studio/web/e2e/playwright.config.ts studio/web/e2e/tests/creature.spec.ts
git commit -m "test(studio-web): Gather's swap, fallback and handover"
```

---

### Task 3: Every product screen with Gather on it, and the docs

**Files:**
- Create: `studio/web/e2e/tests/shots/creature-sweep.spec.ts`
- Modify (only if the sweep requires it): the `data-cinder-perch` value on the perch that fails
- Create: `studio/web/src/creature/README.md`
- Modify: `studio/design/kiln/project/components/Cinder/README.md` (the "Rules" list under "The live Cinder")

**Interfaces:**
- Consumes: the `creature` project's launch arguments and `body: 'gather'` from Task 2.
- Produces: frames under `studio/web/e2e/out/creature-sweep/`, one folder per screen.

- [ ] **Step 1: Write the sweep** as a spec in `tests/shots/` (the `shots` project), using the launch arguments of the `creature` project and `body: 'gather'`

For each screen below, in dark and in light, at 1440×900 and at 1024×768: wait for the swap, save a screenshot, and assert:
- `.k-creature__hit`'s box is fully inside the viewport;
- it intersects the box of no `button, a, input, textarea, [role="button"], .k-mention, .k-briefpiece` that is visible;
- its centre is within 240 px of the perch the screen sends it to (the composer when the screen sends it nowhere).

Screens, seeded as the existing specs seed them: Home (first visit, and with projects); Brief mid-interview (waiting by the question's piece); Brief ready; Plan while planning (on the node being planned) and Plan ready; Build while building (on the current page) and built; App live, App asleep (on the sleep card), needs-help (on the error text); a website project's Brief and Plan; the conversation folded to its rail.

- [ ] **Step 2: Run it and look at every frame**

Run: `E2E_PORT=3260 ./node_modules/.bin/playwright test --project=shots creature-sweep`
Expected: all pass. For a failure, first look at the frame. If Gather is in a sensible clear place but far from the perch, change that perch's `data-cinder-perch` value and re-run. If no value of the attribute gives it a clear place within 240 px, leave the code alone and list the screen in the report with its frame.

- [ ] **Step 3: Record one swap as frames**

In the same spec: on the building workspace, capture `.k-creature canvas` and the Cinder layer every animation frame from 300 ms before the swap to 600 ms after (the `film-kit.ts` helper does this for Cinder). Save the strip. Assert no frame shows both characters above 0.5 opacity, and none shows neither for longer than 120 ms.

- [ ] **Step 4: Write the docs**

`studio/web/src/creature/README.md`, at most 60 lines: what the creature is; that pages reach it only through `useCinder`; the `CreatureBody` contract and what a new body implements; how to force Cinder (`localStorage['studio-body'] = 'cinder'`); the playground's route; the failure paths.

In Cinder's README, under the live Cinder's "Rules", add one rule: on Home and in the workspace Gather takes the live Cinder's place when 3D can run, through the same calls; the live Cinder is what shows until Gather is ready and whenever it cannot run; "one per page" counts both.

- [ ] **Step 5: Commit**

```bash
git add studio/web/e2e/tests/shots/creature-sweep.spec.ts studio/web/src studio/design/kiln/project/components/Cinder/README.md
git commit -m "feat(studio-web): Gather on every product screen, checked and documented"
```

**Report for this task:** the screens that passed, each perch value changed and why, each screen where Gather has no clear place (with its frame's path), and the path of the swap strip.
