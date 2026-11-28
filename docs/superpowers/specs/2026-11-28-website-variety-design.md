# Websites that come out different (2026-11-28)

## 1. Why

Ten unrelated businesses built in Studio on 2026-11-28 came out as one template in different colours
(report: https://claude.ai/artifact/HD3xxVXQ8386cKS51SY6hC; data `studio-data/campaign/2026-11-28/sites`):

| Trait | Sites |
|---|---|
| Home page ends on a call-to-action band | 10/10 (the drawn shape asked for something else in all 10) |
| Drawn mark (`IdeaMark`) above the opening headline | 9/10 |
| Same header parts, same sticky behaviour | 10/10 |
| Reveal + stagger on every section | 10/10 |
| Pale ground / warm accent / "calm" | 8 / 6 / 7 of 10 |
| Film sites that play a video | 0 of 7 (no stock-video key on the machine) |
| A saved design worn twice | 2 designs |

Sameness median 0.31, max 0.67; a blind vision judge called 3 pairs "same template" and 4 "same designer".

Ahsan's decisions: a Pixabay key; "saved looks only" stays on but a design is never repeated; the full fix (rules, then
new kit pieces); variety decided and checked only before Approve, nothing added after the writers.

## 2. The variety card (`studio/builder/src/site/variety.ts`)

One card per site, drawn in code when the design family is known (before Approve), clear of the cards of the last
sites on this machine (`studio-data/variety-cards.jsonl` in the main checkout, shared with every replica), saved as
`site-specs/<slug>/variety.json` and carried with a design made before Approve (`applyDesign`).

| Axis | Values | Rule |
|---|---|---|
| mark | none, logo, closing, dividers, opening-large, margin, over-heading | not the last 2; ≤ 2 of 10; over-heading ≤ 1 of 10 |
| ground | light, tinted, colour, dark (`canvasTemperature`) | not the last; light ≤ 3 of 8; left to the person when they named a page colour |
| mood | calm, editorial, kinetic (bounded by the brief's motion level) | ≤ 3 of 6 |
| lead | one move of the family other than reveal/stagger | not the last 3; ≤ 2 of 10 |
| reveal | sections fade in or not | fade-ins on ≤ 4 of the last 8 |
| worlds | two depth worlds, none of the last 3 depth sites'; landscape kinds of the last 6 refused | depth sites only |

Told to: the art director / tailor, the page writers, the composers, the section writers (`cardText`).
Checked by: `lookProblems` (ground, mood, lead, no reveal/stagger in the signature), `setDepthWorld`, the composer's
`set_composition` (no `IdeaMark` in a page's first section unless the card puts it there; none at all for none/logo),
and the section writers' file rules in `build-run.ts` (no `IdeaMark` for none/logo; no `Reveal`/`Stagger` on a still
site). All code, no model, nothing after the writers.

`bun studio/builder/src/site/variety.ts --check` · `--simulate --n=40`.

## 3. Round 1: rules and bugs

1. **Video.** `PIXABAY_API_KEY` in `studio/api/.env` (main checkout and replica; git-ignored). Without a key or the
   person's own clips, Studio no longer chooses film itself (`withoutUnfilmable`, `site.service.ts`); film the person asks
   for stays.
2. **The ending.** `structureProblems` refuses a home page whose last section isn't the kind its drawn shape ends with
   (`structure.ts`); the design's closing band now applies to the main action's pages, and to the home page only when its
   shape ends on a cta (`seed.ts`, `plan-content*.md`, `plan-compose.md`).
3. **Never the same design.** With saved looks only, a design worn by one of the last 20 sites rests (`rested`, halving
   the window while fewer than 4 remain); `NEAR_BEST` 1 → 2; picks still in a prep folder are shared through
   `studio-data/design-picks.jsonl`.
4. **The mark.** All 75 saved designs began "one recurring drawn mark, IdeaMark, set at the head of every page". The
   sentence is neutralised where a design reaches the tailor (`neutralMark`, read-time: the shared library is untouched),
   the prompts no longer place the mark, and a new import refuses the old wording.
5. **Palette and type.** The tailor gets the recent font pairs; an accent in the same hue as one of the last 3 sites is
   refused.
6. **Depth.** The landscape is no longer "the safe choice"; the world comes from the card.
7. **Motion.** `Reveal` is no longer "the default" in KIT.md.

## 4. Round 2: kit pieces

- **`HomeOpening`** (`studio/sitekit/src/kit/HomeOpening.tsx`; named so it never clashes with a section called `opening`): the home page's opening in eight layouts (statement, caption, split,
  overlap, collage, index, marquee, form); `media` takes a film, a depth scene or the design's mark. Gallery `/kit/openings`.
- **`SiteHeader`** (`studio/sitekit/src/kit/SiteHeader.tsx`): seven header forms (bar, centred, pill, strip, overlay,
  rail, bottom). The rail moves the page beside it and the bottom bar clears phones through `globals.css` (`body:has(...)`),
  so `app/layout.tsx` is unchanged. `MobileMenu` gained `always` (the overlay form). Gallery `/kit/headers` (kit-fit hides
  headers, so it is looked at, not measured).
- The card gains `opening` (not the last 4; ≤ 2 of 10; pictured layouts only where the design shows pictures, `form` only with
  a form, `index` only with 4+ pages) and `header` (not the last 3; ≤ 3 of 10).
- Enforced: the composer must name `HomeOpening` for the home page's first section (unless that section is a film, depth or 3D
  moment); the writers' file rules require `<HomeOpening layout="…">` (or a style opening piece) in that file and
  `<SiteHeader form="…">` in `chrome/header.tsx`.

## 5. Results

### Round 1 (2026-11-28, same 10 businesses, `studio-data/campaign/2026-11-28/r1`)

| Trait | Before | Round 1 |
|---|---|---|
| Home ends on a cta band | 10/10 | 1/10 (contact 5, map 2) |
| A saved design worn twice | 2 designs | none |
| Pale ground | 8/10 | 1/8 (tinted 3, dark 3, colour 1) |
| Reveal/stagger on sections | 10/10 | 4 of 8 sites have none |
| Same header parts | 10/10 | 8/8 (round 2) |

Bugs found on the way, fixed: cached clips named a removed replica's path (`video-source.ts`); prepared pages adopted
with half-encoded clips (`followPrepMap` → `unreadyMedia`); the writers' check knew only the clips present when the build
began, so every clip that landed later was refused and the film dropped (`build-run.ts` `refreshMedia`). Memory: two other
replicas' Studio web servers (11 GB each) starved the run; stopped.

Open: text over pictures and on the new dark/coloured grounds is sometimes hard to read (no checks after the writers).

### Round 2 (same 10 businesses, `studio-data/campaign/2026-11-28/r2`)

All 10 sites took their card's opening and header (openings: split, marquee, collage, statement, index, form, overlap, caption;
headers: pill, overlay, rail, centred, strip, bottom). Film plays on the sites chosen for it.

| | First test | Round 1 | Round 2 |
|---|---|---|---|
| Blind judge: same template | 3 | 0 | 2 |
| Blind judge: same designer | 2 | 0 | 0 |
| Similarity median / max | 0.31 / 0.67 | 0.29 / 0.50 | 0.30 / 0.48 |

The two "same template" pairs both repeated a new piece within the ten (two marquee openings; two side rails), so a repeated
opening or a rail reads as the same template whatever else differs. Caps tightened: an opening at most once in the last 8 sites;
rail, bottom bar and overlay headers at most once in 8; a tinted or coloured page can't take the hue of the last 3 sites' pages.

Bugs found on the way, fixed: the opening's check still named the old `Opening` after the rename (every opening refused, left a
skeleton); a pattern stopped at the first `>` (a form passed as JSX); a variety rule could leave a section as a skeleton (now it
steps aside on a writer's last try and for repairers); split and form headings broke inside words; a film's pause switch sat on
the rail; the index opening ignored items given as `title`/`text`.
