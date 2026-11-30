# Websites: what the person asked for ends up on the site

2026-11-30. Flag: `STUDIO_ASKS` (on unless `off`).

## Intent

A person describes the website they want in their own words. Everything concrete they ask for must end up on the site, and what
they ask for (not a keyword rule in code) decides which of the kit's pieces the site uses, so different requests give visibly
different sites.

Before this, the description reached only the interviewer. The Brief had no place for what was asked, so an ask survived only if it
happened to land in a page's section intents, and no planner ever read the person's own words. The kit's pieces were chosen from
counts in the Brief (two prices → a price list) and keywords for the kind of business, and a business no recipe named always got
film and depth.

## The Brief's fields

Both optional, so a Brief made before this reads exactly as it did (no new keys, the same site-map key).

```ts
said?: string            // the person's description as typed. Written by code, never by a model.
asks?: {
  id: string             // short kebab-case, unique: sections are tagged with it. Made from the words when left out.
  said: string           // what they asked for, a short quote of their own words (≤ 240 characters)
  page: string           // the key of the page that carries it
  piece?: string         // the kit piece that best does it; plain prose needs none
  cannot?: string        // set instead of piece when a website can't do it: the nearest thing the site offers
}[]                      // 30 at most
```

`piece` is one of: a ready-made section (`PriceTable`, `MapBlock`, `Timeline` …), a piece any site can name (`Countdown`,
`ImageCompare`, `Accordion` …), a chart as `Chart:<type>` (all 16 types), or a move by its name (`count-up`, `marquee` …). Film,
depth and live 3D are not pieces: they stay the Brief's `experience`.

A plan section may carry `asks: string[]` (optional): the ids of the asks it does.

## Where asks flow

1. **The interview** (`studio/builder/src/site/interviewer.ts`, `prompt/site/interviewer-asks.md`). The run writes `said` itself,
   from the description the API hands it. The system prompt gains the asks section and `<kit_catalog>`: every piece an ask may name,
   a line each saying its job, built by `askCatalog()` (`site/asks.ts`) from the kit's own sources (kit-digest's piece list and job
   lines, studio-shared `blocks.ts`, the kit's chart adapters, the motion moves). It is the same for every site, so it sits in the
   cached system part (about 4.7 KB). The interviewer records each ask once the pages and their sections are written, names the
   piece when one fits, never asks the person about pieces or layout, and for something a website can't do says so in its read-back
   and records `cannot`. Asks in later answers and in a change are recorded the same way.
2. **Every plan agent** reads `said` and `asks` in the Brief (`briefText`).
3. **Page writers** (`plan-run.ts` `pageWriterTask`, `prompt/site/plan-content-asks.md`): the task lists the asks the page carries
   (the words, the piece and what it needs) and what a website can't do with the offer that stands in. The writer tags the section
   that does each ask. A move an ask names is allowed on the page even when the design family doesn't list it.
4. **Composers** (`composerText`, `prompt/site/plan-compose-asks.md`): `<asks>` quotes each ask beside its tagged section and its
   piece. The ask's piece is named for that section and outranks what this kind of business usually shows; the fit rules still hold,
   and when the words can't fill the piece the composer names the nearest and says what stands in.
5. **Section writers** (`build-run.ts` `sectionPart`): a tagged section's ask quotes what the person said.

## The checks, all in code

- **At the interviewer's tool** (`checkAsks`): any patch to `asks` is applied, then the whole list is checked and saved tidied. A
  piece must be a catalog name (case repaired, a bare chart type read as `Chart:<type>`, a near miss answered with "did you mean");
  a page must be a page of the Brief (a path is read as its page). `said` at the top of the Brief can't be patched by the model.
- **Before the interview finishes** (`siteFinishGaps`, `{ asks: true }`): a description of 12 words or more with no asks recorded
  is a gap. `finish` is sent back at most twice in all, so this can't loop. Not for a site read from a URL. At the end an ask whose
  page was taken out is moved to the home page.
- **A page writer's `done`** is refused, naming the ask, while an ask of its page has no tagged section: twice at most, then the
  page stands and the ask is reported. An ask on a page that doesn't exist is the home page's (`settledAsks`). A tag that names no
  ask is dropped.
- **After a page's composer** (`settleAskPieces`): an ask with a piece whose tagged section isn't built with it gets the piece in
  code when the section's words fit it (`checkKit`); a move is added to the section's motion. When it doesn't fit, or the composer
  chose a ready-made block, the section stays as composed and the job log says why.
- **After the build** (`writeAsksReport`): `site-specs/<slug>/asks.json`, one entry an ask:

  ```ts
  { id, said, page /* its path */, section?, piece?, status: 'met' | 'nearest' | 'cannot' | 'missing', note? }
  ```

  `met`: its section is written and uses the piece (or it needed none). `nearest`: the section is written another way; `note` says
  with what. `cannot`: `note` is what the site offers instead. `missing`: no section carries it, or that section wasn't written.
  The job's log gets one summary line and one line a thing not met. An unmet ask never fails a build.

## The default parts

`kitFit`'s default (a kind of organisation none of the recipes name) was film and depth for everyone. It is now no heavy part: such
a site gets what the person's words ask for (`hearKit`, the interviewer's `experience`), else the plain kit with the pieces its asks
choose. Matched kinds keep their recipes, and the person's words still win (2026-11-19 one-kit design). This part is not behind the
flag.

## The flag

`STUDIO_ASKS=off` in `studio/api/.env` (passed to every runner, `proc.ts` `INHERIT`): the interviewer's prompt has no asks section
and no catalog, `said` isn't written, patches to `asks` aren't checked, `finish` doesn't ask for them, `briefText` leaves both
fields out, the planners' and writers' prompts say nothing of asks, no check runs and no report is written. A Brief with no asks
behaves that way with the flag on too.

## Checks

```bash
bun studio/builder/src/site/asks.ts --check          # the catalog, the tool's checks, the planners' half, the report
bun studio/builder/src/site/plan-run.ts --self-test  # with the asks cases
cd studio/api && bun test test/site-asks.test.ts     # the interviewer's tools
```

## Not done here

- The two-step path (a site from a URL, plan edits) reads asks in the Brief but has no coverage check of its own.
- The Brief page doesn't show asks yet, and the Ready card doesn't show the report.
- The build's design rules were not widened for a move an ask adds beyond the design family's own; a paid end-to-end round will show
  whether a writer is refused for one.
