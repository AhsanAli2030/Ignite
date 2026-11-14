
## 3D WebGL pieces

This site is **3D WebGL**: the person asked for real 3D, drawn live with three.js. These pieces are for it alone; three.js
itself is never imported (the kit draws it). Each scene loads only when it comes near the screen, takes the site's own
colours, and has a still in the server's HTML: a glow in those colours for a drawn scene, the model's render for a model.
Without WebGL or JavaScript, and under reduced motion, that still is what shows. Two scenes on a page at most.

- `Scene3D({ preset, seed?, intensity?, textAt? })`: a 3D scene drawn behind a section. Put it first inside a `Section`
  (tone `cinema` for a dark stage, or the site's own) and the words after it, `relative`. `preset`:
  - `blob`: a glossy form slowly changing shape, in the accent: bold, product, creative studios.
  - `glass`: glass shapes refracting the accent: premium, tech, beauty.
  - `particles`: a turning galaxy of points: data, science, space, music, night.
  - `waves`: a field of columns rising and falling: sound, energy, finance, sport.
  - `terrain`: a lit landscape gliding under a wire grid: travel, outdoors, maps, engineering.
  - `orbit`: soft shapes floating and turning: friendly, playful, education, kids, wellness.
  - `ribbons`: tubes looping in space: fashion, design, flow, fluid things.
  `seed` changes the arrangement; `intensity` 0.5 calm to 1.5 strong; `textAt` (left, right, center) puts a veil where
  the words sit so they read.
- `Model3D({ src, autoRotate?, scrollRotate?, aspect? })`: a real 3D object the plan chose (`model:<key>`), lit and
  turning, in a box of its own (`aspect` '1/1' default, '4/5', '16/9'). Beside the words in a two-column layout, never
  behind them.
- `SceneSection({ preset? | model?, align?, textAt?, width?, children })`: the scroll moves the scene. The section pins and
  scrolling turns the model, or carries the drawn scene through its motion, while the words stay in front. Once on a
  site, never first on a page. Its own section, on the cinema tone. No `overflow-hidden` on any ancestor. Its words must
  fit one screen while it is pinned: a heading at `text-title` size (not `text-display`) and a line or two; anything
  longer goes in the next section (words that don't fit make it a plain, unpinned section).

On `SceneSection` (and the other pieces that set the cinema tone), the words are already light: use `text-ink` and
`text-muted`, or no colour class, never `text-canvas`. With a model, put the words on one side (`textAt` left or right,
the words in that half): the model stands in the other half.

In a section's `motion`: scene-3d → `Scene3D` with the preset the composition names, model-3d → `Model3D` with the
section's `model:` from its `media`, scene-scroll → `SceneSection` (with the section's `model:` if it has one, otherwise
the preset the composition names). `model:` ids exactly as the plan gives them.

The models are Poly Haven's, whose licence asks for a credit: the footer shows every line of
`import { credits } from '@/site/credits'` (a `string[]`), small, in the footer's quiet text.

An opening fits the first screen: at 1440 × 900 and on a phone, its heading, line and main action are all in view. Keep
the words clear of the brightest part of a scene (use `textAt`), and calm sections between the 3D ones.
