# Studio website styles: Cinematic, 3D Parallax, 3D WebGL

Date: 2026-11-15. Status: implemented; the cinematic style is described in more detail in
`2026-11-15-studio-cinematic-websites-design.md`.

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## The choice

The website interview shows three style cards (`studio/web/src/components/studio/site/experience.tsx`): **Cinematic**,
**3D Parallax**, **3D WebGL**. The person picks none, one, or several, stored as `brief.experience`: a list of
`'cinematic' | 'depth' | 'webgl'` in that order. Two or three make a **Premium** site:
`2026-11-15-studio-premium-styles-design.md`. (Until then it was one value, `'standard' | 'cinematic' | 'depth' |
'webgl'`; every stored brief still reads, as the list.)

- Only the person sets it. The interviewer's patches to `experience` (and the old `cinematic`) are dropped, and Explore
  keeps the stored value.
- A brief saved with `cinematic: true` reads as `experience: 'cinematic'` (a preprocess in `brief.ts`).
- With `standard`, every prompt, tool, design match and check is as before.

## One registry, the same seams for each style

`studio-shared/src/site/experience.ts` (`STYLES`, `styleOf`, `styleOfEffect`) gives each style:
- its card label and pitch;
- its effect ids (`CINEMATIC_EFFECTS`, `DEPTH_EFFECTS`, `WEBGL_EFFECTS` in `plan.ts`);
- its kit reference (`KIT-CINEMATIC.md`, `KIT-DEPTH.md`, `KIT-WEBGL.md`).

Everything else keys off `styleOf(brief)`:

| Seam | Where |
|---|---|
| Kit reference for look, inventor, writers, fixers, change agent | `kitDoc(brief)` in `builder/src/site/common.ts` |
| Plan prompt addenda | `stylePrompt('plan-content' \| 'plan-look' \| 'plan-compose' \| 'plan-family', brief)` → `prompt/site/<base>-<style>.md` |
| Kit pieces exist only on their style's sites | `STYLE_KIT` + `loadCheckContext(assets, checkOptions(slug, brief))` in `checker.ts` / `style.ts` |
| Plan checks | `pageWordProblems(…, style)` (a style's effects only on its sites); `cinematicProblems`, `depthProblems`, `webglProblems` in `plan-run.ts` |
| Design library | `card.experience` (old `card.cinematic` read as cinematic); a site is offered only designs of its own style |
| Media | `video:<key>` (cinematic) and `model:<key>` (WebGL) refs; a site's `videos.ts`, `models.ts`, `credits.ts` written by `scaffold.ts` (empty on other sites) |

## 3D Parallax (`studio/sitekit/src/kit/depth/*`)

Real 3D transforms with motion/react; no WebGL.
- **Pieces:** `DepthScene` (diorama hero), `DepthDolly` (fly-through), `TiltReveal`, `CardStack3D`, `Carousel3D` (scroll-turned
  ring), `Type3D`, `DepthFloor`.
- **Without JS or with reduced motion:** the server's HTML is the flat finished layout, and 3D is applied only once
  mounted and allowed (`useDepth`).
- **Phones:** depth is halved.
- **Plan rules:** the item counts each piece needs, one fly-through per site, at most three deep sections per page.
- **Gallery:** `/kit/depth`; measure with `bun run kit:fit --pages /kit/depth`.

## 3D WebGL (`studio/sitekit/src/kit/webgl/*`)

The showroom (products the visitor holds, turns, recolours and explores; uploads, Khronos, Sketchfab and AI sources; the
model studio) is described in `2026-11-15-studio-webgl-showroom-design.md`. What follows is the first version's scenes.

three.js 0.187 + @react-three/fiber 9.8 + @react-three/drei 10.7, added to the kit (`bun install` after merging).
- **Pieces:**
  - `Scene3D`: presets blob, glass, particles, waves, terrain, orbit and ribbons, in the site's colours, lit by
    Lightformers;
  - `Model3D`;
  - `SceneSection`: scroll-linked and pinned.
- **Isolation:** sites never import three; the checker refuses it.
- **Loading:** the R3F module (`canvas.tsx`) is `import()`ed when a scene nears the viewport and WebGL2 is available,
  within the page's WebGL budget (`window.__tpGl`).
- **Fallback:** a server-rendered still (a glow, or the model's render) shows without JS or WebGL, under reduced motion,
  with Save-Data on, or after context loss.
- **Off screen:** paused.
- **Models:** Poly Haven CC0 via `builder/src/site/model-source.ts`.
  - The catalogue is cached for a day.
  - The Plan agent calls `find_models` and `choose_model`.
  - Each model becomes a 1k glTF, then `gltf-transform optimize` (meshopt, WebP textures, under 2.5 MB), with Poly
    Haven's render as poster.
  - The footer shows `credits`.
- **Gallery:** `/kit/webgl` (with `?only=` for a look without a GPU). It is measured with
  `bun run kit:fit --pages /kit/webgl`; kit-fit sees the fallbacks.

## Verified (2026-11-15, replica Studio)

- **kit:fit:** passes with nothing left over on `/kit/depth` and `/kit/webgl` (12 looks, desktop and phone,
  still/no-JS/motion), and on `/kit/cinematic`. It still catches all 13 planted misfits.
- **Checker self-test:** 58 cases pass.
- **End to end:** five cinematic sites and six new ones, all built:
  - depth: Atelier Nord, Kumo Ryokan, Glasshouse & Co.;
  - WebGL: Lumen Audio, Orbital Labs, Maison Cerise (three Poly Haven models).
- **Kit fixes found by those builds**, now in the kit:
  - a scale-only layer losing its box;
  - word-only stack cards too tall;
  - pinned words taller than the screen;
  - dark words on the cinema tone;
  - a model behind the words.
