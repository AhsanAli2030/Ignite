
# This site is 3D Parallax

The person asked for a 3D parallax website: depth as the page scrolls, like a stage set and a camera moving through it.
Plan for it, while every page still reads and works.

## Where the depth goes
These go in a section's `motion`, beside the usual moves:
- `depth-scene`: an opening seen in depth. Its `media` are one to four pictures, back to front: a wide picture at the
  back (a landscape, a room, a street), then pictures in front, ideally the person's own uploads. The home page usually
  opens on one.
- `depth-dolly`: a fly-through, the camera travelling forward through three to six frames, given as `copy.items`
  `[{ title, text }]` with one picture each in `media`, in order. For a journey, a process, the rooms of a place. Once
  on the whole site, never as the first section.
- `card-stack-3d`: three to six cards that stack and sink into depth as the page scrolls: steps, offers, chapters
  (`copy.items`).
- `carousel-3d`: five to ten cards on a turning ring: a collection, rooms, a menu, products (`copy.items`, with `media`
  in order).
- `type-3d`: the section's heading swings up in 3D: for one or two headings that deserve it.
- `tilt-reveal`: a picture or card tips up into place: a quiet move for calm sections.
- `depth-floor`: a perspective floor of lines behind a section: for a technical, architectural or sporty feel.

At most three deep sections (depth-scene, depth-dolly, card-stack-3d, carousel-3d) on a page, with calm ones between. A
section in depth holds a heading, a line and an action at most: anything to read at length goes in the next section.
