# Apps that feel new, not reskinned: structural variety for every kind of app

2026-11-28 · branch `ahsan/2026-11-27-app-issues-resolving` · plan `~/.claude/plans/i-wanted-from-you-enchanted-hamster-of-3fe16bc4-566b-4c13-a629-a98620469b07.md`

## 1. Why

Twenty salon apps from one brief (`studio-data/campaign/salon-20/`, deck `salon-20-design-review.pptx`) varied colour, type,
menus and the sign-in page, but the pages people work on came from a few moulds: the same new-record form in 16 of 16, the
same team table in 12, three appointment lists, one calendar. A person making several apps would read them as one app with
themes. The causes were in code, so they apply to every kind of app, not only salons:

| Repeat | Cause |
|---|---|
| One form everywhere | `recipes.ts` `formRecipe`: all four form choices ended in the same `block form`; `forms.tsx` drew one two-column grid |
| Three lists | `listRecipe` had three outputs; `grouped` and `filter-side` fell back to the table |
| One calendar | writers set `variant` themselves (13 of 20 apps overrode the drawn layout, mostly back to `grid`/`timeline`) |
| Six of 72 saved looks | the judge's shortlist ranked by trade keywords: the same eight looks led every time |
| Layouts in a fixed rotation | `windowOf` sized the no-repeat window from all options, not those that fit: a salon's four first screens cycled |
| History not per person | every check read all of `specs/`; the project's owner never reached the builder |
| One sign-in photo in 4 apps | no photo guard for apps: the model's habitual salon photo |
| 4 booking flows stuck | a wizard step with its own content and no submit button compiled; the post-build browser proof had no journeys for Studio apps |

## 2. What changed

**Forms** (`tools/modctl/runtime/web/forms.tsx`, block `form` `layout`, FORMAT.md): `columns` · `single` · `sections` ·
`inline` · `aside` · `steps`. Fields are grouped by kind (details, linked records, dates, amounts, longer text and files),
small groups merged; `steps` checks each group's required fields before moving on. `FieldInput` takes `beside` (label beside
the control). New text keys `form.group.*`, `form.step`, `form.checklist`, `form.filled`. The seed's `form` axis gained
`inline`, `aside`, `steps` (`not('desk')`); `formRecipe` maps each choice to its own structure.

**Lists** (`recipes.ts`): `board` (a `board` per workflow state; card line is the first relation, never the state),
`split` (`splitView` panes: the list and the chosen record's `facts`, the choice in `?pick=`), and `grouped` by the first
enum of 2–6 values when there is no workflow. Columns and titles take only fields that read as text (no lists, pictures,
places, links to user accounts). `recipes.ts --self-test`: 37,002 pages over 312 plans, every axis, no errors.

**Draws** (`design-seed.ts`): `windowOf(axis, options)` from the options that fit; `drawFarthest` keeps, of 24 draws, the one
whose closest earlier app shares the fewest `STRUCTURE_AXES` (simulated 20 salon draws: worst overlap 8 → 7 of 18; lists and
forms now use 7 options each, none more than 4 times in 20).

**Per person**: the worker passes the project's `ownerId` as `STUDIO_OWNER` to every builder run (`worker.service.ts`
`ownerEnv`); look.json records `owner`; `seedHistory`, `recentApps` (look wear) and `readApps` (distinctness checks) put the
owner's own apps first (`ownerFirst`), so a person's new app moves away from all of theirs before anyone else's.

**Saved looks only** (`app-library.ts`): the judge sees the keyword top 5 and the 7 looks worn least (was 8 and 4), and
looks within 2 points of the best count as near it (was 1); the least worn of those is chosen.

**Writers' pages** (`pages-run.ts`, `autofix.ts`, `build-pages.md`): `keepDrawnVariants` takes a writer's `variant` off the
complex elements whose layout is drawn (schedule, calendar, board, chat, tabs, chart …); the Direction names the drawn
schedule and calendar; the writers see the photos the newest apps (owner's first) already show and must use others.

**Gates** (`compile.ts`): a wizard step with its own children and no submit button gets the kit's Back and Continue at its
end, with a warning (it found 4 salon apps and 3 older tracked specs stuck); a `submit`/`back` button with no class is
drawn in the kit's button style (15 of 20 salon sign-in buttons had been bare text).

**Measure** (`app-sameness.ts`): a `body` layer, each kind of page (list, form, record, home, custom …) as the set of its
building blocks (blocks with their layout, kit elements with their variant; HTML scaffolding and chrome left out). Weights
declared 0.25 · structure 0.25 · body 0.35 · picture 0.15. On the salon 20, body likeness: Reskin pairs 0.45, Related
0.37, Different 0.36 (the old total separated them by 0.035). Its rank agreement with the hand scores is modest (0.23):
the hand scores weigh menus and colour heavily.

## 3. Measured: 8 salon apps from the same shared brief (`studio-data/campaign/variety-r1/`)

Built through Studio on :44200 as one user, saved looks only, as the 20 of the review were (8 of the planned 20: the
person asked for 8). 8 built, 0 failed, about 5–6 minutes and US$2.9–4.3 each.

| | Review's 20 | These 8 |
|---|---|---|
| Saved looks used | 6 for 20 apps | 5 for 8 apps |
| Form page likeness (body layer, mean) | 0.56, 51 identical pairs | 0.05, 1 identical pair |
| Page bodies (mean) | 0.37 | 0.24 |
| Whole score (mean · most alike pair) | 0.26 · 0.51 | 0.23 · 0.40 |
| Different staff frames · dashboards · lists · forms | – | 7 · 7 · 6 · 6 of 8 |
| Forms filled in and sent (forms.walk.ts) | 4 bookings stuck | 47 of 47, 8 bookings of 8 |

Still alike: two apps share a list and a form layout in two pairs (A and G both board + labels beside; B and H both
list-with-record + checklist), in different looks. A sign-in button with only placing classes (`w-full`) was still bare in
one app: `compile.ts` now counts a class with no fill, border, underline or named style as bare (`LOOKS_STYLED`).
Studio's own check after a build could not reach two previews (connection refused while the preview restarted): the
walk results above were taken by waking each preview first.

## 4. Not done yet
- The forms walk runs after Ready (`--dry`, in qa.json), not before it with fixers.
- A sameness gate at the end of Build; record pages' tabs and two-pane shapes; the table block reading the `dataTable` preset.
- The 12 other trades under one owner (cases removed from variety-r1 at the person's request).
