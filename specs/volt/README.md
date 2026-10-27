# VOLT — a fitness studio, every screen written in the manifest

VOLT is a different business from ShopCart, with its own data model and workflows. Its frontend goes
a step further than NORDE's: every screen is a **view** ([FORMAT.md](../../docs/app-spec/FORMAT.md)
§4.9). The manifest holds the markup itself: elements, Tailwind classes, conditions, actions. The
generator compiles it into the app's own React code. That includes sign-in, the join wizard, and each
surface's header and footer.

## The spec

| File | What it holds |
|---|---|
| `volt.manifest.json` | **backend:** roles MEMBER, FRONT_DESK, COACH and ADMIN, with groups `STAFF` and `DESK`. Settings: a 12-hour late-cancel window, 15 minutes' no-show grace, 14-day pauses, one pause per membership. Eight entities: ClassType, Coach, Room, ClassSession, Member, Plan, Membership, Booking. **frontend:** the design, three surfaces with their own chrome, 26 view pages, 2 fragments and the 404. |
| `workflows/session.workflow.json` | `sessionFlow`: a class completes on a timer, which marks no-shows and closes the waitlist; the desk can cancel it with a note, which refunds everyone. The `book` procedure, which says whether you got a spot or a place on the waitlist. |
| `workflows/booking.workflow.json` | `bookingFlow`: booked or waitlisted. Cancelling refunds the credit unless it is inside the late-cancel window, then promotes the first waitlister, who gets a message. Also: leave the waitlist, check in (from 30 minutes before class), no-show, class cancelled. |
| `workflows/membership.workflow.json` | `membershipFlow`: pause, resume (on a timer too), expire, cancel. The `buyPlan` procedure charges the card, then starts a membership for the plan's `durationDays`. |
| `workflows/fragments.workflow.json` | `takeSeat`, `refundCredit`. |
| `workflows/registration.workflow.json` | `memberSignup`: self sign-up as a MEMBER, with a welcome message. |
| `seed/` | Staff accounts (`users.json`). Rooms, class types, coaches, plans and two weeks of classes at real times (`catalog.json`). History (`scenarios.json`): members join, buy plans, attend and miss classes, and fill a small class with a waitlist. |

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: giant type, a marquee, today's classes, formats, coaches, pricing, a call to join. `/schedule`: the week by day, with Book, Join waitlist or Sign in to book. `/classes` and `/classes/[slug]`, `/coaches`, `/pricing` with an FAQ. `/sign-in`: a split screen with the demo accounts. `/join`: the three-step wizard. |
| `member` (MEMBER) | `/me`: the next class and the membership card. `/me/bookings`: upcoming and history; cancel, or leave the waitlist. `/me/membership`: pause or resume; buy a plan. `/me/profile`, `/me/inbox`. |
| `desk` (staff) | `/desk`: today's classes with live counts. `/desk/sessions/[id]`: the roster with check-in, and cancel class. Schedule, members, memberships, plans (admin), formats, coaches, rooms, how it works (the workflow diagrams), team (admin), inbox. |

The member area has an app-style header with the unread count, and a bottom tab bar on phones. The
desk has a side rail.

**The look:** near-black with an electric-lime accent (`#D4FF3A`), Anton headlines over Archivo,
square corners, no shadows, dark first. `design.customCss` adds the marquee and the outlined type.

## Run it

```bash
bun run app:check volt
bun run app:create volt          # first time: project, database volt_db, seed + scenarios
bun run app:gen volt             # after editing the spec
bun --cwd gen-projects/volt dev  # web http://localhost:3700 · api http://localhost:3701
bun run app:test volt            # the business rules, against volt_test_db
bun tools/modctl/test/app/volt.journey.ts   # the browser journey (FORMAT.md §13)
```

The demo accounts are one click on the sign-in page (`/sign-in`): Member · Maya, Front desk, Coach and
Admin. Their credentials are in `seed/`.
