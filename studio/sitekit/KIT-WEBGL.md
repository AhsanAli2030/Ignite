
## 3D WebGL pieces

The person chose **3D WebGL** for this site: real 3D, drawn live with three.js. These pieces exist only on a site whose
person chose it; three.js itself is never imported (the kit draws it). Every piece loads its 3D only when it nears the
screen, takes the site's own colours, and has a still in the server's HTML: a glow for a drawn scene, the model's render
for a model, with its words, features and colourways as real text and buttons. Without WebGL or JavaScript that still is
what shows. The pieces that show a product are **handled by the visitor**: dragged (or swiped sideways) to turn, pinched
or buttoned to zoom, turned to a view, a feature, a colourway. Under reduced motion they still draw, but nothing moves
unless the visitor moves it.

Models are `model:<key>` exactly as the plan gives them. A model's colourways ("looks") and features ("hotspots") were
set by the plan on the model itself: pieces show them without being told; a `look` prop is one of those names.

### The scenes (no product)
- `Scene3D({ preset, seed?, intensity?, textAt? })`: a scene drawn behind a section, leaning towards the pointer. Put it
  first inside a `Section` (tone `cinema` for a dark stage, or the site's own) and the words after it, `relative`.
  `preset`: `blob` (a glossy form changing shape: bold, product, studios), `glass` (glass over the accent: premium, tech,
  beauty), `particles` (a turning galaxy: data, science, music, night), `waves` (columns rising and falling: sound,
  energy, sport), `terrain` (a landscape under a wire grid: travel, outdoors, engineering), `orbit` (soft shapes floating:
  friendly, playful, kids, wellness), `ribbons` (looping tubes: fashion, flow), `pedestal` (a form turning on a plinth:
  a launch, a product to come), `liquid` (glossy drops, one following the pointer: drinks, cosmetics, fluid, playful
  luxury), `crystal` (glass shards round a glow: jewellery, fragrance, premium). `seed` changes the arrangement;
  `intensity` 0.5 calm to 1.5 strong; `textAt` (left, right, center) veils where the words sit.
- `SceneSection({ preset? | model?, align?, textAt?, width?, children })`: the scroll moves the scene: the section pins
  and scrolling turns the model, or carries the drawn scene, while the words stay. Once on a site, never first on a page.
  Its own section, cinema tone; no `overflow-hidden` on any ancestor. Its words fit one screen: a heading at
  `text-title` size and a line or two.

### The showroom (products the visitor holds)
Each is its own block inside a `Section`'s `Container` (except ModelTour and ExplodedView, which are whole sections).
- `ProductHero({ model, look?, side?, swatches?, rig?, floor?, children })`: a page that opens on the product. It drops
  in, leans towards the pointer and spins when grabbed, beside the words (`children`: eyebrow, heading at `text-display`,
  a line, the main action). `side` right (default) or left. Its colourways show as swatches under the words. Fits the
  first screen on desktop and phone: keep the words to a heading, a line and one or two actions. The words go inside it
  as `children`; without children it is the turning product alone, filling its box.
- `ProductViewer({ model, look?, aspect?, features?, views?, rig?, floor? })`: the product in the visitor's hands: drag
  and zoom, view buttons, numbered hotspots that come round to each feature, colourway swatches, full screen and AR. Its
  features list sits beside it (`features` side, below or none). Put a heading and a line above it; nothing beside it
  unless `features="none"`.
- `ProductLineup({ items, layout?, inspect?, rig?, floor? })`: several products, or one product's colourways: `items`
  `{ model, look?, title, text?, price?, href?, cta? }[]` (2–8). `layout`: `grid` (live 3D cards, each turned by hand),
  `carousel` (a turntable, the chosen one in front, arrows and swipe) or `shelf` (the section holds while the scroll
  walks along them). Each opens in an inspector to hold. One canvas for all of them.
- `Configurator3D({ model, parts?, colors?, price?, cta? })`: "make it yours": start from a colourway, then choose each
  part's colour and finish and watch it change. `parts` `{ material, label?, colors?, finishes? }[]` (by default every part
  the plan named); `finishes` from leather, suede, knit, canvas, rubber, metal, brushed-metal, gloss, matte, velvet, wood,
  glass; `colors` `{ name, hex }[]` (by default six neutrals and darks). `cta` `{ label, href }`. The build can be shared
  as a link.
- `ModelTour({ model, look?, stops?, textAt?, children })`: a whole section: the scroll walks the camera round to each
  hotspot while its words take the screen. `children` are the words before the first stop (a heading and a line).
  `stops` `{ hotspot, title?, text? }[]` to choose or reword them; by default every hotspot. Once on a site.
- `ExplodedView({ model, look?, textAt?, children })`: a whole section: as the page scrolls the product comes apart,
  part by part, turns, and closes again; `children` say what it is made of. Once on a site.
- `Compare3D({ items })`: two or three products side by side, turned together; `items`
  `{ model, look?, title, price?, specs: { label, value }[] }[]`, the same spec labels in the same order on each.
- `MaterialStudy({ items })`: the materials up close, as samples the visitor turns and lights with the pointer; `items`
  `{ finish, color, title, text? }[]` (3–6), `color` as #rrggbb.
- `rig` (the light): `studio` (default), `warm`, `cool`, `neon` (rims in the accent and mark: night, tech, music) or
  `daylight`. `floor`: `shadow` (default), `plinth` (a turned stand in the surface colour), `mirror` (a soft reflection;
  dark, premium pages) or `none`.
- `Model3D({ src, autoRotate?, scrollRotate?, aspect? })`: a model turning in a box of its own, not handled: beside the
  words in two columns, never behind them.

On `SceneSection` (and the pieces on the cinema tone), the words are already light: `text-ink` and `text-muted`, or no
colour class, never `text-canvas`. Showroom pieces sit on any tone; their stages take a soft panel of the tone's own
colours, so give them room (a whole row) rather than squeezing them into a narrow column.

In a section's `motion`: scene-3d → `Scene3D` with the preset the composition names; scene-scroll → `SceneSection`;
model-3d → `Model3D`; product-hero → `ProductHero`; product-viewer → `ProductViewer`; model-lineup → `ProductLineup`
(its `copy.items`, with their `model` and `look`); model-configure → `Configurator3D`; model-tour → `ModelTour`;
model-explode → `ExplodedView`; model-compare → `Compare3D` (its `copy.items`; their other fields are the spec rows);
material-study → `MaterialStudy` (its `copy.items`). A section's single model is the `model:` in its `media`.

The models' makers are credited as their licences ask: the footer shows every line of
`import { credits } from '@/site/credits'` (a `string[]`), small, in the footer's quiet text.

An opening fits the first screen: at 1440 × 900 and on a phone, its heading, line and main action are all in view. Keep
the words clear of the brightest part of a scene (use `textAt`), and calm sections between the 3D ones.
