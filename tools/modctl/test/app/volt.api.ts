/**
 * VOLT business suite for `bun run app:test volt` (see src/app/test-runner.ts): bookings, the
 * waitlist, credits, cancellations, check-in, no-shows, memberships and payments. Every test makes
 * its own classes and members, so it passes on a fresh or a reused test database.
 */
import type { TestCase, TestKit } from '../../src/app/test-runner';

const DESK = 'desk@volt.dev';
const COACH = 'coach@volt.dev';
const CARD = { expMonth: 12, expYear: 2030, cvc: '123', name: 'Test Member' };
const OK_CARD = { ...CARD, number: '4242424242424242' };
const DECLINE = { ...CARD, number: '4000000000000002' };
const HOUR = 3_600_000;

/** A class `inHours` from now (the platform clock), `cap` spots, made by the front desk. */
async function klass(t: TestKit, o: { cap?: number; inHours?: number; minutes?: number } = {}): Promise<string> {
  const type = (await t.get('class-types?limit=1')).data[0];
  const coach = (await t.get('coaches?limit=1')).data[0];
  const room = (await t.get('rooms?limit=1')).data[0];
  const starts = Date.now() + (o.inHours ?? 48) * HOUR;
  const row = await t.post(
    'class-sessions',
    {
      code: t.uid('CLS').toUpperCase(),
      classTypeId: type.id,
      coachId: coach.id,
      roomId: room.id,
      startsAt: new Date(starts).toISOString(),
      endsAt: new Date(starts + (o.minutes ?? 45) * 60_000).toISOString(),
      capacity: o.cap ?? 10,
    },
    DESK,
  );
  const alias = t.uid('c');
  t.r.saved.set(alias, row);
  return alias;
}

/** A member with a plan (PACK10 = 10 credits, UNLIMITED, INTRO = 3 credits); returns the email. */
async function member(t: TestKit, plan: 'PACK10' | 'UNLIMITED' | 'INTRO' | null = 'PACK10'): Promise<string> {
  const { email } = await t.register();
  if (plan) await t.step({ as: email, do: 'buyPlan', on: `Plan:code=${plan}`, with: { card: OK_CARD } });
  return email;
}

/** Book `cls` as `email`; returns the booking. */
async function book(t: TestKit, email: string, cls: string, expect?: number): Promise<any> {
  const res = await t.step({ as: email, do: 'book', on: `$${cls}`, ...(expect ? { expect } : {}) });
  return expect ? res : t.get(`bookings/${res.bookingId}`, email);
}

const session = (t: TestKit, cls: string) => t.get(`class-sessions/${t.r.saved.get(cls).id}`, DESK);
const membership = async (t: TestKit, email: string) => (await t.get('memberships?limit=5', email)).data.find((m: any) => ['ACTIVE', 'PAUSED'].includes(m.state));

export const tests: TestCase[] = [
  {
    id: 'V01',
    name: 'a new class opens with all its spots; booking takes a spot and a credit',
    run: async (t) => {
      const cls = await klass(t, { cap: 6 });
      t.eq((await session(t, cls)).spotsLeft, 6, 'spots on a new class');
      const m = await member(t, 'PACK10');
      const b = await book(t, m, cls);
      t.eq(b.state, 'BOOKED', 'booking state');
      t.eq((await session(t, cls)).spotsLeft, 5, 'spots after booking');
      t.eq((await membership(t, m)).creditsLeft, 9, 'credits after booking');
    },
  },
  {
    id: 'V02',
    name: 'a full class puts people on the waitlist, in order, and says so',
    run: async (t) => {
      const cls = await klass(t, { cap: 1 });
      const first = await t.step({ as: await member(t), do: 'book', on: `$${cls}` });
      t.eq(first.message, "You're booked. See you there.", 'the booked message');
      const w1 = await book(t, await member(t), cls);
      const w2 = await book(t, await member(t), cls);
      t.eq([w1.state, w1.position, w2.state, w2.position], ['WAITLISTED', 1, 'WAITLISTED', 2], 'waitlist');
      const third = await t.step({ as: await member(t), do: 'book', on: `$${cls}` });
      t.assert(/you're #3 on the waitlist/.test(third.message), `the waitlist message names the position (got "${third.message}")`);
      const s = await session(t, cls);
      t.eq([s.spotsLeft, s.waitlistCount], [0, 3], 'session counters');
    },
  },
  {
    id: 'V03',
    name: 'an early cancel refunds the credit and promotes the first waitlister (with a message)',
    run: async (t) => {
      const cls = await klass(t, { cap: 1, inHours: 48 });
      const a = await member(t);
      const b = await member(t);
      const first = await book(t, a, cls);
      const waiting = await book(t, b, cls);
      t.r.saved.set('v03a', first);
      await t.step({ as: a, do: 'bookingFlow.cancel', on: '$v03a' });
      t.eq((await membership(t, a)).creditsLeft, 10, 'credit back after an early cancel');
      const promoted = await t.get(`bookings/${waiting.id}`, b);
      t.eq([promoted.state, promoted.position], ['BOOKED', null], 'the waitlister got the spot');
      t.eq((await membership(t, b)).creditsLeft, 9, 'the promoted member spends a credit');
      const inbox = await t.get('/notifications?limit=5', b);
      t.assert(inbox.data.some((n: any) => /a spot opened/i.test(n.title)), 'promotion message');
      t.eq((await session(t, cls)).waitlistCount, 0, 'waitlist emptied');
    },
  },
  {
    id: 'V04',
    name: 'a late cancel keeps the credit used',
    run: async (t) => {
      const cls = await klass(t, { inHours: 2 });
      const m = await member(t);
      const b = await book(t, m, cls);
      t.r.saved.set('v04', b);
      await t.step({ as: m, do: 'bookingFlow.cancel', on: '$v04' });
      const after = await t.get(`bookings/${b.id}`, m);
      t.eq([after.state, after.lateCancel], ['CANCELLED', true], 'late cancel');
      t.eq((await membership(t, m)).creditsLeft, 9, 'credit not refunded');
      t.eq((await session(t, cls)).spotsLeft, 10, 'the spot is free again');
    },
  },
  {
    id: 'V05',
    name: 'no double booking, no booking without a membership',
    run: async (t) => {
      const cls = await klass(t);
      const m = await member(t);
      await book(t, m, cls);
      await book(t, m, cls, 409);
      const none = await member(t, null);
      await book(t, none, cls, 409);
    },
  },
  {
    id: 'V06',
    name: 'check-in opens 30 minutes before class and counts the class',
    run: async (t) => {
      const cls = await klass(t, { inHours: 5 });
      const m = await member(t);
      const b = await book(t, m, cls);
      t.r.saved.set('v06', b);
      await t.step({ as: COACH, do: 'bookingFlow.checkIn', on: '$v06', expect: 409 });
      await t.clock('+4h40m');
      try {
        await t.step({ as: DESK, do: 'bookingFlow.checkIn', on: '$v06' });
      } finally {
        await t.clock('now');
      }
      t.eq((await t.get(`bookings/${b.id}`, m)).state, 'ATTENDED', 'checked in');
      const me = await t.get('me/member', m);
      t.eq(me.classesAttended, 1, 'classes attended');
    },
  },
  {
    id: 'V07',
    name: 'after class, the timer marks no-shows and closes the waitlist',
    run: async (t) => {
      const cls = await klass(t, { cap: 1, inHours: 3, minutes: 45 });
      const a = await member(t);
      const b = await member(t);
      const booked = await book(t, a, cls);
      const waiting = await book(t, b, cls);
      await t.clock('+5h');
      try {
        await t.timers();
      } finally {
        await t.clock('now');
      }
      t.eq((await session(t, cls)).state, 'COMPLETED', 'class completed');
      t.eq((await t.get(`bookings/${booked.id}`, a)).state, 'NO_SHOW', 'no-show');
      t.eq((await t.get(`bookings/${waiting.id}`, b)).state, 'EXPIRED', 'waitlist closed');
    },
  },
  {
    id: 'V08',
    name: 'cancelling a class cancels every booking and refunds the credits',
    run: async (t) => {
      const cls = await klass(t, { cap: 1 });
      const a = await member(t);
      const b = await member(t);
      const booked = await book(t, a, cls);
      const waiting = await book(t, b, cls);
      await t.step({ as: DESK, do: 'sessionFlow.cancel', on: `$${cls}`, with: { note: 'Coach is ill' } });
      t.eq((await t.get(`bookings/${booked.id}`, a)).state, 'CANCELLED', 'booking cancelled');
      t.eq((await t.get(`bookings/${waiting.id}`, b)).state, 'CANCELLED', 'waitlist cancelled');
      t.eq((await membership(t, a)).creditsLeft, 10, 'credit refunded');
      const inbox = await t.get('/notifications?limit=5', a);
      t.assert(inbox.data.some((n: any) => /cancelled/i.test(n.title)), 'cancellation message');
    },
  },
  {
    id: 'V09',
    name: 'buying a plan: a declined card buys nothing; an approved one starts the membership',
    run: async (t) => {
      const m = await member(t, null);
      const declined = await t.step({ as: m, do: 'buyPlan', on: 'Plan:code=INTRO', with: { card: DECLINE } });
      t.eq(declined.approved, false, 'declined');
      t.eq(await membership(t, m), undefined, 'no membership after a decline');
      await t.step({ as: m, do: 'buyPlan', on: 'Plan:code=INTRO', with: { card: OK_CARD } });
      const ms = await membership(t, m);
      t.eq([ms.state, ms.creditsLeft, ms.planName], ['ACTIVE', 3, 'Intro week'], 'membership');
      const days = Math.round((new Date(ms.endsAt).getTime() - new Date(ms.startsAt).getTime()) / (24 * HOUR));
      t.eq(days, 7, 'membership length = the plan’s durationDays');
      await t.step({ as: m, do: 'buyPlan', on: 'Plan:code=UNLIMITED', with: { card: OK_CARD }, expect: 409 });
    },
  },
  {
    id: 'V10',
    name: 'a member sees only their own bookings and memberships',
    run: async (t) => {
      const cls = await klass(t);
      const a = await member(t);
      const b = await member(t);
      const theirs = await book(t, a, cls);
      await t.status(404, 'GET', `bookings/${theirs.id}`, undefined, b);
      const list = await t.get('bookings?limit=100', b);
      t.assert(!list.data.some((x: any) => x.id === theirs.id), "another member's booking is not listed");
      const me = await t.get('me/member', b);
      const ms = await t.get('memberships?limit=100', b);
      t.assert(ms.data.length > 0 && ms.data.every((x: any) => (x.member?.id ?? x.memberId) === me.id), 'every listed membership is their own');
    },
  },
  {
    id: 'V11',
    name: 'a pause moves the end date back once; the second is refused',
    run: async (t) => {
      const m = await member(t, 'UNLIMITED');
      const ms = await membership(t, m);
      t.r.saved.set('v11', ms);
      await t.step({ as: m, do: 'membershipFlow.pause', on: '$v11' });
      const paused = await t.get(`memberships/${ms.id}`, m);
      const moved = Math.round((new Date(paused.endsAt).getTime() - new Date(ms.endsAt).getTime()) / (24 * HOUR));
      t.eq([paused.state, moved], ['PAUSED', 14], 'paused for 14 days');
      await t.step({ as: m, do: 'membershipFlow.resume', on: '$v11' });
      await t.step({ as: m, do: 'membershipFlow.pause', on: '$v11', expect: 409 });
    },
  },
];
