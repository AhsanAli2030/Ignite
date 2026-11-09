# Studio apps: the website design system in generated full-stack apps

Date: 2026-11-09. Plan: bring what the website track learned (design families, an art director, tones, a tested kit, charts, motion, rendered checks) into generated apps, which stay compiled from the manifest.

## 1. What was wrong

- **One skeleton.** SkyFare's and Sole Canvas's dashboards were one layout in two colour schemes. The build prompt gave every app the same recipes.
- **Broken pages shipped.** Nothing rendered a page before Ready, beyond testing that it answers.
- **A thin vocabulary.** No tones, no motion, three chart variants, no sections for a public page.

## 2. Rendered checks (`studio/builder/src/app-quality.ts`)

The website's rendered checks (`site/quality.ts`) and pixel measures (`site/kit-fit.ts`), on app pages, signed in per role, desktop and phone. Pages with a `[param]` are reached by following links a person can see. Parts of a page are tagged while it is measured, so generated output doesn't change.

One polish round after the app is live: fixers repair what a page's writer can reach (classes, an element's `parts`, a heading's tag). Findings inside a kit element are reported, for the kit to be fixed. The round is undone if a page breaks or findings rise, and never fails a build. Result: `<job>/quality.json`.

Calibrated by eye on six built apps. On the same 195 pages, 924 findings became 365 (before the kit fixes):

| Change | Why |
|---|---|
| A text behind Tailwind 4's `sr-only` (`clip-path`) isn't read | Hidden chart tables reported as overlaps |
| Text cut off by its box, or in a closed answer, ends at the box | Truncated cells and closed accordions reported as overlaps |
| WCAG 2.5.8 spacing exception for small targets, apps only | Back links and table rows with room round them |
| App small text floor 11 px, not 12 | Working screens set labels a size below a website's |
| Counts and initials (3 characters or fewer) can fill their badge | Tab counts and avatars |
| A bar pinned inside the page is measured where it stands | It lay across other words in a full-length picture |

Kit defects the check found, fixed once in the runtime: status colours under 4.5:1 on their own tints; raw dates in record names (`Flight 13 Fri Nov 06 2026 12:30:00 GMT+0500`); values spilling out of `facts`; `facts` and `card` written for tiles losing their padding in other variants; a wide table pushing a phone page sideways.

## 3. Shared foundation

`design.css` gains what a band of a page needs that a palette doesn't say outright, worked out when the app is generated (`emit/colour.ts`, the website's arithmetic, held to the same answers by `test/app/colour-parity.ts`): `--base-*`, `--mark` and `--mark-text` (the accent sure to read), band colours, chart categories, a fluid type scale, status colours made to read on their own tints.

`runtime/web/kit.css` has the four tones on the shadcn variables an app uses.

`bun run app:kit-sync` copies chosen pieces of `studio/sitekit` into `runtime/web/site/`, following their imports and rewriting the names the two kits use differently. Sitekit stays the one source; `--check` reports drift. `motion` is added to a project that lacks it.

New elements: `band`, `figures`, `drawing`. `chart` gains `type` (16 drawings over a `group`, a `date` or written-out `rows`, each loaded on demand). `dataTable` gains `rows`.

**`bun run app:fit`** measures the gallery under every real look, light and dark, desktop and phone, by laying each app's `design.css` over the running gallery. It proves itself first on planted misfits.

## 4. Each app its own structure and language

- **Seed:** new axes `dashboard`, `list`, `record`, `form` with the same history and `needs` rules.
- **Look agent:** finds the one idea first, then writes a design language, a direction per page kind, and one or two signature drawings, saved as `art` in `look.json`. The drawings become named views any writer can place.
- **Writers:** the fixed recipes are replaced by the drawn directions and the language. Page-craft rules come from the website composer: a strongest moment on every page, no two neighbours alike.
- **Distinctness:** a dashboard built like another app's gets a note, as a home page does.
- **Interview:** `design.avoid`, the person's words on what it must not look like.

## 5. Public-page vocabulary (public and customer areas only)

`motion: "reveal" | "stagger"` on block-level view nodes, which replaces the node's tag so no wrapper changes layout. Elements `splitText`, `marquee`, `countUp`, `imageReveal`. Sections from the kit's blocks: `featureGrid`, `ctaBand`, `priceTable`, `compareTable`, `testimonials`, `teamGrid`, `logoWall`, `timeline`. Effects: `pattern`, `grain`, `gradientField`, `imageCompare`, `shaderField` (technical businesses only).

## 6. Smaller writer prompt

Full reference only for elements this app can use; one catalog line for the rest.

## 7. Not in this work

A design library for apps, per-page composers, per-app TSX pieces, server rendering of public view pages, a second batch of effects.

## 8. UI Contract

| Screen | Change | States |
|---|---|---|
| Brief, Look and demo section (interview outline and editor) | A field "What it must not look like (optional)", a textarea under Direction, hint "A competitor, or a style you are tired of. Studio keeps away from it." Same words as the website brief | Empty: hidden in the read view. Filled: shown as "Not like" in the read view |
| Spec page, Look panel | Above the colours: "The idea" (one sentence) and "Design language" (the agent's short paragraph) in the panel's body type | While the agent works: absent. An app built before this: absent. Long text wraps; it isn't clipped |
| Spec page, Look panel, direction list | Four more facets from the seed: Dashboard, Lists, Records, Forms, in the same list and style as Header and Footer | As the existing facets |

## 9. Results (2026-11-09)

Six apps rebuilt from their saved briefs through real Studio and compared with the originals. Same checks on both, run on the finished apps. Costs are API-equivalent.

| | Original (average of 6) | Rebuilt (average of 6) |
|---|---|---|
| Spec + build cost | $4.06 | $6.30 |
| Spec + build time | 5.3 min | 10.0 min |
| Rendered problems | 343 on 192 pages (1.79 a page) | 66 on 202 pages (0.33 a page) |
| Broken layout (overlap, clipped, squeezed, off-screen, mid-word) | 28 | 7 |
| Contrast failures | 156 | 35 |
| Blind reviewer, mean of three scores out of 10 | 6.4 | 7.3 (preferred on 5 of 6) |
| KPI-card blocks | 18 | 0 |

Bugs the rebuilds found, fixed in the generator: a conditional around a list with an empty state produced code that didn't parse and took the whole app down (now also reported at check time); a load reading another load's record 404'd the page (now supported); a hung model call could stall the polish round (now capped per piece and per round).

Writers used `figures` 31 times, `drawing` 11, `band` 4 and `chart` with a `type` 10. They used none of the public-page sections and effects, which are tested and available: making writers reach for them is the next step.

### Second round: page recipes, a smaller polish, the 7/10 rule for apps

The same six briefs rebuilt once more, one at a time through real Studio, after routine staff pages moved to code (`studio/builder/src/recipes.ts`), the polish was narrowed to what breaks a page, and app looks joined the design library (`studio/builder/src/app-library.ts`). The problem counts were taken with the same check as above, after the kit and generator fixes below.

| | Previous rebuild (average of 6) | With recipes (average of 6) |
|---|---|---|
| Spec + build cost | $6.30 | $4.68 |
| Spec + build time | 10.0 min | 10.0 min (9.2 without a measuring bug, since fixed, that cost one app 4.7 min) |
| Rendered problems | 66 on 202 pages (0.33 a page) | 60 on 191 pages (0.31 a page) |
| Broken layout | 7 | 13, none on a recipe page |
| Contrast failures | 35 | 31, of which 17 are on one app's phone pages that run wider than the screen, where the reading is unreliable (the two checked by eye are legible) |
| Blind reviewer, both sets in one sitting | 7.1 | 7.3 (preferred on 4 of 6) |
| Dashboard pairs alike | 2 of 15 | 0 of 15 |
| Pages from recipes | 0 | 101 of 200 |

The cost target ($3.20 to $3.60) and the time target (4.5 to 5 minutes of build stage; it was 7.7) were not met. Writers all start together, so the build waits for the slowest one, and that one always has the hardest pages: recipes took away the easy pages (money) but not the hard ones (time). Opus writers are still 65% of the cost.

Over 8 builds, 139 recipe pages had 15 findings and no broken layout (0.11 a page), against 0.34 a page on the 120 pages written by a model.

Reuse, on one brief (a nail bar) built both ways: $4.45 and 8.4 minutes when a new look was designed, $3.36 and 7.3 minutes when a saved look was reused. All 14 structure choices were kept and the colours, fonts and central idea were remade. The judge is strict and a close business sits between 6 and 7 from one call to the next (a nail bar reached 7 on 2 of 5 calls, a barbershop 3 of 5, a hair salon 3 of 6, a physio clinic and a dog groomer never), so with a small library few builds will reuse.

Later change, at the user's request: a look the person described is saved and can be reused like any other, as on websites. The judge reads their words; their named colours and fonts are kept exactly, and the idea grows out of their words.

Changed from the plan: a look is saved when every page opened and none was simplified. The plan's `quality().ok` was false on seven of eight builds, because it expects KPI cards for every role, which says nothing about the look.

Bugs found by this round, fixed: a `<div>` loading message inside a `<table>` (`each` in a table now draws it as a row); the measuring step waited 30 seconds per part on a page with a full-screen fixed background and then counted it as clean; a settings recipe bound to a profile the page's own people don't have; table rows with a click but no link, which a keyboard can't open and the check can't follow.

Found by this round, then fixed in the third round below: none of the 20 Studio-built apps compared here declared `backend.scopes`, so a signed-in customer's list showed every customer's rows (a client received all 14 appointments of 7 clients), and their own bookings were refused (400, `clientId`) or failed (500, a required end time nothing filled in).

Still open: staff pages are no longer polished on a phone, and one app's header runs wider than the screen on 22 of 35 pages.

### Third round: row ownership and booking

- **Ownership** (`studio/builder/src/ownership.ts`, FORMAT §3.1): worked out from the data model whenever Spec writes the manifest. A customer gets rows linked to them, or `through` something they own (an order's lines); a staff role only what the brief marks `ownedBy` it, including rows that point straight at the account (`principal: "User"`). `mark_shared` is the exception for rows other members are meant to see.
- **Booking** had four separate causes. A required server-owned field nothing filled (now refused when the agent writes the entity, with how to compute it in `hooks`). An invariant failing on an empty value (a value that isn't there yet can no longer break one, and hooks run before invariants so they judge the finished row). A `find` for "is this slot free?" that stopped with an error when the slot was free (a lookup later tested for being empty no longer has to find anything; FORMAT said the opposite of what the code did). Demo appointments lasting days instead of minutes, so nearly every time looked taken.
- **Also:** a third of what people own in the demo data goes to the demo login, so their area isn't empty; a create form starts from what the page's address already carries, so a choice isn't asked for twice.

Proved on real Studio builds with no hand-patching: the nail bar's client saw 5 of 14 appointments, someone else's answered 404, and in the browser the client booked online, the front desk booked, a double-booking was refused, and an appointment went from check-in to complete. On the airline, passengers and payments stayed with their booking, and adding to someone else's was refused. The notebook's fix was checked by applying it to the built app. Reference suites still pass: ShopCart 31, VOLT 17, HAVEN 22.

Apps built earlier keep their old model until they are next edited in Studio, or `bun studio/builder/src/ownership.ts <slug> --apply` and `app:gen` are run on them.
