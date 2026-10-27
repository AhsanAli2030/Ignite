# AFTERGLOW — a live music venue, from ticket to door

AFTERGLOW is a 900-capacity room that sells tickets for its own shows and scans them at the door. It is
its own business with its own data model and workflows, and, like VOLT, every screen is a **view**
([FORMAT.md](../../docs/app-spec/FORMAT.md) §4.9): the manifest holds the markup, the generator compiles
it into the app's own React code. That includes sign-in, sign-up, the ticket wallet, the door list and
each surface's chrome.

## The spec

| File | What it holds |
|---|---|
| `afterglow.manifest.json` | **backend:** roles FAN, DOOR, PROMOTER and ADMIN, with groups `STAFF` and `BOOKERS`; fans see only their own orders. One setting: a show closes an hour after curfew. Five entities: Artist, Show, TicketTier, Fan, Order. A show copies its artist's genre and photo and sums its tiers (capacity, sold, left, the cheapest price still on sale); an order copies the show's title, doors and start, and its refund cutoff (48 hours before). **frontend:** the design, three surfaces with their own chrome, 18 view pages, 7 fragments and the 404. |
| `workflows/show.workflow.json` | `showFlow`: on sale, then closed by a timer an hour after curfew, which voids every ticket nobody scanned (`UNUSED`) and tells the crew how many came through the door. A promoter can cancel with a note: every valid order is refunded and its fan gets the note. |
| `workflows/order.workflow.json` | `orderFlow`: an order starts `PAID`. The door admits it once doors are open (it counts into the show and the fan's nights in). The fan refunds it up to 48 hours before the show; a promoter refunds any time, with a note the fan sees. Either way the tickets go back on sale. Show cancelled, not scanned. Fragment `recountShow`. |
| `workflows/buy.workflow.json` | `buyTickets` on a ticket tier (FAN): 1–6 tickets and a card. It checks the show is on sale and hasn't started and that the tier has that many left, charges price × quantity, then takes the tickets with a guarded counter, creates the order (`AG-100001` onwards) and messages the fan. A declined card buys nothing. It returns *"You're in — 2 × GA. Order AG-100023."* |
| `workflows/signup.workflow.json` | `fanSignup`: self sign-up as a FAN with a favourite genre, and a welcome message. |
| `seed/` | Staff accounts (`users.json`). Eight artists, ten shows over the next three weeks plus two past nights, two or three tiers each, one show nearly sold out (`catalog.json`). History (`scenarios.json`): six fans join and buy over six weeks, a declined card, two nights at the door (scans, then the timer voids the no-shows), a promoter refund of a duplicate order and a fan refund. |

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: a huge glowing *Tonight & beyond*, the next show as the hero, the lineup with date chips, the artist marquee and the room in numbers. `/shows`: every night grouped by day, with genre filter chips (`?genre=`). `/shows/[slug]`: the artist, times, house rules and the ticket panel: tier cards with what's left, quantity, card, the error line and pay; guests get *Sign in to buy*, a started show says sales are closed. `/venue`: getting here, doors, bags, ages and an FAQ. `/sign-in`, `/join`, the 404. |
| `fan` (FAN) | `/me`: the wallet, every order a ticket stub with its code, *Refund* while the window is open, and past nights stamped *Scanned in*, *Not scanned* or *Refunded*. `/me/profile` (a `record`), `/me/inbox` (`notifications`). |
| `crew` (staff) | `/crew`: Tonight, the current or next show with admitted against sold and the door list with *Admit*. `/crew/shows/[id]`: tiers, the order roster (admit, refund with a note), *Cancel show* and the history. Shows, artists and tiers (`crud`, promoters and admins), orders (`table`), how it works (`diagram`), team (`staffUsers`, admin), inbox. |

**Sign-in** is a frosted-glass card over drifting gradient blobs, *Back on the list*, with underline
inputs that glow on focus and the demo accounts as glowing chips. **Sign-up** is one centred page,
*Get on the list*: account, names and your sound as glowing radio chips, then on to the shows.

**Navigation:** the public site has a floating glass pill centred at the top; the fan area keeps the pill
on desktop and puts a glass tab bar at the bottom on phones; the crew get a dark control bar with big
live numbers (in the room, sold tonight, the next seven days, shows on sale).

**The look, "neon nightlife":** dark first, near-black violet (`#07030F`) with glassy cards, hot magenta
(`#FF2E93`) and electric cyan (`#22E1FF`); *daylight* is lilac-white with deep violet text. Unbounded
headlines over Sora, 2xl corners, pill buttons, soft shadows. `design.customCss` adds the drifting
blobs (still under `prefers-reduced-motion`), neon and magenta-to-cyan gradient type, glass, glow
shadows, ticket stubs notched where they tear off (a radial-gradient mask) with a dashed perforation, a
live equaliser, the artist marquee and the underline inputs.

## Run it

```bash
bun run app:check afterglow
bun run app:create afterglow          # first time: project, database afterglow_db, seed + scenarios
bun run app:gen afterglow             # after editing the spec
bun --cwd gen-projects/afterglow dev  # web http://localhost:3900 · api http://localhost:3901
bun run app:test afterglow            # generic API checks + scenario replay, against afterglow_test_db
```

The demo accounts are one click on the sign-in page (`/sign-in`): Fan · Jade, Door, Promoter and
Admin. Their credentials are in `seed/`. Times in the seed are relative to the moment it runs, so
"tonight" is always tonight; test cards are `4242 4242 4242 4242` (approved) and
`4000 0000 0000 0002` (declined).
