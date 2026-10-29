# MERIDIAN Science & Technology Park — master spec

## 1. Product summary

MERIDIAN is the website and back office of a science and technology park. The park sits on a university campus
(the invented *Margalla University of Science & Technology*, "the university"). It has 70+ acres, 500,000+ sq ft of
space, special economic and technology zone status, and 100+ resident companies.

The website has four jobs:

1. **Attract tenants.** International and local companies take R&D office space. The site sells the zone's tax
   status, the university's labs and talent, and the facilities, then takes a detailed space application.
2. **Run startup programmes.** A pre-incubation programme (*Launchpad*, 5 months), a growth accelerator (*Orbit*,
   2 years), time-boxed cohorts (*Shield*, a dual-use technology cohort), and outreach programmes. Each has its own page,
   eligibility, timeline, FAQ and application.
3. **Show the ecosystem.** It shows resident companies, their open jobs, news and stories, partners, the team and
   mentors, and the park's numbers.
4. **Sell the campus.** That means guided campus visits for students, founders, institutions and companies, and
   meeting and event venues (meeting rooms, a seminar hall, an auditorium, a boardroom, a lounge).

Behind the site is a **console** for the park's staff:
- the programmes team screens startup applications;
- the facilities team handles space applications, visits and venue bookings;
- the outreach team publishes news, approves job posts and answers enquiries.

Two kinds of outside users have their own area:
- **resident companies** post jobs and keep their profile current;
- **applicants** follow every request they made.

## 2. Principles

1. **Data, not pages.** The reference site hand-builds one page per programme. MERIDIAN has one programme page, filled
   from a `Programme` and its parts (offerings, eligibility, timeline, stats, FAQ). A new cohort is a row, not a
   release.
2. **Every record has a home.** Tenants, people, venues, articles and jobs each get a detail page with a shareable URL.
   On the reference site, tenants and jobs only exist in modals, and people have no page at all.
3. **One account, every request.** The reference site's big forms already create a portal account. MERIDIAN makes that
   the rule: an applicant signs up once (the first step of any form) and sees every application, visit, booking and
   enquiry, with its status, in **My requests**.
4. **Long forms become wizards.** A 67-field single page becomes 4–6 named steps. The bulky parts (staffing split,
   declarations) each get their own step, and the person can always see where they are.
5. **Same feel, cleaner.** It keeps the identity of black bands, lime accents, outline + solid display headings, icon
   stats and photo mosaics. It drops the noise: duplicated sections, autoplaying carousels with no controls, and
   centred justified paragraphs.

## 3. Audiences and personas

| Persona | Wants | Lands on | Converts by |
|---|---|---|---|
| **Founder, early stage** (student or first-time) | Workspace, mentors, a structured programme | Home → Explore → *Startup* → Launchpad | Applying to Launchpad |
| **Founder, growth stage** | Investors, market access, office space | Programmes → Orbit | Applying to Orbit |
| **International company / SME** | A compliant R&D base with tax incentives and talent | Home → R&D space | Space application → site visit → offer |
| **Educational institution** | A campus tour for students | Explore → *Institute* → Visit | Booking a visit |
| **Event organiser** (company, NGO, university) | A room for 10–800 people | Services → Venues | Venue request |
| **Job seeker** | Tech jobs at resident companies | Jobs | Applying on the employer's link |
| **Press / partner** | News, brand assets, contacts | Newsroom, Media, Contact | Enquiry |

## 4. Roles

| Role | Staff | Who | Can |
|---|---|---|---|
| `ADMIN` | yes | Park management | Everything, including staff accounts and site content |
| `PROGRAMMES` | yes | Incubation managers | Programmes and their parts, startup applications, mentors |
| `FACILITIES` | yes | Estate and events | Space applications, visits, venue bookings, venues |
| `OUTREACH` | yes | Marketing and communications | Articles, authors, job approval, enquiries, partners, tenants, people, site numbers |
| `TENANT` | no | A resident company's representative | Their company profile; post, close and see their jobs |
| `APPLICANT` | no | Anyone who signed up through a form | Submit and follow their own requests; withdraw or cancel; accept an offer |

Groups:
- `STAFF` = ADMIN | PROGRAMMES | FACILITIES | OUTREACH;
- `CONTENT` = ADMIN | OUTREACH;
- `INTAKE` = ADMIN | PROGRAMMES;
- `ESTATE` = ADMIN | FACILITIES.

A person has one role (a generator rule). A tenant representative who also wants to apply to a programme uses a second
email. This is listed as an open question.

## 5. Glossary

| Term | Meaning |
|---|---|
| Programme | A startup programme: pre-incubation, accelerator, cohort or outreach. It is either active or past, and its intake is open or closed. |
| Part | One item on a programme page: an offering, an outcome, an eligibility criterion, a requirement, a timeline step, a headline stat or an FAQ. |
| Intake | Whether a programme accepts applications now (`isOpen`) and until when (`deadline`). |
| Startup application | An application to a programme (`SA-1001`). |
| Space application | A company's application for R&D office space (`CA-1001`). |
| Visit request | A guided campus tour on a date and slot (`VR-1001`). |
| Venue booking | A request to use a venue for an event (`VB-1001`). |
| Enquiry | A message to the park (`EQ-1001`). |
| Tenant | A resident company, listed in the directory. |
| Representative | A tenant's login (`TenantRep`), linked to its tenant by staff. |
| Zone | The park's special economic zone and special technology zone status, which gives tenants tax incentives. |

## 6. Module map

| # | Module | Public pages | Console | Workflows |
|---|---|---|---|---|
| 1 | **Home & story** | Home, About, Explore (persona chooser), Media kit | Site numbers, milestones, offerings, FAQs, resources | – |
| 2 | **Programmes** | Programmes hub (impact numbers, active and past), Programme detail, Apply | Programmes + parts, startup applications | `startupApplication` |
| 3 | **R&D space** | Space for companies, Apply for space | Space applications | `spaceApplication` |
| 4 | **Visits** | Visit the park, Book a visit | Visits by day | `visitRequest` |
| 5 | **Venues** | Services, Venues, Venue detail, Book a venue | Venue bookings, venues | `venueBooking` |
| 6 | **Directory** | Residents, Resident detail, Partners | Tenants, partners, representatives | – |
| 7 | **Jobs** | Jobs (search and filters), Job detail | Job approval | `job` |
| 8 | **Newsroom** | News (search, category, paging), Article | Articles, authors | `article` |
| 9 | **People** | Team, Mentors, Person | People | – |
| 10 | **Contact** | Contact (details + message) | Enquiries | `enquiry` |
| 11 | **My requests** | – (applicant area) | – | all of the above, applicant side |
| 12 | **Company area** | – (tenant area) | – | `job`, tenant side |

## 7. State machines

```mermaid
stateDiagram-v2
  direction LR
  state "Startup application" as SA {
    [*] --> SUBMITTED
    SUBMITTED --> SCREENING: start screening
    SCREENING --> SHORTLISTED: shortlist
    SHORTLISTED --> INTERVIEW: invite to pitch
    INTERVIEW --> ACCEPTED: accept
    SUBMITTED --> REJECTED: decline
    SCREENING --> REJECTED: decline
    SHORTLISTED --> REJECTED: decline
    INTERVIEW --> REJECTED: decline
    SUBMITTED --> WITHDRAWN: withdraw
    SCREENING --> WITHDRAWN: withdraw
  }
```

| Workflow | States (final in bold) | Who moves it |
|---|---|---|
| `startupApplication` | SUBMITTED → SCREENING → SHORTLISTED → INTERVIEW → **ACCEPTED** · **REJECTED** · **WITHDRAWN** | INTAKE; the applicant withdraws while SUBMITTED or SCREENING |
| `spaceApplication` | SUBMITTED → REVIEW → SITE_VISIT → OFFERED → **APPROVED** · **DECLINED** · **WITHDRAWN** | ESTATE. The applicant accepts an offer (→ APPROVED) or withdraws before an offer. |
| `visitRequest` | REQUESTED → CONFIRMED → **COMPLETED** · **NO_SHOW** · **CANCELLED** | ESTATE confirms and closes. The applicant cancels before the day. |
| `venueBooking` | REQUESTED → CONFIRMED → **COMPLETED** · **DECLINED** · **CANCELLED** | ESTATE. COMPLETED fires on a timer an hour after the end. |
| `job` | PENDING → PUBLISHED → **CLOSED** · **EXPIRED**; PENDING → **REJECTED** | The tenant posts. CONTENT approves or rejects. The tenant or CONTENT closes. EXPIRED fires on a timer at the deadline. |
| `article` | DRAFT → PUBLISHED → **ARCHIVED** | CONTENT |
| `enquiry` | NEW → ANSWERED → **CLOSED**; NEW → **CLOSED** | OUTREACH |

## 8. Business rules

**Applications**
1. **Reference numbers.** Every request gets a human reference, allocated in the creating transaction: `SA-`, `CA-`,
   `VR-`, `VB-`, `EQ-`, then 4 digits from 1001. It is shown in the success message and in My requests. *Observed:* the
   reference site shows "Your reference number is …" for 15 s.
2. **Duplicate guard.**
   - An applicant can't have two live applications to the same programme. Live means not REJECTED or WITHDRAWN.
   - A company can't have two live space applications.
   - The message is the reference site's: "Your application has already been received." (*from code:* HTTP 409).
3. **Closed intake.** A programme with `isOpen = false` refuses applications ("Applications for this cohort are
   closed."). Its page shows a closed banner and the date intake closed, and hides the apply buttons. *Observed* on the
   cohort page.
4. **Declarations.** A startup application needs every declaration ticked:
   - accurate information;
   - no concurrent programme;
   - data consent;
   - attendance;
   - professional conduct;
   - acceptance of the board's decision;
   - terms.

   The reference site has 11 checkboxes. MERIDIAN keeps the 7 that differ in meaning (forms.md §1). The server
   refuses a missing one.
5. **Staffing split.** A space application's management, engineering and sales percentages must add up to 100.
   *(From code:* three number fields; the server rule is inferred.)

**Visits and venues**
6. **Visit notice.** A visit must be booked at least `visitNoticeDays` (7) days ahead. *Observed:* "at least one week
   in advance". Tours run Monday to Friday, 09:00–16:00, in four slots: 09:00–10:30, 11:00–12:30, 14:00–15:30 and
   16:00–17:30.
7. **Group size.** Individual visits are for 1–5 people; group and educational visits for up to 60. *(Inferred:* the
   reference site asks for a group size only for group and educational visits.)
8. **Venue capacity.** A venue booking's attendees can't exceed the venue's capacity.
9. **Venue clash.** A booking may not overlap a CONFIRMED or REQUESTED booking of the same venue ("That venue is
   already held for part of that time.").

**Jobs, news and directory**
10. **Job expiry.** A published job expires at its deadline (`closesAt`), automatically. The public board lists only
    PUBLISHED jobs. *Observed:* the reference site filters out jobs past their deadline in the browser; MERIDIAN does
    it on the server.
11. **Tenant link.** A representative's account can post jobs only once staff have linked it to a tenant ("Your
    account isn't linked to a company yet.").
12. **Publishing.** Only PUBLISHED articles are public. Publishing stamps `publishedAt` unless it was set.
13. **Directory.** Only tenants with `listed = true` appear, sorted by name. Featured tenants lead the logo wall.

## 9. Notifications (in-app)

| Event | To | Text |
|---|---|---|
| Startup application submitted | INTAKE | New application SA-1001 — *startup* for *programme* |
| …moved on (shortlist, invite, accept, decline) | applicant | Your application SA-1001: *state wording* |
| Space application submitted | ESTATE | New space application CA-1001 — *company* |
| …site visit set, offer made, approved | applicant | Your space application CA-1001: … |
| Visit requested / confirmed / cancelled | ESTATE / applicant | Visit VR-1001 on *date*, *slot* … |
| Venue requested / confirmed / declined | ESTATE / applicant | *Venue* on *date*: … |
| Job posted | CONTENT | New job to review — *title* at *company* |
| Job approved / rejected / expired | tenant rep | Your job *title* is live / was not approved / has expired |
| Enquiry received / answered | OUTREACH / applicant | Enquiry EQ-1001: … |

The reference site e-mails these. The generator delivers in-app only (see elements.md §D).

## 10. Integrations and assets (reference site → MERIDIAN)

| Reference site | MERIDIAN |
|---|---|
| reCAPTCHA on every form | None. The sign-up step stands in for it, and captcha is a compiler gap (elements.md §D). |
| Third-party form mailer on Contact | Enquiry workflow |
| Brochure e-mailed on request | The programme's brochure is a public download (`Resource`); the lead-capture card is a gap |
| Background video in the hero, YouTube links | A photo hero; `video` is a kit gap |
| Logos and documents served by the portal with signed URLs | `unsplash:` photos and initials avatars; documents are links |
| Analytics and heatmaps | Out of scope |

## 11. Non-functional

- Every page is usable at 390 px, with no sideways scroll. It works in light and dark, and with a keyboard.
- Public reads go through the anonymous API with `ui.public` fields only, so contact e-mails of applicants never
  leak.
- Times show in the park's time zone (Asia/Karachi), money in PKR.
- Content changes (a new cohort, a stat, an FAQ) never need a deployment.

## 12. Non-goals

- Payments. Venue quotes are a number on the booking, and invoicing happens offline.
- File uploads (pitch decks, CVs, logos). Links stand in until the kit has an upload element.
- A full tenant self-service portal (offices, staff passes, utilities).
- Applicant-side document exchange, interview scheduling by calendar, e-mail.

## 13. Open questions

1. Should anonymous visitors be able to send the contact form, book a visit and get a brochure without an account? This
   needs public procedures with captcha and rate limits (a compiler change).
2. One person, two roles: is a tenant representative who applies to a programme a second account (today), or should
   roles become a set?
3. Should venue bookings be priced (rates per venue and duration) and paid online, or stay offline-quoted?
4. Should mentors have a login (office hours, matched startups)?
5. Should job seekers apply inside MERIDIAN (needs CV upload), or keep the employer's link?
