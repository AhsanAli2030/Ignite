
## Cinematic pieces

This site is **cinematic**: the person asked for moving pictures. These four pieces are for it alone. A clip is
`video:<key>`, one the plan chose, listed in the section's `media`. Never write a `<video>` tag yourself, and never make up
a key.

- `BackgroundVideo({ src, overlay?: 'soft'|'strong'|'bottom'|'none', position?, priority? })`: a muted, looping clip that
  fills its nearest positioned parent, behind the words. Put it first inside `Section tone="cinema"` and the words after
  it, `relative`. The cinema tone is the site's darker colour with the lighter on it, whichever way the palette runs:
  clips always sit on it. `overlay` is the veil that keeps the words readable: `soft` (default) for a heading and
  a line, `strong` for a paragraph, `bottom` for words at the foot, `none` only when no words sit on it. Its poster is
  what shows without JavaScript, under reduced motion, and until the clip plays, so the section must read on it.
- `VideoBand({ src, height?: 'screen'|'tall'|'band', align?: 'start'|'center'|'end', overlay?, position?, priority?, width?, id?, children })`:
  a whole section on a clip, on the cinema tone, the words in a `Container`. The usual cinematic hero is
  `<VideoBand src="video:hero" height="screen" priority>` with the `h1`, a line and the main action, set large. Use it
  instead of a `Section`, not inside one. Later on a page, `height="band"` for one strong moment between calmer sections.
- `ParallaxLayers({ layers: { src, depth, className?, position?, cutout? }[], overlay?, contentDepth?, priority?, className?, children })`:
  depth for the top of a page. Two to four layers, back to front: the first fills the section (a landscape, a room, or a
  `video:` clip), the next sit in front, ideally an upload with transparency (`cutout: true` shows it whole), placed with `className`
  (`'right-[6%] bottom-0 w-[40%] aspect-[3/4]'`). `depth` is how far each slides as the page scrolls away: about `0.5` at
  the back, `0.25` in the middle, `0.1` in front. The words go in `children`, in a `Container`. Its own section, on the
  cinema tone; set its height in `className` (`min-h-[100svh]` for a hero).
- `ScrollVideo({ src, steps: { title, text? }[], overlay?, align?: 'left'|'center' })`: the scroll plays the clip. The
  section pins and scrolling moves the video forward while two to five captions change. For a process, a journey, a
  reveal: once on a site, never in the hero. No `overflow-hidden` on any ancestor: it breaks the pin. Without
  JavaScript it is the poster with every caption, stacked.

In a section's `motion`: video → `VideoBand` (or `BackgroundVideo` in a layout of your own), video-band → `VideoBand`,
parallax-layers → `ParallaxLayers` (its `media` are the layers, back to front), scroll-video → `ScrollVideo` (its
`copy.items` are the steps). `video:` ids exactly as the plan gives them. A section built on one of these is itself the
section: don't wrap it in a `Section`.

An opening on a clip fits the first screen: at 1440 × 900 and on a phone, its heading, line and main action are all in
view without scrolling. Keep the heading to three lines at most (a wider measure, or `text-title` sizes for a long one),
so the moving picture shows around the words rather than behind a wall of them.

On these pieces the words are already light (the cinema tone): use `text-ink` and `text-muted`, or no colour class,
never `text-canvas`.

Nothing sits over a clip's words: no sticky, fixed or absolute drawing, tape, grain or band may cross a `VideoBand`,
`ParallaxLayers` or `ScrollVideo` (a pinned caption under a sticky decoration can't be read). Decorate the sections
around them instead.

A cinematic site still reads: put the important words in the HTML, keep a clip's section short of anything that must be
read at length, and keep calm sections between the moving ones. One clip in view at a time.
