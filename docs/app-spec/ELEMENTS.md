# Kit elements: reusable UI for every app

A **kit element** is a professional piece of UI that a view places with **one node**, such as a date-range picker
with nightly prices, a filter sheet with a price histogram, or a message thread with quick replies. The kit draws it
(`tools/modctl/runtime/web/el-*.tsx`) from **design tokens only**, so each app's `frontend.design` restyles it, in
light and dark, with no extra markup. One element serves a one-page site and a full marketplace alike: the **simple
tier** is one to three lines of JSON with good defaults, and the **professional tier** turns on everything.

```json
{ "el": "calendar", "mode": "range", "from": "checkIn", "to": "checkOut", "listing": "$page.listing", "months": 2, "prices": true }
```

That line is a two-month range picker. It shows each night's price, greys out booked and too-early nights, enforces
minimum and maximum stays, offers presets and a legend, and opens as a full-screen sheet on phones. It is a
keyboard grid that follows WAI-ARIA, reads the stay's availability from the API, and is worded in the app's locale.
Written by hand in a manifest, the same screen is several hundred lines of nested markup and class strings.

## Why elements exist

Measured over the six view apps (VOLT, EMBER, AFTERGLOW, FOUNDRY, Fluff, ATLAS) before elements existed:

- view markup was **70–85 %** of each manifest (136–171 KB per app); the backends were 6–7 KB;
- class strings alone were **389 KB of 888 KB**;
- the same patterns were rebuilt in every app: navigation links ×98, labelled fields ×56, FAQ `details` ×22,
  stat cards ×17, eyebrow/title/lead headers ×16, hand-built step indicators, day rails and party-size inputs.

Every one of those bytes is a token a model writes, and later reads, for each new app. An element is written once,
tested once, and costs a manifest a line.

## Three layers of reuse

| Layer | What it is | Where it lives | Example |
|---|---|---|---|
| **A. Kit elements** | UI the kit draws: data, state, a11y, words | `runtime/web/el-<module>.tsx`, declared in `src/app/views/widgets.ts` | `calendar`, `filters`, `thread` |
| **B. Behaviour bindings** | No markup of their own; the app's markup gains a behaviour | the view compiler + `runtime/web/view-runtime.tsx` | `each.live`, `fill`, query forms, `form.initial` |
| **C. Fragments with params** | The app's own recipes, reused inside one manifest | `frontend.views.<name> = { params, children }` | a listing card used by 4 pages |

## The catalog

24 elements. The simple tier is what a small site writes; the professional tier is what HAVEN (an Airbnb-class stays
marketplace, `specs/haven`) uses. Both are complete; nothing in the simple tier is a stub.

| # | Element | Simple tier | Professional tier | Also fits |
|---|---|---|---|---|
| 1 | `calendar` | a one-date picker | a two-month range with nightly prices, booked and check-out-only nights, minimum-stay hints, presets, a legend and a phone sheet; **host mode** edits the calendar (select a run → block, open, price) and draws each booking as a bar with the guest's name that opens it | EMBER seatings, VOLT classes, FOUNDRY desks, ATLAS departures |
| 2 | `counter` | one stepper | grouped rows with hints and a shared cap (infants and pets outside it), a summary line ("3 guests, 1 infant") on a popover trigger | EMBER party, AFTERGLOW tickets, Fluff pets, ShopCart quantity |
| 3 | `range` | one slider | two handles over a histogram of the results, synced min/max inputs, money format | every price filter |
| 4 | `choice` + `multiple` | radios or pills | cards with icons; multi-select chips | every filter, every wizard |
| 5 | `combobox` | a searchable select | suggestions from an entity with hints, highlighted matches, recent picks, an empty state | any search, any relation picker |
| 6 | `rating` | stars | an input with hover preview and labels; half-star display; compact and badge forms; "New" with no reviews | every review flow |
| 7 | `toggle` | on/off | an optimistic heart that saves a link row (a wishlist item), undo, sign-in for visitors and back | wishlists, favourites, follows |
| 8 | `searchBar` | one field | where / when / who in one pill (combobox + calendar + counter), compact header mode, a phone sheet; writes the search page's URL | ATLAS trips, AFTERGLOW events, FOUNDRY spaces |
| 9 | `filters` | a chip bar | a sheet of sections (price with histogram, type, room counters, amenity chips, switches) with a live count ("Show 23 homes"), clear-all and URL sync | every catalog |
| 10 | `priceSummary` | a total | the live quote, line by line (nights × rate, discounts, fees with explanations, taxes), a receipt form for a booking, a host payout form | every booking and checkout |
| 11 | `reviewSummary` | stars and a count | the score, category meters with icons, a guest-favourite laurel | ShopCart, NORDE, every review page |
| 12 | `thread` | messages and a box | day separators, grouped bubbles, system events, optimistic sending with retry, a quick-replies tray, live updates paused while hidden, "new messages" | support, orders, any marketplace |
| 13 | `gallery` | one image | a 1+4 mosaic, a carousel, a grid; a tour by room, in a dialog or as a page of its own (`tour` variant); a full-screen viewer (swipe, keys, captions) | products, venues, portfolios |
| 14 | `rail` | a scrolling row | snap, arrows that appear when there is more, page dots, "show all"; chip rails keep arrows on their edges | category strips and card rails everywhere |
| 15 | `map` | one pin | OpenStreetMap tiles (no key), price pins, clustering, hover sync with the list, a card for the chosen pin, fit to results, "search as I move the map"; in a form it **picks a spot** (the pin stays in the middle, the map moves under it) | venues, studios, stores |
| 16 | `tabs` | underline | pills or segmented; counts; URL sync; lazy panels | everywhere |
| 17 | `dialog` | a modal | side sheet, bottom sheet, full screen; focus trap; scroll lock | everywhere |
| 18 | `accordion` | one open | several open; FAQ preset | FAQs in all view apps |
| 19 | `steps` | "Step 2 of 5" | horizontal or vertical, a progress bar, done steps clickable; wizards draw it themselves | every wizard |
| 20 | `pagination` | prev / next | numbered pages, totals | every list |
| 21 | `meter` | a bar | segmented or a ring; targets and tones; formats | ratings, Superhost progress, capacity, KPIs |
| 22 | `countdown` | relative time | a live countdown to a server time that changes tone near the deadline ("Respond within 20 hrs") | holds, offers, deadlines |
| 23 | `avatar` / `avatars` | initials | photo with fallback, sizes, a status badge; a stack with "+N" | profiles, reviews, teams |
| 24 | `chart` | columns | an area or a line; tooltips by pointer and keys; the period's total and change; an accessible table | every dashboard |

## Using an element

An element is a view node like any other. Its props bind to the page the way view markup does:

- **values**: a `$path` (`"$page.listing.maxGuests"`), a template (`"{$p.city}, {$p.country}"`) or a literal;
- **data**: a `source` like an `each` (`{ "entity": "Listing", "public": true, "query": { … } }`);
- **form inputs**: inside a `form` or `wizard`, the input names of its action (`"from": "checkIn"`);
- **actions**: a procedure or a transition (`{ "procedure": "blockNights", "record": "$page.listing" }`);
- **rows**: elements that draw rows (a map's pins) name one with `as` and use it in row templates.

The compiler checks every binding against the model: unknown fields, wrong types, inputs the action doesn't take,
props the element doesn't have. Each error names the closest valid choice. `views-negative.ts` holds a failing
fixture per element.

## Restyling: four levels, from broad to precise

1. **The app's design.** `frontend.design` (colours, fonts, `shape.corners` square/rounded, `shape.buttons`,
   shadows, spacing) restyles every element at once. Elements use tokens (`bg-card`, `text-foreground`,
   `border-border`, `ring-ring`, `bg-primary-soft`, `fill-chart-1`), `rounded-*` (which square designs square off),
   `rounded-full` only for true circles, and `ds-shape` on pills so square designs square them too.
2. **`variant`**: each element's presets (`"variant": "popover"` on a counter, `"pills"` on tabs).
3. **`parts` and `class`** per use: `{ "el": "calendar", "parts": { "day": "rounded-md" } }`. The part names are in
   the reference below.
4. **CSS by attribute**: every part carries `data-el`, `data-part` and, where it has one, `data-state`
   (`selected`, `disabled`, `on`, `loading`, `empty` …), so a design can target
   `[data-el="calendar"] [data-part="day"][data-state="selected"]`.

**Proof.** `bun test/app/elements.matrix.ts` regenerates the element gallery (`specs/elements`) in every app's
design (ShopCart, NORDE, VOLT, EMBER, AFTERGLOW, FOUNDRY, Fluff, ATLAS, HAVEN and its own) and photographs every
page at desktop and phone size. A page fails on a console error, sideways scrolling, a missing element, or NaN or
undefined text. The contact sheet is `test/app/.out/elements/matrix/index.html`. To preview one look:
`bun run app:gen elements --design-from=volt`; plain `app:gen elements` puts the gallery's own design back.

## What every element guarantees

- **States**: loading (skeletons, no layout shift), empty, error, disabled, pending (optimistic), each exposed as
  `data-state`.
- **Accessibility**: the WAI-ARIA pattern that fits (grid, slider, dialog, tabs, combobox, radiogroup,
  spinbutton), a full keyboard map, focus trap and return, a visible focus ring, live-region announcements,
  44 px touch targets, `prefers-reduced-motion`. Whatever opens (a dialog, popover, panel or photo viewer) takes
  focus, and whatever closes gives it back to what opened it. `bun test/app/elements.keyboard.ts` presses every key
  in every element's map below in Chrome, checks the focus moves, and Tabs through each gallery page: every stop
  must show a focus ring, be visible, and not sit inside `aria-hidden` content.
- **Words**: every string is a `t()` key with plural forms (`el.<module>.*`, listed per element below and in
  TEXT.md), overridable in `frontend.text`; dates, numbers and money follow the app's locale, currency and time zone;
  logical properties (`ms-`, `start-`) keep RTL right.
- **Responsive**: container queries where a column is narrow; sheets and full-screen pickers on phones.
- **Performance**: polling pauses while the tab is hidden; charts and maps measure their box; images are lazy.
- **No hydration surprises**: nothing theme- or time-dependent is decided on the server differently from the
  browser (the map's tile tone is CSS, not JavaScript).

## Behaviour bindings (layer B)

| Binding | What it does |
|---|---|
| `each.live: <seconds>` | re-reads the rows on an interval, no spinner, paused while the tab is hidden |
| `each.scroll: "end"` | keeps a list scrolled to its newest row (chats, logs) |
| `button.action: { fill, text }` | puts text into an input (saved replies, suggestions) |
| page `query` | typed URL parameters (`"checkIn": "date"`, `{ "of": "Listing.placeType", "multiple": true }`) read as `$query.x`; an undeclared one reads as the raw string |
| `form.action: { query: "<page>", params? }` | a search form: its values become the target page's URL |
| `form.initial` / `wizard.initial` | starting values (dates from the URL, a record's fields) |
| `$result` in `onDone` | the action's answer (`{ "page": "trip", "params": { "id": "$result.id" } }`) |
| `{plural:$n\|# night\|# nights}` | the count's plural form, in view text **and** in workflow messages and notifications |
| money inputs | typed in the currency's units ("180.50"), held in cents |
| links carry `$query.*` | a link can pass the search on (`"query": { "checkIn": "$query.checkIn" }`); unset values are left out |

## Fragments with parameters (layer C)

```json
"views": {
  "listingCard": { "params": { "p": {} }, "children": [ … "{$p.city}, {$p.country}" … ] },
  "faq": { "params": { "q": {}, "a": {} }, "children": [ … "{@q}" … "{@a}" … ] }
}
```

Used as `{ "el": "use", "view": "listingCard", "with": { "p": "$x" } }`. A `$path` param becomes an alias inside the
fragment; a literal is written into its strings as `{@name}` and checked at each use. The old array form still works.

## Where the elements are used

- **HAVEN** (`specs/haven`, web :4300) places 21 of the 24 directly across 48 screens, and the combobox and range
  inside its search bar and filters (only `avatars` is unused): the search bar, filters, map and
  pagination on `/s`; the gallery, calendar, counter, price summary, review summary, accordion and dialog on a
  listing; the thread with quick replies in both inboxes; the calendar's host mode, countdowns, meters, charts and
  steps in hosting.
- **The gallery** (`specs/elements`, web :4400) shows each element's simple tier beside its professional tier,
  every state, at phone width and in dark mode. It is the living style guide for new elements.

## Adding an element

1. Add its entry to `WIDGETS` in `tools/modctl/src/app/views/widgets.ts`: summary, simple and pro JSON, props
   (with kinds, so the schema and the compiler's checks follow), parts, variants, ARIA, keyboard, fits.
2. Write `runtime/web/el-<module>.tsx`: tokens only, `part()` on every part, `t()` for every word (add the keys to
   `runtime/web/text-defaults.ts`), the APG pattern, the states above.
3. Add any binding-specific checks to `widgetChecks` in `src/app/views/compile.ts`.
4. Add a failing fixture to `test/app/views-negative.ts`, a showcase to `specs/elements`, and a check of its
   keyboard map to `test/app/elements.keyboard.ts`.
5. Run `bun run app:schemas` (this file's reference and TEXT.md), `bun test/app/text-lint.ts`, the gallery crawl,
   `bun test/app/elements.keyboard.ts` and `bun test/app/elements.matrix.ts`.

<!-- elements:reference:begin -->
<!-- GENERATED by `bun run app:schemas` from tools/modctl/src/app/views/widgets.ts and runtime/web/text-defaults.ts — edit there. -->

## Reference

| Element | What it is | Variants | Simple / pro JSON |
|---|---|---|---|
| [`avatar`](#avatar) | A person or a place: their photo, or initials on a tinted disc, with an optional status badge. | `circle` `rounded` `square` | 49 B / 179 B |
| [`avatars`](#avatars) | A stack of avatars with "+N" for the rest. | `overlap` `spaced` | 63 B / 119 B |
| [`meter`](#meter) | A value against its maximum: a bar, segments or a ring, with a label and tone. | `bar` `segmented` `ring` | 86 B / 147 B |
| [`countdown`](#countdown) | Time left until a moment, live, changing tone as the deadline nears. | `text` `pill` `clock` | 53 B / 150 B |
| [`rating`](#rating) | Stars that show a score (half stars, the count) or take one (hover preview, words per star). | `stars` `compact` `badge` | 51 B / 102 B |
| [`tabs`](#tabs) | Sections behind tabs: underlined, pills or a segmented control, with counts and URL sync. | `underline` `pills` `segmented` | 116 B / 194 B |
| [`dialog`](#dialog) | A modal, side sheet, bottom sheet or full-screen panel opened by the app's own trigger. | `modal` `sheet` `bottom` `fullscreen` | 95 B / 168 B |
| [`accordion`](#accordion) | Questions that open to their answers: one at a time or several, plain, separated or as cards. | `plain` `separated` `card` | 99 B / 137 B |
| [`steps`](#steps) | Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list. | `numbered` `dots` `bar` `vertical` | 14 B / 52 B |
| [`pagination`](#pagination) | Pages of a list, kept in the URL: numbered with gaps, or previous / next with a count. | `numbered` `simple` | 77 B / 138 B |
| [`counter`](#counter) | Steppers for counts that share a cap: adults, children, infants, pets; rows or a popover with a summary. | `rows` `compact` `popover` | 68 B / 337 B |
| [`combobox`](#combobox) | A text input with suggestions: fixed options or distinct values from data, with recent searches. | `input` `pill` | 80 B / 186 B |
| [`range`](#range) | A two-handle slider for a min and max, with a histogram of the data and typed inputs that stay in sync. | `default` `inputs` | 68 B / 178 B |
| [`toggle`](#toggle) | Save, follow or favourite a row: adds or removes the viewer's link to it, instantly, with undo and a sign-in gate. | `heart` `bookmark` `star` `pill` | 71 B / 134 B |
| [`calendar`](#calendar) | Dates: a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host's editable calendar. | `inline` `popover` | 35 B / 131 B |
| [`rail`](#rail) | A horizontal row of the app's own cards or chips: snap scrolling, arrows, dots, a "see all" link. | `cards` `chips` | 27 B / 110 B |
| [`gallery`](#gallery) | Photos as a mosaic, a swipeable carousel or a grid, opening a full-screen viewer and a tour by room. | `mosaic` `carousel` `grid` `single` `tour` | 48 B / 144 B |
| [`map`](#map) | Places on a real map: price or dot pins, a card for the chosen one, clustering, zoom, and search as the map moves. | `price` `dot` | 81 B / 401 B |
| [`searchBar`](#searchbar) | Where, when and who in one bar: suggestions, a range calendar and guest counters, writing the search page's query. | `pill` `compact` `stacked` | 60 B / 412 B |
| [`filters`](#filters) | A filter panel: price range with histogram, segmented choices, counters, chips and switches, a live result count and clear all. | `dialog` `sheet` `inline` | 139 B / 521 B |
| [`priceSummary`](#pricesummary) | A stay's price, itemised live from the server: nights × rate, discounts, cleaning, service fee, taxes, total. | `full` `compact` `receipt` | 101 B / 178 B |
| [`reviewSummary`](#reviewsummary) | A rating at a glance: the score, the count, category meters with icons, and a "guest favourite" laurel. | `full` `compact` `hero` | 106 B / 326 B |
| [`thread`](#thread) | A conversation: day separators, grouped bubbles, system events, quick replies, optimistic send with retry, live updates. | `bubbles` `flat` | 144 B / 350 B |
| [`chart`](#chart) | A number over time: columns, an area or a line by month, week or day, with tooltips and the previous period to compare. | `column` `area` `line` | 96 B / 190 B |

### `avatar`

A person or a place: their photo, or initials on a tinted disc, with an optional status badge.

Drawn by `runtime/web/el-avatar.tsx` (`ElAvatar`). Best in: profiles, reviews, message threads, team pages in every app.

**Simple** (49 bytes of manifest):

```json
{
  "el": "avatar",
  "name": "{$page.listing.hostName}"
}
```

**Professional** (179 bytes):

```json
{
  "el": "avatar",
  "name": "{$page.listing.hostName}",
  "src": "$page.listing.hostAvatarUrl",
  "size": "lg",
  "badge": {
    "when": "$page.listing.hostSuperhost",
    "label": "Superhost",
    "icon": "Award"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `name` | template text | yes | who it is: alt text, initials and the tint come from it |
| `src` | value (string) |  | a photo URL; initials while it loads or when it fails |
| `size` | `xs` · `sm` · `md` · `lg` · `xl` |  | xs, sm, md, lg or xl |
| `badge` | object |  | a status badge on the avatar |
| `badge.when` | value (boolean) |  | show the badge while this holds |
| `badge.label` | template text | yes | the badge text (also its accessible name) |
| `badge.icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `variant` | `circle` · `rounded` · `square` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "image": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="avatar"`, each with `data-part`): `root`, `image`, `initials`, `badge`.

**Accessibility:** img with the person's name; the badge is announced with it.

### `avatars`

A stack of avatars with "+N" for the rest.

Drawn by `runtime/web/el-avatar.tsx` (`ElAvatarGroup`). Best in: attendees (AFTERGLOW), class members (VOLT), teams.

**Simple** (63 bytes of manifest):

```json
{
  "el": "avatars",
  "items": "$page.trip.guests",
  "name": "{$p.name}"
}
```

**Professional** (119 bytes):

```json
{
  "el": "avatars",
  "source": {
    "entity": "Guest",
    "limit": 8
  },
  "name": "{$p.firstName}",
  "src": "$p.avatarUrl",
  "max": 4,
  "size": "sm"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `items` | value (list) |  | a list in scope (or give `source`) |
| `source` | data source |  | rows to show (or give `items`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `name` | row template | yes | each person's name |
| `src` | row value |  | each photo URL |
| `max` | number |  | how many before "+N" (default 4) |
| `size` | `xs` · `sm` · `md` |  | xs, sm or md |
| `variant` | `overlap` · `spaced` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="avatar"`, each with `data-part`): `root`, `item`, `more`.

**Accessibility:** group labelled with the count.

### `meter`

A value against its maximum: a bar, segments or a ring, with a label and tone.

Drawn by `runtime/web/el-meter.tsx` (`ElMeter`). Best in: rating categories, progress to a goal, capacity (EMBER covers, VOLT spots), KPIs.

**Simple** (86 bytes of manifest):

```json
{
  "el": "meter",
  "value": "$page.listing.cleanlinessX100",
  "max": 500,
  "label": "Cleanliness"
}
```

**Professional** (147 bytes):

```json
{
  "el": "meter",
  "value": "$page.host.responseRatePct",
  "max": 100,
  "label": "Response rate",
  "format": "percent",
  "variant": "ring",
  "tone": "auto",
  "target": 90
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `value` | value (number) | yes | the value |
| `max` | value (number) |  | the maximum (default 100) |
| `label` | template text |  | what it measures |
| `hint` | template text |  | a line under the label |
| `format` | `number` · `percent` · `money` · `rating` · `hidden` |  | how the value reads |
| `scale` | number |  | divide the shown value (ratings stored ×100: 100) |
| `tone` | `auto` · `primary` · `success` · `warning` · `danger` · `neutral` |  | auto colours by how close to the target it is |
| `target` | value (number) |  | the goal (a tick on the bar; auto tone is measured against it) |
| `segments` | number |  | segmented variant: how many segments (default 5) |
| `size` | `sm` · `md` · `lg` |  | sm, md or lg |
| `variant` | `bar` · `segmented` · `ring` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="meter"`, each with `data-part`): `root`, `label`, `value`, `track`, `fill`, `target`, `hint`.

**Accessibility:** meter with aria-valuenow/min/max and the formatted value as valuetext.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.meter.target`: "Target: {value}"

### `countdown`

Time left until a moment, live, changing tone as the deadline nears.

Drawn by `runtime/web/el-countdown.tsx` (`ElCountdown`). Best in: holds (ATLAS deposits), offers, request expiry, auction ends.

**Simple** (53 bytes of manifest):

```json
{
  "el": "countdown",
  "to": "$page.reservation.expiresAt"
}
```

**Professional** (150 bytes):

```json
{
  "el": "countdown",
  "to": "$page.reservation.expiresAt",
  "prefix": "Respond within",
  "variant": "pill",
  "warnBelow": 180,
  "doneText": "This request has expired"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `to` | value (datetime) | yes | the deadline |
| `prefix` | template text |  | words before the time |
| `doneText` | template text |  | shown once the moment has passed |
| `warnBelow` | number |  | minutes left when it turns to the warning tone (default 60) |
| `variant` | `text` · `pill` · `clock` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "prefix": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="countdown"`, each with `data-part`): `root`, `prefix`, `time`, `unit`.

**Accessibility:** timer; updates are not announced each second (polite once a minute).

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.countdown.days`: one "{n} day" · other "{n} days"
- `el.countdown.hours`: one "{n} hr" · other "{n} hrs"
- `el.countdown.minutes`: one "{n} min" · other "{n} min"
- `el.countdown.underMinute`: "under a minute"
- `el.countdown.done`: "Time is up"

### `rating`

Stars that show a score (half stars, the count) or take one (hover preview, words per star).

Drawn by `runtime/web/el-rating.tsx` (`ElRating`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: every review flow (ShopCart, NORDE products), feedback forms.

**Simple** (51 bytes of manifest):

```json
{
  "el": "rating",
  "value": "$x.ratingX100",
  "scale": 100
}
```

**Professional** (102 bytes):

```json
{
  "el": "rating",
  "name": "cleanliness",
  "labels": [
    "Terrible",
    "Poor",
    "Okay",
    "Good",
    "Spotless"
  ],
  "size": "lg"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `value` | value (number) |  | the score to show (display) |
| `name` | form input (int) |  | the int input to set (1–5) — makes it an input |
| `scale` | number |  | what the value is out of ×5: 100 for a score stored ×100 (4.83 → 483) |
| `count` | value (number) |  | how many reviews, shown beside the stars |
| `labels` | strings |  | a word for each star, shown while hovering and announced |
| `size` | `sm` · `md` · `lg` |  | sm, md or lg |
| `variant` | `stars` · `compact` · `badge` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "star": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="rating"`, each with `data-part`): `root`, `star`, `value`, `count`, `label`.

**Accessibility:** display: img "4.8 out of 5"; input: radiogroup of five radios.

**Keyboard:**

- Arrow keys move and pick
- Home / End pick 1 or 5

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.rating.new`: "New"
- `el.rating.outOf`: "{value} out of 5"
- `el.rating.reviews`: one "{n} review" · other "{n} reviews"
- `el.rating.star`: one "{n} star" · other "{n} stars"
- `el.rating.inputLabel`: "Your rating"

### `tabs`

Sections behind tabs: underlined, pills or a segmented control, with counts and URL sync.

Drawn by `runtime/web/el-tabs.tsx` (`ElTabs`). Best in: every list with states (orders, bookings, requests), settings.

**Simple** (116 bytes of manifest):

```json
{
  "el": "tabs",
  "tabs": [
    {
      "id": "upcoming",
      "label": "Upcoming",
      "children": []
    },
    {
      "id": "past",
      "label": "Past",
      "children": []
    }
  ]
}
```

**Professional** (194 bytes):

```json
{
  "el": "tabs",
  "variant": "pills",
  "param": "tab",
  "tabs": [
    {
      "id": "upcoming",
      "label": "Upcoming",
      "icon": "CalendarClock",
      "count": {
        "entity": "Reservation",
        "filter": {
          "state": [
            "CONFIRMED"
          ]
        }
      },
      "children": []
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tabs` | list of objects | yes | the tabs, in order |
| `tabs[].id` | string | yes | the tab's id (in the URL with `param`) |
| `tabs[].label` | template text | yes | the tab's name |
| `tabs[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `tabs[].count` | data source |  | a live count beside the label |
| `tabs[].children` | child nodes | yes | the panel |
| `param` | string |  | keep the open tab in this URL query param |
| `default` | string |  | the tab open first (default the first) |
| `variant` | `underline` · `pills` · `segmented` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="tabs"`, each with `data-part`): `root`, `list`, `tab`, `count`, `panel`.

**Accessibility:** tablist / tab / tabpanel; the open tab has aria-selected.

**Keyboard:**

- Arrow keys move between tabs (roving focus)
- Home / End jump to the first / last tab

### `dialog`

A modal, side sheet, bottom sheet or full-screen panel opened by the app's own trigger.

Drawn by `runtime/web/el-dialog.tsx` (`ElDialog`). Best in: details, confirmations, filters, forms on top of a page — everywhere.

**Simple** (95 bytes of manifest):

```json
{
  "el": "dialog",
  "title": "What this place offers",
  "trigger": [
    "Show all amenities"
  ],
  "children": []
}
```

**Professional** (168 bytes):

```json
{
  "el": "dialog",
  "variant": "bottom",
  "size": "lg",
  "title": "Report this listing",
  "description": "We review every report within a day.",
  "trigger": [],
  "children": [],
  "footer": []
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text | yes | the heading (also the dialog's accessible name) |
| `description` | template text |  | a line under the heading |
| `trigger` | child nodes | yes | the trigger's content (a button is drawn around it) |
| `children` | child nodes | yes | the body |
| `footer` | child nodes |  | a sticky footer (actions) |
| `size` | `sm` · `md` · `lg` · `xl` |  | sm, md, lg or xl |
| `side` | `left` · `right` |  | sheet variant: left or right |
| `variant` | `modal` · `sheet` · `bottom` · `fullscreen` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "overlay": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="dialog"`, each with `data-part`): `trigger`, `overlay`, `content`, `header`, `title`, `description`, `body`, `footer`, `close`.

**Accessibility:** dialog with aria-labelledby / aria-describedby; focus is trapped and returns to the trigger.

**Keyboard:**

- Esc closes
- Tab cycles inside the dialog

### `accordion`

Questions that open to their answers: one at a time or several, plain, separated or as cards.

Drawn by `runtime/web/el-accordion.tsx` (`ElAccordion`). Best in: FAQs in every app (×22 hand-built today), policies, settings groups.

**Simple** (99 bytes of manifest):

```json
{
  "el": "accordion",
  "items": [
    {
      "title": "Can I bring my dog?",
      "children": [
        "Yes — up to two pets."
      ]
    }
  ]
}
```

**Professional** (137 bytes):

```json
{
  "el": "accordion",
  "type": "multiple",
  "variant": "card",
  "items": [
    {
      "title": "House rules",
      "icon": "ScrollText",
      "children": []
    }
  ],
  "defaultOpen": 0
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `items` | list of objects | yes | the sections |
| `items[].title` | template text | yes | the question or heading |
| `items[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `items[].children` | child nodes | yes | the answer |
| `type` | `single` · `multiple` |  | single (one open at a time) or multiple |
| `defaultOpen` | number |  | the section open first (its index) |
| `variant` | `plain` · `separated` · `card` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="accordion"`, each with `data-part`): `root`, `item`, `trigger`, `icon`, `chevron`, `panel`.

**Accessibility:** buttons with aria-expanded / aria-controls; panels are regions.

**Keyboard:**

- Enter / Space toggle
- Arrow keys move between headers

### `steps`

Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list.

Drawn by `runtime/web/el-steps.tsx` (`ElSteps`). Best in: every wizard (all six view apps hand-build one today), checkouts, onboarding.

**Simple** (14 bytes of manifest):

```json
{
  "el": "steps"
}
```

**Professional** (52 bytes):

```json
{
  "el": "steps",
  "variant": "vertical",
  "clickable": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `clickable` | boolean |  | done steps can be revisited (wizards) |
| `items` | list of objects |  | outside a wizard: the steps |
| `items[].label` | template text | yes | the step |
| `current` | value (number) |  | outside a wizard: the current step (1-based) |
| `variant` | `numbered` · `dots` · `bar` · `vertical` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "step": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="steps"`, each with `data-part`): `root`, `step`, `marker`, `label`, `connector`, `bar`.

**Accessibility:** an ordered list; the current step has aria-current="step".

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.steps.progress`: "Step {step} of {count}"

### `pagination`

Pages of a list, kept in the URL: numbered with gaps, or previous / next with a count.

Drawn by `runtime/web/el-pagination.tsx` (`ElPagination`). Best in: every catalog and back-office list.

**Simple** (77 bytes of manifest):

```json
{
  "el": "pagination",
  "source": {
    "entity": "Listing",
    "public": true
  },
  "pageSize": 18
}
```

**Professional** (138 bytes):

```json
{
  "el": "pagination",
  "source": {
    "entity": "Listing",
    "public": true,
    "query": {
      "q": "$query.q"
    }
  },
  "pageSize": 18,
  "variant": "numbered",
  "param": "page"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the list being paged (the same source its each uses) |
| `pageSize` | number |  | rows per page (the each's limit) |
| `param` | string |  | the page's query param (default "page") |
| `variant` | `numbered` · `simple` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "prev": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="pagination"`, each with `data-part`): `root`, `prev`, `next`, `page`, `gap`, `summary`.

**Accessibility:** nav "Pagination"; the current page has aria-current="page".

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.pagination.label`: "Pagination"
- `el.pagination.previous`: "Previous"
- `el.pagination.next`: "Next"
- `el.pagination.page`: "Page {page}"
- `el.pagination.range`: "{from}–{to} of {total}"

### `counter`

Steppers for counts that share a cap: adults, children, infants, pets; rows or a popover with a summary.

Drawn by `runtime/web/el-counter.tsx` (`ElCounter`); it sits inside a `form` or `wizard`, whose inputs it fills. Best in: party size (EMBER), tickets (AFTERGLOW), pets (Fluff), quantities (ShopCart).

**Simple** (68 bytes of manifest):

```json
{
  "el": "counter",
  "rows": [
    {
      "name": "guests",
      "label": "Guests",
      "min": 1
    }
  ]
}
```

**Professional** (337 bytes):

```json
{
  "el": "counter",
  "variant": "popover",
  "max": "$page.listing.maxGuests",
  "rows": [
    {
      "name": "adults",
      "label": "Adults",
      "hint": "Ages 13 or above",
      "min": 1
    },
    {
      "name": "children",
      "label": "Children",
      "hint": "Ages 2–12"
    },
    {
      "name": "infants",
      "label": "Infants",
      "hint": "Under 2",
      "counts": false,
      "max": 5
    },
    {
      "name": "pets",
      "label": "Pets",
      "counts": false,
      "max": 3
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `rows` | list of objects | yes | one row per count |
| `rows[].name` | form input (int) | yes | the int input this row sets |
| `rows[].label` | template text | yes | what is counted |
| `rows[].hint` | template text |  | a line under it |
| `rows[].min` | number |  | the least (default 0) |
| `rows[].max` | number |  | the most for this row |
| `rows[].counts` | boolean |  | counts toward the shared `max` (default true) |
| `max` | value (number) |  | the shared cap for the rows that count |
| `summary` | template text |  | popover trigger text when nothing is chosen (default from the labels) |
| `variant` | `rows` · `compact` · `popover` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "row": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="counter"`, each with `data-part`): `root`, `row`, `label`, `hint`, `value`, `decrease`, `increase`, `trigger`, `summary`, `popover`.

**Accessibility:** each row is a spinbutton with its label; the buttons say what they change.

**Keyboard:**

- Arrow up / down change the focused count
- Home / End jump to min / max
- Popover: Enter opens it on the first count; Esc closes it and focus returns to the trigger

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.counter.total`: one "{n} guest" · other "{n} guests"
- `el.counter.empty`: "Add guests"
- `el.counter.decrease`: "Fewer: {what}"
- `el.counter.increase`: "More: {what}"
- `el.counter.capped`: "The most this place takes is {n}."

### `combobox`

A text input with suggestions: fixed options or distinct values from data, with recent searches.

Drawn by `runtime/web/el-combobox.tsx` (`ElCombobox`); it sits inside a `form` or `wizard`, whose inputs it fills. Best in: any search box, city / venue / product pickers.

**Simple** (80 bytes of manifest):

```json
{
  "el": "combobox",
  "name": "where",
  "options": [
    {
      "value": "Lisbon",
      "label": "Lisbon"
    }
  ]
}
```

**Professional** (186 bytes):

```json
{
  "el": "combobox",
  "name": "where",
  "source": {
    "entity": "Listing",
    "public": true,
    "limit": 100
  },
  "field": "city",
  "hint": "country",
  "icon": "MapPin",
  "recent": true,
  "placeholder": "Search destinations"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `name` | form input (string, text, enum) | yes | the string input it fills |
| `options` | list of objects |  | fixed options |
| `options[].value` | string | yes | the value |
| `options[].label` | template text | yes | what is shown |
| `options[].hint` | template text |  | a second line |
| `options[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `source` | data source |  | rows to take suggestions from |
| `field` | string |  | with `source`: the field whose distinct values are suggested |
| `hint` | string |  | with `source`: a field shown as each suggestion's second line |
| `icon` | icon name |  | an icon before each suggestion |
| `placeholder` | template text |  | the input's placeholder |
| `recent` | boolean |  | remember the last choices on this device |
| `variant` | `input` · `pill` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "input": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="combobox"`, each with `data-part`): `root`, `input`, `list`, `option`, `icon`, `hint`, `empty`, `clear`.

**Accessibility:** combobox with a listbox popup; the active option is aria-activedescendant.

**Keyboard:**

- Arrow keys move through suggestions
- Enter picks
- Esc closes the suggestions (a panel around the field closes on the next Esc)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.combobox.label`: "Search"
- `el.combobox.clear`: "Clear"
- `el.combobox.empty`: "Nothing matches “{q}”"

### `range`

A two-handle slider for a min and max, with a histogram of the data and typed inputs that stay in sync.

Drawn by `runtime/web/el-range.tsx` (`ElRange`); it sits inside a `form` or `wizard`, whose inputs it fills. Best in: price, size and distance filters in any catalog.

**Simple** (68 bytes of manifest):

```json
{
  "el": "range",
  "min": "minPrice",
  "max": "maxPrice",
  "bounds": [
    0,
    100000
  ]
}
```

**Professional** (178 bytes):

```json
{
  "el": "range",
  "min": "minPrice",
  "max": "maxPrice",
  "bounds": [
    0,
    100000
  ],
  "step": 500,
  "format": "money",
  "histogram": {
    "entity": "Listing",
    "public": true,
    "limit": 100
  },
  "field": "nightlyCents"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `min` | form input (int, money) | yes | the lower input |
| `max` | form input (int, money) | yes | the upper input |
| `bounds` | numbers | yes | the slider's [lowest, highest] |
| `step` | number |  | the step (default 1) |
| `format` | `number` · `money` |  | how values read |
| `histogram` | data source |  | rows whose `field` values draw the histogram |
| `field` | string |  | with `histogram`: the numeric field |
| `label` | template text |  | what is chosen |
| `variant` | `default` · `inputs` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "histogram": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="range"`, each with `data-part`): `root`, `histogram`, `bar`, `track`, `range`, `thumb`, `inputs`.

**Accessibility:** two sliders with aria-valuetext in the format, each bounded by the other thumb; the inputs are labelled minimum / maximum.

**Keyboard:**

- Arrow keys move a thumb by a step
- Page up / down by ten steps
- Home / End to the thumb's bounds

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.range.minimum`: "Minimum"
- `el.range.maximum`: "Maximum"

### `toggle`

Save, follow or favourite a row: adds or removes the viewer's link to it, instantly, with undo and a sign-in gate.

Drawn by `runtime/web/el-toggle.tsx` (`ElToggle`). Best in: wishlists, favourites, follows, bookmarks.

**Simple** (71 bytes of manifest):

```json
{
  "el": "toggle",
  "entity": "WishlistItem",
  "field": "listing",
  "target": "$p"
}
```

**Professional** (134 bytes):

```json
{
  "el": "toggle",
  "entity": "WishlistItem",
  "field": "listing",
  "target": "$p",
  "variant": "heart",
  "label": "Save",
  "labelOn": "Saved",
  "undo": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `entity` | string | yes | the link entity (one row per viewer and target) |
| `field` | string | yes | its relation to the target |
| `target` | value (row) | yes | the row to save |
| `label` | template text |  | the accessible name when off (and the pill text) |
| `labelOn` | template text |  | … when on |
| `undo` | boolean |  | offer "Undo" after removing |
| `variant` | `heart` · `bookmark` · `star` · `pill` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "icon": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="toggle"`, each with `data-part`): `root`, `icon`, `label`.

**Accessibility:** a toggle button with aria-pressed; aria-busy while it saves.

**Keyboard:**

- Enter / Space toggle

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.toggle.off`: "Save"
- `el.toggle.on`: "Saved"
- `el.toggle.added`: "Saved"
- `el.toggle.removed`: "Removed"
- `el.toggle.undo`: "Undo"

### `calendar`

Dates: a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host's editable calendar.

Drawn by `runtime/web/el-calendar.tsx` (`ElCalendar`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: seatings (EMBER), class days (VOLT), desks (FOUNDRY), departures (ATLAS), appointments (Fluff).

**Simple** (35 bytes of manifest):

```json
{
  "el": "calendar",
  "name": "startsOn"
}
```

**Professional** (131 bytes):

```json
{
  "el": "calendar",
  "mode": "range",
  "from": "checkIn",
  "to": "checkOut",
  "listing": "$page.listing",
  "months": 2,
  "prices": true,
  "presets": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `mode` | `picker` · `range` · `host` |  | picker (one date), range, or host (edit availability and prices) |
| `name` | form input (date) |  | picker: the date input |
| `from` | form input (date) |  | range: the first date |
| `to` | form input (date) |  | range: the last date |
| `listing` | value (row) |  | a stay resource: its availability, prices and stay rules |
| `months` | number |  | months shown side by side (1 or 2; host: up to 12, scrolling) |
| `prices` | boolean |  | show each night's price |
| `presets` | boolean |  | quick choices: this weekend, next week, next month |
| `min` | value (date) |  | the earliest date (default today) |
| `block` | action |  | host: block the selected nights |
| `open` | action |  | host: open the selected nights |
| `price` | action |  | host: set the selected nights' price (an int/money input named "price") |
| `bookingPage` | string |  | host: the page a booked night opens; its path takes the booking's id (e.g. "host-reservation") |
| `variant` | `inline` · `popover` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="calendar"`, each with `data-part`): `root`, `header`, `nav`, `month`, `grid`, `weekday`, `day`, `price`, `booking`, `legend`, `presets`, `footer`, `actions`, `trigger`, `popover`, `sheet`.

**Accessibility:** grid of days (APG date picker); unavailable days are aria-disabled with the reason.

**Keyboard:**

- Arrow keys move by day / week
- Page up / down by month
- Home / End to the week's start / end
- Enter picks
- Popover: Enter opens it on the selected day (or today); Esc closes it and focus returns to the trigger

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.calendar.title`: "Dates"
- `el.calendar.previous`: "Previous month"
- `el.calendar.next`: "Next month"
- `el.calendar.earlier`: "Earlier months"
- `el.calendar.later`: "Later months"
- `el.calendar.past`: "In the past"
- `el.calendar.unavailable`: "Not available"
- `el.calendar.checkoutOnly`: "Check-out only"
- `el.calendar.minNights`: one "{n}-night minimum" · other "{n}-night minimum"
- `el.calendar.maxNights`: one "{n}-night maximum" · other "{n}-night maximum"
- `el.calendar.nights`: one "{n} night" · other "{n} nights"
- `el.calendar.nightsSelected`: one "{n} night" · other "{n} nights"
- `el.calendar.pickCheckin`: "Select check-in date"
- `el.calendar.pickCheckout`: "Select check-out date"
- `el.calendar.pickDate`: "Pick a date"
- `el.calendar.addDates`: "Add your travel dates for exact pricing"
- `el.calendar.checkout`: "Check-out"
- `el.calendar.weekend`: "This weekend"
- `el.calendar.week`: "A week"
- `el.calendar.month`: "A month"
- `el.calendar.legend`: "Unavailable"
- `el.calendar.clear`: "Clear dates"
- `el.calendar.booked`: "Booked"
- `el.calendar.bookedBy`: "Booked by {name}"
- `el.calendar.blocked`: "Blocked"
- `el.calendar.actions`: "Selected nights"
- `el.calendar.block`: "Block"
- `el.calendar.open`: "Open"
- `el.calendar.setPrice`: "Set price"
- `el.calendar.priceLabel`: "Nightly price"
- `el.calendar.pricePlaceholder`: "Price"
- `el.calendar.priceInvalid`: "Enter a price above zero"
- `el.calendar.didBlock`: "Nights blocked"
- `el.calendar.didOpen`: "Nights open again"
- `el.calendar.didPrice`: "Price updated"

### `rail`

A horizontal row of the app's own cards or chips: snap scrolling, arrows, dots, a "see all" link.

Drawn by `runtime/web/el-rail.tsx` (`ElRail`). Best in: category strips and card rows in every app.

**Simple** (27 bytes of manifest):

```json
{
  "el": "rail",
  "children": []
}
```

**Professional** (110 bytes):

```json
{
  "el": "rail",
  "title": "Guest favourites",
  "action": {
    "label": "Show all",
    "to": "search"
  },
  "dots": true,
  "children": []
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `children` | child nodes | yes | the items (an each without a tag puts each row straight in) |
| `title` | template text |  | a heading over the rail |
| `action` | object |  | a "see all" link |
| `action.label` | template text | yes | the link |
| `action.to` | page link | yes | where it goes |
| `dots` | boolean |  | page dots under the rail |
| `label` | template text |  | the rail's accessible name (default the title) |
| `variant` | `cards` · `chips` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="rail"`, each with `data-part`): `root`, `header`, `title`, `action`, `viewport`, `prev`, `next`, `edge`, `dots`.

**Accessibility:** a region with its label; arrows are buttons that say where they scroll.

**Keyboard:**

- Tab reaches each item; the rail scrolls it into view

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.rail.label`: "More to see"
- `el.rail.previous`: "Scroll back"
- `el.rail.next`: "Scroll on"

### `gallery`

Photos as a mosaic, a swipeable carousel or a grid, opening a full-screen viewer and a tour by room.

Drawn by `runtime/web/el-gallery.tsx` (`ElGallery`). Best in: products (ShopCart, NORDE), venues (AFTERGLOW), spaces (FOUNDRY), portfolios.

**Simple** (48 bytes of manifest):

```json
{
  "el": "gallery",
  "photos": "$page.listing.photos"
}
```

**Professional** (144 bytes):

```json
{
  "el": "gallery",
  "photos": "$page.listing.photos",
  "src": "url",
  "caption": "caption",
  "group": "room",
  "variant": "mosaic",
  "alt": "{$page.listing.title}"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `photos` | value (list) |  | the photo rows (or give `cover` alone) |
| `cover` | value (string) |  | a single photo URL when there is no list |
| `src` | string |  | each row's URL field (default "url") |
| `caption` | string |  | each row's caption field |
| `group` | string |  | each row's room / section field: the tour groups by it |
| `alt` | template text |  | what the photos show |
| `link` | page link |  | carousel cards: the page the photo opens (instead of the viewer) |
| `tourTo` | page link |  | mosaic: the page "Show all photos" opens (a page with the `tour` variant) instead of the tour dialog |
| `variant` | `mosaic` · `carousel` · `grid` · `single` · `tour` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "tile": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="gallery"`, each with `data-part`): `root`, `tile`, `image`, `more`, `dots`, `prev`, `next`, `viewer`, `tour`, `caption`, `counter`.

**Accessibility:** images with alt text; the viewer is a dialog announcing "photo 3 of 12".

**Keyboard:**

- Arrow keys move between photos in the viewer
- Esc closes the viewer or the tour, and focus returns to the photo or button that opened it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.gallery.open`: "Open photo {at} of {count}"
- `el.gallery.counter`: "{at} / {count}"
- `el.gallery.previous`: "Previous photo"
- `el.gallery.next`: "Next photo"
- `el.gallery.tour`: "Photo tour"
- `el.gallery.rooms`: "Rooms"
- `el.gallery.all`: "All photos"
- `el.gallery.showAll`: "Show all {count} photos"

### `map`

Places on a real map: price or dot pins, a card for the chosen one, clustering, zoom, and search as the map moves.

Drawn by `runtime/web/el-map.tsx` (`ElMap`). Best in: venues (AFTERGLOW), studios (VOLT), coworking spaces (FOUNDRY), stores, delivery zones.

**Simple** (81 bytes of manifest):

```json
{
  "el": "map",
  "points": "$page.listing",
  "lat": "latE6",
  "lng": "lngE6",
  "scale": 1000000
}
```

**Professional** (401 bytes):

```json
{
  "el": "map",
  "source": {
    "entity": "Listing",
    "public": true,
    "limit": 60,
    "query": {
      "checkIn": "$query.checkIn"
    }
  },
  "lat": "latE6",
  "lng": "lngE6",
  "scale": 1000000,
  "as": "p",
  "label": "{money:$p.nightlyCents}",
  "title": "{$p.title}",
  "subtitle": "{$p.city}",
  "image": "$p.coverUrl",
  "to": {
    "page": "listing",
    "params": {
      "slug": "$p.slug"
    }
  },
  "bounds": {
    "minLat": "south",
    "maxLat": "north",
    "minLng": "west",
    "maxLng": "east"
  },
  "cluster": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source |  | the places (or give `points`) |
| `points` | value |  | a list of rows, or one row |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `lat` | string |  | each row's latitude field (a map of places) |
| `lng` | string |  | each row's longitude field (a map of places) |
| `scale` | number |  | stored as an int ×scale (1000000 for microdegrees) |
| `label` | row template |  | the pin's label (e.g. a price) |
| `title` | row template |  | the card title |
| `subtitle` | row template |  | the card's second line |
| `image` | row value |  | the card photo |
| `to` | row link |  | where the card goes |
| `zoom` | number |  | the zoom level for a single place (default 13) |
| `bounds` | object |  | "search as I move the map": the URL query params that take the visible box |
| `bounds.minLat` | string | yes | param |
| `bounds.maxLat` | string | yes | param |
| `bounds.minLng` | string | yes | param |
| `bounds.maxLng` | string | yes | param |
| `cluster` | boolean |  | group nearby pins |
| `height` | string |  | the map's height class (default "h-80") |
| `pick` | object |  | in a form: the pin stays in the middle and the map moves under it; the middle goes into these inputs |
| `pick.lat` | form input (int) | yes | the int input the latitude goes into (×scale) |
| `pick.lng` | form input (int) | yes | the int input the longitude goes into (×scale) |
| `pick.by` | value |  | a value that chooses where the pin starts, e.g. "$form.place" |
| `pick.starts` | list of objects |  | where the pin starts for each value of `by` (and starts again when `by` moves far away) |
| `pick.starts[].value` | string | yes | a value of `by` |
| `pick.starts[].lat` | number | yes | its latitude |
| `pick.starts[].lng` | number | yes | its longitude |
| `variant` | `price` · `dot` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "tiles": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="map"`, each with `data-part`): `root`, `tiles`, `pin`, `cluster`, `card`, `zoom`, `search`, `attribution`, `pick`, `hint`.

**Accessibility:** a region "Map"; pins are buttons named by their label and title; tiles are decorative; a picking map says how to move the pin.

**Keyboard:**

- Tab reaches each pin
- Enter opens its card
- + / − zoom
- Arrow keys pan (picking: they move the map under the pin)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.map.label`: "Map"
- `el.map.place`: "A place"
- `el.map.cluster`: one "{n} place here — zoom in" · other "{n} places here — zoom in"
- `el.map.zoomIn`: "Zoom in"
- `el.map.zoomOut`: "Zoom out"
- `el.map.searchAsMove`: "Search as I move the map"
- `el.map.pickHint`: "Drag the map to put the pin on the spot"
- `el.map.pickLabel`: "Map: drag it, or use the arrow keys, to put the pin on the spot"

### `searchBar`

Where, when and who in one bar: suggestions, a range calendar and guest counters, writing the search page's query.

Drawn by `runtime/web/el-search.tsx` (`ElSearchBar`). Best in: trips (ATLAS), events (AFTERGLOW), spaces (FOUNDRY), tables (EMBER).

**Simple** (60 bytes of manifest):

```json
{
  "el": "searchBar",
  "page": "search",
  "where": {
    "param": "where"
  }
}
```

**Professional** (412 bytes):

```json
{
  "el": "searchBar",
  "page": "search",
  "variant": "pill",
  "where": {
    "param": "where",
    "source": {
      "entity": "Listing",
      "public": true,
      "limit": 100
    },
    "field": "city",
    "hint": "country",
    "placeholder": "Search destinations"
  },
  "dates": {
    "from": "checkIn",
    "to": "checkOut"
  },
  "guests": {
    "param": "guests",
    "rows": [
      {
        "param": "adults",
        "label": "Adults",
        "hint": "Ages 13 or above",
        "min": 1
      },
      {
        "param": "children",
        "label": "Children",
        "hint": "Ages 2–12"
      }
    ]
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `page` | string | yes | the search page (it declares the params in its `query`) |
| `where` | object |  | the place |
| `where.param` | string | yes | the place param |
| `where.label` | template text |  | the field's label |
| `where.placeholder` | template text |  | its placeholder |
| `where.source` | data source |  | suggestions |
| `where.field` | string |  | the suggested field |
| `where.hint` | string |  | a field shown under each suggestion |
| `dates` | object |  | the dates |
| `dates.from` | string | yes | the first date param |
| `dates.to` | string | yes | the last date param |
| `dates.label` | template text |  | the field's label |
| `guests` | object |  | the party |
| `guests.param` | string | yes | the total param (the rows that count) |
| `guests.label` | template text |  | the field's label |
| `guests.rows` | list of objects | yes | the counters |
| `guests.rows[].param` | string | yes | this count's param |
| `guests.rows[].label` | template text | yes | what is counted |
| `guests.rows[].hint` | template text |  | a line under it |
| `guests.rows[].min` | number |  | the least |
| `guests.rows[].max` | number |  | the most |
| `guests.rows[].counts` | boolean |  | counts toward the total (default true) |
| `button` | template text |  | the search button's text (default "Search") |
| `variant` | `pill` · `compact` · `stacked` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "segment": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="search"`, each with `data-part`): `root`, `segment`, `label`, `value`, `divider`, `button`, `panel`, `sheet`.

**Accessibility:** a search landmark; each segment is a button opening a labelled panel.

**Keyboard:**

- Tab moves between segments
- Enter opens a segment's panel and moves focus into it
- Esc closes it and focus returns to the segment
- Tabbing out of the bar closes the panel

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.search.title`: "Plan your stay"
- `el.search.where`: "Where"
- `el.search.wherePlaceholder`: "Search destinations"
- `el.search.when`: "When"
- `el.search.who`: "Who"
- `el.search.checkIn`: "Check in"
- `el.search.checkOut`: "Check out"
- `el.search.addDates`: "Add dates"
- `el.search.addGuests`: "Add guests"
- `el.search.anywhere`: "Anywhere"
- `el.search.anyWeek`: "Any week"
- `el.search.button`: "Search"
- `el.search.clearAll`: "Clear all"

### `filters`

A filter panel: price range with histogram, segmented choices, counters, chips and switches, a live result count and clear all.

Drawn by `runtime/web/el-filters.tsx` (`ElFilters`). Best in: every catalog: products, trips, classes, venues.

**Simple** (139 bytes of manifest):

```json
{
  "el": "filters",
  "page": "search",
  "sections": [
    {
      "kind": "chips",
      "title": "Amenities",
      "params": [
        {
          "param": "wifi",
          "label": "Wifi",
          "icon": "Wifi"
        }
      ]
    }
  ]
}
```

**Professional** (521 bytes):

```json
{
  "el": "filters",
  "page": "search",
  "count": {
    "entity": "Listing",
    "public": true
  },
  "sections": [
    {
      "kind": "range",
      "title": "Price range",
      "min": "minPrice",
      "max": "maxPrice",
      "bounds": [
        0,
        100000
      ],
      "step": 500,
      "histogram": {
        "entity": "Listing",
        "public": true,
        "limit": 100
      },
      "field": "nightlyCents"
    },
    {
      "kind": "choice",
      "title": "Type of place",
      "param": "type"
    },
    {
      "kind": "counters",
      "title": "Rooms and beds",
      "params": [
        {
          "param": "bedrooms",
          "label": "Bedrooms"
        }
      ]
    },
    {
      "kind": "chips",
      "title": "Amenities",
      "params": [
        {
          "param": "wifi",
          "label": "Wifi",
          "icon": "Wifi"
        }
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `page` | string | yes | the page whose query the filters write |
| `sections` | list of objects | yes | the sections, in order |
| `sections[].kind` | `range` · `choice` · `counters` · `chips` · `switches` | yes | range, choice, counters, chips or switches |
| `sections[].title` | template text | yes | the section heading |
| `sections[].hint` | template text |  | a line under the heading |
| `sections[].min` | string |  | range: the lower param |
| `sections[].max` | string |  | range: the upper param |
| `sections[].bounds` | numbers |  | range: [lowest, highest] |
| `sections[].step` | number |  | range: the step |
| `sections[].histogram` | data source |  | range: rows for the histogram |
| `sections[].field` | string |  | range: the histogram's numeric field |
| `sections[].param` | string |  | choice: the param (an enum query param) |
| `sections[].of` | string |  | choice: the entity enum ("Listing.placeType"); filled in from the page's query param |
| `sections[].multiple` | boolean |  | choice: several values may be picked; filled in from the page's query param |
| `sections[].params` | list of objects |  | counters / chips / switches: one per param |
| `sections[].params[].param` | string | yes | the param |
| `sections[].params[].label` | template text | yes | its label |
| `sections[].params[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `count` | data source |  | the list being filtered: shows "Show 312 places" live |
| `trigger` | template text |  | the button that opens the panel (default "Filters") |
| `variant` | `dialog` · `sheet` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "badge": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="filters"`, each with `data-part`): `trigger`, `badge`, `panel`, `section`, `title`, `chip`, `switch`, `footer`, `clear`, `apply`.

**Accessibility:** a dialog; chips are toggle buttons, switches are switches; the count is a polite live region.

**Keyboard:**

- Tab through the controls
- Esc closes without applying

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.filters.title`: "Filters"
- `el.filters.trigger`: "Filters"
- `el.filters.any`: "Any type"
- `el.filters.clear`: "Clear all"
- `el.filters.apply`: "Apply"
- `el.filters.counting`: "Counting…"
- `el.filters.show`: zero "No matches" · one "Show {count} result" · other "Show {count} results"

### `priceSummary`

A stay's price, itemised live from the server: nights × rate, discounts, cleaning, service fee, taxes, total.

Drawn by `runtime/web/el-price.tsx` (`ElPriceSummary`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: any priced booking or checkout (ATLAS deposits, FOUNDRY rooms, ShopCart).

**Simple** (101 bytes of manifest):

```json
{
  "el": "priceSummary",
  "listing": "$page.listing",
  "checkIn": "$form.checkIn",
  "checkOut": "$form.checkOut"
}
```

**Professional** (178 bytes):

```json
{
  "el": "priceSummary",
  "listing": "$page.listing",
  "checkIn": "$form.checkIn",
  "checkOut": "$form.checkOut",
  "guests": "$form.adults",
  "variant": "full",
  "note": "You won’t be charged yet"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `listing` | value (row) |  | the stay resource (live quote) |
| `checkIn` | value (date) |  | the first night |
| `checkOut` | value (date) |  | the day of departure |
| `guests` | value (number) |  | the party (extra-guest fees) |
| `record` | value (row) |  | a booking that stores its breakdown (a receipt) instead of a live quote |
| `note` | template text |  | a line under the total |
| `payout` | boolean |  | the host's view: their fee and payout instead of the guest's fees |
| `variant` | `full` · `compact` · `receipt` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "row": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="price"`, each with `data-part`): `root`, `row`, `label`, `amount`, `discount`, `total`, `note`, `problem`, `details`.

**Accessibility:** a definition list; the total is announced when it changes (polite).

**Keyboard:**

- Enter on "Show price details" expands the rows (compact)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.price.addDates`: "Add dates to see the total."
- `el.price.nights`: one "{rate} × {n} night" · other "{rate} × {n} nights"
- `el.price.weekly`: "Weekly stay discount ({pct}%)"
- `el.price.monthly`: "Monthly stay discount ({pct}%)"
- `el.price.cleaning`: "Cleaning fee"
- `el.price.cleaningTip`: "A one-time fee the host charges to clean before you arrive."
- `el.price.extraGuests`: "Extra guests"
- `el.price.serviceFee`: "Service fee"
- `el.price.serviceFeeTip`: "Keeps the platform running: support around the clock, secure payments and protection for your stay."
- `el.price.hostFee`: "Host service fee"
- `el.price.hostFeeTip`: "The platform’s share, taken from the stay before your payout."
- `el.price.taxes`: "Taxes"
- `el.price.total`: "Total"
- `el.price.payout`: "You earn"
- `el.price.refund`: "Refunded"
- `el.price.showDetails`: "Show price details"
- `el.price.hideDetails`: "Hide price details"

### `reviewSummary`

A rating at a glance: the score, the count, category meters with icons, and a "guest favourite" laurel.

Drawn by `runtime/web/el-reviews.tsx` (`ElReviewSummary`). Best in: ShopCart and NORDE products, every review page.

**Simple** (106 bytes of manifest):

```json
{
  "el": "reviewSummary",
  "rating": "$page.listing.ratingX100",
  "count": "$page.listing.reviewCount",
  "scale": 100
}
```

**Professional** (326 bytes):

```json
{
  "el": "reviewSummary",
  "rating": "$page.listing.ratingX100",
  "count": "$page.listing.reviewCount",
  "scale": 100,
  "favorite": "$page.listing.guestFavorite",
  "favoriteText": "One of the most loved homes, by ratings, reviews and reliability",
  "categories": [
    {
      "label": "Cleanliness",
      "value": "$page.listing.cleanlinessX100",
      "icon": "Sparkles"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `rating` | value (number) | yes | the overall score |
| `count` | value (number) | yes | how many reviews |
| `scale` | number |  | 100 for scores stored ×100 |
| `categories` | list of objects |  | category scores |
| `categories[].label` | template text | yes | the category |
| `categories[].value` | value (number) | yes | its score |
| `categories[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `favorite` | value (boolean) |  | show the laurel |
| `favoriteText` | template text |  | the laurel's line |
| `variant` | `full` · `compact` · `hero` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "score": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="reviews"`, each with `data-part`): `root`, `score`, `stars`, `count`, `laurel`, `categories`, `category`, `meter`.

**Accessibility:** the score as text ("4.86 out of 5, 142 reviews"); category meters are meters.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.reviews.count`: one "{n} review" · other "{n} reviews"
- `el.reviews.favorite`: "Guest favourite"
- `el.reviews.favoriteText`: "One of the most loved homes, by ratings, reviews and reliability."
- `el.reviews.noneTitle`: "No reviews yet"
- `el.reviews.noneText`: "Be among the first guests to stay and share what it was like."

### `thread`

A conversation: day separators, grouped bubbles, system events, quick replies, optimistic send with retry, live updates.

Drawn by `runtime/web/el-thread.tsx` (`ElThread`). Best in: support tickets, order chats, any marketplace.

**Simple** (144 bytes of manifest):

```json
{
  "el": "thread",
  "conversation": "$page.convo",
  "entity": "Message",
  "field": "conversation",
  "send": {
    "procedure": "sendMessage",
    "record": "$page.convo"
  }
}
```

**Professional** (350 bytes):

```json
{
  "el": "thread",
  "conversation": "$page.convo",
  "entity": "Message",
  "field": "conversation",
  "body": "body",
  "sender": "sender",
  "time": "sentAt",
  "mine": {
    "GUEST": "GUEST",
    "HOST": "HOST"
  },
  "system": "SYSTEM",
  "send": {
    "procedure": "sendMessage",
    "record": "$page.convo"
  },
  "quickReplies": {
    "entity": "QuickReply",
    "title": "title",
    "body": "body",
    "sort": "sortOrder:asc"
  },
  "live": 8
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `conversation` | value (row) | yes | the conversation |
| `entity` | string | yes | the message entity |
| `field` | string | yes | its relation to the conversation |
| `body` | string |  | the message text field (default "body") |
| `sender` | string |  | the field saying who wrote it (default "sender") |
| `time` | string |  | the sent-at field (default "createdAt") |
| `mine` | map | yes | viewer role → the sender value that is "mine", e.g. { "GUEST": "GUEST" } |
| `system` | string |  | the sender value of system messages |
| `send` | action |  | the procedure that sends (takes a text input named like `body`) |
| `quickReplies` | object |  | a tray of saved replies (the sender's own rows) |
| `quickReplies.entity` | string | yes | saved replies |
| `quickReplies.title` | string | yes | their title field |
| `quickReplies.body` | string | yes | their text field |
| `quickReplies.sort` | string |  | their order, as "field:asc" |
| `live` | number |  | refresh every N seconds while open (default 10) |
| `placeholder` | template text |  | the composer's placeholder |
| `variant` | `bubbles` · `flat` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "log": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="thread"`, each with `data-part`): `root`, `log`, `day`, `group`, `bubble`, `system`, `time`, `composer`, `input`, `send`, `replies`, `reply`, `newer`, `failed`.

**Accessibility:** the messages are a log (polite); the composer is a labelled textbox; failed messages say so and offer retry.

**Keyboard:**

- Enter sends, Shift+Enter adds a line
- Tab reaches quick replies

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.thread.label`: "Messages"
- `el.thread.empty`: "No messages yet — say hello."
- `el.thread.composer`: "Write a message"
- `el.thread.placeholder`: "Write a message…"
- `el.thread.send`: "Send"
- `el.thread.sending`: "Sending…"
- `el.thread.retry`: "Not sent — tap to retry"
- `el.thread.newer`: "New messages"
- `el.thread.replies`: "Quick replies"

### `chart`

A number over time: columns, an area or a line by month, week or day, with tooltips and the previous period to compare.

Drawn by `runtime/web/el-chart.tsx` (`ElChart`). Best in: every dashboard: earnings, sales, sign-ups, bookings.

**Simple** (96 bytes of manifest):

```json
{
  "el": "chart",
  "source": {
    "entity": "Payout",
    "limit": 100
  },
  "field": "amountCents",
  "date": "releaseAt"
}
```

**Professional** (190 bytes):

```json
{
  "el": "chart",
  "source": {
    "entity": "Payout",
    "limit": 100
  },
  "field": "amountCents",
  "date": "releaseAt",
  "by": "month",
  "periods": 12,
  "variant": "area",
  "format": "money",
  "title": "Earnings",
  "compare": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the rows |
| `field` | string | yes | the numeric field summed per period (or "count") |
| `date` | string | yes | the date field that places each row |
| `by` | `month` · `week` · `day` |  | month, week or day |
| `periods` | number |  | how many periods back from now (default 12) |
| `format` | `money` · `number` |  | money or number |
| `title` | template text |  | the chart's title (also its accessible name) |
| `compare` | boolean |  | the total against the previous span |
| `variant` | `column` · `area` · `line` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="chart"`, each with `data-part`): `root`, `header`, `title`, `total`, `delta`, `plot`, `bar`, `area`, `axis`, `tooltip`.

**Accessibility:** a figure with a caption; the data is also a visually hidden table; the period the arrow keys are on is announced (polite).

**Keyboard:**

- Arrow keys move between periods and show their values
- Esc hides the value

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chart.label`: "Chart"
- `el.chart.delta`: "{pct} vs the period before"

<!-- elements:reference:end -->
