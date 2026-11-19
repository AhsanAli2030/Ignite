
# This site is Premium

This site uses two or three of the kit's heavy parts, chosen for what this organisation needs (the brief's `kit` says
what each is for): the notes below say how each one works on its own. Together they make one **Premium** site, the kind
a top studio makes for a brand launch: every part used where it lands best, in one art direction and one pace. It is
never the parts stacked: a visitor should feel one film, one world, one product.

## What each style is for
- **Film** (Cinematic): openings, atmosphere, acts, endings. The place and its people in motion.
- **Depth** (3D Parallax): worlds, journeys, things coming apart. A drawn landscape, a photo set in planes, a product
  taken apart into its parts.
- **Live 3D** (3D WebGL): the product the visitor holds. Turned, zoomed, recoloured, toured.

Never one style doing another's job: no clip of a product turning when the visitor could hold it, no drawn world where
real footage of the place tells it better.

## The order of work
1. Decide the whole first, in one breath: the film's look (`set_cinema_look`) and the depth world (`set_depth_world`),
   whichever the site has, in the same palette and mood. A warm grade belongs with a dusk or day world in warm colours;
   a cool grade with a sea or mountains at noon; noir with a city at night or shapes. Say in each call's `why` how it
   matches the other.
2. Then the media: clips (`find_videos`, `choose_video`, `make_reel`), photos for depth (`prepare_picture`), models
   (`find_models`, `choose_model`, then `look_at_model` and `set_model_details` for live 3D, `model_parts` for a
   breakdown). On a site that is both 3D Parallax and 3D WebGL, a chosen model is ready both ways, and its parts and
   turn are drawn in the look `set_model_details` names in `pictures` (its first look by default): use that look on the
   live pieces too, so it is the same thing both ways.
3. Then the pages, home first.

## Pacing (checked when a page is put)
- At most **four** heavy moments on a page (a section on a clip, a deep parallax section, a live 3D section), at most
  **three** pinned, and each style's own limits still hold.
- **Never two heavy moments in a row**: a calm section between any two (the story in words, a list, proof, a photo, a
  form). The calm is what makes the next moment land.
- **One style a section.** One opening a page: its first section.
- Away from the home page, at most two styles' heavy moments on a page, each where it serves that page. Many pages need
  one moment, or none.

## Recipes (make each the business's own)
- **A product brand** (audio, cameras, bikes, furniture, watches), all three: a `video-reel` or `video` opening on the
  product in use; calm; `parts-breakdown` of the product (how it is made); calm; `product-viewer` or `model-configure`
  (now hold it, choose its colour); calm proof; a `video-band` close. A product page: `product-hero`, then a
  `scroll-turn` or a `material-study`.
- **A place** (a lodge, a vineyard, a surf school, a trail), Cinematic + 3D Parallax: a `depth-landscape` or
  `video` opening; calm; `video-acts` of a day there; calm; `zoom-through` into the place or a `depth-track` of what you
  do; calm; `video-credits` or a `video-band` close.
- **A restaurant, a bar, a venue**, Cinematic + 3D WebGL: a `video-type` opening; calm; the menu in words; a live
  `scene-3d` or a `product-viewer` of the signature thing (a bottle, a dish) where it fits; `video-words`; a close on film.
- **A studio, an agency, a maker**, Cinematic + 3D Parallax: a `video-reel` opening; calm; `infinite-zoom` or
  `split-scroll` through the work; calm; `video-gallery`; credits.
- **A product without a model** (an app, a service), 3D Parallax + 3D WebGL: a `subject-title` or `depth-landscape`
  opening; calm; a drawn `scene-scroll` of how it works; calm; `card-stack-3d` of features.

The home page carries the strongest moment of every part the site uses; the other pages each carry one or two, in their own
place in the story. Write the words first and give each moment a reason to be there.
