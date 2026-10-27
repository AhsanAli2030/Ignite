# ATLAS — small-group travel, written as an editorial magazine

ATLAS is a small-group travel company: twelve travellers at most, guides who grew up there, and departures
you hold with a 20% deposit. Like VOLT, every screen is a **view** ([FORMAT.md](../../docs/app-spec/FORMAT.md)
§4.9): the manifest holds the markup, the generator compiles it into the app's own React code. That includes
sign-in, the passport application, each surface's header and footer, and the 404.

## The spec

| File | What it holds |
|---|---|
| `atlas.manifest.json` | **backend:** roles TRAVELLER, GUIDE, OPS and ADMIN, with groups `STAFF` and `DESK` (ADMIN, OPS). Five entities: Destination, Trip, Departure, Traveller, Booking. Departures copy what the public pages and bookings need from their trip (title, price, the 20% deposit per traveller, gateway, destination) in an `afterWrite` hook, and keep `seatsLeft` as a guarded counter next to a recount of `seatsSold`. Travellers only ever see their own bookings. **frontend:** the design, three surfaces with their own chrome, 23 view pages, 5 fragments and the 404. |
| `workflows/departure.workflow.json` | `departureFlow`: a departure leaves on a timer at `startsAt` (any unpaid booking is released), comes home on a timer at `endsAt` (every paid booking becomes TRAVELLED), or is cancelled by operations with a note (every traveller is refunded in full and told why). The `reserve` procedure: pick 1–4 travellers and a card; the seats are held first, then 20% of `price × travellers` is charged (`mulDiv`), and the booking is created with the balance due 30 days before departure (within 3 days when booking later than that). Reservations close a week out. |
| `workflows/booking.workflow.json` | `bookingFlow`: DEPOSIT_PAID → PAID_IN_FULL (`payBalance` charges the balance, then `settle`), FORFEITED on a timer at `balanceDueAt` (seats released, deposit kept), CANCELLED by the traveller (seats released, deposit non-refundable, any balance paid comes back), REFUNDED when the departure is cancelled, TRAVELLED when it comes home (`tripsCompleted` is recounted: a new passport stamp). |
| `workflows/fragments.workflow.json` | `recountSeats`: what a departure has sold, and what is left. |
| `workflows/registration.workflow.json` | `travellerSignup`: the passport application, with a welcome message. |
| `seed/` | Staff accounts (`users.json`). Six destinations, eight trips and seventeen departures from last August to next June (`catalog.json`). History (`scenarios.json`): seven travellers join, hold seats and pay balances through the summer; Leo's balance lapses; the summer's trips come home with stamps; Patagonia fills to its last seat; Tomás cancels the Sahara; operations cancel a March departure and refund it; the Sahara group is on the road. |

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: a magazine cover on a full-bleed photo, the six destinations as an asymmetric grid, the departure board with seats left, why small groups, a pull quote, the passport band. `/destinations` and `/destinations/[slug]`, `/trips/[slug]` (facts strip, highlights, the route, the booking rules, its departures with Reserve or Sign in to reserve), `/departures` (the whole board), `/about`. `/sign-in`: a postcard beside the form, with the demo accounts as luggage tags. `/join`: the passport application, one page. |
| `traveller` (TRAVELLER) | `/my`: boarding passes, each with its route, dates, deposit paid, the balance and its due date, a Pay balance form and Cancel; earlier and cancelled trips below. `/departures/[id]/reserve`: travellers 1–4 as cards, the card, Pay 20% deposit, and the rules beside it. `/my/passport`: the data page and a stamp for every trip. `/my/profile`, `/my/inbox`. |
| `ops` (staff) | `/ops`: the departures with seats sold and state. `/ops/departures/[id]`: the manifest (lead traveller, contact, party, paid, balance due), Cancel departure with a note, and the logbook. Schedule (add departures), bookings, travellers, trips, destinations, team (admin), how it works (the workflow diagrams), inbox. |

The public site has a left-aligned masthead with the issue line and a drawer from the left on phones. The
traveller's area has a boarding-pass header (passenger name, barcode stub). Operations have a top bar.

**The look:** warm paper (`#F3EEE4`) with deep-forest ink, a forest primary and a sunset accent (`#E0703B`);
at night, forest-black with paper type and a sage primary. Gloock headlines over DM Sans, big image radii,
pill buttons, no shadows. `design.customCss` adds the paper grain, the dashed route (an itinerary rail when
narrow), faded passport stamps, the boarding-pass perforation and barcode, the guilloche and MRZ line of the
passport pages, the postcard and its perforated postage stamp, drop caps and pull quotes.

## Run it

```bash
bun run app:check atlas
bun run app:create atlas          # first time: project, database atlas_db, seed + scenarios
bun run app:gen atlas             # after editing the spec
bun --cwd gen-projects/atlas dev  # web http://localhost:4200 · api http://localhost:4201
bun run app:test atlas            # the generic API checks, against atlas_test_db
```

The demo accounts are one click on the sign-in page (`/sign-in`): Traveller · Nora, Operations · Rafa,
Guide · Sigrún and Admin · Elena. Their credentials are in `seed/`. Test cards: `4242 4242 4242 4242` is
approved, `4000 0000 0000 0002` is declined.

Re-seeding (`app:gen atlas --seed`) rewrites the catalog's fields on existing departures, seat counters
included, so run it only on a fresh database.
