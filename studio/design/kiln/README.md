# Kiln: Studio's design system (sources)

Kiln is published as a claude.ai design-system artifact: https://claude.ai/artifact/5Mpg9EJwB8y7VJYkrP2Loi. This folder holds the sources it is built from, so the system can be rebuilt and changed without the artifact.

| Path | What |
|---|---|
| `project/` | Exactly what is published under the artifact's `project/`: the brand book (`README.md`), `tokens.json`, the index, and `components/` (each component's `preview.html` and `README.md`, the merged `bundle.css`, and the runtime `bundle.js`). |
| `parts/` | The stylesheet split by owner, in merge order: `00-core`, `01-cinder`, `conversation`, `brief`, `stage`, `navigation`, `home`, `technical`, then any newer part, in name order (`ask`, `panes`, `write`). |
| `gen_*.py` | Generators that write each group's `preview.html` and `README.md`. `brief_heights.json` holds the measured card heights for the brief group. |
| `tools/` | `mkbundle.mjs` builds `bundle.js` from the Phosphor Light icon set (`ph-light.json`, made by `ph.mjs`) the spring and projection helper, `Kiln.motion` (`motion-runtime.js`), the Cinder runtime (`cinder-runtime.js`) and the writing runtime, `Kiln.write` (`write-runtime.js`); `mkbundle.mjs` itself holds the small runtime pieces (tooltips, `Kiln.swap`, the Segmented pill `Kiln.seg`, `Kiln.crossfade`, `Kiln.byKey`). `tokcss.mjs` compiles `tokens.json` to CSS the way the artifact does. `harness.mjs` renders every preview headless for checking. |
| `BRIEF.md`, `POLISH.md` | The briefs the component and polish passes were built from: conventions, writing rules and checks. |
| `prototypes/` | The approved explorations: the workspace motion prototype, the type and colour trial, the mascot directions, Cinder, and `characters/` (Gather and Bisque, v4: `index.html` with the shared light and touch in `stage()`, `gather.js`, `bisque.js`, and the builders' notes in `notes/`). Open `index.html` from disk in Chromium; its scene buttons replay every behaviour. |

## Rebuilding

The tools were written for a working folder in which `kiln3/` mirrors this folder (`kiln3/project`, `kiln3/parts`, the generators) and `shot/` holds the tools with `playwright` and `@phosphor-icons/core` installed. Recreate that layout, then:

1. Run a generator (`python3 kiln3/gen_<group>.py`) after changing a group.
2. Run `node tools/mkbundle.mjs` (from `design/kiln`, or anywhere: it reads its parts from `tools/` and writes `project/components/bundle.js`) after changing icons or the runtime, then `bun run kiln:sync` in `studio/web` to vendor it.
3. Run `node shot/harness.mjs <Component> --out=shot/<dir>` to render. It loads the tokens, `bundle.css` and every `parts/*.css`, so while you work, `project/components/bundle.css` should hold only the font `@import`.
4. To publish, run `python3 kiln3/merge.py`: it writes the `@import` line and `parts/*.css`, in the order above, to `kiln3/bundle.merged.css`, which is published as `components/bundle.css`.

## Porting to studio/web

The React app ports these specimens exactly:
- tokens into `globals.css` under the shadcn token names;
- Schibsted Grotesk and JetBrains Mono;
- Phosphor icons in the Light weight;
- each `k-` component becomes a React component with the same states, motion and `data-*` hooks its README lists;
- Cinder becomes a component around the same runtime logic.

## Palettes

Each character wears a palette, and the whole of Studio takes it. `<html>` carries `data-palette` next to `data-theme`; the blocks are in `screens/kiln/tokens.css`, after Kiln's own two theme blocks.

| Character | Palette | Heat hue (OKLCH) |
|---|---|---|
| Cinder | `kiln` (the tokens above: no attribute block) | 40 |
| Gather | `gather` | 259 |
| Bisque | `bisque` | 292 |

- **What a palette may change:** the heat (`--ember`, `--amber`, `--spark`, `--ember-soft`, `--ember-text`, `--on-ember`, `--shadow-heat`; `--stage-ember-text` and `--stage-ember-soft`, the heat on the always-dark stage); the person's colour (`--focus`, `--on-focus`, `--focus-edge`); and the room (`--canvas`, the `--surface*`, `--line*` and `--text*` sets, `--ink`, `--primary`, `--primary-hover`, `--on-primary`, `--tooltip`, `--on-tooltip`, the `--stage*` neutrals). Status colours, the other shadows, `--usage-*`, spacing, type and motion stay Kiln's.
- **Same token set in every block.** A palette has a dark and a light block, and the first selector also matches a light page at the same specificity as Kiln's `[data-theme="light"]`. So both blocks declare exactly the same tokens (the light one then wins on every one), and every palette declares the same set as every other (a token one forgets shows Kiln's warm value). `bun run kiln:sync` throws, naming the palette, the theme and the token, when the sets differ or one of the four (gather and bisque, each dark and light) is missing.
- **Heat is `--ember`.** Component CSS never writes the orange as a literal: it uses `var(--ember)`, or `color-mix(in srgb, var(--ember) N%, transparent)` for a tint. In Kiln's room that is exactly the old colour.
- **Heat inside the open question.** In the interview's open question (`ask`), the room's heat is also on what the person is about to hand over: a hovered or checked tile, the dial's thumb, the send button. Everywhere else heat still means "being made".
- **How the values were made** (Gather's room, approved as Clinker's before it took the name, is the reference). In OKLCH, each room token keeps Gather's lightness and chroma and takes the palette's hue; white stays white. The heat tokens sit at Kiln's lightness steps in the palette's hue, chroma clamped to sRGB; `--amber` and `--spark` take a partner hue (Bisque +25). Gather's values are the ones Clinker's room was approved with, moved over unchanged (`docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md` §11.2). `--focus` is the room's `--text`: the person's marks are ink with a hairline of the opposite tone (`--focus-edge`). Make a fourth palette by the same rule.
- **The values, with their contrast checks and the canvas heat ramps:** `docs/superpowers/specs/2026-11-18-character-palettes-design.md`, "UI Contract: palettes".

## Gather and Bisque are not Kiln's CSS

Cinder is Kiln's: its sprite, runtime and styles (`parts/01-cinder.css`) are here, and stay as they are. Gather and Bisque are drawn in 3D in `studio/web/src/creature/` (its README is the reference) and take only three things from Kiln: the creature's layer, body and hit box (`.k-creature-layer`, `.k-creature`, `.k-creature__hit`, in `parts/01-cinder.css`, with the 180 ms opacity fade that a hidden layer and a seat lost or regained both use), `Kiln.motion` (springs, gravity and drag: no tweens), and the palette tokens above.

- **What the characters add lives in studio/web, not in a part.** The stage's two layers beside the creature's (`div.k-creature-backdrop`, which holds Gather's backdrop blur, and `div.k-creature-front`, which holds its flying spark) are styled inline by `creature/stage.ts` and `creature/frost.ts`. The light and touch layer (`lib/studio/touch.ts`) is one inline `div` at z 28 (`calc(var(--layer-cinder, 30) - 2)`: under the creature's layer at 30 and Bisque's scan at 29, so a pool lies under what casts it; the landings are at 69 and the sparks at 70). Landings, beads, rings and marks are `thread/fling.css` (`.s-land`), `thread/play.css` and `thread/play-bisque.css` (`.s-orbits`). `kiln.css` and `public/kiln/bundle.js` are generated by `bun run kiln:sync`: never edit them, and do not put a character's styles in a part.
- **Why the blur sits beside the layer.** `.k-creature-layer` is clipped and faded by opacity on some pages, and in Chromium an ancestor with `clip-path`, `opacity` below 1, a `filter` or a `mask` is a backdrop root: a blur inside it blurs nothing behind it. Do not put any of these on the frost's own container or on an ancestor of it.
- **The heat tokens reach the characters.** A character's glow and its sparks read the room's heat (`--ember`, `--amber`, `--spark`); a spark Gather throws in another character's room keeps Gather's blue through `--tint`, `--ember` and `--spark` set on its own bits' layer (`creature/frost.ts` `tintBits`).
- **`src/kiln/kiln.d.ts` is hand-written** and has to name every call the creature adds to `KilnCinderLive` (`cue`, `top`, `mouth`, `at`, `reach`, `emote`, and `rest` in `state()`): a call missing there is `undefined` for a page, and no type check says so.
- **Colour measurements.** A spec that measures a character's colour (`e2e/creature-kit.ts` `hotHues`) reads Gather twice. At rest its frosted glass reads blue (about .96 to .998 blue, over a thousand pixels), so at least .7 blue is required. After a poke, hot, its frames lean toward the paler end of the heat ramp (between `#5cc8ff`, hue 200, which the specs' hue families count as blue, and `#e6f6ff`: pixels such as 127,234,255, hue 190, which they count as aqua; up to .39 aqua, as little as .61 blue), so hot it requires blue plus aqua of at least .95, and no orange or violet.
