import { createHash } from 'node:crypto';
import { BadRequestException, HttpException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Clock } from './clock';
import { ReadsService, type ReadQuery, type ReadRow } from './reads';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import { SYSTEM_ACTOR, type Actor, type Tx } from './types';
import { WorkflowEngine } from './workflow';

/** The capability's mapping onto an app's own entities (generated from `kind: "dispatch"`). */
export interface DispatchConfig {
  request: {
    entity: string;
    delegate: string;
    workflow: string;
    tierFk?: string;
    pickup: [string, string];
    dropoff: [string, string];
    providerFk: string;
    searching: string;
    since: string;
    noneFound: string;
    onboard: string[];
  };
  provider: {
    entity: string;
    delegate: string;
    workflow: string;
    userFk: string;
    tierFk?: string;
    lat: string;
    lng: string;
    seenAt: string;
    heading?: string;
    slotFk: string;
    states: string[];
    label: string[];
    simulated?: string;
  };
  offer: {
    entity: string;
    delegate: string;
    workflow: string;
    requestRelation: string;
    providerRelation: string;
    requestFk: string;
    providerFk: string;
    expiresAt: string;
    pending: string;
    expire: string;
    copy: Record<string, string>;
  };
  tier: { entity: string; delegate: string; base: string; perKm: string; perMin: string; minimum: string; active?: string };
  match: { batch: number; offerMs: number; radiusMinM: number; radiusMaxM: number; widenEveryMs: number; staleMs: number; giveUpMs: number };
  travel: { roadFactorPct: number; speedKph: number };
  simulate?: { accept: string; arrive: string; start: string; complete: string; workflow: string };
  providerRoles: string[];
  requesterRoles: string[];
  detailRoles: string[];
}

/** Places are stored as whole numbers: degrees × 1,000,000. */
const SCALE = 1_000_000;
const EARTH_M = 6_371_000;
const TICK_MS = 2_000;
/** How far a simulated car moves in one tick, so a demo ride takes under a minute. */
const SIM_STEP_M = 250;
const SIM_NEAR_M = 60;
/** A simulated provider who shares an offer with a real person waits until this close to its end. */
const SIM_LETS_PEOPLE_ANSWER_MS = 4_000;

const rad = (d: number) => (d * Math.PI) / 180;

/** Metres along the great circle between two points in degrees. */
export function metresBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearing(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const y = Math.sin(rad(bLng - aLng)) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLng - aLng));
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

export interface TripQuote {
  fareCents: number;
  distanceM: number;
  durationS: number;
}

/**
 * On-demand dispatch. A request waits in its "searching" state; each tick offers it to the nearest free provider for a
 * few seconds at a time, widening the search as time passes, until someone accepts or the time runs out. It holds nothing
 * in memory, so a restart simply carries on. Offers are ordinary rows with their own state machine: accepting one is a
 * normal transition, and the compare-and-set on state decides the winner if two arrive at once.
 */
@Injectable()
export class DispatchEngine implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Dispatch');
  private handle?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private engine: WorkflowEngine,
    private clock: Clock,
    private scope: ScopeService,
    private rt: Runtime,
    private reads: ReadsService,
  ) {
    // compiled `dispatch` steps reach the engine through the runtime they already hold
    rt.dispatch = this;
    void this.reads;
  }

  private get cfg(): DispatchConfig | undefined {
    return this.registry.dispatch;
  }

  onApplicationBootstrap(): void {
    const c = this.cfg;
    if (!c) return;
    this.registry.reads.set('dispatch.quote', {
      public: true,
      roles: [],
      required: ['pickupLat', 'pickupLng', 'dropoffLat', 'dropoffLng'],
      run: (q) => this.quoteRows(q),
    });
    this.registry.reads.set('dispatch.nearby', {
      public: false,
      roles: c.requesterRoles,
      required: [],
      run: () => this.nearbyRows(),
    });
    this.registry.reads.set('dispatch.track', {
      public: false,
      roles: c.detailRoles,
      required: ['request'],
      run: (q, actor) => this.trackRows(q, actor!),
    });
    if (process.env.APP_TIMERS === 'off') return;
    this.handle = setInterval(() => {
      this.tick().catch((err) => this.log.error(err));
    }, TICK_MS);
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  now(): Date {
    return this.clock.now();
  }

  private db(tx: Tx | PrismaService, delegate: string) {
    return (tx as any)[delegate];
  }

  // ── what a trip costs ─────────────────────────────────────────────────────────

  /** Road distance is estimated: the straight line times a factor. Time follows from an average speed. */
  private trip(pickup: [number, number], dropoff: [number, number]): { distanceM: number; durationS: number } {
    const c = this.cfg!;
    const straight = metresBetween(pickup[0] / SCALE, pickup[1] / SCALE, dropoff[0] / SCALE, dropoff[1] / SCALE);
    const distanceM = Math.round((straight * c.travel.roadFactorPct) / 100);
    return { distanceM, durationS: Math.round((distanceM / 1000 / c.travel.speedKph) * 3600) };
  }

  private fare(tier: any, distanceM: number, durationS: number): number {
    const c = this.cfg!.tier;
    const meters = Math.round((distanceM * Number(tier[c.perKm])) / 1000);
    const seconds = Math.round((durationS * Number(tier[c.perMin])) / 60);
    return Math.max(Number(tier[c.minimum]), Number(tier[c.base]) + meters + seconds);
  }

  private points(a: { pickupLat: unknown; pickupLng: unknown; dropoffLat: unknown; dropoffLng: unknown }): { pickup: [number, number]; dropoff: [number, number] } {
    const n = [a.pickupLat, a.pickupLng, a.dropoffLat, a.dropoffLng].map(Number);
    if (n.some((x) => !Number.isFinite(x)) || Math.abs(n[0]) > 90 * SCALE || Math.abs(n[2]) > 90 * SCALE || Math.abs(n[1]) > 180 * SCALE || Math.abs(n[3]) > 180 * SCALE) {
      throw new BadRequestException({ message: 'Choose a pickup and a drop-off on the map', statusCode: 400 });
    }
    return { pickup: [n[0], n[1]], dropoff: [n[2], n[3]] };
  }

  /** `dispatch.quote` in a procedure: the price of a trip, never trusted from the browser. */
  async quoteOrFail(tx: Tx, a: { tier: unknown; pickupLat: unknown; pickupLng: unknown; dropoffLat: unknown; dropoffLng: unknown }): Promise<TripQuote> {
    const c = this.cfg!;
    const id = typeof a.tier === 'object' && a.tier ? String((a.tier as { id?: unknown }).id ?? '') : String(a.tier ?? '');
    const tier = id ? await this.db(tx, c.tier.delegate).findUnique({ where: { id } }) : null;
    if (!tier || (c.tier.active && !tier[c.tier.active])) this.rt.fail(409, 'That option is not available');
    const { pickup, dropoff } = this.points(a);
    const { distanceM, durationS } = this.trip(pickup, dropoff);
    return { fareCents: this.fare(tier, distanceM, durationS), distanceM, durationS };
  }

  /** Who could take a job right now, nearest first. */
  private async free(asOf: Date, point: [number, number], radiusM: number, tierId?: string | null, exclude: string[] = []): Promise<{ row: any; metres: number }[]> {
    const c = this.cfg!.provider;
    const degrees = radiusM / 111_000;
    const lat = point[0] / SCALE;
    const lngDegrees = degrees / Math.max(0.05, Math.cos(rad(lat)));
    const rows: any[] = await this.db(this.prisma, c.delegate).findMany({
      where: {
        state: { in: c.states },
        [c.slotFk]: null,
        [c.seenAt]: { gte: new Date(asOf.getTime() - this.cfg!.match.staleMs) },
        [c.lat]: { gte: Math.round((lat - degrees) * SCALE), lte: Math.round((lat + degrees) * SCALE) },
        [c.lng]: { gte: Math.round((point[1] / SCALE - lngDegrees) * SCALE), lte: Math.round((point[1] / SCALE + lngDegrees) * SCALE) },
        ...(tierId && c.tierFk ? { [c.tierFk]: tierId } : {}),
        ...(exclude.length ? { id: { notIn: exclude } } : {}),
      },
      take: 200,
    });
    return rows
      .map((row) => ({ row, metres: metresBetween(lat, point[1] / SCALE, row[c.lat] / SCALE, row[c.lng] / SCALE) }))
      .filter((x) => x.metres <= radiusM)
      .sort((a, b) => a.metres - b.metres);
  }

  private async quoteRows(q: ReadQuery): Promise<ReadRow[]> {
    const c = this.cfg!;
    const { pickup, dropoff } = this.points({ pickupLat: q.pickupLat, pickupLng: q.pickupLng, dropoffLat: q.dropoffLat, dropoffLng: q.dropoffLng });
    const { distanceM, durationS } = this.trip(pickup, dropoff);
    const tiers: any[] = await this.db(this.prisma, c.tier.delegate).findMany({ where: c.tier.active ? { [c.tier.active]: true } : {}, orderBy: { [c.tier.minimum]: 'asc' } });
    const asOf = this.clock.now();
    return Promise.all(
      tiers.map(async (t) => {
        const near = await this.free(asOf, pickup, c.match.radiusMaxM, t.id);
        const etaS = near[0] ? Math.round((((near[0].metres * c.travel.roadFactorPct) / 100 / 1000) / c.travel.speedKph) * 3600) : null;
        return { ...t, id: String(t.id), fareCents: this.fare(t, distanceM, durationS), distanceM, durationS, km: Math.round(distanceM / 100) / 10, minutes: Math.max(1, Math.round(durationS / 60)), etaS, etaMin: etaS === null ? null : Math.max(1, Math.ceil(etaS / 60)) };
      }),
    );
  }

  /** The free providers on the map, without saying who they are. */
  private async nearbyRows(): Promise<ReadRow[]> {
    const c = this.cfg!;
    const p = c.provider;
    const asOf = this.clock.now();
    const rows: any[] = await this.db(this.prisma, p.delegate).findMany({
      where: { state: { in: p.states }, [p.slotFk]: null, [p.seenAt]: { gte: new Date(asOf.getTime() - c.match.staleMs) }, [p.lat]: { not: null } },
      take: 60,
    });
    return rows.map((r) => ({ id: createHash('sha1').update(String(r.id)).digest('hex').slice(0, 10), kind: 'provider', lat: r[p.lat] / SCALE, lng: r[p.lng] / SCALE, heading: p.heading ? r[p.heading] : null }));
  }

  // ── where things are ──────────────────────────────────────────────────────────

  /** A provider's own browser says where they are. One small write: no history and no rules, because it arrives every few seconds. */
  async position(actor: Actor, body: { lat?: unknown; lng?: unknown; heading?: unknown } | undefined): Promise<{ ok: true }> {
    const c = this.cfg;
    if (!c) throw new NotFoundException({ message: 'Not available', statusCode: 404 });
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException({ message: 'That is not a place', statusCode: 400 });
    const p = c.provider;
    const heading = Number(body?.heading);
    await this.db(this.prisma, p.delegate).updateMany({
      where: { [p.userFk]: actor.id },
      data: { [p.lat]: Math.round(lat * SCALE), [p.lng]: Math.round(lng * SCALE), [p.seenAt]: this.clock.now(), ...(p.heading && Number.isFinite(heading) ? { [p.heading]: Math.round(heading) } : {}) },
    });
    return { ok: true };
  }

  /** The points of one request, for the two people on it (and the office): pick-up, drop-off and the provider's position. */
  private async trackRows(q: ReadQuery, actor: Actor): Promise<ReadRow[]> {
    const c = this.cfg!;
    const meta = this.registry.entity(c.request.entity);
    const row = await this.db(this.prisma, c.request.delegate).findUnique({ where: { id: String(q.request) } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    await this.scope.assertCanSee(this.prisma as unknown as Tx, meta, row, actor);
    const rows: ReadRow[] = [
      { id: 'pickup', kind: 'pickup', lat: row[c.request.pickup[0]] / SCALE, lng: row[c.request.pickup[1]] / SCALE, heading: null, ageS: null, etaS: null, etaMin: null, label: 'Pick-up' },
      { id: 'dropoff', kind: 'dropoff', lat: row[c.request.dropoff[0]] / SCALE, lng: row[c.request.dropoff[1]] / SCALE, heading: null, ageS: null, etaS: null, etaMin: null, label: 'Drop-off' },
    ];
    const providerId = row[c.request.providerFk];
    if (!providerId) return rows;
    const p = c.provider;
    const who = await this.db(this.prisma, p.delegate).findUnique({ where: { id: providerId } });
    if (!who || who[p.lat] === null || who[p.lat] === undefined) return rows;
    const target = c.request.onboard.includes(row.state) ? c.request.dropoff : c.request.pickup;
    const metres = metresBetween(who[p.lat] / SCALE, who[p.lng] / SCALE, row[target[0]] / SCALE, row[target[1]] / SCALE);
    const seen = who[p.seenAt] ? new Date(who[p.seenAt]).getTime() : undefined;
    const eta = Math.round((((metres * c.travel.roadFactorPct) / 100 / 1000) / c.travel.speedKph) * 3600);
    rows.push({
      id: 'provider',
      kind: 'provider',
      lat: who[p.lat] / SCALE,
      lng: who[p.lng] / SCALE,
      heading: p.heading ? who[p.heading] : null,
      ageS: seen === undefined ? null : Math.max(0, Math.round((this.clock.now().getTime() - seen) / 1000)),
      etaS: eta,
      etaMin: Math.max(1, Math.ceil(eta / 60)),
      label: p.label.map((f) => who[f]).filter(Boolean).join(' '),
    });
    return rows;
  }

  // ── matching ──────────────────────────────────────────────────────────────────

  private async transition(workflow: string, id: string, action: string, via: string, actor: Actor = SYSTEM_ACTOR): Promise<void> {
    const wf = this.registry.workflows.get(workflow)!;
    try {
      await withTxRetry(() => this.prisma.$transaction((tx) => this.engine.applyInTx(tx, wf, id, action, actor, { depth: 0, via, cause: `${workflow}.${action}:${id}` }), TX_OPTS));
    } catch (err) {
      // it moved on meanwhile, or its own rules refuse: the next tick looks again
      if (!(err instanceof HttpException)) this.log.error(`${workflow}.${action} on ${id}: ${(err as Error).message}`);
    }
  }

  private radiusAt(elapsedMs: number): number {
    const m = this.cfg!.match;
    return Math.min(m.radiusMaxM, m.radiusMinM * 2 ** Math.floor(elapsedMs / m.widenEveryMs));
  }

  /** One pass: close what's finished, then give each waiting request to the next nearest person. */
  async tick(asOf: Date = this.clock.now()): Promise<{ offered: number; expired: number; gaveUp: number; moved: number }> {
    const stats = { offered: 0, expired: 0, gaveUp: 0, moved: 0 };
    const c = this.cfg;
    if (!c || this.running) return stats;
    this.running = true;
    try {
      const o = c.offer;
      const finished: { id: string }[] = await this.db(this.prisma, o.delegate).findMany({
        where: { state: o.pending, OR: [{ [o.expiresAt]: { lte: asOf } }, { [o.requestRelation]: { state: { not: c.request.searching } } }] },
        select: { id: true },
        take: 200,
      });
      for (const { id } of finished) {
        await this.transition(o.workflow, id, o.expire, 'timer:dispatch');
        stats.expired++;
      }
      const waiting: any[] = await this.db(this.prisma, c.request.delegate).findMany({ where: { state: c.request.searching }, orderBy: { [c.request.since]: 'asc' }, take: 200 });
      // someone deciding on one offer isn't asked about another
      const open: any[] = await this.db(this.prisma, o.delegate).findMany({ where: { state: o.pending, [o.expiresAt]: { gt: asOf } }, select: { [o.providerFk]: true } });
      const deciding = new Set<string>(open.map((x) => x[o.providerFk]));
      for (const r of waiting) {
        const stillAsking = await this.db(this.prisma, o.delegate).count({ where: { [o.requestFk]: r.id, state: o.pending, [o.expiresAt]: { gt: asOf } } });
        if (stillAsking) continue;
        const elapsed = asOf.getTime() - new Date(r[c.request.since]).getTime();
        if (elapsed >= c.match.giveUpMs) {
          await this.transition(c.request.workflow, r.id, c.request.noneFound, 'timer:dispatch');
          stats.gaveUp++;
          continue;
        }
        const asked: any[] = await this.db(this.prisma, o.delegate).findMany({ where: { [o.requestFk]: r.id }, select: { [o.providerFk]: true } });
        const point: [number, number] = [r[c.request.pickup[0]], r[c.request.pickup[1]]];
        const near = await this.free(asOf, point, this.radiusAt(elapsed), c.request.tierFk ? r[c.request.tierFk] : undefined, [...asked.map((a) => a[o.providerFk]), ...deciding]);
        const copied = Object.fromEntries(Object.entries(o.copy).map(([to, from]) => [to, r[from]]));
        for (const { row } of near.slice(0, c.match.batch)) {
          try {
            await withTxRetry(() =>
              this.prisma.$transaction(async (tx) => {
                // the offer's own rules run through the write gateway (S1); provider positions below stay raw writes on purpose
                await this.rt.write.create(tx, { actor: SYSTEM_ACTOR, depth: 0, cause: `dispatch:${r.id}` }, o.entity, () =>
                  this.db(tx, o.delegate).create({
                    data: { [o.requestFk]: r.id, [o.providerFk]: row.id, [o.expiresAt]: new Date(asOf.getTime() + c.match.offerMs), ...copied, createdAt: asOf },
                  }),
                );
              }, TX_OPTS),
            );
            deciding.add(row.id);
            stats.offered++;
          } catch (err) {
            // the same provider was just offered this by another instance
            if ((err as { code?: string })?.code !== 'P2002') this.log.error(`offering ${r.id}: ${(err as Error).message}`);
          }
        }
      }
      if (c.simulate && process.env.APP_DISPATCH_SIM === 'on') stats.moved = await this.simulate(asOf);
    } finally {
      this.running = false;
    }
    return stats;
  }

  // ── the demo's simulated drivers ──────────────────────────────────────────────

  /** Demo only: simulated providers answer their offers and drive the job, so one person can watch a whole trip. */
  private async simulate(asOf: Date): Promise<number> {
    const c = this.cfg!;
    const s = c.simulate!;
    const p = c.provider;
    const o = c.offer;
    if (!p.simulated) return 0;
    let moved = 0;
    await this.db(this.prisma, p.delegate).updateMany({ where: { [p.simulated]: true, state: { in: p.states } }, data: { [p.seenAt]: asOf } });
    const offers: any[] = await this.db(this.prisma, o.delegate).findMany({ where: { state: o.pending, [o.expiresAt]: { gt: asOf }, [o.providerRelation]: { [p.simulated]: true } }, take: 50 });
    for (const offer of offers) {
      // a real person offered the same job answers first: a demo's driver shouldn't lose every ride to a robot
      const person = await this.db(this.prisma, o.delegate).count({ where: { [o.requestFk]: offer[o.requestFk], state: o.pending, [o.expiresAt]: { gt: asOf }, [o.providerRelation]: { [p.simulated]: false } } });
      if (person && new Date(offer[o.expiresAt]).getTime() - asOf.getTime() > SIM_LETS_PEOPLE_ANSWER_MS) continue;
      await this.transition(o.workflow, offer.id, s.accept, 'simulator');
    }
    const riders: any[] = await this.db(this.prisma, p.delegate).findMany({ where: { [p.simulated]: true, [p.slotFk]: { not: null } }, take: 50 });
    for (const driver of riders) {
      const ride = await this.db(this.prisma, c.request.delegate).findUnique({ where: { id: driver[p.slotFk] } });
      if (!ride) continue;
      const onboard = c.request.onboard.includes(ride.state);
      const target = onboard ? c.request.dropoff : c.request.pickup;
      const flat = driver[p.lat] / SCALE;
      const flng = driver[p.lng] / SCALE;
      const tlat = ride[target[0]] / SCALE;
      const tlng = ride[target[1]] / SCALE;
      const metres = metresBetween(flat, flng, tlat, tlng);
      if (metres <= SIM_NEAR_M) {
        const flow = this.registry.workflows.get(c.request.workflow)!;
        const next = onboard ? s.complete : flow.transitions.find((t) => t.action === s.arrive)?.from.includes(ride.state) ? s.arrive : s.start;
        await this.transition(c.request.workflow, ride.id, next, 'simulator');
        continue;
      }
      const f = Math.min(1, SIM_STEP_M / metres);
      await this.db(this.prisma, p.delegate).update({
        where: { id: driver.id },
        data: { [p.lat]: Math.round((flat + (tlat - flat) * f) * SCALE), [p.lng]: Math.round((flng + (tlng - flng) * f) * SCALE), [p.seenAt]: asOf, ...(p.heading ? { [p.heading]: bearing(flat, flng, tlat, tlng) } : {}) },
      });
      moved++;
    }
    return moved;
  }
}
