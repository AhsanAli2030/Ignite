# Design rubric — premium, never generic

Every app you build must look like a product a design team shipped for this business, not a template — and not
like any other app Studio has made. When the person described a look (`design.fromPerson`), it comes first.
Otherwise design the look yourself from the business and the **design direction drawn for this build** (in the
prompt): pick the actual colours, fonts, shapes, arrangement and imagery. There are no reference designs to copy:
the examples in the reference pack show structure only — words, colours, fonts and classes masked, and no home page,
sign-in layout or header and footer at all. A checker compares your design with every other app and sends it back
if its fonts, palette, header, footer, account control or home page repeats one.

## The sign-in and sign-up pages are designed, not stock
Write the sign-in page (and the sign-up page, if roles register themselves) as a **view** with `layout: "auth"`
(FORMAT §4.9): `{ "el": "form", "action": { "auth": "signIn" } }` is a whole sign-in form: email and password only, with no demo-account or role buttons (never `signInAs` or
`$auth.demoAccounts`). Follow the direction's sign-in concept, in this app's own colours and type, with its
own headline and words. Never use the `authForm` block or the kit's `aside` panel: a checker rejects them.

## Set the look once (manifest `frontend.design`, FORMAT.md §4.7)
- **colors**: background, foreground, card, muted, mutedForeground, primary, primaryForeground, accent, border —
  and a `dark` set that is designed, not inverted (warm or cool to match; AA contrast for text and the accent).
  These keys are camelCase; in a class string the utilities are kebab-case: `text-primary-foreground`,
  `text-muted-foreground`, never `text-primaryForeground`.
- **typography**: a heading face and a body face from the compiler's font list (`tools/modctl/src/app/fonts.ts`)
  that suit the domain; heading weight/tracking; label case.
- **shape** (corners, buttons, shadows), **spacing** (compact for data-heavy staff tools, comfortable for
  customer-facing), **console** (sidebar or topbar; dark or light sidebar), **page** widths.
- **design.elements** presets for the elements you use most (pageHeader, dataTable, card, emptyState, field, tabs), and `accountMenu` as the direction draws it.
- **design.styles**: named classes for anything used more than twice, named for what they are in this business.
- **chrome**: each area's header and footer composed from the chrome blocks (FORMAT §4.9) in the drawn arrangement — never `siteHeader` / `siteFooter`.

## Layout patterns
- **A role's first screen** (where it lands once signed in): built for its main job — a queue of what needs them, their day in time order, a board, a feed, a map, section tiles, one record in focus — with the action at hand. A row of KPIs over panels is one choice among many (for people who watch numbers), never the default.
- **List**: pageHeader with the primary action → facets and search → a dense table with status chips → a real
  empty state.
- **Record**: header (title, status, key facts) → primary actions → two-column rows of related panels → activity
  and history full width.
- **Board / calendar** when the data is a lifecycle or a schedule.
- **Forms**: narrow, the kit draws fields; one primary button; helpful descriptions.
- Customer-facing/public pages get photography (`unsplash:<id>`) and generous rhythm; staff tools get density.

## Never
- The same class string pasted across pages; hand-written markup for something an element does.
- Default-blue everything; rainbow status colours; more than one accent.
- The house style: a dot-separated eyebrow, a headline ending in an italic phrase, "to your door" and other stock lines, the eyebrow → headline → lead → two buttons → photo hero.
- Empty screens without guidance; tables without sensible sort; lists of 100 rows on a phone.
- Placeholder copy, lorem ipsum, "Item 1", fake-looking names.

## Review checklist (when you are shown screenshots)
For each screen, check and fix in the spec:
1. Hierarchy: is the page's purpose and primary action obvious within a second?
2. Density and rhythm: consistent spacing, aligned columns, no cramped or empty-looking panels.
3. Colour: one accent used for meaning; status colours consistent; dark mode legible and designed.
4. Type: headings vs body distinct; no orphan words in headings; numbers aligned.
5. Phone: nothing overflows sideways; tables collapse to essentials; touch targets ≥ 40px.
6. Content: real-looking data in every panel; empty states read as sentences with a next step.
