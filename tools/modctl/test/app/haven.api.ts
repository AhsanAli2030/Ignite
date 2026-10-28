/**
 * HAVEN business suite for `bun run app:test haven` (see src/app/test-runner.ts): search with dates, guests and
 * filters; quotes and every reason a stay can't be booked; Instant Book and Request to Book; double bookings,
 * preparation nights, declines and expiry; refunds under each cancellation policy; the stay's timers; double-blind
 * reviews; payouts; the host calendar; scoping between guests and hosts; declined cards; date changes and damage
 * claims. Every test makes its own hosts, guests and listings, so it passes on a fresh or a reused test database.
 */
import type { TestCase, TestKit } from '../../src/app/test-runner';

const OPS = 'ops@haven.dev';
const CARD = { expMonth: 12, expYear: 2030, cvc: '123', name: 'Test Guest' };
const OK_CARD = { ...CARD, number: '4242424242424242' };
const DECLINE = { ...CARD, number: '4000000000000002' };
const DAY = 86_400_000;
const PHOTO = 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1600&q=80';

/** The calendar day `days` from today (UTC, the app's time zone), as YYYY-MM-DD. */
const day = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
/** Days from today to the first Monday at least `min` days ahead. */
function monday(min: number): number {
  const dow = new Date(Date.now() + min * DAY).getUTCDay();
  return min + ((8 - dow) % 7);
}

interface Stay {
  id: string;
  slug: string;
  host: string;
  title: string;
}

const host = async (t: TestKit) => (await t.register({}, 'hostSignup')).email;
const guest = async (t: TestKit) => (await t.register()).email;

let categoryId: string | undefined;
async function category(t: TestKit): Promise<string> {
  categoryId ??= (await t.get('shop/categories?limit=1', 'anonymous')).data[0].id as string;
  return categoryId;
}

/** A listing with known prices (10 000 a night, 12 000 on Fridays and Saturdays), LISTED unless `draft`. */
async function listing(t: TestKit, o: Record<string, unknown> & { as?: string; draft?: boolean } = {}): Promise<Stay> {
  const { as, draft, ...over } = o;
  const h = as ?? (await host(t));
  const slug = t.uid('stay');
  const body = {
    slug,
    categoryId: await category(t),
    title: `Test stay ${slug}`,
    summary: 'A quiet place to test bookings',
    description: 'Two bedrooms, a garden and plenty of room to test everything a stay can do.',
    placeType: 'ENTIRE',
    propertyType: 'HOUSE',
    city: 'Testville',
    country: 'Testland',
    latE6: 10_000_000,
    lngE6: 20_000_000,
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1,
    nightlyCents: 10_000,
    weekendCents: 12_000,
    cleaningCents: 3_000,
    extraGuestCents: 1_000,
    guestsIncluded: 2,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 20,
    minNights: 2,
    maxNights: 28,
    advanceNoticeDays: 1,
    prepNights: 0,
    availabilityMonths: 12,
    checkInHour: 15,
    checkOutHour: 11,
    instantBook: true,
    cancellationPolicy: 'MODERATE',
    childrenWelcome: true,
    coverUrl: PHOTO,
    checkInInstructions: 'Key in the lockbox, code 1234.',
    ...over,
  };
  const row = await t.post('listings', body, h);
  for (let i = 0; i < 5; i++) await t.post('listing-photos', { listingId: row.id, url: PHOTO, room: 'LIVING', caption: `Photo ${i + 1}`, sortOrder: i }, h);
  if (!draft) {
    await t.post(`listings/${row.id}/transition/submit`, {}, h);
    await t.post(`listings/${row.id}/transition/approve`, {}, OPS);
  }
  return { id: row.id, slug, host: h, title: body.title };
}

/** Book `nights` nights from `from` days ahead; returns the procedure's response ({ id, number, conversationId, message }). */
function book(t: TestKit, g: string, l: Stay, from: number, nights: number, extra: Record<string, unknown> = {}): Promise<any> {
  return t.post(`listings/${l.id}/actions/book-stay`, { checkIn: day(from), checkOut: day(from + nights), adults: 2, card: OK_CARD, ...extra }, g);
}
const reservation = (t: TestKit, id: string, as: string) => t.get(`reservations/${id}`, as);
const quote = (t: TestKit, l: Stay, from: number, nights: number, guests = 2) =>
  t.post('stay/quote', { listing: l.id, checkIn: day(from), checkOut: day(from + nights), guests }, 'anonymous');
const payouts = async (t: TestKit, l: Stay) => (await t.get('payouts?limit=50', l.host)).data as any[];

/** Run `fn` with the platform clock moved by `at` ("+3d"), then put it back. */
async function at(t: TestKit, when: string, fn: () => Promise<void>): Promise<void> {
  await t.clock(when);
  try {
    await fn();
  } finally {
    await t.clock('now');
  }
}

export const tests: TestCase[] = [
  {
    id: 'H01',
    name: 'search finds free homes for the dates, the party and the filters',
    run: async (t) => {
      const token = t.uid('search').replace(/-/g, '');
      const a = await listing(t, { title: `Lantern house ${token}`, maxGuests: 4, nightlyCents: 10_000, weekendCents: 10_000 });
      const b = await listing(t, { title: `Lantern room ${token}`, maxGuests: 2, nightlyCents: 30_000, weekendCents: 30_000, placeType: 'PRIVATE_ROOM' });
      const find = async (qs: string) => ((await t.get(`shop/listings?q=${token}&limit=20&${qs}`, 'anonymous')).data as any[]).map((r) => r.slug).sort();
      t.eq(await find(''), [a.slug, b.slug].sort(), 'both listed');
      t.eq(await find('guests=3'), [a.slug], 'only the 4-guest home takes 3');
      t.eq(await find('maxPrice=20000'), [a.slug], 'price at most 200');
      t.eq(await find('minPrice=20000'), [b.slug], 'price at least 200');
      t.eq(await find('type=PRIVATE_ROOM'), [b.slug], 'private rooms');
      const g = await guest(t);
      await book(t, g, a, 20, 3);
      t.eq(await find(`checkIn=${day(21)}&checkOut=${day(23)}`), [b.slug], 'a booked night hides the home');
      t.eq(await find(`checkIn=${day(30)}&checkOut=${day(33)}`), [a.slug, b.slug].sort(), 'free dates show it');
      t.eq(await find(`checkIn=${day(30)}&checkOut=${day(31)}`), [], 'one night is shorter than both minimum stays');
      const bad = await t.call('GET', `shop/listings?checkIn=soon&checkOut=${day(3)}`, undefined, 'anonymous');
      t.eq(bad.status, 400, 'an unreadable date');
    },
  },
  {
    id: 'H02',
    name: 'a quote prices every night, fee and discount — and says why a stay cannot be booked',
    run: async (t) => {
      const l = await listing(t);
      const m = monday(14);
      const q = await quote(t, l, m, 3, 3);
      t.eq(
        [q.ok, q.nights, q.subtotalCents, q.extraGuestCents, q.cleaningCents, q.baseCents, q.guestFeeCents, q.taxCents, q.totalCents, q.hostFeeCents, q.payoutCents, q.discountKind],
        [true, 3, 30_000, 3_000, 3_000, 36_000, 5_076, 2_160, 43_236, 1_080, 34_920, null],
        'three weekday nights for three guests',
      );
      const weekend = await quote(t, l, m + 3, 3);
      t.eq(weekend.nightly.map((n: any) => n.priceCents), [10_000, 12_000, 12_000], 'Thursday, Friday and Saturday nights');
      const week = await quote(t, l, m, 7);
      t.eq([week.subtotalCents, week.discountKind, week.discountPct, week.discountCents], [74_000, 'weekly', 10, 7_400], 'the weekly discount');
      const why = async (from: number, nights: number, guests = 2) => (await quote(t, l, from, nights, guests)).problem;
      t.eq(await why(-3, 2), 'Check-in is in the past', 'past');
      t.eq(await why(10, 1), 'The minimum stay is 2 nights', 'too short');
      t.eq(await why(10, 30), 'The maximum stay is 28 nights', 'too long');
      t.eq(await why(10, 2, 5), 'This place hosts up to 4 guests', 'too many guests');
      t.eq(await why(0, 2), 'This place needs a day’s notice', 'advance notice');
      t.eq(await why(400, 2), 'Bookings open 12 months ahead', 'beyond the booking window');
      t.eq((await t.post('stay/quote', { listing: l.id, checkIn: day(12), checkOut: day(10) }, 'anonymous')).problem, 'Check-out must be after check-in', 'reversed dates');
      await book(t, await guest(t), l, 40, 3);
      t.eq(await why(41, 3), 'Those dates are not available', 'booked nights');
    },
  },
  {
    id: 'H03',
    name: 'Instant Book confirms at once: payment, payout, conversation and check-in message',
    run: async (t) => {
      const l = await listing(t, { instantBook: true });
      const g = await guest(t);
      const res = await book(t, g, l, 10, 3, { message: 'Hello! Arriving around six.' });
      t.assert(/You're booked/.test(res.message), `the booked message (got "${res.message}")`);
      const r = await reservation(t, res.id, g);
      t.eq([r.state, r.nights, r.paidCents === r.totalCents, r.instant], ['CONFIRMED', 3, true, true], 'the reservation');
      t.assert(/^HV-\d{6}$/.test(r.number), `a reservation number (got ${r.number})`);
      const pay = (await t.get('payments?limit=20', g)).data.filter((p: any) => p.reservationId === res.id);
      t.eq(pay.map((p: any) => [p.kind, p.amountCents]), [['CHARGE', r.totalCents]], 'the guest was charged once');
      const po = (await payouts(t, l)).filter((p: any) => p.reservationId === res.id);
      t.eq(po.map((p: any) => [p.state, p.amountCents]), [['SCHEDULED', r.payoutCents]], 'the host payout is scheduled');
      const msgs = (await t.get(`messages?conversationId=${res.conversationId}&limit=20`, l.host)).data as any[];
      t.assert(msgs.some((m) => m.sender === 'GUEST' && /six/.test(m.body)), "the guest's message is in the thread");
      t.assert(msgs.some((m) => m.sender === 'SYSTEM' && /confirmed/.test(m.body)), 'a system note says it is confirmed');
      const sched = (await t.get('scheduled-messages?limit=20', l.host)).data.filter((s: any) => s.reservationId === res.id);
      t.eq(sched.map((s: any) => [s.state, s.kind]), [['PENDING', 'CHECK_IN']], 'check-in details are scheduled');
      const days = (await t.get(`stay/availability?listing=${l.id}&from=${day(9)}&to=${day(14)}`, 'anonymous')).days as any[];
      t.eq(days.map((d) => d.available), [true, false, false, false, true], 'the three nights are taken');
      const home = await t.get(`listings/${l.id}`, l.host);
      t.eq([r.latE6, r.lngE6], [home.latE6, home.lngE6], 'the trip keeps where the home is (its map)');
    },
  },
  {
    id: 'H04',
    name: 'Request to Book waits for the host; accepting confirms it, declining refunds and frees the nights',
    run: async (t) => {
      const l = await listing(t, { instantBook: false });
      const g = await guest(t);
      const res = await book(t, g, l, 12, 2);
      t.assert(/Request sent/.test(res.message), `the request message (got "${res.message}")`);
      t.eq((await reservation(t, res.id, g)).state, 'REQUESTED', 'requested');
      await t.post(`reservations/${res.id}/transition/accept`, {}, l.host);
      t.eq((await reservation(t, res.id, g)).state, 'CONFIRMED', 'accepted');
      const me = await t.get('me/host', l.host);
      t.eq([me.requestsReceived, me.requestsAnswered, me.responseRatePct], [1, 1, 100], 'response stats');
      const g2 = await guest(t);
      const second = await book(t, g2, l, 20, 2);
      t.eq((await t.call('POST', `reservations/${second.id}/transition/decline`, {}, l.host)).status, 400, 'declining needs a note');
      await t.post(`reservations/${second.id}/transition/decline`, { note: 'Family visiting that week, sorry!' }, l.host);
      const declined = await reservation(t, second.id, g2);
      t.eq([declined.state, declined.refundCents === declined.paidCents], ['DECLINED', true], 'declined with a full refund');
      const refunds = (await t.get('payments?limit=20', g2)).data.filter((p: any) => p.reservationId === second.id && p.kind === 'REFUND');
      t.eq(refunds.length, 1, 'one refund');
      t.eq((await quote(t, l, 20, 2)).ok, true, 'the nights are free again');
    },
  },
  {
    id: 'H05',
    name: 'a night is booked once: overlaps and preparation nights are refused',
    run: async (t) => {
      const l = await listing(t, { prepNights: 1 });
      await book(t, await guest(t), l, 30, 3);
      const again = await t.call('POST', `listings/${l.id}/actions/book-stay`, { checkIn: day(31), checkOut: day(34), adults: 2, card: OK_CARD }, await guest(t));
      t.eq([again.status, again.body?.message], [409, 'Those dates are not available'], 'an overlapping stay');
      const tooClose = await quote(t, l, 33, 2);
      t.eq(tooClose.problem, 'This place needs 1 night between stays', 'the preparation night after a stay');
      t.eq((await quote(t, l, 34, 2)).ok, true, 'a stay after the preparation night');
    },
  },
  {
    id: 'H06',
    name: 'an unanswered request expires after 24 hours with a full refund',
    run: async (t) => {
      const l = await listing(t, { instantBook: false });
      const g = await guest(t);
      const res = await book(t, g, l, 15, 2);
      await at(t, '+25h', async () => {
        await t.timers();
      });
      const r = await reservation(t, res.id, g);
      t.eq([r.state, r.refundCents === r.paidCents], ['EXPIRED', true], 'expired and refunded');
      t.eq((await quote(t, l, 15, 2)).ok, true, 'the nights are free again');
      const me = await t.get('me/host', l.host);
      t.eq([me.requestsReceived, me.requestsAnswered, me.responseRatePct], [1, 0, 0], 'a missed request lowers the response rate');
    },
  },
  {
    id: 'H07',
    name: 'a guest cancellation refunds by the policy: full, half or nothing — and the payout follows',
    run: async (t) => {
      const cancel = async (policy: string, from: number) => {
        const l = await listing(t, { cancellationPolicy: policy, minNights: 2 });
        const g = await guest(t);
        const res = await book(t, g, l, from, 2);
        await t.post(`reservations/${res.id}/transition/cancel`, {}, g);
        const r = await reservation(t, res.id, g);
        const po = (await payouts(t, l)).find((p: any) => p.reservationId === res.id);
        return { r, po };
      };
      const full = await cancel('MODERATE', 10);
      t.eq([full.r.state, full.r.refundCents, full.po.state], ['CANCELLED_BY_GUEST', full.r.paidCents, 'CANCELLED'], 'Moderate, ten days out: everything back');
      const half = await cancel('MODERATE', 3);
      t.eq(half.r.refundCents, half.r.halfRefundCents, 'Moderate, three days out: the 50% refund');
      const acc = half.r.subtotalCents - half.r.discountCents + half.r.extraGuestCents;
      const kept = acc - Math.floor((acc * 50) / 100);
      t.eq([half.po.state, half.po.amountCents], ['SCHEDULED', kept - Math.round((kept * 300) / 10_000)], 'the host keeps half the nights, less the host fee');
      t.assert(new Date(half.po.releaseAt).getTime() <= Date.now() + 60_000, 'and is paid straight away');
      const none = await cancel('FIRM', 5);
      t.eq([none.r.refundCents, none.po.state, none.po.amountCents], [0, 'SCHEDULED', none.r.payoutCents], 'Firm, five days out: nothing back, the host is paid in full');
      const limitedHalf = await cancel('LIMITED', 10);
      t.eq(limitedHalf.r.refundCents, limitedHalf.r.halfRefundCents, 'Limited, ten days out: 50%');
      const limitedFull = await cancel('LIMITED', 20);
      t.eq(limitedFull.r.refundCents, limitedFull.r.paidCents, 'Limited, twenty days out: everything back');
      const flexible = await cancel('FLEXIBLE', 3);
      t.eq(flexible.r.refundCents, flexible.r.paidCents, 'Flexible, three days out: everything back');
      const late = await listing(t, { cancellationPolicy: 'MODERATE' });
      const g = await guest(t);
      const res = await book(t, g, late, 2, 2);
      await at(t, '+3d', async () => {
        const started = await t.call('POST', `reservations/${res.id}/transition/cancel`, {}, g);
        t.eq(started.status, 409, 'no cancelling once the stay has started');
      });
    },
  },
  {
    id: 'H08',
    name: 'timers start and finish the stay; reviews are double-blind and publish together; the payout is released',
    run: async (t) => {
      const l = await listing(t);
      const g = await guest(t);
      const res = await book(t, g, l, 2, 2);
      await at(t, '+3d', async () => {
        await t.timers();
      });
      t.eq((await reservation(t, res.id, g)).state, 'IN_STAY', 'checked in');
      await at(t, '+6d', async () => {
        await t.timers();
        t.eq((await reservation(t, res.id, g)).state, 'COMPLETED', 'completed');
        const mine = (await t.get('guest-reviews?limit=20', g)).data.find((r: any) => r.reservationId === res.id);
        t.eq(mine?.state, 'PENDING', 'a review to write');
        const po = (await payouts(t, l)).find((p: any) => p.reservationId === res.id);
        t.eq(po.state, 'RELEASED', "a new host's payout leaves the day after check-out");
        await t.post(`reservations/${res.id}/actions/review-stay`, { rating: 4, cleanliness: 5, accuracy: 4, arrival: 5, communication: 5, location: 4, value: 4, body: 'A lovely, quiet stay with a very helpful host.' }, g);
        t.eq((await t.get(`guest-reviews/${mine.id}`, g)).state, 'SUBMITTED', 'hidden until the host reviews');
        const before = (await t.get(`shop/guest-reviews?listingId=${l.id}`, 'anonymous')).data;
        t.eq(before.length, 0, 'nothing public yet');
        await t.post(`reservations/${res.id}/actions/review-guest`, { rating: 5, cleanliness: 5, communication: 5, houseRules: 5, body: 'A considerate guest who left the house spotless.' }, l.host);
        const after = (await t.get(`shop/guest-reviews?listingId=${l.id}`, 'anonymous')).data;
        t.eq(after.map((r: any) => r.rating), [4], 'both published together');
        const pub = await t.get(`shop/listings/${l.slug}`, 'anonymous');
        t.eq([pub.ratingX100, pub.reviewCount, pub.arrivalX100], [400, 1, 500], 'the listing rating');
        const again = await t.call('POST', `reservations/${res.id}/actions/review-stay`, { rating: 5, cleanliness: 5, accuracy: 5, arrival: 5, communication: 5, location: 5, value: 5, body: 'Trying to review twice, which is not allowed.' }, g);
        t.eq(again.status, 409, 'one review per stay');
      });
    },
  },
  {
    id: 'H09',
    name: 'a host blocks, prices and opens nights; only they read the calendar',
    run: async (t) => {
      const l = await listing(t);
      await t.post(`listings/${l.id}/actions/block-nights`, { from: day(20), to: day(23) }, l.host);
      const cal = (await t.get(`stay/calendar?listing=${l.id}&from=${day(19)}&to=${day(24)}`, l.host)).days as any[];
      t.eq(cal.map((d) => d.hold ?? null), [null, 'BLOCKED', 'BLOCKED', 'BLOCKED', null], 'the host sees the blocked nights');
      t.eq((await quote(t, l, 21, 2)).problem, 'Those dates are not available', 'blocked nights cannot be booked');
      const other = await host(t);
      t.eq((await t.call('GET', `stay/calendar?listing=${l.id}`, undefined, other)).status, 404, "another host can't read the calendar");
      await t.post(`listings/${l.id}/actions/set-nightly-price`, { from: day(30), to: day(32), price: 22_222 }, l.host);
      t.eq((await quote(t, l, 30, 2)).nightly.map((n: any) => n.priceCents), [22_222, 22_222], 'the custom price');
      await t.post(`listings/${l.id}/actions/open-nights`, { from: day(20), to: day(23) }, l.host);
      t.eq((await quote(t, l, 21, 2)).ok, true, 'open again');
      const g = await guest(t);
      const res = await book(t, g, l, 40, 2);
      const blockBooked = await t.call('POST', `listings/${l.id}/actions/block-nights`, { from: day(40), to: day(41) }, l.host);
      t.eq(blockBooked.status, 409, "booked nights can't be blocked");
      // the host's calendar names who booked each run of nights, from check-in to check-out
      const r = await reservation(t, res.id, g);
      const booked = await t.get(`stay/calendar?listing=${l.id}&from=${day(39)}&to=${day(43)}`, l.host);
      t.eq(booked.days.map((d: any) => d.booking ?? null), [null, res.id, res.id, null], 'the booked nights point at the reservation');
      t.eq(booked.bookings, [{ id: res.id, from: day(40), to: day(42), label: r.guestName, image: r.guestAvatarUrl ?? null }], "the run, with the guest's name");
    },
  },
  {
    id: 'H10',
    name: 'each role reads only its own profile',
    run: async (t) => {
      const g = await guest(t);
      const h = await host(t);
      t.eq((await t.call('GET', 'me/guest', undefined, g)).status, 200, 'a guest reads their guest profile');
      t.eq((await t.call('GET', 'me/host', undefined, g)).status, 404, 'a guest has no host profile');
      t.eq((await t.call('GET', 'me/host', undefined, h)).status, 200, 'a host reads their host profile');
      t.eq((await t.call('GET', 'me/guest', undefined, h)).status, 404, 'a host has no guest profile');
    },
  },
  {
    id: 'H11',
    name: "hosts and guests never see each other's stays",
    run: async (t) => {
      const l = await listing(t);
      const g = await guest(t);
      const res = await book(t, g, l, 25, 2);
      const otherHost = await host(t);
      const otherGuest = await guest(t);
      t.eq((await t.call('GET', `reservations/${res.id}`, undefined, otherHost)).status, 404, "another host can't open it");
      t.eq((await t.call('GET', `reservations/${res.id}`, undefined, otherGuest)).status, 404, "another guest can't open it");
      t.eq((await t.get('reservations?limit=50', otherHost)).data.length, 0, "another host's list is empty");
      t.eq((await t.call('POST', `reservations/${res.id}/transition/accept`, {}, otherHost)).status, 404, "another host can't act on it");
      t.eq((await t.call('GET', `conversations/${res.conversationId}`, undefined, otherGuest)).status, 404, "another guest can't read the thread");
      t.eq((await t.call('GET', `listings/${l.id}`, undefined, otherHost)).status, 404, "another host can't open the listing");
    },
  },
  {
    id: 'H12',
    name: 'a declined card books nothing',
    run: async (t) => {
      const l = await listing(t);
      const g = await guest(t);
      const res = await t.call('POST', `listings/${l.id}/actions/book-stay`, { checkIn: day(15), checkOut: day(17), adults: 2, card: DECLINE }, g);
      t.eq(res.status, 422, 'declined');
      t.assert(/declined/.test(res.body?.message ?? ''), `the decline message (got ${JSON.stringify(res.body)})`);
      t.eq((await t.get('reservations?limit=50', g)).data.length, 0, 'no reservation');
      t.eq((await quote(t, l, 15, 2)).ok, true, 'the nights are still free');
    },
  },
  {
    id: 'H13',
    name: 'a guest asks to change dates; the host accepts; nights move and the difference is charged',
    run: async (t) => {
      const l = await listing(t);
      const g = await guest(t);
      const res = await book(t, g, l, 30, 2);
      const before = await reservation(t, res.id, g);
      const cr = await t.post(`reservations/${res.id}/actions/request-change`, { checkIn: day(30), checkOut: day(33), adults: 2 }, g);
      t.eq((await t.call('POST', `reservations/${res.id}/actions/request-change`, { checkIn: day(30), checkOut: day(34), adults: 2 }, g)).status, 409, 'one change at a time');
      await t.post(`change-requests/${cr.id}/transition/accept`, {}, l.host);
      const after = await reservation(t, res.id, g);
      t.eq([after.nights, after.checkOut.slice(0, 10), after.paidCents], [3, day(33), after.totalCents], 'the stay is three nights now, paid in full');
      const extra = (await t.get('payments?limit=20', g)).data.filter((p: any) => p.reservationId === res.id && p.kind === 'CHARGE');
      t.eq(extra.map((p: any) => p.amountCents).sort((a: number, b: number) => a - b), [before.totalCents, after.totalCents - before.totalCents].sort((a, b) => a - b), 'the difference was charged');
      t.eq((await quote(t, l, 32, 2)).problem, 'Those dates are not available', 'the new night is held');
      const po = (await payouts(t, l)).find((p: any) => p.reservationId === res.id);
      t.eq(po.amountCents, after.payoutCents, 'the payout follows');
    },
  },
  {
    id: 'H14',
    name: 'a damage request: the guest pays, or disputes and support decides',
    run: async (t) => {
      const l = await listing(t);
      const done = async () => {
        const g = await guest(t);
        const res = await book(t, g, l, 2 + Math.floor(Math.random() * 0), 2);
        return { g, res };
      };
      const a = await done();
      await at(t, '+6d', async () => {
        await t.timers();
        const c = await t.post(`reservations/${a.res.id}/actions/open-claim`, { amount: 15_000, description: 'A cracked glass in the shower screen, replaced by a glazier.' }, l.host);
        t.eq((await t.get(`claims/${c.id}`, a.g)).state, 'AWAITING_GUEST', 'waiting for the guest');
        const declined = await t.call('POST', `claims/${c.id}/actions/pay-claim`, { card: DECLINE }, a.g);
        t.eq(declined.status, 422, 'a declined card pays nothing');
        await t.post(`claims/${c.id}/actions/pay-claim`, { card: OK_CARD }, a.g);
        t.eq((await t.get(`claims/${c.id}`, l.host)).state, 'PAID', 'paid');
        const po = (await payouts(t, l)).filter((p: any) => p.kind === 'CLAIM');
        t.eq(po.map((p: any) => p.amountCents), [15_000], 'the host is paid the claim');
      });
      const l2 = await listing(t);
      const g2 = await guest(t);
      const res2 = await book(t, g2, l2, 2, 2);
      await at(t, '+6d', async () => {
        await t.timers();
        const c = await t.post(`reservations/${res2.id}/actions/open-claim`, { amount: 40_000, description: 'Red wine on the sofa, professionally cleaned twice.' }, l2.host);
        await t.post(`claims/${c.id}/transition/decline`, { note: 'The stain was there when we arrived — see my photos.' }, g2);
        t.eq((await t.get(`claims/${c.id}`, OPS)).state, 'ESCALATED', 'with support');
        const tooMuch = await t.call('POST', `claims/${c.id}/transition/approve`, { note: 'Split the cost.', input: { approved: 50_000 } }, OPS);
        t.eq(tooMuch.status, 422, 'support approves at most the request');
        await t.post(`claims/${c.id}/transition/approve`, { note: 'Photos are inconclusive; host protection covers half.', input: { approved: 20_000 } }, OPS);
        t.eq((await t.get(`claims/${c.id}`, l2.host)).approvedCents, 20_000, 'approved in part');
      });
      await at(t, '+25d', async () => {
        const late = await t.call('POST', `reservations/${a.res.id}/actions/open-claim`, { amount: 5_000, description: 'Found another chip in the sink much later on.' }, l.host);
        t.eq(late.status, 409, 'the 14-day window has closed');
      });
    },
  },
  {
    id: 'H15',
    name: 'messages: a guest asks before booking, the host answers, unread counts move',
    run: async (t) => {
      const l = await listing(t);
      const g = await guest(t);
      const c = await t.post(`listings/${l.id}/actions/contact-host`, { body: 'Is there a cot for a baby?' }, g);
      let conv = await t.get(`conversations/${c.id}`, l.host);
      t.eq([conv.hostUnread, conv.guestUnread, conv.lastPreview], [1, 0, 'Is there a cot for a baby?'], 'the host has one unread');
      await t.post(`conversations/${c.id}/actions/send-message`, { body: 'Yes — and a high chair too.' }, l.host);
      conv = await t.get(`conversations/${c.id}`, g);
      t.eq(conv.guestUnread, 1, 'the guest has one unread');
      await t.post(`conversations/${c.id}/actions/mark-read`, {}, g);
      t.eq((await t.get(`conversations/${c.id}`, g)).guestUnread, 0, 'read');
      const again = await t.post(`listings/${l.id}/actions/contact-host`, { body: 'Great, thank you!' }, g);
      t.eq(again.id, c.id, 'one thread per guest and home');
      const msgs = (await t.get(`messages?conversationId=${c.id}&limit=20`, g)).data as any[];
      t.eq(msgs.length, 3, 'three messages');
    },
  },
  {
    id: 'H16',
    name: 'the listing wizard saves a private draft, placed in its city, priced, with its cover photo',
    run: async (t) => {
      const h = await host(t);
      const input = {
        place: 'BANFF',
        placeType: 'ENTIRE',
        propertyType: 'CABIN',
        category: await category(t),
        maxGuests: 4,
        bedrooms: 2,
        beds: 3,
        bathrooms: 1,
        title: 'Test cabin by the river',
        summary: 'A warm cabin to test the wizard',
        description: 'Two bedrooms, a wood stove and a deck over the river: everything the wizard asks for.',
        coverUrl: PHOTO,
        nightly: 18_000,
        cleaning: 6_000,
        instantBook: true,
        cancellationPolicy: 'FLEXIBLE',
      };
      const made = await t.post('actions/create-listing', input, h);
      const l = await t.get(`listings/${made.id}`, h);
      t.eq(
        [l.state, l.city, l.country, l.latE6, l.lngE6, l.nightlyCents, l.cleaningCents, l.instantBook, l.slug],
        ['DRAFT', 'Banff', 'Canada', 51_178_400, -115_570_800, 18_000, 6_000, true, made.id],
        'a draft in Banff, priced, reached at /rooms/<id>',
      );
      t.eq([!!l.hostName, !!l.categoryName, l.photoCount], [true, true, 1], 'the host and category copied onto it, one photo');
      t.eq((await t.get(`listing-photos?listingId=${made.id}&limit=5`, h)).data.length, 1, 'the cover is its first photo');
      t.eq((await t.call('GET', `shop/listings/${l.slug}`, undefined, 'anonymous')).status, 404, 'a draft is not public');
      t.eq((await t.call('GET', `listings/${made.id}`, undefined, await host(t))).status, 404, "another host can't open it");
      const free = await t.call('POST', 'actions/create-listing', { ...input, nightly: 0 }, h);
      t.eq(free.status >= 400 && free.status < 500, true, 'a stay has a price');
      const second = await t.post('actions/create-listing', input, h);
      t.eq(second.id !== made.id, true, 'the same title twice is two listings');
      // the pin the host put on the map, and what the place offers
      const pinned = await t.post('actions/create-listing', { ...input, latE6: 51_201_000, lngE6: -115_602_000, wifi: true, hotTub: true, smokeAlarm: true }, h);
      const p = await t.get(`listings/${pinned.id}`, h);
      t.eq([p.city, p.latE6, p.lngE6], ['Banff', 51_201_000, -115_602_000], 'the pin, still in Banff');
      t.eq([p.wifi, p.hotTub, p.smokeAlarm, p.pool, l.wifi], [true, true, true, false, false], 'the amenities ticked (and only those)');
    },
  },
];
