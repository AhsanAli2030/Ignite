# HAVEN — product specification

**Status:** v1, built and verified (spec → generated app → API suite). **Scope:** Stays, in full.
Experiences, Services and co-hosts are phase 2 (§14). **Sources:** the files in this folder. Every rule below is
implemented there, and the worked examples are checked by `tools/modctl/test/app/haven.api.ts`.

HAVEN is a marketplace for homes to stay in. It has three sides:

- **Guests** search by place, dates and party, book instantly or by request, and pay up front. They message their
  host, can change or cancel under a clear policy, and review the stay.
- **Hosts** publish homes, run their calendar and prices, answer requests within 24 hours, and are paid
  automatically.
- **Trust & support** reviews new listings, handles damage claims, reports and exceptional cancellations, and
  confirms payouts.

The product is built on four principles:

1. **A night is sold once.** Every booked or blocked night is one row, unique per home and date. A double booking
   fails in the database, not in a check that two requests could both pass.
2. **The price you see is the price you pay.** The server quotes every stay the same way, night by night. The
   breakdown is stored on the reservation and never recomputed behind the guest's back.
3. **Rules are stated before they are applied.** Refund deadlines are calculated at booking time and stored with
   the stay, so the trip page shows exactly what a cancellation would return.
4. **Both sides are reviewed, fairly.** Reviews are double-blind and publish together, so neither side can write
   in reaction to the other.

---

## 1. Personas

| Persona | Who | Wants | In the demo |
|---|---|---|---|
| **Leisure guest** | Books 2–4 trips a year, often with a partner or family | To find a home that matches the photos, see the full price before paying, and get money back if plans change | Ava, Sofia, Lucas, Emma, Chloé |
| **Group organiser** | Books for friends or family, 4–8 people | Enough beds, fair extra-guest pricing, a host who answers questions | Noah, Mateo, Yusuf |
| **Professional host** | Runs several homes as a business | Few no-shows, a predictable calendar, fast payouts, Superhost status | Marta (Superhost, 6 homes), Owen |
| **Owner-host** | Rents out one or two family properties | Control over who stays (requests), protection against damage | Harriet, Tomeu, Valeria, Made |
| **New host** | Has just signed up | Guidance to a first listing that passes review | Jonas |
| **Trust & support agent** | HAVEN staff | A clear queue: listings to review, disputes to decide, reports, payouts to confirm | Rui, Amina |
| **Admin** | HAVEN staff with full rights | Everything, plus the team and categories | Elena |

## 2. Glossary

| Term | Meaning |
|---|---|
| **Listing** | A home (or a private or shared room) offered for stays. It has photos, sleeping arrangements, prices, stay rules, house rules and amenities. |
| **Night** | One calendar night of one listing. It is held by a booking (`NIGHT`) or a host block (`BLOCKED`). A stay from check-in to check-out holds the nights in [check-in, check-out). |
| **Quote** | The server's price and bookability of a stay: per-night prices, discount, fees, tax, total and the host's payout, or the reason it can't be booked. |
| **Instant Book** | The listing confirms bookings automatically. |
| **Request to Book** | The guest is charged and the nights are held, but the host has 24 hours (or until check-in, if that is sooner) to accept. Declined or expired requests are refunded in full. |
| **Preparation nights** | 0–2 nights a host keeps free between stays for cleaning. A stay may not start or end inside another stay's preparation nights. |
| **Advance notice** | 0–7 days. The minimum time between booking and check-in. |
| **Booking window** | 1–24 months. How far ahead guests can book. |
| **Cancellation policy** | Flexible, Moderate, Limited or Firm. Decides how much a guest gets back when they cancel (§6.6). |
| **Change request** | A guest asks to move dates or change the party. The host accepts, declines or lets it lapse. |
| **Payout** | Money released to a host for a stay (or a damage claim). SCHEDULED → RELEASED → PAID. |
| **Damage claim** | A host's request for money after a stay, through HAVEN's resolution process. |
| **Double-blind review** | A review that stays hidden until the other side reviews too, or until the 14-day window closes. |
| **Superhost** | A host who meets every quality standard (§6.11). |
| **Guest favourite** | A listing with at least 5 published reviews averaging 4.90 or more. |
| **X100 fields** | Ratings are stored as integers × 100: `488` means 4.88. |

## 3. Roles and access

| Role | Kind | Signs up through | Lands on |
|---|---|---|---|
| `GUEST` | customer | `guestSignup`: `POST /haven/account/register` (the default) | trips |
| `HOST` | customer | `hostSignup`: `POST /haven/account/register/host-signup` | hosting today |
| `OPS` | staff | seeded by admins | the ops queue |
| `ADMIN` | staff | chassis | the ops queue |

One user has one role, so a person who both travels and hosts uses two accounts. This is a generator constraint
(§13), and merging the two is phase 2. The groups are `STAFF = ADMIN | OPS`.

**Row ownership (scopes).** A guest only ever lists or opens their own rows: reservations, change requests,
payments, reviews they wrote, conversations, messages, wishlist and claims. A host only ever lists or opens their
own rows: listings, photos, sleeping arrangements, reservations, change requests, payouts, reviews of their
guests, conversations, messages, quick replies, scheduled messages and claims. Opening someone else's row answers
**404**, never 403, so ids can't be probed. A scope follows one relation, so child rows carry copies of their
`guest` and `host` (§13).

### 3.1 Permission matrix (records)

| Entity | Anonymous (public API) | GUEST | HOST | OPS | ADMIN |
|---|---|---|---|---|---|
| Guest | — | update own profile | — | list, read, update | list, read, update |
| Host | public profile fields | — | update own profile | list, read, update | list, read, update |
| Category | all | — | — | list, read, create, update | + delete |
| Listing | LISTED homes, every field except check-in instructions | — | own: list, read, create, update | list, read | list, read, update |
| ListingPhoto, SleepingArrangement | of LISTED homes | — | own: list, read, create, update, delete | list, read | + delete |
| Reservation | — | own: list, read | own: list, read | list, read | list, read |
| ChangeRequest | — | own: list, read | own: list, read | list, read | list, read |
| Payment | — | own: list, read | — | list, read | list, read |
| Payout | — | — | own: list, read | list, read | list, read |
| GuestReview (guest → stay) | PUBLISHED | own: list, read | — (published ones publicly) | list, read | list, read |
| HostReview (host → guest) | PUBLISHED | — (published ones publicly) | own: list, read | list, read | list, read |
| Conversation, Message | — | own: list, read | own: list, read | list, read | list, read |
| QuickReply | — | — | own: list, read, create, update, delete | list, read | list, read |
| ScheduledMessage | — | — | own: list, read | list, read | list, read |
| WishlistItem | — | own: list, read, create, delete | — | list, read | list, read |
| Claim | — | own: list, read | own: list, read | list, read | list, read |
| Report | — | — | — | list, read | list, read |
| CalendarDay, Night | internal: written only by the stay capability | | | | |

Hosts never read a guest's review of their stay until it is published, and guests never read a host's review of
them until then. That is what makes reviews double-blind.

### 3.2 Permission matrix (actions)

| Action | Who | When |
|---|---|---|
| `bookStay` (Reserve) | GUEST | listing LISTED |
| `contactHost`, `saveToWishlist` | GUEST | listing LISTED |
| `reportListing` | GUEST, HOST | listing LISTED or SNOOZED |
| `reservationFlow.withdraw` | GUEST | REQUESTED |
| `reservationFlow.cancel` | GUEST | CONFIRMED, before check-in |
| `requestChange` | GUEST | CONFIRMED, before check-in, no change pending |
| `reviewStay` | GUEST | COMPLETED, review PENDING |
| `payClaim`, `claimFlow.decline` | GUEST | claim AWAITING_GUEST |
| `listingFlow.submit` | HOST | DRAFT or CHANGES_REQUESTED, ≥ 5 photos |
| `listingFlow.snooze` / `relist` / `deactivate` | HOST | LISTED / SNOOZED / no upcoming stays |
| `blockNights`, `openNights`, `setNightlyPrice` | HOST | any state except SUSPENDED or DEACTIVATED |
| `reservationFlow.accept` / `decline` (with a note) | HOST | REQUESTED |
| `reservationFlow.hostCancel` (with a note) | HOST | CONFIRMED, before check-in |
| `changeRequestFlow.accept` / `decline` | HOST | PENDING |
| `reviewGuest`, `respondToReview` | HOST | COMPLETED stay / PUBLISHED review without a response |
| `openClaim`, `claimFlow.withdraw` | HOST | COMPLETED, within 14 days of check-out / open claim |
| `sendMessage`, `markRead` | GUEST, HOST | their own conversation |
| `listingFlow.approve` / `requestChanges` / `suspend` / `reinstate` | STAFF | IN_REVIEW / LISTED, SNOOZED / SUSPENDED |
| `reservationFlow.opsCancel` (with a note) | STAFF | REQUESTED, CONFIRMED or IN_STAY |
| `claimFlow.approve` / `deny` (with a note) | STAFF | ESCALATED |
| `payoutFlow.markPaid`, `markPayoutPaid` | STAFF | RELEASED |
| `reportFlow.action` / `dismiss` (with a note) | STAFF | OPEN |
| `verifyHost`, `verifyGuest` | STAFF | not yet verified |

## 4. Data model

| Entity | Purpose | Key fields | Relations |
|---|---|---|---|
| **Guest** | A guest's profile (principal of GUEST) | names, phone, city, about, avatar; `verified`; `ratingX100`, `reviewCount`, `tripsCompleted` (server-kept) | user (1:1), reservations, payments, conversations, wishlist (`saved`), claims |
| **Host** | A host's profile (principal of HOST) | names, phone, city, about, languages, avatar, `responseHours`; `verified`, `superhost`, `responseRatePct`, requests received/answered, `ratingX100`, `reviewCount`, `staysCompleted`, `cancellations`, `listingCount` (server-kept) | user (1:1), listings, reservations, payouts, conversations, quick replies, claims |
| **Category** | Browsing shelves (Beachfront, Cabins…) | slug, name, lucide `icon`, sortOrder | listings |
| **Listing** | A home | slug, title, summary, description, place type (entire / private room / shared room), property type; city, region, country, neighbourhood, `latE6`/`lngE6` (micro-degrees); capacity (guests, bedrooms, beds, baths); prices (nightly, weekend, cleaning, extra guest after N, weekly %, monthly %); stay rules (min/max nights, advance notice, preparation nights, booking window, check-in/out hours, Instant Book, self check-in); cancellation policy; house rules (pets, smoking, events, children, quiet hours); 24 amenities; cover photo; private check-in instructions; server copies (host name, avatar, Superhost; category name; photo count; rating and six category ratings; review count; guest favourite; submitted and listed dates); `state` | host, category, photos, sleeping, prices (CalendarDay), nights (Night), reservations, reviews, conversations, savedBy, reports |
| **ListingPhoto** | Photo tour | url, caption, room (outside, living, bedroom, kitchen, bathroom, view, other), sortOrder | listing, host |
| **SleepingArrangement** | "Where you'll sleep" | room, beds | listing, host |
| **CalendarDay** | A custom nightly price | date, priceCents (unique per listing and date) | listing |
| **Night** | A held night | date, kind `NIGHT`/`BLOCKED` (**unique per listing and date**) | listing, reservation (none for a block) |
| **Reservation** | A stay | `HV-100001…`; check-in/out dates and datetimes, hours; nights; adults, children, infants, pets, guests; message to host; copies of the listing, host and guest; policy; instant; the full price breakdown; paid, refund and 50%-refund amounts; refund deadlines; request, respond-by, confirm, cancel and complete times; card brand and last 4 | listing, guest, host, held nights, payments, payouts, change requests, both reviews, conversation, scheduled messages, claims |
| **ChangeRequest** | A proposed change to a stay | old and new dates and party, new nights and total, difference, `expiresAt` | reservation, guest, host, listing |
| **Payment** | Ledger of money in and out for a guest | kind CHARGE / REFUND / CLAIM, amount, reference, card brand and last 4, note, time | reservation, guest |
| **Payout** | Money to a host | `PO-100001…`; kind STAY / CLAIM; amount; release, released, paid and cancelled times; copies of the stay | reservation, host |
| **GuestReview** | A guest's review of a stay | overall + cleanliness, accuracy, check-in (`arrival`), communication, location, value (1–5); text; public host response; window close; submitted and published times; copies | reservation (1:1), listing, guest, host |
| **HostReview** | A host's review of a guest | overall + cleanliness, communication, house rules; text; window; times; copies; `guestKey` (the guest's id: the public reads filter on it, so a guest's name is never a public list) | reservation (1:1), guest, host, listing |
| **Conversation** | One thread per guest and listing | copies of both sides and the listing; linked reservation and dates; last message time and preview; unread count per side (**unique per listing and guest**) | listing, guest, host, reservation, messages |
| **Message** | A message | sender GUEST / HOST / SYSTEM, sender name, body, time | conversation, guest, host |
| **QuickReply** | A host's saved answer | title, body | host |
| **ScheduledMessage** | A message that sends itself later | kind (check-in details), body, send time | reservation, conversation, host, guest |
| **WishlistItem** | A saved home | copies of the listing card (**unique per guest and listing**) | guest, listing |
| **Claim** | A damage request | `CL-100001…`; amount, description, opened and respond-by times, approved amount, resolution time | reservation, guest, host |
| **Report** | A trust report | reason, details, reporter role, outcome | listing |

## 5. Search and availability

- **Public search** is `GET /haven/shop/listings`. It shows LISTED homes only and takes these parameters:
  - `q`: text over title, summary, city, country, neighbourhood and the other public text fields;
  - `checkIn` and `checkOut`: dates;
  - `guests`;
  - `minPrice` and `maxPrice`: nightly price in cents;
  - `bedrooms`, `beds` and `bathrooms`: at least this many;
  - `type`: place type, comma-separated;
  - `property`: property type, comma-separated;
  - `categoryId`;
  - any amenity or rule flag, e.g. `pool=true` or `petsAllowed=true`;
  - `instantBook=true`, `guestFavorite=true`;
  - `sort` and `page`.
- **With dates**, a home is shown only if all of these hold:
  - no night in [check-in, check-out) is held;
  - the stay length is within its minimum and maximum nights;
  - check-in respects its advance notice.

  With `guests`, its capacity is at least the party. Preparation nights and the booking window are checked by the
  quote, not by search. An unreadable date answers 400.
- **Availability** is `GET /haven/stay/availability?listing=&from=&to=` (public). For each day it returns the price
  (custom, weekend or base), whether the night is free (not held, outside advance notice, inside the booking
  window), and whether it is in the past. It also returns the stay rules: minimum and maximum nights, capacity and
  Instant Book.
- **The host calendar** is `GET /haven/stay/calendar` (host and admin). It is the same, plus what holds each night:
  `NIGHT` with the booking id, or `BLOCKED`. Another host gets 404.

## 6. Business rules

### 6.1 The quote

`POST /haven/stay/quote` (public) and the `stay.quote` step price a stay identically:

1. **Nights:** each night costs its custom price if one is set, else the weekend price on Friday and Saturday
   nights, else the nightly price.
2. **Discount:** 28+ nights take the monthly discount; 7+ nights take the weekly discount; never both.
3. **Extra guests:** guests beyond the included number pay the extra-guest fee per night.
4. **Stay** = nights − discount + cleaning fee + extra guests.
5. **Guest service fee** = stay × 14.1%. **Occupancy tax** = stay × 6%. **Guest total** = stay + guest fee + tax.
6. **Host service fee** = stay × 3%. **Host payout** = stay − host fee.

All amounts are integer cents and each percentage is rounded half up. The fees are settings (`guestFeeBps`,
`hostFeeBps`, `occupancyTaxBps`).

**Worked example A** (the test listing):
- Prices: $100 a night, $120 on Fridays and Saturdays, $30 cleaning, $10 per extra guest per night after 2.
- The stay: Monday to Thursday (3 nights) for 3 guests.

| Line | Amount |
|---|---|
| 3 nights × $100 | $300.00 |
| Extra guest: 1 × $10 × 3 nights | $30.00 |
| Cleaning fee | $30.00 |
| **Stay** | **$360.00** |
| Guest service fee 14.1% | $50.76 |
| Occupancy tax 6% | $21.60 |
| **Guest pays** | **$432.36** |
| Host service fee 3% | −$10.80 |
| **Host payout** | **$349.20** |

**Worked example B** (the same listing, Monday to Monday, 2 guests):

| Line | Amount |
|---|---|
| Nights: 5 × $100 + 2 × $120 | $740.00 |
| Weekly discount 10% | −$74.00 |
| Cleaning | $30.00 |
| Stay | $696.00 |
| Guest fee | $98.14 |
| Tax | $41.76 |
| **Guest pays** | **$835.90** |
| Host payout ($696.00 − $20.88) | $675.12 |

**Why a stay can't be booked.** The quote answers `ok: false` with the first reason that applies; a booking answers
409 with the same message.

| Reason | Message |
|---|---|
| Dates missing | Choose your dates |
| Check-out not after check-in | Check-out must be after check-in |
| Home not found, or not LISTED | This place is not available · This place is not taking bookings |
| Check-in before today | Check-in is in the past |
| Inside advance notice | This place needs a day's notice · This place needs N days' notice |
| Beyond the booking window | Bookings open N months ahead |
| Too short, too long | The minimum stay is N nights · The maximum stay is N nights |
| Party too large | This place hosts up to N guests |
| A night already held | Those dates are not available |
| A booked stay within the preparation nights | This place needs N nights between stays |

### 6.2 Booking (`bookStay`)

A guest books from the listing with check-in, check-out, adults (1–16), children, infants, pets, a message and a
card. The whole booking is **one transaction**:

1. **Pre-checks:**
   - pets need a pet-friendly home ("This home doesn't take pets");
   - children need `childrenWelcome` ("This home isn't set up for children").
2. **Quote** the stay. Any problem is a 409 with the reason.
3. **Create the reservation**, `HV-…`:
   - snapshot the listing, host, guest and policy;
   - store the full breakdown;
   - store the check-in and check-out datetimes (date + the listing's hours, UTC);
   - store the refund deadlines and the 50% refund amount (§6.6);
   - for a request, store `respondBy` (§6.3).
4. **Hold the nights.** One row per night, unique per home and date. If someone else took a night a moment ago,
   the insert fails: "Those dates were just booked by someone else" (409). Nothing is written.
5. **Charge the card** for the guest total.
   - Approved: a CHARGE payment row, and the reservation records the amount paid and the card.
   - Declined: "Your card was declined, so nothing was booked" (422). The whole transaction rolls back — no
     reservation, no held nights, no payment.
6. **The conversation** for this guest and home is created if needed. The guest's message is posted, the
   reservation is linked, and the host's unread count goes up.
7. **Instant Book:** the reservation is confirmed straight away (§6.4).
   **Request:** the host's requests-received count goes up, a system note says the host has 24 hours, and the
   host is notified.
8. **The response:** the reservation id and number, the conversation id, and a message:
   - Instant Book: "You're booked! 3 nights at … — $432.36 paid."
   - Request: "Request sent to Marta. You were charged …; if the host declines or doesn't answer in 24 hours, you
     get it all back."

### 6.3 Requests

- **Respond-by:** 24 hours after the request (`requestWindow`), or check-in if that comes sooner.
- **Accept:** the reservation is CONFIRMED (§6.4). The host's requests-answered count goes up and the response rate
  is recomputed.
- **Decline:** the host must write a note, which the guest sees.
  - The nights are released.
  - The guest is refunded in full (a REFUND payment).
  - Answered requests count towards the response rate.
- **Expire:** a timer fires at respond-by. The request is refunded and released like a decline, but it counts as
  missed, so the response rate drops (e.g. 0 of 1 is 0%).
- **Withdraw:** the guest cancels their own request. Full refund.

### 6.4 Confirmation

Confirmation by Instant Book or by acceptance:

1. `confirmedAt` is set.
2. **A payout is scheduled** for the host payout amount. It is released 1 day after check-in, or 1 day after
   check-out for a host with fewer than 2 completed stays (§6.9).
3. **Check-in details are scheduled** to send automatically 1 day before check-in. They contain the listing's
   private check-in instructions. If that time has already passed, they go out a minute later.
4. The conversation is linked to the reservation and its dates.
5. Both sides are notified, and a system note goes into the thread.

### 6.5 The stay

- **IN_STAY:** a timer fires at the check-in datetime. Both sides are notified.
- **COMPLETED:** a timer fires at the check-out datetime.
  - Both reviews open (PENDING, closing 14 days after check-out).
  - The host's completed stays and the guest's trips are recounted.
  - Superhost status is recomputed.
  - Both sides are invited to review.

### 6.6 Cancellations

**By the guest, while it is a request:** a full refund (withdraw).

**By the guest, after confirmation:** allowed until the check-in datetime; after that, "Your stay has started —
contact support". The refund depends on when they cancel against two deadlines, both stored at booking:

| Policy | Full refund if cancelled before | 50% refund if cancelled before | After that |
|---|---|---|---|
| **Flexible** | 1 day before check-in | — | nothing |
| **Moderate** | 5 days before check-in | check-in | — |
| **Limited** | 14 days before check-in | 7 days before check-in | nothing |
| **Firm** | 30 days before check-in | 7 days before check-in | nothing |

- **A full refund** returns everything the guest paid. The host payout is cancelled.
- **A 50% refund** returns half the nights (after discount, including extra guests), the whole cleaning fee
  (cleaning never happened), and the tax on both. The guest service fee is not refunded. The host keeps the other
  half of the nights, less the 3% host fee; that payout is adjusted and released straight away.
- **Nothing:** the guest gets nothing back. The host payout stays as scheduled.

**Worked example C:** example A's booking ($432.36) under **Moderate**.

- **Cancelled 10 days before check-in:** the full $432.36 back; the payout is cancelled.
- **Cancelled 3 days before check-in** (the 50% window). The refund:

  | Line | Amount |
  |---|---|
  | Half of the nights ($330 → $165.00) | $165.00 |
  | Cleaning | $30.00 |
  | Tax on $195.00 at 6% | $11.70 |
  | **Refund** | **$206.70** |

  HAVEN keeps the $50.76 guest fee and passes on the remaining $9.90 of tax. The host is paid $165.00 − $4.95 =
  **$160.05**, released at once.
- **Same booking under Firm, cancelled 5 days before:** nothing back; the host is paid the full $349.20.

A booking made after its full-refund deadline has already passed (e.g. a Firm stay booked 10 days ahead) starts
directly in the 50% or no-refund window. HAVEN shows the deadlines at checkout and on the trip, so there are no
surprises.

**By the host** (`hostCancel`): allowed until check-in, with a note the guest sees.
- The guest gets a full refund; the payout and the scheduled check-in message are cancelled.
- The host's cancellation count goes up, which removes Superhost status (§6.11).
- Support is notified.

**By support** (`opsCancel`): allowed while REQUESTED, CONFIRMED or IN_STAY, with a note both sides see. This is for
extenuating circumstances. The guest gets a full refund, and payouts not yet released are cancelled.

### 6.7 Changing a stay

- **Request:** a guest asks for new dates and a new party with `requestChange`.
  - The stay must be confirmed and not yet started, with no other change pending.
  - The new stay is quoted as if the guest's own nights were free.
  - The change request records the old and new stay, the new total and the difference. It lapses after 24 hours.
- **The host accepts:**
  1. The stay is re-quoted.
  2. The old nights are released and the new ones held. A clash fails the whole change with 409.
  3. The reservation takes the new dates, party and breakdown. Its refund deadlines are recomputed from the new
     check-in under the same policy.
  4. A higher total is charged to the card on file (a CHARGE payment); a lower one is refunded (REFUND).
  5. The payout amount and release time, and the check-in message time, move with the stay.
- **The host declines, or lets it lapse:** the booking stays as it was.

*Example:* two nights moved to three nights from the same check-in. The guest pays the third night's share of the
new total, the new night is held, and the host's payout grows to match.

### 6.8 Payments

Every movement of a guest's money is a **Payment** row:
- CHARGE: the booking, or a change that costs more;
- REFUND: a decline, an expiry, a withdrawal, a cancellation, or a change that costs less;
- CLAIM: paying a damage request.

The reservation keeps the amount paid (`paidCents`) and refunded (`refundCents`). Payments go through the platform's
`PaymentGateway`. In development it is simulated: `4242 4242 4242 4242` is approved and `4000 0000 0000 0002` is
declined. Card numbers are never stored, only the brand and last 4 digits.

### 6.9 Payouts

| When | What happens |
|---|---|
| Confirmation | A STAY payout is SCHEDULED for the host payout amount. `releaseAt` is check-in + 1 day for hosts with ≥ 2 completed stays at that moment, or check-out + 1 day for newer hosts. |
| `releaseAt` passes | A timer RELEASES it. The host is told it is on its way (1–3 business days). |
| Support confirms the transfer arrived | PAID. |
| Full refund before release | CANCELLED. |
| 50% refund | The amount becomes the host's kept share, and it is released at once. |
| Change accepted | The amount and the release time follow the new stay. |
| Damage claim paid or approved | A CLAIM payout, released at once. |

*Example:* Owen has 9 completed stays, and Sofia checks in Monday at 16:00, so her payout is released Tuesday at
16:00. Jonas has no stays, and his first guest checks out Thursday at 11:00, so his payout is released Friday at
11:00.

### 6.10 Reviews

When a stay completes, two reviews are created: the guest's review of the stay and the host's review of the guest.
Both close 14 days after check-out (`reviewWindow`).

- **The guest's review:** an overall rating plus cleanliness, accuracy, check-in, communication, location and
  value, each 1–5, and at least 20 characters of text.
- **The host's review:** an overall rating plus cleanliness, communication and house rules, and text.
- **Submitted:** the review is SUBMITTED and **hidden**, from the other side and from the public. The other side is
  told "write yours to read theirs".
- **Both submitted:** both publish at once.
- **The window closes:** a submitted review publishes on its own, and an unwritten one EXPIRES.
- **Publishing a guest's review** re-averages the listing: overall and each category × 100, and the review count.
  It refreshes the guest-favourite flag and wishlist copies, re-averages the host's rating, and recomputes
  Superhost.
- **Publishing a host's review** re-averages the guest's rating.
- **Host response:** the host may answer a published review publicly, once.

*Example (test H08):*
1. The guest submits 4 stars with a 5 for check-in, and nothing is public.
2. The host submits, and both are published.
3. The listing now shows 4.00 overall, 5.00 for check-in, 1 review.

### 6.11 Superhost and guest favourite

**Superhost** requires all of the following (each threshold is a setting):
- at least 10 completed stays;
- an average guest rating of 4.80 or more;
- **no** host cancellations;
- a response rate of 90% or more.

The response rate is answered requests ÷ received requests, 100% with none. It is recomputed whenever a request is
answered or missed. Superhost status is recomputed when a stay completes, a review publishes, or the host cancels.
It is copied onto every listing of the host, so search cards show the badge.

**Guest favourite** requires at least 5 published reviews and an average of 4.90 or more. It is recomputed whenever
one of the listing's reviews publishes.

*In the seed:* Marta has 39 stays at 4.90, 100% response and no cancellations, so she is a Superhost. Spruce Ridge
cabin and Casa Selva each have five 5-star reviews and the Alfama loft has 27 at 4.93, so the three are guest
favourites. The Príncipe Real townhouse (4 reviews, 4.75) is not.

### 6.12 Damage claims

1. **Opening:** within 14 days of check-out (`claimWindow`), a host asks for an amount ($1 – $25,000) with a
   description. One claim may be open per stay at a time.
2. **The guest answers within 72 hours** (`claimResponseWindow`):
   - **Pay** by card: the claim is PAID and the host gets a CLAIM payout at once. A declined card pays nothing.
   - **Disagree**, with a note: the claim is ESCALATED to support.
3. **No answer:** at respond-by, a timer ESCALATES the claim.
4. **Support decides,** with a note both sides see:
   - **approve** up to the amount asked (HAVEN host protection pays it as a CLAIM payout), or
   - **deny**.
5. **The host may withdraw** an open claim.

### 6.13 Messages

- **One conversation per guest and home.** It starts when a guest asks a question (`contactHost`) or books, and
  the same thread continues across stays.
- **Messages** are from the guest, the host, or HAVEN itself: system notes for requests, confirmations, declines,
  cancellations, changes and completions.
- **Unread counts:** each side has its own; sending raises the other side's count, and opening the thread clears
  one's own (`markRead`).
- **Hosts** keep quick replies to drop into the composer.
- **Check-in details** are a scheduled message that sends itself the day before arrival and is cancelled with the
  stay.

### 6.14 Wishlists, reports, listing review

- **Wishlist.** A guest saves a LISTED home (`saveToWishlist`, or a CRUD create); each home can be saved once. The
  saved card keeps a copy of the title, place, price and rating. Removing a home is a CRUD delete.
- **Reports.** A guest or host reports a listing with a reason and details. Support acts on it or dismisses it, with
  a note.
- **Listing review.**
  1. A host submits a draft with at least five photos; it goes IN_REVIEW and support is notified.
  2. Support approves it (LISTED; the host's listing count updates) or requests changes with a note
     (CHANGES_REQUESTED; the host fixes it and resubmits).
  3. Afterwards, the host can snooze and relist it. Support can suspend it (hidden, with a note) and reinstate it.
     The host can deactivate it for good once no stay is upcoming.

## 7. Workflows

### 7.1 `reservationFlow` (subject: Reservation)

| From | Action | To | Who | Effects |
|---|---|---|---|---|
| REQUESTED | confirm | CONFIRMED | system (Instant Book) | confirmStay; notify both; system note |
| REQUESTED | accept | CONFIRMED | HOST | confirmStay; requests answered +1; response rate; notify guest; note |
| REQUESTED | decline (note) | DECLINED | HOST | release + full refund; answered +1; response rate; notify guest; note |
| REQUESTED | expire ⏱ respondBy | EXPIRED | system | release + full refund; response rate; notify both; note |
| REQUESTED | withdraw | CANCELLED_BY_GUEST | GUEST | release + full refund; notify host; note |
| CONFIRMED | cancel (before check-in) | CANCELLED_BY_GUEST | GUEST | release; refund by policy; payout cancelled or adjusted; check-in message cancelled; notify both; note |
| CONFIRMED | hostCancel (note, before check-in) | CANCELLED_BY_HOST | HOST | release + full refund; cancellations +1; Superhost; notify guest and support; note |
| REQUESTED, CONFIRMED, IN_STAY | opsCancel (note) | CANCELLED_BY_OPS | STAFF | release + full refund; notify both; note |
| CONFIRMED | checkIn ⏱ checkInAt | IN_STAY | system | notify both |
| IN_STAY | complete ⏱ checkOutAt | COMPLETED | system | both reviews opened; stays and trips recounted; Superhost; notify both; note |

### 7.2 Other workflows

| Workflow | States | Transitions |
|---|---|---|
| `listingFlow` | DRAFT, IN_REVIEW, CHANGES_REQUESTED, LISTED, SNOOZED, SUSPENDED, DEACTIVATED | submit (HOST, ≥ 5 photos), approve / requestChanges (STAFF), snooze / relist (HOST), suspend / reinstate (STAFF), deactivate (HOST, no upcoming stays) |
| `changeRequestFlow` | PENDING, ACCEPTED, DECLINED, EXPIRED, WITHDRAWN | accept / decline (HOST), expire ⏱ expiresAt, withdraw (GUEST) |
| `payoutFlow` | SCHEDULED, RELEASED, PAID, CANCELLED | release ⏱ releaseAt, markPaid (STAFF), cancel (system) |
| `guestReviewFlow` | PENDING, SUBMITTED, PUBLISHED, EXPIRED | submit (GUEST, or `reviewStay`), publish (system: both in, or ⏱ closesAt), expire ⏱ closesAt |
| `hostReviewFlow` | PENDING, SUBMITTED, PUBLISHED, EXPIRED | submit (HOST, or `reviewGuest`), publish, expire |
| `claimFlow` | AWAITING_GUEST, PAID, ESCALATED, RESOLVED_APPROVED, RESOLVED_DENIED, WITHDRAWN | paid (system via `payClaim`), decline (GUEST), escalate ⏱ respondBy, approve / deny (STAFF), withdraw (HOST) |
| `reportFlow` | OPEN, ACTIONED, DISMISSED | action / dismiss (STAFF, note) |
| `scheduledMessageFlow` | PENDING, SENT, CANCELLED | send ⏱ sendAt, cancel (system) |

Every transition writes a history row (who, when, from, to, note, cause), and the timeline shows why something
happened. A transition fired by another one records it as the cause, e.g. `reservationFlow.cancel:<id>`.

## 8. Timers

The API's scheduler runs every 30 s. A transition fires once its time has passed:

| Timer | Fires at | Effect |
|---|---|---|
| Request expiry | `respondBy` (24 h, or check-in) | EXPIRED + full refund |
| Stay start | `checkInAt` | IN_STAY |
| Stay end | `checkOutAt` | COMPLETED, reviews open |
| Change lapse | `expiresAt` (24 h) | EXPIRED |
| Payout release | `releaseAt` | RELEASED |
| Review publish / expire | `closesAt` (check-out + 14 d) | SUBMITTED → PUBLISHED; PENDING → EXPIRED |
| Claim escalation | `respondBy` (72 h) | ESCALATED |
| Check-in details | `sendAt` (check-in − 1 d) | SENT, posted into the thread |

## 9. Notifications (in-app)

| Event | Guest is told | Host is told | Support is told |
|---|---|---|---|
| Booking confirmed | "You're booked: …" / "… accepted your request" | "New booking: …" (with payout) | — |
| New request | — | "New request: …, answer within 24 hours" | — |
| Declined / expired | "… couldn't host you" / "Your request … expired" (refund) | "A request expired" (response rate) | — |
| Guest withdraws / cancels | "Booking … cancelled", with the refund amount | "… cancelled …, dates free again" | — |
| Host cancels | "Your host cancelled …", with a full refund | — | "Host cancellation: …" |
| Support cancels | "… cancelled by HAVEN support" | the same | — |
| Stay starts / ends | "Welcome to …" / "How was …?" | "… checks in today" / "Review …" | — |
| Review submitted / published | "… reviewed your stay — review to read it" / "… responded to your review" | "… reviewed … — write yours" / "New review: N/5" | — |
| Change requested / decided / lapsed | the decision | "… asks to change …" | — |
| Payout released | — | "$X is on its way" | — |
| Claim opened / paid / disputed / decided | "… requested $X" / the decision | "… paid" / "… disagreed" / the decision | "Claim … needs a decision" |
| Listing submitted / approved / changes / suspended | — | "… is live" / "… needs a few changes" / "… is suspended" | "New listing to review" |
| Report | — | — | "Report: …" |
| Messages | "Message from …" | "Message from …" / "… has a question about …" | — |
| Sign-up / verification | "Welcome to HAVEN" / "Your identity is verified" | "Welcome to hosting" / "Your identity is verified" | — |

## 10. API surface (generated)

All routes are under `http://localhost:4301/apis/v1/haven/`. Swagger is at `/apis/v1/docs`.

| Route | Purpose |
|---|---|
| `GET shop/listings`, `shop/listings/:slug` | Public search (§5) and the public listing, with photos and sleeping arrangements |
| `GET shop/listing-photos`, `shop/sleeping-arrangements`, `shop/categories`, `shop/hosts/:id`, `shop/guest-reviews?listingId=` / `?hostId=`, `shop/host-reviews?guest=<guest id>` | Public reads |
| `POST stay/quote`, `GET stay/availability`, `GET stay/calendar` | The stay capability; the host's calendar also lists each booking's run of nights with the guest's name and photo |
| `POST listings/:id/actions/book-stay` · `contact-host` · `save-to-wishlist` · `report-listing` · `block-nights` · `open-nights` · `set-nightly-price` | Listing actions |
| `POST reservations/:id/transition/{accept,decline,withdraw,cancel,hostCancel,opsCancel}` | Reservation transitions |
| `POST reservations/:id/actions/{review-stay,review-guest,request-change,open-claim,mark-payout-paid}` | Reservation procedures |
| `POST change-requests/:id/transition/{accept,decline,withdraw}`, `claims/:id/transition/{decline,approve,deny,withdraw}`, `claims/:id/actions/pay-claim`, `payouts/:id/transition/markPaid`, `reports/:id/transition/{action,dismiss}` | Decisions |
| `POST conversations/:id/actions/{send-message,mark-read}`, `guest-reviews/:id/actions/respond-to-review`, `hosts/:id/actions/verify-host`, `guests/:id/actions/verify-guest` | Messaging, responses, verification |
| `GET me/guest`, `GET me/host` | The caller's own profile (404 for the other role) |
| `POST account/register`, `account/register/host-signup` | Sign-up |
| `GET/POST/PATCH/DELETE` on each entity per §3.1 | CRUD with filters, search, sort and paging |

## 11. Screens

48 screens, all written as views in `haven.manifest.json` and drawn with the kit elements (names in `code`; the
catalog is `docs/app-spec/ELEMENTS.md`). Every screen works at phone width and in light and dark mode, shows
loading and empty states, and is keyboard-operable. Criteria marked ✓ are checked by `test/app/haven.journey.ts`
(a browser journey) or `test/app/haven.api.ts`; the crawl (`test/app/crawl.ts haven`) opens every screen as every
demo account at desktop, phone and dark.

### 11.1 Site (public)

| Screen | Path | Content and elements | Acceptance criteria |
|---|---|---|---|
| Home | `/` | Hero with the `searchBar` (where `combobox` · when `calendar` range · who `counter`); a category `rail`; `rail`s of guest favourites, homes with a pool, cabins and cottages: cards with a `gallery` cover, a `toggle` heart, `rating` and price; the host pitch | ✓ The search bar writes `/s?…`. Hearts save for a guest and send a visitor to sign in and back. Only LISTED homes appear. |
| Search | `/s` | The compact `searchBar` and the `filters` sheet (place type, price `range` over a histogram, rooms and beds, amenity chips, property type, booking switches, a live "Show N homes"); a category chip `rail`; cards; `pagination`; a `map` with price pins, clustering and "search as I move the map" | ✓ Dates and a party leave out booked or too-small homes. ✓ Filters write the URL. The search travels on to each home (its dates and party). An empty result offers to clear the search. |
| Listing | `/rooms/[slug]` | A `gallery` 1+4 mosaic ("Show all photos" opens the photo tour page) and a full-screen viewer; facts; host `avatar` with the Superhost badge; highlights; sleeping arrangements; amenities with "Show all" in a `dialog`; an availability `calendar` with prices; a `reviewSummary` (laurel for a guest favourite, six categories), the six latest reviews and "Show all N reviews"; a `map`; the host card with "Message the host"; "Things to know" `accordion` (rules, safety, the policy, report this listing); a sticky booking card (`calendar` range, `counter`, Reserve, `priceSummary`); on phones a bottom bar with the price and Reserve | ✓ The booking card starts from the dates and party in the URL and shows the live quote (nights × average rate, cleaning, service fee, taxes, total). Unavailable nights and too-short stays can't be picked. |
| All reviews | `/rooms/[slug]/reviews` | The `reviewSummary` beside every review, newest first, ten to a page (`pagination`) | ✓ A home with more than six reviews links here; the pages hold every published review once. |
| Photo tour | `/rooms/[slug]/photos` | Every photo grouped by room with a jump bar (`gallery` variant `tour`), each opening the full-screen viewer; save the home | ✓ "Show all photos" opens it; Esc closes the viewer and focus returns to the photo. |
| Host profile | `/hosts/[id]` | `avatar` with badges, rating, response-rate `meter`, about and languages, the host's homes, what guests say | — |
| Become a host | `/host` | The pitch, three promises, host FAQs | — |
| Help | `/help` | The rules in plain words: booking, policies, fees, changes, reviews, payouts | — |
| Sign in · sign up · host sign-up | `/sign-in`, `/join`, `/host/join` | Forms beside a photo; demo accounts on sign-in | ✓ A new guest lands on their trips; hosts on Today; staff on the ops dashboard. |

### 11.2 Guest

| Screen | Path | Content and elements | Acceptance criteria |
|---|---|---|---|
| Confirm and pay | `/trips/book/[slug]` | The trip (`calendar` and `counter` popovers), a card, a message to the host, the cancellation policy, the `priceSummary` beside the home | ✓ The values come from the URL (`initial`). ✓ Instant Book confirms at once; a request says the host has 24 hours. A declined card shows its error and keeps the form. |
| Trips | `/trips` | `tabs` (upcoming, past, cancelled) with counts; trip cards | ✓ Each trip appears once, in the right tab. |
| Trip | `/trips/[id]` | A photo header with the state; a `countdown` while a request waits; dates, party and host; where you're staying (a `map`); the cancellation deadlines and the refund in money; withdraw, cancel and change; message the host; the receipt (`priceSummary`, receipt form); write a review once completed | ✓ Withdraw and cancel confirm first and follow the policy. |
| Change the trip | `/trips/[id]/change` | New dates (`calendar`) and party (`counter`) | Sends a change request; the host has 24 hours. |
| Review a stay | `/trips/[id]/review` | `rating` inputs for overall and six categories; the text | The double-blind rule is explained before sending. |
| Wishlists | `/trips/wishlists` | Saved homes with a `toggle` to remove | ✓ A heart saves a home and it shows here. |
| Messages · thread | `/trips/messages`, `/trips/messages/[id]` | Conversations with unread counts; the `thread` (day separators with the year when it isn't this one, grouped bubbles, system notes, live updates) beside the stay | ✓ A message sent here reaches the host's inbox, and the answer comes back. |
| Profile · notifications | `/trips/profile`, `/trips/notifications` | The profile (`record`, editable); notifications | — |

### 11.3 Hosting

| Screen | Path | Content and elements | Acceptance criteria |
|---|---|---|---|
| Today | `/hosting` | KPIs (requests waiting, arriving or staying, payouts on the way, rating); pill `tabs`: requests (with a `countdown` to respond and Accept / Decline), arriving, currently hosting, reviews to write | ✓ A request can be accepted here, and the guest's trip is confirmed. |
| Listings | `/hosting/listings` | Cards with state and rating; edit, calendar, submit for review | — |
| New listing | `/hosting/listings/new` | A `wizard` with `steps` (bar): about your place (`choice` cards for property type, place type, city and category) → location (a `map` that picks a spot: the pin stays in the middle and starts on the chosen city) → the basics (`counter`s) → amenities (21 cards in three groups) → stand out (title, summary, description, cover) → price and policies (money inputs, policy cards, Instant Book) | ✓ Saves a private DRAFT in the chosen city, at the pin, with the amenities ticked, priced, with its cover as the first photo, and opens the editor. ✓ The pin moves with the arrow keys. Prices are typed in dollars. |
| Listing editor | `/hosting/listings/[id]` | `tabs`: details (an editable `record` in eight sections), photos (`gallery` grid + photo list), calendar (host mode), history (timeline); state actions offered only where allowed | Submitting for review needs five photos (server rule). |
| Calendar | `/hosting/calendar`, `/hosting/calendar/[id]` | Pick a listing; the `calendar` in host mode: three months with prices, each booking a bar with the guest's name and photo, blocked nights hatched, past nights greyed; a booked night opens its reservation; select free nights → block, open or price them | ✓ The calendar names who booked each run (API). Booked nights can't be blocked (the server's 409 shows). |
| Reservations · detail | `/hosting/reservations`, `/hosting/reservations/[id]` | `tabs` by state and a full table; the detail: guest card with rating, the waiting request with its `countdown`, Accept / Decline, the payout (`priceSummary`, payout form), message the guest, review the guest, report damage, the history | — |
| Review a guest · report damage | `/hosting/reservations/[id]/review`, `…/claim` | `rating` inputs; a claim with its amount | — |
| Inbox · thread | `/hosting/inbox`, `/hosting/inbox/[id]` | Conversations; the `thread` with the quick-replies tray (the host's own, in their order) | ✓ A quick reply fills the composer and is sent. |
| Earnings | `/hosting/earnings` | Paid, released and scheduled totals; a 12-month `chart` (area); the payouts table | — |
| Reviews | `/hosting/reviews` | Published reviews of the host's homes, with Respond | — |
| Insights | `/hosting/insights` | Superhost progress: rating and response-rate rings, completed stays (segmented), cancellations (`meter`s), the `reviewSummary`, stays by month (`chart`) | — |
| Claims · quick replies | `/hosting/claims`, `/hosting/quick-replies` | The host's claims; saved replies (CRUD) | — |

### 11.4 Trust & support (ops)

| Screen | Path | Content |
|---|---|---|
| Dashboard | `/ops` | KPIs (listings to review, escalated claims, open reports, payouts to pay); stays by month and host payouts (`chart`s); reservations by state |
| Listing review | `/ops/listings` | IN_REVIEW listings with their cover and summary: approve or ask for changes; all listings |
| Reservations | `/ops/reservations` | Every stay (CRUD table, support cancel) |
| Payouts | `/ops/payouts` | Released payouts → mark as paid; the payouts table |
| Claims | `/ops/claims` | Escalated claims → approve or deny; all claims |
| Reports | `/ops/reports` | Open reports → take action or dismiss |
| People | `/ops/people` | Hosts and guests (`tabs`), verify |
| Categories | `/ops/categories` | CRUD |
| How it works | `/ops/how-it-works` | Every workflow's diagram and the ERD |
| Team | `/ops/team` | Staff accounts (admin only) |

### 11.5 Phase 2 screens

The screens first planned for phase 2 are built: the photo tour and all-reviews pages, the trip's map, the
wizard's map pin and amenities, and guests' names on the host calendar. What stays for phase 2 is in §14.

## 12. Demo data

Seeded through the API by `seed/scenarios.json` on a shifted clock. All dates are relative, so the demo is always
"live".

| What | Count / state |
|---|---|
| Hosts | 7 (6 verified; Marta is a Superhost; Jonas is new) |
| Guests | 8 (2 verified) |
| Listings | 28: 24 LISTED, 1 DRAFT, 1 IN_REVIEW, 1 CHANGES_REQUESTED, 1 SNOOZED — in Lisbon, Banff, Tulum, the Cotswolds, Uluwatu and Mallorca |
| Past stays | 69, completed, both reviews published, payouts paid (27 at the Sunlit Alfama loft, so its reviews run to three pages) |
| Today | a request waiting (Noah → Marta); a guest staying now (Sofia, Banff); 3 upcoming confirmed trips; a declined request; an expired request; a cancellation with a 50% refund; a pending change of dates; an open damage claim; 4 conversations with messages; 5 wishlist items; calendar blocks and a custom price; a report |
| Guest favourites | Sunlit Alfama loft, Spruce Ridge cabin, Casa Selva |

## 13. Known constraints (from the generator)

- **One role per user.** Guest and host are separate accounts.
- **A scope follows one relation.** Child rows copy `guest` and `host`, and display fields (title, cover, city,
  names) are copied wherever a view needs them.
- **Times are in the app's time zone (UTC).** Check-in and check-out hours are stored as hours and shown as such.
  A listing's own time zone is phase 2.
- **Search filters capacity, stay length, advance notice and free nights.** Preparation nights and the booking
  window are checked when quoting and booking.
- **Two simultaneous bookings that respect each other's nights** but break a preparation night can both succeed:
  the unique night rows prevent double bookings, not buffers. This is rare, and support can resolve it.
- **Payments are simulated.** Refunds and claim payouts are ledger entries.
- **Notifications are in-app only.**
- **Photos are URLs.** Uploads exist in the chassis but need a session to read, so they are not usable on public
  pages yet.

## 14. Non-goals and phase 2

- **Experiences and Services:** bookable activities and in-home services with their own hosts, schedules and
  reviews, sold alongside stays in the trip itinerary.
- **Co-hosts:** several hosts on one listing, with payout splits. This needs multi-owner scopes in the generator.
- **Photo uploads** with public reads, photo ordering by drag, and room tagging.
- **Calendar sync:** iCal import and export with other platforms. A multi-listing calendar.
- **Pricing tools:** smart pricing, early-bird, last-minute and new-listing promotions, and a host-only fee model.
- **Long stays:** monthly payouts for stays of 28+ nights, and the long-stay cancellation policy.
- **Real payments:** a PSP integration, payment methods on file, payout methods and taxes per jurisdiction.
- **Identity:** ID verification flows for guests and hosts, and booking requirements such as "verified guests
  only".
- **Trust:** automated listing checks, fraud signals, and a resolution centre with evidence uploads.
- **Discovery:** AI review summaries, compare homes, translations, accessibility features search, and
  multi-currency.
