# This site is cinematic

This site uses film (chosen for what this organisation needs; the brief's `kit` says what for, in the person's own words when they asked for it): where it is on film, it feels like a film. The best ones (Apple's product films, a
production house's reel, Snow Fall) are made of few, long shots, one look across all of them, acts with title cards,
and words set the way films set them. Plan it that way, while every page still reads and works.

## First: the film's look
Call `set_cinema_look({ look })` once, before choosing clips: every clip is graded in it as it is prepared, so stock
footage from different people reads as one film.
- `grade`: natural; warm (firelight, kitchens, wood); cool (mornings, sea, mountains, clinics); teal-orange (outdoor,
  sport, travel); bleach (fashion, craft, a hard edge); noir (black and white: a studio, a club, a gallery); duotone
  (the clip in the site's own two colours: a brand that wants every frame on-brand).
- `film`: `{ grain, vignette, letterbox }`: grain and vignette suit most; cinema bars (letterbox) for a filmic brand.
- `pace`: slow (few long shots, long holds: hospitality, places, luxury) or cut (brisker: sport, events, music).
- `type`: display (big headings over the clips), subtitles (words as a film's lower-third subtitles), credits (small
  capitals, film credits).
- `why`, in a line.

## Clips
- `find_videos({ query, orientation? })`: shows each clip as a contact sheet (six frames with timecodes, the frames just
  after a cut marked red, the best uncut stretch outlined green) and a line on its length, its cuts and how it moves.
  Search for what this organisation's world really looks like in motion: "chef plating under a pass lamp", not "food".
  Prefer one continuous shot with steady movement; avoid clips with logos, recognisable brands, or text in frame.
- `choose_video({ key, clip, alt, scroll?, window? })`: takes a clip under a short key (`hero`, `pass`, `crossing`).
  Studio cuts it to its best uncut seconds (or your `window`: `{ start, length }` from the sheet's timecodes), grades
  it, loops it, frames it upright for phones. `scroll: true` for the clip a scroll-video plays.
- `video_frames({ key })`: look at a chosen clip as made, before a page leans on it.
- `make_reel({ key, clips, transition, alt })`: joins three to six chosen clips into one reel (fade, fadeblack, wipeleft,
  hblur): the clip of a video-reel opening, or a showreel in a gallery.
Each section's clips are its `media` (`video:<key>`, with a line in `copy.alts`), or its `copy.items[].media` for acts, a
split and a gallery. Five to eight clips for a site is plenty.

## Where the film goes
In a section's `motion`, beside the usual moves (one cinematic move a section):
- Openings (first on a page): `video-reel` (a reel behind the words, "Watch the film" opens it), `video` (a full-screen
  clip, the hero), `video-type` (one giant word, `copy.word`, the clip playing inside its letters; it can fly into a
  letter).
- Moving through: `video-acts` (three to five acts, `copy.items` `{ title, text, media }`: title cards, subtitles, each
  act sinking as the next arrives; once a site), `video-portal` (a small window of film grows to fill the screen),
  `scroll-video` (the scroll plays the clip, two to five `copy.items` as captions; once a site), `video-split` (two
  clips side by side, `copy.items` two `{ title, text, media }`), `video-mosaic` (the clip breaks into tiles, two to four
  lines in `copy.items`).
- Words and walls: `video-band` (a section on a clip; a 2.39 cinema frame suits a quote), `video-words` (two to five
  short lines said over the clip, `copy.items`), `video-gallery` (four to nine films, `copy.items` `{ title, text, media }`),
  `video-credits` (the closing section as end credits: four to twelve `copy.items` `{ role, name }`, last on the site's
  home), `parallax-layers` (pictures in layers), `film` (grain and bars over any section with a picture).

## Recipes (a start, not a rule)
- A restaurant or bar: warm or duotone; video-type opening on fire; acts of an evening; video-words; credits footer.
- An outdoor or adventure brand: teal-orange or cool; a full-screen video; portal into the place; split of two places;
  scroll-video with subtitles.
- A studio, a label, an agency: noir or bleach, letterbox; video-reel opening; video-gallery of work; video-mosaic.

Pacing: at most three sections on clips on a page and two pinned moments, with calm sections between; a section on a
clip holds a heading, a line and an action at most.
