# Kiln: Studio's design system (sources)

Kiln is published as a claude.ai design-system artifact: https://claude.ai/artifact/5Mpg9EJwB8y7VJYkrP2Loi. This folder holds the sources it is built from, so the system can be rebuilt and changed without the artifact.

| Path | What |
|---|---|
| `project/` | Exactly what is published under the artifact's `project/`: the brand book (`README.md`), `tokens.json`, the index, and `components/` (each component's `preview.html` and `README.md`, the merged `bundle.css`, and the runtime `bundle.js`). |
| `parts/` | The stylesheet split by owner, in merge order: `00-core`, `01-cinder`, `conversation`, `brief`, `stage`, `navigation`, `home`, `technical`, then any newer part, in name order (`ask`, `panes`, `write`). |
| `gen_*.py` | Generators that write each group's `preview.html` and `README.md`. `brief_heights.json` holds the measured card heights for the brief group. |
| `tools/` | `mkbundle.mjs` builds `bundle.js` from the Phosphor Light icon set (`ph-light.json`, made by `ph.mjs`) the spring and projection helper, `Kiln.motion` (`motion-runtime.js`), the Cinder runtime (`cinder-runtime.js`) and the writing runtime, `Kiln.write` (`write-runtime.js`); `mkbundle.mjs` itself holds the small runtime pieces (tooltips, `Kiln.swap`, the Segmented pill `Kiln.seg`, `Kiln.crossfade`, `Kiln.byKey`). `tokcss.mjs` compiles `tokens.json` to CSS the way the artifact does. `harness.mjs` renders every preview headless for checking. |
| `BRIEF.md`, `POLISH.md` | The briefs the component and polish passes were built from: conventions, writing rules and checks. |
| `prototypes/` | The approved explorations: the workspace motion prototype, the type and colour trial, the mascot directions, and Cinder. |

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
