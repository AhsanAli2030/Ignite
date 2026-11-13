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

**The second pass (2026-10-28)** went after what was left: class strings were still 48% of the screens (277K of
them repeats), each app hand-wrote its header and footer (22–33K), and eight patterns — nav links, image cards,
page headings, form fields, tables, FAQs, key/value lists — were a third of all view bytes. The page-structure
elements (rows 25–34 below), named styles, `design.elements` presets, short image references and the compact
house format took HAVEN's spec from 1,057K on disk to about 510K, and EMBER's from 408K to about 180K, with
before/after screenshots of every page at desktop, phone and dark to show the look held.

## Three layers of reuse

| Layer | What it is | Where it lives | Example |
|---|---|---|---|
| **A. Kit elements** | UI the kit draws: data, state, a11y, words | `runtime/web/el-<module>.tsx`, declared in `src/app/views/widgets.ts` | `calendar`, `filters`, `thread` |
| **B. Behaviour bindings** | No markup of their own; the app's markup gains a behaviour | the view compiler + `runtime/web/view-runtime.tsx` | `each.live`, `fill`, query forms, `form.initial` |
| **C. Fragments with params** | The app's own recipes, reused inside one manifest | `frontend.views.<name> = { params, children }` | a listing card used by 4 pages |

## The catalog

70 elements. The simple tier is what a small site writes; the professional tier is what HAVEN (an Airbnb-class stays
marketplace, `specs/haven`) uses. Both are complete; nothing in the simple tier is a stub. Rows 25–34 are the page's
own structure — its heading, the site's header and footer, form fields, cards, facts, status pills, empty states and
tables — which every app used to rebuild in markup. Rows 35–45 are the **chrome blocks**: the pieces an app composes
its own header and footer from, in its own markup (FORMAT.md §4.9, "Chrome"), so no two apps' headers need look alike. Rows 46–48 compose any page; rows 49–65 are for public and customer pages only (they come from Studio's website kit, by `bun run app:kit-sync`).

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
| 25 | `pageHeader` | an eyebrow, the page's title, a lead | a way back, an icon, actions (links drawn as buttons) and anything beside them; *emphasis* in the title; standard, centered, split or banner | every page |
| 26 | `siteHeader` | the quick default (the same header in every app that uses it): the brand and links | the account menu (`navbar.account`), a tabs row from `menus` with live badges, actions by role and sign-in state, a phone drawer with its own links and notes, the theme switch in the bar, the drawer or the account menu; bar, centered, stacked, floating, transparent | every surface: a storefront, an account area, a console |
| 27 | `siteFooter` | the quick default footer: the brand and `frontend.footer` | columns of links, plain lines and `tel:` / `mailto:` lines by role and sign-in state, the small print, the theme switch in words; columns, minimal, bigBrand | every public surface |
| 28 | `field` | one input with its label | the right control for the input's type (text, long text, a number with its bounds, money, a date, an enum as a select or pills, a switch, a card), a hint, "optional"; a form with no children draws one per input with its error and button | every form |
| 29 | `card` | a photo, a title, a link | a subtitle, a meta line, a badge or a workflow status, a rating, a price, an overlay control (save), a footer slot; stacked, horizontal, overlay, compact | homes, products, events, classes, people |
| 30 | `facts` | a record's fields as label and value | facts written out with icons and hints; a list, tiles or one dotted line | detail pages |
| 31 | `featureList` | the true boolean fields, with icons | a limit and a "Show all" dialog, grouped under headings | amenities, a plan's perks, equipment |
| 32 | `status` | a workflow state in words | its tone and icon (`labels.states`), staff's or the customer's words; pill, dot or text | every row with a workflow |
| 33 | `emptyState` | a heading | an icon, a line and a way forward; plain, dashed or card | every list's empty slot |
| 34 | `dataTable` | rows and columns | status columns, a link per row, columns hidden by width, an empty line; on phones each row is a card; lined, striped or cards | every staff list |
| 35 | `headerBar` | a sticky header landmark | static, over the first section (clear until scrolled), or hiding while scrolling down; `data-state` top / scrolled / hidden | every composed header |
| 36 | `brand` | the mark and the name, linked home | the mark alone, the name alone in the display face, stacked; the tagline; an area's name beside it | every header and footer |
| 37 | `navLinks` | a row of links | a `menus` key by role with live badges; underline, pill or a list; hidden, scrolling or shown on phones | headers, sidebars, footer rows |
| 38 | `accountMenu` | a face opening `navbar.account` | six triggers (face, pill, name, words, an icon chosen for the business, a button), circle / rounded / square faces, a dropdown or a side sheet, the theme inside; signed out a menu, links, a button or nothing | every app people sign in to |
| 39 | `mobileNav` | a menu button with the header's links | the whole screen, from any side, on phones / tablets / always; actions, the account, notes, the theme | every composed header |
| 40 | `themeToggle` | a sun / moon button | a switch, words, or Light \| Dark | headers, footers, menus |
| 41 | `bell` | the unread count | the latest few in a popover | apps with notifications |
| 42 | `footerLinks` | `footer.columns` | titled columns, one row, or a list; `tel:` / `mailto:` lines by role | every footer |
| 43 | `socialLinks` | `footer.social` as icons | icons with names, or names | public footers |
| 44 | `smallPrint` | © year and brand | the note and the payment marks, inline or stacked | every footer |
| 45 | `sideBar` | side navigation beside the page | an icon rail with its names as tooltips and a button that opens it beside the page, or one that starts open and folds to its icons; collapsed, the brand, links and account control hide their words instead of being cut off | staff consoles, account areas |
| 46 | `band` | a tinted band | canvas, surface, ink or accent, its space and width; everything inside follows | any change of pace on a page |
| 47 | `figures` | a ruled strip of live numbers | tiles, a line of words, or one lead figure; each from an entity, with a change against the period before | the top of a dashboard or report |
| 48 | `drawing` | a line in the app's colours | a small mark of plain shapes: a stamp, a seal, a route | a look's signature |
| 49 | `splitText` | a heading that rises in | by word, character or line | public pages |
| 50 | `marquee` | a running strip | speed, direction, pause on hover | names, logos, press |
| 51 | `countUp` | a number that counts up | money or number | public pages |
| 52 | `imageReveal` | a photo that wipes in | direction and shape | public pages |
| 53 | `pattern` | dots behind a band | grid or lines, gap, fade | public pages |
| 54 | `grain` | a fine grain over a band | its strength | public pages |
| 55 | `gradientField` | slow colour behind a band | its strength | public pages |
| 56 | `imageCompare` | before and after with a handle | labels, shape, where it starts | repairs, renovations |
| 57 | `shaderField` | a drawn field in the app's colours | five fields, where the words sit | technical businesses only |
| 58 | `featureGrid` | what a business offers | eight arrangements, written out or from records | services, how it works |
| 59 | `ctaBand` | one heading and one button | five arrangements | the end of a public page |
| 60 | `priceTable` | what things cost | a table, cards or rows, one highlighted | prices, plans, menus |
| 61 | `compareTable` | things side by side | a column highlighted, Yes and No as marks | plans, models |
| 62 | `testimonials` | what people say | one large, columns or cards | reviews people really gave |
| 63 | `teamGrid` | who works there | cards with a picture, or a list | staff, doctors, teachers |
| 64 | `logoWall` | names a business can point to | a row or a running strip | clients, partners |
| 65 | `timeline` | things in order | a line, steps, rows, or a sticky picture | how it works, a history |
| 66 | `chat` | a person's conversations | direct, group and record conversations; replies, edits, reactions, "seen by", typing, files; **voice and video calls for up to four people with screen sharing**; split, stacked, rail or a dock in the corner (`backend.chat`, FORMAT.md §5.11) | a team, a client and their provider, a booking's people |
| 67 | `board` | cards in columns by state | drag, keyboard and "Move to…" moves that run the transition (a note asked for, a refusal says why), hand-kept order (`ui.rank`), limits, lanes, swimlanes or folded sections | tasks, tickets, pipelines, a front desk's day |
| 68 | `gantt` | bars between two dates | dependency arrows (late ones marked), the critical path, drag to move and resize, zoom, milestones; a table, packed lanes or a roadmap with rolled-up groups | project plans, production, a renovation |
| 69 | `notificationCenter` | the person's notifications | unread / all, categories (`notify.kind`), paging, mark read or unread, remove with undo, arriving live; by day, a timeline, tiles or beside a reading pane | every signed-in area's inbox |
| 70 | `attachments` | the files on a record | drop, browse or paste with progress, kinds and sizes checked (and read from the bytes by the API), previews and a viewer; a table, thumbnails, a drop area or a paperclip; staged in a create form | photos of a job, a claim's evidence, a task's documents |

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

## Restyling: five levels, from broad to precise

1. **The app's design.** `frontend.design` (colours, fonts, `shape.corners` square/rounded, `shape.buttons`,
   shadows, spacing) restyles every element at once. Elements use tokens (`bg-card`, `text-foreground`,
   `border-border`, `ring-ring`, `bg-primary-soft`, `fill-chart-1`), `rounded-*` (which square designs square off),
   `rounded-full` only for true circles, and `ds-shape` on pills so square designs square them too.
2. **`design.elements.<el>`**: the app's look for an element, under every use — its `variant`, its literal props
   (`size`, `tone` …), and classes on its root and parts. `{ "card": { "parts": { "media": "aspect-[20/19]
   rounded-2xl" } } }` restyles every card in the app; a use's own props win and its classes come last — its `class` also
   beats the preset's root classes it clashes with. Chrome-block presets carry type and colour only. Classes here
   and in views may name the design's **named styles** (`"@eyebrow"`, from `design.styles`).
3. **`variant`**: each element's presets per use (`"variant": "popover"` on a counter, `"pills"` on tabs).
4. **`parts` and `class`** per use: `{ "el": "calendar", "parts": { "day": "rounded-md" } }`. The part names are in
   the reference below.
5. **CSS by attribute**: every part carries `data-el`, `data-part` and, where it has one, `data-state`
   (`selected`, `disabled`, `on`, `loading`, `empty` …), so a design can target
   `[data-el="calendar"] [data-part="day"][data-state="selected"]`.

**Proof.** `bun test/app/elements.matrix.ts` regenerates the element gallery (`specs/elements`) in every app's
design (ShopCart, NORDE, VOLT, EMBER, AFTERGLOW, FOUNDRY, Fluff, ATLAS, HAVEN and its own) and photographs every
page at desktop and phone size. A page fails on a console error, sideways scrolling, a missing element, or NaN or
undefined text. The contact sheet is `test/app/.out/elements/matrix/index.html`. To preview one look:
`bun run app:gen elements --design-from=volt`; plain `app:gen elements` puts the gallery's own design back. A
borrowed design keeps the app's own named styles (`design.styles`, which its screens use as `@name`), with the other
design's styles beneath them for its element presets.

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

- **HAVEN** (`specs/haven`, web :4300) uses all but `avatars`, `field`, `facts` and `dataTable` across 48 screens: its four
  chromes are a `siteHeader` (and `siteFooter`) each; 30 pages open with a `pageHeader`; its listing and trip cards
  are `card`s; the search bar, filters, map and pagination on `/s`; the gallery, calendar, counter, price summary,
  review summary, accordion (its FAQs), feature list (its amenities) and dialog on a listing; the thread with quick
  replies in both inboxes; the calendar's host mode, countdowns, meters, charts and steps in hosting.
- **EMBER** (`specs/ember`, web :3800) draws its three chromes — a centred bar with a display-type drawer, a guest
  account area with an unread badge, a host stand with a service sheet — with `siteHeader` and `siteFooter`, and its
  console pages open with a `pageHeader` (with its italic *emphasis*).
- **The gallery** (`specs/elements`, web :4400) shows each element's simple tier beside its professional tier,
  every state, at phone width and in dark mode. It is the living style guide for new elements. Its `/chrome` page
  arranges the chrome blocks four ways as headers and three ways as footers, and its member and studio areas each
  compose their own chrome from them.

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
| [`pageHeader`](#pageheader) | A page's heading: a way back, an eyebrow, the title, a lead line and actions, in the app's own look. | `standard` `centered` `split` `banner` | 96 B / 390 B |
| [`siteHeader`](#siteheader) | The quick default top bar, from data: the brand, links, actions, the account menu (frontend.navbar.account), a row of tabs (frontend.menus), the theme switch and a phone drawer. Every app that uses it gets the same header; an app with its own look composes its header from the chrome blocks (headerBar, brand, navLinks, accountMenu, mobileNav, themeToggle, bell). | `bar` `centered` `stacked` `floating` `transparent` | 83 B / 472 B |
| [`field`](#field) | One input of the form, with its label, hint and the right control for its kind (text, long text, number, money, date, a choice, a switch, a card). A form with no markup draws a field for every input of its action, its error and its submit button. | `stacked` `inline` | 29 B / 149 B |
| [`card`](#card) | A thing to open — a photo, a title, a line or two, a badge, a rating and a price — linked as one: stacked, side by side, over its photo or compact. | `stacked` `horizontal` `overlay` `compact` `poster` | 131 B / 492 B |
| [`facts`](#facts) | Key facts as label and value: a record's fields (labels and formats from the model) or facts written out; a list, tiles or one dotted line. | `list` `tiles` `inline` | 76 B / 216 B |
| [`featureList`](#featurelist) | What a thing has, with icons: its boolean fields that are true (labels from frontend.labels.fields, icons from frontend.labels.icons), the first few and the rest in a "Show all" dialog. | `list` `tiles` `badges` | 96 B / 223 B |
| [`status`](#status) | A workflow state as a pill: the app's words for it (staff's, or the customer's), its tone and icon (frontend.labels.states). | `pill` `dot` `text` | 34 B / 84 B |
| [`emptyState`](#emptystate) | Nothing here yet: an icon, a heading, a line and a way forward. | `plain` `dashed` `card` | 90 B / 174 B |
| [`dataTable`](#datatable) | Rows as a table: columns of templates and status pills, a link per row and an empty state; on phones each row stacks into a card. | `lined` `cards` `rows` `grid` | 207 B / 465 B |
| [`siteFooter`](#sitefooter) | The quick default footer, from data: the brand and a line about it, columns of links and lines, the small print and the theme switch. Every app that uses it gets the same footer; an app with its own look composes its footer from the chrome blocks (brand, footerLinks, socialLinks, smallPrint, themeToggle). | `columns` `minimal` `bigBrand` | 19 B / 351 B |
| [`avatar`](#avatar) | A person or a place: their photo, or initials on a tinted disc, with an optional status badge. | `circle` `rounded` `square` | 49 B / 179 B |
| [`avatars`](#avatars) | A stack of avatars with "+N" for the rest. | `overlap` `spaced` | 63 B / 119 B |
| [`meter`](#meter) | A value against its maximum: a bar, segments or a ring, with a label and tone. | `bar` `segmented` `ring` | 86 B / 147 B |
| [`countdown`](#countdown) | Time left until a moment, live, changing tone as the deadline nears. | `text` `pill` `clock` `seconds` | 53 B / 150 B |
| [`upload`](#upload) | A photo or document, picked or dropped, kept on the server and held in the form as a link. |  | 68 B / 118 B |
| [`locationReporter`](#locationreporter) | While it is on the page, the device says where it is every few seconds (the dispatch capability's provider), with every permission state. | `chip` `panel` | 25 B / 89 B |
| [`rating`](#rating) | Stars that show a score (half stars, the count) or take one (hover preview, words per star). | `stars` `compact` `badge` | 51 B / 102 B |
| [`tabs`](#tabs) | Sections behind tabs: underlined, pills or a segmented control, with counts and URL sync. | `underline` `pills` `segmented` `vertical` | 116 B / 194 B |
| [`dialog`](#dialog) | A modal, side sheet, bottom sheet or full-screen panel opened by the app's own trigger. | `modal` `sheet` `bottom` `fullscreen` | 95 B / 168 B |
| [`accordion`](#accordion) | Questions that open to their answers: one at a time or several, plain, separated or as cards. | `plain` `separated` `card` `split` | 99 B / 137 B |
| [`steps`](#steps) | Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list. | `numbered` `dots` `bar` `vertical` | 14 B / 52 B |
| [`pagination`](#pagination) | Pages of a list, kept in the URL: numbered with gaps, or previous / next with a count. | `numbered` `simple` | 77 B / 138 B |
| [`counter`](#counter) | Steppers for counts that share a cap: adults, children, infants, pets; rows or a popover with a summary. | `rows` `compact` `popover` | 68 B / 337 B |
| [`combobox`](#combobox) | A text input with suggestions: fixed options or distinct values from data, with recent searches. | `input` `pill` `inline` | 80 B / 186 B |
| [`range`](#range) | A two-handle slider for a min and max, with a histogram of the data: typed inputs that stay in sync (inputs), or the values riding on the handles (slider). | `inputs` `slider` | 68 B / 178 B |
| [`toggle`](#toggle) | Save, follow or favourite a row: adds or removes the viewer's link to it, instantly, with undo and a sign-in gate. | `heart` `bookmark` `star` `pill` | 71 B / 134 B |
| [`calendar`](#calendar) | Dates in five looks (a grid of months, a strip of day chips, a side panel beside the months, an agenda of days, a whole year): a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host's editable calendar; days can carry the rows that fall on them and be shaded by how busy or dear they are. | `grid` `strip` `split` `agenda` `year` | 35 B / 131 B |
| [`rail`](#rail) | A horizontal row of the app's own cards or chips: snap scrolling, arrows, dots, a "see all" link. | `cards` `chips` `peek` | 27 B / 110 B |
| [`gallery`](#gallery) | Photos as a mosaic, a swipeable carousel or a grid, opening a full-screen viewer and a tour by room. | `mosaic` `carousel` `grid` `single` `tour` | 48 B / 144 B |
| [`schedule`](#schedule) | A full-page calendar of bookings and of who is free, in four looks (people by days with day, week and month views; an agenda grouped by day; a timeline with time running across the week; a column of booking cards per day): free time worked out from the bookings, overlaps flagged, and time away. | `grid` `agenda` `timeline` `cards` | 66 B / 535 B |
| [`map`](#map) | Places on a real map in five looks (the map alone, a list beside it, a strip of cards under it, a list with a small map, a full map with a floating panel): price or dot pins coloured by kind, a card for the chosen one, clustering, zoom, search this area, near me with distances, a heat layer, full screen, tiles toned to the app. | `frame` `split` `stacked` `inset` `full` | 81 B / 401 B |
| [`searchBar`](#searchbar) | Where, when and who in one bar: suggestions, a range calendar and guest counters, writing the search page's query. | `pill` `compact` `stacked` | 60 B / 412 B |
| [`filters`](#filters) | A filter panel: price range with histogram, segmented choices, counters, chips and switches, a live result count and clear all; in a dialog, a side sheet, inline, a bar of pills each opening its own section, or an always-open sidebar that applies as you go. | `dialog` `sheet` `inline` `bar` `rail` | 139 B / 521 B |
| [`priceSummary`](#pricesummary) | A stay's price, itemised live from the server: nights × rate, discounts, cleaning, service fee, taxes, total. | `full` `compact` `receipt` `inline` | 101 B / 178 B |
| [`reviewSummary`](#reviewsummary) | A rating at a glance: the score, the count, category meters with icons, and a "guest favourite" laurel. | `full` `compact` `hero` `bars` | 106 B / 326 B |
| [`thread`](#thread) | A conversation: day separators, grouped bubbles, system events, quick replies, optimistic send with retry, live updates. | `bubbles` `lines` `cards` | 144 B / 350 B |
| [`chart`](#chart) | A number over time: columns, an area or a line by month, week or day, with tooltips and the previous period to compare. | `card` `bare` `kpi` `split` | 96 B / 204 B |
| [`band`](#band) | A band of the page with its own colours: canvas, surface, ink or accent. Everything inside follows, with the space and width you give it. |  | 75 B / 161 B |
| [`figures`](#figures) | The numbers a screen leads with, live from the data: a ruled strip, tiles, one line of words, or one lead figure with the rest beside it. | `ruled` `tiles` `inline` `lead` | 67 B / 332 B |
| [`drawing`](#drawing) | A small picture of plain shapes in the app's own colours: the stamp, seal, route line or bent rule a look is known by. |  | 132 B / 280 B |
| [`splitText`](#splittext) | A heading whose words rise into place when it scrolls into view. |  | 66 B / 91 B |
| [`marquee`](#marquee) | A strip that runs across the page without stopping, and pauses under the pointer: names, logos, words. |  | 67 B / 123 B |
| [`countUp`](#countup) | A number that counts up to its value when it scrolls into view. |  | 44 B / 67 B |
| [`imageReveal`](#imagereveal) | A photograph that wipes into view as it scrolls in. |  | 91 B / 142 B |
| [`pattern`](#pattern) | Dots, a grid or lines lying behind what is in its band, in the band's own colours. |  | 16 B / 54 B |
| [`grain`](#grain) | A fine grain over its band, so a flat colour has some tooth. |  | 14 B / 28 B |
| [`gradientField`](#gradientfield) | Slow soft colour moving behind its band, from the app's own accent. |  | 22 B / 38 B |
| [`imageCompare`](#imagecompare) | Two pictures of one thing, with a handle to drag between before and after. |  | 114 B / 224 B |
| [`shaderField`](#shaderfield) | A field drawn live in the app's colours behind its band. For a technical business only. |  | 41 B / 59 B |
| [`featureGrid`](#featuregrid) | What a business offers, the steps of something, the reasons to choose it, drawn in one of eight ways. | `columns` `numbered` `rows` `cards` `tiles` `big` `line` `stack` | 90 B / 226 B |
| [`ctaBand`](#ctaband) | The call to act: one heading and one button, across the page. | `stack` `split` `big` `line` `picture` | 89 B / 166 B |
| [`priceTable`](#pricetable) | What things cost, as a table, cards or rows. | `table` `cards` `rows` | 79 B / 202 B |
| [`compareTable`](#comparetable) | Things side by side, down a list of what they do. "Yes" and "No" are drawn as marks. |  | 85 B / 145 B |
| [`testimonials`](#testimonials) | What people say about the business: one large, in columns, or as cards. | `big` `columns` `cards` | 92 B / 151 B |
| [`teamGrid`](#teamgrid) | Who works there: cards with a picture, or a list. | `cards` `list` | 70 B / 173 B |
| [`logoWall`](#logowall) | The names a business can point to, as a row or a running strip. | `row` `marquee` | 43 B / 102 B |
| [`timeline`](#timeline) | Things in order: a line, numbered steps, rows, or a sticky picture beside them. | `line` `steps` `rows` `sticky` | 65 B / 125 B |
| [`brand`](#brand) | The app's brand (frontend.brand): its mark and name as a link home — a mark and the name, the mark alone, the name alone in the display face, or stacked. | `inline` `mark` `name` `stacked` | 14 B / 93 B |
| [`navLinks`](#navlinks) | A row or list of links — written here, or a frontend.menus key (by role, with live badges) — marking the current page. A header row holds up to 7 links on one line (the rest fold into "More"); a menu with more is a side menu (`list`). Hidden on phones unless it scrolls or shows: a mobileNav holds them there. | `plain` `underline` `pill` `list` | 64 B / 105 B |
| [`accountMenu`](#accountmenu) | The account control (frontend.navbar.account): signed in, your role's links and sign out behind a trigger the app chooses — a face, a pill, a name, words, an icon or a button — in a dropdown or a side sheet; signed out, a menu, inline links, one button or nothing. | `face` `pill` `name` `text` `icon` `button` | 20 B / 147 B |
| [`themeToggle`](#themetoggle) | The light / dark switch: an icon, a switch, words, or a Light | Dark pair. | `icon` `switch` `text` `segmented` | 20 B / 42 B |
| [`mobileNav`](#mobilenav) | A menu button opening a sheet (or the whole screen) with the brand, the header's links, actions, the account's links and sign out, notes and the theme — on phones, up to tablets, or always. | `sheet` `full` | 18 B / 153 B |
| [`bell`](#bell) | The notifications bell (frontend.navbar.notifications): the unread count and the latest few, for people signed in. | `icon` | 13 B / 45 B |
| [`chat`](#chat) | Conversations between people (`backend.chat`): the signed-in person's inbox, or one record's conversation (`record`: its people, and staff who may see it). Newest messages first with older ones as you scroll up; sent at once and kept once however often they are retried; replies, edits for 15 minutes, removal, reactions, "seen by", who is typing, files with progress; a direct conversation or a group started from the people the app lets you reach; new messages arrive live, and someone away gets a notification. With `calls` on, a voice or video call for up to four people, with screen sharing, starts from the header, and an incoming call rings on any page. `split` lists the conversations beside the open one; `stacked` is one column with a way back; `rail` is a rail of faces, the conversation, and a column with its people and files; `dock` is a button in the corner with the unread count that opens a panel. `messages` sets bubbles, lines (a name and the words, all to one side) or cards. | `split` `stacked` `rail` `dock` | 13 B / 88 B |
| [`board`](#board) | Records as cards in columns, one per workflow state (or per value of an enum field, `by`). Drag a card, move it with the keyboard, or use its "Move to…" menu: a move between columns runs the transition that goes there (a note or input asked for first when it needs one); a refused one goes back and says why, and columns a card can't reach are dimmed while it is held. Within a column cards keep the entity's hand-made order (`ui.rank`). Columns load their own cards with "show more", counts come from one summary, limits per column warn, and the board follows changes made elsewhere. `columns` sets the columns side by side; `lanes` gives each column a row with its cards running across; `swimlanes` crosses columns with lanes (`lanes` names the field: an owner, a priority) and a card moves both ways; `list` folds each column into a section of compact rows. | `columns` `lanes` `swimlanes` `list` | 41 B / 328 B |
| [`gantt`](#gantt) | Records with a start and an end as bars on a time axis, with the links between them (`links`: an entity whose two relations say which record waits on which). Arrows run from what a record waits on to the record, red when it starts before that ends; the critical path (the longest chain of waiting) lights on demand. Whoever may change the dates drags a bar to move it or its ends to change them (saved at once, refused ones put back), and the keyboard nudges a day at a time. The window loads what overlaps it, so work that began earlier still shows; zoom by days, weeks, months or quarters; a line marks today. `table` sets a grid of columns beside the bars; `lanes` packs bars into one row per group (a person, a room) with names inside; `roadmap` is bands per group with each group's span rolled up as a bracket, slim pills named beside them and milestones as diamonds. | `table` `lanes` `roadmap` | 74 B / 277 B |
| [`attachments`](#attachments) | The files on a record (the entity says `attachments`), or, inside a create form, the files that will become the new record's (`name` carries them; the form's procedure ends with an `attach` step). Drop, browse or paste; each file sends with its own progress, three at a time, checked first against the record's rules (kinds, size, how many) and again by the API, which reads what a file is from its bytes. Download, remove (whoever added it, or who may change the record), pictures open large. `list` is a table of files with who added them; `grid` is thumbnail tiles with a viewer; `dropzone` is a large drop area with the limits, files as chips; `inline` is a paperclip and chips, for a composer or a narrow column. | `list` `grid` `dropzone` `inline` | 42 B / 102 B |
| [`notificationCenter`](#notificationcenter) | The signed-in person's notifications as a page or panel: unread and all, category chips with counts, older ones by cursor, mark read or unread, mark all read, remove with undo, new ones arriving live (and an optional toast). A notification opens its `link` (a path, or a page id filled with its record). `list` groups rows by day; `feed` is a timeline (times in their own column, a dot on a spine, each entry a card with who did it); `cards` is a grid of tiles with a tone stripe per category; `split` reads the chosen one beside the list. Categories come from `notify.kind` in the workflows. | `list` `feed` `cards` `split` | 27 B / 263 B |
| [`headerBar`](#headerbar) | The header landmark that knows the scroll: sticky, static, over the first section (clear until scrolled), or hiding while scrolling down. Its data-state is top, scrolled or hidden. | `sticky` `static` `overlay` `autoHide` | 46 B / 237 B |
| [`sideBar`](#sidebar) | Side navigation that can't be drawn wrong: beside the page in its flow (the page and footer are never under it, nothing is offset), sticky at full height from md up, hidden on phones (a mobileNav carries its links there). `rail` shows icons with their names as tooltips and opens with a button; `toggle` starts open and folds to icons with the same button; `open` stays open. It always stays beside the page, never over it, and the choice is remembered on the device. While collapsed, the blocks inside hide their words instead of being cut off. A chrome's top-level sideBar is placed by the compiler. | `open` `rail` `toggle` | 100 B / 288 B |
| [`footerLinks`](#footerlinks) | Columns of links and lines (default frontend.footer.columns): titled columns, one row, or a stacked list. | `columns` `inline` `list` | 20 B / 166 B |
| [`socialLinks`](#sociallinks) | The social links (frontend.footer.social): icons, icons with names, or names. | `icons` `plain` `text` | 20 B / 37 B |
| [`smallPrint`](#smallprint) | The small print: © year and brand, the note (frontend.footer.note) and the payment marks (frontend.footer.payments). | `inline` `stacked` | 19 B / 75 B |

### `pageHeader`

A page's heading: a way back, an eyebrow, the title, a lead line and actions, in the app's own look.

Drawn by `runtime/web/el-header.tsx` (`ElPageHeader`). Best in: every page of every app: lists, details, settings, dashboards.

**Simple** (96 bytes of manifest):

```json
{
  "el": "pageHeader",
  "eyebrow": "Inbox",
  "lead": "Saved answers you can drop into any conversation."
}
```

**Professional** (390 bytes):

```json
{
  "el": "pageHeader",
  "back": {
    "to": "host-reservations",
    "label": "All reservations"
  },
  "eyebrow": "Reservation {$page.r.number}",
  "title": "{$page.r.guestName} · {$page.r.listingTitle}",
  "lead": "{date:$page.r.checkIn} – {date:$page.r.checkOut}",
  "actions": [
    {
      "label": "Message the guest",
      "to": {
        "page": "host-message",
        "params": {
          "id": "$page.r.conversationId"
        }
      },
      "icon": "MessageSquare"
    }
  ],
  "variant": "split"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text |  | the heading (default: the page's title); words between *asterisks* are emphasised |
| `eyebrow` | template text |  | a short line above the title |
| `lead` | template text |  | a sentence under the title |
| `icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `back` | object |  | a link back, above the title |
| `back.to` | page link | yes | the page to go back to |
| `back.label` | template text | yes | its words, e.g. "All reservations" |
| `actions` | list of objects |  | links drawn as buttons, beside the title |
| `actions[].label` | template text | yes | the words |
| `actions[].to` | page link | yes | the page it opens |
| `actions[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `actions[].variant` | `primary` · `outline` · `ghost` |  | primary (the first one, unless another says so), outline or ghost |
| `size` | `sm` · `md` · `lg` |  | sm, md or lg |
| `children` | child nodes |  | anything else beside the title: a button, a toggle, a status |
| `variant` | `standard` · `centered` · `split` · `banner` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "back": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="pageHeader"`, each with `data-part`): `root`, `back`, `row`, `icon`, `eyebrow`, `title`, `emphasis`, `lead`, `actions`, `action`.

**Accessibility:** a header with the page's one h1; the back link says where it goes.

### `siteHeader`

The quick default top bar, from data: the brand, links, actions, the account menu (frontend.navbar.account), a row of tabs (frontend.menus), the theme switch and a phone drawer. Every app that uses it gets the same header; an app with its own look composes its header from the chrome blocks (headerBar, brand, navLinks, accountMenu, mobileNav, themeToggle, bell).

Drawn by `runtime/web/el-nav.tsx` (`ElSiteHeader`). Best in: every app: a storefront bar, a host stand, an operations console.

**Simple** (83 bytes of manifest):

```json
{
  "el": "siteHeader",
  "links": [
    {
      "label": "<words>",
      "to": "<page id>"
    }
  ],
  "account": "menu"
}
```

**Professional** (472 bytes):

```json
{
  "el": "siteHeader",
  "variant": "centered",
  "label": "<an area name>",
  "links": [
    {
      "label": "<words>",
      "to": "<page id>",
      "icon": "<lucide icon>"
    },
    {
      "label": "<words>",
      "to": "<page id>",
      "icon": "<lucide icon>"
    }
  ],
  "actions": [
    {
      "label": "<words>",
      "to": {
        "page": "<sign-in page id>",
        "next": true
      },
      "when": "signedOut"
    },
    {
      "label": "<words>",
      "to": "<page id>",
      "variant": "primary"
    }
  ],
  "tabs": "<menus key>",
  "notes": [
    {
      "label": "<a line: an address, opening hours>"
    }
  ],
  "account": "name",
  "theme": "menu",
  "bell": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `links` | list of objects |  | the main links (in the bar from md up, in the drawer on phones) |
| `links[].label` | template text | yes | the words |
| `links[].to` | page link | yes | the page |
| `links[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `links[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `links[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `links[].exact` | boolean |  | active only on this exact path |
| `drawerLinks` | list of objects |  | the drawer's links, when they differ from the bar's (default: the same links) |
| `drawerLinks[].label` | template text | yes | the words |
| `drawerLinks[].to` | page link | yes | the page |
| `drawerLinks[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `drawerLinks[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `drawerLinks[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `drawerLinks[].exact` | boolean |  | active only on this exact path |
| `actions` | list of objects |  | links on the right: sign in, a call to action |
| `actions[].label` | template text | yes | the words |
| `actions[].to` | page link | yes | the page |
| `actions[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `actions[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `actions[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `actions[].variant` | `link` · `primary` · `outline` |  | a plain link (default), a primary button or an outlined one |
| `label` | template text |  | a word beside the brand ("Hosting") |
| `home` | page link |  | where the brand goes (default: the home page) |
| `tabs` | string |  | a frontend.menus key: its entries as a row of tabs under the bar, with their badges |
| `notes` | list of objects |  | lines at the foot of the drawer: an address, opening hours |
| `notes[].label` | template text | yes | the line |
| `account` | `menu` · `name` |  | the account menu (frontend.navbar.account: signed out, its links; signed in, the links for your roles, and sign out), opened by a menu icon and a face, or a face, a name and a chevron |
| `theme` | `bar` · `drawer` · `menu` |  | a light / dark switch: an icon in the bar, words in the drawer only, or an item in the account menu (each also in the drawer) |
| `bell` | boolean |  | the notifications bell (frontend.navbar.notifications' page) |
| `drawer` | `phone` · `always` |  | when the menu button shows: on phones (default) or always |
| `sticky` | boolean |  | stays at the top while the page scrolls (default true) |
| `top` | child nodes |  | above the bar: an announcement, a ticker |
| `bottom` | child nodes |  | under the bar, above the tabs: a status line |
| `children` | child nodes |  | more on the right, before the account menu |
| `variant` | `bar` · `centered` · `stacked` · `floating` · `transparent` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "top": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="siteHeader"`, each with `data-part`): `root`, `top`, `bar`, `bottom`, `brand`, `mark`, `wordmark`, `label`, `links`, `link`, `actions`, `action`, `tabs`, `tabList`, `tab`, `account`, `accountFace`, `theme`, `drawerButton`, `drawer`, `drawerLink`, `drawerAction`, `note`.

**Accessibility:** a banner with labelled navigation; the active link has aria-current="page"; the drawer is a dialog that gives focus back.

**Keyboard:**

- Tab moves through the links
- Enter / Space opens the account menu or the drawer
- Escape closes them

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.nav.more`: "More"
- `el.nav.home`: "{brand}, home"
- `el.nav.account`: "Account menu"
- `el.nav.theme`: "Light or dark"

### `field`

One input of the form, with its label, hint and the right control for its kind (text, long text, number, money, date, a choice, a switch, a card). A form with no markup draws a field for every input of its action, its error and its submit button.

Drawn by `runtime/web/el-field.tsx` (`ElField`); it sits inside a `form` or `wizard`, whose inputs it fills. Best in: every form: sign-up, checkout, settings, a request, a review.

**Simple** (29 bytes of manifest):

```json
{
  "el": "field",
  "name": "email"
}
```

**Professional** (149 bytes):

```json
{
  "el": "field",
  "name": "message",
  "label": "Say hello to your host",
  "hint": "Share why you are travelling and who is coming.",
  "rows": 5,
  "variant": "inline"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `name` | form input | yes | the input |
| `label` | template text |  | its label (default: the action's label for the input) |
| `hint` | template text |  | a line under it |
| `type` | `text` · `textarea` · `select` · `pills` · `tel` · `url` |  | a different control: a text area, a select, pills, a phone number, a link |
| `placeholder` | template text |  | a hint inside the empty control |
| `rows` | number |  | a text area's height in lines |
| `autoComplete` | string |  | the autocomplete token (email, name, tel …) |
| `wide` | boolean |  | spans both columns of a two-column form |
| `variant` | `stacked` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="field"`, each with `data-part`): `root`, `label`, `optional`, `control`, `hint`, `option`, `grid`, `error`, `submit`.

**Accessibility:** a label for every control; hints are its description; a required input is aria-required; pills are a radiogroup.

**Keyboard:**

- Tab moves between fields
- Arrow keys move between pills
- Enter submits

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.field.optional`: "optional"
- `el.field.cardNumber`: "Card number"
- `el.field.cardNumberPlaceholder`: "1234 1234 1234 1234"
- `el.field.cardExpiry`: "Expiry"
- `el.field.cardExpiryPlaceholder`: "MM / YY"
- `el.field.cardCvc`: "CVC"
- `el.field.cardCvcPlaceholder`: "123"

### `card`

A thing to open — a photo, a title, a line or two, a badge, a rating and a price — linked as one: stacked, side by side, over its photo or compact.

Drawn by `runtime/web/el-card.tsx` (`ElCard`). Best in: homes, products, events, classes, articles, people — every grid and rail of things.

**Simple** (131 bytes of manifest):

```json
{
  "el": "card",
  "image": "$p.coverUrl",
  "title": "{$p.title}",
  "subtitle": "{$p.city}",
  "to": {
    "page": "listing",
    "params": {
      "slug": "$p.slug"
    }
  }
}
```

**Professional** (492 bytes):

```json
{
  "el": "card",
  "image": "$p.coverUrl",
  "title": "{$p.title}",
  "subtitle": "{$p.city}, {$p.country}",
  "meta": "{plural:$p.bedrooms|# bedroom|# bedrooms}",
  "badge": "Guest favourite",
  "badgeWhen": "$p.guestFavorite",
  "rating": "$p.ratingX100",
  "ratingScale": 100,
  "ratingCount": "$p.reviewCount",
  "price": "$p.nightlyCents",
  "priceNote": "night",
  "to": {
    "page": "listing",
    "params": {
      "slug": "$p.slug"
    }
  },
  "ratio": "square",
  "overlay": [
    {
      "el": "toggle",
      "entity": "WishlistItem",
      "field": "listing",
      "target": "$p",
      "variant": "heart"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text | yes | the heading |
| `to` | page link |  | the page it opens (the whole card is the link) |
| `image` | value (string) |  | the photo: unsplash:<id>, a URL, or a field holding one |
| `alt` | template text |  | the photo in words (default: none, the title says it) |
| `subtitle` | template text |  | a line under the title |
| `meta` | template text |  | a small line: dates, a count |
| `badge` | template text |  | a chip on the photo |
| `badgeWhen` | value (boolean) |  | show the badge only when this is true |
| `status` | value (string) |  | the row's workflow state, as a status pill on the photo ($r.state) |
| `audience` | `staff` · `customer` |  | whose words for the state: staff's (default) or the customer's |
| `rating` | value (number) |  | a score |
| `ratingScale` | number |  | what the score is out of ×5: 100 for a score stored ×100 |
| `ratingCount` | value (number) |  | how many reviews |
| `price` | value (number) |  | a price, in cents |
| `priceNote` | template text |  | after the price: "night", "per person" |
| `ratio` | `square` · `landscape` · `portrait` · `wide` |  | the photo's shape |
| `overlay` | child nodes |  | over the photo, top right: a save toggle |
| `children` | child nodes |  | more, at the foot of the card |
| `variant` | `stacked` · `horizontal` · `overlay` · `compact` · `poster` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "media": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="card"`, each with `data-part`): `root`, `media`, `image`, `badge`, `overlay`, `body`, `title`, `subtitle`, `meta`, `rating`, `price`, `footer`.

**Accessibility:** one link per card (its title) stretched over it; overlay controls sit above the link and stay reachable.

**Keyboard:**

- Tab reaches the card, then its overlay controls

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.card.new`: "New"
- `el.card.score`: "Rated {value} out of 5"
- `el.card.rated`: one "Rated {value} out of 5 from {n} review" · other "Rated {value} out of 5 from {n} reviews"

### `facts`

Key facts as label and value: a record's fields (labels and formats from the model) or facts written out; a list, tiles or one dotted line.

Drawn by `runtime/web/el-facts.tsx` (`ElFacts`). Best in: detail pages: a home, an order, a booking, a class, a profile.

**Simple** (76 bytes of manifest):

```json
{
  "el": "facts",
  "record": "$page.listing",
  "fields": [
    "bedrooms",
    "beds",
    "baths"
  ]
}
```

**Professional** (216 bytes):

```json
{
  "el": "facts",
  "variant": "tiles",
  "items": [
    {
      "label": "Check-in",
      "value": "After {$page.listing.checkInHour}:00",
      "icon": "KeyRound"
    },
    {
      "label": "Checkout",
      "value": "Before {$page.listing.checkOutHour}:00",
      "icon": "DoorOpen"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record the fields are on |
| `fields` | strings |  | its fields, in order: each label and value come from the model |
| `items` | list of objects |  | facts written out (after the fields) |
| `items[].label` | template text |  | the label |
| `items[].value` | template text | yes | the value |
| `items[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `items[].hint` | template text |  | a line under it |
| `variant` | `list` · `tiles` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="facts"`, each with `data-part`): `root`, `item`, `icon`, `label`, `value`, `hint`.

**Accessibility:** a description list (dl, dt, dd); inline: one line of text.

### `featureList`

What a thing has, with icons: its boolean fields that are true (labels from frontend.labels.fields, icons from frontend.labels.icons), the first few and the rest in a "Show all" dialog.

Drawn by `runtime/web/el-facts.tsx` (`ElFeatureList`). Best in: amenities, a plan's perks, a room's equipment, a product's features.

**Simple** (96 bytes of manifest):

```json
{
  "el": "featureList",
  "record": "$page.listing",
  "fields": [
    "wifi",
    "kitchen",
    "washer",
    "freeParking"
  ]
}
```

**Professional** (223 bytes):

```json
{
  "el": "featureList",
  "record": "$page.listing",
  "limit": 10,
  "showAll": "Show all {count} amenities",
  "groups": [
    {
      "title": "Essentials",
      "fields": [
        "wifi",
        "kitchen",
        "washer"
      ]
    },
    {
      "title": "Safety",
      "fields": [
        "smokeAlarm",
        "firstAidKit"
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) | yes | the record |
| `fields` | strings |  | its boolean fields, in order (or give `groups`) |
| `groups` | list of objects |  | the fields by group (headings in the dialog) |
| `groups[].title` | template text | yes | the group's heading |
| `groups[].fields` | strings | yes | its boolean fields |
| `limit` | number |  | how many show before "Show all" (default: all of them) |
| `columns` | number |  | 1 or 2 columns (default 2) |
| `showAll` | string |  | the button's words, as written; {count} is how many it has |
| `title` | template text |  | the dialog's heading (default: the button's words) |
| `variant` | `list` · `tiles` · `badges` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="facts"`, each with `data-part`): `root`, `list`, `item`, `icon`, `label`, `more`, `dialog`, `group`.

**Accessibility:** a list; the dialog has a title and gives focus back to its button.

**Keyboard:**

- Enter / Space opens the dialog
- Escape closes it

### `status`

A workflow state as a pill: the app's words for it (staff's, or the customer's), its tone and icon (frontend.labels.states).

Drawn by `runtime/web/el-status.tsx` (`ElStatus`). Best in: every list and detail page with a workflow: orders, bookings, tickets.

**Simple** (34 bytes of manifest):

```json
{
  "el": "status",
  "value": "$r.state"
}
```

**Professional** (84 bytes):

```json
{
  "el": "status",
  "value": "$r.state",
  "audience": "customer",
  "variant": "dot",
  "size": "sm"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `value` | value (string) | yes | a state field ($r.state) |
| `audience` | `staff` · `customer` |  | whose words: staff's (default) or the customer's |
| `size` | `sm` · `md` · `lg` |  | sm, md or lg |
| `variant` | `pill` · `dot` · `text` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "dot": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="status"`, each with `data-part`): `root`, `dot`, `icon`, `text`.

**Accessibility:** plain text (the state in words); the colour is never the only signal.

### `emptyState`

Nothing here yet: an icon, a heading, a line and a way forward.

Drawn by `runtime/web/el-status.tsx` (`ElEmptyState`). Best in: every list's empty slot (`each.empty`).

**Simple** (90 bytes of manifest):

```json
{
  "el": "emptyState",
  "title": "No trips yet",
  "text": "When you book a stay it shows up here."
}
```

**Professional** (174 bytes):

```json
{
  "el": "emptyState",
  "icon": "Luggage",
  "title": "No trips booked… yet",
  "text": "Time to dust off your bags.",
  "action": {
    "label": "Start searching",
    "to": "search"
  },
  "variant": "card"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text | yes | the heading |
| `text` | template text |  | a line under it |
| `icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `action` | object |  | a link onward, drawn as a button |
| `action.label` | template text | yes | its words |
| `action.to` | page link | yes | the page |
| `variant` | `plain` · `dashed` · `card` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "icon": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="emptyState"`, each with `data-part`): `root`, `icon`, `title`, `text`, `action`.

**Accessibility:** a status message: a heading and text.

### `dataTable`

Rows as a table: columns of templates and status pills, a link per row and an empty state; on phones each row stacks into a card.

Drawn by `runtime/web/el-table.tsx` (`ElTable`). Best in: every staff list: reservations, payouts, members, orders.

**Simple** (207 bytes of manifest):

```json
{
  "el": "dataTable",
  "source": {
    "entity": "Reservation",
    "sort": "checkIn:desc"
  },
  "as": "r",
  "columns": [
    {
      "label": "Guest",
      "value": "{$r.guestName}"
    },
    {
      "label": "Dates",
      "value": "{date:$r.checkIn} – {date:$r.checkOut}"
    }
  ]
}
```

**Professional** (465 bytes):

```json
{
  "el": "dataTable",
  "source": {
    "entity": "Reservation",
    "sort": "checkIn:desc",
    "limit": 50
  },
  "as": "r",
  "columns": [
    {
      "label": "Guest",
      "value": "{$r.guestName}"
    },
    {
      "label": "Dates",
      "value": "{date:$r.checkIn} – {date:$r.checkOut}",
      "hide": "sm"
    },
    {
      "label": "Total",
      "value": "{money:$r.totalCents}",
      "align": "end"
    },
    {
      "label": "Status",
      "status": "$r.state"
    }
  ],
  "to": {
    "page": "host-reservation",
    "params": {
      "id": "$r.id"
    }
  },
  "empty": "No reservations yet",
  "caption": "Reservations",
  "variant": "striped"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the rows |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `columns` | list of objects | yes | the columns |
| `columns[].label` | template text | yes | the heading |
| `columns[].value` | row template |  | the cell: a template of the row ("{money:$r.totalCents}") |
| `columns[].status` | row value |  | a state field, drawn as a status pill |
| `columns[].align` | `start` · `end` |  | start (default) or end (numbers) |
| `columns[].hide` | `sm` · `md` · `lg` |  | hidden below this width |
| `to` | row link |  | the page a row opens |
| `zebra` | boolean |  | shade every other row (lined and grid) |
| `empty` | template text |  | the line when there are no rows |
| `caption` | template text |  | what the table holds (read out, and the heading of the phone layout) |
| `variant` | `lined` · `cards` · `rows` · `grid` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "table": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="dataTable"`, each with `data-part`): `root`, `table`, `head`, `row`, `cell`, `empty`, `card`, `number`.

**Accessibility:** a table with a caption and column headers; a row link is the first cell's link, stretched over the row.

**Keyboard:**

- Tab moves between row links

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.table.empty`: "Nothing here yet"

### `siteFooter`

The quick default footer, from data: the brand and a line about it, columns of links and lines, the small print and the theme switch. Every app that uses it gets the same footer; an app with its own look composes its footer from the chrome blocks (brand, footerLinks, socialLinks, smallPrint, themeToggle).

Drawn by `runtime/web/el-nav.tsx` (`ElSiteFooter`). Best in: every public surface.

**Simple** (19 bytes of manifest):

```json
{
  "el": "siteFooter"
}
```

**Professional** (351 bytes):

```json
{
  "el": "siteFooter",
  "variant": "bigBrand",
  "about": "<one line about the business>",
  "columns": [
    {
      "title": "<heading>",
      "lines": [
        {
          "label": "<a line of text>"
        },
        {
          "label": "<words>",
          "href": "tel:<number>"
        }
      ]
    },
    {
      "title": "<heading>",
      "lines": [
        {
          "label": "<words>",
          "to": "<page id>"
        },
        {
          "label": "<words>",
          "to": "<page id>",
          "roles": "<ROLE>"
        }
      ]
    }
  ],
  "note": "<one line>",
  "theme": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `about` | template text |  | a line under the brand (default: frontend.footer.about) |
| `columns` | list of objects |  | columns of links and lines (default: frontend.footer.columns) |
| `columns[].title` | template text | yes | the column heading |
| `columns[].lines` | list of objects | yes | its lines: a link (to or href) or plain text |
| `columns[].lines[].label` | template text | yes | the words |
| `columns[].lines[].to` | page link |  | a page |
| `columns[].lines[].href` | string |  | outside the app: https://, mailto: or tel: |
| `columns[].lines[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `columns[].lines[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `note` | template text |  | the small print beside the copyright (default: frontend.footer.note) |
| `theme` | boolean |  | a light / dark switch, with words (el.nav.theme) |
| `children` | child nodes |  | more, above the small print |
| `variant` | `columns` · `minimal` · `bigBrand` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "body": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="siteFooter"`, each with `data-part`): `root`, `body`, `brand`, `mark`, `wordmark`, `about`, `columns`, `column`, `title`, `line`, `bottom`, `note`, `theme`.

**Accessibility:** a contentinfo landmark; each column is a labelled list.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.nav.more`: "More"
- `el.nav.home`: "{brand}, home"
- `el.nav.account`: "Account menu"
- `el.nav.theme`: "Light or dark"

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

**Parts** (`data-el="avatars"`, each with `data-part`): `root`, `item`, `more`.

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
| `serverTime` | boolean |  | count against the server's clock, not the device's (needs the dispatch capability) |
| `variant` | `text` · `pill` · `clock` · `seconds` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "prefix": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="countdown"`, each with `data-part`): `root`, `prefix`, `time`, `unit`.

**Accessibility:** timer; updates are not announced each second (polite once a minute).

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.countdown.days`: one "{n} day" · other "{n} days"
- `el.countdown.hours`: one "{n} hr" · other "{n} hrs"
- `el.countdown.minutes`: one "{n} min" · other "{n} min"
- `el.countdown.seconds`: one "{n} sec" · other "{n} sec"
- `el.countdown.done`: "Time is up"

### `upload`

A photo or document, picked or dropped, kept on the server and held in the form as a link.

Drawn by `runtime/web/el-upload.tsx` (`ElUpload`); it sits inside a `form` or `wizard`, whose inputs it fills. Best in: driver documents, ID checks, proof photos, receipts.

**Simple** (68 bytes of manifest):

```json
{
  "el": "upload",
  "name": "licencePhoto",
  "label": "Your driving licence"
}
```

**Professional** (118 bytes):

```json
{
  "el": "upload",
  "name": "contract",
  "accept": "document",
  "label": "Signed contract",
  "hint": "A PDF or a photo, up to 10 MB"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `name` | form input (string) | yes | the text input the link goes into |
| `accept` | string |  | image (default), document (PDF or image) or any |
| `label` | template text |  | the label above it |
| `hint` | template text |  | a line of help under it |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="upload"`, each with `data-part`): `root`, `label`, `drop`, `preview`, `remove`, `hint`, `error`.

**Accessibility:** a native file input with its label; errors are alerts.

**Keyboard:**

- Tab reaches the file input
- Enter or Space opens the file picker

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.upload.prompt`: "Choose a file, or drop it here"
- `el.upload.sending`: "Sending…"
- `el.upload.saved`: "File saved"
- `el.upload.remove`: "Remove this file"
- `el.upload.failed`: "That file couldn't be sent. Try again, or try a smaller file."
- `el.upload.notImage`: "That is not a photo. Choose an image."

### `locationReporter`

While it is on the page, the device says where it is every few seconds (the dispatch capability's provider), with every permission state.

Drawn by `runtime/web/el-location.tsx` (`ElLocationReporter`). Best in: drivers, couriers, field staff.

**Simple** (25 bytes of manifest):

```json
{
  "el": "locationReporter"
}
```

**Professional** (89 bytes):

```json
{
  "el": "locationReporter",
  "every": 4,
  "demoLat": 51.5074,
  "demoLng": -0.1278,
  "variant": "panel"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `every` | number |  | seconds between reports (default 5) |
| `demoLat` | number |  | with demoLng: offers "use a demo location" when the device gives none |
| `demoLng` | number |  | with demoLat |
| `variant` | `chip` · `panel` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "text": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="locationReporter"`, each with `data-part`): `root`, `text`, `retry`, `demo`.

**Accessibility:** status: says when location is being shared, or why it is not.

**Keyboard:**

- Tab reaches Try again and Use a demo location

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.location.asking`: "Finding your location…"
- `el.location.live`: "Sharing your location"
- `el.location.denied`: "Location is off, so you won't get ride offers"
- `el.location.unavailable`: "This device can't share its location"
- `el.location.demo`: "Using a demo location"
- `el.location.retry`: "Try again"
- `el.location.useDemo`: "Use a demo location"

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
| `variant` | `underline` · `pills` · `segmented` · `vertical` |  | the preset; the first is the default |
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
| `variant` | `plain` · `separated` · `card` · `split` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="accordion"`, each with `data-part`): `root`, `item`, `trigger`, `icon`, `chevron`, `panel`, `list`.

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
| `variant` | `input` · `pill` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "input": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="combobox"`, each with `data-part`): `root`, `input`, `list`, `option`, `icon`, `hint`, `empty`, `clear`, `trigger`, `panel`.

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

A two-handle slider for a min and max, with a histogram of the data: typed inputs that stay in sync (inputs), or the values riding on the handles (slider).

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
| `variant` | `inputs` · `slider` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "histogram": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="range"`, each with `data-part`): `root`, `histogram`, `bar`, `track`, `range`, `thumb`, `value`, `inputs`.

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

Dates in five looks (a grid of months, a strip of day chips, a side panel beside the months, an agenda of days, a whole year): a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host's editable calendar; days can carry the rows that fall on them and be shaded by how busy or dear they are.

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
| `place` | `inline` · `popover` |  | inline, or behind a field that opens it (popover; a sheet on a phone) |
| `source` | data source |  | rows that fall on days: a dot per row on each day, a count in the agenda and the strip |
| `date` | string |  | each source row's date field (default its first date field) |
| `heat` | `count` · `price` |  | shade each day by how many rows it holds (count) or by its price (price) |
| `weeks` | boolean |  | a column of week numbers |
| `variant` | `grid` · `strip` · `split` · `agenda` · `year` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="calendar"`, each with `data-part`): `root`, `header`, `nav`, `month`, `grid`, `weekday`, `week`, `day`, `price`, `dot`, `booking`, `legend`, `heat`, `presets`, `today`, `timezone`, `footer`, `actions`, `side`, `strip`, `chip`, `agenda`, `row`, `year`, `mini`, `trigger`, `popover`, `sheet`.

**Accessibility:** grid of days (APG date picker); unavailable days are aria-disabled with the reason.

**Keyboard:**

- Arrow keys move by day / week (agenda: up and down by day)
- Page up / down by month (year: by year at its edges)
- Home / End to the week's start / end
- Enter picks
- A range can also be dragged across the days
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
- `el.calendar.weekNumber`: "Week"
- `el.calendar.events`: one "{n} booking" · other "{n} bookings"
- `el.calendar.previousYear`: "Previous year"
- `el.calendar.nextYear`: "Next year"
- `el.calendar.today`: "Today"
- `el.calendar.nextFree`: "Next available"
- `el.calendar.timezone`: "Times in {zone}"
- `el.calendar.legendEvents`: "Has bookings"
- `el.calendar.cheaper`: "Cheaper"
- `el.calendar.dearer`: "Dearer"
- `el.calendar.quieter`: "Quieter"
- `el.calendar.busier`: "Busier"
- `el.calendar.free`: "Free"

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
| `variant` | `cards` · `chips` · `peek` |  | the preset; the first is the default |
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

### `schedule`

A full-page calendar of bookings and of who is free, in four looks (people by days with day, week and month views; an agenda grouped by day; a timeline with time running across the week; a column of booking cards per day): free time worked out from the bookings, overlaps flagged, and time away.

Drawn by `runtime/web/el-schedule.tsx` (`ElSchedule`). Best in: driver and car bookings, appointments by chair or room, shifts, class rooms, equipment hire.

**Simple** (66 bytes of manifest):

```json
{
  "el": "schedule",
  "source": {
    "entity": "Booking"
  },
  "start": "startsAt"
}
```

**Professional** (535 bytes):

```json
{
  "el": "schedule",
  "variant": "grid",
  "view": "week",
  "source": {
    "entity": "Booking",
    "state": [
      "CONFIRMED",
      "ASSIGNED",
      "ON_TRIP"
    ]
  },
  "start": "startsAt",
  "end": "endsAt",
  "resource": "driver",
  "laneSource": {
    "entity": "Driver",
    "where": {
      "active": true
    }
  },
  "laneTitle": "name",
  "laneNote": "car",
  "away": {
    "entity": "TimeOff"
  },
  "awayStart": "startsAt",
  "awayEnd": "endsAt",
  "awayLane": "driver",
  "open": 6,
  "close": 22,
  "skip": [
    "CANCELLED"
  ],
  "as": "b",
  "title": "{$b.number} · {$b.customer.name}",
  "subtitle": "{$b.pickup}",
  "to": {
    "page": "booking",
    "params": {
      "id": "$b.id"
    }
  },
  "live": 30
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the bookings: the schedule asks only for the days it shows |
| `start` | string | yes | each booking's start (a datetime field) |
| `end` | string |  | each booking's end (a datetime field); left out, a booking lasts `minutes` |
| `minutes` | number |  | how long a booking lasts when it has no end (default 60) |
| `resource` | string |  | the link on each booking to the person or thing booked (a relation to the `laneSource`); bookings with none go in an "Unassigned" row |
| `laneSource` | data source |  | the people or things that can be booked: one row each, shown even when they have nothing booked |
| `laneTitle` | string |  | the field that names a row (default "name") |
| `laneNote` | string |  | a field shown under the name (a car, a role) |
| `away` | data source |  | time away: rows with a start and an end, which take that time out of what is free |
| `awayStart` | string |  | the away row's start (a datetime field) |
| `awayEnd` | string |  | the away row's end (a datetime field) |
| `awayLane` | string |  | the link from an away row to the person (a relation to the `laneSource`) |
| `open` | number |  | the hour the working day starts (default 7) |
| `close` | number |  | the hour the working day ends (default 21) |
| `skip` | strings |  | booking states that take no time (CANCELLED): they are left out |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `title` | row template |  | a booking's name on the calendar |
| `subtitle` | row template |  | its second line (where it starts) |
| `to` | row link |  | the page a booking opens |
| `live` | number |  | read the bookings again every N seconds |
| `height` | string |  | the least height, as CSS ("70vh") |
| `view` | `week` · `day` · `month` |  | the period it opens on (the timeline and the cards: day or week) |
| `variant` | `grid` · `agenda` · `timeline` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="schedule"`, each with `data-part`): `root`, `toolbar`, `nav`, `step`, `today`, `title`, `filter`, `views`, `view`, `body`, `hours`, `lane`, `laneHead`, `track`, `away`, `event`, `now`, `weekday`, `cell`, `empty`, `legend`, `agenda`, `day`, `columns`, `column`, `timeline`.

**Accessibility:** a region "Schedule"; week and month are grids of day buttons named by who, the day, how many bookings and how much is free; day lists each booking as a link; the title is announced when the period changes.

**Keyboard:**

- Tab reaches the toolbar, then one day
- Arrow keys move between days (grid: up and down also between rows; agenda: up and down a day; cards and timeline: left and right a day)
- Home / End first and last day of a row
- Enter opens that day
- Page Up / Page Down the previous or next period

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.schedule.label`: "Schedule"
- `el.schedule.today`: "Today"
- `el.schedule.previous`: "Previous period"
- `el.schedule.next`: "Next period"
- `el.schedule.views`: "View"
- `el.schedule.day`: "Day"
- `el.schedule.week`: "Week"
- `el.schedule.month`: "Month"
- `el.schedule.whom`: "Who"
- `el.schedule.everyone`: "Everyone"
- `el.schedule.unassigned`: "Unassigned"
- `el.schedule.away`: "Away"
- `el.schedule.fullyBooked`: "Fully booked"
- `el.schedule.freeFor`: "{time} free"
- `el.schedule.hours`: "{n} h"
- `el.schedule.minutes`: "{n} min"
- `el.schedule.bookings`: one "{n} booking" · other "{n} bookings"
- `el.schedule.freePeople`: one "{n} of {total} free" · other "{n} of {total} free"
- `el.schedule.more`: "+{n} more"
- `el.schedule.nothing`: "Nothing booked"
- `el.schedule.empty`: "Nothing is booked in this period."
- `el.schedule.overlap`: "Overlaps another booking"
- `el.schedule.legendFree`: "Free"
- `el.schedule.legendBooked`: "Booked"

### `map`

Places on a real map in five looks (the map alone, a list beside it, a strip of cards under it, a list with a small map, a full map with a floating panel): price or dot pins coloured by kind, a card for the chosen one, clustering, zoom, search this area, near me with distances, a heat layer, full screen, tiles toned to the app.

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
| `scale` | number |  | stored as an int ×scale (1000000 for microdegrees: the default for a map with `ends`) |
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
| `live` | number |  | read the places again every N seconds, and glide each pin to its new spot |
| `heading` | string |  | each row's heading field, in degrees (`trip` pins turn the vehicle to it) |
| `route` | boolean |  | draw the line from the pick-up to the drop-off (`trip` pins) |
| `pin` | `price` · `dot` · `trip` |  | price (a pill with the label), dot, or trip (pick-up, drop-off and a vehicle) |
| `tiles` | `auto` · `light` · `mono` · `warm` · `dark` · `brand` |  | how the streets sit in the look: auto, light, mono, warm, dark (night streets in any theme), brand (grey washed with the brand colour) |
| `category` | string |  | each row's kind (a field): a colour per kind and a legend that hides and shows each |
| `layer` | `heat` |  | heat: a glow where places gather |
| `near` | boolean |  | offer "near me": rings at 1 and 5 km, and each place's distance (default true) |
| `ends` | object |  | each row is a trip: its pick-up and drop-off become two pins, and `route` draws the line between them (instead of `lat` and `lng`) |
| `ends.pickup` | strings | yes | the two fields of a row that hold where it starts: [latitude, longitude] (ints ×scale) |
| `ends.dropoff` | strings | yes | the two fields that hold where it ends: [latitude, longitude] |
| `pick` | object |  | in a form: the pin stays in the middle and the map moves under it; the middle goes into these inputs |
| `pick.lat` | form input (int) | yes | the int input the latitude goes into (×scale) |
| `pick.lng` | form input (int) | yes | the int input the longitude goes into (×scale) |
| `pick.by` | value |  | a value that chooses where the pin starts, e.g. "$form.place" |
| `pick.starts` | list of objects |  | where the pin starts for each value of `by` (and starts again when `by` moves far away) |
| `pick.starts[].value` | string | yes | a value of `by` |
| `pick.starts[].lat` | number | yes | its latitude |
| `pick.starts[].lng` | number | yes | its longitude |
| `pick.places` | data source |  | known places to search and jump to (rows with name, address, lat and lng): choosing one moves the pin |
| `pick.address` | form input (string) |  | the text input a chosen place's address goes into |
| `variant` | `frame` · `split` · `stacked` · `inset` · `full` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "canvas": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="map"`, each with `data-part`): `root`, `canvas`, `tiles`, `pin`, `route`, `cluster`, `card`, `zoom`, `locate`, `fullscreen`, `search`, `area`, `places`, `attribution`, `pick`, `hint`, `list`, `item`, `distance`, `legend`, `panel`, `rings`, `heat`, `empty`.

**Accessibility:** a region "Map"; pins are buttons named by their label and title; tiles are decorative; a picking map says how to move the pin.

**Keyboard:**

- Tab reaches each pin (and each place in the list)
- Enter opens its card
- + / − zoom
- Arrow keys pan (picking: they move the map under the pin)
- Esc closes the card

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.map.placesSearch`: "Search places"
- `el.map.locate`: "Use my location"
- `el.map.label`: "Map"
- `el.map.place`: "A place"
- `el.map.cluster`: one "{n} place here — zoom in" · other "{n} places here — zoom in"
- `el.map.zoomIn`: "Zoom in"
- `el.map.zoomOut`: "Zoom out"
- `el.map.searchAsMove`: "Search as I move the map"
- `el.map.pickHint`: "Drag the map to put the pin on the spot"
- `el.map.pickLabel`: "Map: drag it, or use the arrow keys, to put the pin on the spot"
- `el.map.searchArea`: "Search this area"
- `el.map.everywhere`: "Show everywhere"
- `el.map.count`: one "{n} place" · other "{n} places"
- `el.map.empty`: "No places in this area"
- `el.map.offline`: "The map can't load right now"
- `el.map.near`: "Near me"
- `el.map.nearOff`: "Stop showing distances"
- `el.map.fullscreen`: "Full screen"
- `el.map.exitFullscreen`: "Leave full screen"
- `el.map.legend`: "Kinds of place"
- `el.map.filter`: "Filter places"
- `el.map.metres`: "{n} m away"
- `el.map.km`: "{n} km away"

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

A filter panel: price range with histogram, segmented choices, counters, chips and switches, a live result count and clear all; in a dialog, a side sheet, inline, a bar of pills each opening its own section, or an always-open sidebar that applies as you go.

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
| `variant` | `dialog` · `sheet` · `inline` · `bar` · `rail` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "trigger": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="filters"`, each with `data-part`): `root`, `trigger`, `badge`, `panel`, `bar`, `pill`, `section`, `title`, `chip`, `switch`, `footer`, `clear`, `apply`.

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
- `el.filters.found`: zero "No matches" · one "{count} result" · other "{count} results"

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
| `variant` | `full` · `compact` · `receipt` · `inline` |  | the preset; the first is the default |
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
| `variant` | `full` · `compact` · `hero` · `bars` |  | the preset; the first is the default |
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
| `variant` | `bubbles` · `lines` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "log": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="thread"`, each with `data-part`): `root`, `log`, `day`, `group`, `bubble`, `face`, `system`, `time`, `composer`, `input`, `send`, `replies`, `reply`, `newer`, `failed`.

**Accessibility:** the messages are a log (polite); the composer is a labelled textbox; failed messages say so and offer retry.

**Keyboard:**

- Enter sends, Shift+Enter adds a line
- Tab reaches quick replies

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.thread.label`: "Messages"
- `el.thread.you`: "You"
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

**Professional** (204 bytes):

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
  "variant": "card",
  "mark": "area",
  "format": "money",
  "title": "Earnings",
  "compare": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `mark` | `column` · `area` · `line` |  | over time: columns, an area or a line |
| `source` | data source |  | the rows |
| `field` | string |  | the numeric field summed per period or category (or "count") |
| `date` | string |  | the date field that places each row |
| `by` | `month` · `week` · `day` |  | month, week or day |
| `periods` | number |  | how many periods back from now (default 12) |
| `format` | `money` · `number` |  | money or number |
| `title` | template text |  | the chart's title (also its accessible name) |
| `compare` | boolean |  | the total against the previous span |
| `type` | `bars` · `stackedBars` · `line` · `area` · `donut` · `progressRing` · `gauge` · `radar` · `calendarHeatmap` · `treemap` · `sankey` · `funnel` · `waterfall` · `slope` · `milestoneTrack` · `starRatings` |  | one of the kit's drawings instead of columns, area or line over time: over `date`, or over the categories of `group` |
| `group` | string |  | with a `type`: the field whose values are the categories (a state, an enum, a relation) |
| `rows` | rows of words |  | with a `type`: the figures written out, as { label, value } (each drawing says what it reads) |
| `variant` | `card` · `bare` · `kpi` · `split` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="chart"`, each with `data-part`): `root`, `header`, `title`, `total`, `delta`, `plot`, `bar`, `area`, `axis`, `tooltip`, `empty`, `side`, `period`.

**Accessibility:** a figure with a caption; the data is also a visually hidden table; the period the arrow keys are on is announced (polite).

**Keyboard:**

- Arrow keys move between periods and show their values
- Esc hides the value

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chart.label`: "Chart"
- `el.chart.delta`: "{pct} vs the period before"

### `band`

A band of the page with its own colours: canvas, surface, ink or accent. Everything inside follows, with the space and width you give it.

Drawn by `runtime/web/el-band.tsx` (`ElBand`). Best in: a page with a change of pace: a dark band of proof, a quiet band of details, a closing call to act.

**Simple** (75 bytes of manifest):

```json
{
  "el": "band",
  "tone": "surface",
  "children": [
    {
      "el": "h2",
      "text": "What we do"
    }
  ]
}
```

**Professional** (161 bytes):

```json
{
  "el": "band",
  "tone": "ink",
  "pad": "lg",
  "width": "narrow",
  "label": "Why people choose us",
  "children": [
    {
      "el": "h2",
      "class": "text-title",
      "text": "Why people choose us"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours |
| `pad` | `none` · `sm` · `md` · `lg` |  | space above and below (default md) |
| `width` | `narrow` · `default` · `wide` · `full` |  | how far its content runs (default default); it runs edge to edge only on a page with layout: full |
| `label` | template text |  | names the band for a screen reader, when it has no heading |
| `children` | child nodes | yes | what is in the band |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "inner": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="band"`, each with `data-part`): `root`, `inner`.

**Accessibility:** a section, named when `label` is given; its colours are worked out to read on every tone.

### `figures`

The numbers a screen leads with, live from the data: a ruled strip, tiles, one line of words, or one lead figure with the rest beside it.

Drawn by `runtime/web/el-figures.tsx` (`ElFigures`). Best in: the top of any dashboard or report, without a row of identical cards.

**Simple** (67 bytes of manifest):

```json
{
  "el": "figures",
  "items": [
    {
      "label": "Open orders",
      "entity": "Order"
    }
  ]
}
```

**Professional** (332 bytes):

```json
{
  "el": "figures",
  "variant": "lead",
  "items": [
    {
      "label": "Takings this month",
      "entity": "Payment",
      "metric": "sum.amountCents",
      "period": "30d",
      "format": "money",
      "compare": true
    },
    {
      "label": "Waiting to confirm",
      "entity": "Order",
      "state": [
        "PLACED"
      ],
      "to": {
        "page": "orders"
      }
    },
    {
      "label": "Out for delivery",
      "entity": "Order",
      "state": [
        "OUT_FOR_DELIVERY"
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `items` | list of objects | yes | the figures |
| `items[].label` | template text | yes | what the number is |
| `items[].entity` | string |  | live: the entity it counts |
| `items[].metric` | string |  | total (default), sum.<field>, avg.<field>, by.<field> or by.<field>.<VALUE> |
| `items[].period` | `today` · `7d` · `30d` · `90d` · `all` |  | only this recent |
| `items[].state` | strings |  | only records in these states |
| `items[].compare` | boolean |  | with the change against the period before (needs a period) |
| `items[].value` | value |  | or a value the page already has, instead of an entity |
| `items[].format` | `count` · `money` |  | count (default) or money |
| `items[].hint` | template text |  | a line under it |
| `items[].to` | page link |  | the page it opens (the whole figure is the link) |
| `variant` | `ruled` · `tiles` · `inline` · `lead` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="figures"`, each with `data-part`): `root`, `item`, `label`, `value`, `delta`, `hint`.

**Accessibility:** plain text that a screen reader reads as label and value; a figure with `to` is one link.

**Keyboard:**

- Tab reaches a figure that links; Enter opens it

### `drawing`

A small picture of plain shapes in the app's own colours: the stamp, seal, route line or bent rule a look is known by.

Drawn by `runtime/web/el-drawing.tsx` (`ElDrawing`). Best in: a signature mark in a look: colours are the app's, so it follows light, dark and every tone.

**Simple** (132 bytes of manifest):

```json
{
  "el": "drawing",
  "viewBox": "0 0 120 24",
  "shapes": [
    {
      "kind": "line",
      "x1": 0,
      "y1": 12,
      "x2": 120,
      "y2": 12,
      "stroke": "border",
      "strokeWidth": 1
    }
  ]
}
```

**Professional** (280 bytes):

```json
{
  "el": "drawing",
  "viewBox": "0 0 96 96",
  "label": "Stamped as approved",
  "height": 72,
  "shapes": [
    {
      "kind": "circle",
      "cx": 48,
      "cy": 48,
      "r": 44,
      "fill": "none",
      "stroke": "mark",
      "strokeWidth": 2
    },
    {
      "kind": "path",
      "d": "M28 50 L43 64 L70 34",
      "fill": "none",
      "stroke": "mark",
      "strokeWidth": 5,
      "round": true
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `viewBox` | string | yes | its coordinates, "0 0 width height" |
| `label` | template text |  | what it shows, for a screen reader; left out, it is decoration |
| `height` | number |  | its height in pixels (default: the width its viewBox says, never wider than its column) |
| `shapes` | list of objects | yes | the shapes, back to front |
| `shapes[].kind` | `rect` · `circle` · `ellipse` · `line` · `path` · `polyline` · `polygon` · `text` | yes | the shape |
| `shapes[].x` | number |  | a rect's left, or a text's anchor |
| `shapes[].y` | number |  | a rect's top, or a text's baseline |
| `shapes[].width` | number |  | a rect's width |
| `shapes[].height` | number |  | a rect's height |
| `shapes[].cx` | number |  | a circle's or ellipse's centre |
| `shapes[].cy` | number |  | a circle's or ellipse's centre |
| `shapes[].r` | number |  | a circle's radius |
| `shapes[].rx` | number |  | a rect's corner, or an ellipse's width radius |
| `shapes[].ry` | number |  | an ellipse's height radius |
| `shapes[].x1` | number |  | where a line starts |
| `shapes[].y1` | number |  | where a line starts |
| `shapes[].x2` | number |  | where a line ends |
| `shapes[].y2` | number |  | where a line ends |
| `shapes[].d` | string |  | a path's data |
| `shapes[].points` | string |  | a polyline's or polygon's points |
| `shapes[].text` | template text |  | the words of a text shape |
| `shapes[].size` | number |  | a text shape's size |
| `shapes[].anchor` | `start` · `middle` · `end` |  | how a text shape aligns on x |
| `shapes[].weight` | number |  | a text shape's weight |
| `shapes[].fill` | `none` · `current` · `foreground` · `muted` · `background` · `surface` · `card` · `border` · `primary` · `primary-foreground` · `mark` |  | a colour of the app |
| `shapes[].stroke` | `none` · `current` · `foreground` · `muted` · `background` · `surface` · `card` · `border` · `primary` · `primary-foreground` · `mark` |  | a colour of the app |
| `shapes[].strokeWidth` | number |  | line width |
| `shapes[].strokeDasharray` | string |  | dash pattern, e.g. "4 3" |
| `shapes[].opacity` | number |  | 0 to 1 |
| `shapes[].round` | boolean |  | round the ends and corners of its line |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="drawing"`, each with `data-part`): `root`.

**Accessibility:** an image named by `label`, or hidden from screen readers when it has none.

### `splitText`

A heading whose words rise into place when it scrolls into view.

Drawn by `runtime/web/el-motion.tsx` (`ElSplitText`). Best in: the one heading on a public page that deserves an entrance.

**Simple** (66 bytes of manifest):

```json
{
  "el": "splitText",
  "text": "Five chairs. Your name on one of them."
}
```

**Professional** (91 bytes):

```json
{
  "el": "splitText",
  "text": "Five chairs. Your name on one of them.",
  "level": "h1",
  "by": "line"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `text` | template text | yes | the words; a line break forces a new line |
| `level` | `h1` · `h2` · `h3` · `p` |  | its tag (default h2) |
| `by` | `word` · `char` · `line` |  | what rises together (default word) |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="splitText"`, each with `data-part`): `root`.

**Accessibility:** read once as whole words; with reduced motion it does not move.

### `marquee`

A strip that runs across the page without stopping, and pauses under the pointer: names, logos, words.

Drawn by `runtime/web/el-motion.tsx` (`ElMarquee`). Best in: clients, places, press mentions on a public page.

**Simple** (67 bytes of manifest):

```json
{
  "el": "marquee",
  "children": [
    {
      "el": "span",
      "text": "Open every day"
    }
  ]
}
```

**Professional** (123 bytes):

```json
{
  "el": "marquee",
  "speed": 40,
  "reverse": true,
  "gap": 48,
  "children": [
    {
      "el": "span",
      "class": "text-title",
      "text": "Open every day"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `speed` | number |  | pixels a second |
| `reverse` | boolean |  | run left to right |
| `gap` | number |  | pixels between items |
| `children` | child nodes | yes | what runs |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="marquee"`, each with `data-part`): `root`.

**Accessibility:** its copies are hidden from screen readers; with reduced motion it stands still and can be scrolled.

### `countUp`

A number that counts up to its value when it scrolls into view.

Drawn by `runtime/web/el-motion.tsx` (`ElCountUp`). Best in: a figure on a public page worth pausing on.

**Simple** (44 bytes of manifest):

```json
{
  "el": "countUp",
  "value": "$page.stats.total"
}
```

**Professional** (67 bytes):

```json
{
  "el": "countUp",
  "value": "$page.stats.raisedCents",
  "format": "money"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `value` | value | yes | the figure |
| `format` | `money` · `number` · `text` |  | money, number, or text as it stands (default text) |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="countUp"`, each with `data-part`): `root`.

**Accessibility:** the screen reader gets the final figure.

### `imageReveal`

A photograph that wipes into view as it scrolls in.

Drawn by `runtime/web/el-motion.tsx` (`ElImageReveal`). Best in: the picture a public section is built around.

**Simple** (91 bytes of manifest):

```json
{
  "el": "imageReveal",
  "src": "unsplash:1506744038136-46273834b3fb",
  "alt": "The valley at dawn"
}
```

**Professional** (142 bytes):

```json
{
  "el": "imageReveal",
  "src": "unsplash:1506744038136-46273834b3fb",
  "alt": "The valley at dawn",
  "aspect": "16/9",
  "direction": "left",
  "priority": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `src` | value (string) | yes | unsplash:<id>, a URL, or a field holding one |
| `alt` | template text |  | the photo in words |
| `aspect` | string |  | its shape, like 4/3 (the space is held from the first paint) |
| `direction` | `up` · `down` · `left` · `right` |  | the way the wipe travels |
| `priority` | boolean |  | load it first: the page's opening picture |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="imageReveal"`, each with `data-part`): `root`.

**Accessibility:** a plain image with its alt; with reduced motion it simply shows.

### `pattern`

Dots, a grid or lines lying behind what is in its band, in the band's own colours.

Drawn by `runtime/web/el-effects.tsx` (`ElPattern`). Best in: inside a band on a public page.

**Simple** (16 bytes of manifest):

```json
{
  "el": "pattern"
}
```

**Professional** (54 bytes):

```json
{
  "el": "pattern",
  "kind": "grid",
  "gap": 32,
  "fade": "edges"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `kind` | `dots` · `grid` · `lines` |  | the marks (default dots) |
| `gap` | number |  | pixels between marks |
| `fade` | string |  | where it fades out |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="pattern"`, each with `data-part`): `root`.

**Accessibility:** decoration, hidden from screen readers.

### `grain`

A fine grain over its band, so a flat colour has some tooth.

Drawn by `runtime/web/el-effects.tsx` (`ElGrain`). Best in: inside a band on a public page.

**Simple** (14 bytes of manifest):

```json
{
  "el": "grain"
}
```

**Professional** (28 bytes):

```json
{
  "el": "grain",
  "opacity": 0.2
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `opacity` | number |  | 0 to 1 |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="grain"`, each with `data-part`): `root`.

**Accessibility:** decoration, hidden from screen readers.

### `gradientField`

Slow soft colour moving behind its band, from the app's own accent.

Drawn by `runtime/web/el-effects.tsx` (`ElGradientField`). Best in: inside a band on a public page.

**Simple** (22 bytes of manifest):

```json
{
  "el": "gradientField"
}
```

**Professional** (38 bytes):

```json
{
  "el": "gradientField",
  "intensity": 0.4
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `intensity` | number |  | how strongly the colours show, 0 to 1 |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="gradientField"`, each with `data-part`): `root`.

**Accessibility:** decoration, hidden from screen readers; still with reduced motion.

### `imageCompare`

Two pictures of one thing, with a handle to drag between before and after.

Drawn by `runtime/web/el-effects.tsx` (`ElImageCompare`). Best in: renovations, repairs, restorations, before and after work.

**Simple** (114 bytes of manifest):

```json
{
  "el": "imageCompare",
  "before": "unsplash:1506744038136-46273834b3fb",
  "after": "unsplash:1469474968028-56623f02e42e"
}
```

**Professional** (224 bytes):

```json
{
  "el": "imageCompare",
  "before": "unsplash:1506744038136-46273834b3fb",
  "beforeAlt": "Before",
  "after": "unsplash:1469474968028-56623f02e42e",
  "afterAlt": "After",
  "beforeLabel": "Before",
  "afterLabel": "After",
  "aspect": "3/2",
  "start": 40
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `before` | value (string) | yes | the first picture |
| `beforeAlt` | template text |  | the first picture in words |
| `after` | value (string) | yes | the second picture |
| `afterAlt` | template text |  | the second picture in words |
| `beforeLabel` | template text |  | a label on the first |
| `afterLabel` | template text |  | a label on the second |
| `aspect` | string |  | its shape, like 3/2 |
| `start` | number |  | where the divide starts, 0 to 100 |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="imageCompare"`, each with `data-part`): `root`.

**Accessibility:** the handle is a slider: its value is how much of the first picture shows.

**Keyboard:**

- Arrow keys move the divide
- Home and End go to either end

### `shaderField`

A field drawn live in the app's colours behind its band. For a technical business only.

Drawn by `runtime/web/el-effects.tsx` (`ElShaderField`). Best in: software, data, science and hardware businesses, once on a page.

**Simple** (41 bytes of manifest):

```json
{
  "el": "shaderField",
  "kind": "dot-terrain"
}
```

**Professional** (59 bytes):

```json
{
  "el": "shaderField",
  "kind": "contour-lines",
  "textAt": "left"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `kind` | `dot-terrain` · `contour-lines` · `ridgeline` · `halftone-screen` · `grain-gradient` | yes | the field |
| `textAt` | `left` · `right` · `center` · `none` |  | where the words over it sit |
| `seed` | number |  | moves its composition |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="shaderField"`, each with `data-part`): `root`.

**Accessibility:** decoration, hidden from screen readers; still with reduced motion or no graphics support.

### `featureGrid`

What a business offers, the steps of something, the reasons to choose it, drawn in one of eight ways.

Drawn by `runtime/web/el-sections.tsx` (`ElFeatureGrid`). Best in: services, features, how it works.

**Simple** (90 bytes of manifest):

```json
{
  "el": "featureGrid",
  "heading": "What we do",
  "items": [
    {
      "title": "Cuts",
      "text": "Any length"
    }
  ]
}
```

**Professional** (226 bytes):

```json
{
  "el": "featureGrid",
  "variant": "tiles",
  "heading": "What we do",
  "tone": "surface",
  "columns": 3,
  "source": {
    "entity": "Service",
    "public": true
  },
  "as": "s",
  "item": {
    "title": "{$s.name}",
    "text": "{$s.summary}",
    "price": "{money:$s.priceCents}"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `items` | list of objects |  | the things, written out |
| `items[].title` | template text | yes | its name |
| `items[].text` | template text |  | a line about it |
| `items[].price` | template text |  | a price |
| `items[].photo` | value (string) |  | a picture |
| `items[].alt` | template text |  | the picture in words |
| `items[].label` | template text |  | a link's words |
| `items[].to` | page link |  | the page it opens |
| `source` | data source |  | or the records to draw them from |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `item` | object |  | with a `source`: what each record shows ($p is the row) |
| `item.title` | row template | yes | its name |
| `item.text` | row template |  | a line about it |
| `item.price` | row template |  | a price |
| `item.photo` | row value |  | a picture |
| `item.alt` | row template |  | the picture in words |
| `item.label` | row template |  | a link's words |
| `item.to` | row link |  | the page it opens |
| `columns` | number |  | 2, 3 or 4 |
| `aspect` | string |  | the shape of its pictures, like 4/3 |
| `variant` | `columns` · `numbered` · `rows` · `cards` · `tiles` · `big` · `line` · `stack` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="featureGrid"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a section with a heading; its items are a list.

### `ctaBand`

The call to act: one heading and one button, across the page.

Drawn by `runtime/web/el-sections.tsx` (`ElCtaBand`). Best in: the end of a public page.

**Simple** (89 bytes of manifest):

```json
{
  "el": "ctaBand",
  "heading": "Book a chair",
  "cta": {
    "label": "Book now",
    "to": {
      "page": "home"
    }
  }
}
```

**Professional** (166 bytes):

```json
{
  "el": "ctaBand",
  "variant": "split",
  "tone": "accent",
  "heading": "Book a chair",
  "body": "Cancel free until the day before.",
  "cta": {
    "label": "Book now",
    "to": {
      "page": "home"
    }
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `photo` | value (string) |  | a picture (variant picture) |
| `alt` | template text |  | the picture in words |
| `variant` | `stack` · `split` · `big` · `line` · `picture` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="ctaBand"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a section with a heading and one link.

### `priceTable`

What things cost, as a table, cards or rows.

Drawn by `runtime/web/el-sections.tsx` (`ElPriceTable`). Best in: prices, plans, menus.

**Simple** (79 bytes of manifest):

```json
{
  "el": "priceTable",
  "heading": "Prices",
  "items": [
    {
      "title": "Cut",
      "price": "£40"
    }
  ]
}
```

**Professional** (202 bytes):

```json
{
  "el": "priceTable",
  "variant": "cards",
  "heading": "Plans",
  "highlight": 1,
  "source": {
    "entity": "Plan",
    "public": true
  },
  "as": "p",
  "item": {
    "title": "{$p.name}",
    "text": "{$p.summary}",
    "price": "{money:$p.priceCents}"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `items` | list of objects |  | the prices, written out |
| `items[].title` | template text | yes | its name |
| `items[].text` | template text |  | a line about it |
| `items[].price` | template text | yes | its price |
| `items[].label` | template text |  | a link's words |
| `items[].to` | page link |  | the page it opens |
| `source` | data source |  | or the records to draw them from |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `item` | object |  | with a `source`: what each record shows ($p is the row) |
| `item.title` | row template | yes | its name |
| `item.text` | row template |  | a line about it |
| `item.price` | row template | yes | its price |
| `item.label` | row template |  | a link's words |
| `item.to` | row link |  | the page it opens |
| `highlight` | number |  | the one to draw attention to, by its place in the list (from 0) |
| `columns` | strings |  | the headings of the table's three columns |
| `variant` | `table` · `cards` · `rows` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="priceTable"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a real table, or a list.

### `compareTable`

Things side by side, down a list of what they do. "Yes" and "No" are drawn as marks.

Drawn by `runtime/web/el-sections.tsx` (`ElCompareTable`). Best in: plans, models, us against them.

**Simple** (85 bytes of manifest):

```json
{
  "el": "compareTable",
  "columns": [
    "Basic",
    "Plus"
  ],
  "rows": [
    [
      "Free returns",
      "No",
      "Yes"
    ]
  ]
}
```

**Professional** (145 bytes):

```json
{
  "el": "compareTable",
  "heading": "Which one",
  "columns": [
    "Basic",
    "Plus"
  ],
  "highlight": 1,
  "corner": "What you get",
  "rows": [
    [
      "Free returns",
      "No",
      "Yes"
    ]
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `columns` | strings | yes | the things compared |
| `rows` | rows of words | yes | one row a line: its name, then one cell per column |
| `highlight` | number |  | the column to draw attention to, from 0 |
| `corner` | template text |  | the words at the top left |
| `variant` |  |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="compareTable"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a real table with row and column headers; the marks have words for screen readers.

### `testimonials`

What people say about the business: one large, in columns, or as cards.

Drawn by `runtime/web/el-sections.tsx` (`ElTestimonials`). Best in: reviews people really gave: never made up.

**Simple** (92 bytes of manifest):

```json
{
  "el": "testimonials",
  "items": [
    {
      "title": "They remembered my name.",
      "text": "Ana, a regular"
    }
  ]
}
```

**Professional** (151 bytes):

```json
{
  "el": "testimonials",
  "variant": "big",
  "tone": "ink",
  "source": {
    "entity": "Review",
    "public": true
  },
  "as": "r",
  "item": {
    "title": "{$r.quote}",
    "text": "{$r.name}"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `items` | list of objects |  | the quotes, written out: title is the words, text who said them |
| `items[].title` | template text | yes | its name |
| `items[].text` | template text |  | a line about it |
| `source` | data source |  | or the records to draw them from |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `item` | object |  | with a `source`: what each record shows ($p is the row) |
| `item.title` | row template | yes | its name |
| `item.text` | row template |  | a line about it |
| `columns` | number |  | 2 or 3 |
| `variant` | `big` · `columns` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="testimonials"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** each one a figure with a caption.

### `teamGrid`

Who works there: cards with a picture, or a list.

Drawn by `runtime/web/el-sections.tsx` (`ElTeamGrid`). Best in: staff, doctors, teachers, hosts.

**Simple** (70 bytes of manifest):

```json
{
  "el": "teamGrid",
  "items": [
    {
      "title": "Noor Ali",
      "text": "Head stylist"
    }
  ]
}
```

**Professional** (173 bytes):

```json
{
  "el": "teamGrid",
  "columns": 3,
  "heading": "The team",
  "source": {
    "entity": "Stylist",
    "public": true
  },
  "as": "s",
  "item": {
    "title": "{$s.name}",
    "text": "{$s.role}",
    "photo": "$s.photoUrl"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `items` | list of objects |  | the people, written out |
| `items[].title` | template text | yes | its name |
| `items[].text` | template text |  | a line about it |
| `items[].photo` | value (string) |  | a picture |
| `items[].alt` | template text |  | the picture in words |
| `source` | data source |  | or the records to draw them from |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `item` | object |  | with a `source`: what each record shows ($p is the row) |
| `item.title` | row template | yes | its name |
| `item.text` | row template |  | a line about it |
| `item.photo` | row value |  | a picture |
| `item.alt` | row template |  | the picture in words |
| `columns` | number |  | 2, 3 or 4 |
| `variant` | `cards` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="teamGrid"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a list of people; a picture has its person's name.

### `logoWall`

The names a business can point to, as a row or a running strip.

Drawn by `runtime/web/el-sections.tsx` (`ElLogoWall`). Best in: clients, partners, suppliers.

**Simple** (43 bytes of manifest):

```json
{
  "el": "logoWall",
  "names": [
    "Acme",
    "Globex"
  ]
}
```

**Professional** (102 bytes):

```json
{
  "el": "logoWall",
  "variant": "marquee",
  "heading": "Who we work with",
  "names": [
    "Acme",
    "Globex",
    "Initech"
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `names` | strings | yes | the names |
| `variant` | `row` · `marquee` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="logoWall"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** a list of names.

### `timeline`

Things in order: a line, numbered steps, rows, or a sticky picture beside them.

Drawn by `runtime/web/el-sections.tsx` (`ElTimeline`). Best in: how it works, a history, what happens next.

**Simple** (65 bytes of manifest):

```json
{
  "el": "timeline",
  "items": [
    {
      "title": "Book",
      "text": "Pick a time"
    }
  ]
}
```

**Professional** (125 bytes):

```json
{
  "el": "timeline",
  "variant": "steps",
  "heading": "How it works",
  "tone": "surface",
  "items": [
    {
      "title": "Book",
      "text": "Pick a time"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `tone` | `canvas` · `surface` · `ink` · `accent` |  | its colours (default canvas) |
| `level` | `h1` · `h2` |  | h1 on the page's first section (default h2) |
| `eyebrow` | template text |  | a small label over the heading |
| `heading` | template text |  | the heading |
| `body` | template text |  | a line or two under the heading |
| `note` | template text |  | a closing line after the content |
| `cta` | object |  | one button |
| `cta.label` | template text | yes | the button's words |
| `cta.to` | page link | yes | the page it opens |
| `head` | `top` · `side` · `center` · `none` |  | where the heading sits |
| `size` | `lede` · `title` · `display` |  | how large the heading is |
| `width` | `narrow` · `default` · `wide` |  | how far it runs |
| `pad` | `sm` · `md` · `lg` |  | space above and below |
| `frame` | `band` · `panel` |  | a band across the page, or a panel laid on it |
| `lines` | boolean |  | thin lines between things |
| `labels` | `none` · `sentence-case` · `pills` · `uppercase-tracked` |  | how small labels are set |
| `motion` | strings |  | how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal |
| `items` | list of objects |  | the steps, written out |
| `items[].title` | template text | yes | its name |
| `items[].text` | template text |  | a line about it |
| `items[].media` | value (string) |  | a picture beside it (variant sticky) |
| `source` | data source |  | or the records to draw them from |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `item` | object |  | with a `source`: what each record shows ($p is the row) |
| `item.title` | row template | yes | its name |
| `item.text` | row template |  | a line about it |
| `item.media` | row value |  | a picture beside it |
| `variant` | `line` · `steps` · `rows` · `sticky` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "outer": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="timeline"`, each with `data-part`): `root`, `outer`, `inner`, `heading`, `eyebrow`, `body`, `item`, `title`, `text`, `figure`.

**Accessibility:** an ordered list.

### `brand`

The app's brand (frontend.brand): its mark and name as a link home — a mark and the name, the mark alone, the name alone in the display face, or stacked.

Drawn by `runtime/web/el-chrome.tsx` (`ElBrand`). Best in: every header and footer.

**Simple** (14 bytes of manifest):

```json
{
  "el": "brand"
}
```

**Professional** (93 bytes):

```json
{
  "el": "brand",
  "variant": "stacked",
  "tagline": true,
  "label": "<an area name>",
  "home": "<page id>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `home` | page link |  | where it links (default: the home page) |
| `label` | template text |  | a word beside it: the area's name |
| `tagline` | boolean |  | frontend.brand.tagline under the name |
| `variant` | `inline` · `mark` · `name` · `stacked` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "link": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="brand"`, each with `data-part`): `root`, `link`, `mark`, `wordmark`, `tagline`, `label`.

**Accessibility:** a link home named by the brand (the mark alone is labelled "<brand>, home").

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `navLinks`

A row or list of links — written here, or a frontend.menus key (by role, with live badges) — marking the current page. A header row holds up to 7 links on one line (the rest fold into "More"); a menu with more is a side menu (`list`). Hidden on phones unless it scrolls or shows: a mobileNav holds them there.

Drawn by `runtime/web/el-chrome.tsx` (`ElNavLinks`). Best in: every header, a sidebar, a footer row.

**Simple** (64 bytes of manifest):

```json
{
  "el": "navLinks",
  "links": [
    {
      "label": "<words>",
      "to": "<page id>"
    }
  ]
}
```

**Professional** (105 bytes):

```json
{
  "el": "navLinks",
  "variant": "pill",
  "menu": "<menus key>",
  "phone": "scroll",
  "label": "<what these links are>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `links` | list of objects |  | the links (or `menu`) |
| `links[].label` | template text | yes | the words |
| `links[].to` | page link | yes | the page |
| `links[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `links[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `links[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `links[].exact` | boolean |  | current only on this exact path |
| `menu` | string |  | a frontend.menus key: its entries for the viewer's roles, with their badges (or `links`) |
| `label` | template text |  | the navigation's name, read out (default "Main", or "Section" for a menu) |
| `phone` | `hide` · `scroll` · `show` |  | below md: hidden (a mobileNav holds them — the default for rows), a scrolling row, or shown (the default for list) |
| `overflow` | `more` · `none` |  | a row is one line: the links that don't fit fold into a "More" menu (the default), or `none` leaves them as they are. More than 7 links in a header is a side menu instead (a sideBar with a `list` navLinks) |
| `variant` | `plain` · `underline` · `pill` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="navLinks"`, each with `data-part`): `root`, `list`, `link`, `icon`, `badge`, `more`, `moreMenu`, `moreItem`.

**Accessibility:** a labelled navigation landmark; the current page's link has aria-current="page".

**Keyboard:**

- Tab moves through the links
- "More": Enter opens it, arrow keys move, Esc closes and returns to the button

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `accountMenu`

The account control (frontend.navbar.account): signed in, your role's links and sign out behind a trigger the app chooses — a face, a pill, a name, words, an icon or a button — in a dropdown or a side sheet; signed out, a menu, inline links, one button or nothing.

Drawn by `runtime/web/el-chrome.tsx` (`ElAccountMenu`). Best in: every app people sign in to.

**Simple** (20 bytes of manifest):

```json
{
  "el": "accountMenu"
}
```

**Professional** (147 bytes):

```json
{
  "el": "accountMenu",
  "variant": "text",
  "label": "<words in this business's language>",
  "panel": "sheet",
  "side": "right",
  "signedOut": "links",
  "theme": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `face` | `circle` · `rounded` · `square` · `none` |  | the initials face's shape (none: no face) |
| `icon` | icon name |  | the glyph of an `icon` trigger, or of a `pill` (a lucide name chosen for this business) |
| `label` | template text |  | the words of a `text` or `button` trigger (default: the first name; signed out "Account") |
| `panel` | `dropdown` · `sheet` |  | what opens: a dropdown (default) or a side sheet |
| `side` | `right` · `left` · `bottom` |  | where the sheet comes from (panel: sheet) |
| `align` | `start` · `end` |  | where the dropdown lines up (default end) |
| `signedOut` | `menu` · `links` · `button` · `none` |  | for visitors: the same trigger opening the signed-out links (default), those links inline (the first quiet, the next a button), one button, or nothing |
| `theme` | boolean |  | a light / dark item in the panel |
| `variant` | `face` · `pill` · `name` · `text` · `icon` · `button` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "trigger": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="accountMenu"`, each with `data-part`): `root`, `trigger`, `face`, `label`, `icon`, `chevron`, `panel`, `who`, `item`, `separator`, `signOut`, `links`, `link`.

**Accessibility:** a button (named by its words, or "Account menu") opening a menu or a dialog that gives focus back; holds its place while the session loads.

**Keyboard:**

- Enter / Space opens it
- Arrow keys move through a dropdown
- Escape closes it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `themeToggle`

The light / dark switch: an icon, a switch, words, or a Light | Dark pair.

Drawn by `runtime/web/el-chrome.tsx` (`ElThemeToggle`). Best in: a header, a footer, a menu.

**Simple** (20 bytes of manifest):

```json
{
  "el": "themeToggle"
}
```

**Professional** (42 bytes):

```json
{
  "el": "themeToggle",
  "variant": "segmented"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `label` | template text |  | its name (read out; the words of `text`) |
| `variant` | `icon` · `switch` · `text` · `segmented` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "icon": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="themeToggle"`, each with `data-part`): `root`, `icon`, `thumb`, `label`, `option`.

**Accessibility:** a button, a switch (aria-checked) or a group of two pressed buttons.

**Keyboard:**

- Enter / Space switches

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `mobileNav`

A menu button opening a sheet (or the whole screen) with the brand, the header's links, actions, the account's links and sign out, notes and the theme — on phones, up to tablets, or always.

Drawn by `runtime/web/el-chrome.tsx` (`ElMobileNav`). Best in: every header with links: on phones, or as the only menu of a minimal header.

**Simple** (18 bytes of manifest):

```json
{
  "el": "mobileNav"
}
```

**Professional** (153 bytes):

```json
{
  "el": "mobileNav",
  "variant": "full",
  "show": "always",
  "side": "top",
  "label": "<words>",
  "theme": true,
  "notes": [
    {
      "label": "<a line: an address, opening hours>"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `links` | list of objects |  | its links (default: the navLinks of the same header) |
| `links[].label` | template text | yes | the words |
| `links[].to` | page link | yes | the page |
| `links[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `links[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `links[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `links[].exact` | boolean |  | current only on this exact path |
| `menu` | string |  | a frontend.menus key instead of links |
| `actions` | list of objects |  | big buttons under the links |
| `actions[].label` | template text | yes | the words |
| `actions[].to` | page link | yes | the page |
| `actions[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `actions[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `actions[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `actions[].variant` | `primary` · `outline` |  | primary or outline (default) |
| `account` | boolean |  | the account's links and sign out at the foot (default true) |
| `theme` | boolean |  | the light / dark switch, in words |
| `notes` | list of objects |  | lines at the foot |
| `notes[].label` | template text | yes | the line |
| `brand` | boolean |  | the brand at the top (default true) |
| `icon` | icon name |  | the button's glyph (default Menu) |
| `label` | template text |  | words beside the glyph (and the panel's name) |
| `side` | `left` · `right` · `top` · `bottom` |  | where the sheet comes from (default left) |
| `show` | `phone` · `tablet` · `always` |  | when the button shows: phones (default), up to tablets, or always |
| `children` | child nodes |  | more at the foot |
| `variant` | `sheet` · `full` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "icon": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="mobileNav"`, each with `data-part`): `trigger`, `icon`, `label`, `panel`, `brand`, `links`, `link`, `badge`, `actions`, `action`, `account`, `foot`, `note`, `theme`, `signOut`.

**Accessibility:** a button opening a dialog with labelled navigation; it closes on navigation and gives focus back.

**Keyboard:**

- Enter / Space opens it
- Tab moves through it
- Escape closes it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `bell`

The notifications bell (frontend.navbar.notifications): the unread count and the latest few, for people signed in.

Drawn by `runtime/web/el-chrome.tsx` (`ElBell`). Best in: apps with notifications.

**Simple** (13 bytes of manifest):

```json
{
  "el": "bell"
}
```

**Professional** (45 bytes):

```json
{
  "el": "bell",
  "parts": {
    "trigger": "<classes>"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `variant` | `icon` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "trigger": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="bell"`, each with `data-part`): `root`, `trigger`.

**Accessibility:** a button named by its unread count, opening a popover.

**Keyboard:**

- Enter / Space opens it
- Escape closes it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `chat`

Conversations between people (`backend.chat`): the signed-in person's inbox, or one record's conversation (`record`: its people, and staff who may see it). Newest messages first with older ones as you scroll up; sent at once and kept once however often they are retried; replies, edits for 15 minutes, removal, reactions, "seen by", who is typing, files with progress; a direct conversation or a group started from the people the app lets you reach; new messages arrive live, and someone away gets a notification. With `calls` on, a voice or video call for up to four people, with screen sharing, starts from the header, and an incoming call rings on any page. `split` lists the conversations beside the open one; `stacked` is one column with a way back; `rail` is a rail of faces, the conversation, and a column with its people and files; `dock` is a button in the corner with the unread count that opens a panel. `messages` sets bubbles, lines (a name and the words, all to one side) or cards.

Drawn by `runtime/web/el-chat.tsx` (`ElChat`). Best in: a team's messages, a customer and their provider, the people on a booking or a ticket, support.

**Simple** (13 bytes of manifest):

```json
{
  "el": "chat"
}
```

**Professional** (88 bytes):

```json
{
  "el": "chat",
  "variant": "rail",
  "messages": "lines",
  "title": "<words>",
  "height": "h-[40rem]"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | one record's conversation (its entity is in backend.chat.records) |
| `messages` | `bubbles` · `lines` · `cards` |  | how messages read (default bubbles; lines when stacked or rail) |
| `title` | template text |  | the heading (default "Messages") |
| `place` | `corner` · `inline` |  | dock: in the corner of the window, or where it is written as the opened messenger window (inline). Default: the corner in an area's chrome, inline in a page. When the look's chat preset is the dock, every signed-in area whose chrome has no chat gets one in its corner |
| `height` | string |  | its height, a class (default h-[36rem]) |
| `variant` | `split` · `stacked` · `rail` · `dock` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "listHeader": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="chat"`, each with `data-part`): `root`, `listHeader`, `new`, `list`, `conversation`, `unread`, `rail`, `details`, `thread`, `header`, `title`, `call`, `log`, `day`, `message`, `sender`, `bubble`, `quote`, `reaction`, `system`, `composer`, `attach`, `input`, `send`, `empty`, `panel`, `launcher`.

**Accessibility:** the messages are a polite log; each conversation is a button saying its unread count; the composer is a labelled textbox; failures are announced; an incoming call is an alert dialog with Answer focused.

**Keyboard:**

- Enter sends, Shift+Enter adds a line, Escape stops a reply or an edit
- Tab reaches each message's reactions and menu
- on an incoming call: Enter answers, Escape declines

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chat.title`: "Messages"
- `el.chat.new`: "New conversation"
- `el.chat.search`: "Search conversations"
- `el.chat.none`: "No conversations yet."
- `el.chat.noMatch`: "No conversation matches."
- `el.chat.older`: "Show older"
- `el.chat.untitled`: "Conversation"
- `el.chat.you`: "You"
- `el.chat.removedShort`: "Removed"
- `el.chat.removed`: "This message was removed."
- `el.chat.callShort`: "A call"
- `el.chat.pick`: "Choose a conversation, or start one."
- `el.chat.noAccess`: "You aren't in this conversation."
- `el.chat.back`: "Back to conversations"
- `el.chat.details`: "People and files"
- `el.chat.people`: one "{n} person" · other "{n} people"
- `el.chat.online`: "Online"
- `el.chat.away`: "Away"
- `el.chat.sharedFiles`: "Files"
- `el.chat.noFiles`: "Nothing shared yet."
- `el.chat.typing`: one "{names} is typing…" · other "{names} are typing…"
- `el.chat.voiceCall`: "Voice call"
- `el.chat.videoCall`: "Video call"
- `el.chat.messages`: "Messages"
- `el.chat.first`: "Say hello."
- `el.chat.today`: "Today"
- `el.chat.yesterday`: "Yesterday"
- `el.chat.newer`: "New messages"
- `el.chat.react`: "React with {emoji}"
- `el.chat.more`: "More"
- `el.chat.reply`: "Reply"
- `el.chat.edit`: "Edit"
- `el.chat.edited`: "edited"
- `el.chat.editing`: "Editing your message"
- `el.chat.remove`: "Remove"
- `el.chat.failed`: "Not sent. Try again"
- `el.chat.sending`: "Sending…"
- `el.chat.seenBy`: "Seen by {names}"
- `el.chat.cancel`: "Cancel"
- `el.chat.waitFiles`: "Wait for the files to finish sending."
- `el.chat.placeholder`: "Write a message"
- `el.chat.send`: "Send"
- `el.chat.save`: "Save"
- `el.chat.findPeople`: "Find someone"
- `el.chat.noPeople`: "No one to talk to here."
- `el.chat.unpick`: "Take {name} out"
- `el.chat.groupName`: "Name the group (optional)"
- `el.chat.start`: "Start talking"
- `el.chat.startGroup`: "Start the group"
- `el.chat.unreadCount`: one "{n} unread" · other "{n} unread"
- `el.chat.launcherUnread`: one "Messages, {n} unread" · other "Messages, {n} unread"

### `board`

Records as cards in columns, one per workflow state (or per value of an enum field, `by`). Drag a card, move it with the keyboard, or use its "Move to…" menu: a move between columns runs the transition that goes there (a note or input asked for first when it needs one); a refused one goes back and says why, and columns a card can't reach are dimmed while it is held. Within a column cards keep the entity's hand-made order (`ui.rank`). Columns load their own cards with "show more", counts come from one summary, limits per column warn, and the board follows changes made elsewhere. `columns` sets the columns side by side; `lanes` gives each column a row with its cards running across; `swimlanes` crosses columns with lanes (`lanes` names the field: an owner, a priority) and a card moves both ways; `list` folds each column into a section of compact rows.

Drawn by `runtime/web/el-board.tsx` (`ElBoard`). Best in: tasks, tickets, a sales pipeline, a front desk's day, an order queue.

**Simple** (41 bytes of manifest):

```json
{
  "el": "board",
  "source": {
    "entity": "Task"
  }
}
```

**Professional** (328 bytes):

```json
{
  "el": "board",
  "variant": "swimlanes",
  "source": {
    "entity": "Task",
    "where": {
      "project": "$page.project"
    }
  },
  "as": "t",
  "title": "{$t.title}",
  "subtitle": "{$t.project.name}",
  "person": "$t.owner",
  "due": "$t.dueOn",
  "progress": "$t.progress",
  "tag": "priority",
  "lanes": "owner",
  "wip": {
    "DOING": 4
  },
  "to": {
    "page": "task",
    "params": {
      "id": "$t.id"
    }
  },
  "live": 20
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the records (their columns come from the workflow, or `by`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `by` | string |  | an enum field whose values are the columns (default: the workflow's states) |
| `columns` | strings |  | which columns, in this order (default: all) |
| `lanes` | string |  | the field that groups cards into lanes (swimlanes): an enum, a relation or a text field |
| `title` | row template |  | the card's title (default: the record's name) |
| `subtitle` | row template |  | a line under it |
| `meta` | row template |  | a small note in the card's foot |
| `person` | row value |  | a person's name, shown as initials |
| `due` | row value |  | a date it is due (late ones are marked) |
| `progress` | row value |  | how far along, 0–100 |
| `tag` | string |  | an enum field shown as a coloured tag (a priority) |
| `to` | row link |  | the page a card opens |
| `wip` | map |  | a limit per column, e.g. { "DOING": 4 } |
| `limit` | number |  | cards a column loads at first (default 30; "show more" adds 30) |
| `live` | number |  | with the live channel down, look again every N seconds |
| `add` | page link |  | a page that adds a card |
| `density` | `comfortable` · `compact` |  | card height |
| `variant` | `columns` · `lanes` · `swimlanes` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "column": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="board"`, each with `data-part`): `root`, `column`, `columnHeader`, `columnTitle`, `count`, `cards`, `card`, `title`, `subtitle`, `tag`, `due`, `person`, `progress`, `menu`, `drop`, `lane`, `more`, `add`.

**Accessibility:** each column is a labelled listbox of cards; a card names its title, tag and due date and describes how to move it; picking up, moving, refusals and drops are announced; columns a held card can't go to are dimmed with the reason.

**Keyboard:**

- Tab reaches each card; Enter opens it
- Space picks a card up; ← → change column; ↑ ↓ change place (past the end, the next lane); Space or Enter puts it down; Escape puts it back
- every move is also in the card's "Move to…" menu

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.board.card`: "card"
- `el.board.keys`: "Space picks a card up; the arrow keys move it between columns and places; Space puts it down; Escape puts it back. Enter opens it."
- `el.board.lifted`: "{card} picked up."
- `el.board.over`: "{column}, place {position}"
- `el.board.dropped`: "{card} put back where it was."
- `el.board.cancelled`: "{card} put back."
- `el.board.moved`: "{card} moved to {column}."
- `el.board.noWay`: "A card can't go from {from} to {to}."
- `el.board.notAllowed`: "You can't move this card there."
- `el.board.overLimit`: "{column} is over its limit of {n}."
- `el.board.limit`: "A limit of {n}"
- `el.board.moveTo`: "Move to…"
- `el.board.which`: "Which move?"
- `el.board.empty`: "Nothing here"
- `el.board.noLane`: "No one"
- `el.board.due`: "due {date}"
- `el.board.progress`: "{n}% done"
- `el.board.add`: "New {thing}"
- `el.board.more`: one "Show {n} more" · other "Show {n} more"

### `gantt`

Records with a start and an end as bars on a time axis, with the links between them (`links`: an entity whose two relations say which record waits on which). Arrows run from what a record waits on to the record, red when it starts before that ends; the critical path (the longest chain of waiting) lights on demand. Whoever may change the dates drags a bar to move it or its ends to change them (saved at once, refused ones put back), and the keyboard nudges a day at a time. The window loads what overlaps it, so work that began earlier still shows; zoom by days, weeks, months or quarters; a line marks today. `table` sets a grid of columns beside the bars; `lanes` packs bars into one row per group (a person, a room) with names inside; `roadmap` is bands per group with each group's span rolled up as a bracket, slim pills named beside them and milestones as diamonds.

Drawn by `runtime/web/el-gantt.tsx` (`ElGantt`). Best in: project plans, production schedules, a roadmap, a renovation, an event's run-up.

**Simple** (74 bytes of manifest):

```json
{
  "el": "gantt",
  "source": {
    "entity": "Task"
  },
  "start": "startsOn",
  "end": "dueOn"
}
```

**Professional** (277 bytes):

```json
{
  "el": "gantt",
  "variant": "roadmap",
  "source": {
    "entity": "Task"
  },
  "as": "t",
  "start": "startsOn",
  "end": "dueOn",
  "group": "project",
  "progress": "$t.progress",
  "milestone": "$t.milestone",
  "links": {
    "entity": "TaskLink",
    "from": "task",
    "to": "blocker"
  },
  "to": {
    "page": "task",
    "params": {
      "id": "$t.id"
    }
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the records |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `start` | string | yes | the date (or date-time) field a bar starts on |
| `end` | string |  | the field it ends on (none: one day) |
| `title` | row template |  | the name in the list (default: the record's name) |
| `group` | string |  | the field rows are grouped by (a project), or that names a lane (a person) |
| `progress` | row value |  | how far along, 0–100 (the rest of the bar is paler) |
| `milestone` | row value |  | true for a milestone (a diamond) |
| `links` | object |  | which record waits on which |
| `links.entity` | string | yes | the link entity |
| `links.from` | string | yes | its relation to the record that waits |
| `links.to` | string | yes | its relation to the record waited on |
| `color` | string |  | an enum field that colours the bars (default: the workflow state) |
| `columns` | list of objects |  | columns beside the bars (table) |
| `columns[].label` | template text | yes | its heading |
| `columns[].value` | row template | yes | what each row shows |
| `to` | row link |  | the page a bar opens |
| `editable` | boolean |  | drag to change dates when the viewer may (default on) |
| `zoom` | `day` · `week` · `month` · `quarter` |  | the first zoom (default weeks; months for roadmap) |
| `live` | number |  | with the live channel down, look again every N seconds |
| `variant` | `table` · `lanes` · `roadmap` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="gantt"`, each with `data-part`): `root`, `toolbar`, `zoom`, `critical`, `frame`, `side`, `row`, `group`, `lane`, `tick`, `today`, `bar`, `barName`, `rest`, `barLabel`, `milestone`, `summary`, `link`.

**Accessibility:** each bar is a button named by its record, dates, progress and whether it is late; moves are announced; the zoom is a radio group; the critical path is a toggle button.

**Keyboard:**

- Tab reaches each bar; Enter opens it
- Alt + ← → moves a bar a day; Alt + Shift + ← → changes its end
- Escape lets go of a dragged bar

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.gantt.today`: "Today"
- `el.gantt.starts`: "Starts"
- `el.gantt.ends`: "Ends"
- `el.gantt.progress`: "Done"
- `el.gantt.now`: "Today"
- `el.gantt.earlier`: "Earlier"
- `el.gantt.later`: "Later"
- `el.gantt.zoom`: "Zoom"
- `el.gantt.day`: "Days"
- `el.gantt.week`: "Weeks"
- `el.gantt.month`: "Months"
- `el.gantt.quarter`: "Quarters"
- `el.gantt.critical`: "Critical path"
- `el.gantt.none`: "None"
- `el.gantt.empty`: "Nothing is planned in this window."
- `el.gantt.done`: "{n}% done"
- `el.gantt.late`: "starts before what it waits on ends"
- `el.gantt.bar`: "movable bar"
- `el.gantt.moved`: "{name} now runs {from} to {to}."
- `el.gantt.hint`: "Drag a bar to move it, or its ends to change its dates. With a bar focused, Alt + ← → moves it a day; add Shift to change its end."

### `attachments`

The files on a record (the entity says `attachments`), or, inside a create form, the files that will become the new record's (`name` carries them; the form's procedure ends with an `attach` step). Drop, browse or paste; each file sends with its own progress, three at a time, checked first against the record's rules (kinds, size, how many) and again by the API, which reads what a file is from its bytes. Download, remove (whoever added it, or who may change the record), pictures open large. `list` is a table of files with who added them; `grid` is thumbnail tiles with a viewer; `dropzone` is a large drop area with the limits, files as chips; `inline` is a paperclip and chips, for a composer or a narrow column.

Drawn by `runtime/web/el-attachments.tsx` (`ElAttachments`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: a job's photos, a claim's evidence, a task's documents, a ticket's screenshots.

**Simple** (42 bytes of manifest):

```json
{
  "el": "attachments",
  "record": "$page.task"
}
```

**Professional** (102 bytes):

```json
{
  "el": "attachments",
  "variant": "grid",
  "record": "$page.task",
  "title": "<words>",
  "accept": [
    "image",
    "pdf"
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose files these are |
| `entity` | string |  | the record's entity, in a create form (worked out from `record` otherwise) |
| `name` | form input |  | in a create form: the input that carries the files to the new record (an `attach` step claims them) |
| `title` | template text |  | the heading (default "Files") |
| `accept` | strings |  | narrow the kinds that may be added (never wider than the entity allows): image, pdf, office, text, archive, media |
| `readOnly` | boolean |  | show and download only |
| `variant` | `list` · `grid` · `dropzone` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "title": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="attachments"`, each with `data-part`): `root`, `title`, `add`, `zone`, `limits`, `list`, `file`, `thumb`, `name`, `meta`, `download`, `remove`, `grid`, `tile`, `chips`, `chip`, `queue`, `pending`, `progress`.

**Accessibility:** the drop area is a button that browses; each sending file has a labelled progressbar; additions, removals and failures are announced; every control names its file.

**Keyboard:**

- Enter / Space on the drop area or Add files browses
- Tab reaches each file's download and remove
- in the picture viewer ← → move, Escape closes

### `notificationCenter`

The signed-in person's notifications as a page or panel: unread and all, category chips with counts, older ones by cursor, mark read or unread, mark all read, remove with undo, new ones arriving live (and an optional toast). A notification opens its `link` (a path, or a page id filled with its record). `list` groups rows by day; `feed` is a timeline (times in their own column, a dot on a spine, each entry a card with who did it); `cards` is a grid of tiles with a tone stripe per category; `split` reads the chosen one beside the list. Categories come from `notify.kind` in the workflows.

Drawn by `runtime/web/el-notifications.tsx` (`ElNotificationCenter`). Best in: every signed-in area: the inbox page, a dashboard panel, a support desk.

**Simple** (27 bytes of manifest):

```json
{
  "el": "notificationCenter"
}
```

**Professional** (263 bytes):

```json
{
  "el": "notificationCenter",
  "variant": "split",
  "title": "<words>",
  "kinds": [
    {
      "key": "approvals",
      "label": "<words>",
      "icon": "BadgeCheck",
      "tone": "success"
    },
    {
      "key": "messages",
      "label": "<words>",
      "icon": "MessageSquare",
      "tone": "primary"
    }
  ],
  "group": "day",
  "limit": 30,
  "toast": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text |  | the heading (default "Notifications") |
| `kinds` | list of objects |  | how each category reads: name, icon and colour |
| `kinds[].key` | string | yes | the `notify.kind` it names |
| `kinds[].label` | template text |  | its name |
| `kinds[].icon` | icon name |  | a lucide icon name, e.g. "Wifi" |
| `kinds[].tone` | `auto` · `primary` · `success` · `warning` · `danger` · `neutral` |  | its colour |
| `group` | `day` · `kind` · `none` |  | what rows are grouped by (default day; none for cards and split) |
| `tabs` | boolean |  | the unread / all switch (default on) |
| `chips` | boolean |  | category chips with counts (default on) |
| `limit` | number |  | how many load at a time (default 20) |
| `toast` | boolean |  | a toast when a new one arrives (default off) |
| `density` | `comfortable` · `compact` |  | row height |
| `variant` | `list` · `feed` · `cards` · `split` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="notificationCenter"`, each with `data-part`): `root`, `header`, `title`, `tabs`, `tab`, `readAll`, `chips`, `chip`, `list`, `group`, `groupLabel`, `item`, `icon`, `avatar`, `spine`, `dot`, `stripe`, `kind`, `itemTitle`, `text`, `time`, `unreadDot`, `itemActions`, `more`, `empty`, `detail`.

**Accessibility:** a labelled region holding a feed of articles, each named by its title, state and time; the tabs are a tablist; category chips are toggle buttons; the count of what is shown is announced.

**Keyboard:**

- Tab reaches the list; ↑ ↓ (and ← → in cards) move between notifications, Home and End jump
- Enter opens one (in split, it shows beside)
- R marks it read or unread
- Delete removes it, with an undo toast

### `headerBar`

The header landmark that knows the scroll: sticky, static, over the first section (clear until scrolled), or hiding while scrolling down. Its data-state is top, scrolled or hidden.

Drawn by `runtime/web/el-chrome.tsx` (`ElHeaderBar`). Best in: every composed header.

**Simple** (46 bytes of manifest):

```json
{
  "el": "headerBar",
  "children": [
    {
      "el": "brand"
    }
  ]
}
```

**Professional** (237 bytes):

```json
{
  "el": "headerBar",
  "variant": "overlay",
  "class": "<classes>",
  "children": [
    {
      "el": "div",
      "class": "<classes>",
      "children": [
        {
          "el": "brand"
        },
        {
          "el": "navLinks",
          "links": [
            {
              "label": "<words>",
              "to": "<page id>"
            }
          ]
        },
        {
          "el": "mobileNav"
        },
        {
          "el": "accountMenu"
        }
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `children` | child nodes | yes | the header's own markup |
| `variant` | `sticky` · `static` · `overlay` · `autoHide` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "root": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="headerBar"`, each with `data-part`): `root`.

**Accessibility:** the banner landmark; autoHide never hides when reduced motion is asked for.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `sideBar`

Side navigation that can't be drawn wrong: beside the page in its flow (the page and footer are never under it, nothing is offset), sticky at full height from md up, hidden on phones (a mobileNav carries its links there). `rail` shows icons with their names as tooltips and opens with a button; `toggle` starts open and folds to icons with the same button; `open` stays open. It always stays beside the page, never over it, and the choice is remembered on the device. While collapsed, the blocks inside hide their words instead of being cut off. A chrome's top-level sideBar is placed by the compiler.

Drawn by `runtime/web/el-chrome.tsx` (`ElSideBar`). Best in: staff consoles, account areas, any area whose navigation runs down the side.

**Simple** (100 bytes of manifest):

```json
{
  "el": "sideBar",
  "children": [
    {
      "el": "brand"
    },
    {
      "el": "navLinks",
      "variant": "list",
      "menu": "<menus key>"
    }
  ]
}
```

**Professional** (288 bytes):

```json
{
  "el": "sideBar",
  "variant": "rail",
  "label": "<what this area is>",
  "children": [
    {
      "el": "brand"
    },
    {
      "el": "navLinks",
      "variant": "list",
      "menu": "<menus key>",
      "class": "flex-1"
    },
    {
      "el": "div",
      "class": "<classes>",
      "children": [
        {
          "el": "bell"
        },
        {
          "el": "themeToggle"
        },
        {
          "el": "accountMenu",
          "variant": "<trigger>"
        }
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `label` | template text |  | the navigation landmark's name, read out (default "Sidebar") |
| `side` | `left` · `right` |  | which edge it sits on (default left) |
| `children` | child nodes | yes | its content: the brand, a navLinks list, and a foot with the account control, bell and theme switch |
| `variant` | `open` · `rail` · `toggle` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "panel": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="sideBar"`, each with `data-part`): `root`, `panel`, `toggle`.

**Accessibility:** a labelled complementary landmark; collapsed links keep their names for screen readers and as tooltips; the button says whether it is open.

**Keyboard:**

- Tab moves through its links and button
- Enter / Space on the button folds or opens it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `footerLinks`

Columns of links and lines (default frontend.footer.columns): titled columns, one row, or a stacked list.

Drawn by `runtime/web/el-chrome.tsx` (`ElFooterLinks`). Best in: every footer.

**Simple** (20 bytes of manifest):

```json
{
  "el": "footerLinks"
}
```

**Professional** (166 bytes):

```json
{
  "el": "footerLinks",
  "variant": "inline",
  "columns": [
    {
      "title": "<heading>",
      "lines": [
        {
          "label": "<words>",
          "to": "<page id>"
        },
        {
          "label": "<words>",
          "href": "mailto:<address>"
        }
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `columns` | list of objects |  | columns of links and lines (default: frontend.footer.columns) |
| `columns[].title` | template text | yes | the column heading |
| `columns[].lines` | list of objects | yes | its lines: a link (to or href) or plain text |
| `columns[].lines[].label` | template text | yes | the words |
| `columns[].lines[].to` | page link |  | a page |
| `columns[].lines[].href` | string |  | outside the app: https://, mailto: or tel: |
| `columns[].lines[].roles` | role expression |  | only for these roles, e.g. "HOST" or "@STAFF" |
| `columns[].lines[].when` | `signedIn` · `signedOut` |  | only when signed in, or only when signed out |
| `variant` | `columns` · `inline` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "column": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="footerLinks"`, each with `data-part`): `root`, `column`, `title`, `list`, `line`.

**Accessibility:** each column is a list named by its heading.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `socialLinks`

The social links (frontend.footer.social): icons, icons with names, or names.

Drawn by `runtime/web/el-chrome.tsx` (`ElSocialLinks`). Best in: public footers.

**Simple** (20 bytes of manifest):

```json
{
  "el": "socialLinks"
}
```

**Professional** (37 bytes):

```json
{
  "el": "socialLinks",
  "variant": "text"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `label` | template text |  | the list's name, read out (default "Follow us") |
| `variant` | `icons` · `plain` · `text` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "link": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="socialLinks"`, each with `data-part`): `root`, `link`, `icon`.

**Accessibility:** a labelled list; an icon alone is named by its network.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

### `smallPrint`

The small print: © year and brand, the note (frontend.footer.note) and the payment marks (frontend.footer.payments).

Drawn by `runtime/web/el-chrome.tsx` (`ElSmallPrint`). Best in: every footer.

**Simple** (19 bytes of manifest):

```json
{
  "el": "smallPrint"
}
```

**Professional** (75 bytes):

```json
{
  "el": "smallPrint",
  "variant": "stacked",
  "payments": true,
  "note": "<one line>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `note` | template text |  | the line beside the copyright (default: frontend.footer.note) |
| `payments` | boolean |  | the payment marks (frontend.footer.payments) |
| `variant` | `inline` · `stacked` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "copyright": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="smallPrint"`, each with `data-part`): `root`, `copyright`, `note`, `payments`.

**Accessibility:** plain text; the payment marks are a labelled list.

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.chrome.account`: "Account"
- `el.chrome.signIn`: "Sign in"
- `el.chrome.social`: "Follow us"
- `el.chrome.darkMode`: "Dark mode"
- `el.chrome.light`: "Light"
- `el.chrome.dark`: "Dark"
- `el.chrome.sideBar`: "Sidebar"
- `el.chrome.collapse`: "Collapse the sidebar"
- `el.chrome.expand`: "Expand the sidebar"

<!-- elements:reference:end -->
