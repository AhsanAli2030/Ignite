
## 3D parallax pieces

This site is **3D Parallax**: the person asked for depth as the page scrolls. These pieces are for it alone. They are
built from real 3D transforms (perspective and depth), not WebGL. Each owns its 3D wrappers: never put `overflow-hidden`,
`filter`, `opacity`, `blur`, `clip-path`, `mask`, `mix-blend-*` or `backdrop-*` classes on them or on their direct
wrapper (any of those flattens the depth). Every one is the flat, finished layout without JavaScript and under reduced
motion, so the words are always in the server's HTML.

- `DepthScene({ layers: { src, z, className?, cutout?, position? }[], overlay?, priority?, className?, children })`: a
  diorama for the top of a page. One to four pictures set at real depths (`z`: 600 to 900 at the back, 250 to 400 in the
  middle, 0 to 120 in front), seen through a camera that tilts and sinks as the page scrolls, so the layers part like a
  stage set. The first fills the section; later ones sit where `className` puts them
  (`'right-[8%] bottom-[10%] w-[30%] aspect-[3/4] overflow-hidden rounded-site'`), a cut-out with `cutout`. The words go
  in `children`, in a `Container`; set its height in `className` (`min-h-[100svh]` for a hero). On the cinema tone.
- `DepthDolly({ frames: { title, text?, media? }[], tone? })`: a fly-through. The section pins and the camera travels
  forward through three to six frames set one behind another, each sharpening as it arrives and clearing as the next
  comes. For a journey, a process, the rooms of a place: once on a site, never first on a page. Default tone cinema.
- `TiltReveal({ angle?, children })`: a block that tips up into place as it comes into view, like a page lifted from a
  table. For a picture, a card, a figure, one or two on a page.
- `CardStack3D({ items: { title, text?, eyebrow?, media? }[] })`: three to six cards that stack as the page scrolls,
  each tipping back and sinking into the distance as the next slides over it. Put it in a `Section`, after a heading.
- `Carousel3D({ items: { title, text?, media? }[], heading? })`: five to ten cards on a ring that the scroll turns, each
  coming round to the front in turn. For a collection, rooms, a menu, products. Its own section.
- `Type3D({ text, as? })`: a heading whose words swing up into place in depth, one after another. For one or two
  headings on a page that deserve it; give it the heading's classes (`font-heading text-display`).
- `DepthFloor({ gap? })`: a floor of lines running to the horizon behind a section, travelling as the page scrolls. Put
  it first inside a `Section` (best on ink or cinema), the words after it, `relative`.

In a section's `motion`: depth-scene → `DepthScene` (its `media` are the layers, back to front), depth-dolly →
`DepthDolly` (its `copy.items` are the frames, with `media` in order), tilt-reveal → `TiltReveal`, card-stack-3d →
`CardStack3D` (`copy.items`), carousel-3d → `Carousel3D` (`copy.items`), type-3d → `Type3D` on the heading, depth-floor →
`DepthFloor`. `DepthScene`, `DepthDolly` and `Carousel3D` are themselves the section: don't wrap them in a `Section`.
No `overflow-hidden` on any ancestor of `DepthDolly`, `CardStack3D` or `Carousel3D`: it breaks their pin.

On `DepthScene` and `DepthDolly` the words are already light (the cinema tone): use `text-ink` and `text-muted`, or no
colour class, never `text-canvas`.

An opening fits the first screen: at 1440 × 900 and on a phone, its heading, line and main action are all in view. Calm
sections between the deep ones, so the depth lands.
