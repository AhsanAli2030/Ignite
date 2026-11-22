# Studio websites: one kit, chosen from the interview

Date: 2026-11-19. Status: implemented. Supersedes "who chooses" in the 2026-11-15 style specs (website styles, cinematic
websites, cinematic film, depth worlds, WebGL showroom, Premium). Everything else in them (the pieces, the plan checks,
the media, Premium's pacing) stands.

## What changed
Websites used to be standard unless the person ticked style cards on the interview: Cinematic, 3D Parallax, 3D WebGL
(two or three made a Premium site). Now there is **one kit and no selection step**. The interview reads what the
organisation needs and Studio uses the best of the whole kit for it. The person's own words always win: "no video",
"show our chairs in 3D" and "keep it simple" are all respected.

- The style cards are gone, and so is the interview's depth picker. The interview is the batched form (at most two
  rounds) that apps use: Studio writes the whole brief with its own defaults and asks only what it can't decide.
- The three heavy parts are **film** (`cinematic`), **depth** (`depth`, 3D parallax, no WebGL) and **live 3D**
  (`webgl`). The ordinary moves (reveals, parallax pictures, marquees) are on every site.
- Physically nothing changed: every site always got the whole kit. The pipeline is still keyed on
  `brief.experience` (prompt add-ons, kit docs, checker names, plan checks, media preparation) and every combination is
  as verified on 2026-11-15. Only **who decides** changed.

## The brief
- `experience`: the parts the site uses, as before.
- `kit` (new, defaults empty, so every stored brief reads unchanged):
  - `why`: one or two plain sentences on what each part is for here. The interviewer writes it; code writes it when
    the person's words moved the parts. The Plan's agents read it (with the person's own words) through `briefText`.
  - `asked`, `refused`, `plain`, `said`: what the person's words (and uploads) asked for or ruled out, and their
    phrases. Only code writes these.
  - `decided`: Studio has chosen (the interview, or an Explore). `heard`: the interview messages already heard.
- The rule everywhere: `experience = plain ? asked : (Studio's choice ∪ asked) − refused`.

## Who decides, in order
1. **The interviewer** chooses `experience` and `kit.why` in its first `update_brief`, generously, from
   `<kit_default>` (the usual parts for this kind of organisation) and the organisation's nature. A plain site only
   when the person asked for one (any language). `finish` is refused once when the parts are unchosen, empty without a
   plain request, against the person's words, or unexplained.
2. **The API settles** the kit each time the interview shows a form or ends (`InterviewService.settleKit`). It hears
   each interview message once (the description; the answers' typed words and notes; picked options count for parts
   but never make a site plain), uses the interviewer's choice, or the usual parts when nothing was chosen, and applies
   the rule. The live feed gets one "The kit: …" line.
3. **The Brief page**: the kit is server-owned on a whole-brief save (a form opened earlier can't put old parts back).
   The clauses the person **added** are heard: "a short film of the vines at dusk" in Motion adds film, and "flashy
   video sites" in what to avoid rules film out. The parts and `why` change with them, and a toast says so.
4. **Uploads**: the person's own clip asks for film and their own .glb model asks for live 3D. The uploaders are always
   on offer, on the interview and in the Brief's Motion. Once the brief is approved, an upload that adds a part makes a
   new brief version.
5. **Explored sites** (from a URL): only the person's request words add or remove parts, heard when the request is
   new. No usual parts.

## The words (`studio-shared/src/site/kit-choice.ts`)
English only. In another language the interviewer's judgement stands. The text is read clause by clause (sentences,
and the halves of "x, but y"), and the latest word on each part wins.

| Part | Firm words | Soft words (interview and Brief only) | Never |
|---|---|---|---|
| Film | video, footage, film, drone footage, showreel, time-lapse, slow motion | cinematic, like a film | video calls, video production, film photography, cling film, square footage, Instagram reels |
| Depth | 3D parallax, sense of depth, layered landscapes, dioramas | parallax | in-depth, depth of experience |
| Live 3D | WebGL, three.js, 3D model, 360°, configurator, .glb | — | 3D printing |

- A bare "3D" asks for live 3D, or for depth when the clause is about scrolling or layers. Ruling it out rules out
  both.
- A "no" within six words makes a refusal: no, not, without, avoid, don't want, tired of, instead of, remove. These
  are not refusals:
  - "not too much video";
  - "no more than one";
  - "don't mind a film" (an ask);
  - "remove the photos and add a video" (an ask for the video);
  - "no video on the contact page" (scoped to one page).
- A plain site only for clear words: "keep it simple", "no animation", "just text", "nothing animated". "Nothing
  flashy", "a simple website" and "a minimal look" are not plain. "Go all out" undoes plain.

## The usual parts (`kitFit`)
The Premium recipes, scored on the industry (twice), the one-liner, the offerings and the description. A tie goes to the
earlier row; with no match it falls back on the site type, then on film and depth.

| Kind | Parts | E.g. |
|---|---|---|
| Technical | depth, live 3D | software, SaaS, AI, fintech |
| Sober | depth | law, clinics, dental, insurance, accountants, trades |
| Product | film, depth, live 3D | furniture, audio, cameras, bikes, watches |
| Venue | film, live 3D | restaurants, bars, cafés, bakeries, theatres |
| Place | film, depth | hotels, vineyards, trails, salons, schools, events |
| Studio | film, depth | architects, photographers, makers, bands |
| Cause | film, depth | charities, foundations, communities |

## After the plan
A Plan edit or a Preview change that asks, in firm words, for a part the site was planned without is refused at once
with a clear 400 ("This plan was made without film. To add it, say so on the Brief … and approve it: Studio then plans
the site again with it."). It never runs an edit that can't use what isn't there. "More cinematic" and "parallax" can be
made with the ordinary moves, and a bare "3D" is answered by depth or live 3D. A retry of such an old change is refused
the same way. When a newer approved plan already has the part, the message says to approve that plan instead.

## Also in this change
- **Own clips without a stock key.** `find_videos` shows the person's own clips first and searches stock only with a
  key. `done` and the hints use `footageOn` (a key, or own clips). Before this change own clips were never offered
  without a key.
- **Design library.** A saved design is offered to a site that uses at least its parts. A design that draws everything
  in code or type is never offered to a site with film or depth. Before this change the library held 55 plain designs
  and no Premium ones, so an exact match would have left most new sites with no candidates.
- **Fixed-family fallback.** Families that show no photographs are not offered to a site with film or depth.
- The inventor reads `kit.why` (`whatTheKitIsFor`). The prompts and kit docs say "this site uses film (chosen for what
  this organisation needs)" instead of "the person chose Cinematic".

## Checks
- `bun studio/builder/src/site/interviewer.ts --self-test` covers:
  - 42 phrase cases, plus option, avoid and late-ask readings;
  - the settle rule;
  - the usual parts for 12 organisations;
  - 7 late asks;
  - what a Brief save hears.
- The checker (85), plan rules (20) and industry (53 kinds) self-tests are unchanged and pass.
- Every stored site brief (74 files, 124 database rows) reads with the new schema. The kit defaults to empty and the
  stored parts are unchanged.
