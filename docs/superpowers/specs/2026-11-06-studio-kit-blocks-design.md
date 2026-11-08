# STUDIO Kit blocks — design spec

**Status:** plan approved 2026-11-05, with the UI Contract in §10 approved with it. Extends `2026-11-03-studio-websites-design.md`. Behind `STUDIO_KIT_BLOCKS`, **off**: gate 4 (§6, results in §11) was reported and didn't meet its own bar, so it is the person's decision whether to turn it on.

## 1. Why
Websites have no ready-made complex pieces: every section is TSX written by an Opus writer, and nothing draws a chart. People asked for beautiful charts, animated tables and effects by giving only a spec, and they asked for a guarantee that it fits the generated design.

Measured on 31 sites and 652 sections: writers cost $44.90. Only 21 sections contain a `<table>`, 9 an `<svg>`, none a chart. So **charts add beauty but save nothing; the saving comes from blocks replacing common sections**. Features, services, cta, contact, faq, map, gallery, stats, timeline, pricing, team, testimonials, events and news are 444 of 652 sections (68%) and $25.60 of that cost.

## 2. Scope
Websites from the **interview** only, never one with `brief.source`. The App track, the database, the interview and the design library's format don't change. With `STUDIO_KIT_BLOCKS` off, sites build exactly as before.

## 3. Taking on a site's design
- **Marks and words.** A site's accent only promises `accentInk` on `accent`, so a pale accent on a pale page is a fine button and a line nobody can see. `markTokens` (`studio-shared`) writes into `tokens.css`, per palette: `--accent-mark` (3:1 on canvas and surface), `--accent-text` (4.5:1), `--band-mark` and `--band-text` for the ink tone, and ten category colours for each. Only lightness moves, in OKLab, so a yellow becomes an ochre rather than mud. 14 of the 31 test looks needed it. Tones expose them as `--mark` and `--mark-text`.
- **Tokens everywhere.** `globals.css` gains `text-mark`, `bg-mark`, `text-mark-text`, and shadcn's names mapped to the kit's, declared on `:root, [data-tone]` so they re-resolve inside a `Section` tone. Two shadcn names mean something else here: `bg-accent` and `bg-muted` are rewritten to `bg-surface`, and `text-accent-foreground` to `text-ink`, when vendoring.
- **Voice.** `look.voice` (`{ heading, title, figure }`, a few classes) is the design language as classes, for sections no writer touches. The art director and the tailor write it; `lookProblems` refuses anything but weight, case, tracking, italics and `text-mark`.

## 4. Charts
`<Chart type rows />` draws 16 types with Chartory's free Hearth set (MIT, vendored in `src/kit/charts/chartory`, every change marked `kit patch` and listed in `charts/README.md`): isomorphic SVG on the server, a thin client layer for entrance and hover, nothing to install. `chart.css` bridges its tokens to the site's. Each chart renders three variants (small, medium, large) and a container query shows the one that fits its column.

`adapters.ts` turns a plain table of strings, which is all a Plan can hold, into each type's own shape: figures as they are read ("£1,200", "48K", "72%"). The builder runs it at plan time, so a table that can't be drawn is refused there.

**Facts:** charts state numbers. A figure not found in the brief is refused unless the section lists `data` in `samples` (`chartFactProblems`).

Recharts was rejected by measurement: 3.8 renders an empty `<div>` on the server, breaks the no-JavaScript rule, and costs 146 KB gzipped. ECharts remains the fallback behind the same API, and wasn't needed.

## 5. Blocks
15 sections in `src/kit/blocks`: `FeatureList`, `StatsBand`, `FaqList`, `CtaBand`, `ContactBlock`, `MapBlock`, `Timeline`, `PriceTable`, `CompareTable`, `DataTable`, `GalleryGrid`, `LogoWall`, `TeamGrid`, `Testimonials`, `ChartBlock`. `styles.ts` holds every class each variant draws as plain data, read by the block to render and by the builder to judge it against a family's rules.

The catalog (`studio-shared`, `blocks.ts`) gives each block its section kinds, its variants, which of a family's `lists` styles each variant fits, and the words it has a place for.

**A block in the Plan.** `planSectionSchema.block: { el, variant?, head?, size?, pad?, width?, frame?, columns?, highlight?, chart?, meter?, classes? }`. Composers choose it in `set_composition` instead of writing prose. The words come by reference from the section, never retyped, so they can't change. It compiles to an ordinary `src/sections/<page>/<id>.tsx` (`block-source.ts`), marked `// @studio-block`, written at scaffold, server-rendered, and editable by the Preview's change agent. There is no runtime renderer, which would lose both of those.

**What stays written:** the home page's first section, every page's strongest moment, anything carrying the idea or a signature piece, and at least one section on a page of three or more. That is where a site's character lives.

**No words dropped.** A section holding a copy key, an item key or a picture its block has no place for is refused, and needs a composition.

## 6. The fit guarantee
**What it guarantees:** everything measurable (colours, contrast, type, shape, layout, the family's rules) is checked by code on the real site, and a block that fails is replaced by a written section. A misfit doesn't ship, and the worst case costs what a site costs today. **What code can't guarantee is taste:** that is covered by a vision judge, blind review and the person's own look, reported honestly with the scores.

**Gate 1. Kit proof, before an element joins the catalog** (`bun run kit:fit`, `kit-fit.ts`). The gallery (`/kit/charts`, `/kit/blocks`) under every real look on the machine, all four tones, 1280 and 390 px, in three states: motion off, JavaScript off, motion played. For each piece:
- Colours: two opposite looks; a painted colour that doesn't change is hard-coded, and fails.
- Words: against what is really behind them, from the pixels (4.5:1, 3:1 when large), never under 9 px on screen. Marks: a data colour's strongest use at 3:1; every other use visible.
- Categories in a chart stay apart (OKLab distance).
- Type: only the site's two faces. Shape: corners that follow the site's.
- Layout: nothing wider than its column, clipped, or over another label.
- JavaScript off: in the server's HTML and shown. Reduced motion: nothing hidden or moving. After motion: nothing hidden, nothing left animating.

The check is itself checked: `/kit/planted` holds 13 bad pieces, one per kind of mistake. If any gets through, the run stops and says the check can't be trusted. It writes a report and a page of pictures for a person to look through.

**Gate 2. Family fit, at plan time** (`blockChoiceProblems`). The variant has to fit the family's `lists`; the words have to fit the block; the compiled source, which writes out what it draws, goes through `checkFile` under the family's `never` and `must` rules. `head`, `frame`, `lines` and `labels` follow from the fingerprint unless the composer says otherwise. A refusal goes back to the composer with the reason.

**Gate 3. Fit on the real site, during every Build.** `Inspector.fit` runs gate 1's measurements on the running site in its own look, on desktop and phone, as the writers start, so a failed block joins them at once. Once neighbours exist, a cheap vision judge (`block-judge.ts`, Haiku, `prompt/site/block-fit.md`) sees each block in place with the design language and scores it; under `BELONGS_AT` it goes to a writer too. Replacements are logged in `.studio/blocks-replaced.json` and counted in `result.json`, so weak elements can be fixed at the source.

**Gate 4. Whole-site proof, before blocks are on by default.** Existing sites composed again with blocks (`plan-run --mode recompose`: same words, look and pieces), plus fresh runs through the whole Plan, against their baselines. Fresh reviewers who see only screenshots score "reads as one design" and "looks made for this client". Blocks stay off unless scores are within 0.5 of 10 of the baseline. Scores, cost, time and pictures go to the person, who decides.

## 7. Costs of the fit gates
Measurement costs no tokens. The judge is about $0.003 a block, and a replaced block costs what a written section costs today.

## 8. Settings and commands
`STUDIO_KIT_BLOCKS=on`, read from `studio/api/.env` and passed to the runners with the design library's settings. `bun run kit:fit [--base url] [--looks a,b] [--pages /kit/charts,/kit/blocks] [--only piece] [--out dir]`.

## 9. Not in this work
Effects (Magic UI, Fancy Components, Cult UI, cobe, Paper Shaders) follow gate 4, each through gate 1 and added to `MOTION_EFFECTS` so a family must allow it. Paid packs, interactive client charts, 3D and Lottie, swapping blocks in the Preview, block preferences stored in the design library.

## 10. UI Contract
UI approved: 2026-11-05 (with the plan; the kit gallery is its prototype). One line in a section on the Plan page's Words tab, where its layout would be.

| Screen | Route | Key components | Hook | Schema | Endpoint |
|---|---|---|---|---|---|
| Plan | `/p/[slug]/spec` | Section row in `plan.tsx` | `useSite` | `planSectionSchema.block` | `GET /projects/:slug/site` |
| Brief (added 2026-11-09) | `/p/[slug]/brief` | `LookView`, `LookEdit` in `site/brief.tsx` | `useSite` | `siteBriefSchema.design.avoid` | `PATCH` of the Brief, as for every other field |

```
| Kit block: Compare table, on canvas. Drawn from these words, in this site's design, with no writer.
```

## 11. Measured (2026-11-05, API-equivalent USD, one run each, so read the scores as ±0.5)
- **Gate 1 on the charts:** 31 real looks, 16 types on all four tones, desktop and phone, three states. The first pass found 1,528 misfits; real defects fixed in the vendored code or the bridge (hidden table pushing phones sideways, labels unreadable on marks, faint accents on pale pages, categories that look alike on near-monochrome palettes, labels colliding at medium widths, a milestone label overlap). The last full pass left only sankey labels on the accent tone, which the catalog now refuses. Blocks and tables: the last full pass found cards on an ink band reading under 4.5:1 for mid-tone palettes, fixed with a per-palette `--band-muted` (0 of 38 looks below 4.5:1 now). One flake remains in the motion pass under machine load; it did not reproduce twice in a row.
- **The check's own proof:** 13 planted misfits, all caught. It once failed to catch the moving one when its period matched the re-sample interval: fixed, and it is why the proof exists.
- **Weight:** no chart layout code or font metrics in any browser chunk (checked in a production build); a site with charts ships 276,287 gzipped bytes of scripts against 276,184 for one without; a chart is about 4.8 KB gzipped of HTML.
- **Judge calibration** (Haiku, 18 planted cases over 3 sites): a template dropped in is refused 6 of 6, a section in another site's colours 4 of 6, sections as written 2 of 6 refused (so it is stricter than generous). Each judgement costs about $0.001.
- **Gate 4, whole-site proof:** the same words and look composed again with blocks, against the original, for five sites; four reviewers who saw only screenshots with random codes, two rounds. "Reads as one design" 7.35 → 7.70 (round 1), 7.37 → 7.50 (round 2); "made for this client" 6.05 → 6.05, 5.99 → 5.65. One site fell by 1.6 and 1.3 in both rounds (a design built on snapped, tab-notched stacks of cards, where a plain list reads as foreign), and one by 1.65 on "made for this client" in the second. Another site rose by 2.2: its original had a desktop hero that renders as an empty white slab, a bug in the original. **The gate says within 0.5, so blocks stay off by default.** Reviewers also reported faults that aren't from blocks: headings breaking mid-word, a tight poster-heading leading, a bare text link as a closing call to action.
- **Cost:** Build alone, original against blocks: $0.78 / $1.07 / $0.97 / $1.40 / $1.36 against $0.48 / $1.00 / $0.87 / $0.88 / $1.16, about 18% less. Composers cost about the same. The recompose runs reuse the words and the look, so they can't be put beside a whole original site's ledger. Build time was not shorter in these runs (three to five builds shared one machine): not proven either way.
- **Share of sections that became blocks, after the gates:** 8 of 14, 2 of 14, 3 of 16, 6 of 18, 3 of 21; 5 to 57%, and a site whose idea is carried by every section keeps few. Sites whose design is a device carried through every section (a line, snapped tabs) lose blocks to the judge, which is working as intended.
- **A site with real numbers:** a co-operative with twelve months of figures produced three charts (generation by month, membership, a year-by-year line), each from the brief's own figures, and the fact check refuses a chart whose figures aren't there.

## 12. Added 2026-11-09: rendered quality, planning knowledge, three kit pieces
Nothing here is committed. Measured on this machine, one run each.

- **Rendered quality checks** (`builder/src/site/quality.ts`, `Inspector.legibility`): eleven measurements on the rendered page, plus kit-fit's contrast, overlap and clipping on written sections. One polish round, undone if it breaks anything, never a failed build or a gap. `result.json` records `quality`. Roughly 35 to 40 findings across 11 finished sites, most of them tap targets under 24 px. False readings found and removed while calibrating: Next's dev-tools badge, and decoration pinned to the screen landing across text in a full-length picture.
- **Real Builds on copies of three finished sites:** found 1, 9 and 1, fixed 0, 9 and 1, for $0.05, $0.18 (with one ordinary fix round for a form that failed once) and $0.02. All exited 0 with no gaps. The miss is a hero whose layout is broken at a deeper level than one class. The undo path has not been exercised: no polish broke anything.
- **Planning knowledge:** `design.avoid` in the Brief (the real interviewer recorded it in the person's words; the Brief page shows, edits and saves it), industry notes (`builder/src/site/industry.ts`, 41 kinds distilled from UI UX Pro Max, MIT), and the default looks generated sites drift into, in `plan-family-invent.md` and `plan-look.md`.
- **Kit pieces:** `ShaderField` (five WebGL effects ported from Taste Skill, MIT, 11 to 13 KB gzipped each, loaded near the screen), `ImageCompare`, `Countdown`. `kit:fit` on `/kit/effects`, the new pieces only: 25 looks, 150 visits, everything fits, and it caught all 13 planted misfits. Verifying found and fixed two real faults: an opaque canvas drawn once under reduced motion could repaint as a black band, and a drag on the before/after slider stopped after one step because of the browser's native image drag.
- **`shader` is only for a technical subject** (`isTechnical`), refused in the family, the look, the page and the written code, and used once on a page at most.
- **Still open:** no Plan has chosen `shader` yet, so `ShaderField` hasn't been on a generated site; WebGL was tested on software rendering only; gate 4 has not been re-run; the token saving has not been measured. Outside the new pieces, the same `kit:fit` run reported the look `old24`'s muted text on surface at 3.86:1 (StatsBand, DeviceFrame) and one `WordRotate` flake in the motion pass.
- **Vendoring rule, applied:** Casberry (no licence), Origin Kit (bans starter kits), getLayers (no redistribution) and the 21st.dev marketplace (bans redistribution and scraping) can't go in the kit.

