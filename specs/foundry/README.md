# FOUNDRY — coworking for people who make things

FOUNDRY is a coworking space: people apply for a membership, a host approves it, and members book
meeting rooms with room credits and check in at reception. Like VOLT, every screen is a **view**
([FORMAT.md](../../docs/app-spec/FORMAT.md) §4.9): the markup lives in the manifest and compiles to the
app's own React code, including the terminal sign-in, the three-step application wizard and each
surface's chrome.

## The spec

| File | What it holds |
|---|---|
| `foundry.manifest.json` | **backend:** roles MEMBER and HOST (plus ADMIN), group `STAFF`, and a scope that limits members to their own applications, memberships and bookings. Settings: a 2-hour refund window, 15 minutes' no-show grace, a 30-day credit cycle. Six entities: Plan, Room, Member, Application, Membership, RoomBooking. Rooms, plans and the "busy" times of bookings (no names) are public. **frontend:** the design, three surfaces with their own chrome, 21 view pages, 2 fragments and the 404. EUR prices, `en-GB` dates and 24-hour times. |
| `workflows/application.workflow.json` | `applicationFlow`: submitted → approved, which starts an ACTIVE membership, loads the plan's room credits and tells the member; → declined, with a note the applicant reads; → withdrawn by the member. The `apply` procedure (on a Plan): one open application at a time, none while a membership is active; the hosts get a notification that links to the application. |
| `workflows/booking.workflow.json` | `bookingFlow`: booked → checked in (by a host, from 10 minutes before) → done (timer at the end); a no-show 15 minutes after the start (timer, the member is told); cancel by the member or a host, with the credits back when it's 2 hours or more away. The `bookRoom` procedure (on a Room): 1–4 hours, an ACTIVE membership, enough credits, and no overlap (`notExists` on the same room in BOOKED/CHECKED_IN with `startsAt < new end` and `endsAt > new start`); it takes the credits with a guarded `adjust`, sends a confirmation and returns a message. |
| `workflows/membership.workflow.json` | `membershipFlow`: active → ended on a timer at `endsAt`, or cancelled early by an admin with a note; both zero the member's credits. A timed self-transition tops the credits back up to the plan's amount every 30 days. |
| `workflows/registration.workflow.json` | `memberSignup`: self sign-up as a MEMBER with names, studio and team size, and a welcome message. |
| `seed/` | Staff accounts (`users.json`). Four plans and six rooms (`catalog.json`). History (`scenarios.json`): eight makers apply; five are approved, one declined, one cancelled early, two left in review; a week of room bookings with check-ins, a no-show and a refunded cancellation. |

**Scripted bookings.** Scenario bodies hold literal values, so a booking time can't be written relative to
the replay. `bookRoom` therefore also takes `startsIn` (minutes from now) next to `startsAt`; the
scenario's offsets were generated so the seeded bookings fall on the hour for the database they were
replayed into. Replayed later (e.g. by `app:test`), they keep their spacing at a different time of day.

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: a poster — the giant wordmark with the red square, numbered sections (01 Spaces, 02 Plans as a comparison table, 03 Apply, 04 The building). `/spaces`: the rooms as spec rows and today's public board. `/plans`: the comparison table and an FAQ. `/sign-in`: a terminal. `/apply`: the three-step application form. |
| `member` (MEMBER) | `/member`: the room credits as a giant number, the membership — or where the application stands — and the next booking. `/member/book`: rooms as table rows, a start time and hours, and what's taken in the next 48 hours. `/member/bookings`: coming up (cancel) and history. `/member/profile`, `/member/inbox`. |
| `reception` (staff) | `/reception`: today's board in time order with Check in, and the applications to review. `/reception/applications` and `/reception/applications/[id]`: approve, or decline with a note. Bookings, members, memberships, rooms, plans (admin), team (admin), how it works (the workflow diagrams), inbox. |

**Navigation.** The site has an index bar (wordmark, then `01 Spaces 02 Plans 03 Apply`) under a status
ticker, and a full-screen index drawer on phones. The member area is a left column listing the sections
in mono. Reception is a dense, ruled two-row top bar with live counts.

**Sign-in and sign-up.** Sign-in is a black terminal, even in light mode: `foundry ~ % login`, the inputs
as prompt lines, `↵ enter`, the demo accounts as `login --as member` lines and a blinking cursor, beside a
Swiss grid with the red square. Sign-up is "Apply", form AF-01: account, then you (it registers), then the
application (plan rows, start date, about your work), which runs `apply` and lands on the member page.

**The look:** Swiss / brutalist / typographic. White and near-black with one signal red (`#E0301E`, white
text on it passes AA), black 2px rules everywhere (white in dark mode), Space Grotesk 700 headings set
huge and tight over JetBrains Mono, square corners, no shadows, uppercase mono microcopy, hover inverts.
`design.customCss` adds the status ticker, the dot grid, the terminal cursor, and brings the kit's tables
and panels into the same 2px rule system (inverted table headers).

## Run it

```bash
bun run app:check foundry
bun run app:create foundry          # first time: project, database foundry_db, seed + scenarios
bun run app:gen foundry             # after editing the spec
bun --cwd gen-projects/foundry dev  # web http://localhost:4000 · api http://localhost:4001
bun run app:test foundry            # generic API checks + scenario replay, against foundry_test_db
```

The demo accounts are one keystroke on the sign-in page (`/sign-in`): `member` (Maya, a resident desk
with rooms booked), `applicant` (Priya, an application in review), `host` and `admin`. Their credentials
are in `seed/` and the manifest's `frontend.auth.demoAccounts`.
