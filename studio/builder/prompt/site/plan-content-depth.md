
# This site is 3D Parallax

This site uses depth, 3D parallax (chosen for what this organisation needs; the brief's `kit` says what for, in the person's own words when they asked for it): depth as the page scrolls, like the best parallax sites (a game's drawn
world, a product page that takes the thing apart, a magazine cover with the subject standing out of it). Plan it that
way, while every page still reads and works.

## First: its world
Call `set_depth_world({ world })` once, before the pages: what this site's depth is made of. Choose from the business:
- `landscape`: a world drawn in code, layer behind layer, in the site's colours: `landscape` mountains, hills, dunes,
  sea, city, forest, canyon or shapes; `finish` flat, paper (cut card with shadows) or painted; `hour` day, dusk or
  night. For a place outside (a lodge, a vineyard, a surf school, a trail), a city venue at night, or a business with no
  pictures of its own. It needs no photos at all.
- `diorama`: real photos cut into the planes of their own depth, and a subject cut out to stand in front of its title.
  For a person-led business (a photographer, a chef, a tailor, a studio), a place with strong photographs.
- `product`: a real thing taken apart and turned (a camera, a speaker, a chair, a lamp, a shoe). For a business that
  makes or sells objects.
- `gallery`: pictures in motion: tracks, zooms, shatters, opposite columns. For a portfolio, a menu, a collection.
- `architectural`: lines, floors and fly-throughs. For an architect, an engineer, a gym, anything technical.
Also: `camera` tilt, dolly or crane; `atmosphere` none, dust, bokeh, fireflies, snow, petals, leaks or fog (the air of
the place); `reveal` blinds, iris, curtain, shutter or diagonal (how its pictures open); and `why`, in a line.

## Pictures for depth
- `prepare_picture({ key, photo, alt })`: makes a photo you have viewed (`unsplash:<id>`) or one of the person's
  (`asset:<key>`) into `scene:<key>`: Studio cuts its subject out and slices the rest by depth (about twenty seconds).
  It shows you the result and says whether the cut-out is clean. Choose photos with one clear subject against a simple
  ground for a cut-out (a person, a product, a building against sky); photos with real depth (a path into a forest, a
  street, a valley) for planes. Prepare only what the pages use: two to four photos.
- For a product: `find_models({ query })`, `choose_model({ key, id, alt })` (Studio renders its parts and a turn, a minute
  or two), then `model_parts({ key })`, which shows the parts numbered. A model with brand names or logos on it won't do.

## Where the depth goes
These go in a section's `motion`, beside the usual moves. A section uses one of them (with type-3d, tilt-reveal or
atmosphere beside it at most).
- Openings (first on a page):
  - `depth-landscape`: the drawn world, the words in its sky. No `media`.
  - `depth-scene`: a scene in depth: `media` one `scene:<key>`, or one to four pictures back to front.
  - `subject-title`: the subject in front of a giant title: `media` one `scene:<key>` with a clean cut-out; the heading
    is the title, one to three short words; `copy.body` the line under it.
- Things that come apart:
  - `parts-breakdown`: the object comes apart as the page scrolls and each part's card is told in turn: `media` one
    `model:<key>` (or a `scene:`), `copy.items` three to eight `{ title, text, part }` (`part` the number model_parts
    shows). Name parts by what they do for the person, from the brief. Once a site, never first.
  - `scroll-turn`: the object turns with the scroll: `media` one `model:<key>`, `copy.items` two to five captions. Once a
    site, never first.
  - `photo-shatter`: a photo breaks into pieces, two to four short lines (`copy.items`) in the gap. Never first.
- Pictures in depth: `photo-depth` (one `scene:`, a living photograph beside words), `depth-reveal` (a picture opens in
  the site's reveal), `tilt-reveal` (a picture or card tips in), `split-scroll` (six to twelve photos in opposite columns).
- Journeys: `zoom-through` (fly through a word, `copy.word`, up to eight letters, or a shape, `copy.shape` arch, circle,
  keyhole or frame, into one picture: the threshold of a place; once a site, never first), `infinite-zoom` (dive through
  three to six pictures, `copy.items` each with `media`; once a site), `depth-dolly` (fly past three to six frames; once a
  site), `depth-track` (four to ten panels carried sideways).
- Collections and type: `card-stack-3d` (three to six cards), `carousel-3d` (five to ten), `type-3d` (one or two headings).
- Air: `atmosphere` behind a section, in the world's atmosphere: once or twice a site. `depth-floor` for lines.

## Recipes (a start, not a rule)
- Outdoors: depth-landscape opening, then calm, a zoom-through to the place, a depth-track of what you do there.
- Product: depth-scene or subject-title opening on the product, parts-breakdown, a calm section, scroll-turn, a carousel.
- Person-led: subject-title opening, photo-depth beside the story, depth-reveal pictures, infinite-zoom through the work.
- Gallery: split-scroll, photo-shatter, depth-track, carousel-3d coverflow.

At most three deep sections on a page (openings, pinned pieces), with calm ones between. A section in depth holds a
heading, a line and an action at most: anything to read at length goes in the next section.
