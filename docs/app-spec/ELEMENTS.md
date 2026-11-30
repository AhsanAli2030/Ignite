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

123 elements. The simple tier is what a small site writes; the professional tier is what HAVEN (an Airbnb-class stays
marketplace, `specs/haven`) uses. Both are complete; nothing in the simple tier is a stub. Rows 25–34 are the page's
own structure — its heading, the site's header and footer, form fields, cards, facts, status pills, empty states and
tables — which every app used to rebuild in markup. Rows 35–45 are the **chrome blocks**: the pieces an app composes
its own header and footer from, in its own markup (FORMAT.md §4.9, "Chrome"), so no two apps' headers need look alike. Rows 46–48 compose any page; rows 49–65 are for public and customer pages only (they come from Studio's website kit, by `bun run app:kit-sync`). Rows 78–93 are team and back-office work: accounts, workspaces, comments, imports, history, printing, time, row menus, jobs, split views and tours.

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
| 15 | `map` | one pin | places from two int fields (`lat`/`lng`, ×1,000,000) or one `geo` field (`geo: "location"`); OpenStreetMap tiles (no key), price pins, clustering, hover sync with the list, a card for the chosen pin, fit to results, "search as I move the map"; in a form it **picks a spot** (the pin stays in the middle, the map moves under it) | venues, studios, stores |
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
| 71 | `schedule` | a day of bookings, a row per person | day, week and month; free time worked out from the bookings, overlaps flagged, time away and an unassigned row; people by days, an agenda, a timeline or a column of cards per day | dispatch boards, clinics, salons, crews |
| 72 | `upload` | one photo or document into a form field | picked or dropped, kept on the server, its link held in the form; kinds checked | a logo, a CV, a receipt |
| 73 | `locationReporter` | the device's position every few seconds while on the page | every permission state; a chip or a panel; demo coordinates for testing | drivers, couriers, field staff (the dispatch capability) |
| 74 | `fileInput` | a record's file or image field, changed in place | picked, dropped or pasted, uploaded with progress, the kind and size checked by the API against the field; a thumbnail or the file's name, replace and remove; a drop area, a button, an avatar or a growing gallery | avatars, logos, covers, receipts, listing photos |
| 75 | `richText` | a record's rich text, written in place | headings, bold and italic, lists, quotes, code and links (typed in a row, never a browser prompt); saved a moment after typing stops or with Save, the status announced, unsaved text kept from being lost; minimal, toolbar, document or bubble; an open-source editor loaded only where it is used | documents, notes, descriptions, lesson pages |
| 76 | `prose` | long text in the app's type | a record's rich text or markdown (HTML the API cleaned) or text written out (never read as HTML); a table of contents from its headings, a clamp with Read more; an article, compact or a card | articles, lessons, descriptions, policies |
| 77 | `keyValue` | structured data as names and values | a record's JSON field or any object: a table, a tree that opens and closes, or one line; nested values readable, long names wrapped | specifications, settings, readings, metadata |
| 78 | `accountSettings` | the person's name and password | tabs or one page: profile, password, email change (confirmed from the new address), two-factor with recovery codes, signed-in devices, preferences, export and deleting the account (`backend.auth`) | every app people sign in to |
| 79 | `sessions` | the person's signed-in devices | where and when each was last used, this one marked, sign out one or all others; a list or cards | account pages |
| 80 | `userAdmin` | the accounts, searchable | roles changed, accounts paused or reset, invitations, a read-only **view as** that the person's security log records; a table or cards | platform admins |
| 81 | `workspaceSwitcher` | the workspace you are in | every workspace you belong to with your role there, a new one, its settings; a menu or a rail (`backend.tenancy`) | team and SaaS apps |
| 82 | `members` | a workspace's people and roles | invitations within the plan's seats, roles changed, people removed, custom roles edited; a table or cards | team and SaaS apps |
| 83 | `comments` | a record's comments | replies, @mentions that tell only people who may read the record, edit, delete, resolve; threaded, flat or in the margin | tasks, documents, tickets, orders |
| 84 | `importWizard` | a spreadsheet into records | CSV or XLSX, columns matched by name, a dry run that names every bad row, a run in the background with progress and a report; upsert by a key | CRM contacts, products, projects, pupils |
| 85 | `commandPalette` | ⌘K search | pages of the menus, records across every entity the person may read (this workspace's only), actions, recent picks; a dialog or a spotlight | every console |
| 86 | `activityLog` | a record's history | each change field by field (before → after, only what the reader may see), each move with its note, each comment; a feed, a table or compact | records with `audit: "log"`, workflows or comments |
| 87 | `document` | paper to print | invoice, receipt, letter, certificate, label, ticket, badge or report on its sheet (A4, Letter, 80 mm, 62 mm …) with a letterhead; printing shows only the sheet; Save as PDF | invoices, receipts, certificates, labels, tickets |
| 88 | `timeTracker` | a timer on a record | one timer in the whole app on the server's clock, kept across pages and reloads, saved as an entry; today's and all time beside it; the person's week as a timesheet with Log time | agencies, freelancers, support desks |
| 89 | `rowActions` | a ⋯ menu on a record | the moves and actions open now (asked when it opens; closed ones say why), Edit, Delete asked first; a menu or inline buttons; `dataTable` has it as `rowActions` | cards, lists, queues |
| 90 | `personCard` | a name that opens a card | picture or initials, a line about them, what the page adds, a link; on hover or focus; a name or a chip | assignees, authors, hosts |
| 91 | `jobProgress` | a background job with Run | its progress read while it runs, the reason when it stops, earlier runs; a bar, a panel or a toast; in a workspace app only that workspace's records | month-end recounts, archiving, re-sending |
| 92 | `splitView` | a list and the chosen record | side by side with a handle that drags or moves with the keys, the choice in the address (shareable), the chosen row marked; over the list on a phone; panes, overlay or stacked | inboxes, ticket queues, contacts, tasks |
| 93 | `tour` | first-run coachmarks | steps that point at parts of the page, start the first time and are remembered for the person; Next, Back, Skip and arrow keys; popover, spotlight or sheet | a new workspace, a new feature, a dense screen |
| 94 | `signaturePad` | a signature drawn with a finger, pen or mouse | smoothed strokes that follow pressure, undo, clear, a typed name instead; kept as a PNG on the record; a line, a framed box or a sheet | consent forms, deliveries, contracts, timesheets |
| 95 | `sketch` | drawing on a canvas or over a photo | pen, highlighter, arrows, boxes, rings, text and pins in the theme's colours, undo and redo, kept as a picture and as editable marks; a board, over a photo or with numbered notes | defects, site photos, kids' drawings, markup |
| 96 | `colorPicker` | a colour for a record or a form | swatches from the theme, a full picker, hex and RGB, recent colours, a contrast hint; swatches, a popover or inline | brands, labels, calendars, categories |
| 97 | `codeEditor` | program code with highlighting | JavaScript, TypeScript, Python, SQL, HTML, CSS or JSON coloured from the theme, line numbers, save and run; an editor, beside its output, or inline | coding lessons, rules, templates, queries |
| 98 | `scanner` | a QR code or barcode read with the camera | the browser's reader or one loaded where it has none, camera switch, torch, a typed code always possible, recent scans; a viewfinder, a sheet or a button | check-in, stock, library loans, tickets |
| 99 | `emojiPicker` | an emoji into a text | search, categories, skin tone, the recent ones; a popover, always open, or a quick bar | messages, posts, notes |
| 100 | `reactions` | emoji reactions under a record | one per person and emoji, counts, who reacted including you, a quick row and the full picker; chips, a bar or a stack | posts, updates, comments, photos |
| 101 | `mediaPlayer` | video or audio | its own controls, speed, captions, picture in picture, full screen, a playlist, each person's place remembered and Resume, done at 95%; theatre, inline, playlist or a mini audio bar | lessons, podcasts, recitals, recordings |
| 102 | `pdfViewer` | a PDF in the page | pages drawn as they come into view, zoom, page jumps, search, download; a frame, one page at a time, or with thumbnails | contracts, letters, worksheets, reports |
| 103 | `stories` | short updates as stories | seen and unseen rings, a full-screen viewer with progress bars that pauses while held, swipes and keys, what was seen remembered; circles, cards or a strip | clubs, schools, venues, teams |
| 104 | `feed` | a social feed | posts page by page as you scroll (and Load more), likes, comment counts, a New posts pill; cards, compact or a picture grid | communities, clubs, recipes, classes |
| 105 | `qrCode` | a QR code for a link or a text | drawn in the page (never by an outside service), a full address, download, print, copy; a card, a badge or a ticket | tickets, tables, check-in, sharing |
| 106 | `barcode` | one barcode | Code 128, EAN-13, UPC or Code 39, the value under it, download and print; plain, framed or a hanging tag | products, parcels, books, assets |
| 107 | `labels` | a printable sheet of labels | a barcode or QR code per record, its name and lines, copies, a print that holds only the sheet; a sheet, a roll or shelf cards | stock, shelves, parcels, library copies |
| 108 | `plan` | a floor plan or a seat map | tables, desks or seats placed on a plan; drag, resize and turn them, or pick free ones (taken ones refused), or just look; pan and zoom; a blueprint, filled shapes, or the plan with its list | restaurants, offices, venues, classrooms |
| 109 | `whiteboard` | sticky notes on a canvas | drag, edit in place, colour, link notes into a mind map, tidy, pan and zoom; a board, a mind map or lanes | brainstorms, planning, mood boards |
| 110 | `tree` | a hierarchy that opens and closes | guide lines and chevrons, an org chart laid out as boxes, or columns like a file browser; type-ahead, search, moving a branch | org charts, folders, categories, parts |
| 111 | `bracket` | a tournament bracket | rounds with connecting lines, winners carried forward, byes, the champion; a tree, two halves meeting in the middle, or rounds as lists | leagues, cups, tournaments |
| 112 | `leaderboard` | a ranked list | places shared on ties, movement since last time, the reader's own row, scores as numbers, money, time or percent; a podium, a table or a compact list | clubs, classes, sales teams, games |
| 113 | `timer` | a stopwatch, countdown or interval timer | right even when the tab sleeps, laps, work and rest rounds or named steps, chimes and vibration if wanted, announced phases; a dial, digits or a bar | workouts, recipes, exams, sessions |
| 114 | `slotPicker` | free times to book | opening hours minus bookings (with buffers and notice), per person, in the viewer's time zone, the next free time when a day is full; a list, a week grid or chips | salons, clinics, tutors, studios |
| 115 | `availabilityGrid` | the hours people are free | paint by dragging or with the keys, kept as stretches of time; everyone's together as a heat map with the best times; paint, heat or compact | meetings, rehearsals, rotas, interviews |
| 116 | `sortableList` | a list put in order by dragging | by hand-kept rank or an order number, with the keys too, announced; grips, cards or compact with up and down | playlists, workout plans, agendas, priorities |
| 117 | `formBuilder` | a form people build | questions dragged in or added, kinds, choices, required, right answers and points for a quiz, a live preview; a canvas, a list or editor and preview side by side | surveys, quizzes, intake forms, polls |
| 118 | `formRenderer` | a built form filled in | answers kept as a record; a quiz scored by the server after it is sent; a poll with live result bars; all at once, one at a time, or as cards | surveys, quizzes, votes, check-ins |
| 119 | `recurrence` | a repeat rule | the rule in words, the next dates, skipped days; a sentence with Edit, an editor beside its dates, or a month with the repeat days | classes, rotas, maintenance, bookings |
| 120 | `tabBar` | the area's sections as tabs | icons with live counts along the bottom, as a floating dock, or down the side from md up (a bottom bar on phones); the rest and the person's own links behind a last "More" / "Me" tab | field staff, members, drivers, mobile-first areas |
| 121 | `breadcrumbs` | where this page sits | each level of the address that is a page, the last one current; chevrons, slashes, or just a link back | launcher frames, record pages, deep areas |
| 122 | `launcher` | an area's menu as a page | each section a heading over tiles, rows or big icons, each with its live count; the home of a launcher frame | back offices, school and club admin, kiosks |
| 123 | `dualSide` | two columns down the side | the menu's sections as icon tabs, the chosen section's pages beside them, the account control at the foot | big consoles with many sections |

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
| [`dataTable`](#datatable) | Rows as a table: columns of templates and status pills, a link per row and an empty state; on phones each row stacks into a card. | `lined` `cards` `rows` `grid` | 207 B / 606 B |
| [`siteFooter`](#sitefooter) | The quick default footer, from data: the brand and a line about it, columns of links and lines, the small print and the theme switch. Every app that uses it gets the same footer; an app with its own look composes its footer from the chrome blocks (brand, footerLinks, socialLinks, smallPrint, themeToggle). | `columns` `minimal` `bigBrand` | 19 B / 351 B |
| [`avatar`](#avatar) | A person or a place: their photo, or initials on a tinted disc, with an optional status badge. | `circle` `rounded` `square` | 49 B / 179 B |
| [`avatars`](#avatars) | A stack of avatars with "+N" for the rest. | `overlap` `spaced` | 63 B / 119 B |
| [`meter`](#meter) | A value against its maximum: a bar, segments or a ring, with a label and tone. | `bar` `segmented` `ring` | 86 B / 147 B |
| [`countdown`](#countdown) | Time left until a moment, live, changing tone as the deadline nears. | `text` `pill` `clock` `seconds` | 53 B / 150 B |
| [`upload`](#upload) | A photo or document, picked or dropped, kept on the server and held in the form as a link. |  | 68 B / 118 B |
| [`fileInput`](#fileinput) | A record's file or image field, changed in place: pick, drop or paste a file, watch it upload, see it (a thumbnail, its name), replace or remove it; the record keeps it at once. | `dropzone` `button` `avatar` `gallery` | 59 B / 134 B |
| [`richText`](#richtext) | A record's rich text field, written in place: headings, bold and italic, lists, quotes, code and links, saved as the person types (or with a Save button); the API cleans what it keeps. | `minimal` `toolbar` `document` `bubble` | 53 B / 172 B |
| [`prose`](#prose) | Long text in the app's type: a record's rich text or markdown (clean HTML from the API) or text written out, with an optional table of contents and a clamp with Read more. | `article` `compact` `card` | 54 B / 101 B |
| [`keyValue`](#keyvalue) | Structured data as names and values: a record's JSON field or any object, as a table, a tree that opens and closes, or one line. | `table` `tree` `inline` | 58 B / 85 B |
| [`locationReporter`](#locationreporter) | While it is on the page, the device says where it is every few seconds (the dispatch capability's provider), with every permission state. | `chip` `panel` | 25 B / 89 B |
| [`rating`](#rating) | Stars that show a score (half stars, the count) or take one (hover preview, words per star). | `stars` `compact` `badge` | 51 B / 102 B |
| [`tabs`](#tabs) | Sections behind tabs: underlined, pills or a segmented control, with counts and URL sync. | `underline` `pills` `segmented` `vertical` | 116 B / 194 B |
| [`dialog`](#dialog) | A modal, side sheet, bottom sheet or full-screen panel opened by the app's own trigger. | `modal` `sheet` `bottom` `fullscreen` | 95 B / 168 B |
| [`accordion`](#accordion) | Questions that open to their answers: one at a time or several, plain, separated or as cards. | `plain` `separated` `card` `split` | 99 B / 137 B |
| [`steps`](#steps) | Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list. `checklist` is what is left to set up (onboarding, a lesson's tasks): each item done from the data (`done`: a yes/no, a count above 0), a link to do it and a hint, the progress, and once all are done a Put away the person's account remembers. | `numbered` `dots` `bar` `vertical` `checklist` | 14 B / 159 B |
| [`pagination`](#pagination) | Pages of a list, kept in the URL: numbered with gaps, or previous / next with a count. | `numbered` `simple` | 77 B / 138 B |
| [`counter`](#counter) | Steppers for counts that share a cap: adults, children, infants, pets; rows or a popover with a summary. | `rows` `compact` `popover` | 68 B / 337 B |
| [`combobox`](#combobox) | A text input with suggestions: fixed options or distinct values from data, with recent searches. | `input` `pill` `inline` | 80 B / 186 B |
| [`range`](#range) | A two-handle slider for a min and max, with a histogram of the data: typed inputs that stay in sync (inputs), or the values riding on the handles (slider). | `inputs` `slider` | 68 B / 178 B |
| [`toggle`](#toggle) | Save, follow or favourite a row: adds or removes the viewer's link to it, instantly, with undo and a sign-in gate. | `heart` `bookmark` `star` `pill` | 71 B / 134 B |
| [`calendar`](#calendar) | Dates in five looks (a grid of months, a strip of day chips, a side panel beside the months, an agenda of days, a whole year): a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host's editable calendar; days can carry the rows that fall on them and be shaded by how busy or dear they are. | `grid` `strip` `split` `agenda` `year` | 35 B / 131 B |
| [`rail`](#rail) | A horizontal row of the app's own cards or chips: snap scrolling, arrows, dots, a "see all" link. | `cards` `chips` `peek` | 27 B / 110 B |
| [`gallery`](#gallery) | Photos as a mosaic, a swipeable carousel or a grid, opening a full-screen viewer and a tour by room. | `mosaic` `carousel` `grid` `single` `tour` | 48 B / 144 B |
| [`schedule`](#schedule) | A full-page calendar of bookings and of who is free, in four looks (people by days with day, week and month views; an agenda grouped by day; a timeline with time running across the week; a column of booking cards per day): free time worked out from the bookings, overlaps flagged, and time away. With `move` (or `moveRun`), whoever may change the bookings drags one to another time or another person's row, or its right edge to change when it ends, in the grid's day view and in the timeline (the week, month, agenda and cards views open a day or a booking on a click): it snaps to `snap` minutes, shows where it lands and the new time while it is held, is refused here outside the working hours or on another booking or time away of that row, and goes back with the server's reason when the server refuses it. | `grid` `agenda` `timeline` `cards` | 66 B / 557 B |
| [`map`](#map) | Places on a real map in five looks (the map alone, a list beside it, a strip of cards under it, a list with a small map, a full map with a floating panel): price or dot pins coloured by kind, a card for the chosen one, clustering, zoom, search this area, near me with distances, a heat layer, full screen, tiles toned to the app; and drawing a zone (`draw: "area"`, saved on a record's `area` field or a form input) over other rows' zones (`areas`). | `frame` `split` `stacked` `inset` `full` | 81 B / 401 B |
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
| [`navLinks`](#navlinks) | A row or list of links — written here, or a frontend.menus key (by role, with live badges) — marking the current page. A header row holds up to 7 links on one line (the rest fold into "More"); a menu with more is a side menu (`list`). Hidden on phones unless it scrolls or shows: a mobileNav holds them there. | `plain` `underline` `pill` `list` `tabs` | 64 B / 105 B |
| [`accountMenu`](#accountmenu) | The account control (frontend.navbar.account): signed in, your role's links and sign out behind a trigger the app chooses — a face, a pill, a name, words, an icon or a button — in a dropdown or a side sheet; signed out, a menu, inline links, one button or nothing. | `face` `pill` `name` `text` `icon` `button` | 20 B / 147 B |
| [`themeToggle`](#themetoggle) | The light / dark switch: an icon, a switch, words, or a Light | Dark pair. | `icon` `switch` `text` `segmented` | 20 B / 42 B |
| [`mobileNav`](#mobilenav) | A menu button opening a sheet (or the whole screen) with the brand, the header's links, actions, the account's links and sign out, notes and the theme — on phones, up to tablets, or always. | `sheet` `full` | 18 B / 153 B |
| [`bell`](#bell) | The notifications bell (frontend.navbar.notifications): the unread count and the latest few, for people signed in. | `icon` | 13 B / 45 B |
| [`chat`](#chat) | Conversations between people (`backend.chat`): the signed-in person's inbox, or one record's conversation (`record`: its people, and staff who may see it). Newest messages first with older ones as you scroll up; sent at once and kept once however often they are retried; replies, edits for 15 minutes, removal, reactions, "seen by", who is typing, files with progress; a direct conversation or a group started from the people the app lets you reach; new messages arrive live, and someone away gets a notification. With `calls` on, a voice or video call for up to four people, with screen sharing, starts from the header, and an incoming call rings on any page. `split` lists the conversations beside the open one; `stacked` is one column with a way back; `rail` is a rail of faces, the conversation, and a column with its people and files; `dock` is a button in the corner with the unread count that opens a panel. `messages` sets bubbles, lines (a name and the words, all to one side) or cards. | `split` `stacked` `rail` `dock` | 13 B / 88 B |
| [`board`](#board) | Records as cards in columns, one per workflow state (or per value of an enum field, `by`). Drag a card, move it with the keyboard, or use its "Move to…" menu: a move between columns runs the transition that goes there (a note or input asked for first when it needs one); a refused one goes back and says why, and columns a card can't reach are dimmed while it is held. Within a column cards keep the entity's hand-made order (`ui.rank`). Columns load their own cards with "show more", counts come from one summary, limits per column warn, and the board follows changes made elsewhere. `columns` sets the columns side by side; `lanes` gives each column a row with its cards running across; `swimlanes` crosses columns with lanes (`lanes` names the field: an owner, a priority) and a card moves both ways; `list` folds each column into a section of compact rows. | `columns` `lanes` `swimlanes` `list` | 41 B / 328 B |
| [`gantt`](#gantt) | Records with a start and an end as bars on a time axis, with the links between them (`links`: an entity whose two relations say which record waits on which). Arrows run from what a record waits on to the record, red when it starts before that ends; the critical path (the longest chain of waiting) lights on demand. Whoever may change the dates drags a bar to move it or its ends to change them (saved at once, refused ones put back), and the keyboard nudges a day at a time. The window loads what overlaps it, so work that began earlier still shows; zoom by days, weeks, months or quarters; a line marks today. `table` sets a grid of columns beside the bars; `lanes` packs bars into one row per group (a person, a room) with names inside; `roadmap` is bands per group with each group's span rolled up as a bracket, slim pills named beside them and milestones as diamonds. | `table` `lanes` `roadmap` | 74 B / 277 B |
| [`attachments`](#attachments) | The files on a record (the entity says `attachments`), or, inside a create form, the files that will become the new record's (`name` carries them; the form's procedure ends with an `attach` step). Drop, browse or paste; each file sends with its own progress, three at a time, checked first against the record's rules (kinds, size, how many) and again by the API, which reads what a file is from its bytes. Download, remove (whoever added it, or who may change the record), pictures open large. `list` is a table of files with who added them; `grid` is thumbnail tiles with a viewer; `dropzone` is a large drop area with the limits, files as chips; `inline` is a paperclip and chips, for a composer or a narrow column. | `list` `grid` `dropzone` `inline` | 42 B / 102 B |
| [`comments`](#comments) | The discussion on a record (the entity says `comments`): whoever may open it reads, the roles the spec names write. Replies under the comment they answer; an author edits a comment for a while and removes it (a manager of the record can too); a thread can be resolved. `@` offers the people who may read the record, and a mention tells them, and only them. New comments arrive as they are written. `threaded` indents replies on a spine; `flat` is one column, oldest first; `margin` is a compact side panel with resolved threads folded away. | `threaded` `flat` `margin` | 39 B / 76 B |
| [`importWizard`](#importwizard) | Records brought in from a spreadsheet (the entity says `import`): choose a CSV or XLSX file; each column matched to a field (guessed by name, changed by hand, or left out); a dry run checks every row and lists what is wrong where; the import runs in the background through every rule, its progress shown, then a report. With a key field, a row whose key exists changes that record instead of adding one. `steps` walks through it with a stepper; `panel` keeps it in one card. | `steps` `panel` | 40 B / 76 B |
| [`commandPalette`](#commandpalette) | ⌘K (Ctrl+K) from anywhere on the page, or its button: go to a page of the menus the person may see, open a record found by searching every entity they may read (in a workspace app, only this workspace's), or do a few things (light and dark, sign out); the last records opened come first. `dialog` is a centred palette; `spotlight` sits high and wide. The button looks like a search box and says its shortcut. | `dialog` `spotlight` | 23 B / 69 B |
| [`activityLog`](#activitylog) | Everything that happened to a record, newest first: each change with what it changed (field by field, before → after, only the fields the reader may see; the entity has `"audit": "log"`), each workflow move with its note, and each comment (when the entity has them). Who did it and when. `feed` is a timeline on a spine; `table` is rows of when, who, what; `compact` is one line each, for a side panel. | `feed` `table` `compact` | 42 B / 97 B |
| [`timeTracker`](#timetracker) | Time spent, kept as records of an entity with a date and a number of minutes (a time entry). `bar` and `card` time one record (a task): Start, the clock running on the server's time (one timer at a time in the whole app, still running after a reload or on another page), a note, Stop saves the entry; today's and all of the reader's time on it beside. `timesheet` is the reader's week: a row per record, a column per day, totals each way, the week before and after, and Log time for an entry typed in. The entity's own rules apply (at least a minute, who may log). | `bar` `card` `timesheet` | 63 B / 81 B |
| [`rowActions`](#rowactions) | What can be done to one record, where it is shown (a card, a list item; a dataTable has it as `rowActions`): the moves and actions open to the reader right now, asked of the server when the menu opens (a closed one says why), and Edit (the record's form) and Delete (asked first; to the trash when the entity keeps one) when listed. `menu` is a ⋯ button; `inline` shows the first actions as small buttons and the rest behind ⋯. | `menu` `inline` | 33 B / 88 B |
| [`personCard`](#personcard) | A person named on a record (an assignee, an author, a host) whose card opens when the pointer rests on the name or it takes the focus: picture or initials, name, a line about them, what the page puts in it (children: facts, counts) and a link to more. `name` is the name in a line of text; `chip` is a small avatar and the name. Never an email or phone the page didn't put there. | `name` `chip` | 50 B / 175 B |
| [`jobProgress`](#jobprogress) | A background job of the app (a workflow of `kind: "job"`: work too long for one request) started from the page and followed while it runs: Run, then its progress (done of total) from the server until it is done or says why it stopped; what it changed shows when it ends. In a workspace app it works only on that workspace's records. `bar` is the button and a bar on one line; `panel` a card with the last runs; `toast` runs it with its progress in a notice that stays while the person carries on. | `bar` `panel` `toast` | 37 B / 111 B |
| [`splitView`](#splitview) | A list and the record chosen from it, side by side (mail, tickets, contacts, tasks). The choice lives in the address (`?task=<id>`): the list's links set it (`to: { page, query: { task: "$t.id" } }`), a page load reads it (`by: { id: "$query.task" }`, nothing when it is absent), Back and Escape clear it, and the address can be shared. Its two children are the list, then the chosen record. `panes`: side by side with a handle that drags or moves with the arrow keys, the record over the list on a phone; `overlay`: the record slides over the list from the side; `stacked`: the record above the list. | `panes` `overlay` `stacked` | 271 B / 333 B |
| [`tour`](#tour) | First-run coachmarks: each step points at a part of the page (`target`, a CSS selector such as an element's `#id`) and says what it is for; Next, Back, Skip, and the arrow keys. It starts by itself the first time someone opens the page (or only from its Take the tour button), and once finished or skipped it stays away, remembered for that person. A step whose part isn't there is passed by. `popover` is a card beside the part with a ring round it; `spotlight` dims the rest; `sheet` keeps the card at the bottom of the screen. | `popover` `spotlight` `sheet` | 93 B / 183 B |
| [`document`](#document) | Paper the browser prints or saves as a PDF: an invoice, a receipt, a letter, a certificate, a label, a ticket, a badge or a report. Its words and rows are the page's own markup (children); the element gives them the sheet (A4, Letter, an 80 mm till roll, a 62 mm label …), the margins, a letterhead with the app's brand and the look of that kind of paper, and a Print button. Printing shows the sheet alone, at its size, breaking between rows, never through one. | `invoice` `receipt` `letter` `certificate` `label` `ticket` `badge` `report` | 99 B / 178 B |
| [`notificationCenter`](#notificationcenter) | The signed-in person's notifications as a page or panel: unread and all, category chips with counts, older ones by cursor, mark read or unread, mark all read, remove with undo, new ones arriving live (and an optional toast). A notification opens its `link` (a path, or a page id filled with its record). `list` groups rows by day; `feed` is a timeline (times in their own column, a dot on a spine, each entry a card with who did it); `cards` is a grid of tiles with a tone stripe per category; `split` reads the chosen one beside the list. Categories come from `notify.kind` in the workflows. | `list` `feed` `cards` `split` | 27 B / 263 B |
| [`accountSettings`](#accountsettings) | The signed-in person's own account (needs `backend.auth`): profile and email (a new address is confirmed from its own inbox), password (other devices signed out), two-factor sign-in (set up with an authenticator app, recovery codes shown once, required for some roles), signed-in devices, appearance and time zone, the security log, and their data (download it, close the account). `tabs` puts the sections behind a list of tabs (down the side on a wide screen); `stacked` shows them as one page of panels. | `tabs` `stacked` | 24 B / 95 B |
| [`sessions`](#sessions) | The devices signed in to the person's account (needs `backend.auth`): browser and system, address, when it was last active, this device marked; sign one out, or every other at once. `list` is rows on one surface; `cards` a grid of device tiles. | `list` `cards` | 17 B / 35 B |
| [`userAdmin`](#useradmin) | The admin's account list (needs `backend.auth`; for the roles in `auth.admin`): search, filter by role and status, invite someone (an emailed link to choose a password), change a role (it counts on their next request), deactivate or reactivate, send a reset link, sign them out everywhere, view the app as them (read only, recorded), and each account's security log. `table` is rows; `cards` a grid of people. | `table` `cards` | 18 B / 36 B |
| [`workspaceSwitcher`](#workspaceswitcher) | Which workspace the session works in (needs `backend.tenancy`), and the way to another or a new one: every page reads again, in the role held there. `menu` is a button showing the workspace and role that opens the list; `rail` a column of workspace tiles (the active one ringed) for a side bar. | `menu` `rail` | 26 B / 66 B |
| [`members`](#members) | The active workspace's people (needs `backend.tenancy`): its plan's seats, inviting by email in a role, invitations waiting (withdraw), each member's role (managers change it; only an owner makes or unmakes an owner; a workspace always keeps one), removing someone or leaving; owners also define the workspace's own roles (a built-in role less some abilities). `table` is rows; `cards` a grid of people. | `table` `cards` | 16 B / 34 B |
| [`headerBar`](#headerbar) | The header landmark that knows the scroll: sticky, static, over the first section (clear until scrolled), or hiding while scrolling down. Its data-state is top, scrolled or hidden. | `sticky` `static` `overlay` `autoHide` | 46 B / 237 B |
| [`sideBar`](#sidebar) | Side navigation that can't be drawn wrong: beside the page in its flow (the page and footer are never under it, nothing is offset), sticky at full height from md up, hidden on phones (a mobileNav carries its links there). `rail` shows icons with their names as tooltips and opens with a button; `toggle` starts open and folds to icons with the same button; `open` stays open. It always stays beside the page, never over it, and the choice is remembered on the device. While collapsed, the blocks inside hide their words instead of being cut off. A chrome's top-level sideBar is placed by the compiler. | `open` `rail` `toggle` | 100 B / 288 B |
| [`footerLinks`](#footerlinks) | Columns of links and lines (default frontend.footer.columns): titled columns, one row, or a stacked list. | `columns` `inline` `list` | 20 B / 166 B |
| [`socialLinks`](#sociallinks) | The social links (frontend.footer.social): icons, icons with names, or names. | `icons` `plain` `text` | 20 B / 37 B |
| [`smallPrint`](#smallprint) | The small print: © year and brand, the note (frontend.footer.note) and the payment marks (frontend.footer.payments). | `inline` `stacked` | 19 B / 75 B |
| [`signaturePad`](#signaturepad) | A signature drawn with a finger, mouse or pen (smooth, pressure-aware strokes; undo, clear, or type the name instead) and kept on a record's signature field as a trimmed PNG in the theme's ink; afterwards it shows signed, with when, and Sign again. | `box` `line` `sheet` | 64 B / 184 B |
| [`sketch`](#sketch) | Freehand drawing on a blank board, or marks over a record's photo: pen, highlighter, arrow, rectangle, ellipse, text, eraser (and numbered pins with notes), in the theme's colours, with undo/redo; saved as a flattened PNG on an image field and, with `layer`, as editable shapes in a json field. | `canvas` `annotate` `markup` | 53 B / 177 B |
| [`colorPicker`](#colorpicker) | A colour for a record's color field (saved in place) or a form's input: the theme's own colours (or `presets`) as swatches, a full picker with hex and RGB, recent colours, and a contrast hint saying whether white or black text reads on it. | `swatches` `popover` `inline` | 58 B / 170 B |
| [`codeEditor`](#codeeditor) | A record's program code written in place with syntax highlighting in the app's colours (JavaScript, TypeScript, Python, SQL, HTML, CSS, JSON), line numbers, line and column, saved as you type or with Save; with `run`, a Run button and an output pane. | `editor` `split` `inline` | 83 B / 202 B |
| [`scanner`](#scanner) | Reads a QR code or barcode with the device's camera (the browser's own reader, or a WebAssembly one): every permission state, switching cameras, a torch, a viewfinder with a scanning line, a silent success flash, recent scans, and typing the code is always there. A read fills a form's input, opens a page with the code, or runs an action. | `viewfinder` `sheet` `button` | 31 B / 167 B |
| [`emojiPicker`](#emojipicker) | Picks an emoji into a form's text (at the caret, or in place of a one-emoji field): search, categories, skin tones, recent picks, quick emoji, in the app's look. | `popover` `inline` `bar` | 35 B / 151 B |
| [`reactions`](#reactions) | Emoji reactions under a record (a post, a comment, an update): counts, mine highlighted, a tap adds or takes back at once (put back if refused), quick emoji and the full picker, and screen reader words like "3 people reacted with ❤️, including you". | `chips` `bar` `stack` | 48 B / 126 B |
| [`mediaPlayer`](#mediaplayer) | Plays a video or a sound in the page with a full control bar of the kit's: play, a seek bar showing what has loaded and the time under the pointer, the time, volume and mute, speed 0.5–2×, captions (when given), picture in picture and full screen. It plays a record's video or audio field (a list of them is a playlist), a `value`, or the rows of a `source` (`media` names their field). Each person's place is remembered, so coming back offers "Resume from 3:12"; at 95% a track counts as finished and `onComplete` runs (a "lesson watched" action). Loading and "can't be played" states, the keys of common players. `theatre` is wide with the controls over the picture; `inline` is a card with the controls under the picture and the title and description below; `playlist` sets the player beside a list of tracks (the one playing marked, the next one starting by itself); `mini` is a compact bar for a podcast or a voice note (a round play button and a waveform). | `theatre` `inline` `playlist` `mini` | 60 B / 255 B |
| [`pdfViewer`](#pdfviewer) | A PDF read in the page (a record's pdf or file field, or a `value` URL), drawn page by page in the browser by PDF.js — only the pages near the view are drawn. Go to a page, zoom (fit the width, fit the page, or a percentage), search its words (highlighted on the page), download it or open it in a new tab; a password is asked for when it has one. Skeleton pages while it opens, and a clear message with the download when it can't be opened. `frame` is one scrolling column of pages in a bordered frame with a toolbar; `pages` shows one page at a time like a reader, with large previous / next buttons and a page counter; `thumbnails` sets a rail of small pages beside the pages. | `frame` `pages` `thumbnails` | 63 B / 126 B |
| [`stories`](#stories) | Short updates told in pictures, as in Instagram: the rows of a `source` (a picture, a caption, a time), grouped by person or topic (`group`), each group ringed while it has stories this person hasn't seen. Opening one fills the screen: a bar per story fills as it plays (5 seconds each), then the next, and the next group after the last; tap or press → / ← to move, hold or hover the caption to pause, swipe down or Escape to close. Seen stories are remembered per person. `circles` is round faces in a scrolling row; `cards` is tall rounded cards with each group's picture; `strip` is one wide banner with the newest story and dots for the next few. | `circles` `cards` `strip` | 82 B / 287 B |
| [`feed`](#feed) | Posts as a social feed that keeps going: the rows of a `source` arrive page by page through the list API's cursor (never repeating a post as the feed grows), the next page loading as the end comes into view or with "Load more". Each post shows its author and face, how long ago, its words (long ones fold), its pictures, a like button with the count (one per person; double-tap a picture to like) and a link to its comments; posts made while the feed is open wait behind a "New posts" pill. Empty, error and end states. `cards` is a card per post with full-width pictures; `compact` is a dense list with a small picture on the right; `media` is an image-first grid whose words come up on hover or focus. | `cards` `compact` `media` | 76 B / 323 B |
| [`qrCode`](#qrcode) | A QR code drawn in the page (never by an outside service) for a page of the app — `to`, made a full address so a phone can open it — or for any text (`value`); coloured by the theme, downloadable as SVG or PNG, printable alone with its caption, its link copyable. `card` frames the code with its title, caption and actions; `badge` is a small code beside its words, for a line or a sidebar; `ticket` is a tear-off ticket: the title and details on the stub, a dashed tear line, the code on the other side. | `card` `badge` `ticket` | 72 B / 298 B |
| [`barcode`](#barcode) | One barcode (CODE128 by default, EAN-13, UPC-A or CODE39) for a value or a record's field, drawn in the page in the theme's colours, with its digits; a value the format can't hold says so. Downloadable and printable. `plain` is the bars and a caption; `framed` is a card with its label and actions; `tag` is a hanging price tag, punched at the top, with a large price. | `plain` `framed` `tag` | 44 B / 197 B |
| [`labels`](#labels) | A printable sheet of labels from the rows of a `source`: each with a barcode or a QR code of a field (`code`), a title, a few lines and a price, at Avery-like sizes (small 38 × 21 mm, medium 63.5 × 38 mm, shipping 99 × 139 mm), several copies each if asked. Print shows the labels alone, on the right paper, nothing of the app around them. `sheet` is a grid of labels like a label sheet (`per` across); `roll` is one label after another, as a label printer's roll (each prints on its own label); `cards` is shelf-edge cards with a large price. | `sheet` `roll` `cards` | 78 B / 239 B |
| [`plan`](#plan) | Things placed on a layout — tables on a floor, desks in an office, seats in a hall, rooms on a storey — drawn to scale from rows that keep their own place (`x`, `y`, and optionally `w`, `h`, `shape`, `rotation`). `edit` moves them by dragging (snapped to a grid) or the keyboard, resizes them by their handles, turns them, deletes them and adds new ones from a palette, each change saved on the row at once; `pick` chooses one or several (taken ones refused and said so; in a form the id(s) go into an `input`); `view` shows details on hover or focus and opens each one's page. Pan, pinch and zoom, fit to view, sections (`group`) shown one at a time, a minimap and a floor-plan picture under it all. `blueprint` is a drawing board with grid lines and outlined shapes; `filled` soft shapes on a plain canvas with the legend above; `list` the plan with a list of the same items beside it (under it on a phone). | `blueprint` `filled` `list` | 61 B / 286 B |
| [`whiteboard`](#whiteboard) | A free canvas of notes, each a row keeping its place (`x`, `y`), its words (`text`, written in place), its colour (a theme tone) and, for a mind map, the note it hangs from (`link`): drag notes or move them with the keys, double-click (or N) to add one, a colour menu, link and unlink, add a linked note, delete with undo, pan, pinch and zoom, fit to view — every change saved on the row at once and put back if refused. `board` is dotted paper with square sticky notes; `mindmap` rounded nodes joined left to right by curves, with "Tidy" laying the tree out from its roots; `columns` the notes in lanes by `group` (an outline that reads well on a phone and to a screen reader), dragged between lanes. | `board` `mindmap` `columns` | 60 B / 175 B |
| [`tree`](#tree) | Records in a hierarchy (a relation to the same entity: a manager, a parent folder, a parent category) that open and close: an indented outline with guide lines like a file tree, an org chart of boxes joined top-down (laid out by dagre, panned and zoomed, subtrees folded), or Finder-like columns, one per level along the chosen path. Child counts, a search that keeps the matches and the path to them, and, when `move` is on and the viewer may edit, re-parenting by dragging or with the keyboard (saved at once, refused moves put back). | `outline` `org` `folders` | 61 B / 259 B |
| [`bracket`](#bracket) | A knock-out tournament from its match rows: rounds as columns joined by elbow lines (or two halves meeting at the final, or stacked round sections on a phone), winners marked, the round being played lit, byes, matches with no row yet filled from the winners that feed them, zoom and scroll, and the arrow keys following the lines. | `tree` `mirrored` `list` | 169 B / 349 B |
| [`leaderboard`](#leaderboard) | People or teams ranked by a score: ties share a place, arrows show who moved since last time, the signed-in person's row is marked (and kept under the list when they are below the cut), scores read as numbers, money, durations or percents; on a podium with medals, as a ranked table, or as a narrow list with bars. | `podium` `table` `compact` | 94 B / 310 B |
| [`timer`](#timer) | A timer on the page: a stopwatch with laps, a countdown, or intervals (rounds of work and rest, or named steps of a workout or a recipe) with skip; worked out from the clock so a sleeping phone stays right, phase changes announced, a phone buzzed and a soft chime when sound is on; as a ring, big digits with laps, or a slim segmented bar; when it ends it can run an action ("log a session"). | `dial` `digits` `bar` | 47 B / 284 B |
| [`slotPicker`](#slotpicker) | The free times someone can book, to click and take: opening hours (per weekday, or availability rows) minus the bookings already made (with a buffer), in slots of a set or a chosen service's length; past slots and those inside the notice are left out, and a day with none says when the next free time is. For one person or room, or anyone free (chips, or columns per person in the grid). A pick fills the form's datetime input, runs an action with it (after a confirm bar), or opens a page with it in the address. Shown in the viewer's time zone. | `list` `grid` `chips` | 146 B / 553 B |
| [`availabilityGrid`](#availabilitygrid) | When people are free, painted on a grid of days by hours (when2meet-style): drag across the times you are free (a rectangle), click or press Space to flip one; what is painted shows at once and is kept a moment later as whole stretches (rows made, changed or removed to match, with anything outside the grid left as it was; refused saves go back with the reason). `mode: group` lays everyone's times over each other as a heat map with counts, names who is and isn't free on the time under the pointer or focus, and marks and lists the best times. | `paint` `heat` `compact` | 112 B / 341 B |
| [`sortableList`](#sortablelist) | Records in a hand-made order, changed by dragging (a long press on a phone) or with the keyboard: kept as the entity's own order when it has one (`ui.rank`, one row moved between its neighbours), else renumbered in an int `order` field. A move shows at once and goes back, with the server's reason, when refused; every pick-up, move and drop is announced ("Moved Squats to position 2 of 6"). | `handles` `cards` `compact` | 71 B / 294 B |
| [`formBuilder`](#formbuilder) | A form built by hand and kept in a record's `form` field: question types from a palette (click one, or drag it in), each question's words, help, whether it must be answered and its options changed in place, questions duplicated, deleted (with Undo) and put in order by dragging or the keyboard, a right answer and points per question for a quiz, and a preview of the form as people fill it in. Saved a moment after each change (or with Save); the API checks the shape. | `canvas` `list` `split` | 59 B / 123 B |
| [`formRenderer`](#formrenderer) | A built form (a record's `form` field) filled in and kept as a new row of another entity (its json `answers`, and its link to the form's record). `form`: checks what must be answered, sends and thanks. `quiz`: sends, then shows the score (the server's, when the row it returns has `score`; else worked out on the device and labelled a preview) and which answers were right, never the answers before. `poll`: one choice question whose results show as bars with counts and percentages, kept fresh every few seconds, the person's own vote marked. | `stacked` `steps` `cards` | 128 B / 215 B |
| [`recurrence`](#recurrence) | A record's repeat rule (a `recurrence` field) as a sentence ("Every week on Mon and Wed, until 30 Jun 2026") with the next dates it falls on, worked out from the rule (daily, weekly on chosen days, monthly, yearly; every N; until a day or for N times; skipped days left out), and changed in place with the kit's repeat editor and Save. `sentence` is the line with an Edit link that opens the editor under it; `panel` keeps the editor open beside a list of the next dates; `calendar` marks the repeat days on a month, where a marked day can be skipped or put back, with the editor below. | `sentence` `panel` `calendar` | 60 B / 139 B |
| [`tabBar`](#tabbar) | The area's sections as tabs with icons and live counts: a bar along the bottom of every screen (`bottom`), a floating dock (`floating`), or a column of icon tabs down the side from md up that is a bottom bar on phones (`side`). The first few sit on the bar; the rest, and the person's own links and sign out, open in a sheet from a last "More" / "Me" tab. Placed by the compiler at the top level of a chrome's header; the page is padded so nothing hides under it. | `bottom` `floating` `side` | 36 B / 97 B |
| [`breadcrumbs`](#breadcrumbs) | Where this page sits, from the address: the area's home, then each level that is a page of the app, the last one this page (marked current). `back` shows only a link to the level above. The way around in a frame with no lasting menu (a launcher home), and above a record in any frame. | `chevron` `slash` `back` | 20 B / 75 B |
| [`launcher`](#launcher) | An area's menu as a page: each section a heading over its pages as tiles (`tiles`), rows (`list`) or big icons (`icons`), each with its live count of what waits there. The home of a launcher frame (no lasting menu: people start here and come back with the breadcrumbs), or a section index. | `tiles` `list` `icons` | 17 B / 74 B |
| [`dualSide`](#dualside) | Two columns down the side from md up: the menu's sections as icon tabs, and the chosen section's pages beside them under its heading (the section of the current page is chosen on arrival). Its children sit at the foot of the icon column (the account control, the bell, the theme). Placed by the compiler like a sideBar; on phones a mobileNav or a tabBar carries the menu. | `panel` `compact` | 89 B / 190 B |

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

**Parts** (`data-el="field"`, each with `data-part`): `root`, `label`, `optional`, `control`, `hint`, `fieldError`, `option`, `grid`, `draft`, `error`, `back`, `submit`.

**Accessibility:** a label for every control; hints are its description; a required input is aria-required; pills are a radiogroup.

**Keyboard:**

- Tab moves between fields
- Arrow keys move between pills
- Enter submits

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.field.optional`: "optional"
- `el.field.draftRestored`: "We kept what you typed last time."
- `el.field.draftDiscard`: "Start over"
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
| `items[].raw` | value |  | the value itself |
| `items[].field` | string |  | Entity.field whose kind draws it |
| `items[].row` | value |  | the record it is on |
| `items[].edit` | string |  | Entity.field changed in place |
| `edit` | boolean |  | change the record's fields in place, for whoever may change the record (each saved on its own) |
| `variant` | `list` · `tiles` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "item": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="facts"`, each with `data-part`): `root`, `item`, `icon`, `label`, `value`, `hint`, `edit`.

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

**Professional** (606 bytes):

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
      "value": "{$r.guestName}",
      "sort": "guestName"
    },
    {
      "label": "Dates",
      "value": "{date:$r.checkIn} – {date:$r.checkOut}",
      "hide": "sm",
      "sort": "checkIn"
    },
    {
      "label": "Total",
      "value": "{money:$r.totalCents}",
      "align": "end",
      "total": "sum:totalCents"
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
  "search": true,
  "filters": [
    "state"
  ],
  "views": true,
  "export": true,
  "select": true,
  "bulk": [
    {
      "label": "Confirm",
      "transition": "confirm"
    }
  ],
  "pageSize": 25,
  "caption": "Reservations"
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
| `columns[].sort` | string |  | pro: the field this column sorts the rows by (its heading becomes a button) |
| `columns[].total` | string |  | pro: a total under the column over every row the filters keep: "sum:<field>" or "count" |
| `columns[].edit` | string |  | pro: a field changed in place in this column (a choice, yes/no, text, a number, a day) |
| `to` | row link |  | the page a row opens |
| `zebra` | boolean |  | shade every other row (lined and grid) |
| `empty` | template text |  | the line when there are no rows |
| `caption` | template text |  | what the table holds (read out, and the heading of the phone layout) |
| `search` | boolean |  | pro: a search box over the entity's search fields |
| `filters` | strings |  | pro: choice or yes/no fields (or "state") to filter by, each a menu |
| `views` | boolean |  | pro: saved views (filters, search and order kept under a name, shared with the team or not) |
| `export` | boolean |  | pro: download the rows the filters keep as CSV (what the reader may see) |
| `select` | boolean |  | pro: rows can be chosen (a box on each, and one for the page) |
| `bulk` | list of objects |  | pro: what the chosen rows can have done at once (each row answers for itself) |
| `bulk[].label` | template text | yes | the button |
| `bulk[].field` | string |  | set this field … |
| `bulk[].value` | string |  | … to this value |
| `bulk[].transition` | string |  | a workflow move |
| `bulk[].delete` | boolean |  | remove them |
| `bulk[].tone` | `danger` |  | red for a destructive one |
| `pageSize` | number |  | pro: pages of this many rows, with a pager |
| `rowActions` | `moves` · `edit` · `delete` |  | pro: a ⋯ menu on each row with the moves and actions open to the reader now, plus "edit" and/or "delete" when listed |
| `variant` | `lined` · `cards` · `rows` · `grid` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "frame": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="dataTable"`, each with `data-part`): `root`, `frame`, `table`, `head`, `row`, `cell`, `empty`, `card`, `number`, `toolbar`, `bulk`, `totals`, `pager`, `body`, `loading`, `actions`.

**Accessibility:** a table with a caption and column headers (a sorted column's header says which way); a row link is the first cell's link, stretched over the row; each row's box names its row; the chosen rows' actions are a labelled region whose count is announced; pages are a navigation landmark.

**Keyboard:**

- Tab moves between the toolbar, the row boxes, the cells changed in place and the row links
- Space chooses a row; Enter saves a value changed in place, Escape puts it back
- A sortable heading is a button: Enter sorts, again reverses

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.table.empty`: "Nothing here yet"
- `el.table.noMatch`: "Nothing matches: try other words or fewer filters"
- `el.table.state`: "Status"
- `el.table.search`: "Search {things}"
- `el.table.anyOf`: "Any {what}"
- `el.table.views`: "Views"
- `el.table.noViews`: "No saved views yet."
- `el.table.shared`: "shared"
- `el.table.removeView`: "Remove the view {name}"
- `el.table.saveView`: "Save this view…"
- `el.table.viewName`: "Name of the view"
- `el.table.shareView`: "Share with the team"
- `el.table.save`: "Save"
- `el.table.viewSaved`: "View saved"
- `el.table.export`: "Export"
- `el.table.bulkLabel`: "Chosen rows"
- `el.table.chosen`: one "{n} chosen" · other "{n} chosen"
- `el.table.bulkDone`: one "Done for {n} row" · other "Done for {n} rows"
- `el.table.bulkSome`: "{done} done, {failed} refused: {why}"
- `el.table.clear`: "Clear"
- `el.table.chooseRow`: "Choose {row}"
- `el.table.chooseAll`: "Choose every row on this page"
- `el.table.pages`: "Pages"
- `el.table.showing`: "{from}–{to} of {total}"
- `el.table.total`: "Total"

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

### `fileInput`

A record's file or image field, changed in place: pick, drop or paste a file, watch it upload, see it (a thumbnail, its name), replace or remove it; the record keeps it at once.

Drawn by `runtime/web/el-fileinput.tsx` (`ElFileInput`). Best in: avatars, logos, covers, receipts, CVs, signed forms, listing photos.

**Simple** (59 bytes of manifest):

```json
{
  "el": "fileInput",
  "record": "$page.member",
  "field": "avatar"
}
```

**Professional** (134 bytes):

```json
{
  "el": "fileInput",
  "record": "$page.listing",
  "field": "photos",
  "variant": "gallery",
  "label": "Photos",
  "hint": "Up to 20 images, 10 MB each"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose field it is |
| `field` | string | yes | its file field: "image", "file", "signature" or a list of them ("image[]") |
| `label` | template text |  | the label above it (default: the field's) |
| `hint` | template text |  | a line of help under it |
| `readOnly` | boolean |  | shows the file without changing it |
| `crop` | number |  | pictures are cropped before they are kept, in a frame this wide for its height (1 square, 1.5 landscape, 0.8 portrait) |
| `round` | boolean |  | with `crop`: a round frame (an avatar) |
| `variant` | `dropzone` · `button` · `avatar` · `gallery` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="fileInput"`, each with `data-part`): `root`, `label`, `drop`, `zone`, `pick`, `files`, `file`, `grid`, `item`, `add`, `upload`, `preview`, `remove`, `progress`, `hint`, `error`, `crop`.

**Accessibility:** a labelled group; the file picker is a button; uploads report their progress and errors in a status line.

**Keyboard:**

- Tab reaches the picker and each Remove button
- Enter or Space opens the file picker
- a file pasted with ⌘V / Ctrl+V uploads

### `richText`

A record's rich text field, written in place: headings, bold and italic, lists, quotes, code and links, saved as the person types (or with a Save button); the API cleans what it keeps.

Drawn by `runtime/web/el-richtext.tsx` (`ElRichText`). Best in: documents, notes, descriptions, articles, lesson pages, ticket replies.

**Simple** (53 bytes of manifest):

```json
{
  "el": "richText",
  "record": "$page.doc",
  "field": "body"
}
```

**Professional** (172 bytes):

```json
{
  "el": "richText",
  "record": "$page.task",
  "field": "notes",
  "variant": "toolbar",
  "save": "button",
  "label": "Notes",
  "placeholder": "What happened, what is next…",
  "maxLength": 20000
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose field it is |
| `field` | string | yes | its richtext field |
| `label` | template text |  | the label above it (default: the field's) |
| `placeholder` | template text |  | a hint while it is empty |
| `save` | `auto` · `button` |  | auto (default: a moment after typing stops) or button |
| `maxLength` | number |  | at most this many characters (a count shows) |
| `readOnly` | boolean |  | shows the text without a toolbar or edits |
| `variant` | `minimal` · `toolbar` · `document` · `bubble` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="richText"`, each with `data-part`): `root`, `label`, `editor`, `box`, `toolbar`, `page`, `content`, `link`, `count`, `status`, `save`.

**Accessibility:** a labelled multi-line textbox; the toolbar is one tab stop (role toolbar); saving is announced in a status line.

**Keyboard:**

- ⌘B / Ctrl+B bold, ⌘I italic, ⌘⇧8 a bulleted list, ⌘Z undo
- Tab leaves the text; in the toolbar ← → Home End move between buttons
- in the link row Enter keeps the link, Escape closes it

### `prose`

Long text in the app's type: a record's rich text or markdown (clean HTML from the API) or text written out, with an optional table of contents and a clamp with Read more.

Drawn by `runtime/web/el-prose.tsx` (`ElProse`). Best in: articles, lessons, descriptions, policies, knowledge base pages.

**Simple** (54 bytes of manifest):

```json
{
  "el": "prose",
  "record": "$page.article",
  "field": "body"
}
```

**Professional** (101 bytes):

```json
{
  "el": "prose",
  "record": "$page.course",
  "field": "description",
  "variant": "article",
  "toc": true,
  "clamp": 6
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose richtext or markdown field it shows |
| `field` | string |  | that field |
| `value` | template text |  | text written out instead (paragraphs at blank lines; never HTML) |
| `toc` | boolean |  | a table of contents from its headings |
| `clamp` | number |  | show this many lines, then Read more |
| `variant` | `article` · `compact` · `card` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toc": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="prose"`, each with `data-part`): `root`, `toc`, `body`, `more`.

**Accessibility:** an article; the table of contents is a nav of links to the headings; Read more is a button with aria-expanded.

**Keyboard:**

- Tab reaches the contents links and Read more

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.prose.toc`: "On this page"
- `el.prose.more`: "Read more"
- `el.prose.less`: "Show less"

### `keyValue`

Structured data as names and values: a record's JSON field or any object, as a table, a tree that opens and closes, or one line.

Drawn by `runtime/web/el-keyvalue.tsx` (`ElKeyValue`). Best in: specifications, settings, device readings, metadata, integration payloads.

**Simple** (58 bytes of manifest):

```json
{
  "el": "keyValue",
  "record": "$page.product",
  "field": "specs"
}
```

**Professional** (85 bytes):

```json
{
  "el": "keyValue",
  "value": "$page.device.settings",
  "variant": "tree",
  "label": "Settings"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose json field it shows |
| `field` | string |  | that field |
| `value` | value |  | an object or list to show instead |
| `label` | template text |  | a heading above it |
| `keys` | `words` · `raw` |  | names as words ("words", the default: colourTemperature reads "Colour temperature") or as written ("raw") |
| `variant` | `table` · `tree` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="keyValue"`, each with `data-part`): `root`, `label`, `table`, `row`, `key`, `value`, `toggle`, `empty`.

**Accessibility:** a description list; in the tree each branch is a button with aria-expanded.

**Keyboard:**

- Tab reaches each branch
- Enter or Space opens and closes it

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
| `scale` | number |  | what a stored score was multiplied by: 100 for 4.83 kept as 483, 10 for 4.3 kept as 43; leave it out for a decimal or a plain 0–5 value |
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

Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list. `checklist` is what is left to set up (onboarding, a lesson's tasks): each item done from the data (`done`: a yes/no, a count above 0), a link to do it and a hint, the progress, and once all are done a Put away the person's account remembers.

Drawn by `runtime/web/el-steps.tsx` (`ElSteps`). Best in: every wizard (all six view apps hand-build one today), checkouts, onboarding.

**Simple** (14 bytes of manifest):

```json
{
  "el": "steps"
}
```

**Professional** (159 bytes):

```json
{
  "el": "steps",
  "variant": "checklist",
  "id": "setup",
  "title": "<words>",
  "items": [
    {
      "label": "<words>",
      "done": "$page.me.firstName",
      "to": "<page id>",
      "hint": "<words>"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `clickable` | boolean |  | done steps can be revisited (wizards) |
| `items` | list of objects |  | outside a wizard: the steps |
| `items[].label` | template text | yes | the step |
| `items[].done` | value |  | checklist: done when this is true (a count above 0) |
| `items[].to` | page link |  | checklist: where to go to do it |
| `items[].hint` | template text |  | checklist: a line under it |
| `current` | value (number) |  | outside a wizard: the current step (1-based) |
| `id` | string |  | checklist: names it (what is remembered as put away) |
| `title` | template text |  | checklist: the heading (default "Get set up") |
| `variant` | `numbered` · `dots` · `bar` · `vertical` · `checklist` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "step": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="steps"`, each with `data-part`): `root`, `step`, `marker`, `label`, `connector`, `bar`.

**Accessibility:** an ordered list; the current step has aria-current="step".

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.steps.checklist`: "Get set up"
- `el.steps.doneOf`: "{done} of {count} done"
- `el.steps.isDone`: "done"
- `el.steps.allDone`: "All done. Nice work."
- `el.steps.putAway`: "Put this away"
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
- `el.calendar.pickStart`: "Pick the first day"
- `el.calendar.pickEnd`: "Pick the last day"
- `el.calendar.addRange`: "Choose the first and last day"
- `el.calendar.end`: "End"
- `el.calendar.days`: one "{n} day" · other "{n} days"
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

A full-page calendar of bookings and of who is free, in four looks (people by days with day, week and month views; an agenda grouped by day; a timeline with time running across the week; a column of booking cards per day): free time worked out from the bookings, overlaps flagged, and time away. With `move` (or `moveRun`), whoever may change the bookings drags one to another time or another person's row, or its right edge to change when it ends, in the grid's day view and in the timeline (the week, month, agenda and cards views open a day or a booking on a click): it snaps to `snap` minutes, shows where it lands and the new time while it is held, is refused here outside the working hours or on another booking or time away of that row, and goes back with the server's reason when the server refuses it.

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

**Professional** (557 bytes):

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
  "live": 30,
  "move": true,
  "snap": 15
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
| `move` | boolean |  | bookings can be dragged to another time or row, and their end changed (the grid's day view and the timeline), saved as an update of `start`, `end` and `resource` for whoever may update the bookings |
| `moveRun` | action |  | instead of a plain update, a procedure or transition that moves a booking, so the server's rules run: it gets `start` (and `end`, `resource` when it takes them); a collection procedure also gets the booking (its input that is a ref to the bookings' entity, else `id`). Implies `move` |
| `snap` | number |  | minutes a moved booking snaps to (default 15) |
| `variant` | `grid` · `agenda` · `timeline` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="schedule"`, each with `data-part`): `root`, `toolbar`, `nav`, `step`, `today`, `title`, `filter`, `views`, `view`, `body`, `hours`, `lane`, `laneHead`, `track`, `away`, `event`, `now`, `weekday`, `cell`, `empty`, `legend`, `agenda`, `day`, `columns`, `column`, `timeline`, `handle`, `ghost`, `live`.

**Accessibility:** a region "Schedule"; week and month are grids of day buttons named by who, the day, how many bookings and how much is free; day lists each booking as a link; the title is announced when the period changes; with `move` a booking is a "movable booking" (a link when it opens a page, else a button) described by how to move it, and picking it up, each step (the new time, the row, and why it can't go there), the drop, a refusal and the server's answer are announced in a live region.

**Keyboard:**

- Tab reaches the toolbar, then one day
- Arrow keys move between days (grid: up and down also between rows; agenda: up and down a day; cards and timeline: left and right a day)
- Home / End first and last day of a row
- Enter opens that day
- Page Up / Page Down the previous or next period
- With `move`: Tab reaches each booking; Space picks it up (Enter too when it opens nothing; else Enter opens it)
- Held: ← → move it by `snap` minutes, Shift + ← → change when it ends, ↑ ↓ to the row above or below, Alt + ← → a day (timeline); Enter or Space puts it down, Escape (or Tab) puts it back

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
- `el.schedule.moveRole`: "movable booking"
- `el.schedule.moveTip`: "Drag a booking to move it, or its right edge to change when it ends"
- `el.schedule.moveKeys`: "Space picks the booking up (Enter too, when it opens nothing). Left and right arrows move it {n} minutes, Shift with them changes when it ends, up and down move it to another row. Enter or Space puts it down, Escape puts it back."
- `el.schedule.moveKeysDay`: "Alt with left and right moves it a day."
- `el.schedule.lifted`: "{booking} picked up, {time}."
- `el.schedule.moveAt`: "{booking}: {time}"
- `el.schedule.moveAtLane`: "{booking}: {time}, {lane}"
- `el.schedule.cantGo`: "It can't go here: {reason}"
- `el.schedule.closed`: "Outside working hours ({open}–{close})"
- `el.schedule.clash`: "Overlaps {name}"
- `el.schedule.awayThen`: "Away at that time"
- `el.schedule.needsLane`: "Choose a {lane} for it"
- `el.schedule.saving`: "Saving the move…"
- `el.schedule.moved`: "{booking} moved to {time}."
- `el.schedule.movedLane`: "{booking} moved to {time}, {lane}."
- `el.schedule.putBack`: "{booking} put back."
- `el.schedule.refused`: "{booking} was not moved: {reason}"

### `map`

Places on a real map in five looks (the map alone, a list beside it, a strip of cards under it, a list with a small map, a full map with a floating panel): price or dot pins coloured by kind, a card for the chosen one, clustering, zoom, search this area, near me with distances, a heat layer, full screen, tiles toned to the app; and drawing a zone (`draw: "area"`, saved on a record's `area` field or a form input) over other rows' zones (`areas`).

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
| `geo` | string |  | each row's position as ONE `geo` field (e.g. "location"), instead of `lat` and `lng`: a record with a geo field is mapped this way |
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
| `height` | string |  | the map's height: a class ("h-80", the default) or CSS ("70vh", "28rem") |
| `live` | number |  | read the places again every N seconds, and glide each pin to its new spot |
| `heading` | string |  | each row's heading field, in degrees (`trip` pins turn the vehicle to it) |
| `route` | boolean |  | draw the line from the pick-up to the drop-off (`trip` pins), or through the points in the order they come (a delivery run's stops: sort the source by their order) |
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
| `draw` | `area` |  | area: draw a zone — click to add corners, drag them, Backspace takes the last away, Enter or a double-click closes it, Escape puts back what was saved, Done keeps it |
| `record` | value (row) |  | draw: the record whose `field` keeps the zone |
| `field` | field of the record (area) |  | draw: the record's `area` field ([[lat, lng], …]); saved when Done is pressed |
| `input` | form input |  | draw, in a form: the input the zone goes into (instead of a record's field) |
| `areas` | field of the rows (area) |  | each source row's `area` field: their zones are drawn (named by `title`, coloured by `category`), e.g. delivery zones |
| `variant` | `frame` · `split` · `stacked` · `inset` · `full` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "canvas": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="map"`, each with `data-part`): `root`, `canvas`, `tiles`, `pin`, `route`, `cluster`, `card`, `zoom`, `locate`, `fullscreen`, `search`, `area`, `places`, `attribution`, `pick`, `hint`, `list`, `item`, `distance`, `legend`, `panel`, `rings`, `heat`, `empty`, `zone`, `zoneLabel`, `drawn`, `vertex`, `crosshair`, `draw`.

**Accessibility:** a region "Map"; pins are buttons named by their label and title; tiles are decorative; a picking map says how to move the pin; a drawing map is described by its keys, each corner is a button ("Corner 2 of 5"), corners added, moved and the zone closed or saved are announced; zones of other rows are listed for screen readers.

**Keyboard:**

- Tab reaches each pin (and each place in the list)
- Enter opens its card
- + / − zoom
- Arrow keys pan (picking: they move the map under the pin)
- Esc closes the card
- drawing: arrow keys move a crosshair (Shift: further), Enter adds a corner there, Enter again on the same spot or Ctrl+Enter closes the zone and Enter then keeps it; Backspace removes the last corner, Escape puts back what was saved, Alt + arrows pan; on a corner, arrow keys move it and Delete removes it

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
- `el.map.drawLabel`: "Map: draw a zone"
- `el.map.drawTools`: "Drawing the zone"
- `el.map.drawStart`: "Click the map to add corners"
- `el.map.drawAdded`: one "{n} corner" · other "{n} corners"
- `el.map.drawClosed`: one "Zone closed, {n} corner" · other "Zone closed, {n} corners"
- `el.map.drawNeedMore`: "A zone needs at least three corners"
- `el.map.drawCorner`: one "Corner {i} of {n}" · other "Corner {i} of {n}"
- `el.map.drawCornerMoved`: one "Corner {i} of {n} moved" · other "Corner {i} of {n} moved"
- `el.map.drawCloseHere`: "Close the zone here"
- `el.map.drawUndo`: "Remove the last corner"
- `el.map.drawClear`: "Clear"
- `el.map.drawDone`: "Done"
- `el.map.drawSaving`: "Saving…"
- `el.map.drawSaved`: "The zone is saved"
- `el.map.drawKept`: "The zone is kept in the form"
- `el.map.drawCancelled`: "Changes to the zone put back"
- `el.map.drawCleared`: "The zone is cleared"
- `el.map.drawHint`: "Arrow keys move the crosshair (Shift: further), Enter adds a corner there; Enter again on the same spot, or Ctrl+Enter, closes the zone, and Enter then keeps it. Backspace removes the last corner, Escape puts back what was saved, Alt with the arrows moves the map. Each corner is a button: arrow keys move it, Delete removes it."
- `el.map.zones`: "Zones on the map"
- `el.map.zoneCorners`: one "A zone of {n} corner" · other "A zone of {n} corners"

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
| `variant` | `plain` · `underline` · `pill` · `list` · `tabs` |  | the preset; the first is the default |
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
| `height` | string |  | its height: a class (default h-[36rem]) or CSS ("70vh") |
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

### `comments`

The discussion on a record (the entity says `comments`): whoever may open it reads, the roles the spec names write. Replies under the comment they answer; an author edits a comment for a while and removes it (a manager of the record can too); a thread can be resolved. `@` offers the people who may read the record, and a mention tells them, and only them. New comments arrive as they are written. `threaded` indents replies on a spine; `flat` is one column, oldest first; `margin` is a compact side panel with resolved threads folded away.

Drawn by `runtime/web/el-comments.tsx` (`ElComments`). Best in: a task, a ticket, a document, an order: any record people discuss.

**Simple** (39 bytes of manifest):

```json
{
  "el": "comments",
  "record": "$page.task"
}
```

**Professional** (76 bytes):

```json
{
  "el": "comments",
  "variant": "margin",
  "record": "$page.task",
  "title": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) | yes | the record the discussion is on |
| `title` | template text |  | the heading (default "Comments") |
| `variant` | `threaded` · `flat` · `margin` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "title": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="comments"`, each with `data-part`): `root`, `title`, `list`, `thread`, `comment`, `reply`, `replies`, `body`, `mention`, `composer`, `people`.

**Accessibility:** a labelled region; each comment is an article named by its author; the composer is a combobox whose @ list is a listbox (the chosen person is the active option); every menu button names its comment.

**Keyboard:**

- @ opens the people who may be mentioned: ↑ ↓ choose, Enter or Tab puts them in, Escape closes
- Cmd/Ctrl + Enter sends
- Escape leaves an edit or a reply

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.comments.title`: "Comments"
- `el.comments.empty`: "No comments yet: start the discussion."
- `el.comments.placeholder`: "Write a comment… (@ to mention someone)"
- `el.comments.write`: "Write a comment"
- `el.comments.mention`: "People to mention"
- `el.comments.hint`: "mentions tell only people who can see this"
- `el.comments.send`: "Comment"
- `el.comments.reply`: "Reply"
- `el.comments.save`: "Save"
- `el.comments.edit`: "Edit"
- `el.comments.edited`: "edited"
- `el.comments.remove`: "Remove"
- `el.comments.removed`: "This comment was removed."
- `el.comments.resolve`: "Resolve"
- `el.comments.reopen`: "Reopen"
- `el.comments.resolved`: "Resolved"
- `el.comments.by`: "Comment by {name}"
- `el.comments.more`: "More for the comment by {name}"
- `el.comments.hideResolved`: "Hide resolved"
- `el.comments.showResolved`: one "Show {n} resolved" · other "Show {n} resolved"

### `importWizard`

Records brought in from a spreadsheet (the entity says `import`): choose a CSV or XLSX file; each column matched to a field (guessed by name, changed by hand, or left out); a dry run checks every row and lists what is wrong where; the import runs in the background through every rule, its progress shown, then a report. With a key field, a row whose key exists changes that record instead of adding one. `steps` walks through it with a stepper; `panel` keeps it in one card.

Drawn by `runtime/web/el-import.tsx` (`ElImportWizard`). Best in: a CRM bringing in contacts, a shop its products, an agency its projects, a school its pupils.

**Simple** (40 bytes of manifest):

```json
{
  "el": "importWizard",
  "entity": "Project"
}
```

**Professional** (76 bytes):

```json
{
  "el": "importWizard",
  "entity": "Project",
  "variant": "panel",
  "title": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `entity` | string | yes | the entity the rows become |
| `title` | template text |  | the heading (default "Import <things>") |
| `variant` | `steps` · `panel` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "steps": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="importWizard"`, each with `data-part`): `root`, `steps`, `drop`, `map`, `summary`, `errors`, `progress`, `report`, `actions`.

**Accessibility:** a labelled region; the stepper marks the current step (aria-current); the drop area is a button that browses; every column's field menu names its column; the dry run's problems are a captioned table; the import's progress is a labelled progressbar; each step's heading takes the focus.

**Keyboard:**

- Enter or Space on the drop area browses for a file
- Tab moves through the column menus, then Back and the next step
- the heading of each new step takes the focus, so a screen reader hears where it is

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.import.title`: "Import {things}"
- `el.import.step.file`: "Choose a file"
- `el.import.step.map`: "Match the columns"
- `el.import.step.check`: "Check the rows"
- `el.import.step.run`: "Import"
- `el.import.step.done`: "Done"
- `el.import.drop`: "Drop a spreadsheet here, or choose one"
- `el.import.kinds`: "CSV or Excel (XLSX), up to 5,000 rows"
- `el.import.choose`: "Choose a spreadsheet"
- `el.import.keyNote`: "Rows are matched by {field}: a row whose {field} exists changes that record instead of adding one."
- `el.import.read`: one "Read {n} row from {file}." · other "Read {n} rows from {file}."
- `el.import.truncated`: "Only the first 5,000 are imported."
- `el.import.column`: "Column"
- `el.import.example`: "First row"
- `el.import.field`: "Field"
- `el.import.fieldFor`: "The field for the column {column}"
- `el.import.skip`: "Leave it out"
- `el.import.matchBy`: "matched by"
- `el.import.required`: "Match a column to each field a record needs: {fields}"
- `el.import.keyMissing`: "Match a column to {field}: rows are matched by it"
- `el.import.new`: "New"
- `el.import.changed`: "Changed"
- `el.import.refused`: "Refused"
- `el.import.problems`: "What is wrong in the rows"
- `el.import.row`: "Row"
- `el.import.rowN`: "Row {n}"
- `el.import.problem`: "Problem"
- `el.import.more`: one "and {n} more problem" · other "and {n} more problems"
- `el.import.nothing`: "No row can be imported as it is: fix the file and try again."
- `el.import.checkRows`: "Check the rows"
- `el.import.go`: one "Import {n} row" · other "Import {n} rows"
- `el.import.running`: "Importing…"
- `el.import.finished`: "Imported"
- `el.import.failed`: "The import stopped"
- `el.import.progress`: "Import progress"
- `el.import.report`: "{created} added, {updated} changed, {failed} refused"
- `el.import.back`: "Back"
- `el.import.another`: "Import another file"

### `commandPalette`

⌘K (Ctrl+K) from anywhere on the page, or its button: go to a page of the menus the person may see, open a record found by searching every entity they may read (in a workspace app, only this workspace's), or do a few things (light and dark, sign out); the last records opened come first. `dialog` is a centred palette; `spotlight` sits high and wide. The button looks like a search box and says its shortcut.

Drawn by `runtime/web/el-palette.tsx` (`ElCommandPalette`). Best in: every staff or team console: jump to a page or a record without the mouse.

**Simple** (23 bytes of manifest):

```json
{
  "el": "commandPalette"
}
```

**Professional** (69 bytes):

```json
{
  "el": "commandPalette",
  "variant": "spotlight",
  "placeholder": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `placeholder` | template text |  | the words on its button (default "Search…") |
| `variant` | `dialog` · `spotlight` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="commandPalette"`, each with `data-part`): `trigger`, `list`, `result`.

**Accessibility:** the button says its shortcut (aria-keyshortcuts); the palette is a dialog with a combobox and a listbox of grouped options; the active option is announced.

**Keyboard:**

- ⌘K / Ctrl+K opens and closes it
- ↑ ↓ move through the results, Enter opens one, Escape closes

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.palette.search`: "Search…"
- `el.palette.title`: "Search and go"
- `el.palette.lead`: "Pages, records and actions"
- `el.palette.placeholder`: "Type to search records, pages and actions…"
- `el.palette.searching`: "Searching…"
- `el.palette.nothing`: "Nothing found."
- `el.palette.recent`: "Recently opened"
- `el.palette.pages`: "Pages"
- `el.palette.do`: "Do"
- `el.palette.theme`: "Switch light and dark"
- `el.palette.signOut`: "Sign out"

### `activityLog`

Everything that happened to a record, newest first: each change with what it changed (field by field, before → after, only the fields the reader may see; the entity has `"audit": "log"`), each workflow move with its note, and each comment (when the entity has them). Who did it and when. `feed` is a timeline on a spine; `table` is rows of when, who, what; `compact` is one line each, for a side panel.

Drawn by `runtime/web/el-activity.tsx` (`ElActivityLog`). Best in: a record's history in an admin console, a ticket's trail, an order's audit.

**Simple** (42 bytes of manifest):

```json
{
  "el": "activityLog",
  "record": "$page.task"
}
```

**Professional** (97 bytes):

```json
{
  "el": "activityLog",
  "variant": "compact",
  "record": "$page.task",
  "comments": false,
  "title": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) | yes | the record whose story this is |
| `title` | template text |  | the heading (default "Activity") |
| `comments` | boolean |  | its comments in the story too (default on, when the entity has them) |
| `variant` | `feed` · `table` · `compact` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "title": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="activityLog"`, each with `data-part`): `root`, `title`, `list`, `entry`, `changes`, `table`.

**Accessibility:** an ordered list (or a table with column headers), newest first; each change names its field and reads "before to after".

**Keyboard:**

- nothing to operate: it reads in order

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.activity.title`: "Activity"
- `el.activity.empty`: "Nothing has happened to it yet."
- `el.activity.created`: "created the {thing}"
- `el.activity.deleted`: "deleted the {thing}"
- `el.activity.moved`: "moved it from {from} to {to}"
- `el.activity.commented`: "commented"
- `el.activity.changed`: "changed {fields}"
- `el.activity.to`: "to"
- `el.activity.when`: "When"
- `el.activity.who`: "Who"
- `el.activity.what`: "What"

### `timeTracker`

Time spent, kept as records of an entity with a date and a number of minutes (a time entry). `bar` and `card` time one record (a task): Start, the clock running on the server's time (one timer at a time in the whole app, still running after a reload or on another page), a note, Stop saves the entry; today's and all of the reader's time on it beside. `timesheet` is the reader's week: a row per record, a column per day, totals each way, the week before and after, and Log time for an entry typed in. The entity's own rules apply (at least a minute, who may log).

Drawn by `runtime/web/el-time.tsx` (`ElTimeTracker`). Best in: an agency logging hours on tasks, a freelancer billing a client, a lawyer timing matters, a support desk timing tickets.

**Simple** (63 bytes of manifest):

```json
{
  "el": "timeTracker",
  "entity": "TimeEntry",
  "record": "$page.task"
}
```

**Professional** (81 bytes):

```json
{
  "el": "timeTracker",
  "variant": "timesheet",
  "entity": "TimeEntry",
  "title": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `entity` | string | yes | the entity an entry is: it has a date field and a minutes (int) or duration field |
| `record` | value (row) |  | what the time is for (bar, card): an entry links to it |
| `title` | template text |  | the heading (default "Time") |
| `variant` | `bar` · `card` · `timesheet` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "clock": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="timeTracker"`, each with `data-part`): `root`, `clock`, `start`, `stop`, `note`, `totals`, `grid`, `week`, `log`.

**Accessibility:** the running clock is a timer (role=timer) whose minute is announced, not each second; Start and Stop say what they time; the timesheet is a table with row and column headers and a caption naming the week.

**Keyboard:**

- Enter or Space on Start / Stop
- Tab to the note; Enter in it stops the timer and saves
- in the timesheet, Tab reaches the week arrows and Log time

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.time.title`: "Time"
- `el.time.sheet`: "My week"
- `el.time.start`: "Start timer"
- `el.time.stop`: "Stop"
- `el.time.startFor`: "Start timing {what}"
- `el.time.stopFor`: "Stop timing {what} and save it"
- `el.time.running`: "Time running"
- `el.time.note`: "What you are doing"
- `el.time.notePlaceholder`: "What are you working on?"
- `el.time.youToday`: "You today"
- `el.time.allTime`: "In all"
- `el.time.logged`: "{time} logged on {what}"
- `el.time.otherRunning`: "A timer is running on {what}."
- `el.time.goThere`: "Go there"
- `el.time.min`: "{n} min"
- `el.time.h`: "{h} h"
- `el.time.hm`: "{h} h {m}"
- `el.time.prevWeek`: "The week before"
- `el.time.nextWeek`: "The week after"
- `el.time.thisWeek`: "This week"
- `el.time.log`: "Log time"
- `el.time.logHint`: "Time you spent without the timer."
- `el.time.caption`: "Time logged, {range}"
- `el.time.total`: "Total"
- `el.time.empty`: "No time logged this week"
- `el.time.other`: "Other"

### `rowActions`

What can be done to one record, where it is shown (a card, a list item; a dataTable has it as `rowActions`): the moves and actions open to the reader right now, asked of the server when the menu opens (a closed one says why), and Edit (the record's form) and Delete (asked first; to the trash when the entity keeps one) when listed. `menu` is a ⋯ button; `inline` shows the first actions as small buttons and the rest behind ⋯.

Drawn by `runtime/web/el-row-actions.tsx` (`ElRowActions`). Best in: cards on a board, rows of a list, items of a queue: approve, archive, assign, edit, delete.

**Simple** (33 bytes of manifest):

```json
{
  "el": "rowActions",
  "record": "$t"
}
```

**Professional** (88 bytes):

```json
{
  "el": "rowActions",
  "variant": "inline",
  "record": "$t",
  "edit": true,
  "delete": true,
  "shown": 1
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) | yes | the record |
| `edit` | boolean |  | Edit among them (the record's form) |
| `delete` | boolean |  | Delete among them, asked first |
| `shown` | number |  | inline: how many actions are buttons (default 2) |
| `variant` | `menu` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "trigger": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="rowActions"`, each with `data-part`): `root`, `trigger`, `menu`, `button`.

**Accessibility:** the ⋯ button names the record it acts on; a menu (role=menu) whose closed items are disabled and say why; Delete asks in an alert dialog.

**Keyboard:**

- Enter or Space on ⋯ opens the menu; arrows move, Enter runs, Escape closes
- in the Delete dialog, Tab between Cancel and Delete; Escape cancels

### `personCard`

A person named on a record (an assignee, an author, a host) whose card opens when the pointer rests on the name or it takes the focus: picture or initials, name, a line about them, what the page puts in it (children: facts, counts) and a link to more. `name` is the name in a line of text; `chip` is a small avatar and the name. Never an email or phone the page didn't put there.

Drawn by `runtime/web/el-person.tsx` (`ElPersonCard`). Best in: assignees in a task list, authors of posts and comments, hosts and members.

**Simple** (50 bytes of manifest):

```json
{
  "el": "personCard",
  "person": "$page.task.assignee"
}
```

**Professional** (175 bytes):

```json
{
  "el": "personCard",
  "variant": "chip",
  "person": "$t.assignee",
  "sub": "<words>",
  "to": {
    "page": "<page id>",
    "params": {
      "id": "$t.assignee.id"
    }
  },
  "children": [
    {
      "el": "p",
      "text": "<words>"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `person` | value | yes | the person (a relation to User, or a name) |
| `sub` | template text |  | a line under the name (their role, their team) |
| `to` | page link |  | where "More" goes (their profile, their work) |
| `children` | child nodes |  | what else the card shows |
| `variant` | `name` · `chip` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "card": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="personCard"`, each with `data-part`): `trigger`, `card`, `body`.

**Accessibility:** the name is a button that says it tells about them (aria-expanded); the card is a dialog named for them that doesn't take the focus.

**Keyboard:**

- Tab to the name opens the card; Enter or Space toggles it; Escape or Tab away closes it

### `jobProgress`

A background job of the app (a workflow of `kind: "job"`: work too long for one request) started from the page and followed while it runs: Run, then its progress (done of total) from the server until it is done or says why it stopped; what it changed shows when it ends. In a workspace app it works only on that workspace's records. `bar` is the button and a bar on one line; `panel` a card with the last runs; `toast` runs it with its progress in a notice that stays while the person carries on.

Drawn by `runtime/web/el-job.tsx` (`ElJobProgress`). Best in: a month-end recount, archiving last year, re-sending reminders, cleaning up imported rows.

**Simple** (37 bytes of manifest):

```json
{
  "el": "jobProgress",
  "job": "tidyDone"
}
```

**Professional** (111 bytes):

```json
{
  "el": "jobProgress",
  "variant": "panel",
  "job": "tidyDone",
  "title": "<words>",
  "label": "<words>",
  "confirm": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `job` | string | yes | the job (its workflow name) |
| `label` | template text |  | the button (default "Run") |
| `title` | template text |  | panel: the heading (default the job's label) |
| `confirm` | template text |  | ask first, in these words |
| `input` | value |  | values for the job's inputs ({ name: value }) |
| `variant` | `bar` · `panel` · `toast` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "run": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="jobProgress"`, each with `data-part`): `root`, `run`, `bar`, `status`, `history`.

**Accessibility:** the progress is a progressbar named for the job whose value says "n of total"; its status line is announced as it changes; the button says what it runs.

**Keyboard:**

- Enter or Space on Run (and on the confirm and Cancel that follow when it asks first)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.job.run`: "Run"
- `el.job.runWhat`: "Run {what}"
- `el.job.running`: "Running…"
- `el.job.progressOf`: "Progress of {what}"
- `el.job.doneOf`: "{done} of {total}"
- `el.job.finished`: "{what}: done"
- `el.job.stopped`: "{what} stopped"
- `el.job.earlier`: "Earlier runs"
- `el.job.status.queued`: "Waiting to start"
- `el.job.status.running`: "Running"
- `el.job.status.paused`: "Running"
- `el.job.status.done`: "Done"
- `el.job.status.failed`: "Stopped"

### `splitView`

A list and the record chosen from it, side by side (mail, tickets, contacts, tasks). The choice lives in the address (`?task=<id>`): the list's links set it (`to: { page, query: { task: "$t.id" } }`), a page load reads it (`by: { id: "$query.task" }`, nothing when it is absent), Back and Escape clear it, and the address can be shared. Its two children are the list, then the chosen record. `panes`: side by side with a handle that drags or moves with the arrow keys, the record over the list on a phone; `overlay`: the record slides over the list from the side; `stacked`: the record above the list.

Drawn by `runtime/web/el-split.tsx` (`ElSplitView`). Best in: an inbox, a ticket queue, a contact list, a task list with its task beside it.

**Simple** (271 bytes of manifest):

```json
{
  "el": "splitView",
  "param": "task",
  "record": "$page.task",
  "children": [
    {
      "el": "each",
      "source": {
        "entity": "Task"
      },
      "as": "t",
      "children": [
        {
          "el": "a",
          "text": "{$t.title}",
          "to": {
            "page": "<this page>",
            "query": {
              "task": "$t.id"
            }
          }
        }
      ]
    },
    {
      "el": "facts",
      "record": "$page.task",
      "fields": [
        "title"
      ]
    }
  ]
}
```

**Professional** (333 bytes):

```json
{
  "el": "splitView",
  "variant": "overlay",
  "param": "task",
  "record": "$page.task",
  "size": 35,
  "empty": "<words>",
  "children": [
    {
      "el": "dataTable",
      "source": {
        "entity": "Task"
      },
      "as": "t",
      "columns": [
        {
          "label": "<words>",
          "value": "{$t.title}"
        }
      ],
      "to": {
        "page": "<this page>",
        "query": {
          "task": "$t.id"
        }
      }
    },
    {
      "el": "facts",
      "record": "$page.task",
      "fields": [
        "title"
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `param` | string | yes | the address value that holds the chosen id (`task` for ?task=<id>) |
| `record` | value | yes | the chosen record, a page load by $query.<param> |
| `empty` | template text |  | what the record pane says when nothing is chosen |
| `size` | number |  | panes: the list's share of the width in percent (default 40) |
| `children` | child nodes | yes | the list, then the chosen record |
| `variant` | `panes` · `overlay` · `stacked` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="splitView"`, each with `data-part`): `root`, `list`, `detail`, `handle`.

**Accessibility:** the chosen record is a labelled region that takes the focus when it changes; the handle is a separator (role=separator) with its value; Back / Close say what they do.

**Keyboard:**

- Escape closes the chosen record (when no menu or dialog is open)
- Tab to the handle, then Left and Right arrows resize the panes
- the list keeps its own keys (links, rows)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.split.empty`: "Choose one to see it here"
- `el.split.gone`: "It is not there any more"
- `el.split.back`: "Back"
- `el.split.close`: "Close"
- `el.split.chosen`: "The chosen one"
- `el.split.resize`: "Resize the panes"

### `tour`

First-run coachmarks: each step points at a part of the page (`target`, a CSS selector such as an element's `#id`) and says what it is for; Next, Back, Skip, and the arrow keys. It starts by itself the first time someone opens the page (or only from its Take the tour button), and once finished or skipped it stays away, remembered for that person. A step whose part isn't there is passed by. `popover` is a card beside the part with a ring round it; `spotlight` dims the rest; `sheet` keeps the card at the bottom of the screen.

Drawn by `runtime/web/el-tour.tsx` (`ElTour`). Best in: a workspace the first time, a new feature, a dense screen (a board, an editor).

**Simple** (93 bytes of manifest):

```json
{
  "el": "tour",
  "id": "welcome",
  "steps": [
    {
      "target": "#tasks",
      "title": "<words>",
      "text": "<words>"
    }
  ]
}
```

**Professional** (183 bytes):

```json
{
  "el": "tour",
  "variant": "spotlight",
  "id": "welcome",
  "auto": false,
  "label": "<words>",
  "steps": [
    {
      "target": "#tasks",
      "title": "<words>",
      "text": "<words>"
    },
    {
      "title": "<words>",
      "text": "<words>"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `id` | string | yes | names the tour (what is remembered as seen) |
| `steps` | list of objects | yes | the steps, in order |
| `steps[].target` | string |  | the part it points at: a CSS selector ("#tasks", "[data-el=commandPalette]") |
| `steps[].title` | template text | yes | the heading |
| `steps[].text` | template text |  | what to know |
| `auto` | boolean |  | start by itself the first time (default on) |
| `button` | boolean |  | a Take the tour button where it is placed (default on) |
| `label` | template text |  | the button's words |
| `variant` | `popover` · `spotlight` · `sheet` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "card": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="tour"`, each with `data-part`): `button`, `card`, `ring`, `next`.

**Accessibility:** each step is a dialog named by its heading and described by its text, which takes the focus; "n of count" is announced; the ring and dimming are decoration.

**Keyboard:**

- Right and Left arrows: next and back
- Escape skips the tour
- Tab moves between Skip, Back and Next; focus returns to the button at the end

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.tour.take`: "Take the tour"
- `el.tour.stepOf`: "{step} of {count}"
- `el.tour.skip`: "Skip the tour"
- `el.tour.done`: "Done"

### `document`

Paper the browser prints or saves as a PDF: an invoice, a receipt, a letter, a certificate, a label, a ticket, a badge or a report. Its words and rows are the page's own markup (children); the element gives them the sheet (A4, Letter, an 80 mm till roll, a 62 mm label …), the margins, a letterhead with the app's brand and the look of that kind of paper, and a Print button. Printing shows the sheet alone, at its size, breaking between rows, never through one.

Drawn by `runtime/web/el-document.tsx` (`ElDocument`). Best in: invoices and receipts, course certificates, shipping and shelf labels, event tickets and badges, printed reports.

**Simple** (99 bytes of manifest):

```json
{
  "el": "document",
  "title": "Invoice {$page.invoice.number}",
  "children": [
    {
      "el": "p",
      "text": "<words>"
    }
  ]
}
```

**Professional** (178 bytes):

```json
{
  "el": "document",
  "variant": "receipt",
  "size": "receipt",
  "title": "<words>",
  "children": [
    {
      "el": "each",
      "source": "$page.order.lines",
      "as": "l",
      "children": [
        {
          "el": "p",
          "text": "<words>"
        }
      ]
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `title` | template text |  | the heading on the paper (an invoice number, a certificate name) |
| `size` | `A4` · `letter` · `A4landscape` · `receipt` · `label` · `ticket` · `badge` |  | the sheet (default the kind's own: A4, landscape for a certificate, 80 mm for a receipt …) |
| `printButton` | boolean |  | the Print button above it (default on) |
| `children` | child nodes | yes | what is on the paper |
| `variant` | `invoice` · `receipt` · `letter` · `certificate` · `label` · `ticket` · `badge` · `report` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "sheet": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="document"`, each with `data-part`): `root`, `sheet`, `letterhead`, `body`.

**Accessibility:** an article named for its title; the Print button says what it does; printing hides everything but the sheet.

**Keyboard:**

- Tab reaches the Print button; Enter prints (the browser offers Save as PDF)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.document.print`: "Print or save as PDF"
- `el.document.label`: "Document: {title}"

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

### `accountSettings`

The signed-in person's own account (needs `backend.auth`): profile and email (a new address is confirmed from its own inbox), password (other devices signed out), two-factor sign-in (set up with an authenticator app, recovery codes shown once, required for some roles), signed-in devices, appearance and time zone, the security log, and their data (download it, close the account). `tabs` puts the sections behind a list of tabs (down the side on a wide screen); `stacked` shows them as one page of panels.

Drawn by `runtime/web/el-account.tsx` (`ElAccountSettings`). Best in: any app with accounts: a settings page in every signed-in area.

**Simple** (24 bytes of manifest):

```json
{
  "el": "accountSettings"
}
```

**Professional** (95 bytes):

```json
{
  "el": "accountSettings",
  "variant": "stacked",
  "sections": [
    "profile",
    "security",
    "devices",
    "data"
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `sections` | `profile` · `security` · `devices` · `preferences` · `activity` · `data` |  | which sections, in order (default all) |
| `variant` | `tabs` · `stacked` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "tabs": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="accountSettings"`, each with `data-part`): `root`, `tabs`, `tab`, `body`, `section`, `sectionTitle`, `panel`, `badge`, `devices`, `list`, `device`, `events`, `event`.

**Accessibility:** tabs are a vertical tablist that owns a tabpanel; every field has a label and its error is described by it; the recovery codes are a labelled list; closing the account asks again in a dialog.

**Keyboard:**

- ↑ ↓ (and ← →) move between the tabs, Home and End jump
- Enter or Space opens a tab
- Tab moves through the fields of the open section

### `sessions`

The devices signed in to the person's account (needs `backend.auth`): browser and system, address, when it was last active, this device marked; sign one out, or every other at once. `list` is rows on one surface; `cards` a grid of device tiles.

Drawn by `runtime/web/el-account.tsx` (`ElSessions`). Best in: a security page, an account menu panel.

**Simple** (17 bytes of manifest):

```json
{
  "el": "sessions"
}
```

**Professional** (35 bytes):

```json
{
  "el": "sessions",
  "variant": "cards"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `variant` | `list` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="sessions"`, each with `data-part`): `root`, `list`, `device`.

**Accessibility:** a labelled list; each "sign out" button names the device it ends.

**Keyboard:**

- Tab reaches each device's sign-out button, then "sign out everywhere else"

### `userAdmin`

The admin's account list (needs `backend.auth`; for the roles in `auth.admin`): search, filter by role and status, invite someone (an emailed link to choose a password), change a role (it counts on their next request), deactivate or reactivate, send a reset link, sign them out everywhere, view the app as them (read only, recorded), and each account's security log. `table` is rows; `cards` a grid of people.

Drawn by `runtime/web/el-account.tsx` (`ElUserAdmin`). Best in: every app with staff accounts: the admin area's people page.

**Simple** (18 bytes of manifest):

```json
{
  "el": "userAdmin"
}
```

**Professional** (36 bytes):

```json
{
  "el": "userAdmin",
  "variant": "cards"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `variant` | `table` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="userAdmin"`, each with `data-part`): `root`, `toolbar`, `table`, `row`, `list`, `card`, `invites`, `events`, `event`.

**Accessibility:** a table with column headers (or a labelled list of cards); every row's action menu is a button named for its person; filters are labelled; pages are a navigation landmark.

**Keyboard:**

- Tab moves through search, filters and each row's role and actions
- Enter or Space opens a row's actions; ↑ ↓ move in the menu, Escape closes it

### `workspaceSwitcher`

Which workspace the session works in (needs `backend.tenancy`), and the way to another or a new one: every page reads again, in the role held there. `menu` is a button showing the workspace and role that opens the list; `rail` a column of workspace tiles (the active one ringed) for a side bar.

Drawn by `runtime/web/el-workspace.tsx` (`ElWorkspaceSwitcher`). Best in: every workspace app: the console header or side bar.

**Simple** (26 bytes of manifest):

```json
{
  "el": "workspaceSwitcher"
}
```

**Professional** (66 bytes):

```json
{
  "el": "workspaceSwitcher",
  "variant": "rail",
  "settings": "<page id>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `settings` | page link |  | the workspace settings page (members, roles) |
| `variant` | `menu` · `rail` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "trigger": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="workspaceSwitcher"`, each with `data-part`): `root`, `trigger`, `list`, `item`, `add`.

**Accessibility:** menu: a button naming the workspace and role that opens a menu (the active one checked); rail: a navigation landmark of buttons, the active one aria-current.

**Keyboard:**

- Enter or Space opens the menu; ↑ ↓ move, Enter switches, Escape closes
- In the rail, Tab moves between workspaces and Enter switches

### `members`

The active workspace's people (needs `backend.tenancy`): its plan's seats, inviting by email in a role, invitations waiting (withdraw), each member's role (managers change it; only an owner makes or unmakes an owner; a workspace always keeps one), removing someone or leaving; owners also define the workspace's own roles (a built-in role less some abilities). `table` is rows; `cards` a grid of people.

Drawn by `runtime/web/el-workspace.tsx` (`ElMembers`). Best in: every workspace app: the workspace settings page.

**Simple** (16 bytes of manifest):

```json
{
  "el": "members"
}
```

**Professional** (34 bytes):

```json
{
  "el": "members",
  "variant": "cards"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `variant` | `table` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="members"`, each with `data-part`): `root`, `header`, `seats`, `invites`, `invite`, `list`, `member`, `role`, `roles`.

**Accessibility:** the seats are a labelled meter; each role select and remove button names its person; removing or leaving asks again in a dialog.

**Keyboard:**

- Tab moves through the invite form, then each member's role and remove button
- In a role select, ↑ ↓ choose and Enter sets it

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

### `signaturePad`

A signature drawn with a finger, mouse or pen (smooth, pressure-aware strokes; undo, clear, or type the name instead) and kept on a record's signature field as a trimmed PNG in the theme's ink; afterwards it shows signed, with when, and Sign again.

Drawn by `runtime/web/el-signaturepad.tsx` (`ElSignaturePad`). Best in: deliveries, consent forms, visit sign-offs, contracts, timesheets, inspections, waivers.

**Simple** (64 bytes of manifest):

```json
{
  "el": "signaturePad",
  "record": "$page.visit",
  "field": "signature"
}
```

**Professional** (184 bytes):

```json
{
  "el": "signaturePad",
  "record": "$page.delivery",
  "field": "signature",
  "variant": "sheet",
  "save": "button",
  "label": "Customer signature",
  "hint": "Sign to confirm the parcel arrived undamaged"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose field it is |
| `field` | string | yes | its signature (or image) field |
| `label` | template text |  | the label above it (default: the field's) |
| `hint` | template text |  | a line of help under it |
| `save` | `auto` · `button` |  | auto (default: a moment after the person stops) or button (a Save button) |
| `readOnly` | boolean |  | shows the signature (or "Not signed yet") without a pad |
| `variant` | `box` · `line` · `sheet` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="signaturePad"`, each with `data-part`): `root`, `label`, `frame`, `pad`, `baseline`, `placeholder`, `toolbar`, `undo`, `clear`, `mode`, `typed`, `status`, `save`, `signed`, `image`, `when`, `again`, `trigger`, `hint`, `empty`.

**Accessibility:** a labelled group; the pad is an image named by its state, with how to sign as its description; the tools are a toolbar of buttons; saving is announced in a status line.

**Keyboard:**

- Tab reaches Undo, Clear and "Type your name instead"
- typing the name sets it in a handwriting face on the pad (the keyboard way to sign)
- Enter or Space presses Save / Use this signature; Escape closes the sheet

### `sketch`

Freehand drawing on a blank board, or marks over a record's photo: pen, highlighter, arrow, rectangle, ellipse, text, eraser (and numbered pins with notes), in the theme's colours, with undo/redo; saved as a flattened PNG on an image field and, with `layer`, as editable shapes in a json field.

Drawn by `runtime/web/el-sketch.tsx` (`ElSketch`). Best in: inspections, damage reports, design feedback, site plans, whiteboard notes, kids’ drawings, photo markup.

**Simple** (53 bytes of manifest):

```json
{
  "el": "sketch",
  "record": "$page.idea",
  "field": "image"
}
```

**Professional** (177 bytes):

```json
{
  "el": "sketch",
  "record": "$page.inspection",
  "field": "marked",
  "photo": "photo",
  "layer": "layer",
  "variant": "markup",
  "label": "Damage report",
  "hint": "Pin each mark and say what it is"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose fields it uses |
| `field` | string | yes | the image field the flattened drawing is kept in |
| `layer` | field of the record (json) |  | a json field of the record that keeps the shapes, so the drawing stays editable |
| `photo` | field of the record (file, string, image) |  | a field of the record holding the photo to draw over (an image field or a URL) |
| `label` | template text |  | the label above it (default: the field's) |
| `hint` | template text |  | a line of help under it |
| `save` | `button` · `auto` |  | button (default: a Save button) or auto (a few seconds after the last mark) |
| `readOnly` | boolean |  | shows the drawing without tools |
| `variant` | `canvas` · `annotate` · `markup` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="sketch"`, each with `data-part`): `root`, `label`, `hint`, `rail`, `dock`, `frame`, `toolbar`, `tool`, `swatches`, `swatch`, `widths`, `width`, `undo`, `redo`, `clear`, `board`, `photo`, `layer`, `text`, `empty`, `pins`, `pin`, `note`, `status`, `save`.

**Accessibility:** an application region (role description "drawing board") with its keys as its description; the tools are a toolbar of pressed/unpressed buttons; each placed, erased or undone mark is announced; pins are a list of labelled note boxes.

**Keyboard:**

- P pen, H highlighter, A arrow, R rectangle, O ellipse, T text, E eraser, N pin (markup)
- on the board: arrow keys move a cursor (Shift: further); Enter starts a mark and Enter again places it (a pen line follows the cursor); Escape drops it
- Delete erases the mark under the cursor; ⌘Z / Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo
- in the text box Enter places the text, Escape drops it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.sketch.tools`: "Drawing tools"
- `el.sketch.tool.pen`: "Pen"
- `el.sketch.tool.highlighter`: "Highlighter"
- `el.sketch.tool.arrow`: "Arrow"
- `el.sketch.tool.rect`: "Rectangle"
- `el.sketch.tool.ellipse`: "Ellipse"
- `el.sketch.tool.text`: "Text"
- `el.sketch.tool.eraser`: "Eraser"
- `el.sketch.tool.pin`: "Pin"
- `el.sketch.colour`: "Colour"
- `el.sketch.tone.foreground`: "Ink"
- `el.sketch.tone.primary`: "Brand colour"
- `el.sketch.tone.danger`: "Red"
- `el.sketch.tone.warning`: "Amber"
- `el.sketch.tone.success`: "Green"
- `el.sketch.width`: "Line width"
- `el.sketch.size.thin`: "Thin"
- `el.sketch.size.medium`: "Medium"
- `el.sketch.size.thick`: "Thick"
- `el.sketch.undo`: "Undo"
- `el.sketch.redo`: "Redo"
- `el.sketch.clear`: "Clear the drawing"
- `el.sketch.didUndo`: "Undone"
- `el.sketch.didRedo`: "Redone"
- `el.sketch.didClear`: "Drawing cleared"
- `el.sketch.didPin`: "Pin {n} placed: write its note"
- `el.sketch.didPlace`: "{tool} placed"
- `el.sketch.didErase`: "{tool} erased"
- `el.sketch.picked`: "{tool} tool"
- `el.sketch.started`: "{tool} started: move with the arrow keys, Enter to finish, Escape to drop it"
- `el.sketch.cancelled`: "Dropped"
- `el.sketch.nothingHere`: "Nothing to erase here"
- `el.sketch.role`: "drawing board"
- `el.sketch.boardLabel`: "{label}"
- `el.sketch.keys`: "Arrow keys move the cursor (Shift moves further). Enter starts and finishes a mark, Escape drops it, Delete erases what is under the cursor. P pen, H highlighter, A arrow, R rectangle, O ellipse, T text, E eraser, N pin. Control or Command Z undoes."
- `el.sketch.textLabel`: "Text to place"
- `el.sketch.emptyBoard`: "Draw here"
- `el.sketch.saving`: "Saving the drawing…"
- `el.sketch.saved`: "Drawing saved"
- `el.sketch.photoLost`: "Saved: the marks only, the photo could not be read into the image"
- `el.sketch.unsaved`: "Unsaved changes"
- `el.sketch.count`: one "{n} mark" · other "{n} marks"
- `el.sketch.failed`: "The drawing could not be saved"
- `el.sketch.retry`: "Try again"
- `el.sketch.save`: "Save drawing"
- `el.sketch.imageAlt`: "{label}: the drawing"
- `el.sketch.nothing`: "Nothing drawn yet"
- `el.sketch.pins`: "Pins and notes"
- `el.sketch.pinCount`: one "{n} pin" · other "{n} pins"
- `el.sketch.noteLabel`: "Note for pin {n}"
- `el.sketch.notePlaceholder`: "What is here?"
- `el.sketch.removePin`: "Remove pin {n}"
- `el.sketch.noPins`: "Choose the pin tool and tap the photo to mark a spot."

### `colorPicker`

A colour for a record's color field (saved in place) or a form's input: the theme's own colours (or `presets`) as swatches, a full picker with hex and RGB, recent colours, and a contrast hint saying whether white or black text reads on it.

Drawn by `runtime/web/el-colorpicker.tsx` (`ElColorPicker`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: tags, labels, calendars, categories, brand settings, team colours, product variants.

**Simple** (58 bytes of manifest):

```json
{
  "el": "colorPicker",
  "record": "$page.tag",
  "field": "colour"
}
```

**Professional** (170 bytes):

```json
{
  "el": "colorPicker",
  "record": "$page.calendar",
  "field": "colour",
  "variant": "inline",
  "label": "Calendar colour",
  "presets": [
    "#2563eb",
    "#16a34a",
    "#dc2626",
    "#d97706",
    "#7c3aed"
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose color field it changes |
| `field` | string |  | its color field |
| `input` | form input |  | or the form's text input it fills (#rrggbb) |
| `presets` | strings |  | swatches to offer, as #rrggbb (default: the theme's own colours) |
| `label` | template text |  | the label above it (default: the field's) |
| `hint` | template text |  | a line of help under it |
| `readOnly` | boolean |  | shows the colour and its hex |
| `variant` | `swatches` · `popover` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="colorPicker"`, each with `data-part`): `root`, `label`, `swatches`, `swatch`, `custom`, `trigger`, `panel`, `area`, `preview`, `hex`, `rgb`, `contrast`, `recent`, `status`, `hint`.

**Accessibility:** swatches are a radio group (each named by its hex); the picker's area and hue are sliders; the swatch button opens a dialog; hex and RGB are labelled text boxes; saving is announced.

**Keyboard:**

- in the swatches ← → ↑ ↓ Home End move and choose
- on the area and the hue strip the arrow keys move the colour
- Enter in the hex box keeps what is typed; Escape closes the popover

### `codeEditor`

A record's program code written in place with syntax highlighting in the app's colours (JavaScript, TypeScript, Python, SQL, HTML, CSS, JSON), line numbers, line and column, saved as you type or with Save; with `run`, a Run button and an output pane.

Drawn by `runtime/web/el-codeeditor.tsx` (`ElCodeEditor`). Best in: snippets, queries, templates, scripts, config, coding lessons, automations, email HTML.

**Simple** (83 bytes of manifest):

```json
{
  "el": "codeEditor",
  "record": "$page.snippet",
  "field": "code",
  "language": "javascript"
}
```

**Professional** (202 bytes):

```json
{
  "el": "codeEditor",
  "record": "$page.query",
  "field": "sql",
  "language": "sql",
  "variant": "split",
  "lines": 18,
  "run": {
    "procedure": "runQuery"
  },
  "runLabel": "Run query",
  "output": "$page.query.result",
  "save": "button"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose field it is |
| `field` | string | yes | its source (or text) field |
| `language` | `javascript` · `typescript` · `python` · `sql` · `html` · `css` · `json` · `plain` |  | the code's language (default plain) |
| `label` | template text |  | the label above it (default: the field's) |
| `placeholder` | template text |  | a hint while it is empty |
| `lines` | number |  | how many lines tall (default 12; inline grows with its text) |
| `save` | `auto` · `button` |  | auto (default: a moment after the person stops) or button (a Save button) |
| `run` | action |  | an action the Run button (and ⌘Enter) starts on the record, after saving the code |
| `runLabel` | template text |  | the Run button's words (default "Run") |
| `output` | value |  | what the output pane shows (e.g. the field the run writes its result to); HTML with none previews itself |
| `readOnly` | boolean |  | shows the code highlighted, without editing |
| `variant` | `editor` · `split` · `inline` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="codeEditor"`, each with `data-part`): `root`, `label`, `frame`, `box`, `editor`, `header`, `bar`, `language`, `position`, `status`, `save`, `run`, `output`, `empty`, `ran`.

**Accessibility:** a labelled multi-line textbox (the save state is its description); the output is a labelled region; an HTML preview is a sandboxed, titled frame.

**Keyboard:**

- Tab leaves the editor (it never traps focus); ⌘] / Ctrl+] indents, ⌘[ outdents
- ⌘S / Ctrl+S saves, ⌘Enter / Ctrl+Enter runs
- ⌘F / Ctrl+F searches in the editor and gutter views

### `scanner`

Reads a QR code or barcode with the device's camera (the browser's own reader, or a WebAssembly one): every permission state, switching cameras, a torch, a viewfinder with a scanning line, a silent success flash, recent scans, and typing the code is always there. A read fills a form's input, opens a page with the code, or runs an action.

Drawn by `runtime/web/el-scanner.tsx` (`ElScanner`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: ticket check-in, stock counts, parcel pickup, asset tags, membership cards, loyalty stamps, event badges.

**Simple** (31 bytes of manifest):

```json
{
  "el": "scanner",
  "input": "code"
}
```

**Professional** (167 bytes):

```json
{
  "el": "scanner",
  "variant": "sheet",
  "to": {
    "page": "ticket"
  },
  "param": "code",
  "formats": [
    "qr",
    "code128"
  ],
  "label": "Check in a ticket",
  "hint": "Scan the QR code on the ticket"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `input` | form input |  | the form input a read fills |
| `to` | page link |  | or a page a read opens, the code in its `param` query value |
| `param` | string |  | the query value `to` gets the code in (default "code") |
| `onScan` | action |  | or an action a read runs (the code as its input `inputName`) |
| `inputName` | string |  | the action's input that gets the code (default "code") |
| `lookup` | string |  | when `input` picks a record (a ticket): the field the code is found by (its `reference`); the record found fills the input |
| `formats` | strings |  | the codes it reads: qr, ean13, ean8, upca, upce, code128, code39, code93, itf, codabar, datamatrix, pdf417, aztec (default all) |
| `label` | template text |  | its heading (default "Scan a code") |
| `hint` | template text |  | a line of help |
| `variant` | `viewfinder` · `sheet` · `button` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="scanner"`, each with `data-part`): `root`, `label`, `hint`, `camera`, `frame`, `line`, `hit`, `controls`, `message`, `start`, `manual`, `use`, `recent`, `read`, `trigger`, `field`, `empty`.

**Accessibility:** a labelled group; each camera state is a message (blocked, no camera and errors are alerts); a read is announced in a status line; the camera controls are named buttons (the torch is pressed or not).

**Keyboard:**

- Tab reaches Turn on the camera, the camera controls, the code box and each recent scan
- typing the code and Enter uses it, as a scan would
- Escape closes the sheet or the popover

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.scanner.label`: "Scan a code"
- `el.scanner.cameraView`: "Camera view"
- `el.scanner.preparing`: "Getting the code reader ready…"
- `el.scanner.aim`: "Hold the QR code or barcode inside the frame"
- `el.scanner.close`: "Close the camera"
- `el.scanner.stop`: "Turn the camera off"
- `el.scanner.switch`: "Switch camera"
- `el.scanner.torch`: "Torch"
- `el.scanner.starting`: "Starting the camera…"
- `el.scanner.startingBody`: "If your browser asks, allow the camera."
- `el.scanner.denied`: "Camera access is blocked"
- `el.scanner.deniedBody`: "Allow the camera for this site in your browser’s settings (the icon by the address), then try again. Or type the code."
- `el.scanner.tryAgain`: "Try again"
- `el.scanner.noCamera`: "No camera found"
- `el.scanner.noCameraBody`: "This device has no camera we can use, or another app is using it. Type the code instead."
- `el.scanner.insecure`: "The camera needs a secure page"
- `el.scanner.insecureBody`: "Open this page over https to scan. You can type the code meanwhile."
- `el.scanner.unsupported`: "This browser can’t read codes"
- `el.scanner.unsupportedBody`: "Type the code below instead, or open the page in another browser."
- `el.scanner.error`: "The camera could not start"
- `el.scanner.errorBody`: "Something stopped the camera. Try again, or type the code."
- `el.scanner.offTitle`: "Scan with your camera"
- `el.scanner.offBody`: "Point the camera at a QR code or a barcode. Nothing is recorded."
- `el.scanner.turnOn`: "Turn on the camera"
- `el.scanner.read`: "Read {code}"
- `el.scanner.used`: "Using {code}"
- `el.scanner.notFound`: "No record has the code {code}. Check it and try again."
- `el.scanner.runFailed`: "That code could not be used"
- `el.scanner.copied`: "Copied"
- `el.scanner.copyFailed`: "It could not be copied"
- `el.scanner.typeInstead`: "Or type the code"
- `el.scanner.useCode`: "Use code"
- `el.scanner.recent`: "Recent scans"
- `el.scanner.clearRecent`: "Clear"
- `el.scanner.useAgain`: "Use again"
- `el.scanner.copy`: "Copy {code}"
- `el.scanner.placeholder`: "Type or scan a code"
- `el.scanner.scanWithCamera`: "Scan with the camera"
- `el.scanner.sheetHint`: "Opens the camera; you can type the code too"
- `el.scanner.noneYet`: "Codes you scan will be listed here."

### `emojiPicker`

Picks an emoji into a form's text (at the caret, or in place of a one-emoji field): search, categories, skin tones, recent picks, quick emoji, in the app's look.

Drawn by `runtime/web/el-emoji.tsx` (`ElEmojiPicker`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: chat composers, comments, status updates, mood check-ins, reactions, icons for categories.

**Simple** (35 bytes of manifest):

```json
{
  "el": "emojiPicker",
  "input": "body"
}
```

**Professional** (151 bytes):

```json
{
  "el": "emojiPicker",
  "input": "mood",
  "mode": "replace",
  "variant": "bar",
  "quick": [
    "😀",
    "🙂",
    "😐",
    "🙁",
    "😫",
    "🤒"
  ],
  "label": "How are you feeling?"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `input` | form input |  | the form text input it puts the emoji into |
| `mode` | `insert` · `replace` |  | insert at the caret (default) or replace what is there (a field holding one emoji) |
| `quick` | strings |  | the quick emoji of `bar` (default 👍 ❤️ 😂 🎉 😮 🙏) |
| `label` | template text |  | its words (default "Emoji") |
| `variant` | `popover` · `inline` · `bar` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="emojiPicker"`, each with `data-part`): `root`, `label`, `trigger`, `panel`, `bar`, `quick`, `emoji`, `more`, `chosen`, `picker`, `search`, `grid`, `category`, `footer`.

**Accessibility:** the trigger opens a dialog; the search box filters the grid of named emoji buttons; the quick row is a toolbar; a pick is announced.

**Keyboard:**

- type to search; ↑ ↓ ← → move through the grid, Enter picks
- Escape closes the popover and focus returns to the text
- in the quick row ← → Home End move, Enter picks

### `reactions`

Emoji reactions under a record (a post, a comment, an update): counts, mine highlighted, a tap adds or takes back at once (put back if refused), quick emoji and the full picker, and screen reader words like "3 people reacted with ❤️, including you".

Drawn by `runtime/web/el-reactions.tsx` (`ElReactions`). Best in: posts, comments, announcements, updates, reviews, chat-like feeds, changelogs.

**Simple** (48 bytes of manifest):

```json
{
  "el": "reactions",
  "record": "$p",
  "entity": "Post"
}
```

**Professional** (126 bytes):

```json
{
  "el": "reactions",
  "record": "$page.update",
  "entity": "Update",
  "variant": "stack",
  "quick": [
    "👏",
    "🔥",
    "❤️",
    "🎉"
  ],
  "max": 4
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) | yes | the record reacted to |
| `entity` | string |  | the record's entity (its reactions live under it); the compiler fills it from `record` |
| `quick` | strings |  | the quick emoji (default ❤️ 👍 🎉 😂 😮 🙏) |
| `max` | number |  | how many reactions show before "+n" (default 6) |
| `label` | template text |  | what the group is called for screen readers (default "Reactions") |
| `variant` | `chips` · `bar` · `stack` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "chip": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="reactions"`, each with `data-part`): `root`, `chip`, `count`, `add`, `quick`, `emoji`, `more`, `overflow`, `bar`, `counts`, `stack`, `bubble`, `total`, `list`.

**Accessibility:** a labelled group; each reaction is a toggle button (aria-pressed when it is mine) named in words with its count; the quick row is a toolbar; adding or taking back is announced.

**Keyboard:**

- Tab reaches each reaction and the add button; Enter or Space toggles
- in the quick row ← → Home End move, Enter reacts
- in the full picker type to search, arrows move, Enter reacts, Escape closes

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.reactions.label`: "Reactions"
- `el.reactions.people`: one "1 person reacted with {emoji}" · other "{n} people reacted with {emoji}"
- `el.reactions.withYou`: one "You reacted with {emoji}" · other "{n} people reacted with {emoji}, including you"
- `el.reactions.total`: one "1 reaction: show who reacted, or react" · other "{n} reactions: show them, or react"
- `el.reactions.totalYou`: one "Your reaction: show it, or change it" · other "{n} reactions, including yours: show them, or react"
- `el.reactions.youAnd`: 0 "You" · one "You and 1 other" · other "You and {n} others"
- `el.reactions.react`: "React"
- `el.reactions.yours`: "Yours"
- `el.reactions.add`: "Add a reaction"
- `el.reactions.quick`: "React with"
- `el.reactions.more`: "More emoji"
- `el.reactions.back`: "Back"
- `el.reactions.reactWith`: "React with {emoji}"
- `el.reactions.takeBack`: "Take back your {emoji}"
- `el.reactions.added`: "You reacted with {emoji}"
- `el.reactions.removed`: "Your {emoji} was taken back"
- `el.reactions.moreCount`: "+{n}"
- `el.reactions.beFirst`: "Be the first to react"
- `el.reactions.signIn`: "Sign in to react"
- `el.reactions.failed`: "Your reaction could not be saved"
- `el.reactions.retry`: "Reactions did not load: try again"

### `mediaPlayer`

Plays a video or a sound in the page with a full control bar of the kit's: play, a seek bar showing what has loaded and the time under the pointer, the time, volume and mute, speed 0.5–2×, captions (when given), picture in picture and full screen. It plays a record's video or audio field (a list of them is a playlist), a `value`, or the rows of a `source` (`media` names their field). Each person's place is remembered, so coming back offers "Resume from 3:12"; at 95% a track counts as finished and `onComplete` runs (a "lesson watched" action). Loading and "can't be played" states, the keys of common players. `theatre` is wide with the controls over the picture; `inline` is a card with the controls under the picture and the title and description below; `playlist` sets the player beside a list of tracks (the one playing marked, the next one starting by itself); `mini` is a compact bar for a podcast or a voice note (a round play button and a waveform).

Drawn by `runtime/web/el-player.tsx` (`ElMediaPlayer`). Best in: lesson videos and courses, podcasts and episodes, voice notes, product demos, recorded talks, music tracks.

**Simple** (60 bytes of manifest):

```json
{
  "el": "mediaPlayer",
  "record": "$page.lesson",
  "field": "video"
}
```

**Professional** (255 bytes):

```json
{
  "el": "mediaPlayer",
  "variant": "playlist",
  "source": {
    "entity": "Lesson",
    "where": {
      "course": "$page.course"
    },
    "sort": "position:asc"
  },
  "media": "video",
  "as": "l",
  "title": "{$l.title}",
  "text": "{$l.summary}",
  "cover": "$l.poster",
  "onComplete": {
    "procedure": "markWatched"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose video or audio it plays |
| `field` | field of the record (file, video, audio) |  | its video or audio field ("video", "audio", or a list of them: a playlist) |
| `value` | value |  | or a file to play: a URL or a file value |
| `kind` | `video` · `audio` |  | video or audio, when the file doesn't say (default: worked out from the file) |
| `label` | template text |  | its title (default: the file's name, or each row's `title`) |
| `description` | template text |  | a line or two under it (inline) |
| `poster` | value |  | a picture shown before it plays (a video) or as its cover (a sound): a URL or an image field, e.g. "$page.lesson.poster" |
| `captions` | value |  | a WebVTT captions file (a URL or a file field): a Captions button turns them on |
| `source` | data source |  | or the rows to play, one track each (with `media`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `media` | field of the rows (file, video, audio) |  | each row's video or audio field (with `source`) |
| `title` | row template |  | each track's title (with `source`) |
| `text` | row template |  | a line about each track (with `source`) |
| `cover` | row value |  | each track's picture in the playlist (with `source`) |
| `onComplete` | action |  | runs once when someone reaches 95% of a track (e.g. "mark lesson watched"), on that track's row or the record |
| `autoplayNext` | boolean |  | a playlist goes on to the next track when one ends (default on) |
| `resume` | boolean |  | remember where each person stopped and offer to resume (default on) |
| `variant` | `theatre` · `inline` · `playlist` · `mini` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "frame": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="mediaPlayer"`, each with `data-part`): `root`, `frame`, `media`, `controls`, `seek`, `progress`, `hoverTime`, `play`, `bigPlay`, `prev`, `next`, `mute`, `volume`, `time`, `speed`, `menu`, `captions`, `pip`, `fullscreen`, `titleBar`, `loading`, `error`, `resume`, `done`, `badge`, `cover`, `title`, `description`, `body`, `list`, `item`, `nowPlaying`.

**Accessibility:** a region named for the track (role description "media player"); the seek bar is a slider whose value reads "1:02 of 4:10"; play, mute, captions and picture-in-picture are buttons that say their state; speed is a menu of radio items; volume, speed and seeking are announced in a status line; playlist items mark the one playing with aria-current; errors are alerts.

**Keyboard:**

- Space or K plays and pauses; ← → skip 5 seconds, J L 10 seconds; ↑ ↓ volume; M mutes; F full screen; C captions; 0–9 jump to 0–90%; Home / End the start and the end; < > slower and faster; Shift+N / Shift+P the next and previous track
- on the seek bar ← → ↑ ↓ 5 seconds, Page Up / Page Down 10 seconds, Home / End
- in the speed menu ↑ ↓ move, Enter chooses, Escape closes

### `pdfViewer`

A PDF read in the page (a record's pdf or file field, or a `value` URL), drawn page by page in the browser by PDF.js — only the pages near the view are drawn. Go to a page, zoom (fit the width, fit the page, or a percentage), search its words (highlighted on the page), download it or open it in a new tab; a password is asked for when it has one. Skeleton pages while it opens, and a clear message with the download when it can't be opened. `frame` is one scrolling column of pages in a bordered frame with a toolbar; `pages` shows one page at a time like a reader, with large previous / next buttons and a page counter; `thumbnails` sets a rail of small pages beside the pages.

Drawn by `runtime/web/el-pdf.tsx` (`ElPdfViewer`). Best in: contracts, handbooks and course notes, invoices and statements, menus, reports, signed forms.

**Simple** (63 bytes of manifest):

```json
{
  "el": "pdfViewer",
  "record": "$page.contract",
  "field": "document"
}
```

**Professional** (126 bytes):

```json
{
  "el": "pdfViewer",
  "record": "$page.course",
  "field": "handbook",
  "variant": "thumbnails",
  "label": "Course handbook",
  "height": "80vh"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose PDF it shows |
| `field` | string |  | its pdf field ("pdf") or file field |
| `value` | value |  | or a PDF to show: a URL or a file value |
| `label` | template text |  | its title (default: the field's label, or the file's name) |
| `height` | string |  | its height: a class ("h-[70vh]") or CSS ("80vh", "48rem") |
| `download` | boolean |  | offer a download button (default on) |
| `variant` | `frame` · `pages` · `thumbnails` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="pdfViewer"`, each with `data-part`): `root`, `toolbar`, `title`, `counter`, `prev`, `next`, `zoom`, `searchToggle`, `download`, `open`, `search`, `scroller`, `stage`, `page`, `thumb`, `rail`, `error`, `password`.

**Accessibility:** a region named for the document; each page is an image named "Page 3 of 12" with its words selectable over it; the toolbar is a labelled toolbar, the page box a text field, the zoom a select; page changes, zoom and search results are announced; thumbnails mark the page in view with aria-current.

**Keyboard:**

- Page Down / Page Up the next and previous page (`pages`: ← → too); Home / End the first and last page
- ⌘/Ctrl + and − zoom, ⌘/Ctrl 0 fits again; ⌘/Ctrl F searches
- in the search box Enter the next match, Shift+Enter the one before, Escape closes

### `stories`

Short updates told in pictures, as in Instagram: the rows of a `source` (a picture, a caption, a time), grouped by person or topic (`group`), each group ringed while it has stories this person hasn't seen. Opening one fills the screen: a bar per story fills as it plays (5 seconds each), then the next, and the next group after the last; tap or press → / ← to move, hold or hover the caption to pause, swipe down or Escape to close. Seen stories are remembered per person. `circles` is round faces in a scrolling row; `cards` is tall rounded cards with each group's picture; `strip` is one wide banner with the newest story and dots for the next few.

Drawn by `runtime/web/el-stories.tsx` (`ElStories`). Best in: daily updates from a team or a class, a shop's new arrivals, an event's moments, a community's posts.

**Simple** (82 bytes of manifest):

```json
{
  "el": "stories",
  "source": {
    "entity": "Update"
  },
  "image": "photo",
  "title": "{$p.title}"
}
```

**Professional** (287 bytes):

```json
{
  "el": "stories",
  "variant": "cards",
  "source": {
    "entity": "Story",
    "where": {
      "published": true
    },
    "limit": 40
  },
  "as": "s",
  "image": "photo",
  "title": "{$s.title}",
  "text": "{$s.caption}",
  "at": "postedAt",
  "group": "author",
  "avatar": "$s.author.avatar",
  "to": {
    "page": "post",
    "params": {
      "id": "$s.id"
    }
  },
  "duration": 6
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the stories (the newest 60 unless the source says `limit`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `image` | field of the rows (file, string, image) |  | each story's picture (an image field, or a text field holding a URL) |
| `title` | row template |  | each story's title |
| `text` | row template |  | its caption |
| `at` | field of the rows (date, datetime) |  | when it was posted (a date-time; default createdAt): the newest come first |
| `group` | field of the rows |  | groups stories by this field (a person, a topic): one circle each (default: each story its own) |
| `avatar` | row value |  | the group's face (default: its first picture) |
| `to` | row link |  | a "See more" link on each story |
| `duration` | number |  | seconds each story plays (default 5) |
| `label` | template text |  | what the row of stories is called, for screen readers (default "Stories") |
| `variant` | `circles` · `cards` · `strip` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="stories"`, each with `data-part`): `root`, `list`, `item`, `ring`, `name`, `banner`, `title`, `text`, `dots`, `viewer`, `story`, `image`, `textStory`, `progress`, `pause`, `close`, `caption`, `more`.

**Accessibility:** a labelled region; each group is a button named by who, how many stories and whether they are new; the viewer is a modal dialog titled by the group, announcing "Story 2 of 5" and each caption; the pause button says its state; with reduced motion stories wait to be moved on.

**Keyboard:**

- Tab reaches the row; ← → Home End move along it; Enter opens
- in the viewer → ← the next and previous story, ↓ ↑ the next and previous group, Space or K pauses, Escape closes and gives focus back

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.stories.label`: "Stories"
- `el.stories.viewer`: "stories"
- `el.stories.help`: "Tap or press the right arrow for the next story, the left arrow for the one before. Space pauses, Escape closes."
- `el.stories.openGroup`: "{name}, {count} stories"
- `el.stories.openGroupNew`: "{name}, {count} stories, new"
- `el.stories.openStory`: "Open story: {title}"
- `el.stories.storyOf`: "Story {at} of {count}: {title}"
- `el.stories.prevGroup`: "Previous"
- `el.stories.nextGroup`: "Next"
- `el.stories.pause`: "Pause"
- `el.stories.play`: "Play"
- `el.stories.close`: "Close stories"
- `el.stories.seeMore`: "See more"
- `el.stories.new`: "New"
- `el.stories.watch`: "Watch"
- `el.stories.latest`: "Latest stories"
- `el.stories.showLatest`: "Show story {at} of {count}"
- `el.stories.other`: "Other"
- `el.stories.imageFailed`: "This picture can't be shown"
- `el.stories.loading`: "Loading stories…"
- `el.stories.empty`: "No stories yet"
- `el.stories.failed`: "The stories couldn't be loaded"

### `feed`

Posts as a social feed that keeps going: the rows of a `source` arrive page by page through the list API's cursor (never repeating a post as the feed grows), the next page loading as the end comes into view or with "Load more". Each post shows its author and face, how long ago, its words (long ones fold), its pictures, a like button with the count (one per person; double-tap a picture to like) and a link to its comments; posts made while the feed is open wait behind a "New posts" pill. Empty, error and end states. `cards` is a card per post with full-width pictures; `compact` is a dense list with a small picture on the right; `media` is an image-first grid whose words come up on hover or focus.

Drawn by `runtime/web/el-feed.tsx` (`ElFeed`). Best in: a community wall, a class or team feed, a shop's news, a club's photo stream, a project's updates.

**Simple** (76 bytes of manifest):

```json
{
  "el": "feed",
  "source": {
    "entity": "Post"
  },
  "text": "{$p.body}",
  "at": "createdAt"
}
```

**Professional** (323 bytes):

```json
{
  "el": "feed",
  "variant": "cards",
  "source": {
    "entity": "Post",
    "where": {
      "group": "$page.group"
    }
  },
  "as": "p",
  "author": "{$p.author.name}",
  "avatar": "$p.author.avatar",
  "title": "{$p.title}",
  "text": "{$p.body}",
  "image": "photos",
  "at": "postedAt",
  "comments": "$p.commentCount",
  "to": {
    "page": "post",
    "params": {
      "id": "$p.id"
    }
  },
  "limit": 10,
  "live": 30
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the posts (newest first by `at` unless the source says `sort`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `title` | row template |  | a post's title |
| `text` | row template |  | its words |
| `image` | field of the rows (file, string, image) |  | its picture or pictures (an image field, a list of them, or a URL text field) |
| `author` | row template |  | who posted it |
| `avatar` | row value |  | their face (an image) |
| `at` | field of the rows (date, datetime) |  | when it was posted (default createdAt) |
| `to` | row link |  | the post's own page (its comments) |
| `comments` | row value |  | how many comments it has (a number field) |
| `like` | boolean |  | a like button with the count (default on; signed-in people like) |
| `limit` | number |  | posts per page (default 10) |
| `live` | number |  | look for new posts every N seconds while the live channel is down (default 30) |
| `label` | template text |  | what the feed is called, for screen readers (default "Posts") |
| `variant` | `cards` · `compact` · `media` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="feed"`, each with `data-part`): `root`, `list`, `post`, `head`, `author`, `time`, `title`, `text`, `media`, `actions`, `like`, `comments`, `overlay`, `newPosts`, `more`, `end`.

**Accessibility:** the WAI-ARIA feed pattern: role feed (busy while loading) of articles with aria-posinset / aria-setsize, each named by its author and described by its words; the like button is a toggle that reads its count; loading more is announced.

**Keyboard:**

- Page Down / Page Up move between posts
- Ctrl+End leaves the feed (to Load more), Ctrl+Home goes back to its start
- Tab reaches each post's like, comments and "Show more"; Enter on "Load more" loads the next page

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.feed.label`: "Posts"
- `el.feed.post`: "Post"
- `el.feed.like`: "Like"
- `el.feed.signInToLike`: "Sign in to like"
- `el.feed.likes`: one "{n} like" · other "{n} likes"
- `el.feed.likeFailed`: "That like didn't save. Try again."
- `el.feed.comments`: one "{n} comment" · other "{n} comments"
- `el.feed.openComments`: "Comments"
- `el.feed.photos`: "{count} photos"
- `el.feed.photoOf`: "Photo {at} of {count}: {title}"
- `el.feed.showMore`: "Show more"
- `el.feed.showLess`: "Show less"
- `el.feed.newPosts`: "New posts"
- `el.feed.newCount`: one "{n} new post" · other "{n} new posts"
- `el.feed.loadMore`: "Load more"
- `el.feed.loadingMore`: "Loading more…"
- `el.feed.moreFailed`: "More posts couldn't be loaded."
- `el.feed.caughtUp`: "You're all caught up"
- `el.feed.loading`: "Loading posts…"
- `el.feed.failed`: "The posts couldn't be loaded"
- `el.feed.retry`: "Try again"
- `el.feed.empty`: "Nothing posted yet"
- `el.feed.emptyHint`: "New posts will show up here."

### `qrCode`

A QR code drawn in the page (never by an outside service) for a page of the app — `to`, made a full address so a phone can open it — or for any text (`value`); coloured by the theme, downloadable as SVG or PNG, printable alone with its caption, its link copyable. `card` frames the code with its title, caption and actions; `badge` is a small code beside its words, for a line or a sidebar; `ticket` is a tear-off ticket: the title and details on the stub, a dashed tear line, the code on the other side.

Drawn by `runtime/web/el-codes.tsx` (`ElQrCode`). Best in: event tickets and check-in, table ordering, sharing a page or a listing, Wi-Fi at a venue, a product's page on its box.

**Simple** (72 bytes of manifest):

```json
{
  "el": "qrCode",
  "to": {
    "page": "ticket",
    "params": {
      "id": "$page.ticket.id"
    }
  }
}
```

**Professional** (298 bytes):

```json
{
  "el": "qrCode",
  "variant": "ticket",
  "to": {
    "page": "checkIn",
    "params": {
      "code": "$page.booking.code"
    }
  },
  "label": "{$page.booking.event.title}",
  "caption": "Show this at the door",
  "details": [
    {
      "label": "Date",
      "value": "{date:$page.booking.startsAt}"
    },
    {
      "label": "Seat",
      "value": "{$page.booking.seat}"
    }
  ],
  "size": "md"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `to` | page link |  | the page it opens (made a full address) |
| `value` | value |  | or the text it holds (a code, a URL, a Wi-Fi string) |
| `label` | template text |  | its title (default "Scan to open") |
| `caption` | template text |  | a line under it (what scanning does) |
| `size` | `sm` · `md` · `lg` |  | how large the code is (default md) |
| `download` | boolean |  | offer it as a PNG and an SVG (default on) |
| `print` | boolean |  | a Print button that prints just the code and its words (default on) |
| `copy` | boolean |  | a Copy link button (default on with `to`) |
| `details` | list of objects |  | ticket: rows on the stub (date, seat, gate) |
| `details[].label` | template text | yes | its name |
| `details[].value` | template text | yes | what it says |
| `variant` | `card` · `badge` · `ticket` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "code": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="qrCode"`, each with `data-part`): `root`, `code`, `title`, `caption`, `actions`, `download`, `print`, `copy`, `stub`, `divider`, `side`, `details`.

**Accessibility:** the code is an image named "QR code: <title>"; the actions are labelled buttons; copying and failures are announced.

**Keyboard:**

- Tab reaches Download, Print and Copy; Enter or Space runs them

### `barcode`

One barcode (CODE128 by default, EAN-13, UPC-A or CODE39) for a value or a record's field, drawn in the page in the theme's colours, with its digits; a value the format can't hold says so. Downloadable and printable. `plain` is the bars and a caption; `framed` is a card with its label and actions; `tag` is a hanging price tag, punched at the top, with a large price.

Drawn by `runtime/web/el-codes.tsx` (`ElBarcode`). Best in: product SKUs, stock and asset tags, parcel and order numbers, library cards, membership cards.

**Simple** (44 bytes of manifest):

```json
{
  "el": "barcode",
  "value": "$page.product.sku"
}
```

**Professional** (197 bytes):

```json
{
  "el": "barcode",
  "variant": "tag",
  "value": "$page.product.ean",
  "format": "EAN13",
  "label": "{$page.product.name}",
  "extra": "{money:$page.product.priceCents}",
  "caption": "{$page.product.size}",
  "print": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `value` | value | yes | what it encodes: text or a field, e.g. "$page.product.sku" |
| `format` | `CODE128` · `EAN13` · `UPC` · `CODE39` |  | the symbology (default CODE128; EAN13 needs 12–13 digits, UPC 11–12) |
| `label` | template text |  | a title over it (the product's name) |
| `caption` | template text |  | a line under it |
| `extra` | template text |  | a large line (a price) on the tag |
| `size` | `sm` · `md` · `lg` |  | how large it is (default md) |
| `showValue` | boolean |  | the digits under the bars (default on) |
| `download` | boolean |  | offer it as a PNG and an SVG (default on for framed) |
| `print` | boolean |  | a Print button that prints just the barcode (default on for framed) |
| `variant` | `plain` · `framed` · `tag` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "tag": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="barcode"`, each with `data-part`): `root`, `tag`, `hole`, `title`, `extra`, `code`, `caption`, `actions`, `download`, `print`.

**Accessibility:** the bars are an image named by the format and the value; a value that can't be drawn is an image named so.

**Keyboard:**

- Tab reaches Download and Print; Enter or Space runs them

### `labels`

A printable sheet of labels from the rows of a `source`: each with a barcode or a QR code of a field (`code`), a title, a few lines and a price, at Avery-like sizes (small 38 × 21 mm, medium 63.5 × 38 mm, shipping 99 × 139 mm), several copies each if asked. Print shows the labels alone, on the right paper, nothing of the app around them. `sheet` is a grid of labels like a label sheet (`per` across); `roll` is one label after another, as a label printer's roll (each prints on its own label); `cards` is shelf-edge cards with a large price.

Drawn by `runtime/web/el-codes.tsx` (`ElLabels`). Best in: shelf and price labels, stock and bin labels, asset tags, parcel and shipping labels, name badges with a code.

**Simple** (78 bytes of manifest):

```json
{
  "el": "labels",
  "source": {
    "entity": "Product"
  },
  "code": "sku",
  "title": "{$p.name}"
}
```

**Professional** (239 bytes):

```json
{
  "el": "labels",
  "variant": "cards",
  "source": {
    "entity": "Product",
    "where": {
      "active": true
    }
  },
  "as": "p",
  "code": "ean",
  "format": "EAN13",
  "title": "{$p.name}",
  "text": "{$p.size} · {$p.colour}",
  "extra": "{money:$p.priceCents}",
  "size": "medium",
  "copies": 2
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the rows to label (up to 120 unless the source says `limit`) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `code` | field of the rows (string, int) | yes | the field each label encodes (a SKU, an id, a code) |
| `symbol` | `barcode` · `qr` |  | a barcode (default) or a QR code |
| `format` | `CODE128` · `EAN13` · `UPC` · `CODE39` |  | the barcode's symbology (default CODE128) |
| `title` | row template |  | each label's title |
| `text` | row template |  | a line or two under it |
| `extra` | row template |  | a large line: a price |
| `link` | row link |  | qr: each label opens this page (instead of holding the code) |
| `per` | number |  | labels across a sheet: 2, 3 or 4 (default by size) |
| `size` | `small` · `medium` · `shipping` |  | the label size (default medium) |
| `copies` | number |  | copies of each label (default 1, up to 20) |
| `printButton` | boolean |  | the Print button (default on) |
| `label` | template text |  | what the sheet is called, for screen readers (default "Labels") |
| `variant` | `sheet` · `roll` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="labels"`, each with `data-part`): `root`, `toolbar`, `print`, `sheet`, `label`, `title`, `lines`, `extra`, `perforation`.

**Accessibility:** a labelled region; each label is an article whose code is an image named by its value; the count of labels is shown before printing.

**Keyboard:**

- Tab reaches the Print button; Enter prints (the browser offers Save as PDF)

### `plan`

Things placed on a layout — tables on a floor, desks in an office, seats in a hall, rooms on a storey — drawn to scale from rows that keep their own place (`x`, `y`, and optionally `w`, `h`, `shape`, `rotation`). `edit` moves them by dragging (snapped to a grid) or the keyboard, resizes them by their handles, turns them, deletes them and adds new ones from a palette, each change saved on the row at once; `pick` chooses one or several (taken ones refused and said so; in a form the id(s) go into an `input`); `view` shows details on hover or focus and opens each one's page. Pan, pinch and zoom, fit to view, sections (`group`) shown one at a time, a minimap and a floor-plan picture under it all. `blueprint` is a drawing board with grid lines and outlined shapes; `filled` soft shapes on a plain canvas with the legend above; `list` the plan with a list of the same items beside it (under it on a phone).

Drawn by `runtime/web/el-plan.tsx` (`ElPlan`). Best in: restaurant tables (EMBER), desk booking (FOUNDRY), event seating and tickets (AFTERGLOW), studio spots (VOLT), parking bays, warehouse slots, room maps.

**Simple** (61 bytes of manifest):

```json
{
  "el": "plan",
  "source": {
    "entity": "Table"
  },
  "label": "{$p.name}"
}
```

**Professional** (286 bytes):

```json
{
  "el": "plan",
  "variant": "list",
  "mode": "pick",
  "source": {
    "entity": "Table",
    "where": {
      "venue": "$page.venue"
    }
  },
  "as": "t",
  "x": "x",
  "y": "y",
  "w": "w",
  "h": "h",
  "shape": "shape",
  "rotation": "rotation",
  "label": "{$t.name}",
  "capacity": "seats",
  "status": "status",
  "group": "zone",
  "input": "table",
  "minimap": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the things on the plan (each row one table, desk, seat or room) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `x` | field of the rows (int) |  | each row's left edge, in layout units (default "x") |
| `y` | field of the rows (int) |  | each row's top edge, in layout units (default "y") |
| `w` | field of the rows (int) |  | its width (default: by shape) |
| `h` | field of the rows (int) |  | its height (default: by shape) |
| `shape` | field of the rows (enum, string) |  | its shape: rect, round or seat (an enum or text field; values containing "round" or "seat" are read so) |
| `rotation` | field of the rows (int) |  | how far it is turned, in degrees |
| `label` | row template |  | the name drawn inside it (default: the record's name) |
| `capacity` | field of the rows (int) |  | how many it seats (chairs are drawn round tables of up to twelve) |
| `status` | field of the rows (enum, boolean, string) |  | whether it is free or taken: an enum, a yes/no (yes = taken), a text field or the workflow state |
| `taken` | strings |  | the `status` values that mean taken (default: booked, taken, occupied, reserved, held, sold, closed …) |
| `group` | field of the rows (enum, string, relation) |  | the section it is in (a zone, a room, a floor): chips show one section at a time |
| `mode` | `edit` · `pick` · `view` |  | edit (move, resize, turn, add, delete), pick (choose) or view (default) |
| `create` | boolean |  | edit: a palette adds new items in the middle of the view (when the viewer may create rows) |
| `remove` | boolean |  | edit: items can be deleted (default on when the viewer may delete rows; false turns it off) |
| `input` | form input |  | pick, in a form: the input the chosen id goes into (a list of ids with `multiple`) |
| `multiple` | boolean |  | pick: several can be chosen |
| `max` | value (number) |  | pick with `multiple`: at most this many (a party's size) |
| `to` | row link |  | view: the page an item opens |
| `background` | value (string) |  | a floor-plan picture drawn under the items at its own size (one pixel = one layout unit) |
| `grid` | number |  | the grid step items snap to and arrow keys move by, in layout units (default 8) |
| `minimap` | boolean |  | a small map of the whole plan in a corner, with the part in view |
| `height` | string |  | the canvas height: a class ("h-96") or CSS ("60vh"); default 28rem |
| `variant` | `blueprint` · `filled` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="plan"`, each with `data-part`): `root`, `header`, `canvas`, `grid`, `background`, `section`, `item`, `handle`, `details`, `legend`, `groups`, `toolbar`, `palette`, `readonly`, `zoom`, `minimap`, `side`, `list`, `row`, `empty`, `error`.

**Accessibility:** the plan is a group (pick: a listbox of options, aria-multiselectable with `multiple`; taken ones aria-disabled) with one tab stop (roving tabindex); each item names itself, its status, seats and section and is described by the keys that work on it; moves, picks and refusals are announced in a polite status line; the list variant repeats every item as a list (buttons, links or options) synced with the plan.

**Keyboard:**

- Tab reaches the tools, then the plan (one stop); arrow keys go to the nearest item that way, Home / End the first and last
- pick: Enter or Space chooses or un-chooses the item; view: Enter opens its page
- edit: arrow keys move it a grid step (Ctrl / ⌘: four), Shift + arrows resize it, R turns it 15° (Shift + R back), Delete removes it, Alt + arrows go to the next item, Escape lets go
- + / − zoom, 0 fits the plan in view; ctrl + wheel or a pinch zooms, dragging the background pans

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.plan.label`: "Floor plan"
- `el.plan.list`: "Items on the plan"
- `el.plan.loading`: "Loading the plan…"
- `el.plan.error`: "The plan could not be loaded."
- `el.plan.empty`: "Nothing is on the plan yet."
- `el.plan.emptyEdit`: "Add the first one from the tools above."
- `el.plan.zoom`: "Zoom"
- `el.plan.zoomIn`: "Zoom in"
- `el.plan.zoomOut`: "Zoom out"
- `el.plan.fit`: "Fit to view"
- `el.plan.legend`: "Legend"
- `el.plan.free`: "Free"
- `el.plan.taken`: "Taken"
- `el.plan.chosen`: "Chosen"
- `el.plan.unplaced`: "Not placed yet"
- `el.plan.groups`: "Sections"
- `el.plan.all`: "All"
- `el.plan.noGroup`: "Elsewhere"
- `el.plan.capacity`: one "{n} seat" · other "{n} seats"
- `el.plan.count`: one "{n} item" · other "{n} items"
- `el.plan.chosenCount`: one "{n} chosen" · other "{n} chosen"
- `el.plan.palette`: "Add to the plan"
- `el.plan.add`: "Add a {shape}"
- `el.plan.shapeRect`: "Table"
- `el.plan.shapeRound`: "Round table"
- `el.plan.shapeSeat`: "Seat"
- `el.plan.size`: "{w} × {h}"
- `el.plan.rotate`: "Turn 15°"
- `el.plan.delete`: "Delete"
- `el.plan.readOnly`: "View only"
- `el.plan.movable`: "movable item"
- `el.plan.openHint`: "Press Enter to open"
- `el.plan.editHint`: "Arrow keys move it, Shift with the arrows resizes it, R turns it, Delete removes it. Alt with the arrows goes to the next item."
- `el.plan.pickHint`: "Arrow keys move between items; Enter or Space chooses one."
- `el.plan.viewHint`: "Arrow keys move between items; Enter opens one."
- `el.plan.moved`: "{name} moved"
- `el.plan.resized`: "{name} is now {w} by {h}"
- `el.plan.rotated`: "{name} turned to {deg}°"
- `el.plan.deleted`: "{name} deleted"
- `el.plan.created`: "A {name} was added in the middle of the view"
- `el.plan.picked`: "{name} chosen"
- `el.plan.unpicked`: "{name} no longer chosen"
- `el.plan.isTaken`: "{name} is taken"
- `el.plan.max`: "You can choose at most {n}"

### `whiteboard`

A free canvas of notes, each a row keeping its place (`x`, `y`), its words (`text`, written in place), its colour (a theme tone) and, for a mind map, the note it hangs from (`link`): drag notes or move them with the keys, double-click (or N) to add one, a colour menu, link and unlink, add a linked note, delete with undo, pan, pinch and zoom, fit to view — every change saved on the row at once and put back if refused. `board` is dotted paper with square sticky notes; `mindmap` rounded nodes joined left to right by curves, with "Tidy" laying the tree out from its roots; `columns` the notes in lanes by `group` (an outline that reads well on a phone and to a screen reader), dragged between lanes.

Drawn by `runtime/web/el-whiteboard.tsx` (`ElWhiteboard`). Best in: retrospectives and brainstorms, mind maps, mood boards, planning walls, lesson boards, a kanban of ideas.

**Simple** (60 bytes of manifest):

```json
{
  "el": "whiteboard",
  "source": {
    "entity": "Note"
  },
  "text": "text"
}
```

**Professional** (175 bytes):

```json
{
  "el": "whiteboard",
  "variant": "mindmap",
  "source": {
    "entity": "Note",
    "where": {
      "board": "$page.board"
    }
  },
  "x": "x",
  "y": "y",
  "text": "text",
  "color": "color",
  "link": "parent",
  "group": "lane"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the notes |
| `x` | field of the rows (int) |  | each note's left edge (default "x") |
| `y` | field of the rows (int) |  | each note's top edge (default "y") |
| `w` | field of the rows (int) |  | its width (board) |
| `h` | field of the rows (int) |  | its height (board) |
| `text` | field of the rows (string, text) |  | the words on the note, written in place (default "text", else "title") |
| `color` | field of the rows (string, enum) |  | its colour: a text field keeps the tone's name, a colour field its #rrggbb, an enum its value |
| `link` | field of the rows (relation) |  | the note it hangs from: a relation to the same entity (a line joins them) |
| `group` | field of the rows (enum, string, relation) |  | its lane in `columns`: an enum, a text field or a relation |
| `create` | boolean |  | notes can be added (default on when the viewer may create rows; false turns it off) |
| `edit` | boolean |  | notes can be moved, written in, coloured, linked and deleted (default on when the viewer may update rows; false: read only) |
| `height` | string |  | the canvas height: a class ("h-96") or CSS ("70vh"); default 30rem |
| `variant` | `board` · `mindmap` · `columns` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "canvas": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="whiteboard"`, each with `data-part`): `root`, `canvas`, `note`, `text`, `link`, `toolbar`, `colours`, `zoom`, `readonly`, `lanes`, `lane`, `laneTitle`, `add`, `empty`, `error`.

**Accessibility:** each note is a focusable group with the role description "note", named by its words and the note it links to and described by the keys that work on it; the toolbar is a toolbar, the colour menu a radio group; moves, links, saves and deletes are announced in a polite status line; columns are labelled sections and moving between them uses the kit's announced keyboard drag.

**Keyboard:**

- Tab reaches the toolbar, then each note; Alt + arrow keys go to the nearest note that way
- arrow keys move the focused note (Shift: further); Enter writes in it (Enter keeps the words, Shift + Enter a new line, Escape gives up)
- C opens the colour menu (arrow keys, Enter), L links the note to the next one chosen, A adds a linked note, Delete removes it (undo in the message)
- N adds a note in the middle of the view; + / − zoom, 0 fits everything; columns: ↑ ↓ ← → move between notes, Space picks a note up and the arrows carry it between lanes

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.whiteboard.tools`: "Board tools"
- `el.whiteboard.note`: "note"
- `el.whiteboard.notes`: "Notes"
- `el.whiteboard.noGroup`: "Not sorted"
- `el.whiteboard.text`: "The note’s words"
- `el.whiteboard.untitled`: "An empty note"
- `el.whiteboard.newNote`: "New note"
- `el.whiteboard.loading`: "Loading the board…"
- `el.whiteboard.error`: "The board could not be loaded."
- `el.whiteboard.empty`: "The board is empty."
- `el.whiteboard.emptyHint`: "Double-click the board, or press N, to add a note."
- `el.whiteboard.emptyLane`: "Add a note to a lane to start."
- `el.whiteboard.readOnly`: "View only"
- `el.whiteboard.add`: "Add a note"
- `el.whiteboard.addTo`: "Add to {lane}"
- `el.whiteboard.addLinked`: "Add a linked note"
- `el.whiteboard.tidy`: "Tidy"
- `el.whiteboard.tidied`: "The notes are laid out as a tree"
- `el.whiteboard.colour`: "Colour"
- `el.whiteboard.coloured`: "The note is now {colour}"
- `el.whiteboard.toneWarm`: "Warm"
- `el.whiteboard.toneFresh`: "Fresh"
- `el.whiteboard.toneBrand`: "Brand"
- `el.whiteboard.toneBold`: "Bold"
- `el.whiteboard.toneAccent`: "Accent"
- `el.whiteboard.tonePlain`: "Plain"
- `el.whiteboard.link`: "Link to another note"
- `el.whiteboard.unlink`: "Remove the link"
- `el.whiteboard.unlinked`: "The link is removed"
- `el.whiteboard.linkStart`: "Choose the note to link to (Escape cancels)"
- `el.whiteboard.linkCancelled`: "Linking cancelled"
- `el.whiteboard.linked`: "“{a}” now hangs from “{b}”"
- `el.whiteboard.linkedTo`: "linked to “{b}”"
- `el.whiteboard.loop`: "That would make a loop of links"
- `el.whiteboard.delete`: "Delete the note"
- `el.whiteboard.deleted`: "Note deleted"
- `el.whiteboard.undo`: "Undo"
- `el.whiteboard.restored`: "Note restored"
- `el.whiteboard.saved`: "Note saved"
- `el.whiteboard.added`: "A note was added; type its words, then Enter"
- `el.whiteboard.moved`: "Note moved"
- `el.whiteboard.movedTo`: "Note moved to {lane}"
- `el.whiteboard.lifted`: "Note picked up in {lane}. Arrow keys move it; Space puts it down; Escape puts it back."
- `el.whiteboard.over`: "{lane}, place {n}"
- `el.whiteboard.dropped`: "Note put down in {lane}"
- `el.whiteboard.dropCancelled`: "The note went back"
- `el.whiteboard.hint`: "Arrow keys move the note (Shift: further), Alt with the arrows goes to the next note. Enter writes in it, C picks a colour, L links it, A adds a linked note, Delete removes it."
- `el.whiteboard.hintRead`: "Alt with the arrow keys goes to the next note."
- `el.whiteboard.hintColumns`: "Arrow keys go between notes and lanes. Space picks a note up to move it; Enter writes in it; C picks a colour; Delete removes it."

### `tree`

Records in a hierarchy (a relation to the same entity: a manager, a parent folder, a parent category) that open and close: an indented outline with guide lines like a file tree, an org chart of boxes joined top-down (laid out by dagre, panned and zoomed, subtrees folded), or Finder-like columns, one per level along the chosen path. Child counts, a search that keeps the matches and the path to them, and, when `move` is on and the viewer may edit, re-parenting by dragging or with the keyboard (saved at once, refused moves put back).

Drawn by `runtime/web/el-tree.tsx` (`ElTree`). Best in: org charts and reporting lines, folders and documents, product categories, a site map, a bill of materials, family trees.

**Simple** (61 bytes of manifest):

```json
{
  "el": "tree",
  "source": {
    "entity": "Person"
  },
  "parent": "manager"
}
```

**Professional** (259 bytes):

```json
{
  "el": "tree",
  "variant": "org",
  "source": {
    "entity": "Person",
    "sort": "name:asc"
  },
  "parent": "manager",
  "as": "p",
  "title": "{$p.name}",
  "text": "{$p.role}",
  "avatar": "$p.avatarUrl",
  "badge": "{$p.team}",
  "to": {
    "page": "person",
    "params": {
      "id": "$p.id"
    }
  },
  "expanded": 2,
  "move": true
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the records (all of them: the tree reads up to `limit`, default 200) |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `parent` | field of the rows (relation) |  | the relation to the same entity that names each record's parent (default: the entity's first such relation) |
| `title` | row template |  | an item's name (default: the record's name) |
| `text` | row template |  | a line under the name (a role, a path) |
| `avatar` | row value |  | a photo (URL) or a name shown as initials |
| `badge` | row template |  | a small tag beside the name (a team, a status) |
| `to` | row link |  | the page an item opens (Enter, or a click) |
| `expanded` | number |  | how many levels are open at the start (default 1; the org chart 2) |
| `move` | boolean |  | whoever may edit the records can move one under another: drag it, or pick it up with Ctrl+X |
| `search` | boolean |  | a search box that keeps the matches and the path to them (default true) |
| `height` | string |  | the org chart's and the columns' height: a class ("h-96") or CSS ("60vh") |
| `variant` | `outline` · `org` · `folders` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="tree"`, each with `data-part`): `root`, `toolbar`, `search`, `status`, `tree`, `item`, `guide`, `toggle`, `avatar`, `title`, `text`, `badge`, `count`, `handle`, `canvas`, `link`, `zoom`, `columns`, `column`, `columnHead`, `moving`, `drop`, `ghost`, `empty`, `error`.

**Accessibility:** a tree (WAI-ARIA tree pattern): treeitems with aria-level, aria-setsize, aria-posinset and aria-expanded, one tab stop (roving tabindex); the search results' count, moves and refusals are announced in a polite status line; the org chart's zoom buttons sit outside the tree.

**Keyboard:**

- Tab reaches the search box, then the tree (one stop); ↑ ↓ move between items (columns: within a column)
- → opens an item, then goes into it; ← closes it, then goes to its parent; Home / End the first and last; * opens every sibling
- Enter opens the item's page (or opens and closes it); Space opens and closes; typing a name's first letters jumps to it
- with `move`: Ctrl+X (⌘X) picks the item up, Ctrl+V (⌘V) puts it inside the focused item, Ctrl+Shift+V beside it, Escape cancels

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.tree.label`: "Tree"
- `el.tree.search`: "Search"
- `el.tree.matches`: one "{n} match" · other "{n} matches"
- `el.tree.noMatches`: "Nothing matches “{q}”"
- `el.tree.empty`: "Nothing here yet"
- `el.tree.error`: "This could not be loaded. Try again in a moment."
- `el.tree.loading`: "Loading"
- `el.tree.children`: one "{n} under it" · other "{n} under it"
- `el.tree.more`: one "{n} more" · other "{n} more"
- `el.tree.expand`: "Open {name}"
- `el.tree.collapse`: "Close {name}"
- `el.tree.expandAll`: "Open all"
- `el.tree.collapseAll`: "Close all"
- `el.tree.zoomIn`: "Zoom in"
- `el.tree.zoomOut`: "Zoom out"
- `el.tree.fit`: "Fit to view"
- `el.tree.move`: "Move {name}"
- `el.tree.moving`: "Moving {name}: choose where it goes"
- `el.tree.top`: "Top level"
- `el.tree.cancel`: "Cancel"
- `el.tree.dropTop`: "Drop here for the top level"
- `el.tree.moved`: "{name} moved under {to}"
- `el.tree.movedTop`: "{name} moved to the top level"
- `el.tree.refused`: "{name} can’t go inside one of its own"
- `el.tree.cut`: "{name} picked up. Go to where it belongs: Control V puts it inside, Control Shift V beside. Escape cancels."
- `el.tree.cancelled`: "Move cancelled"
- `el.tree.partial`: "Showing {n} of {total}"
- `el.tree.hint`: "Arrow keys move between items, Right opens one, Left closes it, Enter opens its page; type to jump to a name."
- `el.tree.hintMove`: "Control X picks an item up to move it."
- `el.tree.under`: "Under {name}"

### `bracket`

A knock-out tournament from its match rows: rounds as columns joined by elbow lines (or two halves meeting at the final, or stacked round sections on a phone), winners marked, the round being played lit, byes, matches with no row yet filled from the winners that feed them, zoom and scroll, and the arrow keys following the lines.

Drawn by `runtime/web/el-bracket.tsx` (`ElBracket`). Best in: cups and tournaments, playoffs, a knock-out quiz, a hackathon's finals, a sales contest.

**Simple** (169 bytes of manifest):

```json
{
  "el": "bracket",
  "source": {
    "entity": "Match"
  },
  "round": "round",
  "slot": "slot",
  "as": "m",
  "home": "{$m.home}",
  "away": "{$m.away}",
  "homeScore": "homeScore",
  "awayScore": "awayScore"
}
```

**Professional** (349 bytes):

```json
{
  "el": "bracket",
  "variant": "mirrored",
  "source": {
    "entity": "Match",
    "where": {
      "cup": "$page.cup"
    }
  },
  "round": "round",
  "slot": "slot",
  "as": "m",
  "home": "{$m.home.name}",
  "away": "{$m.away.name}",
  "homeScore": "homeScore",
  "awayScore": "awayScore",
  "winner": "{$m.winner.name}",
  "at": "playedAt",
  "to": {
    "page": "match",
    "params": {
      "id": "$m.id"
    }
  },
  "label": "Spring cup",
  "live": 30
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the matches, one row each |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `round` | field of the rows (int) | yes | the int field holding a match's round (1 is the first) |
| `slot` | field of the rows (int) | yes | the int field holding its place in the round, from 1 (round 2 slot 1 is fed by round 1 slots 1 and 2) |
| `home` | row template |  | the first side's name (empty in round 1: a bye) |
| `away` | row template |  | the second side's name |
| `homeScore` | field of the rows (int, decimal) |  | the first side's score |
| `awayScore` | field of the rows (int, decimal) |  | the second side's score |
| `winner` | row template |  | the winner's name, matched against the two sides (default: the higher score) |
| `at` | field of the rows (date, datetime) |  | when the match is played (a date or date-time field) |
| `to` | row link |  | the page a match opens |
| `rounds` | number |  | how many rounds in all (default: worked out from the matches) |
| `label` | template text |  | its name (default "Bracket") |
| `live` | number |  | read the matches again every N seconds |
| `variant` | `tree` · `mirrored` · `list` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="bracket"`, each with `data-part`): `root`, `toolbar`, `title`, `zoom`, `frame`, `round`, `roundTitle`, `lines`, `match`, `when`, `side`, `score`, `champion`, `empty`, `error`.

**Accessibility:** a region named by the tournament; each round is a list labelled by its name; each match is one tab stop named "Semi-finals, match 2: Ada 2–1 Ben. Winner: Ada."; the champion is announced.

**Keyboard:**

- Tab reaches the bracket once (the match last focused)
- → moves to the match the winner goes to; ← back to the first that fed it; ↑ ↓ within a round; Home / End first and last of the round
- Enter opens a match that links
- + / − zoom (tree, mirrored)

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.bracket.label`: "Bracket"
- `el.bracket.loading`: "Loading the bracket…"
- `el.bracket.error`: "The bracket couldn't load. Try again in a moment."
- `el.bracket.empty`: "No matches yet"
- `el.bracket.final`: "Final"
- `el.bracket.semi`: "Semi-finals"
- `el.bracket.quarter`: "Quarter-finals"
- `el.bracket.roundOf`: "Round of {n}"
- `el.bracket.round`: "Round {n}"
- `el.bracket.played`: "{round}, match {n}: {home} {homeScore}–{awayScore} {away}."
- `el.bracket.upcoming`: "{round}, match {n}: {home} against {away}."
- `el.bracket.winner`: "Winner: {name}."
- `el.bracket.tbd`: "To be decided"
- `el.bracket.bye`: "Bye"
- `el.bracket.current`: "Now playing"
- `el.bracket.champion`: "Champion: {name}"
- `el.bracket.zoom`: "Zoom"
- `el.bracket.zoomIn`: "Zoom in"
- `el.bracket.zoomOut`: "Zoom out"
- `el.bracket.zoomReset`: "Actual size"

### `leaderboard`

People or teams ranked by a score: ties share a place, arrows show who moved since last time, the signed-in person's row is marked (and kept under the list when they are below the cut), scores read as numbers, money, durations or percents; on a podium with medals, as a ranked table, or as a narrow list with bars.

Drawn by `runtime/web/el-leaderboard.tsx` (`ElLeaderboard`). Best in: games and quizzes, sales targets, fitness challenges, class points, a fundraiser's top donors.

**Simple** (94 bytes of manifest):

```json
{
  "el": "leaderboard",
  "source": {
    "entity": "Player"
  },
  "field": "points",
  "as": "p",
  "name": "{$p.name}"
}
```

**Professional** (310 bytes):

```json
{
  "el": "leaderboard",
  "variant": "podium",
  "source": {
    "entity": "Player",
    "where": {
      "season": "$page.season"
    }
  },
  "field": "points",
  "previous": "previousRank",
  "as": "p",
  "name": "{$p.name}",
  "subtitle": "{$p.team}",
  "avatar": "$p.avatarUrl",
  "user": "user",
  "format": "number",
  "limit": 10,
  "to": {
    "page": "player",
    "params": {
      "id": "$p.id"
    }
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the people or teams |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `field` | field of the rows (int, money, decimal) |  | the score they are ranked by (none: the rows keep their order, `score` shows the number) |
| `order` | `desc` · `asc` |  | desc (default: the highest leads) or asc (the lowest leads: times, strokes) |
| `score` | row value |  | the score to show when there is no `field` |
| `previous` | field of the rows (int) |  | the int field holding each one's place last time (draws the up / down arrows) |
| `name` | row template |  | the name on each row |
| `subtitle` | row template |  | a line under the name (a team, a city) |
| `avatar` | row value |  | a photo URL (initials otherwise) |
| `me` | row value |  | true on the signed-in person's row |
| `user` | field of the rows (relation) |  | a relation to User: the row whose user is the one signed in is marked as theirs |
| `format` | `number` · `money` · `duration` · `percent` |  | how the score reads |
| `limit` | number |  | how many rows it shows (default 10; the signed-in person's own row is added under them) |
| `to` | row link |  | the page a name opens |
| `label` | template text |  | its name (default "Leaderboard") |
| `variant` | `podium` · `table` · `compact` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "podium": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="leaderboard"`, each with `data-part`): `root`, `podium`, `step`, `list`, `row`, `rank`, `avatar`, `name`, `subtitle`, `move`, `score`, `you`, `pinned`, `frame`, `head`, `title`, `track`, `bar`, `empty`, `error`.

**Accessibility:** an ordered list (or a table with a caption); each row is named "Place 2: Ada, 1,240" and ties say "Tied for place 2"; movement is said in words ("Up 3"); the signed-in person's row is aria-current.

**Keyboard:**

- Tab reaches each name that links
- Enter opens it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.leaderboard.label`: "Leaderboard"
- `el.leaderboard.loading`: "Loading the leaderboard…"
- `el.leaderboard.error`: "The leaderboard couldn't load. Try again in a moment."
- `el.leaderboard.empty`: "No one on the board yet"
- `el.leaderboard.place`: "Place {n}"
- `el.leaderboard.tiedPlace`: "Tied for place {n}"
- `el.leaderboard.tiedShort`: "T{n}"
- `el.leaderboard.rowLabel`: "{place}: {name}, {score}"
- `el.leaderboard.up`: "Up {n}"
- `el.leaderboard.down`: "Down {n}"
- `el.leaderboard.same`: "No change"
- `el.leaderboard.new`: "New"
- `el.leaderboard.you`: "You"
- `el.leaderboard.yourPlace`: "Your place"
- `el.leaderboard.rest`: "Everyone else"
- `el.leaderboard.rankCol`: "Place"
- `el.leaderboard.moveCol`: "Change"
- `el.leaderboard.nameCol`: "Name"
- `el.leaderboard.scoreCol`: "Score"

### `timer`

A timer on the page: a stopwatch with laps, a countdown, or intervals (rounds of work and rest, or named steps of a workout or a recipe) with skip; worked out from the clock so a sleeping phone stays right, phase changes announced, a phone buzzed and a soft chime when sound is on; as a ring, big digits with laps, or a slim segmented bar; when it ends it can run an action ("log a session").

Drawn by `runtime/web/el-timer.tsx` (`ElTimer`). Best in: workouts and classes (VOLT), recipes and kitchen timers (EMBER), exams and quizzes, meetings and talks, focus sessions.

**Simple** (47 bytes of manifest):

```json
{
  "el": "timer",
  "mode": "countdown",
  "seconds": 300
}
```

**Professional** (284 bytes):

```json
{
  "el": "timer",
  "variant": "digits",
  "mode": "intervals",
  "label": "Morning circuit",
  "steps": [
    {
      "name": "Warm up",
      "seconds": 120
    },
    {
      "name": "Squats",
      "seconds": 45
    },
    {
      "name": "Rest",
      "seconds": 15
    },
    {
      "name": "Push-ups",
      "seconds": 45
    },
    {
      "name": "Cool down",
      "seconds": 90
    }
  ],
  "onDone": {
    "procedure": "logSession"
  }
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `mode` | `stopwatch` · `countdown` · `intervals` |  | stopwatch (counts up, laps), countdown (from `seconds`) or intervals (work and rest, or `steps`) |
| `label` | template text |  | its name |
| `seconds` | value (number) |  | countdown: how long, in seconds (default 60) |
| `work` | value (number) |  | intervals: seconds of work in a round (default 30) |
| `rest` | value (number) |  | intervals: seconds of rest between rounds (default 10; 0 for none) |
| `rounds` | value (number) |  | intervals: how many rounds (default 8) |
| `steps` | list of objects |  | intervals: a sequence of named steps instead of work and rest |
| `steps[].name` | template text | yes | what this step is |
| `steps[].seconds` | number | yes | how long it lasts |
| `onDone` | action |  | the action run when a countdown or a sequence ends (asked for in a dialog when it needs input) |
| `sound` | boolean |  | start with the chime switched on (default off; a button switches it) |
| `warnBelow` | number |  | countdown: seconds left when it turns to the warning tone (default 10) |
| `variant` | `dial` · `digits` · `bar` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="timer"`, each with `data-part`): `root`, `label`, `dial`, `ring`, `progress`, `face`, `phase`, `time`, `controls`, `start`, `reset`, `lap`, `skip`, `sound`, `laps`, `lapRow`, `steps`, `step`, `track`, `segment`, `empty`.

**Accessibility:** a labelled group with a role="timer" display (not announced every second); starting, pausing, laps, each new phase and the end are said once in a polite live region; the sound button is a toggle (aria-pressed); the steps list marks the current one (aria-current).

**Keyboard:**

- Tab reaches the timer, then its buttons
- Space starts or pauses (on a button, Space presses it)
- L takes a lap (stopwatch), N skips to the next step, R resets

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.timer.label`: "Timer"
- `el.timer.stopwatch`: "Stopwatch"
- `el.timer.countdown`: "Countdown"
- `el.timer.work`: "Work"
- `el.timer.rest`: "Rest"
- `el.timer.roundOf`: "Round {n} of {total}"
- `el.timer.stepOf`: "Step {n} of {total}"
- `el.timer.start`: "Start"
- `el.timer.pause`: "Pause"
- `el.timer.resume`: "Resume"
- `el.timer.again`: "Start again"
- `el.timer.reset`: "Reset"
- `el.timer.lap`: "Lap"
- `el.timer.skip`: "Next step"
- `el.timer.sound`: "Sound"
- `el.timer.soundOn`: "Sound is on"
- `el.timer.soundOff`: "Sound is off"
- `el.timer.started`: "Started"
- `el.timer.resumed`: "Resumed"
- `el.timer.paused`: "Paused"
- `el.timer.wasReset`: "Reset"
- `el.timer.done`: "Time's up"
- `el.timer.phase`: "{name}, {time}"
- `el.timer.left`: "{time} left"
- `el.timer.total`: "{time} left in all"
- `el.timer.elapsed`: "Elapsed"
- `el.timer.lapN`: "Lap {n}"
- `el.timer.lapSaid`: "Lap {n}: {time}"
- `el.timer.laps`: "Laps"
- `el.timer.noLaps`: "Laps you take show here"
- `el.timer.fastest`: "Fastest"
- `el.timer.slowest`: "Slowest"
- `el.timer.steps`: "Steps"
- `el.timer.keys`: "Space starts or pauses, L takes a lap, R resets, N skips to the next step"

### `slotPicker`

The free times someone can book, to click and take: opening hours (per weekday, or availability rows) minus the bookings already made (with a buffer), in slots of a set or a chosen service's length; past slots and those inside the notice are left out, and a day with none says when the next free time is. For one person or room, or anyone free (chips, or columns per person in the grid). A pick fills the form's datetime input, runs an action with it (after a confirm bar), or opens a page with it in the address. Shown in the viewer's time zone.

Drawn by `runtime/web/el-slotpicker.tsx` (`ElSlotPicker`); inside a `form` it fills the form's inputs, outside one it stands alone. Best in: salon and clinic appointments, tutoring and coaching sessions, demos and calls, room and court hire, repair visits.

**Simple** (146 bytes of manifest):

```json
{
  "el": "slotPicker",
  "bookings": {
    "entity": "Appointment"
  },
  "start": "startsAt",
  "end": "endsAt",
  "hours": [
    "09:00",
    "17:00"
  ],
  "length": 30,
  "input": "startsAt"
}
```

**Professional** (553 bytes):

```json
{
  "el": "slotPicker",
  "variant": "grid",
  "bookings": {
    "entity": "Appointment",
    "state": [
      "BOOKED",
      "CONFIRMED"
    ]
  },
  "start": "startsAt",
  "end": "endsAt",
  "resource": "stylist",
  "resources": {
    "entity": "Stylist",
    "where": {
      "active": true
    }
  },
  "week": {
    "mon": [
      "09:00",
      "12:30",
      "13:30",
      "18:00"
    ],
    "tue": [
      "09:00",
      "18:00"
    ],
    "wed": [
      "09:00",
      "18:00"
    ],
    "thu": [
      "09:00",
      "20:00"
    ],
    "fri": [
      "09:00",
      "18:00"
    ],
    "sat": [
      "10:00",
      "16:00"
    ]
  },
  "lengthFrom": "$page.service.minutes",
  "step": 15,
  "buffer": 10,
  "days": 21,
  "minNotice": 2,
  "run": {
    "procedure": "bookAppointment"
  },
  "inputName": "startsAt",
  "resourceName": "stylist"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `bookings` | data source |  | the bookings already made: it asks only for the days it shows (their start, or with `end` those overlapping them) |
| `start` | field of the rows (datetime) |  | each booking's start (a datetime field) |
| `end` | field of the rows (datetime) |  | each booking's end (a datetime field); left out, a booking lasts `length` |
| `resource` | field of the rows (relation, string, enum) |  | the field on a booking naming who or what it holds (a stylist, a room); bookings of others leave a person free |
| `skip` | strings |  | booking states that take no time (CANCELLED) |
| `who` | value |  | the person or room the slots are for (a row or its id, e.g. "$page.stylist") |
| `resources` | data source |  | everyone who can be booked: slots for anyone free, picked with chips (the grid: a column per person) |
| `resourceTitle` | string |  | the field that names a person (default "name") |
| `hours` | strings |  | opening hours every open day, as pairs: ["09:00","17:00"] or ["09:00","12:00","13:00","17:00"] (default 09:00–17:00) |
| `week` | object |  | opening hours per weekday (a day left out is closed); instead of `hours` |
| `week.mon` | strings |  | Monday's hours, as pairs |
| `week.tue` | strings |  | Tuesday's |
| `week.wed` | strings |  | Wednesday's |
| `week.thu` | strings |  | Thursday's |
| `week.fri` | strings |  | Friday's |
| `week.sat` | strings |  | Saturday's |
| `week.sun` | strings |  | Sunday's |
| `closed` | strings |  | with `hours`: weekdays it is closed ("sat", "sun") |
| `open` | data source |  | availability rows (a start and an end, e.g. shifts): the only times on offer, within the hours when they are given too |
| `openStart` | field of the rows (datetime) |  | an availability row's start |
| `openEnd` | field of the rows (datetime) |  | an availability row's end |
| `openResource` | field of the rows (relation, string, enum) |  | whose availability a row is |
| `length` | number |  | minutes a booking lasts (default 30) |
| `lengthFrom` | value (number) |  | or the minutes of a chosen service ("$page.service.minutes") |
| `step` | number |  | minutes between slot starts (default: the length) |
| `buffer` | number |  | minutes kept free before and after every booking |
| `days` | number |  | how many days ahead (default 14, at most 90) |
| `minNotice` | number |  | hours of notice: slots sooner than this are left out |
| `input` | form input (datetime) |  | in a form: the datetime input a pick fills |
| `endInput` | form input (datetime) |  | in a form: the datetime input the slot's end fills (start + length) |
| `run` | action |  | or: the action a pick runs (after a confirm bar), taking the slot as a datetime input |
| `inputName` | string |  | the action's input the slot's start goes in (default "start") |
| `endName` | string |  | the action's input the slot's end goes in |
| `resourceName` | string |  | the action's (or form's, or link's) input the chosen person goes in |
| `to` | page link |  | or: the page a slot opens, with the slot in its address |
| `param` | string |  | with `to`: the address's query name for the slot (default "start") |
| `title` | template text |  | the heading (default "Pick a time") |
| `disabled` | boolean |  | shows the free times without letting anyone pick |
| `live` | number |  | read the bookings again every N seconds |
| `variant` | `list` · `grid` · `chips` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="slotPicker"`, each with `data-part`): `root`, `header`, `title`, `zone`, `people`, `person`, `nav`, `step`, `days`, `day`, `count`, `heading`, `slots`, `group`, `groupLabel`, `slot`, `time`, `length`, `table`, `column`, `cell`, `empty`, `next`, `loading`, `error`, `confirm`, `book`, `done`, `live`.

**Accessibility:** a labelled group; the days are a tablist (each tab names its day and how many times are free); the slots are a grid whose buttons name the day, time, length and person and say whether they are picked; picks, bookings and refusals are announced in a status line.

**Keyboard:**

- Tab reaches the day tabs, then the slots
- In the day tabs ← → (↑ ↓) Home End move and show that day
- In the slots the arrow keys move (down a column, across a row or a table), Home / End first and last; Enter or Space picks
- Book this time: Enter on the confirm bar's button

### `availabilityGrid`

When people are free, painted on a grid of days by hours (when2meet-style): drag across the times you are free (a rectangle), click or press Space to flip one; what is painted shows at once and is kept a moment later as whole stretches (rows made, changed or removed to match, with anything outside the grid left as it was; refused saves go back with the reason). `mode: group` lays everyone's times over each other as a heat map with counts, names who is and isn't free on the time under the pointer or focus, and marks and lists the best times.

Drawn by `runtime/web/el-availability.tsx` (`ElAvailabilityGrid`). Best in: meeting polls, interview slots, rota preferences, tutor availability, volunteer shifts, team offsites.

**Simple** (112 bytes of manifest):

```json
{
  "el": "availabilityGrid",
  "source": {
    "entity": "Availability"
  },
  "start": "startsAt",
  "end": "endsAt",
  "person": "person"
}
```

**Professional** (341 bytes):

```json
{
  "el": "availabilityGrid",
  "variant": "heat",
  "mode": "group",
  "source": {
    "entity": "Availability",
    "where": {
      "meeting": "$page.meeting"
    }
  },
  "start": "startsAt",
  "end": "endsAt",
  "person": "person",
  "as": "a",
  "name": "{$a.person.fullName}",
  "from": "$page.meeting.firstDay",
  "count": 5,
  "hours": [
    "09:00",
    "18:00"
  ],
  "step": 30,
  "title": "When can everyone meet?",
  "live": 15
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the stretches of free time (one row each), filtered to what this grid is for (a meeting, a week) |
| `start` | field of the rows (datetime) | yes | each row's start |
| `end` | field of the rows (datetime) | yes | each row's end |
| `person` | field of the rows (relation) |  | the link to whose time it is (default: rows are the signed-in person's own); new rows get the signed-in person unless the server fills it |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `name` | row template |  | the person's name, for "who's free" (default: the linked record's name) |
| `me` | value (string) |  | whose painting this is, when `person` links to something other than the signed-in user (a Member's id) |
| `days` | value (list) |  | the days to show (dates); otherwise `count` days from `from`, with earlier / later |
| `from` | value (date) |  | the first day (default today) |
| `count` | number |  | how many days (default 7) |
| `hours` | strings |  | the hours shown each day, ["08:00", "20:00"] (the default) |
| `step` | number |  | minutes per cell: 15, 30 (default) or 60 |
| `mode` | `mine` · `group` |  | mine (default: paint your own times) or group (everyone's as a heat map, the best times, who's free; you still paint yours) |
| `title` | template text |  | the heading and the grid's name |
| `readOnly` | boolean |  | shows the times without painting |
| `live` | number |  | read the rows again every N seconds (others painting at the same time) |
| `variant` | `paint` · `heat` · `compact` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="availabilityGrid"`, each with `data-part`): `root`, `toolbar`, `title`, `status`, `nav`, `step`, `hint`, `body`, `scroller`, `grid`, `corner`, `day`, `time`, `cell`, `mine`, `detail`, `side`, `sideTitle`, `best`, `slot`, `legend`, `empty`, `loading`, `error`.

**Accessibility:** an ARIA grid (multi-selectable): day and time headers, each cell a gridcell named by its day and time (group: how many of how many are free), aria-selected when you are free; one tab stop with a roving focus; saving is a status line and each change is announced.

**Keyboard:**

- Tab reaches the grid (one stop), then the best times
- Arrow keys move between times and days (compact: ← → time, ↑ ↓ day)
- Space or Enter marks the time free or not
- Shift + arrow keys mark a block from where you started
- Home / End the day's first and last time (Ctrl: of the first and last day); Page Up / Down the first and last day

### `sortableList`

Records in a hand-made order, changed by dragging (a long press on a phone) or with the keyboard: kept as the entity's own order when it has one (`ui.rank`, one row moved between its neighbours), else renumbered in an int `order` field. A move shows at once and goes back, with the server's reason, when refused; every pick-up, move and drop is announced ("Moved Squats to position 2 of 6").

Drawn by `runtime/web/el-sortable.tsx` (`ElSortableList`). Best in: workout plans, playlists, priorities, a menu's dishes, agenda items, onboarding steps, a backlog.

**Simple** (71 bytes of manifest):

```json
{
  "el": "sortableList",
  "source": {
    "entity": "Exercise"
  },
  "order": "position"
}
```

**Professional** (294 bytes):

```json
{
  "el": "sortableList",
  "variant": "cards",
  "source": {
    "entity": "Exercise",
    "where": {
      "workout": "$page.workout"
    }
  },
  "as": "x",
  "title": "{$x.name}",
  "text": "{$x.sets} × {$x.reps}",
  "image": "$x.photo",
  "order": "position",
  "handle": true,
  "to": {
    "page": "exercise",
    "params": {
      "id": "$x.id"
    }
  },
  "label": "Today's workout"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `source` | data source | yes | the rows, in their kept order |
| `as` | string |  | the name of one row in the row templates (default "p"), e.g. "{$p.title}" |
| `title` | row template |  | each row's name (default: the record's label) |
| `text` | row template |  | a line under it |
| `avatar` | row value |  | a person's photo (round; initials when there is none) |
| `image` | row value |  | a picture of the thing (square) |
| `to` | row link |  | the page a row's name opens |
| `order` | field of the rows (int) |  | an int field holding each row's place, renumbered on a move (not needed when the entity keeps its own order, `ui.rank`) |
| `handle` | boolean |  | drag only by the grip (the rest of the row scrolls and selects text) |
| `label` | template text |  | the heading and the list's name (default: the entity's plural) |
| `empty` | template text |  | the line when there are no rows |
| `readOnly` | boolean |  | shows the order without moving |
| `limit` | number |  | rows loaded (default 200) |
| `variant` | `handles` · `cards` · `compact` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "header": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="sortableList"`, each with `data-part`): `root`, `header`, `heading`, `count`, `list`, `item`, `handle`, `number`, `image`, `title`, `text`, `actions`, `up`, `down`, `empty`, `loading`, `error`, `note`.

**Accessibility:** an ordered list named by its heading; each row is focusable, named by its title and place ("Squats, position 2 of 6"), with a roledescription and how to move it; pick-ups, moves, drops and refusals are announced in an assertive live line.

**Keyboard:**

- Tab reaches the list's rows (↑ ↓ Home End also move between them) and each row's link
- Space or Enter picks a row up; ↑ ↓ move it; Space or Enter puts it down; Escape (or Tab) puts it back
- compact: move up / move down buttons on each row (shown on hover and focus)

### `formBuilder`

A form built by hand and kept in a record's `form` field: question types from a palette (click one, or drag it in), each question's words, help, whether it must be answered and its options changed in place, questions duplicated, deleted (with Undo) and put in order by dragging or the keyboard, a right answer and points per question for a quiz, and a preview of the form as people fill it in. Saved a moment after each change (or with Save); the API checks the shape.

Drawn by `runtime/web/el-formbuilder.tsx` (`ElFormBuilder`). Best in: surveys, sign-up and intake forms, feedback forms, quizzes and tests, polls, inspection checklists.

**Simple** (59 bytes of manifest):

```json
{
  "el": "formBuilder",
  "record": "$page.survey",
  "field": "form"
}
```

**Professional** (123 bytes):

```json
{
  "el": "formBuilder",
  "record": "$page.quiz",
  "field": "form",
  "variant": "split",
  "quiz": true,
  "save": "button",
  "label": "Questions"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose form it is |
| `field` | string | yes | its form field (kind "form") |
| `label` | template text |  | what the builder is called (default: the field's label) |
| `save` | `auto` · `button` |  | auto (default: a moment after each change) or button |
| `quiz` | boolean |  | each question gets a right answer and points (a quiz) |
| `readOnly` | boolean |  | shows the form as people will see it, with nothing to change |
| `variant` | `canvas` · `list` · `split` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "toolbar": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="formBuilder"`, each with `data-part`): `root`, `toolbar`, `title`, `status`, `save`, `preview`, `palette`, `kind`, `add`, `canvas`, `drop`, `question`, `handle`, `tools`, `editor`, `properties`, `side`, `empty`.

**Accessibility:** a labelled group; the palette is a group of buttons ("Add a Rating question"); the questions are a list, each with a grip button that says its place and how to move it; the settings are labelled inputs (a switch for "must be answered"); picking up, moving, adding and deleting are announced, and saving in a status line.

**Keyboard:**

- Tab reaches the title, the palette, each question's grip, name and tools, and the settings
- On a grip: Space picks the question up, ↑ ↓ move it, Space or Enter puts it down, Escape puts it back; Alt + ↑ ↓ moves it at once; Enter opens its settings
- In an option: Enter adds the next option, Backspace on an empty one removes it
- "Add question" opens a menu of types (↑ ↓, Enter)

### `formRenderer`

A built form (a record's `form` field) filled in and kept as a new row of another entity (its json `answers`, and its link to the form's record). `form`: checks what must be answered, sends and thanks. `quiz`: sends, then shows the score (the server's, when the row it returns has `score`; else worked out on the device and labelled a preview) and which answers were right, never the answers before. `poll`: one choice question whose results show as bars with counts and percentages, kept fresh every few seconds, the person's own vote marked.

Drawn by `runtime/web/el-formrenderer.tsx` (`ElFormRenderer`). Best in: surveys, feedback after a visit or a class, intake and sign-up forms, quizzes and tests, polls and votes.

**Simple** (128 bytes of manifest):

```json
{
  "el": "formRenderer",
  "form": "$page.survey.form",
  "create": "Response",
  "answers": "answers",
  "link": "survey",
  "record": "$page.survey"
}
```

**Professional** (215 bytes):

```json
{
  "el": "formRenderer",
  "variant": "steps",
  "mode": "quiz",
  "form": "$page.quiz.form",
  "create": "Response",
  "answers": "answers",
  "link": "survey",
  "record": "$page.quiz",
  "score": "score",
  "thanks": "Thanks — your answers are in."
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `form` | value |  | the form to fill in ("$page.survey.form"; default the record's `form`) |
| `record` | value (row) |  | the record the form belongs to (the answers link to it) |
| `create` | string | yes | the entity that keeps each set of answers (e.g. "Response") |
| `answers` | string |  | its json field for the answers, { questionId: value } (default "answers") |
| `link` | string |  | its relation to the form's record (e.g. "survey") |
| `score` | string |  | quiz: its int field the server fills with the score (shown once sent) |
| `choice` | string |  | poll: a field of the answers entity holding the chosen option, so the server counts the votes (default: the answers are counted here) |
| `mode` | `form` · `quiz` · `poll` |  | form (default), quiz (a score and right answers once sent) or poll (one choice question and its results) |
| `results` | `always` · `afterVote` · `closed` |  | poll: when the results show: always, afterVote (default), or closed (voting is over: only the results) |
| `submit` | template text |  | the send button's words (default "Send"; a poll "Vote") |
| `thanks` | template text |  | what it says once the answers are in |
| `again` | boolean |  | after sending, a button to fill it in again |
| `variant` | `stacked` · `steps` · `cards` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "title": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="formRenderer"`, each with `data-part`): `root`, `title`, `notice`, `progress`, `question`, `label`, `required`, `help`, `control`, `choice`, `error`, `review`, `footer`, `back`, `next`, `submit`, `status`, `thanks`, `score`, `results`, `bar`, `empty`.

**Accessibility:** a form named by its title; each question is a labelled field or a fieldset with a legend (choices are radios or checkboxes, a rating is radios named "3 stars"); required ones are marked and errors are tied to their question and announced; the steps look has a progress bar and moves focus to each question; results are a list read as "Yes: 12 votes, 40%, your vote".

**Keyboard:**

- Tab moves between questions; ↑ ↓ ← → move between a question's choices; Space ticks one
- Enter goes to the next question (steps: the next screen; a long answer: Ctrl+Enter); on the last one it sends
- Back and Next are buttons

### `recurrence`

A record's repeat rule (a `recurrence` field) as a sentence ("Every week on Mon and Wed, until 30 Jun 2026") with the next dates it falls on, worked out from the rule (daily, weekly on chosen days, monthly, yearly; every N; until a day or for N times; skipped days left out), and changed in place with the kit's repeat editor and Save. `sentence` is the line with an Edit link that opens the editor under it; `panel` keeps the editor open beside a list of the next dates; `calendar` marks the repeat days on a month, where a marked day can be skipped or put back, with the editor below.

Drawn by `runtime/web/el-recurrence.tsx` (`ElRecurrence`). Best in: classes and sessions (VOLT), recurring appointments, shifts, standing meetings, chores, subscriptions and billing runs.

**Simple** (60 bytes of manifest):

```json
{
  "el": "recurrence",
  "record": "$page.class",
  "field": "repeats"
}
```

**Professional** (139 bytes):

```json
{
  "el": "recurrence",
  "record": "$page.class",
  "field": "repeats",
  "variant": "calendar",
  "from": "$page.class.startsAt",
  "count": 6,
  "label": "Repeats"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `record` | value (row) |  | the record whose rule it is |
| `field` | string | yes | its recurrence field |
| `label` | template text |  | the label above it (default: the field's) |
| `from` | value (date) |  | when it first happens (a date or a date-time; its time is shown with the dates); default the rule's start, else today |
| `count` | number |  | how many next dates to show (default 5, at most 20) |
| `readOnly` | boolean |  | shows the rule and its dates without changing them |
| `variant` | `sentence` · `panel` · `calendar` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "label": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="recurrence"`, each with `data-part`): `root`, `label`, `summary`, `edit`, `panel`, `editor`, `actions`, `save`, `cancel`, `error`, `preview`, `dates`, `date`, `empty`, `calendar`, `nav`, `day`, `legend`, `live`.

**Accessibility:** a labelled group; the editor is the kit's repeat control (a choice of how often, toggle buttons for weekdays, how it ends, skipped days); the next dates are an ordered list; the month is a grid whose days say whether it repeats or is skipped; saving and errors are announced.

**Keyboard:**

- Tab reaches Edit (sentence), the editor's controls and Save
- In the month: the arrow keys move by day and week, Page Up / Down by month, Home / End to the week's ends; Enter or Space on a marked day skips it or puts it back
- Cancel (sentence) closes the editor and returns to Edit

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.recurrence.edit`: "Edit"
- `el.recurrence.set`: "Make it repeat"
- `el.recurrence.starts`: "Starts on"
- `el.recurrence.save`: "Save"
- `el.recurrence.saving`: "Saving…"
- `el.recurrence.saved`: "Saved"
- `el.recurrence.cancel`: "Cancel"
- `el.recurrence.revert`: "Undo changes"
- `el.recurrence.unsaved`: "Not saved yet"
- `el.recurrence.next`: "Next dates"
- `el.recurrence.nextShort`: "Next: {dates}"
- `el.recurrence.today`: "Today"
- `el.recurrence.ended`: "No dates left: it has ended."
- `el.recurrence.once`: "It happens once."
- `el.recurrence.noRecord`: "Save the record first to set how it repeats."
- `el.recurrence.prevMonth`: "Previous month"
- `el.recurrence.nextMonth`: "Next month"
- `el.recurrence.inMonth`: zero "no repeat days" · one "{n} repeat day" · other "{n} repeat days"
- `el.recurrence.repeats`: "Repeats"
- `el.recurrence.skipped`: "Skipped"
- `el.recurrence.skip`: "Skip this day"
- `el.recurrence.restore`: "Put this day back"
- `el.recurrence.skipHint`: "Pick a marked day to skip it."
- `el.recurrence.skippedDay`: "{day} skipped. Save to keep it."
- `el.recurrence.restoredDay`: "{day} put back. Save to keep it."

### `tabBar`

The area's sections as tabs with icons and live counts: a bar along the bottom of every screen (`bottom`), a floating dock (`floating`), or a column of icon tabs down the side from md up that is a bottom bar on phones (`side`). The first few sit on the bar; the rest, and the person's own links and sign out, open in a sheet from a last "More" / "Me" tab. Placed by the compiler at the top level of a chrome's header; the page is padded so nothing hides under it.

Drawn by `runtime/web/el-frame.tsx` (`ElTabBar`). Best in: mobile-first apps (field staff, members, drivers, patients), any area with a handful of main sections.

**Simple** (36 bytes of manifest):

```json
{
  "el": "tabBar",
  "menu": "<menus key>"
}
```

**Professional** (97 bytes):

```json
{
  "el": "tabBar",
  "variant": "side",
  "menu": "<menus key>",
  "max": 6,
  "label": "<what these sections are>"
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
| `label` | template text |  | the navigation's name, read out |
| `account` | boolean |  | the person's own links and sign out in the last tab's sheet (default true) |
| `max` | number |  | how many tabs the bar holds, the last one included (default 5; side 7) |
| `variant` | `bottom` · `floating` · `side` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="tabBar"`, each with `data-part`): `root`, `list`, `tab`, `icon`, `label`, `badge`, `more`, `face`, `sheet`, `sheetTitle`, `account`, `link`, `signOut`.

**Accessibility:** a labelled navigation landmark; the current section has aria-current="page"; the last tab is a button opening a dialog that gives focus back.

**Keyboard:**

- Tab moves through the tabs
- Enter opens a tab, or the sheet from the last one; Escape closes it

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.frame.more`: "More"
- `el.frame.me`: "Me"
- `el.frame.menu`: "Menu"
- `el.frame.breadcrumbs`: "Breadcrumb"
- `el.frame.launcher`: "Sections"
- `el.frame.sections`: "Sections"
- `el.frame.waiting`: "{n} waiting"

### `breadcrumbs`

Where this page sits, from the address: the area's home, then each level that is a page of the app, the last one this page (marked current). `back` shows only a link to the level above. The way around in a frame with no lasting menu (a launcher home), and above a record in any frame.

Drawn by `runtime/web/el-frame.tsx` (`ElBreadcrumbs`). Best in: every signed-in area: the bar of a launcher frame, the top of record pages.

**Simple** (20 bytes of manifest):

```json
{
  "el": "breadcrumbs"
}
```

**Professional** (75 bytes):

```json
{
  "el": "breadcrumbs",
  "variant": "slash",
  "home": "<page id>",
  "label": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `home` | page link |  | the first crumb (default: the area's home page) |
| `label` | template text |  | the navigation's name, read out (default "Breadcrumb") |
| `variant` | `chevron` · `slash` · `back` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "list": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="breadcrumbs"`, each with `data-part`): `root`, `list`, `link`, `separator`, `current`, `back`.

**Accessibility:** a labelled navigation landmark holding an ordered list; the last crumb is aria-current="page"; separators are hidden from screen readers.

**Keyboard:**

- Tab moves through the crumbs

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.frame.more`: "More"
- `el.frame.me`: "Me"
- `el.frame.menu`: "Menu"
- `el.frame.breadcrumbs`: "Breadcrumb"
- `el.frame.launcher`: "Sections"
- `el.frame.sections`: "Sections"
- `el.frame.waiting`: "{n} waiting"

### `launcher`

An area's menu as a page: each section a heading over its pages as tiles (`tiles`), rows (`list`) or big icons (`icons`), each with its live count of what waits there. The home of a launcher frame (no lasting menu: people start here and come back with the breadcrumbs), or a section index.

Drawn by `runtime/web/el-frame.tsx` (`ElLauncher`). Best in: the home of an area people use by task: back offices, school and club admin, kiosks.

**Simple** (17 bytes of manifest):

```json
{
  "el": "launcher"
}
```

**Professional** (74 bytes):

```json
{
  "el": "launcher",
  "variant": "icons",
  "menu": "<menus key>",
  "label": "<words>"
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `menu` | string |  | a frontend.menus key (default: the area's own menu) |
| `label` | template text |  | its name, read out (default "Sections") |
| `variant` | `tiles` · `list` · `icons` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "section": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="launcher"`, each with `data-part`): `root`, `section`, `heading`, `grid`, `tile`, `iconBox`, `icon`, `label`, `count`.

**Accessibility:** a labelled navigation landmark; each section a labelled region with a heading; counts are read with their words ("3 waiting").

**Keyboard:**

- Tab moves through the tiles; Enter opens one

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.frame.more`: "More"
- `el.frame.me`: "Me"
- `el.frame.menu`: "Menu"
- `el.frame.breadcrumbs`: "Breadcrumb"
- `el.frame.launcher`: "Sections"
- `el.frame.sections`: "Sections"
- `el.frame.waiting`: "{n} waiting"

### `dualSide`

Two columns down the side from md up: the menu's sections as icon tabs, and the chosen section's pages beside them under its heading (the section of the current page is chosen on arrival). Its children sit at the foot of the icon column (the account control, the bell, the theme). Placed by the compiler like a sideBar; on phones a mobileNav or a tabBar carries the menu.

Drawn by `runtime/web/el-frame.tsx` (`ElDualSide`). Best in: big staff consoles: many sections of many pages (operations, clinics, schools, agencies).

**Simple** (89 bytes of manifest):

```json
{
  "el": "dualSide",
  "menu": "<menus key>",
  "children": [
    {
      "el": "accountMenu",
      "variant": "face"
    }
  ]
}
```

**Professional** (190 bytes):

```json
{
  "el": "dualSide",
  "variant": "compact",
  "menu": "<menus key>",
  "label": "<what this area is>",
  "children": [
    {
      "el": "bell"
    },
    {
      "el": "themeToggle"
    },
    {
      "el": "accountMenu",
      "variant": "face",
      "align": "start"
    }
  ]
}
```

| Prop | Kind | Required | What it does |
|---|---|---|---|
| `menu` | string |  | a frontend.menus key with two or more sections (default: the area's own menu) |
| `label` | template text |  | the landmark's name, read out (default "Sidebar") |
| `children` | child nodes |  | the foot of the icon column: the account control, the bell, the theme switch |
| `variant` | `panel` · `compact` |  | the preset; the first is the default |
| `parts` | map |  | classes per part, e.g. `{ "icons": "…" }` |
| `class` | classes |  | on the root |

**Parts** (`data-el="dualSide"`, each with `data-part`): `root`, `icons`, `section`, `foot`, `panel`, `heading`, `link`, `icon`, `badge`.

**Accessibility:** a labelled complementary landmark; the sections are a vertical tablist (aria-selected), the pages a tabpanel named by its section, the current page aria-current.

**Keyboard:**

- ↑ ↓ (Home, End) move between the sections and show their pages
- Tab moves into the pages of the chosen section

**Words** (override any in `frontend.text`; see TEXT.md):

- `el.frame.more`: "More"
- `el.frame.me`: "Me"
- `el.frame.menu`: "Menu"
- `el.frame.breadcrumbs`: "Breadcrumb"
- `el.frame.launcher`: "Sections"
- `el.frame.sections`: "Sections"
- `el.frame.waiting`: "{n} waiting"

<!-- elements:reference:end -->
