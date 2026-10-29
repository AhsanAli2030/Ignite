# MERIDIAN — UI elements: what the kit has, what it lacks

This is the inventory of every UI pattern found on the reference site, mapped to the CodeCraft kit (34 elements,
ELEMENTS.md).

| Section | What it lists |
|---|---|
| **A** | Elements reused as they are |
| **B** | Existing elements that need a variant or prop |
| **C** | New elements to build: generic and reusable by any app |
| **D** | Compiler / runtime gaps: things no element can fix |

Every new element follows [[reusable-elements-professional]]:
- a **simple tier** (1–3 lines of JSON, good defaults) and a **professional tier**;
- every state;
- the WAI-ARIA pattern and keyboard map;
- `t()` keys;
- tokens only, so it restyles under any `frontend.design`.

**Today's fallback** is what `meridian.manifest.json` does now, with no compiler change. When the element ships, the
fallback markup is replaced by the element. **P0** means it is visible on the home page or a key flow; **S/M/L** is the
size. **↔ SOLACE** marks an element also proposed in `specs/solace/elements.md`: build it once, for both.

## Summary

| # | Element | Kind | Priority · size | Used here on | Fits also |
|---|---|---|---|---|---|
| C1 | `statGrid` | new | P0 · M | home highlights, about economy, programmes impact, programme stats | every landing page, dashboards (VOLT, ATLAS, FOUNDRY) |
| C2 | `logoWall` | new | P0 · M | home companies + partners, alumni, flags | any "trusted by", sponsors (AFTERGLOW), brands (ShopCart) |
| C3 | `marquee` | new | P1 · S | the home news strip, logo walls | tickers (FOUNDRY, VOLT already hand-roll one) |
| C4 | `video` | new | P0 · M | home hero, media kit | every brand hero, venues, classes |
| C5 | `badgeRing` | new | P2 · S | the hero "Pitch us" CTA | studios, agencies, portfolios |
| C6 | `timeline` | new ↔ SOLACE | P0 · M | about genesis, programme timeline, how it works | history pages, record history, onboarding |
| C7 | `prose` | new | P0 · M | articles, job descriptions, programme overview | blogs, help centres, policies in every app |
| C8 | `personCard` + `socialLinks` | new | P1 · M | team, mentors, authors, people | instructors (VOLT), hosts (HAVEN), staff (SOLACE) |
| C9 | `breadcrumbs` | new | P1 · S | programme, space, visit, venue, resident, job pages | catalogs (ShopCart), help |
| C10 | `announcementBar` | new ↔ SOLACE `notice` | P1 · S | closed intake, unlinked company | sales, outages, deadlines |
| C11 | `slotPicker` | new ↔ SOLACE | P0 · M | visit date + slot, venue times | clinics, salons (Fluff), restaurants (EMBER) |
| C12 | `consentList` | new | P0 · S | programme declarations | sign-ups, waivers, KYC, clinical consent |
| C13 | `allocationInput` | new | P1 · M | space staffing split (= 100%) | budgets, ownership splits, survey weights |
| C14 | `maskedInput` (field kind) | new | P0 · S | phone, national ID, registration numbers | every form with formatted IDs |
| C15 | `repeater` | new ↔ SOLACE | P1 · M | staff by degree, products, team members | line items, education, references |
| C16 | `sectionedForm` | new | P1 · L | the space and accelerator applications | grants, onboarding, long intake forms |
| C17 | `leadCapture` | new (+ D1) | P1 · S | "Get programme details" | newsletters, waitlists, downloads |
| C18 | `shareBar` | new | P2 · S | articles, jobs, programmes | every content page |
| C19 | `authorCard` | new | P2 · S | articles | blogs, reviews |
| C20 | `resourceList` | new | P2 · S | media kit, programme brochures | downloads, policies, press kits |
| C21 | `backdrop` | new | P1 · S | dark glow bands, particles, grids | hero and section textures in every design |
| B1 | `gallery` `masonry` (+ parallax) | variant | P0 · M | Life at the park, workspaces | portfolios, venues |
| B2 | `gallery` `coverflow` | variant | P2 · M | venues | rooms, products |
| B3 | `card` `reveal` / `quickView` | variant | P2 · M | partners (flip), residents and jobs (quick view) | catalogs |
| B4 | `pagination` `loadMore` + sort | variant | P1 · S | jobs, news | every feed |
| B5 | `pageHeader` breadcrumbs + outline emphasis | prop | P1 · S | every page | every app |
| B6 | `facts` `contact` tiles | variant | P2 · S | contact | every contact page |
| B7 | `siteHeader` dropdown groups | prop | P0 · M | About ▾ / Services ▾ | every app with 6+ links |
| B8 | `field.when` (conditional fields) | prop | P0 · M | student → university; patents → offices; group → size | every real form |
| B9 | `tabs` as links (filter tabs) | variant | P2 · S | news categories | catalogs |
| D1–D15 | compiler / runtime gaps (incl. one bug, D12) | – | – | see §D | – |

---

## A. Kit elements reused as they are

| Element | Where in MERIDIAN |
|---|---|
| `siteHeader` / `siteFooter` | Every chrome: public, applicant, company, console |
| `pageHeader` | Every page: banner variant on public pages, standard in the areas |
| `card` | Programmes, venues, articles, jobs, residents, related rails |
| `avatar` | Tenant logos (initials fallback), mentors, authors, company in the job card |
| `facts` | Venue specs, job facts, resident facts, contact tiles, visit times |
| `featureList` | Venue equipment (booleans with icons) |
| `status` | Every request row in My requests, the company jobs list and console tables |
| `emptyState` | Every list's empty slot |
| `dataTable` | My requests tabs, company jobs |
| `field` / forms with no children | Post a job, edit profile, every wizard step |
| `tabs` | Explore personas, the programmes hub (active / past), space (eligibility / sectors), My requests, console content |
| `accordion` | FAQs (programme, visit, space, venues, general) |
| `steps` | Wizard progress; the programme timeline as `items` |
| `rail` | The home news rail, "more stories", venues teaser |
| `gallery` | Venue photos (mosaic), workspaces (grid) |
| `pagination` | Residents, jobs, news |
| `filters` | Residents (sector, category), jobs (type, level, mode) |
| `countdown` | Programme deadline, job closing |
| `map` | The campus pin on Contact |
| `dialog` | The company "Edit profile" |
| Blocks: `cta`, `features`, `richText`, `crud`, `table`, `queue`, `record`, `workflowActions`, `timeline`, `progress`, `kpi`, `chart`, `diagram`, `staffUsers` | Marketing bands, every console page |

---

## B. Existing elements that need a variant or prop

### B1 `gallery` — `masonry` variant (+ parallax) · P0 · M
- **Seen:** "Life at the park": 8 photos in 4 columns of uneven heights. Each column drifts at its own speed as you
  scroll. Also "Explore our workspaces & vibrant culture", a tilted collage.
- **Simple:** `{"el":"gallery","variant":"masonry","photos":"$x"}`, in 2–4 columns by width, keeping each photo's own
  aspect ratio.
- **Pro:**
  - `columns` (per breakpoint);
  - `parallax: "subtle" | "none"` (column offsets driven by scroll, off under `prefers-reduced-motion`);
  - `captions: "hover" | "below"`;
  - opening the existing full-screen viewer;
  - `limit` + "Show all".
- **Parts:** `column`, `tile`, `image`, `caption`.
- **A11y:** a list of images with alt text, in DOM order left-to-right then top-to-bottom; the parallax is
  decorative.
- **Fallback today:** a `div` with `mr-masonry` CSS columns and `img` tiles (no parallax, no viewer).

### B2 `gallery` — `coverflow` variant · P2 · M
- **Seen:** venue photos. The centre photo is large, its neighbours scaled and angled, with ‹ › arrows; clicking a
  neighbour centres it.
- **Pro:** `perspective`, `autoplay` (pauses on hover and focus), `loop`, dots, keyboard ←/→, swipe.
- **Fallback today:** `gallery` `mosaic` on the venue page.

### B3 `card` — `reveal` (flip) and `quickView` · P2 · M
- **Seen:**
  - Partner cards flip on hover to a dark face with the description. Each card is rendered twice in the DOM.
  - Tenant and job cards open a **quick-view modal**.
- **Pro:**
  - `reveal: { children }`: a back face shown on hover **and** focus, with a "More" button for touch. One DOM copy,
    with `aria-expanded`.
  - `quickView: { title, children, to }`: opens a `dialog` with the record and a "View full page" link.
- **Fallback today:** the description is always visible (partners); the full page instead of a modal (residents,
  jobs).

### B4 `pagination` — `loadMore` variant + `sort` toggle · P1 · S
- **Seen:**
  - Jobs: "Load more" (`hasNextPage`).
  - News: "Sort: Newest / Oldest first", a toggle, and "Previous · Page 1 of 23 · Next".
- **Pro:**
  - `variant: "loadMore"`: appends the next page into the same `each`, announces "12 more jobs loaded", keeps focus on
    the first new item, and keeps the URL in sync (`?page=`).
  - A `sort: [{label, value}]` control writing `?sort=`.
- **Fallback today:** numbered `pagination`; no sort toggle (newest first).

### B5 `pageHeader` — breadcrumbs + outline emphasis · P1 · S
- **Seen:** "Home › Explore › Launchpad" above every programme hero; two-tone outline titles.
- **Pro:** `crumbs: [{label, to}]` (or `"auto"` from the page tree), and an `emphasis: "outline" | "italic" | "accent"`
  token.
- **Fallback today:** `back` (one level), and the emphasis part restyled as an outline in `design.elements`.

### B6 `facts` — `contact` variant · P2 · S
- **Seen:** Contact has three big icon cards: Call us, Email us, Visit us. Each value is a link.
- **Pro:** `items[].href` (`tel:`, `mailto:`, a map link), a large icon disc, and a copy-to-clipboard button.
- **Fallback today:** `facts` `tiles` with the values as text, plus links in markup.

### B7 `siteHeader` — dropdown groups · P0 · M
- **Seen:** ABOUT ▾ (About, Team, Mentors, Partners, Incubator), SERVICES ▾ (What we offer, Meetings & events).
- **Pro:**
  - `links[].items` makes a link a group, drawn as a disclosure menu with an icon and a one-line description per item
    (mega-menu style when `columns` > 1);
  - in the phone drawer the group becomes an accordion;
  - hover intent plus click, Esc and arrow keys (APG menu button);
  - `aria-current` on the group when a child is active.
- **Fallback today:** flat top links, with the second level in the drawer and footer.

### B8 `field` — conditional fields (`when`) · P0 · M
- **Seen:**
  - "Are you a student?" Yes → university and semester.
  - "Same as the applicant?" No → the contact block.
  - Patents yes → offices.
  - Visit type Group/Educational → group size.
  - Region Other → a text box.
- **Pro:**
  - `{"el":"field","name":"university","when":{"$form.isStudent":true}}`: hidden while false, and not required while
    hidden;
  - the server rule follows (a procedure input's `requiredWhen`).
- **Fallback today:** the fields are always shown, labelled "if you're a student", and optional.
- **Note:** views have `when`, but form inputs inside a wizard are still checked as required. This needs the compiler
  to drop hidden inputs from the step's required set (see D7).

### B9 `tabs` — `links` variant · P2 · S
- **Seen:** news categories; job type pills.
- **Pro:** tabs that write a query param instead of switching panels (`param` + `to`), with counts per tab.
- **Fallback today:** a row of `a` chips with `?category=`.

---

## C. New elements

### C1 `statGrid` · P0 · M
Big numbers with meaning: a value, a unit, a caption and an icon. They count up when scrolled into view.
- **Seen:**
  - 9 park highlights in a 3×3 grid on a dark glow band, with white icon discs;
  - 5 economic-contribution cards;
  - 4 incubator-impact numbers on a semicircle arc;
  - cohort tiles ("200,000 USD — funding opportunity").
- **Simple:**
  ```json
  {"el":"statGrid","source":{"entity":"Stat","public":true,"filter":{"where":{"group":"PARK"}}},"value":"{$s.value}","label":"{$s.label}"}
  ```
- **Pro:**
  - `unit`, `icon`, `hint`;
  - `countUp: true` parses the leading number of "530,680" / "PKR 15B+" / "25%", animates it once in view (≤1.2 s,
    `prefers-reduced-motion` shows the final value) and keeps the prefix and suffix;
  - `columns`;
  - `variant`: `grid` · `band` (dividers) · `tiles` (cards) · `arc` (on a semicircle) · `inline`;
  - `tone: "onDark"`;
  - `compare` (a change pill against a previous value);
  - `items` as an alternative to `source`.
- **Parts:** `root`, `item`, `icon`, `value`, `unit`, `label`, `hint`.
- **A11y:** a `dl`; the animated number is `aria-hidden`, with the final value in a visually hidden span.
- **Fallback today:** an `each` over `Stat` with the `@iconDot` and `@statNum` styles (no count-up, no arc).

### C2 `logoWall` · P0 · M
- **Seen:**
  - 30 company logos as dark tiles;
  - a partner logo row;
  - "Launchpad alumni" logos;
  - a strip of country flags.
- **Simple:** `{"el":"logoWall","source":{"entity":"Tenant","public":true,"filter":{"where":{"featured":true}}},"name":"{$t.name}","logo":"$t.logoUrl"}`
- **Pro:**
  - `to` (row link);
  - `variant`: `grid` · `row` · `marquee` (uses C3) · `tiles`;
  - `grayscale: "hover"` (colour on hover and focus);
  - `fallback: "initials" | "wordmark"` (the name set in the heading font when there is no logo);
  - `size`;
  - `max` + "View all" action;
  - `columns`;
  - `tone: "onDark"` (inverts dark logos).
- **A11y:** a list. Each logo is a link named by the company; decorative duplicates in the marquee are `aria-hidden`.
- **Fallback today:** an `each` of `avatar` (square, initials) + name tiles.

### C3 `marquee` · P1 · S
- **Seen:** the "In the news" press cards and partner logos scroll endlessly. The markup is duplicated by hand.
- **Simple:** `{"el":"marquee","children":[…]}`
- **Pro:**
  - `speed` (px/s);
  - `direction`;
  - `pauseOnHover` (default on), and a pause button (WCAG 2.2.2);
  - `fade` edges;
  - `gap`;
  - it clones children itself (clones `aria-hidden`, `inert`);
  - `prefers-reduced-motion` turns it into a scrollable rail.
- **Fallback today:** a `rail` (FOUNDRY and VOLT hand-roll keyframes in `customCss`).

### C4 `video` · P0 · M
- **Seen:** a looping MP4 behind the hero; YouTube links on the media page.
- **Simple:** `{"el":"video","src":"https://…/campus.mp4","poster":"unsplash:…"}`
- **Pro:**
  - `variant`: `background` (muted, loop, autoplay, `playsInline`, a pause control, poster on reduced motion or
    data-saver) · `inline` (controls, captions `tracks`) · `embed` (YouTube / Vimeo by id, privacy-enhanced domain,
    click-to-load facade with the poster);
  - `aspect`;
  - `overlay` children (the hero copy);
  - `scrim`.
- **Hero:** `hero` block `media: { video }`.
- **A11y:** the background video is decorative with a visible pause; inline videos need captions.
- **Fallback today:** a full-bleed `img` with a scrim.

### C5 `badgeRing` · P2 · S
- **Seen:** "Pakistan's largest innovation ecosystem · join" set on a slowly rotating circle around an arrow and
  "Pitch us".
- **Simple:** `{"el":"badgeRing","text":"Largest innovation ecosystem · Join ·","to":"explore","label":"Pitch us"}`
- **Pro:** `icon`, `size`, `speed`, `reverse`, `tone`; SVG `textPath` sized to the text; stops under reduced motion.
- **A11y:** one link with the label; the ring text is `aria-hidden`.
- **Fallback today:** a round lime button.

### C6 `timeline` · P0 · M · ↔ SOLACE `timeline`
- **Seen:**
  - **history:** 2004 → 2024 dots on a line, each with a caption;
  - **programme:** Orientation (Month 1) → … → Graduation (Month 5), with icons;
  - **how it works:** 6 numbered steps (Apply → Demo day).
- **Simple:** `{"el":"timeline","source":{"entity":"Milestone","public":true},"when":"{$m.year}","title":"{$m.title}"}`
- **Pro:**
  - `variant`: `horizontal` (scroll-snap on phones, with arrows) · `vertical` · `alternating` · `numbered`;
  - `icon`, `text`;
  - `current` (highlights the step reached, e.g. a cohort's month);
  - `items` instead of `source`;
  - groups (by year).
- **SOLACE** needs the same element for record history (encounters, claims), so build one element with both data
  modes.
- **A11y:** an ordered list; the current item has `aria-current="step"`.
- **Fallback today:** `steps` with `items` (programme), and markup dots on a line (about).

### C7 `prose` · P0 · M
- **Seen:** article bodies and job descriptions are rich HTML (paragraphs, bold, lists, links, inline images). The
  kit's `richText` block takes only fixed markdown written in the spec.
- **Simple:** `{"el":"prose","value":"$page.article.body"}`
- **Pro:**
  - `format: "markdown"` (the field holds markdown: headings, bold and italic, links, lists, quotes, images by
    `unsplash:` ref, tables);
  - `size` (`sm` / `base` / `lg`);
  - `toc: true` (from h2/h3, sticky on wide screens);
  - `readingTime`;
  - `dropCap`;
  - sanitising, external links opened with `rel=noopener`.
- **Needs** a `markdown` field type, or a `text` field rendered as markdown (see D3).
- **Fallback today:** `p` with `whitespace-pre-line` over a plain-text body, split into `standfirst`, `body` and
  `pullQuote`.

### C8 `personCard` + `socialLinks` · P1 · M
- **Seen:**
  - team: a tall photo, name, title and a LinkedIn icon;
  - mentors: a round photo with an expertise **ribbon**, name, organisation and LinkedIn;
  - authors: avatar, bio and LinkedIn.
- **Simple:** `{"el":"personCard","name":"{$p.name}","role":"{$p.title}","photo":"$p.photoUrl","to":{…}}`
- **Pro:**
  - `variant`: `portrait` · `round` · `row` · `compact`;
  - `tag` (ribbon);
  - `org`;
  - `bio` (clamped);
  - `links: {linkedin, x, web, email}` drawn by `socialLinks`, an element of its own with lucide and brand icons,
    labelled links, sizes and `variant` `icons` or `pills`.
- **Fallback today:** `card` with the photo, plus `avatar` for mentors; LinkedIn as a text link.

### C9 `breadcrumbs` · P1 · S
- **Simple:** `{"el":"breadcrumbs","items":[{"label":"Programmes","to":"programmes"},{"label":"{$page.p.name}"}]}`
- **Pro:** `auto` from the surface's page tree; collapses the middle on phones ("… ›"); emits BreadcrumbList JSON-LD.
- **A11y:** `nav` "Breadcrumb", with `aria-current="page"` on the last item.
- **Fallback today:** `pageHeader.back`.

### C10 `announcementBar` · P1 · S · ↔ SOLACE `notice`
- **Seen:** a sticky dark bar, "Applications for this cohort are now closed", with a CLOSED badge.
- **Simple:** `{"el":"announcementBar","text":"Applications for this cohort are closed","when":{…}}`
- **Pro:**
  - `tone`;
  - `badge`;
  - `link`;
  - `countdown` (until a deadline);
  - `dismissible` (remembered per visitor);
  - `sticky`;
  - `rotate` over several messages.
- **Fallback today:** a `div` bar under the header, with a `when`.

### C11 `slotPicker` · P0 · M · ↔ SOLACE `slotPicker`
- **Seen:** a visit date plus one of four fixed slots, Monday–Friday, booked a week ahead.
- **Simple:** `{"el":"slotPicker","date":"visitDate","slot":"slot"}` (the slot is an enum input, and its labels are the
  times)
- **Pro:**
  - `days` (allowed weekdays);
  - `minNotice` / `maxAhead`;
  - `capacity` from data (slots full, or "2 left");
  - `source` of taken slots;
  - a week strip on phones and a month grid on wide screens;
  - a time-zone note.
- **A11y:** the dates are a grid (as in `calendar`), the slots a radiogroup.
- **Fallback today:** a date `field` plus slot pills (`field` `type: pills`).

### C12 `consentList` · P0 · S
- **Seen:** 10 declarations plus terms, each a checkbox with a sentence; all are required.
- **Simple:** `{"el":"consentList","names":["declAccurate","declConduct","acceptTerms"]}`
- **Pro:**
  - "I agree to all" master checkbox (tri-state);
  - links inside the sentences (terms);
  - `required` per item;
  - a summary error ("2 declarations still to confirm") that focuses the first missing one;
  - printable.
- **Fallback today:** a `field` switch per input, with the server refusing a missing one.

### C13 `allocationInput` · P1 · M
- **Seen:** management / engineering / sales percentages that should total 100.
- **Simple:** `{"el":"allocationInput","names":["mgmtPct","engPct","salesPct"],"total":100}`
- **Pro:**
  - a live total with tone (under, exact, over);
  - a stacked bar preview;
  - "fill the rest" on the last field;
  - linked sliders;
  - `unit` (%, money).
- **A11y:** the group says "total 85 of 100"; it is announced politely.
- **Fallback today:** three number `field`s, and the server refuses a total that isn't 100.

### C14 `maskedInput` (a `field` kind) · P0 · S
- **Seen:**
  - phones typed as `0300-1234567` (digits only, max 11, dash after 4);
  - national ID `00000-0000000-0`;
  - registration numbers.
- **Pro:**
  - `mask: "0000-0000000"` or presets `phonePK`, `nationalId`, `iban`, `card`;
  - the caret kept across the inserted characters;
  - paste-friendly;
  - the stored value raw or formatted (`store: "raw" | "formatted"`);
  - the server `pattern` derived from the mask.
- **Fallback today:** `field` `type: tel`, plus a `pattern` on the input.

### C15 `repeater` · P1 · M · ↔ SOLACE `repeater`
- **Seen:**
  - engineering staff by degree (PhD / MS / BS, each with expertise and count);
  - products and websites, typed as `;`-separated text.
- **Pro:**
  - rows of a sub-form;
  - add, remove and reorder;
  - `min` / `max`;
  - totals;
  - it submits a `lines`-like list input.
- **Fallback today:** fixed fields (`phdCount`, `msCount`, `bsCount`) and text areas.

### C16 `sectionedForm` · P1 · L
- **Seen:** a 61–67 field single page with section titles and no progress indicator.
- **Pro:**
  - a long form with a sticky section nav (scroll-spy) and a completion meter per section;
  - "save draft" (a draft record, resumed later);
  - errors listed by section;
  - a review step before submitting.
- **Fallback today:** a `wizard` of 5–6 steps (MERIDIAN's choice anyway).

### C17 `leadCapture` · P1 · S (needs D1)
- **Seen:** a white card in the programme hero, "Get programme details" (name optional, email), which e-mails the
  brochure.
- **Pro:**
  - inline or card;
  - one to three fields;
  - a success state with a download;
  - a double-opt-in note;
  - spam protection (honeypot, rate limit).
- **Fallback today:** a "Download the brochure" link.

### C18 `shareBar` · P2 · S
Copy link (with a toast), LinkedIn, X, WhatsApp, e-mail, and the native `navigator.share` on phones. `variant`: `icons`
or `pills`; vertical sticky on wide article pages. **Fallback today:** none.

### C19 `authorCard` · P2 · S
Avatar, name, role, short bio, social links and "More by …". `variant`: `inline` (the byline) or `card` (the article
footer). **Fallback today:** an `avatar` + text.

### C20 `resourceList` · P2 · S
Downloads with a file-type icon, title, format and size, and a primary action (download or watch). It can be grouped by
kind, and has a `compact` variant. **Fallback today:** an `each` of rows with links.

### C21 `backdrop` · P1 · S
Decorative section textures behind children:
- `glow` (radial accent);
- `dots`;
- `grid`;
- `lines`;
- `particles` (a canvas, paused off-screen and under reduced motion);
- `noise`.

`tone` follows the palette. **Fallback today:** the `mr-glow` class in `customCss`.

---

## D. Compiler / runtime gaps (not changed; listed for a later decision)

| # | Gap | Effect on MERIDIAN today | Proposal |
|---|---|---|---|
| D1 | **Anonymous writes.** The only public write is registration (FORMAT.md §5.7). | Contact, visit, venue and every application need an account (wizard step 1); no anonymous lead capture | Procedures with `roles: "public"`, which add a captcha or honeypot, a per-IP rate limit, and an e-mail field that later links to an account |
| D2 | **Captcha / bot protection** | none | A pluggable verifier on public procedures and registration |
| D3 | **Rich text fields** (markdown or sanitised HTML) | Article and job bodies are plain text | A `markdown` field type + `prose` (C7) |
| D4 | **File uploads** (pitch deck, CV, logos, photos) | Links instead (`deckUrl`, `logoUrl`) | An `upload` field type (storage adapter, size and type rules) + a `fileUpload` element (↔ SOLACE) |
| D5 | **E-mail notifications** | In-app only | A notification channel adapter (SMTP) on `notify` |
| D6 | **Date-relative `publicWhere`** (`closesAt > now`) | A timer moves expired jobs to EXPIRED instead (fine) | `$now` in entity predicates |
| D7 | **Conditional required inputs** | Conditional fields are optional and always shown | `requiredWhen` on procedure inputs + `field.when` (B8) |
| D8 | **Many-to-many tags** (job skills, article tags) | Skills as one comma-separated string | A list field (`string[]`) or a generated link table, filterable with `in` |
| D9 | **Icons from data.** The `icon` element takes only a literal lucide name. | Stats, offerings and programme parts store an `icon` name; the `rowIcon` fragment draws it from a fixed list of 49 icons, each with a `when` | `icon` takes a value (`"icon": "$o.icon"`), checked against lucide at seed and save time, with a registry or a dynamic import |
| D10 | **External links from data.** `href` refuses a pure template (`"{$t.website}"`). | Stored URLs drop the scheme, and links are written `"https://{$t.website}"` (`mailto:{…}` works) | `href` accepts a value whose scheme is checked at runtime (http/https/mailto/tel only) |
| D11 | **Optional owner relations in scopes.** A scope's owner relation must be required. | TENANT is scoped on `Job.rep` only. The company area reads its tenant by filtering `Tenant.rep` (so `app:check` warns that TENANT can list tenants; tenant fields are public anyway) | Allow an optional owner (rows without one are invisible to the role) |
| D12 | **Bug: `detail.include` on a one-to-one inverse.** For example `TenantRep.company` (the inverse of a unique `Tenant.rep`), the generated include adds `orderBy`, which Prisma rejects, so the detail read is a 500. | Not used (see D11) | Emit `orderBy` only for to-many inverses (`tools/modctl/src/app/emit/api.ts` include builder) |
| D13 | **Sections that hide when their list is empty.** An `each` can show an `empty` slot but can't hide the heading around it. | Programme sections are gated by the programme's `kind`, and every programme has the parts its kind needs | `each.hideEmpty` with a `wrap` (`section`, `class`, heading children) drawn only when there are rows |
| D14 | **Data-driven accordion.** `accordion.items` are static; FAQs come from `Faq` rows. | `details`/`summary` markup in the `faqRow` fragment (the one `app:check` warning) | `accordion.source` + `as` + `title` / `body` row templates |
| D15 | **Public list reads under load.** `crud.ts` runs each anonymous list (`/shop/*`) as `prisma.$transaction([findMany, count])`. When 7 crawl sessions open list-heavy pages at once (the home page has 6 lists), the pool runs out and some reads fail with "Unable to start a transaction in the given time" (500). This is intermittent: 2 of 762 visits in the final crawls. | Nothing to do in the spec | Run the public list's `findMany` and `count` without a transaction, or raise the pool size (`connection_limit`) for dev |
