
## Premium: several styles on one site

The person chose two or three styles for this site, so it is **Premium**: one site that uses each chosen style where it
lands best, not three sites stacked on each other. Each style's pieces follow below, with their own rules, and those
rules all still hold. This part says how they live together.

**What each style is for**
- **Film** (Cinematic): openings, atmosphere, acts, endings. The feeling of the place and its people, in motion.
- **Depth** (3D Parallax): worlds, journeys, things coming apart. A drawn landscape, a photo set in planes, a product
  taken apart into its parts.
- **Live 3D** (3D WebGL): the product the visitor holds. Turned, zoomed, recoloured, toured.

So a story usually goes: open on film (or on a world in depth), explain in depth, let the visitor handle the thing in
live 3D, close on film. Use each style for what it does best, never one style doing another's job (a clip of a product
turning when the product can be held).

**One art direction**
- One palette for all of it: the film's grade, the depth world's sky and hills, and the 3D stage are the same colours.
  A cinema look `noir` beside a `dusk` landscape in warm colours is two sites; pick a world and a grade that belong
  together.
- One type system: titles over film, the heading in front of a depth scene and the words beside a product are set the
  same way.
- One header that reads over all of it: the kit's header already takes a dark section's tone while it is clear.

**Pacing**
- At most **four** heavy moments a page (a section on a clip, a deep 3D parallax section, a live 3D section) and at most
  **three** pinned ones. Each style's own limits still apply.
- **Never two heavy moments in a row**: a calm section (words, a list, proof, a plain photo) between any two, so each
  lands and the page stays fast.
- **One style a section**: never a clip and a 3D product in the same section.
- One opening: only the first section of a page opens it (a `Showreel`, a `VideoBand` screen, a `TitleKnockout`, a
  `Landscape` screen, a `SubjectTitle`, a `ProductHero`).
- Away from the home page, at most **two** styles' heavy moments on a page. The home page may show all of them.

**The same thing, two ways**
- On a site that is both 3D Parallax and 3D WebGL, a chosen model is ready both ways: `PartsBreakdown` and `ScrollTurn`
  show it taken apart and turned by the scroll (pictures), and `ProductViewer`, `ProductHero`, `Model3D` and the other
  WebGL pieces draw it live. Show one model once each way at most, on different sections, the breakdown first (how it
  is made), the live viewer after (now hold it). The pictures wear the look the plan chose for them: give the live
  pieces the same `look`.
- A clip and a drawn world never share a section: a `VideoBand` beside a `Landscape` is two sections.

**On the page**
- Every clip on the page shares the one "Pause video" switch, which the clips mount themselves: never add one.
- The live 3D pieces load only when they near the screen, stop drawing when they leave, and share the page's budget of
  WebGL contexts: past it a piece shows its still. Keep live 3D to the moments where the visitor handles something.
- No `overflow-hidden` on any ancestor of a pinned piece of any style (it breaks the pin), and none of the classes the
  depth pieces forbid on their wrappers (they flatten the depth).
- On the cinema-tone pieces of every style the words are already light: `text-ink`, `text-muted` or no colour class,
  never `text-canvas`.
