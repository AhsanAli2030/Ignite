# MERIDIAN — pages

Each page lists:
- what the reference site shows (*observed*);
- MERIDIAN's sections, with the data, element and phone behaviour of each;
- any change made, and why.

"Element" names a kit element (ELEMENTS.md) or a marketing block (FORMAT.md §4.4). A **gap** tag points to
[elements.md](elements.md): the element that should draw it, and the fallback used today.

## 0. The frame (every public page)

**Reference site.** A black sticky bar holds:
- the logo mark with "Defining innovation";
- links ABOUT ▾ (About, Team, Mentors, Partnerships, Incubator), SERVICES ▾ (What we offer, Meetings & events),
  NEWSROOM, RESIDENTS and JOBS;
- a lime pill, "Join".

On phones the bar becomes a burger menu.

The footer is black, with four columns:
- the brand;
- Media & resources (official deck, brand guidelines, videos);
- Quick links (the university, newsroom, contact, join);
- Contact, with icons for address, e-mail and phone.

Below them: the copyright, a credit and social icons.

**MERIDIAN.**
- **Header.** `siteHeader`, dark bar, links: About, Programmes, Space, Residents, Jobs, News. The actions are "Visit"
  (outline) and "Apply" (lime, to Explore). The account menu shows Sign in / Company login when signed out, and My
  requests, Company or Console by role when signed in. The phone drawer adds Team, Mentors, Partners, Services,
  Venues, Media and Contact, with the address and phone as notes.
  - *Gap:* `siteHeader` dropdown groups (the reference site's ABOUT ▾ / SERVICES ▾). Until then the drawer carries the
    second level and the footer carries the rest.
- **Footer.** `siteFooter` `bigBrand`, dark (`design.footer.tone`), with four columns:
  - Park: About, Team, Mentors, Partners;
  - Work with us: Programmes, R&D space, Venues, Visit;
  - Media: News, Media kit, Contact;
  - Contact lines: address, `mailto:`, `tel:`.

  It has a theme switch.

## 1. Home `/`

| # | Section | Reference site | MERIDIAN | Element |
|---|---|---|---|---|
| 1 | Hero | Full-bleed **background video**; the park's name in lime capitals; an outlined italic tagline; "Hi-tech economic zone and special technology zone"; a "1st science technology park" ordinal; a **rotating circular-text badge** ("Pakistan's largest innovation ecosystem · join") around "Pitch us" | A full-bleed campus photo with a dark scrim; the eyebrow "Special economic & technology zone"; the title "MERIDIAN *Science & Technology* Park" (outline emphasis); a lead; Apply / Plan a visit; a "1st" ordinal note | markup over `img` · *gaps:* `video`, `badgeRing` |
| 2 | Intro | The logo mark beside "Powered by the university's innovation ecosystem" (outline + solid) and a paragraph; "About us" | The same split: a paragraph and a link to About | `pageHeader` (split) + link |
| 3 | Park highlights | A **dark band with a particle glow**; 9 stats, each in a white icon circle with the value, a lime unit and a caption (3×3); a "Pitch us" badge again | Dark band; 9 `Stat` rows (group PARK) in a 3×3 grid of icon, value, unit and label; it becomes 2 columns on phones | `each` Stat · *gaps:* `statGrid` (count-up), `backdrop` (glow) |
| 4 | Life at the park | A **masonry mosaic** of 8 event photos in 4 columns of different heights, drifting at different speeds (parallax) | A masonry of 8 photos (CSS columns) | *gap:* `gallery` `masonry` variant |
| 5 | Home to 100+ companies | A black band; a **wall of 30 logo tiles** (5×6); "View all companies" | Dark band; featured `Tenant` logos as tiles (logo, or initials), linking each tile to the resident's page | `each` Tenant + `avatar` · *gap:* `logoWall` |
| 6 | Our partners | Grey band; a single row of partner logos | Partner logos in a row | `each` Partner · *gap:* `logoWall` (marquee) |
| 7 | Visit | A dark band: tours Monday–Thursday 09:00–16:00, "Get started" | A CTA band: "Visit the park" with the tour hours, "Book a visit" | `cta` block |
| 8 | In the news | A **press-card marquee**: 9 press clippings with a date and headline, listed twice for the infinite loop | The 6 latest published articles as cards in a `rail`, "All news" | `rail` + `card` · *gap:* `marquee` |

**Changes.** The duplicated "Pitch us" badge and the duplicated news markup are gone. The news shows the park's own
articles rather than external clippings.

## 2. About `/about`

| Section | Reference site | MERIDIAN |
|---|---|---|
| Hero | A collage of eight national landmarks; "Driving innovation *in Pakistan*" (outline) | `pageHeader` banner over a campus photo |
| Intro | Founded in 2019 inside the university; anchor tenants named | `richText` paragraph |
| Genesis | A **horizontal timeline** (2004 → 2024: incubator, board approval, feasibility study, PPP approval, SEZ declaration, innovation centre) with dots on a line | `Milestone` rows on a horizontal line that scrolls sideways on phones. *Gap:* `timeline`. |
| Why the park | A neon art image beside a long paragraph: students, faculty, 71.3 acres, SEZ/STZ, 350+ labs, 60+ research areas, centres of excellence, top-50 SDG model zone | Two columns: the reasons as `features` (cards, 2 columns) + a photo |
| Economic contribution | 5 stat cards (PKR 20B revenue, 15B raised, 2.4B in R&D, 165+ projects, 100+ technology transfers) | `Stat` group ECONOMY in a row of tiles. *Gap:* `statGrid`. |
| International R&D hub | A **strip of country flags** | Chips naming tenant home countries. *Gap:* `logoWall` (flags). |
| Join | "Join Pakistan's premier innovation hub", Apply now / Visit campus | `cta` |

## 3. Explore `/explore`

**Reference site.** The title "Explore *the park*", a line of three benefits, and three **persona pills** (Startup ·
International company · Educational institute). Choosing one shows that persona's programme cards (photo, title,
paragraph, "Learn more").

**MERIDIAN.** `pageHeader` (centred) and `tabs` (pills) with three panels:
- **Startup:** active programmes with audience STARTUP, as cards;
- **Company:** the R&D space card;
- **Institute:** the visit card.

The selected tab is kept in `?for=`.

## 4. Programmes hub `/programmes` (the reference site's incubator page)

**Reference site.**
- A black hero: "Established since 2004", a glitchy wordmark, "Supporting the next generation of tech
  entrepreneurs";
- an **impact arc**: 4 stats on a red semicircle with particles (250+ startups graduated, 400M+ in funded programmes,
  25% female-led, 15K+ community);
- "Programmes" with **Active / Past** tabs: 4 active cards and 6 past ones (sponsor-funded programmes, each with a
  paragraph).

**MERIDIAN.**
- `pageHeader` banner (dark);
- `Stat` group INCUBATOR as 4 big numbers (*gap:* `statGrid` arc);
- `tabs` (underline) Active / Past, each a grid of programme `card`s. A card shows the photo, the name, the kind as its
  badge and the summary. Active cards link to their page; past cards show their summary only.

## 5. Programme `/programmes/[slug]` (one page for every programme)

| # | Section | Shown when | Data | Element |
|---|---|---|---|---|
| 0 | Closed bar | `isOpen = false` | closedNote, deadline | a sticky bar under the header. *Gap:* `announcementBar`. |
| 1 | Hero | always | coverUrl, name, tagline, duration, cohort | `pageHeader` banner + photo, with breadcrumbs Home › Programmes › Name (*gap:* `breadcrumbs`); Apply now (when open) and Brochure (when a resource exists) |
| 2 | Overview | always | overview | outline + solid heading, paragraph, photo |
| 3 | Headline stats | parts of kind STAT | value, title, text | a row of tiles (the cohort's "200,000 USD funding opportunity, 20+ OEMs …") |
| 4 | What we offer | OFFERING | icon, title, text | `features` grid, dark band (14 for pre-incubation, 8 for the accelerator) |
| 5 | What you'll achieve | OUTCOME | icon, title, text | cards with photos (accelerator) |
| 6 | Eligibility / requirements | ELIGIBILITY, REQUIREMENT | icon, title, text | 3×2 cards (the reference site's pastel cards) |
| 7 | Timeline / how it works | STEP | value (Month 1…), title, text | horizontal numbered steps (`steps` element, `items`, outside a wizard). *Gap:* `timeline`. |
| 8 | Alumni | tenants with `alumniOf` = this programme | logo, name | logo row. *Gap:* `logoWall`. |
| 9 | Partner | partnerName | partnerNote | a panel |
| 10 | FAQ | FAQ | title, text | `accordion` (separated) |
| 11 | How to apply | always | isOpen, deadline | `cta`: Apply now + a deadline `countdown`, or "Applications are now closed" |

The reference site's three hand-built pages become one data-driven page. Its "Get programme details" form becomes the
brochure link.

## 6. Apply `/programmes/[slug]/apply`

The programme wizard (forms.md §1). It uses the `auth` layout: a photo aside with the programme's name and "What
happens next" (`steps` vertical).

## 7. R&D space `/space` (the reference site's "Solution for companies & R&D firms")

| Section | Reference site | MERIDIAN |
|---|---|---|
| Hero | Building photo, "Solution for companies *& R&D firms*", breadcrumbs | `pageHeader` banner |
| Facilities | 6 cards: university ecosystem, collaborative workspace, 24/7, café, event places, gym | `Offering` FACILITY, as `features` cards |
| Eligibility / target sectors | **Pill tabs**: three criteria cards with bullet lists / the 8 sectors | `tabs` (pills): `Offering` CRITERION cards / sector chips |
| Workspaces & culture | A tilted photo collage | `gallery` grid (fallback for *masonry*) |
| Key benefits | A dark band of 15 icon benefits (CCTV, SEZ, 8 sectors, 100+ companies, 41 anchors, 64 startups, airport in 15 min …) | `Offering` BENEFIT, as an icon grid on a dark band |
| How to apply | A paragraph, Apply now | `cta` → `/space/apply` |
| FAQ | – | `Faq` topic SPACE (new) |

## 8. Visit `/visit`

| Section | Reference site | MERIDIAN |
|---|---|---|
| Hero | "Visit the cutting-edge ecosystem *of the university*" | `pageHeader` banner |
| Overview | A paragraph + photo + Apply now | the same |
| Target audience | 4 cards: students, founders, institutions, industry | `Offering` AUDIENCE |
| What to expect | 6 cards: guided tour, programme overview, labs, startups, innovation managers, interactive sessions | `Offering` EXPECT |
| Schedule | Monday–Friday 09:00–16:00, a week ahead; "Book your visit" opens the form inline | the times as `facts` tiles, plus "Book a visit" → `/visit/book` |
| FAQ | – | `Faq` VISIT |

## 9. Services `/services` and venues

- **`/services`** (*observed:* "What we offer", 10 cards: university access, 24/7, café, event places, gym, parking,
  mentorship, collaborative workspace, two bank branches). MERIDIAN shows `Offering` SERVICE cards + a venues teaser
  rail + a `cta`.
- **`/venues`** (*observed:* "Meetings & events", a paragraph, **pill tabs of 5 venues**, a **coverflow carousel** of 6
  photos per venue with arrows, and 5 spec cards per venue: capacity, ideal for, AV, furniture, climate). MERIDIAN shows
  a grid of venue `card`s (cover, name, "Seats up to N", the kind as the badge). *Gap:* `gallery` `coverflow`.
- **`/venues/[slug]`** (new): `pageHeader`, then:
  - `gallery` mosaic of the photos;
  - `facts` tiles (capacity, capacityNote, building, ideal for);
  - `featureList` of the equipment booleans;
  - "Request this venue" → `/venues/[slug]/book`;
  - FAQ (topic VENUES).

## 10. Residents `/residents` and `/residents/[slug]`

**Reference site.** "Our tenants": 148 logo cards (logo, name, "Visit website"). Clicking one opens a **quick-view
modal** (name, website, "About company", e-mail). There is no search, filter or page per company, and the list is
10,900 px long.

**MERIDIAN.**
- **`/residents`:**
  - `pageHeader`;
  - a search form (`q`) and sector and category filters (`filters` inline, choice sections);
  - a count (`stat`);
  - a grid of tenant tiles (logo or initials `avatar`, name, sector, building), 24 per page with `pagination`.
- **`/residents/[slug]`:**
  - `pageHeader` with the logo;
  - tagline, about;
  - `facts` (sector, category, building and office, founded, headcount, country);
  - website and e-mail links;
  - "Open roles" (its PUBLISHED jobs as cards);
  - "Alumni of …" when set.

*Gap:* `card` `quickView` (to keep the reference site's modal as an option).

## 11. Jobs `/jobs` and `/jobs/[id]`

**Reference site.**
- "Career opportunity *at the park*";
- a white search card holding a text search (title, skills, keywords) with a 500 ms debounce, *job type* and
  *experience level* selects, and Reset;
- 9 job cards per page with "load more". Each card shows a logo, the company, the title, the location, type and level
  badges, a 3-line excerpt, skill chips, posted and deadline dates, and "View details";
- the details open in a **modal**: job type, experience, location, salary, the description (rich text with the apply
  link inside), responsibilities and requirements.

Expired jobs are filtered out in the browser (*from code*).

**MERIDIAN.**
- **`/jobs`:** `pageHeader`; a search form (`q`) with `filters` (choice: type, level, work mode); a result count; job
  `card`s (horizontal: company avatar, title, company · building, type · level, posted, a closing `countdown`), 12 per
  page with `pagination`.
- **`/jobs/[id]`:**
  - `pageHeader` (back to jobs);
  - `facts` tiles (type, level, mode, building, salary range, closes);
  - description, responsibilities, requirements and benefits as paragraphs (`whitespace-pre-line`);
  - skills as chips;
  - an Apply panel (applyUrl / applyEmail) and the company panel linking to the resident.

*Gaps:* `pagination` `loadMore`, `prose` (rich descriptions).

## 12. News `/news` and `/news/[slug]`

**Reference site.**
- "Newsroom", a sort toggle (newest / oldest first) and "Search blogs by title";
- 6 cards per page (cover, date, title, 3-line excerpt, "Read more"), "Previous · Page 1 of 23 · Next";
- the article page shows the author (avatar, bio, LinkedIn), cover with caption, HTML paragraphs and inline images.

**MERIDIAN.**
- **`/news`:** `pageHeader`; a search form; category `tabs` as links (`?category=`); a featured lead story (the newest
  featured article as a horizontal `card`); a grid of `card`s (cover, category badge, date, title, standfirst), 9 per
  page, `pagination`.
- **`/news/[slug]`:** a narrow layout:
  - category eyebrow, title, standfirst, author line (`avatar`, name, role, date, read time);
  - the cover `img` with its caption;
  - the body (`whitespace-pre-line`) and a pull quote;
  - an author card;
  - "More stories" `rail`.

*Gaps:* `prose`, `shareBar`, `authorCard`, a sort toggle.

## 13. Partners `/partners`

**Reference site.** 9 partner cards (logo + name). Hovering **flips a card** to a dark face with the description
(each card is rendered twice, *observed*).

**MERIDIAN.** Partner cards grouped by kind (academic, corporate, investors, networks, government and diplomatic): logo
or initials, name, country and about. The description is always visible (no hover-only content). *Gap:* `card`
`reveal` for the flip as an option.

## 14. People `/team`, `/mentors`, `/people/[slug]`

**Reference site.**
- **Team:** groups (Leadership, Innovation & projects, Marketing & outreach, Operations, Finance). Each person is a tall
  photo card with name, title and a LinkedIn icon.
- **Mentors:** 18 cards, each with a round photo, a **ribbon tag** (expertise), name, organisation and LinkedIn.
- There are no profile pages.

**MERIDIAN.**
- **`/team`:** one section per team, in order. Person cards: photo, name, title, linking to the profile.
- **`/mentors`:** cards with an `avatar` (lg), an expertise badge, name and organisation.
- **`/people/[slug]`:** photo, name, title, team or expertise, bio and LinkedIn.

*Gaps:* `personCard`, `socialLinks`.

## 15. Media kit `/media`

**New.** The footer's Media & resources links (deck, brand guidelines, videos) are collected on one page: `Resource`
rows grouped by kind, each with its format line and a download link. *Gap:* `resourceList`.

## 16. Contact `/contact`

**Reference site.** "Let's *connect*": three icon cards (call, e-mail, visit), "Send us a message" (name, e-mail,
subject, message), "Contact with us" (social).

**MERIDIAN.** `pageHeader`; `facts` tiles (phone, e-mail, address, hours); the enquiry wizard (forms.md §5) beside a
`map` pin of the campus; FAQ (GENERAL).

## 17. Account pages

- **`/login`:** `auth` layout, sign-in form and demo accounts.
- **`/join`:** the applicant registration on its own.
- **`/company/join`:** the tenant representative registration.

## 18. 404

"This page has moved on" (outline display), with links to Programmes, Residents and News, inside the site chrome.

---

## Applicant area `/me` (APPLICANT)

| Page | Content |
|---|---|
| `/me` My requests | `pageHeader` ("Hello, {first name}"); `tabs`: Applications / Space / Visits / Venues / Enquiries, each a `dataTable` of the applicant's rows (ref, what, date, `status` in the customer's words) linking to its detail |
| `/me/applications/[id]` | `progress` block over the startup flow; `record` (customer audience); `workflowActions` (withdraw); `timeline` |
| `/me/space/[id]` | the same for a space application; *Accept offer* when OFFERED |
| `/me/visits/[id]`, `/me/venues/[id]`, `/me/enquiries/[id]` | `record` + `workflowActions` (cancel) + `timeline`; an enquiry shows the reply |

## Company area `/company` (TENANT)

| Page | Content |
|---|---|
| `/company` | The linked company's profile (`each` own Tenant): logo, facts, "Edit profile" (`editProfile` form in a `dialog`), "View public page"; a notice while unlinked |
| `/company/jobs` | `dataTable` of own jobs (title, type, closes, `status`), "Post a job" |
| `/company/jobs/new` | the `postJob` form (no children: the kit draws every field) |
| `/company/jobs/[id]` | `record` + `workflowActions` (close) + `timeline` |

## Console `/console` (staff)

| Page | Roles | Content |
|---|---|---|
| Dashboard | STAFF | KPIs (new applications 30d, space applications, visits this week, open enquiries, jobs to review); `queue` blocks for each team's inbox; `chart` of applications by state |
| Startup applications | INTAKE | `table` with tabs by state, search, programme facet → detail |
| Application detail | INTAKE | `record` sections (startup, idea, founder), `workflowActions`, `timeline` |
| Space applications + detail | ESTATE | same pattern |
| Visits | ESTATE | the next 30 days grouped by day (`each` `groupBy`), with confirm, cancel, done and no-show buttons per row; `table` of all |
| Venue bookings + detail | ESTATE | `table` by state → detail with `workflowActions` |
| Enquiries + detail | CONTENT | `queue` of NEW; detail with reply |
| Jobs | CONTENT | `queue` of PENDING with approve and reject; `crud` of all jobs |
| Articles | CONTENT | `crud` with transitions per row; authors `crud` |
| Directory | CONTENT | tabs: tenants `crud` (row actions *Link a representative*, *Save profile*), representatives, partners, people, applicants |
| Programmes | INTAKE | `crud` of programmes + `crud` of parts (facet by programme) + resources |
| Venues | ESTATE | `crud` of venues + photos |
| Site content | CONTENT | tabs: stats, milestones, offerings, FAQs |
| How it works | ADMIN | `diagram` of every workflow (it reads every workflow's counts, so only admins) |
| Team | ADMIN | `staffUsers` |
