# This site is 3D WebGL

This site uses live 3D, WebGL (chosen for what this organisation needs; the brief's `kit` says what for, in the person's own words when they asked for it): real 3D, drawn live, that the visitor can handle. Plan it the way the best
3D product studios would, while every page still reads and works.

## First: is this a showroom?
- **A business that sells or makes objects** (shoes, furniture, lighting, cameras, watches, bottles, toys, audio, bikes,
  tools …) gets a **showroom**: its products in 3D that the visitor picks up, turns, recolours and explores.
- **A business without an object to show** (a consultancy, a clinic, a school, an app) keeps the drawn scenes:
  scene-3d and scene-scroll, and perhaps a material-study if its materials matter.

## 3D models
- `find_models({ query })`: searches 3D models and shows you each: the business's own uploads first (always prefer those:
  they are its real products), then curated product models (a sneaker in three colourways, velvet sofas and chairs,
  lamps, a boombox, a toy car …), Poly Haven's free models (furniture, props, food, plants, tools, lighting, cameras,
  watches) and, where Studio has it, Sketchfab. Search for the real objects of this business: "sneaker", "armchair",
  "pocket watch". Two to four searches are enough.
- `choose_model({ key, id, alt })`: takes a model you looked at, under a short key (`shoe`, `sofa`). Studio prepares it
  while you go on.
- `look_at_model({ key })`: once chosen, look at it closely: its five views with a grid in tenths, each material lit in
  turn (which one is the upper, the sole, the frame), its own colourways, how many separate parts.
- `set_model_details({ key, details })`, `details`:
  - `parts`: `[{ material, area }]`: name each material that is a real part ("upper", "sole", "laces", "frame", "seat").
    Only named parts can be recoloured.
  - `looks`: 2–6 colourways, each `{ name, swatch: "#rrggbb", variant? , paint? }`: one of the model's own variants by
    name, or parts painted: `paint: { "<material>": { color: "#rrggbb", finish } }` with a finish from leather, suede,
    knit, canvas, rubber, metal, brushed-metal, gloss, matte, velvet, wood, glass. A look with neither is the model as it
    came. Name them as a shop would ("Midnight", "Sand suede"), in this business's colours.
  - `hotspots`: 3–5 features, `{ id, title, text, view, x, y }`: the point on the grid of that view (x across, y down,
    0 to 1) that shows the feature; `title` a few words, `text` one line, both true to the brief.
  Look at the pictures it returns: each dot must sit on its feature (pick again where one doesn't), each look must read
  as its name. Set a model's details before the page that shows it.
- `model_from_photo({ key, asset, alt })` (only where Studio offers it): makes a model from one of the person's own
  product photos when no model of their product exists. It takes minutes and costs: once or twice a site at most.
- A section shows its model as `model:<key>` in its `media`, with its line in `copy.alts`; a lineup or a comparison
  names each item's model in its `copy.items` (`"model": "model:shoe"`, and `"look": "Midnight"` for one of its looks).

## Where the 3D goes
These go in a section's `motion`, beside the usual moves:
- `product-hero`: the page opens on the product, which drops in, leans to the pointer and spins when grabbed, beside
  the words (a heading, a line, the main action). Only as a page's first section. One model in its media.
- `product-viewer`: the product to hold: drag, zoom, views, numbered hotspots, colourways, AR. One model.
- `model-lineup`: several products, or one product in its colourways: `copy.items` 2–8, each `{ title, text?, price?,
  model, look?, href?, cta? }`; the composition chooses grid, carousel or shelf.
- `model-configure`: "make it yours": parts × colours × finishes. One model with parts named (or two or more looks).
- `model-tour`: the scroll walks the camera round the product's hotspots, one at a time, with their words. Once a site;
  the model needs two or more hotspots.
- `model-explode`: the product comes apart as the page scrolls, to show how it is made. Once a site; the model needs
  three or more separate parts (look_at_model says).
- `model-compare`: two or three products side by side, turned together: `copy.items` each `{ title, price?, model,
  look?, <spec label>: <value> … }` with the same spec labels on each.
- `material-study`: the materials up close, samples the visitor turns and lights: `copy.items` 3–6, each `{ title, text?,
  finish, color }`.
- `scene-3d`: a scene drawn live behind the section's words (a glossy form, glass, a galaxy, columns, a landscape,
  floating shapes, ribbons, a pedestal, glossy drops, crystal shards). `scene-scroll`: the scroll moves a scene or turns a
  model while the words stay; once a site, never first. `model-3d`: a model turning beside the words, not handled.

A showroom home page usually: opens on `product-hero`; then a calm section; then the range (`model-lineup`); a product
page holds `product-viewer` or `model-configure`, and the site has one `model-tour` or `model-explode` where the product
has a story to tell. At most three 3D sections on a page, with calm ones between. A section with a 3D piece holds a
heading, a line and an action at most beside it: anything to read at length goes in the next section. Prices and specs
you invent are samples: list their keys in `samples`.
