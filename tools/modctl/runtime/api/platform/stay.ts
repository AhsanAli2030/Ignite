import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import type { Actor, Tx } from './types';

/**
 * The stay capability's mapping, built by generated code from `kind: "stay"`: date-range bookings of a
 * resource (a home, a room, a desk, a car) priced per night.
 */
export interface StayConfig {
  timezone: string;
  resource: {
    entity: string;
    delegate: string;
    states?: readonly string[];
    price: string;
    weekendPrice?: string;
    cleaningFee?: string;
    extraGuestFee?: string;
    guestsIncluded?: string;
    maxGuests?: string;
    minNights?: string;
    maxNights?: string;
    advanceDays?: string;
    prepNights?: string;
    windowMonths?: string;
    weeklyDiscount?: string;
    monthlyDiscount?: string;
    instant?: string;
    /** the inverse list of holds on the resource (`Listing.nights`), for the search filter */
    holdsList: string;
  };
  prices?: { delegate: string; resourceFk: string; date: string; price: string };
  holds: {
    entity: string;
    delegate: string;
    resourceFk: string;
    date: string;
    kind: string;
    bookingFk: string;
    /** the booking's fields the owner's calendar shows on its nights */
    booking?: { delegate: string; label?: string; image?: string };
  };
  fees: { guestBps: () => number; hostBps: () => number; taxBps: () => number };
}

/** What a quote returns (`$q` in steps, `POST …/stay/quote` for the UI). */
export interface StayQuote {
  ok: boolean;
  problem?: string;
  nights: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  nightly: { date: string; priceCents: number }[];
  nightlyCents: number;
  subtotalCents: number;
  discountCents: number;
  discountKind: 'weekly' | 'monthly' | null;
  discountPct: number;
  cleaningCents: number;
  extraGuestCents: number;
  /** the stay itself: nights − discount + cleaning + extra guests (what fees and tax are taken on) */
  baseCents: number;
  guestFeeCents: number;
  taxCents: number;
  totalCents: number;
  hostFeeCents: number;
  payoutCents: number;
  instant: boolean;
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A calendar day (a `date` value, an ISO string or a Date) as midnight UTC; null when unreadable. */
export function toDay(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  const s = String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : toDay(d);
}

const num = (v: unknown, fallback = 0) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? fallback : Number(v));

/**
 * Date-range booking. Every booked or blocked night is one hold row, unique per resource and date, so two
 * bookings can never take the same night: the loser's insert fails and its whole transaction rolls back.
 * Preparation nights around a stay are checked against the holds by range.
 */
@Injectable()
export class StayEngine {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private scope: ScopeService,
  ) {
    // compiled `stay` steps reach the engine through the runtime they already hold
    rt.stay = this;
  }

  private get cfg(): StayConfig {
    const c = this.registry.stay;
    if (!c) throw new NotFoundException({ message: 'This app has no stays', statusCode: 404 });
    return c;
  }

  private db(tx: Tx | PrismaService, delegate: string) {
    return (tx as any)[delegate];
  }

  /** Today in the app's time zone, as midnight UTC (the platform clock, which tests can move). */
  today(): Date {
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: this.cfg.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(this.rt.now());
    return toDay(ymd)!;
  }

  // ── quote ─────────────────────────────────────────────────────────────────────

  /** The price of a stay and whether it can be booked; `ok: false` carries the reason. */
  async quote(
    tx: Tx | PrismaService,
    a: { listing: unknown; checkIn: unknown; checkOut: unknown; guests?: unknown; exclude?: string | null },
  ): Promise<StayQuote> {
    const c = this.cfg;
    const r = c.resource;
    const checkIn = toDay(a.checkIn);
    const checkOut = toDay(a.checkOut);
    const guests = Math.max(1, num(a.guests, 1));
    const empty: StayQuote = {
      ok: false,
      nights: 0,
      checkIn: checkIn ? iso(checkIn) : '',
      checkOut: checkOut ? iso(checkOut) : '',
      guests,
      nightly: [],
      nightlyCents: 0,
      subtotalCents: 0,
      discountCents: 0,
      discountKind: null,
      discountPct: 0,
      cleaningCents: 0,
      extraGuestCents: 0,
      baseCents: 0,
      guestFeeCents: 0,
      taxCents: 0,
      totalCents: 0,
      hostFeeCents: 0,
      payoutCents: 0,
      instant: false,
    };
    const no = (problem: string): StayQuote => ({ ...empty, problem });
    if (!checkIn || !checkOut) return no('Choose your dates');
    const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / DAY);
    if (nights < 1) return no('Check-out must be after check-in');
    const id = typeof a.listing === 'object' && a.listing ? String((a.listing as { id?: unknown }).id ?? '') : String(a.listing ?? '');
    const row = id ? await this.db(tx, r.delegate).findUnique({ where: { id } }) : null;
    if (!row) return no('This place is not available');
    if (r.states?.length && !r.states.includes(row.state)) return no('This place is not taking bookings');
    const today = this.today();
    const ahead = Math.round((checkIn.getTime() - today.getTime()) / DAY);
    if (ahead < 0) return no('Check-in is in the past');
    const notice = r.advanceDays ? num(row[r.advanceDays]) : 0;
    if (ahead < notice) return no(notice === 1 ? 'This place needs a day’s notice' : `This place needs ${notice} days’ notice`);
    const months = r.windowMonths ? num(row[r.windowMonths]) : 0;
    if (months > 0) {
      const last = new Date(today);
      last.setUTCMonth(last.getUTCMonth() + months);
      if (checkOut.getTime() > last.getTime()) return no(`Bookings open ${months} month${months === 1 ? '' : 's'} ahead`);
    }
    const min = r.minNights ? num(row[r.minNights], 1) : 1;
    const max = r.maxNights && row[r.maxNights] != null ? num(row[r.maxNights]) : 0;
    if (nights < min) return no(`The minimum stay is ${min} night${min === 1 ? '' : 's'}`);
    if (max > 0 && nights > max) return no(`The maximum stay is ${max} night${max === 1 ? '' : 's'}`);
    const cap = r.maxGuests ? num(row[r.maxGuests]) : 0;
    if (cap > 0 && guests > cap) return no(`This place hosts up to ${cap} guest${cap === 1 ? '' : 's'}`);
    // nights already held (booked or blocked), and booked nights inside the preparation buffer
    const prep = r.prepNights ? num(row[r.prepNights]) : 0;
    const from = new Date(checkIn.getTime() - prep * DAY);
    const to = new Date(checkOut.getTime() + prep * DAY);
    const held: { date: Date; kind: string; booking: string | null }[] = (
      await this.db(tx, c.holds.delegate).findMany({
        where: { [c.holds.resourceFk]: id, [c.holds.date]: { gte: from, lt: to } },
        select: { [c.holds.date]: true, [c.holds.kind]: true, [c.holds.bookingFk]: true },
      })
    ).map((h: any) => ({ date: h[c.holds.date], kind: h[c.holds.kind], booking: h[c.holds.bookingFk] ?? null }));
    const mine = (h: { booking: string | null }) => !!a.exclude && h.booking === a.exclude;
    const clash = held.find((h) => !mine(h) && h.date >= checkIn && h.date < checkOut);
    if (clash) return no('Those dates are not available');
    if (held.some((h) => !mine(h) && h.kind !== 'BLOCKED' && (h.date < checkIn || h.date >= checkOut))) {
      return no(`This place needs ${prep} night${prep === 1 ? '' : 's'} between stays`);
    }
    // per-night prices: a custom price for the date, else the weekend price (Friday and Saturday nights), else the base
    const custom = new Map<string, number>();
    if (c.prices) {
      const rows = await this.db(tx, c.prices.delegate).findMany({ where: { [c.prices.resourceFk]: id, [c.prices.date]: { gte: checkIn, lt: checkOut } } });
      for (const p of rows) if (p[c.prices.price] != null) custom.set(iso(p[c.prices.date]), num(p[c.prices.price]));
    }
    const base = num(row[r.price]);
    const weekend = r.weekendPrice && row[r.weekendPrice] != null ? num(row[r.weekendPrice]) : base;
    const nightly: StayQuote['nightly'] = [];
    for (let i = 0; i < nights; i++) {
      const d = new Date(checkIn.getTime() + i * DAY);
      const day = d.getUTCDay();
      const price = custom.get(iso(d)) ?? (day === 5 || day === 6 ? weekend : base);
      nightly.push({ date: iso(d), priceCents: price });
    }
    const subtotal = nightly.reduce((s, n) => s + n.priceCents, 0);
    const monthly = r.monthlyDiscount ? num(row[r.monthlyDiscount]) : 0;
    const weekly = r.weeklyDiscount ? num(row[r.weeklyDiscount]) : 0;
    const kind: StayQuote['discountKind'] = nights >= 28 && monthly > 0 ? 'monthly' : nights >= 7 && weekly > 0 ? 'weekly' : null;
    const pct = kind === 'monthly' ? monthly : kind === 'weekly' ? weekly : 0;
    const discount = Math.round((subtotal * pct) / 100);
    const cleaning = r.cleaningFee ? num(row[r.cleaningFee]) : 0;
    const included = r.guestsIncluded ? num(row[r.guestsIncluded], 1) : guests;
    const extra = r.extraGuestFee ? Math.max(0, guests - included) * num(row[r.extraGuestFee]) * nights : 0;
    const stay = subtotal - discount + cleaning + extra;
    const guestFee = Math.round((stay * c.fees.guestBps()) / 10_000);
    const tax = Math.round((stay * c.fees.taxBps()) / 10_000);
    const hostFee = Math.round((stay * c.fees.hostBps()) / 10_000);
    return {
      ok: true,
      nights,
      checkIn: iso(checkIn),
      checkOut: iso(checkOut),
      guests,
      nightly,
      nightlyCents: Math.round(subtotal / nights),
      subtotalCents: subtotal,
      discountCents: discount,
      discountKind: kind,
      discountPct: pct,
      cleaningCents: cleaning,
      extraGuestCents: extra,
      baseCents: stay,
      guestFeeCents: guestFee,
      taxCents: tax,
      totalCents: stay + guestFee + tax,
      hostFeeCents: hostFee,
      payoutCents: stay - hostFee,
      instant: r.instant ? !!row[r.instant] : false,
    };
  }

  /** `stay.quote` in a procedure: the quote, or a 409 with the reason. */
  async quoteOrFail(tx: Tx, a: { listing: unknown; checkIn: unknown; checkOut: unknown; guests?: unknown; exclude?: string | null }): Promise<StayQuote> {
    const q = await this.quote(tx, a);
    if (!q.ok) this.rt.fail(409, q.problem ?? 'Those dates are not available');
    return q;
  }

  // ── holds ─────────────────────────────────────────────────────────────────────

  /** Hold every night of a stay for a booking. A night someone else holds fails the whole call (409). */
  async hold(tx: Tx, a: { listing: unknown; checkIn: unknown; checkOut: unknown; booking: unknown }): Promise<number> {
    const c = this.cfg;
    const checkIn = toDay(a.checkIn);
    const checkOut = toDay(a.checkOut);
    if (!checkIn || !checkOut || checkOut <= checkIn) this.rt.fail(400, 'A stay needs a check-in before its check-out');
    const data: Record<string, unknown>[] = [];
    for (let t = checkIn!.getTime(); t < checkOut!.getTime(); t += DAY) {
      data.push({ [c.holds.resourceFk]: String(a.listing), [c.holds.date]: new Date(t), [c.holds.kind]: 'NIGHT', [c.holds.bookingFk]: String(a.booking) });
    }
    try {
      await this.db(tx, c.holds.delegate).createMany({ data });
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') throw new ConflictException({ message: 'Those dates were just booked by someone else', statusCode: 409 });
      throw err;
    }
    return data.length;
  }

  /** Give a booking's nights back (cancelled, declined, expired, or moved by an alteration). */
  async release(tx: Tx, a: { booking: unknown }): Promise<number> {
    const c = this.cfg;
    const res = await this.db(tx, c.holds.delegate).deleteMany({ where: { [c.holds.bookingFk]: String(a.booking), [c.holds.kind]: 'NIGHT' } });
    return res.count;
  }

  /** Block nights (the host's own use): booked nights in the range are a 409; nights already blocked stay blocked. */
  async block(tx: Tx, a: { listing: unknown; from: unknown; to: unknown }): Promise<number> {
    const c = this.cfg;
    const { from, to } = this.range(a.from, a.to);
    const held = await this.db(tx, c.holds.delegate).findMany({ where: { [c.holds.resourceFk]: String(a.listing), [c.holds.date]: { gte: from, lt: to } } });
    if (held.some((h: any) => h[c.holds.kind] === 'NIGHT')) this.rt.fail(409, 'Some of those nights are booked — they can’t be blocked');
    const taken = new Set(held.map((h: any) => iso(h[c.holds.date])));
    const data: Record<string, unknown>[] = [];
    for (let t = from.getTime(); t < to.getTime(); t += DAY) {
      if (!taken.has(iso(new Date(t)))) data.push({ [c.holds.resourceFk]: String(a.listing), [c.holds.date]: new Date(t), [c.holds.kind]: 'BLOCKED' });
    }
    if (data.length) await this.db(tx, c.holds.delegate).createMany({ data });
    return data.length;
  }

  /** Open blocked nights again (booked nights are untouched). */
  async unblock(tx: Tx, a: { listing: unknown; from: unknown; to: unknown }): Promise<number> {
    const c = this.cfg;
    const { from, to } = this.range(a.from, a.to);
    const res = await this.db(tx, c.holds.delegate).deleteMany({
      where: { [c.holds.resourceFk]: String(a.listing), [c.holds.kind]: 'BLOCKED', [c.holds.date]: { gte: from, lt: to } },
    });
    return res.count;
  }

  /** Set a custom nightly price on a range of dates; null clears it back to the listing's price. */
  async price(tx: Tx, a: { listing: unknown; from: unknown; to: unknown; price: unknown }): Promise<number> {
    const c = this.cfg;
    if (!c.prices) this.rt.fail(400, 'This app has no custom nightly prices');
    const p = c.prices!;
    const { from, to } = this.range(a.from, a.to);
    await this.db(tx, p.delegate).deleteMany({ where: { [p.resourceFk]: String(a.listing), [p.date]: { gte: from, lt: to } } });
    if (a.price === null || a.price === undefined || a.price === '') return 0;
    const cents = num(a.price);
    if (cents < 0) this.rt.fail(400, 'A price can’t be negative');
    const data: Record<string, unknown>[] = [];
    for (let t = from.getTime(); t < to.getTime(); t += DAY) data.push({ [p.resourceFk]: String(a.listing), [p.date]: new Date(t), [p.price]: cents });
    await this.db(tx, p.delegate).createMany({ data });
    return data.length;
  }

  /** `from` (inclusive) … `to` (exclusive), as days; a one-day range when `to` is missing or not after `from`. */
  private range(fromV: unknown, toV: unknown): { from: Date; to: Date } {
    const from = toDay(fromV);
    if (!from) throw new BadRequestException({ message: 'Choose the first night', statusCode: 400 });
    const to = toDay(toV);
    const end = to && to > from ? to : new Date(from.getTime() + DAY);
    if ((end.getTime() - from.getTime()) / DAY > 366) throw new BadRequestException({ message: 'Choose at most a year at a time', statusCode: 400 });
    return { from, to: end };
  }

  // ── reads for the UI ──────────────────────────────────────────────────────────

  /** Public availability: each day's price and whether its night is free, plus the resource's stay rules. */
  async availability(q: Record<string, string | undefined>) {
    const c = this.cfg;
    const r = c.resource;
    const id = q.listing;
    if (!id) throw new BadRequestException({ message: 'listing is required', statusCode: 400 });
    const meta = this.registry.entity(r.entity);
    const row = await this.db(this.prisma, r.delegate).findFirst({ where: { AND: [{ id }, meta.public?.where ?? {}] } });
    if (!row) throw new NotFoundException({ message: `${r.entity} not found`, statusCode: 404 });
    return this.days(id, row, q.from, q.to, false);
  }

  /** The host's calendar: like availability, with what holds each night (a booking, a block). Scoped like the resource. */
  async calendar(actor: Actor, q: Record<string, string | undefined>) {
    const c = this.cfg;
    const id = q.listing;
    if (!id) throw new BadRequestException({ message: 'listing is required', statusCode: 400 });
    const meta = this.registry.entity(c.resource.entity);
    const row = await this.db(this.prisma, c.resource.delegate).findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ message: `${c.resource.entity} not found`, statusCode: 404 });
    await this.scope.assertCanSee(this.prisma as unknown as Tx, meta, row, actor);
    return this.days(id, row, q.from, q.to, true);
  }

  private async days(id: string, row: any, fromQ: string | undefined, toQ: string | undefined, detail: boolean) {
    const c = this.cfg;
    const r = c.resource;
    const today = this.today();
    const from = toDay(fromQ) ?? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    let to = toDay(toQ) ?? new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 1));
    if ((to.getTime() - from.getTime()) / DAY > 400) to = new Date(from.getTime() + 400 * DAY);
    const holds = await this.db(this.prisma, c.holds.delegate).findMany({ where: { [c.holds.resourceFk]: id, [c.holds.date]: { gte: from, lt: to } } });
    const byDay = new Map<string, any>(holds.map((h: any) => [iso(h[c.holds.date]), h]));
    const custom = new Map<string, number>();
    if (c.prices) {
      const rows = await this.db(this.prisma, c.prices.delegate).findMany({ where: { [c.prices.resourceFk]: id, [c.prices.date]: { gte: from, lt: to } } });
      for (const p of rows) if (p[c.prices.price] != null) custom.set(iso(p[c.prices.date]), num(p[c.prices.price]));
    }
    const base = num(row[r.price]);
    const weekend = r.weekendPrice && row[r.weekendPrice] != null ? num(row[r.weekendPrice]) : base;
    const notice = r.advanceDays ? num(row[r.advanceDays]) : 0;
    const months = r.windowMonths ? num(row[r.windowMonths]) : 0;
    const last = months > 0 ? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + months, today.getUTCDate())) : null;
    const bookingIds: string[] = detail ? [...new Set<string>(holds.map((h: any) => h[c.holds.bookingFk]).filter(Boolean))] : [];
    const days: Record<string, unknown>[] = [];
    for (let t = from.getTime(); t < to.getTime(); t += DAY) {
      const d = new Date(t);
      const key = iso(d);
      const h = byDay.get(key);
      const ahead = Math.round((t - today.getTime()) / DAY);
      const closed = ahead < notice || (!!last && t >= last.getTime());
      const day: Record<string, unknown> = {
        date: key,
        priceCents: custom.get(key) ?? (d.getUTCDay() === 5 || d.getUTCDay() === 6 ? weekend : base),
        custom: custom.has(key),
        available: !h && !closed,
        past: ahead < 0,
      };
      if (detail) {
        day.hold = h ? h[c.holds.kind] : null;
        day.booking = h?.[c.holds.bookingFk] ?? null;
      }
      days.push(day);
    }
    return {
      listing: id,
      from: iso(from),
      to: iso(to),
      today: iso(today),
      minNights: r.minNights ? num(row[r.minNights], 1) : 1,
      maxNights: r.maxNights && row[r.maxNights] != null ? num(row[r.maxNights]) : null,
      maxGuests: r.maxGuests ? num(row[r.maxGuests]) : null,
      instant: r.instant ? !!row[r.instant] : false,
      ...(detail ? { bookings: await this.bookingRuns(bookingIds) } : {}),
      days,
    };
  }

  /** Each booking on the owner's calendar: its whole run of nights (it may start or end off screen) and its label. */
  private async bookingRuns(ids: string[]) {
    if (!ids.length) return [];
    const c = this.cfg;
    const nights = await this.db(this.prisma, c.holds.delegate).findMany({ where: { [c.holds.bookingFk]: { in: ids } }, select: { [c.holds.date]: true, [c.holds.bookingFk]: true } });
    const span = new Map<string, { first: number; last: number }>();
    for (const n of nights) {
      const id = String(n[c.holds.bookingFk]);
      const t = (toDay(n[c.holds.date]) ?? new Date(0)).getTime();
      const s = span.get(id);
      span.set(id, s ? { first: Math.min(s.first, t), last: Math.max(s.last, t) } : { first: t, last: t });
    }
    const b = c.holds.booking;
    const select: Record<string, true> = { id: true };
    if (b?.label) select[b.label] = true;
    if (b?.image) select[b.image] = true;
    const rows: any[] = b ? await this.db(this.prisma, b.delegate).findMany({ where: { id: { in: ids } }, select }) : [];
    const byId = new Map(rows.map((r) => [String(r.id), r]));
    return ids.flatMap((id) => {
      const s = span.get(id);
      if (!s) return [];
      const r = byId.get(id);
      return [
        {
          id,
          from: iso(new Date(s.first)),
          to: iso(new Date(s.last + DAY)),
          label: b?.label && r?.[b.label] ? String(r[b.label]) : null,
          image: b?.image && r?.[b.image] ? String(r[b.image]) : null,
        },
      ];
    });
  }

  /** The public search filter for the resource: free on every night of [checkIn, checkOut), the stay length, the party. */
  searchWhere(q: Record<string, string | undefined>): Record<string, unknown>[] {
    const c = this.registry.stay;
    if (!c) return [];
    const r = c.resource;
    const and: Record<string, unknown>[] = [];
    const guests = q.guests && /^\d+$/.test(q.guests) ? Number(q.guests) : 0;
    if (guests > 0 && r.maxGuests) and.push({ [r.maxGuests]: { gte: guests } });
    const checkIn = toDay(q.checkIn);
    const checkOut = toDay(q.checkOut);
    if (q.checkIn && !checkIn) throw new BadRequestException({ message: 'checkIn must be a date', statusCode: 400 });
    if (q.checkOut && !checkOut) throw new BadRequestException({ message: 'checkOut must be a date', statusCode: 400 });
    if (checkIn && checkOut && checkOut > checkIn) {
      const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / DAY);
      and.push({ [r.holdsList]: { none: { [c.holds.date]: { gte: checkIn, lt: checkOut } } } });
      if (r.minNights) and.push({ [r.minNights]: { lte: nights } });
      if (r.maxNights) and.push({ OR: [{ [r.maxNights]: null }, { [r.maxNights]: { gte: nights } }] });
      const ahead = Math.round((checkIn.getTime() - this.today().getTime()) / DAY);
      if (r.advanceDays) and.push({ [r.advanceDays]: { lte: Math.max(ahead, 0) } });
    }
    return and;
  }
}
