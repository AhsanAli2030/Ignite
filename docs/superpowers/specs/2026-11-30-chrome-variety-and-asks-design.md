# Small-part variety for apps, footers for websites, and websites that follow the person's words

30 November 2026. Follows the lookalike check of 29 November (`~/Downloads/studio-lookalike-check.html`).

## Why

The check found no reskins, but 17 of 28 app pairs read as "same maker". The judge named five parts nobody had
varied: the sign-in "new here" block, the phone tab bar with "More", the top bar's logo tile, add forms with the
button at the bottom right, and the "© 2026 Name" line. Every website had one footer arrangement. Separately, a
person's plain words reached only the interviewer, so nothing made sure each thing they asked for was built, and
kit pieces were picked by keyword rules.

## Goals

- Two Studio apps no longer share those five parts by default.
- Websites draw one of five footer arrangements.
- Each thing a person asks for on a website is recorded, mapped to a kit piece by reading, carried to every step,
  and checked.
- Hand-made specs compile to exactly what they did. Everything switches off.

Not goals: the from-URL path's change coverage; the same asks idea for apps.

## Approaches considered

1. **CSS only, hashed from the app's name** (how table details vary today, `house-details.ts`). Cheap, but CSS
   can't change words ("More"), order (buttons) or structure (a crumb trail). Rejected.
2. **Per-element props pinned through `design.elements`.** Fits the existing pin path, but one preset per element
   clashes when two frames use the same element differently, and forms drawn from blocks never pass through it.
3. **One manifest setting, `design.house`, read by the runtime** (chosen). Five keys, drawn by the seed like any
   other axis, written by `pinDrawnVariants`. Recipe pages, writer pages and fallbacks all get it with no markup.

## Part 1: apps (`design.house`)

| Key | Values (first is the kit's own) | Drawn in |
|---|---|---|
| `tabMore` | more, menu, scroll, account | `ElTabBar`, `runtime/web/el-frame.tsx` |
| `brandMark` | tile, circle, outline, bare, none | `ElBrand`, `el-chrome.tsx` |
| `formActions` | end, start, full, split, bar | `EntityForm` (`forms.tsx`), `ElFormFields` (`el-field.tsx`) |
| `back` | link, crumb, button, chip | `ElPageHeader`, `el-header.tsx` |
| `smallPrint` | standard, plain, bare, split | `ElSmallPrint`, `siteFooter`, the storefront footer (`copyrightLine`, `spec.ts`) |

- Schema `tools/modctl/src/app/schema.ts`; reaches the app as `SPEC.design.house` only when set
  (`emit/web.ts` `designChoices`), so an app without it is unchanged.
- Seed axes `tabMore`, `brandMark`, `formActions`, `backLink`, `smallPrint` (`studio/builder/src/design-seed.ts`,
  `HOUSE_AXES`), part of `STRUCTURE_AXES`, so a new app moves away from recent apps on them too.
  `pinDrawnVariants` (`distinct.ts`) writes them.
- **Sign-in invitation:** the sign-in page is written by an agent, so this is a drawn instruction, not a kit
  setting: seed axis `invite` (six placements) goes to the page writers (`pages-run.ts` `directionText`,
  `prompt/build-pages.md`). It is not checked in code.
- `STUDIO_VARIETY2=off`: none of the six axes is drawn.

## Part 2: website footers

A `footer` field on the variety card (five forms, the names `axes.ts` already uses), drawn with the header's
rules, rendered by a kit `SiteFooter`, with richer footer data from the Brief. Details in
`2026-11-28-website-variety-design.md`.

## Part 3: the person's asks

Brief fields `said` and `asks[]`; the interviewer maps each ask to a kit piece from the whole catalog; page
writers, composers and section writers see them; coverage is checked at each step and written to
`site-specs/<slug>/asks.json`. Details in `2026-11-30-website-asks-design.md`. Off with `STUDIO_ASKS=off`.

## Part 4: test setup

- `STUDIO_HISTORY_IGNORE_BEFORE`: a hidden name is hidden only for entries older than the cutoff.
- Generated-app databases carry the replica's `_wt_<name>` suffix (`tools/modctl/src/db-name.ts`).
- `variety.ts --replay`: the free draw replay, kept in the repo.

## Left to the builder / known limits

- A look's own `parts.mark` classes can still restyle the brand mark over the drawn shape.
- The sticky form bar sits above a fixed tab bar through `--frame-bottom`.

## Measured (30 November)

- **Apps**, the same eight requests rebuilt: "same maker" pairs 11 of 28. The round before read 17, and 16 when the same
  screenshots were judged a second time, so about five pairs is noise: a fall that is real but only just outside it.
  The judge's reasons name the logo tile far less; sign-in and the footer line are still cited most.
- **Websites**, eight control requests: 6 of 28 pairs "same maker" or more, five footer forms across eight sites. One pair
  read as a reskin: two sites seven apart drew the same opening and the same header, because `drawAxis` fell back to "any
  value but the last" when its rule left nothing. Fixed after the round: an empty pool gives the value used longest ago,
  and a header is never the one a recent site wore with the same opening (`variety.ts`).
- **Asks**, six plain-word requests: every ask recorded and mapped; payment and sign-in marked as not possible with the
  nearest thing offered; each asked-for section seen rendering in a browser (`asks-seen/`).
