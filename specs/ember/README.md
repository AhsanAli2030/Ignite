# EMBER — a wood-fired restaurant, booked by the seating

EMBER is a sixty-cover restaurant built around one oven. Guests book a **seating** (a block of covers
released at a time), parties of seven or more ask the host for the long table, and the host runs the
night from a service sheet. Like VOLT, every screen is a **view** ([FORMAT.md](../../docs/app-spec/FORMAT.md)
§4.9): the manifest holds the markup, the generator compiles it into the app's own React code, including
sign-in, the reserve wizard and each surface's header and footer.

## The spec

| File | What it holds |
|---|---|
| `ember.manifest.json` | **backend:** roles GUEST, HOST and CHEF (plus ADMIN), with groups `STAFF`, `FOH` (front of house) and `KITCHEN`. Settings: large parties from 7, a 4-hour late-cancel window, no-shows 20 minutes into the seating. Six entities: MenuSection, Dish, ServiceDay (the day's fire special), Seating, Guest, Reservation. **frontend:** the "candlelit" design, three surfaces with their own chrome, 20 view pages and the 404. |
| `workflows/reservation.workflow.json` | `reservationFlow`: up to six are confirmed on the spot and take their covers off the seating (a guarded counter); seven to twelve become a REQUESTED table the host approves (taking the covers then) or declines with a note, and unanswered requests lapse when the seating starts. Seat from 30 minutes before; a seated table completes on a timer when the seating ends (the guest's visits are recounted); a confirmed table not seated 20 minutes in is a no-show and its covers return. Guest or host can cancel: covers come back, and inside four hours it is a late cancel. Messages at confirmed, request received, approved, declined, lapsed, cancelled and thank-you; the host hears about new requests and guest cancellations. |
| `workflows/seating.workflow.json` | `seatingFlow`: a seating closes its book when it starts (timer); the host can cancel a whole seating with a note, which cancels every table on it and tells each guest. The `reserve` procedure (GUEST), whose `message` says either "You're confirmed…" or "Request sent to the host…". |
| `workflows/fragments.workflow.json` | `takeCovers`, `releaseCovers`. |
| `workflows/registration.workflow.json` | `guestSignup`: names, mobile and allergies, with a welcome message. |
| `seed/` | Staff (`users.json`). The menu, thirteen days of fire specials and 104 seatings: lunch at 12:30 and dinner every half hour from 18:00 to 21:00, across the dining room, the terrace and the counter (`catalog.json`). History (`scenarios.json`): eight guests sign up, three nights of dinners (seated, a no-show, a cancellation), tonight's book, the week ahead, and large parties approved, declined and waiting. |

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: the oven hero with an ember glow, tonight's seatings (Reserve opens a quick dialog for a signed-in guest), dishes from the menu, the story of the fire, the long table, this week's specials, visit. `/menu` with dotted leaders and diet tags, `/large-parties`, `/visit` with an FAQ. `/reserve`: the three-step wizard. `/sign-in`: a card floating over the dark dining room, demo accounts beneath. `/join`: one form on a printed-menu card. |
| `guest` (GUEST) | `/table`: upcoming tables as big date cards with Cancel, past tables. `/table/profile` (allergies travel with every booking), `/table/inbox`. |
| `host` (staff) | `/host`: tonight's service sheet, seating by seating, with Seat and Cancel. `/host/requests` (approve or decline large parties), `/host/reservations/[id]` with its history. The book, seatings, menu & specials, guests, how it works (the workflow diagrams), team (admin), inbox. |

**Sign-up is reserve-first.** `/reserve` asks *when* (a day chip, which sets `?day=`, then a seating card,
the party size and an occasion), then *who* (registers; skipped when signed in), then *confirm* (notes and
a recap; runs `reserve` on `$form.seating`). `/join` is the plain one-form account.

**Navigation.** The site has a slim top bar with a centred wordmark and a Reserve pill, and a drawer on
phones. The guest area has underlined tabs. The host stand's top bar reads like a service sheet: the date
and tonight's covers, with the menu in pills below (a drawer on phones).

**The look:** "candlelit". Dark by default (charcoal-brown `#14100C`, cream `#F1E7DA`, ember `#E0613F`,
brass `#C9A46A`); the light scheme is "daylight lunch" (parchment, espresso, a deeper ember, aged brass).
Instrument Serif headlines with its real italic for the emphasis words, Figtree for text. Rounded corners,
pill buttons, soft shadows. `design.customCss` adds a film-grain overlay, dotted menu leaders, a breathing
ember glow behind the big headlines, a flickering flame mark and ornamental brass rules.

## Run it

```bash
bun run app:check ember
bun run app:create ember          # first time: project, database ember_db, seed + scenarios
bun run app:gen ember             # after editing the spec
bun --cwd gen-projects/ember dev  # web http://localhost:3800 · api http://localhost:3801
bun run app:test ember            # generic API checks + scenario replay, against ember_test_db
```

The demo accounts are one click on the sign-in page (`/sign-in`): Guest · Isla, Host · Theo, Chef · Ines
and Owner · Rosa. Their credentials are in `seed/`.

**Seed dates are relative.** Seatings and specials are written as `now+2d@19:30`, so a fresh database
always has tonight and the next nine days. The scenarios never run timers: the API's scheduler closes past
seatings, completes seated tables and marks no-shows within half a minute of starting.

**Re-seeding resets the cover counters.** `app:gen ember --seed` re-applies every catalog field, including
each seating's `coversLeft` and `coversBooked`. Editing a seating (any save in Seatings) recomputes both
from the tables it holds.
