
# Sections in depth

This site is 3D Parallax. A section whose `motion` has `depth-scene`, `depth-dolly`, `card-stack-3d`, `carousel-3d`,
`type-3d`, `tilt-reveal` or `depth-floor` is composed on the kit's depth pieces, named in its composition:
- `depth-scene`: `DepthScene`; say each layer's depth (about 800 at the back, 300 in the middle, 60 in front), where a
  front layer sits and how large, where the words sit, and the heading's scale. It sits on the cinema tone; give its tone
  as ink.
- `depth-dolly`: `DepthDolly`; say whether the frames' pictures sit beside the words or the words stand alone. Give its
  tone as ink.
- `card-stack-3d`: `CardStack3D` after the section's heading; say what each card shows. `carousel-3d`: `Carousel3D`
  with its heading. `type-3d`: `Type3D` on the heading at display size. `tilt-reveal`: which picture or card tips in.
  `depth-floor`: `DepthFloor` behind the words.
Such a section is never a ready-made block. Put a calm section after each deep one.
