# Studio 3D Parallax: worlds in depth

Date: 2026-11-15. Status: implemented. Extends the 3D Parallax style (`2026-11-15-studio-website-styles-design.md`). Like
that style it is opt-in: a site gets it only when the person picks the **3D Parallax** card on the interview, and
nothing changes for standard, cinematic or 3D WebGL sites.

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## Why
The first parallax style had seven pieces, and in practice every depth site came out the same way: a hero of re-cropped
stock photos, a fly-through, a ring or a stack. There was no way to cut a subject out of a photo, so the stage-set look
never had real layers. The person asked for much more:
- things that come apart into their parts as you scroll, with the information appearing;
- beautiful layered backgrounds;
- real variety from one site to the next.

## What the best parallax sites do (the survey)
Firewatch, Apple's AirPods and Vision Pro pages, More Nutrition, Spyker, NASA Prospect, Longshot and the Codrops demos
of 2024–26 get their effect from a small set of moves:
- multiplane drawn worlds;
- real cut-outs with the type sandwiched between the planes;
- exploded stacks with leader lines;
- frame sequences scrubbed by the scroll;
- zooms through a word or a window, and clip-path shutters;
- horizontal pinned tracks, infinite zooms and tile shatters;
- atmosphere (dust, light leaks, grain, depth of field);
- pointer and phone-tilt parallax.

None of these needs WebGL at runtime, so this style still has none. Variety comes from procedural worlds drawn from a
seed, and from each site choosing its own world, reveal, camera and air.

## Assets: making depth from what a site has

| Source | Where | What it makes |
|---|---|---|
| A photo (an Unsplash id the Plan viewed, or the person's upload) | `picture-studio.ts` | `subject.webp` (the cut-out), `back.webp` (the photo without the subject, the hole filled push-pull and softened), `bands/<n>.webp` (planes by depth, far to near), `meta.json` (coverage, confidence, box, focal point, whether the subject stands in front) |
| A 3D model (the WebGL sources: uploads, Khronos, Poly Haven, Sketchfab) | `model-studio-page.ts` `parts`, `turn` | each part rendered alone from one camera (cropped, with its box, its way out and a leader-line anchor); a full turn as 48 stills, plus half-size ones for phones |
| Nothing | `world.ts` | a world drawn in code from the site's name: ridges, a sky, a sun or moon, clouds, stars, pines, lit windows |

**Models (all run on the CPU through transformers.js, Apache-2.0)**
- **BiRefNet lite** (`onnx-community/BiRefNet_lite-ONNX`, MIT) for the cut-out: about 10–20 s a photo.
- **Depth Anything V2 Small** (Apache-2.0) for depth: about 1.5 s. Its Base, Large and Giant sizes are non-commercial and
  are not used.
- **Not used:** RMBG (non-commercial) and @imgly/background-removal (AGPL).
- Weights download once into the main checkout's `studio-data/ml-cache` (about 370 MB, shared by every replica).

**Planes**
- A subject that passes the checks (covers 4–75% of the frame, at least 86% of its pixels clearly in or out, runs off at
  most two edges, and stands in front of its surroundings) stays whole as the nearest plane. A face is never sliced
  from its shoulders.
- The rest is cut where its depths fall evenly. Cut points that land on the same value (a sky) merge, so no plane is
  empty.
- Each plane covers the place of everything nearer with its own colour carried in. A plane never holds a copy of what is
  in front of it, so moving layers leave no ghost behind.

## The kit (`studio/sitekit/src/kit/depth`)

**Shared runtime**
- `camera.ts` `useDepthCamera`:
  - spring-smoothed scroll progress, and the raw progress for frame indices;
  - pointer lean on desktops;
  - the phone's tilt: iOS asks for permission from a tap, and the camera never offers it inside Studio's preview frame.
- `media.ts`: `scene:` and `model:` lookups, and the planes as depths.
- `Atmosphere.tsx`: canvas motes at three depths that pause off screen, and washes for fog and light leaks. Under reduced
  motion it draws one fixed still frame.
- **Without JavaScript and under reduced motion:** every piece is the flat, finished layout.

**Pieces and effect ids**

| Effect | Piece | What the visitor sees |
|---|---|---|
| `depth-landscape` | `Landscape` | A drawn world: mountains, hills, dunes, sea, city, forest, canyon or shapes; flat, paper or painted; day, dusk or night. The layers drift apart, lean to the pointer and the sun sinks |
| `depth-scene` | `DepthScene` | Layers, or a prepared photo's own planes; the camera tilts, pushes in (dolly) or rises (crane); the words can sit between planes |
| `subject-title` | `SubjectTitle` | A magazine cover: the subject cut out in front of a giant title. The photo keeps its shape, and the subject breaks out of the frame as the photo draws back |
| `parts-breakdown` | `PartsBreakdown` | Pinned. The object comes apart in depth (explode, stack or peel), each part is lit in turn and a leader line draws to its card, then it closes up |
| `scroll-turn` | `ScrollTurn` | Pinned. The object turns frame by frame on a canvas as the captions change |
| `photo-shatter` | `PhotoShatter` | Pinned. A photo breaks into tiles or strips in 3D, lines show in the gap, then the pieces settle into a looser grid |
| `photo-depth` | `PhotoDepth` | A framed living photograph |
| `depth-reveal` | `ShutterReveal` | Blinds, iris, curtain, shutter or diagonal reveal, tied to the scroll |
| `zoom-through` | `ZoomThrough` | Pinned. Fly through a word or a window cut in a wall into a picture |
| `infinite-zoom` | `InfiniteZoom` | Pinned. A dive through pictures, each held in the last |
| `depth-track` | `DepthTrack` | Pinned. Panels carried sideways, swinging in depth; keys reach every one |
| `split-scroll` | `SplitScroll` | Columns of photos running opposite ways |
| `atmosphere` | `Atmosphere` | Dust, bokeh, fireflies, snow, petals, leaks or fog |

**Upgrades to the original pieces:**
- `Carousel3D`: `shape` helix or coverflow, and a backdrop tinted by the front card.
- `CardStack3D`: `fall` fold or scatter.
- `Type3D`: `mode` cascade, cylinder or unblur.
- `TiltReveal`: `from` side or fold.
- `DepthDolly`: `path="curve"` and a distance haze.

## Plan
- **`set_depth_world`**: once a site, before the pages. It sets the world (landscape, diorama, product, gallery or
  architectural), the landscape kind, finish, hour, camera, atmosphere and reveal. The content agent is told the
  studio's last parallax worlds (`depth-worlds.ts`) and asked to make this one feel different. The composer receives
  the world and turns it into each piece's settings.
- **`prepare_picture`**: makes a viewed photo or an upload into `scene:<key>` and shows the sheet: the photo, the
  cut-out, the background left behind and the planes.
- **`find_models` / `choose_model` / `model_parts`**: on a depth site, a chosen model is also rendered taken apart and
  turned. `model_parts` shows the whole with numbered parts, which the cards cite as `copy.items[].part`.
- **Checks** (`depthProblems`):
  - each piece's media and counts;
  - the once-a-site moments: dolly, breakdown, turn, zoom-through, infinite zoom;
  - the pinned pieces never open a page;
  - subject-title opens a page, needs a clean cut-out and a title of one to three words;
  - at most three deep sections on a page;
  - every `scene:` is prepared and every `model:` chosen;
  - a model on a depth site appears only through parts-breakdown or scroll-turn;
  - `done` is refused until the site has a world.
- **Build:**
  - `scaffold.ts syncPictures` copies the photos and planes into `public/media/pictures/<key>/` and writes
    `src/site/pictures.ts`, which every site has (empty on any other).
  - `syncModels` gives a parallax site a model's poster, parts and turn, and never its GLB.
- **Checker:**
  - `STYLE_KIT.depth` has the new pieces;
  - `scene:` keys are checked;
  - live 3D is refused on a depth site;
  - the cinema-tone rule covers the new pieces;
  - 8 new self-tests (69 in all).

## Verified (2026-11-15, replica)
- **Typecheck and self-test:** builder, kit, API and web typecheck; the checker self-test passes 69 cases.
- **`kit:fit --pages /kit/depth`:** everything fits (19 looks, desktop and phone, still / no-JS / motion; all 13 planted
  misfits caught). The first run found 222 misfits in five groups, all fixed:
  - a zoom's closing words measured before you arrive;
  - a curved fly-through scrolling the page sideways;
  - a cover title measured against the subject that covers it on purpose;
  - a lead line over a landscape's ridges;
  - motes whose still frame depended on the time.
  Type3D's new modes failed once while two site builds loaded the machine, and passed when re-run.
- **Interaction checks (14, all pass):**
  - parts separate, their cards light in order, the leader line draws, and the parts close up again;
  - a turn draws new frames;
  - a zoom grows twentyfold and its words arrive;
  - a track reaches its last panel, and a panel focused by keyboard scrolls into view;
  - a landscape leans to the pointer and parts with the scroll;
  - reduced motion is still;
  - a phone page never scrolls sideways.

  They found two kit bugs:
  - The scroll target was only on the moving layout, so pieces followed the page's scroll.
  - motion handed opacity to a native ScrollTimeline that ignored the piece's offsets.
- **Picture studio:** 16–27 s a photo on four photos. The portrait, the headphones and the valley have clean cut-outs;
  the forest correctly has none.
- **Model studio:**
  - parts for the camera (5) and the sofa (3);
  - single-mesh models split into their pieces: the BoomBox into 3, the shoe into 8;
  - a 48-frame turn of the shoe, cropped to its sweep (1.3 MB desktop, 0.5 MB phone).
- **Three sites built end to end by the replica Studio from interview briefs, each a different world** (driver:
  scratchpad `depth3/`):
  - **Corrie Bothies** (guided hill days):
    - a paper-cut drawn Cairngorms at dusk with fog, a curved fly-through of the bothies and a sideways track of
      the routes;
    - a Studio change request then gave the fly-through and the track the world's drawn scenery.
  - **Halden Audio** (a repairable radio):
    - an engineer's-drawing design;
    - the radio taken apart into aerial, case and handle with a leader line to each card, and turned by the scroll.
    - The first plan had no breakdown, because the model was one mesh. After the island split, a re-plan chose
      parts-breakdown.
  - **Isla Venn** (portraits):
    - a cover with the sitter cut out in front of her name;
    - a sideways track of portraits, a dive through four pictures, a photo scene, a coverflow and a shatter.
  - The three older depth sites (ateliernord, kumoryokan, glasshouseco) were refreshed onto the new kit and still typecheck.
- **Not run live:** the gyroscope on a real phone (it needs a device, and it is never offered inside Studio's preview).
