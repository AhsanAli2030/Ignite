# Studio Premium: several website styles on one site

Date: 2026-11-15. Status: implemented. Extends the website styles (`2026-11-15-studio-website-styles-design.md`) and
their detailed designs (`…-cinematic-film-design.md`, `…-depth-worlds-design.md`, `…-webgl-showroom-design.md`).

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## What the person sees
The interview's three style cards are now toggles: press none, one, or several.
- **None:** a standard site, made exactly as before.
- **One:** that style's site, exactly as before.
- **Two or three:** a **Premium** site ("Premium · Cinematic + 3D Parallax + 3D WebGL"). Every chosen style's best
  moments are on one site, in one art direction, with calm between them.

"Clear" goes back to standard. The own-video uploader shows when Cinematic is chosen, and the own-model uploader when
3D WebGL or 3D Parallax is.

## The brief
`brief.experience` is a list of styles in a fixed order (cinematic, depth, webgl), with no repeats. A preprocess reads
every stored shape:

| Stored | Read as |
|---|---|
| no field, `'standard'`, `[]` | `[]` |
| `'depth'` (any one style's name) | `['depth']` |
| `cinematic: true` (the oldest form) | `['cinematic']` |
| `['webgl', 'cinematic', 'webgl']` | `['cinematic', 'webgl']` |

Helpers in `studio-shared/src/site/experience.ts`: `stylesOf`, `hasStyle`, `isPremium` / `isPremiumStyles`,
`premiumLabel`, `sameStyles`, `PREMIUM_PITCH`. `styleOf` stays as a deprecated helper: one style, or null.

## How the styles stack
| Seam | With several styles |
|---|---|
| Kit reference (`kitDoc`) | KIT.md, then KIT-PREMIUM.md, then each chosen style's doc |
| Prompt addenda (`stylePrompt`) | `plan-<base>-premium.md`, then each chosen style's addendum |
| Kit pieces (checker) | the union of the chosen styles' pieces. Live 3D is refused only on a parallax site without WebGL |
| Plan checks | each chosen style's own checks, then `premiumProblems` |
| Content tools | each style's tools. One `find_models` / `choose_model` pair, whose wording follows the styles |
| `done` | needs a cinema look when Cinematic is chosen, and a depth world when 3D Parallax is |
| Models | prepared both ways when 3D Parallax is chosen (`flat`: parts and a turn). `syncModels` keeps the GLB when 3D WebGL is chosen too |
| Design library | a card stores one style as its name (as before) or a Premium set as a list, and is offered only to a site with the same set |

## Premium rules (`premiumProblems` in `plan-run.ts`)
On top of each style's own rules:
- at most **four** heavy moments a page (a section on a clip, a deep parallax section, a live 3D section) and **three**
  pinned ones;
- **never two heavy moments in a row**: a calm section between;
- **one style a section**;
- away from the home page, at most **two** styles' heavy moments on a page.

## What each style is for
The Premium prompts and KIT-PREMIUM.md give each style a role, so the site reads as one story:
- **film** for openings, atmosphere, acts and endings;
- **depth** for worlds, journeys and things coming apart;
- **live 3D** for the product the visitor holds.

The content agent decides the film's look and the depth world first, in one palette. The recipes cover a product brand
(all three), a place (Cinematic + 3D Parallax), a venue (Cinematic + 3D WebGL), a studio, and a product with no model
(3D Parallax + 3D WebGL).

## The kit
- `/kit/premium` places a Showreel, a PartsBreakdown, a ProductViewer of the same model, a zooming TitleKnockout and a
  Landscape on one page, with calm sections between.
- On a phone the page's "Pause video" switch now sits in the bottom right corner (bottom left on a wide screen). The
  Premium gallery showed it covering the Showreel's "Watch the film" button.

## Verified
- The shared, builder, API, web and kit code typechecks.
- The checker's self-test passes 85 cases, 11 of them new Premium cases, for example:
  - film, depth and live 3D together;
  - live 3D allowed on 3D Parallax + 3D WebGL, refused on Cinematic + 3D Parallax;
  - a WebGL piece refused on Cinematic + 3D Parallax.
- The plan rules' self-test (`bun studio/builder/src/site/plan-run.ts --self-test`) passes 20 cases:
  - a standard site, and each style alone as before;
  - the Premium limits;
  - one model, live and taken apart, on 3D Parallax + 3D WebGL.
- All 63 stored briefs (in the replica's and the main checkout's site-specs) read correctly, in every old shape.
- **kit:fit**, one gallery at a time: `/kit/premium`, `/kit/cinematic`, `/kit/depth` and `/kit/webgl` all fit, 28 looks
  each.
- **Interaction checks** (scratchpad `prem-interact.ts`): 11 on `/kit/premium` and 22 on `/kit/cinematic`, all
  passing. On the Premium page:
  - one pause switch for every clip, which pauses them all;
  - the model comes apart, then draws live and turns when dragged;
  - the knockout opens as the page scrolls into the word;
  - one live WebGL context at a time;
  - on a phone, the switch is clear of the opening's actions and the page never scrolls sideways.
- **Six sites built end to end** by the replica Studio from interview briefs (driver: scratchpad `prem1/`):
  - **Regression, one per kind, each made as before:**
    - Velvet & Oak Home (standard): only the ordinary motion, no style pieces;
    - Saltline Sea Swims (Cinematic): a cool grade, a scroll-played swim with subtitles, a split reel;
    - Isla Venn Studio (3D Parallax): a subject in front of her name, a 3D carousel, an infinite zoom;
    - Tick & Shutter Works (3D WebGL): a live product opening, a lineup, an exploded camera.
  - **Halden Sound** (Premium, all three styles):
    - the film's look (bleach) and the depth world (a product on paper) were chosen together, each one's reason
      naming the other;
    - the home page: the radio live, calm, the radio taken apart, calm, the radio turned by the scroll;
    - `/radio`: a live viewer and a film band;
    - `/workshop`: a showreel opening and film acts with title cards.
  - **Corrie Bothy Trails** (Premium, Cinematic + 3D Parallax):
    - footage graded duotone in the same blue-grey and ember as the drawn dusk mountains;
    - a drawn opening, a portal of firelight, a depth track of routes, a film close.
- **Older sites:** the 21 earlier style sites, plus the six new ones, were refreshed onto the new kit and typecheck
  with no errors.
- **Fixes the builds led to:**
  - **One model, one look:** Halden's live radio wore walnut, while its parts and turn showed the model's own white.
    On 3D Parallax + 3D WebGL the parts and the turn are now drawn again in the look `set_model_details` names
    (`pictures`, the first look by default), in about 30 s.
  - **Openings and an in-flow header:** with a header that sits in the page, a full-screen Showreel pushed "Watch the
    film" below the first screen. `ScrollHeader` now publishes `--header-flow`, and Showreel, VideoBand and
    SubjectTitle leave that room. A Landscape stays a whole screen: shortening it raised its ridges into the words
    (caught by kit:fit on `/kit/depth`).
  - **The pause switch:**
    - it sits bottom right on a phone, clear of an opening's actions;
    - it steps out of the way while no clip is on or near the screen (it covered Saltline's footer);
    - it stays while it has keyboard focus.
  - **VideoPortal:** the window starts below the words above it. A display heading in `before` was covered by the
    growing film (Corrie).
  - **Corrie's opening** was fixed by two change requests (`/`). The first shrank the heading to a label, and the
    second gave it back its size. The heading, line and action are now on the first screen, over the fog.
