# Fluff & Co. — a pet grooming salon, every screen written in the manifest

Fluff & Co. is a grooming salon for dogs (and cats). Pet parents join, add their pets and book spa
days; the salon moves each appointment from check-in to the spa to ready for pickup, writes a report
card, and every sixth groom is free. Like VOLT, every screen is a **view**
([FORMAT.md](../../docs/app-spec/FORMAT.md) §4.9): the markup lives in the manifest and compiles to the
app's own React code, including sign-in, the two-step join wizard, the three surface chromes and the 404.

## The spec

| File | What it holds |
|---|---|
| `fluff.manifest.json` | **backend:** roles OWNER (pet parent), RECEPTION and GROOMER plus ADMIN, with groups `STAFF`, `DESK` (admin + reception) and `SPA` (admin + groomers); OWNER is scoped to their own pets and appointments. Settings: a $20 surcharge for large and giant pets, five stamps for a free groom, a 30-minute grace before a no-show. Six entities: Service, Groomer, Owner, Pet, Appointment, Block (diary blocks: breaks and prep that nobody can book over). **frontend:** the design, three surfaces with their own chrome, 22 view pages, 6 fragments and the 404. |
| `workflows/appointment.workflow.json` | `appointmentFlow`: BOOKED → CHECKED_IN (reception, from 30 minutes before drop-off) → IN_SPA (groomer) → READY (groomer, with a required report card that goes to the pet parent) → PICKED_UP (reception: a stamp unless the groom was free, a groom on the owner's count and a spa day on the pet's). BOOKED → CANCELLED by the owner or reception before drop-off (a free groom gives the five stamps back); BOOKED → NO_SHOW on a timer. |
| `workflows/booking.workflow.json` | `addPet` (owners: name, dog or cat, size, breed, temperament; no duplicate names) and `book` on a Service (owners: their own pet, a groomer, a drop-off time). `book` checks the pet is theirs, refuses overlaps for the groomer, the pet and the groomer's diary blocks, prices large and giant pets with the surcharge, and makes the groom free when the owner has five stamps. Its message says which: "This one's on us!" or "Booked!". |
| `workflows/registration.workflow.json` | `ownerSignup`: self sign-up as a pet parent, with a welcome message. |
| `seed/` | Staff accounts (`users.json`). The spa menu, four groomers and diary blocks (`catalog.json`). History (`scenarios.json`): three pet parents with five pets, months of picked-up grooms with report cards, a cancellation, a no-show, upcoming bookings, and a busy "today" across every column of the board. |

## The screens

| Surface | Pages |
|---|---|
| `site` (public) | `/`: a bouncy hero, the spa menu, how it works 1-2-3, the groomers, a gallery, the stamp card and a call to book. `/services` with an FAQ, `/groomers`. `/book`: owners pick a pet, a treatment, a groomer and a drop-off time; guests are asked to join; staff are pointed to the board. `/sign-in`: a centred card with a paw blob and the demo accounts as stickers. `/join`: the "Join the pack" wizard (you, then your pet). |
| `pack` (OWNER) — Pack HQ | `/pack`: your pets, what's up next and an add-pet form. `/pack/visits`: upcoming spa days with a live tracker and Cancel, and past report cards. `/pack/stamps`: the stamp card. `/pack/profile`, `/pack/inbox`. A floating tab bar on phones. |
| `salon` (staff) | `/salon`: today's board, Booked / Checked in / In the spa / Ready, each card with that stage's button. `/salon/appointments/[id]`: the detail page with the report-card form while a pet is in the spa, and the history. The diary, pets, pet parents, spa menu, groomers, diary blocks, team (admin), how it works (the workflow diagram) and the inbox. |

**The look:** playful pastel neo-brutalism. Cream (`#FFF8EE`) with ink borders and chunky offset
shadows, bubblegum pink, mint, butter and lavender; a plum night in dark mode. Fredoka headlines over
Nunito, rounded corners, pill buttons. `design.customCss` adds the confetti dots, a wiggle on hover, a
bob for the paw and the current tracker step (both off under reduced motion), wavy underlines for links,
blob shapes, and the ink borders on the kit's tables, dialogs and toasts.

## How the seed is laid out

Scenario `with` values are literal, so a booking can't say "tomorrow at ten". Every seeded booking
therefore reads its drop-off time from a catalog diary block (relative dates such as `now-70d-675m`),
fetched with an empty `update:Block` step, and the salon's actions run at offsets from the same moment.
Past and future days sit at salon hours; today's appointments sit around the moment the seed runs, so
the board is busy on the day it is seeded and the check-in window always holds.

## Run it

```bash
bun run app:check fluff
bun run app:create fluff          # first time: project, database fluff_db, seed + scenarios
bun run app:gen fluff             # after editing the spec
bun --cwd gen-projects/fluff dev  # web http://localhost:4100 · api http://localhost:4101
bun run app:test fluff            # generic API checks + the scenario replay, against fluff_test_db
```

The demo accounts are one click on the sign-in page (`/sign-in`): Pet parent · Jess (a full stamp card),
Reception · Pip, Groomer · Rosa and Admin · Margot. Their credentials are in `seed/` and on the sign-in page.
