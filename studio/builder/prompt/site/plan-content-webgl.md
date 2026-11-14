
# This site is 3D WebGL

The person asked for a 3D WebGL website: real 3D, drawn live, that turns and moves as the page scrolls. Plan for it,
while every page still reads and works.

## 3D models
- `find_models({ query })`: searches Poly Haven's free 3D models (furniture, props, food, plants, tools, lighting,
  nature, industrial) and shows you each one with its id (`polyhaven:ArmChair_01`). Search for the real objects of this
  organisation's world: "espresso cup", "armchair", "potted plant", "lantern". Two or three searches are enough.
- `choose_model({ key, id, alt })`: takes a model you looked at, under a short key (`chair`, `cup`). `alt` says what it
  shows. Studio prepares it while you go on. A section uses it as `model:<key>` in its `media`, with its line in
  `copy.alts`.
- Choose a model only where a real object tells the story (a product, a dish, a piece of furniture). Where none fits,
  the 3D moment is drawn in code instead: that is often the stronger choice.

## Where the 3D goes
These go in a section's `motion`, beside the usual moves:
- `scene-3d`: a scene drawn live behind the section's words, in the site's colours: a glossy form, glass, a galaxy of
  points, rising columns, a landscape, floating shapes or looping ribbons (the composer chooses which). The home page
  usually opens on one.
- `model-3d`: a chosen model, lit and turning, beside the section's words. Exactly one `model:` in its media.
- `scene-scroll`: the scroll moves the scene: the section pins and the model turns (or the drawn scene moves) while the
  words stay. Once on the whole site, never as the first section.

At most two 3D sections on a page, with calm ones between. A section on a scene holds a heading, a line and an action at
most: anything to read at length goes in the next section.
