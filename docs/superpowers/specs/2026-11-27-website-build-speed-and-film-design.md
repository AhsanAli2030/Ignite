# Website build: fast, one agent per page, sites that differ (2026-11-27)

Ahsan: after Approve the site map and the pages take far too long although agents work in parallel; many agents stand on one page card; sites come out
the same type every time. Plan: `~/.claude/plans/in-the-website-generation-precious-sutton-of-c901a642-993e-4fba-a3bf-ba9b0dfe89ad.md`.
Decisions with Ahsan: the site map is planned **before Approve**; **one agent figure per page card** with a helper count and a row per section;
**readability check only** (`STUDIO_QUALITY=legible`, polish off).

## 1. What was slow (measured, `bun studio/builder/src/site/timing.ts --last=6`, seconds from Approve)

| | pakistancricketteam | neonspoon | kesselbrandt | clauseeffect | puddlecrumb |
|---|---|---|---|---|---|
| design ready | 55.9 | 8 | 62.3 | 212.5 | 107.2 |
| first page handed to the Build | 148.6 | 48.9 | 74 | 258.3 | 124.8 |
| first section ready | 295.6 | 41.7 | 97 | 290.9 | 147.2 |
| final checks | 485.4 | 143.8 | 185 | 482.3 | 210.2 |
| done | 550.6 | 168.7 | 244.2 | 574.6 | 302.5 |
| median section: model / tool | 36 / 35 | 14 / 28 | 10 / 26 | 17 / 32 | 11 / 19 |
| forms gate failed once | – | – | yes | yes | yes |

- Only the design was made before Approve, and in 4 of 5 runs it was made again at Approve: an early design started at round 1, then `settleKit`
  wrote the kit's default (depth) and the interviewer's last read took it away (or reworded the tone): the look key changed.
- After Approve every page went through a page writer, then a composer, then a writer per section — three Sonnet agents in a row.
- A section's code took 10–36 s; its tool call took another 19–35 s: a synchronous TypeScript check that held all twelve writers, and a browser look
  sharing four tabs, waiting 20 s when the site wasn't up.
- The final pass waited for `next build`; a race between two forms' sends made every site with two forms fail its forms gate once (a fix round,
  then tsc and `next build` again). `inspector.close()` once hung 229 s.

## 2. What changed

**Engine (`studio/builder/src/site`)**
- `build-run.ts` `writePart`: answers "ok" once its file passes the checker, the compiler and the kit checks (`endAfter`: no model turn paid to hear
  it). The running site's look moved off the call: `Looks` gathers a page's landed parts (800 ms), loads the page once on desktop and once on phone
  (`Inspector.sections`), sends a part it finds wrong back to the writers once (front of the queue), and marks the page checked with its picture.
- `live-types.ts` `LiveTypesClient` + `live-types-worker.ts`: the compiler in a worker thread (falls back to this thread). The final types gate uses its
  `checkAll` (warm) before a cold `tsc`.
- `Pool.next`: repairs first, then the lead page up to 6 writers, every other page 2, an idle slot to the page with fewest. `STUDIO_SITE_WRITERS`.
  The cache gate 30 s → 8 s (writers and page writers). Polls 1 s → 250 ms.
- Tail: forms sent one at a time; `next build` asked again only when it failed (`STUDIO_SITE_BUNDLE=off` skips it); the librarian starts beside the
  writers and is waited for 8 s at most, never when the build left gaps; the browser closes within 3 s; composers skip pages with no sections; Unsplash
  checks before the page writers' lock; fixer lanes carry their page.
- `quality.ts` `siteQualityMode`: `legible` (default) = words against the pixels behind them, words on words, words cut off; a fixer only when the
  contrast is under 55% of what it needs. `full`/`on` = the old polish; `off`.
- Site map before Approve: the design job (`--mode prelook --pages`, prompt `MAP_REQUEST`) makes or reuses (`--reuse-prep`) the design, says so
  (`site.prepared`: the API merges it into the Brief at once), then runs the one run's plan half (`oneRun(..., { designed: true })`) into its own folder:
  `map.key`, `pages/<key>.json`, `map.ready`. The Plan at Approve (`--through --prep`) adopts every page planned for the same brief
  (`followPrepMap`, `siteMapKey`) — lanes said done, "Planned before you approved" — and plans only what is missing.
- `structure.ts`: twelve home-page shapes (front door, the thing first, menu up front, led by pictures, told as a story, proof first, what's on,
  the price list, the people first, the place, the answers first, in figures). Drawn per site by code from what the brief can fill and what the
  business is, never the last two sites' shape nor the one the same saved design wore; a hero opening and a cta ending each at most 3 of the last 6.
  Told to the home page's writer up front (`<page_shape>`), recorded in `opening.json` (`archetype`, `ending`). `timing.ts`: the harness above.

**API (`studio/api`)**: the look key reads phrases plainly (`siteLookKey`); the kit's default is written only once the interview is over
(`settleKit({ final })`); `prepareSiteLook` queues the map once the brief is open (not for film, depth or 3D sites; `STUDIO_SITE_PREP=design` keeps the
design alone; cost `STUDIO_SITE_PREP_COST`, 2.5); a queued job starts at once (`onQueued`); a website's build makes room (`makeRoom`).

**Web (`studio/web`)**: see the UI Contract below. `designingSite`: a map job whose design is done no longer reads as "designing".

## 3. UI Contract: the website build board

- **One figure a card.** `siteTeams` groups every agent at work by the card it works on (`placeOf`: a page's words and layout, a section writer by its
  lane's `page`, a fixer by its own page, never "the first page being fixed"). `siteLeads` keeps at most six figures (`lead:<n>`, stable): a figure
  whose card is done lingers 1.8 s ("Checking · Home"), then walks to the next card that needs one. Its words: `Writing · Opening`, `Fixing · Menu`,
  `Layout · About`, `Words · Contact`, and the rest of its team as a `+3` chip in the tag. The summary counts every agent ("12 agents at work").
- **A row per section** while a page is made (`page-card.tsx` `Parts`): its kind ("Opening"), its heading, its state in a word and a mark — planned
  (ring), queued (dashed), writing (lit, a sheen along the row), checking (breathing), fixing (amber), done (a tick that pops once). Six rows at most:
  done ones folded first ("3 done"), the last counted ("+2 more"). Under the card: "2 of 5 sections · 3 writers", or "Queued".
- **Pace.** A design made before Approve is not played again: no design scene, a one-line design strip on the board (colours, "Aa", where it came
  from), the cards in within ~0.9 s and real from the first moment, the crew out as soon as an agent works. A design made after Approve plays 4.2 s.
- **Feed and window.** The Now feed says sections as they are written ("Home · Opening written"); the summary adds "14 of 31 sections"; the live
  window follows each newly ready page, staying 6 s on each (a pin keeps one).
- Reduced motion: no sheen, no pops, no walk.

Mock: `_scenario` `{ slug: 'lumenweddings', status: 'BUILDING', oneRun: true, prepared?: true, stack?: true, play | at }`; checks
`e2e/tests/site-build-film.spec.ts`; pictures `e2e/tests/shots/site-build-shots.spec.ts`.

## 4. Measuring

`bun studio/builder/src/site/timing.ts --last=N` (or `--slug`, `--job`): every milestone from Approve, model vs tool time per section, most writers,
longest stretch with none, cost. Never judge from one run; check `uptime` and swap first (on 2026-11-27 the machine sat at load 48 with 23 GB swap).

`bun studio/builder/src/site/structure.ts --simulate --n=40` over the 40 latest briefs here: 11 shapes; hero openings 10% (was 33/39); cta endings
25% (was 33/39).

## 5. Results

Mock (`studio/web`, `e2e/tests/site-build-film.spec.ts`): 3/3 pass — a prepared run's board is real within 2 s with no design scene; never more than
one figure a card and no two tags overlapping over 15 s of a 12-writer run; a page's rows show their states and "n of m sections".

**Run 1, real, `law-playful` (clauseeffectstudio5), 2026-11-27, machine at load 30–40 with 27 GB swap.** The client approved the moment the interview
ended, so nothing was ready at Approve (the worst case): the design job invented a new family (215 s), planned the 8-page map on it (30 s more), and the
Plan at Approve adopted **8 of 8 pages, spending $0** ("8 of 8 pages were planned before you approved"). Done 525 s from Approve (the same brief this
morning, also designed at Approve: 575 s), 0 fix rounds, $3.24 in all, rated 6.5/10 (look followed 8/10; campaign average 6.1). Its home page opened
on an intro panel, not a hero. Still slow inside the build: a section's tool call took a median 33 s after 10 s of writing — the type checks of twelve
writers queued on one compiler thread on a swapping machine — and the types gate 59 s. Changed after it: a section writer's call checks the file's syntax
only and answers at once; its types are read in the background (Looks), a failure goes back to a writer once.

**Run 2, real, `cafe-loud` (staticbeanstudio3), after the syntax-only change.** The client read the Brief for 48 s (the design was ready; live 3D,
so no map before Approve by design). From Approve: design 4.5 s, first writer 4.7 s, first section ready 10.4 s, site live 18.6 s, first page checked
59 s, last section 64 s, final checks 104 s, done 161 s, 0 fix rounds, $0.94 after Approve, rated 7.5/10. A section's tool call: median 0 s (was 19–35 s).
The 64→104 s gap is the ready-made blocks' measure and judge (Haiku) and one block rewritten, still after every writer: the next step to move per page.

Lessons: an edit under `studio/api` or `studio/shared` restarts the dev API and kills the run going (one run lost, $0.19); the test client must wait for
the background job to begin before waiting for it to end (`site-e2e.ts --think=prepared`); Approve fills in form addresses, so `siteMapKey` leaves
`sendTo` out (proved on a real brief).

## 6. Ready the moment the pages are written (2026-11-27, evening)

Ahsan's Pakistan Day build (3 pages, 15 sections, cinematic + depth + 3D, machine at load 33 with 22 GB swap): every section written 3:12 after Approve,
the site live since 1:50, the job PASSED at 10:40. After the last section: 1:52 of per-page checks (types, a hidden browser on desktop and phone, a
picture: the card's "Checking"), 0:14 judging ready-made sections, then 5:22 of final checks (whole-site types, `next build`, every page toured again,
forms) with one fix round for "a word breaks across two lines".

Decision (Ahsan): a website is Ready when its last section is written. No checks after that and no background work: no pictures, no repair.

- `STUDIO_SITE_CHECKS` (`quality.ts` `siteChecks`): `none` (default) or `full` (everything above, as before). Passed to the builder with
  `STUDIO_SITE_WRITERS` and `STUDIO_SITE_BUNDLE` (`api/src/studio/paths.ts`: they were never passed before).
- `build-run.ts` with `none` (`FAST`): no compiler thread, no browser, no librarian; a writer's file passes the static checker and a syntax parse
  (`putQuick`) and is accepted; a page is `checked` as its last part lands; after the writers `finishFast`: one more writer for a part still a skeleton,
  what is left is a gap (its page "needs work"), `result.json { checks: 'none' }`, exit. No design is saved to the library from an unchecked build.
- API: the summary says "written and live"; the site map is planned before Approve for live-3D sites too unless a Meshy key is set.
- Web: a ready page with no picture keeps its rows, all Done; no launch hold when the run has no check phase; the Ready line is "Every page written and
  live"; the thread lists "Check the code" / "Check that every page works" only in a build that runs them.

Accepted with it: a page that fails to render, a form that doesn't send, a type error or unreadable text ships as Ready; ready-made sections that don't
fit are not replaced; cards have no pictures. `STUDIO_SITE_CHECKS=full` in `studio/api/.env` brings all of it back.

**Run 3, real, `cafe-loud` (espressovinyl), `STUDIO_SITE_CHECKS=none`, machine at load 28.** The client read the Brief 189 s, so the design and the
5-page site map were ready ("The design and the site map are ready: 5 pages", $0.85 before Approve). From Approve: first writer 12.5 s, first section
20 s, first page ready 29 s, site live 40 s, last section 46 s, **done 48.9 s** (run 2, same case with checks: 161 s; the five sites before this work:
166–575 s). 5 pages, 24 sections, 12 writers at once, Plan $0, Build $0.76, no check phase and no gate event, summary "5 pages and 1 form, written and
live". Every page answers 200; rated 7.5/10 (look followed 8.5), the same as the checked run.

## 7. The stuck Home page, and 3D models used as they are (2026-11-27, night)

**Parallax Shoe Store** (approved 25 s after the interview, so the map was still being planned): three pages ready at 215 s; Home waited 7 min 51 s on
one 3D shoe that was already downloaded. The time went to Studio drawing its own pictures of it in software graphics (5 views, 8 cut-apart parts, 96
turn stills), then studying them, painting 3 looks and pinning 4 hotspots. At 627 s the build **failed**: "Home → hold-it uses a 3D model that wasn't
chosen (model:shoe)". That was a bug of Part A: `followPrepMap` copied the prepared pages and their media but never recorded the media as chosen, so the
plan check refused every adopted page with a 3D model, depth photo or clip. Fixed in `mirrorMedia`; `plan-run.ts --check-adopt <prep job> --slug <s>`
reproduces it on that run's files with no model (refused before, ok after).

**Ahsan: "the 3D model is taken from somewhere; there are models, no self creation."**
- `model-source.ts` `prepareModel`: the library's (or the person's) model, downloaded once, compressed once, described from the GLB's own header
  (`glbInfo`), with the library's own preview as its still (a clear one where there is none). 60 s limit. The shoe: **1.2 s** from the cache (was 7 min
  51 s); a Poly Haven stool never downloaded before: 9.6 s.
- Deleted: `model-studio.ts`, `model-studio-page.ts`, `model-details.ts`; the tools `look_at_model`, `model_parts`, `set_model_details`,
  `model_from_photo` (Meshy).
- 3D models only on sites with live 3D. Not offered any more: `scroll-turn`, `model-tour`, `model-configure`, `material-study`; `parts-breakdown` is for
  photos. Old sites that have the drawn records still build (the kit and `syncModels` read them).
- A section waits at most 30 s for a model (`MODEL_WAIT_MS`).
- Board: a page the pre-Approve job is still writing is "Words" with its errand ("Getting the 3D model"), not "Planned"; the summary says "1 page still
  being planned" instead of "13 of 13 sections".
- The site map is planned before Approve for live-3D sites too (the Meshy exception is gone with Meshy).

Not changed: depth photo cut-outs and film clip encodes still run on this machine before a page can use them. The site's slow start that day (213 s)
was the machine (load 130, 20 GB swap).

The library's own colourways (`ownColourways`) are the model's `looks`: each by its name, its swatch read from that material's texture in the file.
Without it the swatches vanished (the planning agent used to make the looks) while the writer's words still promised them.

**Real run, `shoe-parallax` (parallaxsneakerstore), approved the moment the interview ended (the case that failed):** passed; model chosen and ready in
0.2 s; 3 of 3 pages adopted from the pre-Approve map; from Approve: design 103 s (it was still being made), first writer 104 s, site live 159 s, done
183 s, no gaps; rated 6.5/10, "live 3D sneaker … delivered". Checked in a browser: the shoe draws, three swatches, Street changes it, no page errors.
Open from its rating (not this change): a light home on a dark brief, rust CTA buttons instead of signal orange, gaps round a range carousel.

**Real run, `shoe-parallax` approved after the work before Approve was done (app3dsneakershowcasestore):** the Brief was read 155 s (design and map
ready). From Approve: design 2.7 s, first section 10.7 s, live 11.3 s, first page 12.4 s, last section 22.4 s, **done 23.4 s**; 4 pages, 21 parts, no
gaps, the library shoe with its three colourways; rated 7/10, the 3D sneaker "delivered". Its rating's open points: weak parallax, off-white heroes on
a dark brief, brown CTA buttons, hero text flush left.

Found by re-running the Build screen checks: with no checks, the launch's old check list still showed for the 360 ms between the last page and the
Ready card, and a page with all its sections in said "Checking". The list now shows only in a build with a check phase; the card says "Finishing".
`site-build-film.spec.ts`: 8/8 (4 checks twice).
