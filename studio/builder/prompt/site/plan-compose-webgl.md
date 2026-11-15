# 3D sections

This site is 3D WebGL. A section whose `motion` has a 3D move is composed on the kit's WebGL pieces, named in its
composition (never a ready-made block). Put a calm section after each 3D one.
- `product-hero`: `ProductHero` with the words beside the product: say which side the product stands (`side`), the
  heading's scale (`text-display`), the light (`rig`: studio, warm, cool, neon, daylight) and what it stands on (`floor`:
  shadow, plinth, mirror), and whether its colourways show under the words. Tone: the site's canvas, or ink for a dark
  stage.
- `product-viewer`: `ProductViewer` a whole row wide under a heading and a line: its aspect, its features beside or below,
  its rig and floor.
- `model-lineup`: `ProductLineup`: `grid` for three to six products to browse, `carousel` for one product's colourways or
  a small range to page through, `shelf` for a range to walk along by scrolling (four or more). Say which, and the rig.
- `model-configure`: `Configurator3D`: which parts (by their names) with which finishes, the colours offered (names and
  hex in this site's palette and the business's real options), the price and the action.
- `model-tour`: `ModelTour`: which side the words sit (`textAt`), and the intro heading and line.
- `model-explode`: `ExplodedView`: which side the words sit, and the words about how it is made.
- `model-compare`: `Compare3D` a whole row wide.
- `material-study`: `MaterialStudy`: three to six samples in a row.
- `scene-3d`: `Scene3D` behind the words: name its preset, where the words sit (`textAt`) and the heading's scale. Its
  tone is ink or the site's canvas.
- `model-3d`: `Model3D` beside the words in two columns; say which side, the box's aspect and whether it turns with
  the scroll. `scene-scroll`: `SceneSection` with the section's model or a named preset; the words at title size.
