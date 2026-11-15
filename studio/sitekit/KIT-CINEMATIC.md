
## Cinematic pieces

The person chose **Cinematic** for this site: film. These pieces exist only on a site whose person chose it. Its clips
are `video:<key>` (chosen by the plan, cut to their best seconds, graded in one look, looped, framed upright for phones,
encoded small); never write a raw `<video>` or `<canvas>`. Every clip plays muted, only while in view, AV1 first; the
page gets one "Pause video" switch on its own (never add one). Every piece is its poster and its words without
JavaScript, under reduced motion and with data saving on, so the words are always in the server's HTML.

The plan's `cinema` look says how the film feels: its `grade` (already in the footage), its `film` (grain, vignette,
cinema bars: pass them where a piece takes `film`), its `pace` (slow: few long shots; cut: brisker) and its `type`
(display, subtitles, credits): follow it in every section, so the site is one film.

**Openings**
- `Showreel({ src, watch?, film?, priority?, children })`: the reel (several clips joined) loops behind the words, and
  "Watch the film" opens it in a player with real controls. Its own section; first on a page. Its `children` are only
  the words (a heading, a line, one action): no heights or full-screen wrappers of your own (it is already the screen),
  and no "watch" link of your own (its button is the one).
- `VideoBand({ src, height?, align?, overlay?, position?, priority?, width?, film?, children })`: a section on a clip.
  `height` screen (a hero), tall, band, or scope (a 2.39:1 cinema frame); `film` true (grain and vignette) or
  `{ grain, vignette, letterbox: 'still'|'open', leaks }`. Its own section.
- `TitleKnockout({ src, word, line?, zoom?, tone?, as?, children })`: one giant word (up to ten letters) with the clip
  playing inside its letters, cut from a wall in the tone's colour. With `zoom` the section pins and scrolling flies
  into a letter until the clip fills the screen, then `children` arrive. The word is the heading. Its own section.

**Moving through the film**
- `FilmActs({ acts, letterbox?, film? })`: the page as a film in acts: three to five `{ title, text, media, label? }`,
  each a full screen that opens on a black title card, dissolves into its clip, shows its line as a subtitle and sinks
  back as the next act slides over. Once on a site, never first. Its own section.
- `VideoPortal({ src, before?, shape?, film?, children })`: a small window of film grows to fill the screen as the page
  scrolls; `before` (an eyebrow and heading) sits above the window, `children` arrive once it is full. `shape` frame or
  circle. Never first. Its own section.
- `ScrollVideo({ src, steps, captions?, letterbox?, timecode?, overlay?, align? })`: the scroll plays the clip (eased;
  stills on a phone) while two to five `steps` change: `captions` cards (a title and a line) or subtitles (lower thirds,
  the way a film reads); `letterbox` and `timecode` for the cutting-room feel. The clip must have been chosen for the
  scroll. Once on a site, never first. Its own section.
- `SplitReel({ sides, winner? })`: two clips side by side, `[{ media, title, text }, …]`; the line between slides as
  the page scrolls until one fills the screen. Stacked on a phone. Its own section.
- `VideoMosaic({ src, lines })`: the playing clip comes apart into tiles that drift, two to four `lines` showing in the
  gaps, then they come back together. Never first. Its own section.

**Words and walls of film**
- `VideoWords({ src, lines, height?, as? })`: two to five short lines arriving word by word in time with the clip.
  Its own section.
- `ReelGallery({ items, heading?, columns?, tone? })`: four to nine films `{ media, title, text? }`: a pointer scrubs
  through a card's frames, the card in the middle of a phone's screen plays, and any opens in the player. Its own
  section.
- `CreditsRoll({ src, heading?, credits, end? })`: a closing section set as end credits, `{ role, name }` in two
  columns rolling over a slow, dimmed clip. Its own section; last on a page.
- `ParallaxLayers({ layers, overlay?, contentDepth?, priority?, children })`: two to four pictures (a `video:` clip at
  the back, photos or cut-outs in front) moving at different speeds. Its own section.
- `BackgroundVideo({ src, overlay?, position?, priority? })`: a clip behind anything, filling its positioned parent.
  `Film({ grain?, vignette?, letterbox?, leaks? })`: the film laid over a section's clip, under its words.

**Effect ids to pieces**: video-reel → `Showreel`; video / video-band → `VideoBand` (`video` is the screen-height
opening); video-type → `TitleKnockout` (copy.word); video-acts → `FilmActs` (copy.items, each with media);
video-portal → `VideoPortal`; scroll-video → `ScrollVideo` (copy.items are the steps); video-split → `SplitReel`
(copy.items, two, each with media); video-mosaic → `VideoMosaic` (copy.items are the lines); video-words →
`VideoWords` (copy.items are the lines); video-gallery → `ReelGallery` (copy.items with media); video-credits →
`CreditsRoll` (copy.items as role and name); parallax-layers → `ParallaxLayers`; film → `Film` in the section.
No `overflow-hidden` on any ancestor of a pinned piece (`FilmActs`, `VideoPortal`, `ScrollVideo`, `SplitReel`,
`VideoMosaic`, a zooming `TitleKnockout`): it breaks the pin.

On every piece above the words are already light (the cinema tone): use `text-ink` and `text-muted`, or no colour
class, never `text-canvas`. One clip playing in a screen at a time, two at most (a split). An opening fits the first
screen: at 1440 × 900 and on a phone, its heading (three lines at most), line and main action are all in view. Calm
sections between the moving ones, so each one lands.
