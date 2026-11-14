
# This site is cinematic

The person asked for a cinematic website: moving pictures, depth, a first screen that feels like the opening of a film.
Plan for it, while every page still reads and works.

## Clips
- `find_videos({ query, orientation? })`: searches stock video and shows you each clip's first frame, with its id
  (`pixabay:123`), length, size and tags. Search for what this organisation's world really looks like in motion: "barista pouring latte art in
  a dim café", not "coffee". Two or three searches are enough.
- `choose_video({ key, clip, alt, scroll? })`: takes a clip you have looked at (`clip` is its id) for this site, under a short key
  (`hero`, `kitchen`, `crossing`). `alt` says what it shows, in a plain line. `scroll: true` for the clip a
  `scroll-video` section plays. Studio prepares the files while you go on.
- A section uses it as `video:<key>` in its `media`, and its line in `copy.alts`.
- If clips can't be searched (you will be told), the moving moments are made of photographs instead:
  `parallax-layers` with two or three `unsplash:` or `asset:` pictures.

## Where the moving moments go
These go in a section's `motion`, beside the usual moves:
- `video`: the section's picture is a clip, behind its words. The home page's first section is the usual place.
- `video-band`: a later section that is a full-width band on a clip, for one strong moment between calmer sections.
- `parallax-layers`: depth for an opening. Its `media` are two to four layers, back to front: a wide picture or a
  `video:` clip at the back, then pictures in front, ideally the person's own uploads.
- `scroll-video`: the scroll plays a clip (one chosen with `scroll: true`) while two to five captions change, given as
  `copy.items` `[{ title, text }]`. For a process, a journey or a reveal. Once on the whole site, never as the first
  section.

The home page opens on a clip or on layers. At most two moving sections on a page, besides one `scroll-video` on the
site; the rest are calm, so the moving ones land. A section on a clip holds a heading, a line and an action at most:
anything to read at length goes in the next section.
