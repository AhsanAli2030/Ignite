# HAVEN — homes to stay in, hosted by the people who know them

HAVEN is a two-sided stays marketplace. Guests search homes by place, dates and party, book instantly or by
request, message their host, and review the stay. Hosts list homes, run their calendar and prices, answer
requests, and get paid. A trust & support team reviews new listings, settles damage claims and reports, and
confirms payouts. Every night is held at most once: bookings, host blocks and preparation nights go through the
generator's **stay capability** (`workflows/stay.workflow.json`), which prices stays night by night and refuses a
double booking at the database level.

The full product spec — every rule with worked examples, state tables, permissions, notifications, timers and
the screen inventory — is **[SPEC.md](SPEC.md)**.

## The spec

| File | What it holds |
|---|---|
| `haven.manifest.json` | **backend:** roles GUEST, HOST and OPS (plus ADMIN), group `STAFF`, two scopes (a guest sees their own trips, payments, reviews, messages, wishlist and claims; a host their own listings, photos, reservations, payouts, reviews, messages, quick replies and claims). Settings: 14.1% guest fee, 3% host fee, 6% occupancy tax, the 24-hour request and change windows, the 14-day review and claim windows, 72 hours to answer a claim, Superhost and guest-favourite thresholds. 21 entities: Guest, Host, Category, Listing (24 amenities, house rules, prices, stay rules, ratings), ListingPhoto, SleepingArrangement, CalendarDay (custom prices), Night (one row per held night), Reservation (`HV-100001`…), ChangeRequest, Payment, Payout (`PO-…`), GuestReview, HostReview, Conversation, Message, QuickReply, ScheduledMessage, WishlistItem, Claim (`CL-…`), Report. **frontend:** a placeholder design and seven view pages (home, sign-in, guest and host sign-up, trips, hosting today, the ops queue) until the full view set replaces them. |
| `workflows/stay.workflow.json` | The stay capability: Listing is the resource (nightly and weekend price, cleaning and extra-guest fees, minimum and maximum nights, advance notice, preparation nights, booking window, weekly and monthly discounts, Instant Book), Night the hold table, CalendarDay the custom prices, and the three fee settings. |
| `workflows/registration-guest.workflow.json` | `guestSignup` (the default `POST /haven/account/register`): names, phone, city, a welcome message. |
| `workflows/registration-host.workflow.json` | `hostSignup` (`POST /haven/account/register/host-signup`): names, phone, city, about, languages. |
| `workflows/listing.workflow.json` | `listingFlow`: DRAFT → IN_REVIEW (five photos at least) → LISTED or CHANGES_REQUESTED, snooze and relist, suspend and reinstate, deactivate (refused while stays are upcoming). The host's calendar tools (`blockNights`, `openNights`, `setNightlyPrice`) and the guest's `saveToWishlist`, `contactHost`. |
| `workflows/reservation.workflow.json` | `reservationFlow` and the booking: `bookStay` quotes, creates the reservation with its full price breakdown and refund deadlines, holds the nights and charges the card (a decline rolls everything back); Instant Book confirms at once, a request waits up to 24 hours (or until check-in) for the host. Accept, decline, expire, withdraw, guest cancel (refund by policy), host cancel (full refund, counts against Superhost), support cancel. Timers start the stay at check-in and complete it at check-out, which opens both reviews. Also `reviewStay`, `reviewGuest`, `requestChange`, `openClaim`, `markPayoutPaid`, and the fragments `confirmStay`, `releaseAndRefundAll`, `refreshSuperhost`, `refreshResponseRate`, `recountListings`. |
| `workflows/change.workflow.json` | `changeRequestFlow`: the host accepts (nights move, the difference is charged or refunded, payout and check-in message follow), declines, or lets it lapse after 24 hours; the guest can withdraw. |
| `workflows/payout.workflow.json` | `payoutFlow`: SCHEDULED → RELEASED by timer (the day after check-in; the day after check-out for hosts with fewer than two completed stays) → PAID by support; CANCELLED when the stay is cancelled first. |
| `workflows/guest-review.workflow.json`, `host-review.workflow.json` | Double-blind reviews: a submitted review stays hidden until the other side submits too (then both publish) or the 14-day window closes. Publishing re-averages the listing's rating and six categories, flags guest favourites and recomputes Superhost. Hosts reply publicly once (`respondToReview`). |
| `workflows/claim.workflow.json` | `claimFlow`: a host asks for money within 14 days of check-out; the guest pays by card (`payClaim`) or disagrees; after 72 hours without an answer, or after a dispute, support approves (up to the amount) or denies. |
| `workflows/report.workflow.json` | `reportFlow` and `reportListing`: reports go to support, who act or dismiss with a note. |
| `workflows/scheduled-message.workflow.json` | `scheduledMessageFlow`: check-in details go out the day before arrival; cancelled with the stay. |
| `workflows/messages.workflow.json` | `sendMessage`, `markRead` (unread counts per side), `verifyHost`, `verifyGuest`. |
| `seed/` | Staff (`users.json`) and ten categories (`catalog.json`). History (`scenarios.json`, 24 scenarios, 885 steps on a shifted clock): seven hosts sign up and list 28 homes in Lisbon, Banff, Tulum, the Cotswolds, Uluwatu and Mallorca (24 listed, one draft, one in review, one sent back for changes, one snoozed); eight guests sign up; 69 stays are booked, stayed, reviewed both ways and paid out over a year (27 of them at the Sunlit Alfama loft, the guest favourite whose reviews fill three pages); then today's picture — a request waiting for Marta, a guest in Banff right now, upcoming trips, a declined and an expired request, a cancellation with a 50% refund, a pending change of dates, an open damage claim, conversations, wishlists, calendar blocks and custom prices, and a report. |

## Run it

```bash
bun run app:check haven
bun run app:create haven          # first time: project, database haven_db, seed + scenarios
bun run app:gen haven             # after editing the spec
bun --cwd gen-projects/haven dev  # web http://localhost:4300 · api http://localhost:4301
bun run app:test haven            # generic API checks + scenarios + test/app/haven.api.ts, against haven_test_db
```

The sign-in page offers the demo accounts in one click; their passwords are in `seed/` and
`frontend.auth.demoAccounts`:

| Account | Who |
|---|---|
| Guest · Ava (`ava@example.com`) | A trip to Casa Selva coming up, past stays in Lisbon, Banff and Uluwatu, four homes saved |
| Superhost · Marta (`marta@example.com`) | Six homes in Lisbon and Mallorca, 17 completed stays at 4.88, a request from Noah waiting, payouts released |
| Trust & support · Rui (`ops@haven.dev`) | The listing queue (one in review), an open claim, a report, payouts to confirm |
| Admin · Elena (`admin@haven.dev`) | Everything, plus the team and categories |

Other hosts: Owen (Banff), Valeria (Tulum), Harriet (the Cotswolds), Made (Uluwatu), Tomeu (Mallorca) and Jonas
(new, unverified); other guests: Noah, Sofia, Lucas, Emma, Yusuf, Chloé and Mateo — all `@example.com`, password
`haven123`.

**Seed dates are relative.** Stays are written as "book 60 days ago, check in 10 days later", so a fresh database
always has a stay in progress, upcoming trips and a request inside its 24-hour window. Some of today's states
move on with the clock: Noah's request expires about 21 hours after seeding unless Marta answers, Emma's change
lapses after about 22 hours, and the claim against Yusuf escalates after about two days.

**Test cards.** `4242 4242 4242 4242` is approved; `4000 0000 0000 0002` is declined (nothing is booked).
