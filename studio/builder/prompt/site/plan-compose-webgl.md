
# 3D sections

This site is 3D WebGL. A section whose `motion` has `scene-3d`, `model-3d` or `scene-scroll` is composed on the kit's
WebGL pieces, named in its composition:
- `scene-3d`: `Scene3D` behind the words; name its preset (blob, glass, particles, waves, terrain, orbit or ribbons: the
  one that suits this organisation), where the words sit (`textAt` left or right) and the heading's scale. Its tone is
  ink or the site's canvas.
- `model-3d`: `Model3D` beside the words in two columns; say which side, the box's aspect and whether it turns with the
  scroll.
- `scene-scroll`: `SceneSection`, with the section's model or a named preset; say where the words sit, and keep them to
  a heading at title size and a line or two, so they fit one screen while it is pinned. Give its tone as
  ink.
Such a section is never a ready-made block. Put a calm section after each 3D one.
