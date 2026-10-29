# MERIDIAN — data model

Every entity also gets `id`, `createdAt` and `updatedAt`. A workflow subject also gets `state`. `?` marks an optional
field, `=x` a default and `!` a unique one. *Public* fields are readable without signing in, through the anonymous API.

```mermaid
erDiagram
  Programme ||--o{ ProgrammePart : parts
  Programme ||--o{ StartupApplication : applications
  Programme ||--o{ Resource : resources
  Programme ||--o{ Tenant : alumni
  Applicant ||--o{ StartupApplication : ""
  Applicant ||--o{ SpaceApplication : ""
  Applicant ||--o{ VisitRequest : ""
  Applicant ||--o{ VenueBooking : ""
  Applicant ||--o{ Enquiry : ""
  Venue ||--o{ VenuePhoto : photos
  Venue ||--o{ VenueBooking : bookings
  Tenant ||--o| TenantRep : rep
  Tenant ||--o{ Job : jobs
  TenantRep ||--o{ Job : posted
  Author ||--o{ Article : articles
```

## Shared enums

| Enum | Values | Used by |
|---|---|---|
| Sector | `AGRITECH` `AUTOTECH` `DEFTECH` `EDTECH` `ENERGYTECH` `FINTECH` `HEALTHTECH` `GREENTECH` `AI_DATA` `OTHER` | Tenant, StartupApplication, SpaceApplication. These are the reference site's 8 thematic sectors, plus AI & data and Other. |
| Building | `TOWER_ONE` `TOWER_TWO` `INNOVATION_CENTRE` `INCUBATOR` | Tenant, Job, Venue |

The generator makes one Prisma enum per field (`TenantSector`, `StartupApplicationSector` …). The values are the same
everywhere.

## Content

### Programme (public, by `slug`)
| Field | Type | Notes |
|---|---|---|
| slug | string! | `launchpad`, `orbit`, `shield` … |
| name | string | "Launchpad" |
| kind | enum `PRE_INCUBATION` `ACCELERATOR` `COHORT` `OUTREACH` | |
| audience | enum `STARTUP` `COMPANY` `INSTITUTE` | The Explore persona it shows under |
| tagline | string | Hero line |
| summary | text | Card and Explore text |
| overview | text | The "Programme overview" body |
| duration | string | "5 months", "2 years", "4 months, mostly online" |
| cohort | string? | "Cohort 7" |
| isOpen | boolean=true | Intake open |
| deadline | date? | Closing date |
| closedNote | text? | Shown when closed |
| active | boolean=true | Active, or Past on the Programmes hub |
| partnerName | string? | Co-running partner (cohorts) |
| partnerNote | text? | "About the partner" |
| coverUrl | string | Hero photo |
| cardUrl | string | Card photo |
| sortOrder | int=0 | |
| published | boolean=true | `publicWhere` |

### ProgrammePart (public)
| Field | Type | Notes |
|---|---|---|
| key | string! (optional) | A natural key for the seed; staff may leave it empty |
| programme | → Programme (Cascade, `parts`) | |
| kind | enum `OFFERING` `OUTCOME` `ELIGIBILITY` `REQUIREMENT` `STEP` `STAT` `FAQ` | |
| title | string | An offering's or step's name, a stat's caption, a question |
| text | text? | Its description or answer |
| value | string? | A stat's figure ("200,000 USD") or a step's when ("Month 2") |
| icon | string? | A lucide name |
| sortOrder | int=0 | |

### Offering (public): what the park offers, by kind
| Field | Type | Notes |
|---|---|---|
| key | string! | |
| kind | enum `SERVICE` `FACILITY` `BENEFIT` `CRITERION` `AUDIENCE` `EXPECT` | Services page, space page (facilities, benefits, eligibility), visit page (audience, what to expect) |
| title | string | |
| text | text? | |
| value | string? | e.g. "100+", "15 minutes" |
| icon | string? | |
| sortOrder | int=0 | |

### Stat (public): the park's numbers
| Field | Type | Notes |
|---|---|---|
| key | string! | |
| group | enum `PARK` `ECONOMY` `INCUBATOR` | Home highlights; About's economic contribution; Programmes hub impact |
| value | string | "71.3", "PKR 20B", "250+" |
| unit | string? | "Acres" |
| label | string | "Total area" |
| icon | string? | |
| sortOrder | int=0 | |

### Milestone (public)
| year | string! | title | string | text | text | sortOrder | int=0 |
|---|---|---|---|---|---|---|---|

### Faq (public)
| key | string! | topic | enum `GENERAL` `VISIT` `SPACE` `VENUES` `JOBS` | question | string | answer | text | sortOrder | int=0 |
|---|---|---|---|---|---|---|---|---|---|

### Resource (public): downloads and media
| Field | Type | Notes |
|---|---|---|
| slug | string! | |
| title | string | "Park presentation 2026" |
| kind | enum `PRESENTATION` `BRAND` `BROCHURE` `VIDEO` `REPORT` | |
| url | string | A link (no uploads) |
| format | string | "PDF · 12 MB", "Video · 2:20" |
| programme | → Programme? (SetNull, `resources`) | A programme's brochure |
| sortOrder | int=0 | |

## Directory

### Tenant (public, by `slug`)
| Field | Type | Notes |
|---|---|---|
| slug | string! | |
| name | string | |
| sector | Sector | |
| category | enum `MULTINATIONAL` `SME` `STARTUP` `RESEARCH` | "MNCs, SMEs, startups and R&D houses" (*observed*) |
| building | Building | |
| office | string? | "Floor 13, suite 1302" |
| tagline | string? | |
| about | text? | |
| website | string? | |
| email | string? | Public contact (*observed:* the tenant quick view shows one) |
| logoUrl | string? | None means initials |
| country | string=Pakistan | Where the company is from |
| founded | int? | |
| headcount | int? | |
| featured | boolean=false | Leads the home logo wall |
| alumniOf | → Programme? (SetNull, `alumni`) | "Launchpad alumni" logos |
| listed | boolean=true | `publicWhere` |
| rep | → TenantRep? (SetNull, unique, `company`) | The login that manages it. Staff set it with `linkRep`. |

### TenantRep (principal of `TENANT`)
`user` (→ User, unique), `email` (string!), `firstName`, `lastName`, `phone?`, `jobTitle?`, `companyName` (what they
typed at sign-up). Staff link the company with the `linkRep` action (it sets `Tenant.rep`, found by the rep's e-mail).

### Partner (public, by `slug`)
`slug!`, `name`, `kind` enum `ACADEMIC` `GOVERNMENT` `CORPORATE` `INVESTOR` `NETWORK` `DIPLOMATIC`, `about` text,
`website?`, `logoUrl?`, `country`, `sortOrder`.

### Person (public, by `slug`)
| Field | Type | Notes |
|---|---|---|
| slug | string! | |
| name | string | |
| kind | enum `TEAM` `MENTOR` | |
| team | enum `LEADERSHIP` `INNOVATION` `OUTREACH` `OPERATIONS` `FINANCE` `MENTORS` | Team page groups, in this order |
| title | string | Job title |
| expertise | string? | A mentor's tag ("Fintech", "Legal") |
| organisation | string? | |
| bio | text? | |
| photoUrl | string? | |
| linkedinUrl | string? | |
| sortOrder | int=0 | |
| published | boolean=true | |

## Venues

### Venue (public, by `slug`)
| Field | Type | Notes |
|---|---|---|
| slug | string! | |
| name | string | |
| kind | enum `MEETING_ROOM` `SEMINAR_HALL` `AUDITORIUM` `BOARDROOM` `LOUNGE` | |
| building | Building | |
| capacity | int | Largest seated party |
| capacityNote | string | "861 with the gallery, 510 without" |
| summary | text | |
| idealFor | string | |
| coverUrl | string | |
| videoConferencing, projector, soundSystem, stage, avSupport, airConditioning, wifi, catering, stepFree | boolean | The feature list |
| sortOrder | int=0 | |
| bookable | boolean=true | `publicWhere` |

`detail.include.photos`: `VenuePhoto` (`venue` → Venue Cascade, `url`, `caption?`, `sortOrder`).

## News

### Author (public, by `slug`)
`slug!`, `name`, `role`, `bio` text, `avatarUrl?`, `linkedinUrl?`.

### Article (public, by `slug`; workflow `article`)
| Field | Type | Notes |
|---|---|---|
| slug | string! | |
| title | string | |
| category | enum `NEWS` `STORY` `EVENT` `PARTNERSHIP` `VISIT` | |
| standfirst | text | The card excerpt and the lead |
| body | text | Paragraphs separated by blank lines (no rich text: elements.md §D) |
| pullQuote | text? | |
| coverUrl | string | |
| coverCaption | string? | *Observed:* thumbnails carry a caption |
| author | → Author (Restrict, `articles`) | |
| readMinutes | int=3 | |
| featured | boolean=false | |
| publishedAt | datetime? | Set on publish (system) |

`publicWhere`: state PUBLISHED. `ui.filters`: category. Search: title, standfirst.

## Jobs

### Job (public; workflow `job`)
| Field | Type | Notes |
|---|---|---|
| tenant | → Tenant (Cascade, `jobs`) | |
| rep | → TenantRep (Cascade, `jobs`) | Who posted it: the scope owner for TENANT. Every job comes from a representative (`postJob`). |
| companyName, companySlug | string | Copied from the tenant (one relation hop on cards) |
| companyLogo | string? | |
| title | string | |
| type | enum `FULL_TIME` `PART_TIME` `CONTRACT` `INTERNSHIP` | *From code* |
| level | enum `ENTRY` `MID` `SENIOR` `EXECUTIVE` | *From code* |
| workMode | enum `ON_SITE` `HYBRID` `REMOTE` | |
| building | Building | |
| skills | string | Comma-separated tags |
| summary | text | Card text |
| description | text | |
| responsibilities | text | One per line |
| requirements | text | One per line |
| benefits | text? | |
| salaryMinCents, salaryMaxCents | money? | *From code:* `salary.min`, `salary.max` |
| applyUrl | string? | Where to apply (the employer's own form) |
| applyEmail | string? | |
| closesAt | datetime | The deadline. The `expire` timer fires then. |
| postedAt | datetime? | Set on approval (system) |
| reviewNote | text? | Why it was rejected (system) |

`ui.filters`: type, level, workMode, building. Search: title, companyName, skills.

## Requests (all scoped to the applicant)

### Applicant (principal of `APPLICANT`)
`user` (→ User, unique), `email!`, `firstName`, `lastName`, `phone?`, `city?`, `organisation?`.

### StartupApplication (`SA-1001`)
| Field | Type | Notes |
|---|---|---|
| ref | string! | numbering |
| applicant | → Applicant (Cascade, `startupApplications`) | |
| programme | → Programme (Restrict, `applications`) | |
| programmeName | string | Copied |
| startupName | string | |
| sector | Sector | |
| stage | enum `IDEA` `PROTOTYPE` `MVP` `SEED` `GROWTH` | *From code:* Idea, Prototype, MVP, Seed (plus Growth for the accelerator) |
| startedOn | date? | |
| teamSize | enum `SOLO` `TWO_THREE` `FOUR_SIX` `SEVEN_PLUS` | *From code:* "Solo founder", "1-2", "4-6" |
| problem, solution, advantage | text | The three essay questions |
| traction | text? | Accelerator: customers, revenue, growth |
| defenceUseCase | text? | Cohort: the dual-use case |
| ipStatus | enum `NONE` `IN_PROGRESS` `FILED` `GRANTED` | *From code* |
| founderName, founderPhone | string | |
| altPhone | string? | |
| city | string | |
| region | enum `PUNJAB` `SINDH` `KP` `BALOCHISTAN` `CAPITAL` `GB_AJK` `ABROAD` | *From code* (+ abroad) |
| isStudent | boolean=false | |
| university, semester | string? | Only when a student |
| linkedinUrl, deckUrl | string? | Links, in place of uploads |
| screeningNote, decisionNote | text? | Staff |
| interviewAt | datetime? | Set by "invite to pitch" |
| decidedAt | datetime? | |

The declarations are procedure inputs, checked and not stored. They are listed in forms.md §1.

### SpaceApplication (`CA-1001`)
| Field | Type | Notes |
|---|---|---|
| ref | string! | |
| applicant | → Applicant (Cascade, `spaceApplications`) | |
| companyName | string | |
| website | string? | |
| headquarters | string | |
| registrationNo | string | |
| yearFounded | int | |
| employees | int | |
| sector | Sector | |
| spaceSqft | int | Space needed |
| moveIn | enum `ONE_MONTH` `THREE_MONTHS` `SIX_MONTHS` `LATER` | *From code:* "Within 1–6 month(s)" |
| mgmtPct, engPct, salesPct | int | Must add up to 100 |
| phdCount, msCount, bsCount | int | Engineering staff by degree |
| researchAreas | text | |
| hasPatents | boolean=false | |
| patentOffices | string? | |
| products | text | |
| collaborate | enum `ENGINEERING` `COMPUTING` `BUSINESS` `LIFE_SCIENCES` `NATURAL_SCIENCES` `DESIGN` `SOCIAL_SCIENCES` `NONE` | The university school to work with |
| labAccess | boolean=false | Plans to use the labs |
| contactName, contactRole, contactPhone | string | Point of contact |
| nationality | string | |
| isAlumnus | boolean=false | |
| about | text | Why the park |
| siteVisitAt | datetime? | |
| offeredSqft | int? | |
| offerNote, decisionNote | text? | |
| decidedAt | datetime? | |

### VisitRequest (`VR-1001`)
`ref!`, `applicant`, `kind` enum `INDIVIDUAL` `GROUP` `EDUCATIONAL` `DELEGATION`, `organisation?`, `groupSize` int,
`visitDate` date, `slot` enum `MORNING` (09:00–10:30) `LATE_MORNING` (11:00–12:30) `AFTERNOON` (14:00–15:30) `LATE`
(16:00–17:30), `purpose` text, `requirements?` text, `guide?` string, `staffNote?` text.

### VenueBooking (`VB-1001`)
`ref!`, `applicant`, `venue` (→ Venue Restrict, `bookings`), `venueName`, `eventTitle`, `eventKind` enum `MEETING`
`WORKSHOP` `CONFERENCE` `SEMINAR` `PRESS` `OTHER`, `startsAt`, `endsAt` (datetime), `attendees` int, `organisation?`,
`needs?` text, `quoteCents?` money, `staffNote?` text.

### Enquiry (`EQ-1001`)
`ref!`, `applicant`, `topic` enum `TENANCY` `PROGRAMMES` `PARTNERSHIP` `VENUES` `MEDIA` `CAREERS` `OTHER`, `subject`,
`message` text, `reply?` text, `repliedAt?` datetime.

## Indexes and uniqueness

- Natural keys: `slug`, `key`, `year`, `email`, `ref`. Every one is unique.
- One live startup application per (applicant, programme), and one live space application per applicant. These are
  procedure preconditions, not unique indexes, because a declined applicant may apply again.
- `Tenant.rep` is unique: one representative manages one company.

## Settings

| Key | Type | Value | Public |
|---|---|---|---|
| `visitNoticeDays` | int | 7 | yes |
| `jobGrace` | duration | `PT0S` (a job expires exactly at its deadline) | no |
