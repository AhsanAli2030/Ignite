# STUDIO Design library — design spec

**Status:** plan approved 2026-11-05; UI Contract in §8 approved with it. Extends `2026-11-03-studio-websites-design.md` (§13, "Design families").

## 1. Why
Every interview-built website pays Opus to invent a design family (`invent.ts`) and an Opus art director to write its look. Measured on the 7 most recent interview sites (usage ledger): $3.70 and about 8 minutes per site, of which the inventor is $0.30 (about 85 s) and the art director $0.43. Composers and writers are 74% of the cost and don't change. A saved, reusable design lets a site that fits an earlier one skip the inventor and use a cheaper Sonnet tailor: about $0.60 and 2 minutes saved per match (estimates).

## 2. Scope
- Websites started from the **interview** only. Not the App track; never a site with `brief.source` ("Start from a website").
- No database change, no interview change.

## 3. The library (`studio/design-library/`, git-tracked)
`systems/<id>/system.json` and `systems/<id>/pieces/*.tsx`. No committed index: it is built in memory from the folder (plus the 10 built-in families of `families.ts`) when a Plan starts, so two people adding systems never conflict.

A system holds only what can move between clients: `fingerprint` (9 axes, `axes.ts`), a generalised `family` (no `never`/`must`: those are re-derived by `rulesFrom(fingerprint)` on use), a `card` (summary, suits, avoid, mood, surface, density, aliases), `look` (type scales, radius, buttons, motion, design language, optional palette hint), `chrome` (header and footer directions), `pieces` (with roles; the idea piece is always `idea-mark.tsx` exporting `IdeaMark`), `status` (`proven` | `seed`) and `origin` (a hash, never a slug or a name).

Never stored: site words, uploads, summary, character, imagery, any client name, person, place, contact detail or social URL. No palette when the person gave colours or a logo; no hex colours in seeds.

Sharing: Studio never pushes. `bun run designs:publish` validates and commits only this folder; others get it through merge and pull.

## 4. Matching (`setDirection`, `plan-run.ts`)
Skipped for sites with `brief.source` and when `STUDIO_DESIGN_LIBRARY=off`. Any failure falls through to inventing.
1. Load and validate each entry alone (schema, fingerprint, fonts in the catalog, non-empty lists); a bad entry is skipped.
2. Filter in code: structure within 2 axes of this machine's last 2 sites or of this project's previous direction; ids already tried on this project; this site's own saved system; imagery conflicts (non-photography briefs keep only `drawn-only` / `type-only`; 3 or more uploaded photos exclude those two).
3. Keyword shortlist of 12, with 6 slots reserved for `proven` entries.
4. A Haiku judge (`plan-design-match.md`) rates each 0–10.
5. Reuse at `STUDIO_DESIGN_MATCH_AT` (7), seeds included (changed 2026-11-06: seeds needed 8 and so missed many fits); ties go to `proven`. Otherwise `inventFamily` runs unchanged.

Two rules keep reuse from making every site look alike, which is what the design families were made to stop. The ten built-in families are **not** reuse candidates unless `STUDIO_DESIGN_BUILTINS=on` (a first calibration matched 16 of 17 briefs, almost all to them); they stay the inventor's fallback. And a structure that already appears `STUDIO_DESIGN_REUSE_CAP` (2) times among this machine's last 8 sites, the site it came from included, rests.

On a match the family is built from the system (built-in families use `familyById`), `drawDirection` runs, and `direction.json` gains `library: { id, name, score, why, status }` (or `missed: <closest score>` for an invented site) and a top-level `tried` list.

The **tailor** (`lookAgent`, Sonnet, `plan-look-tailor.md`) replaces the art director: it copies the stored pieces in import order (each re-checked), sets the header and footer directions, and remakes the palette, a taken type pair, the idea sentence, `IdeaMark`, summary, character and imagery. Same tools and `lookProblems` as the art director. It can't finish until `IdeaMark` and the language's first sentence have changed.

## 5. Saving (`build-run.ts`)
After a passed build with no gaps: guards (no `brief.source`; `direction.invented` present; no `direction.library`; more than 2 axes from every existing system) are checked before spending and again at save. A Sonnet librarian (`library-generalise.md`) returns metadata and exact `{from, to}` replacements and file renames; code applies them, renames the idea piece to `IdeaMark`, runs a leak check and compiles the pieces. It starts when the site is scaffolded, beside the page writers and the final checks, so it is ready when they are and can't fail the build; a build that fails still pays for it (about $0.15), and the end waits for it at most 45 seconds. It writes to the main checkout (replicas read main plus their own). Measured on the first 5 saves: about $0.15 each, not the $0.04 first estimated. A passed build matched from a `seed` makes it `proven`.

## 6. Commands (root `package.json`)
`designs:list`, `designs:match <slug>`, `designs:calibrate`, `designs:seed`, `designs:import-brands --from <dir>`, `designs:publish`, `designs:remove <id>`.

## 7. API
`GET /projects/:slug/site` gains `design: { source: 'library' | 'original', name?, score?, why?, closest? } | null` (null for a site from a URL), read from `direction.json`. The runner settings `STUDIO_DESIGN_LIBRARY` and `STUDIO_DESIGN_MATCH_AT` are passed through `site-worker.ts`.

## 8. UI Contract
UI approved: 2026-11-05 (with the plan). One line on the Plan page's Look tab, under the specimen's buttons; the screen is otherwise unchanged, and the look lane's label and model come from the job.

| Screen | Route | Key components | Hook | Schema | Endpoint |
|---|---|---|---|---|---|
| Plan | `/p/[slug]/spec` | `LookSpecimen` + `DesignSource` line | `useSite` | `siteViewSchema.design` | `GET /projects/:slug/site` |

```
[Play the motion] [Light|Dark]                         [Try another look]
From Studio’s design library: Facing Pages, matched at 8/10. <one-line reason>
   or
An original design for this site. Nothing in the library fit well enough (closest: 5/10).
```

## 9. Risks
Built-in families are generic and may match often (limited by the last-2 rule and a remade palette and idea; checked with real runs). Tailor quality: if Sonnet's idea is weak, move it to Opus low (about $0.08 more). Saved designs aren't reviewed until `designs:publish`. The 64 brand docs have no source or licence note: check before publishing them.

## 10. Measured on 2026-11-05 (first implementation, API-equivalent USD)
- **Seeding the 5 clean interview sites:** $0.73, about $0.15 each (the plan estimated $0.04). **Brand documents:** $5.55 for 64: 33 saved, 31 skipped as near-duplicates of a structure already in the library (brand sites collapse into about 33 distinct structures). 39 designs in all, 7 `proven` and 32 `seed`.
- **Calibration** (`designs:calibrate`, 20 interview briefs, each without its own design): 16 of 20 match at 7. An upper bound: the briefs are repeat organisations whose siblings seeded the library, and calibration skips the reuse cap. A first run without the two rules in §4 matched 16 of 17, nearly all to built-in families.
- **Matched run** (a clinic against "Big Windows Off-Centre", 8/10): Plan $1.16 against $1.60 for the same clinic invented; the design step $0.09 (tailor) + $0.002 (judge) against about $0.73 for inventor + art director. Build $1.11, no gaps, the stored pieces used across its sections. The tailor was refused once for a palette too close to the site the design came from, then passed. Wall time of the Plan about 2.5 minutes by polling, against 3.8 to 6.6 minutes for invented Plans (approximate).
- **Seed run** (a car auction against a brand-derived seed, 8/10): Plan $1.15 against $2.01 invented; Build passed, and the seed became `proven`.
- **Original run** (forced by `STUDIO_DESIGN_MATCH_AT=10`, which also proved the setting reaches the runners): "Full Volume Bill" invented; the librarian saved it as "Centred Poster Stack" with no client terms, once "Build again" ran after it was moved to start with the writers.
- **Plan page:** both variants of the line seen in a real browser against the real API; no console errors.
- **Tuning that mattered:** the first judge prompt rated 16 of 17 at 7 or more, and a stricter one 3 of 17 (it treated stock photographs as a reservation). The shipped prompt says a score must agree with its reason and that photographs are not a reservation for a world that is easy to picture.
