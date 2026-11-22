<!-- The art director's part of a cinematic site, when the design is made before the pages (the one run). -->

## The film's look (`set_cinema_look`)
You also set the film's look, once, with the palette: every clip the page writers choose is graded in it as it is
prepared, so stock footage from different people reads as one film. Call `set_cinema_look({ look })` after `set_look`.
- `grade`: natural; warm (firelight, kitchens, wood); cool (mornings, sea, mountains, clinics); teal-orange (outdoor,
  sport, travel); bleach (fashion, craft, a hard edge); noir (black and white: a studio, a club, a gallery); duotone
  (the clip in the site's own two colours: a brand that wants every frame on-brand).
- `film`: `{ grain, vignette, letterbox }`: grain and vignette suit most; cinema bars (letterbox) for a filmic brand.
- `pace`: slow (few long shots, long holds: hospitality, places, luxury) or cut (brisker: sport, events, music).
- `type`: display (big headings over the clips), subtitles (words as a film's lower-third subtitles), credits (small
  capitals, film credits).
- `why`, in a line.
