
## 3D parallax pieces

The person chose **3D Parallax** for this site: depth as the page scrolls. These pieces exist only on a site whose
person chose it. They are built from real 3D transforms (perspective and depth), SVG and canvas, never WebGL: through
them a model is pictures of it that Studio rendered (its parts, a turn). Only on a site that is also 3D WebGL do the
WebGL pieces show the same model live. Each owns its 3D wrappers: never put `overflow-hidden`, `filter`, `opacity`,
`blur`, `clip-path`, `mask`, `mix-blend-*` or `backdrop-*` classes on them or on their direct wrapper (any of those
flattens the depth). Every one is the flat, finished layout without JavaScript and under reduced motion, so the words
are always in the server's HTML.

The plan's `depth_world` says what this site's depth is made of (a drawn landscape, photos cut into planes, a product
taken apart, a gallery, an architecture of lines): use its pieces, its `camera`, its `atmosphere` and its `reveal`
wherever a piece takes them, so the whole site is one world.

**Scenes for the top of a page**
- `Landscape({ kind, finish?, hour?, layers?, height?, tone?, atmosphere?, seed?, children })`: a world drawn in code,
  layer behind layer: `kind` mountains, hills, dunes, sea, city, forest, canyon or shapes; `finish` flat, paper (each
  layer a cut card with a shadow) or painted; `hour` day, dusk or night (stars, a moon, lit windows); `height` screen
  (a hero), tall or band. In the site's own colours, its own world from the site's name. The words go in `children`, in
  a `Container` with top padding (`pt-[clamp(6rem,16vh,10rem)]`): they sit in the sky, high; keep the line under it short.
  Its own section.
- `DepthScene({ layers?, scene?, camera?, atmosphere?, words?, overlay?, priority?, className, children })`: a diorama.
  Either `scene="scene:<key>"` (a photo Studio cut into its own depth planes: the place itself parts as you scroll), or
  one to four `layers: { src, z, className?, cutout?, position? }` at real depths (`z`: 600 to 900 at the back, 250 to
  400 in the middle, 0 to 120 in front). `camera` tilt, dolly (pushes in) or crane (rises). `words="between"` puts the
  nearest plane (a cut-out subject) in front of the words. The words go in `children`, in a `Container`; set its height
  in `className` (`min-h-[100svh]` for a hero). On the cinema tone. Its own section.
- `SubjectTitle({ scene, title, as?, frame?, children })`: a magazine cover: the photo's background, a giant `title`
  (one to three short words, the page's heading), and the subject cut out of the same photo standing in front of it.
  With `frame` the photo draws back into a frame as the page scrolls and the subject stays out over its edge. The line
  and the action go in `children` (a `Container`, low down). Only with a `scene:` whose cut-out is clean. First on a
  page. On the cinema tone. Its own section.

**Things that come apart**
- `PartsBreakdown({ model? | scene? | parts?, items, heading?, eyebrow?, variant?, tone? })`: the section pins and the
  object comes apart into its parts as the page scrolls; each part is lit in turn and a line draws out from it to its
  card, then it closes up again. `model="model:<key>"` (a model Studio took apart; the plan numbers its parts), or a
  prepared photo's planes. `items: { title, text?, part }[]`, three to eight, `part` the number the plan gave. `variant`
  explode (out from the middle), stack (lifted into a column, like a cutaway) or peel (front to back, in turn). Default
  tone ink. Once on a site, never first on a page. Its own section.
- `ScrollTurn({ model, captions, heading?, turns?, tone? })`: the section pins and the object turns frame by frame as
  the page scrolls, while two to five `captions: { title, text? }[]` change beside it. Once on a site, never first. Its
  own section.
- `PhotoShatter({ src, alt?, lines, cut?, tone? })`: the section pins and a photo breaks into tiles (or `cut="strips"`)
  that fly apart in 3D; two to four short `lines: { title, text? }[]` show in the gap, then the pieces settle into a
  looser grid. Never first. Its own section.

**Pictures in depth**
- `PhotoDepth({ scene, aspect?, strength?, alt?, caption? })`: a framed living photograph: a prepared photo's own
  planes, leaning with the pointer (or the phone's tilt) and drifting in as the page passes. For a figure beside words.
- `ShutterReveal({ src, alt?, kind?, aspect?, sizes? })`: a picture that opens as it scrolls into view: `kind` blinds,
  iris, curtain, shutter or diagonal (the plan's `reveal`). Use it where another site would use ImageReveal.
- `TiltReveal({ angle?, from?, children })`: a block that tips up into place as it comes into view: `from` bottom,
  side (like a door) or fold (paper unfolding). For a picture, a card, a figure, one or two on a page.
- `SplitScroll({ media, children?, tone? })`: six to twelve photos in columns running opposite ways; words over the
  middle in `children`. Its own section.

**Journeys**
- `ZoomThrough({ media, word? | shape?, children, tone?, alt? })`: the section pins; a wall with a `word` (up to eight
  letters) or a `shape` (arch, circle, keyhole, frame) cut through it grows until you pass through into the picture, and
  `children` (a heading, a line) arrive there. The wall is the `tone`. Once on a site, never first. Its own section.
- `InfiniteZoom({ frames })`: the section pins and you dive through three to six pictures, each held in the middle of
  the last: `frames: { media, title?, text? }[]`. Once on a site, never first. Its own section.
- `DepthDolly({ frames, tone?, path? })`: a fly-through: three to six `frames: { title, text?, media? }[]` set one behind
  another; `path="curve"` sets them to either side so the camera weaves. Once on a site, never first. Its own section.
- `DepthTrack({ items, heading?, tone? })`: the section pins and scrolling carries a row of four to ten panels
  `{ title, text?, eyebrow?, media? }` sideways, each swinging in depth as it passes. Its own section.

**Collections and type**
- `CardStack3D({ items, fall? })`: three to six cards that stack as the page scrolls; a covered card goes `fall` back,
  fold or scatter. Put it in a `Section`, after a heading.
- `Carousel3D({ items, heading?, shape?, backdrop? })`: five to ten cards the scroll turns: `shape` ring, helix (a
  rising spiral) or coverflow; `backdrop` tints the screen with the front card's picture. Its own section.
- `Type3D({ text, as?, mode? })`: a heading whose words arrive in depth: `mode` swing, cascade, cylinder or unblur. One
  or two headings on a page; give it the heading's classes.

**Drawn scenery**: on a site whose world is a drawn landscape, `DepthDolly`, `DepthTrack`, `Carousel3D` and
`CardStack3D` take `scenery` (the world's landscape kind): an item with no picture then shows a small drawn view of the
world, its own for each title, never an empty box. `Scenery({ kind, seed, hour?, finish?, className })` is that view on
its own, for a figure or a card: give it a size (`aspect-[4/3] rounded-site`).

**Air and floors**
- `Atmosphere({ kind, density? })`: dust, bokeh, fireflies, snow, petals, leaks (light leaks) or fog, behind a
  section's words: put it first inside a `relative` section. The plan's `atmosphere`, once or twice on a site.
- `DepthFloor({ gap? })`: a floor of lines running to the horizon behind a section. Put it first inside a `Section`
  (best on ink or cinema), the words after it, `relative`.

**Effect ids to pieces**: depth-landscape → `Landscape`; depth-scene → `DepthScene` (its `media`: one `scene:` or the
layers, back to front); subject-title → `SubjectTitle` (its `media` is the scene, its heading the title);
parts-breakdown → `PartsBreakdown` (its `media` the model or scene, `copy.items` the cards); scroll-turn → `ScrollTurn`
(`copy.items` the captions); photo-shatter → `PhotoShatter` (`copy.items` the lines); photo-depth → `PhotoDepth`;
depth-reveal → `ShutterReveal`; tilt-reveal → `TiltReveal`; split-scroll → `SplitScroll`; zoom-through → `ZoomThrough`
(`copy.word` or `copy.shape`); infinite-zoom → `InfiniteZoom` (`copy.items` with media); depth-dolly → `DepthDolly`;
depth-track → `DepthTrack`; card-stack-3d → `CardStack3D`; carousel-3d → `Carousel3D`; type-3d → `Type3D` on the
heading; atmosphere → `Atmosphere`; depth-floor → `DepthFloor`. The pieces marked "its own section" are the section:
don't wrap them in a `Section`. No `overflow-hidden` on any ancestor of a pinned piece (`PartsBreakdown`, `ScrollTurn`,
`PhotoShatter`, `ZoomThrough`, `InfiniteZoom`, `DepthDolly`, `DepthTrack`, `CardStack3D`, `Carousel3D`): it breaks the
pin.

On `DepthScene`, `SubjectTitle`, `ZoomThrough`, `InfiniteZoom` and `DepthDolly` the words are already light (the cinema
tone): use `text-ink` and `text-muted`, or no colour class, never `text-canvas`.

An opening fits the first screen: at 1440 × 900 and on a phone, its heading, line and main action are all in view. Calm
sections between the deep ones, so the depth lands.
