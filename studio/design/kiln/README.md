# Kiln: Studio's design system (sources)

Kiln is published as a claude.ai design-system artifact: https://claude.ai/artifact/5Mpg9EJwB8y7VJYkrP2Loi. This folder holds the sources it is built from, so the system can be rebuilt and changed without the artifact.

| Path | What |
|---|---|
| `project/` | Exactly what is published under the artifact's `project/`: the brand book (`README.md`), `tokens.json`, the index, and `components/` (each component's `preview.html` and `README.md`, the merged `bundle.css`, and the runtime `bundle.js`). |
| `parts/` | The stylesheet split by owner, in merge order: `00-core`, `01-cinder`, `conversation`, `brief`, `stage`, `navigation`, `home`, `technical`, then any newer part (`panes`, `write`). |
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
