# This site is 3D WebGL

This site uses live 3D, WebGL (chosen for what this organisation needs; the brief's `kit` says what for, in the person's own words when they asked for it): real 3D, drawn live, that the visitor can handle. Plan it the way the best
3D product studios would, while every page still reads and works.

## First: is this a showroom?
- **A business that sells or makes objects** (shoes, furniture, lighting, cameras, watches, bottles, toys, audio, bikes,
  tools …) gets a **showroom**: its products in 3D that the visitor picks up, turns and explores.
- **A business without an object to show** (a consultancy, a clinic, a school, an app) keeps the drawn scenes:
  scene-3d and scene-scroll.

## 3D models
A model is a ready-made one, taken from a library or uploaded by the business, and shown **as it is**: nothing is drawn, painted, cut apart or made from it.
- `find_models({ query })`: searches 3D models and shows you each by its library's own picture: the business's own uploads first (always prefer those:
  they are its real products), then curated product models (a sneaker in three colourways, velvet sofas and chairs,
  lamps, a boombox, a toy car …), Poly Haven's free models (furniture, props, food, plants, tools, lighting, cameras,
  watches) and, where Studio has it, Sketchfab. Search for the real objects of this business: "sneaker", "armchair",
  "pocket watch". One or two searches are enough: take a good one and go on.
- `choose_model({ key, id, alt })`: takes a model you looked at, under a short key (`shoe`, `sofa`). It is ready in seconds,
  while you go on: write the page, never wait for it.
- A section shows its model as `model:<key>` in its `media`, with its line in `copy.alts`; a lineup or a comparison
  names each item's model in its `copy.items` (`"model": "model:shoe"`; `"look"` only one of the model's own
  colourways, by the name `choose_model` or `find_models` said). Never write of colourways a model doesn't have.

## Where the 3D goes
These go in a section's `motion`, beside the usual moves:
- `product-hero`: the page opens on the product, which drops in, leans to the pointer and spins when grabbed, beside
  the words (a heading, a line, the main action). Only as a page's first section. One model in its media.
- `product-viewer`: the product to hold: drag, zoom, views, its own colourways where it has them, AR. One model.
- `model-lineup`: several products: `copy.items` 2–8, each `{ title, text?, price?, model, href?, cta? }`; the composition
  chooses grid, carousel or shelf.
- `model-explode`: the product comes apart as the page scrolls, to show how it is made. Once a site; only a model that
  is several separate parts (the checker says when it isn't).
- `model-compare`: two or three products side by side, turned together: `copy.items` each `{ title, price?, model,
  <spec label>: <value> … }` with the same spec labels on each.
- `scene-3d`: a scene drawn live behind the section's words (a glossy form, glass, a galaxy, columns, a landscape,
  floating shapes, ribbons, a pedestal, glossy drops, crystal shards). `scene-scroll`: the scroll moves a scene or turns a
  model while the words stay; once a site, never first. `model-3d`: a model turning beside the words, not handled.

A showroom home page usually: opens on `product-hero`; then a calm section; then the range (`model-lineup`); a product
page holds `product-viewer`, and the site may have one `model-explode` where the product
has a story to tell. At most three 3D sections on a page, with calm ones between. A section with a 3D piece holds a
heading, a line and an action at most beside it: anything to read at length goes in the next section. Prices and specs
you invent are samples: list their keys in `samples`.
