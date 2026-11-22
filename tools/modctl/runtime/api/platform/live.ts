/**
 * The live channel: one server-sent event stream per signed-in tab (`GET /apis/v1/live`), fed by an in-memory bus.
 *
 * Events are hints, never the truth: a page that hears `record.changed` re-reads what it shows through the normal,
 * access-checked API, and one that loses the stream falls back to polling. Nothing secret rides on an event that the
 * person could not read anyway: chat and call frames go to members only, `record.changed` carries an entity name and
 * goes to the roles that may list it.
 *
 * One process: the bus, the replay buffer and the connections live in this API's memory. Running several API
 * processes needs a pub/sub adapter behind `LiveBus`; a restart is visible to clients as a `resync`.
 */
import { Controller, Get, Injectable, OnModuleDestroy, Query, Req, Res } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AppRegistry } from './registry';
import { afterCommit } from './tx';
import { ACCESS_COOKIE } from '../auth/auth.cookies';

export interface LiveEvent {
  type: string;
  topic: string;
  data?: unknown;
  /** Not kept for replay (typing, call signals): stale ones would do harm. */
  ephemeral?: boolean;
}

interface Frame {
  id: string;
  seq: number;
  userId: string;
  connId?: string;
  at: number;
  ev: LiveEvent;
}

interface Conn {
  connId: string;
  userId: string;
  role: string;
  res: Response;
  timers: NodeJS.Timeout[];
  touchedAt: Map<string, number>;
  closed: boolean;
}

const RING_MAX = 1000;
const RING_MS = 120_000;
const PER_USER = 8;
const PING_MS = 15_000;
const TOUCH_MS = 500;

@Injectable()
export class LiveBus implements OnModuleDestroy {
  /** A new id per process start: a client holding another's event id was talking to a process that is gone. */
  readonly boot = randomUUID().slice(0, 8);
  private seq = 0;
  private readonly conns = new Map<string, Set<Conn>>();
  private readonly byId = new Map<string, Conn>();
  private ring: Frame[] = [];
  private readonly closers = new Map<string, (() => void)[]>();
  private readonly pendingTouch = new Map<string, NodeJS.Timeout>();

  constructor(private registry: AppRegistry) {}

  /** How many tabs this person has open on the channel. */
  connected(userId: string): number {
    return this.conns.get(userId)?.size ?? 0;
  }

  isOpen(connId: string): boolean {
    return this.byId.has(connId);
  }

  ownerOf(connId: string): string | undefined {
    return this.byId.get(connId)?.userId;
  }

  toUsers(userIds: Iterable<string | null | undefined>, ev: LiveEvent): void {
    for (const id of new Set(userIds)) if (id && id !== 'system') this.deliver(id, undefined, ev);
  }

  toConn(connId: string, ev: LiveEvent): boolean {
    const c = this.byId.get(connId);
    if (!c) return false;
    this.deliver(c.userId, connId, ev);
    return true;
  }

  /**
   * An entity's rows changed: tell the roles that may list it, at most once per half second per tab, and only once the
   * write has committed. The event names the entity, never a row.
   */
  touched(entity: string): void {
    afterCommit(() => {
      if (this.pendingTouch.has(entity)) return;
      this.pendingTouch.set(entity, setTimeout(() => {
        this.pendingTouch.delete(entity);
        const roles = this.registry.entities.get(entity)?.access.list ?? [];
        const now = Date.now();
        for (const set of this.conns.values()) {
          for (const c of set) {
            if (!roles.includes(c.role)) continue;
            if (now - (c.touchedAt.get(entity) ?? 0) < TOUCH_MS) continue;
            c.touchedAt.set(entity, now);
            this.write(c, { id: `${this.boot}.${this.seq}`, seq: this.seq, userId: c.userId, at: now, ev: { type: 'record.changed', topic: `entity:${entity}`, data: { entity }, ephemeral: true } });
          }
        }
      }, 60));
    });
  }

  /** Runs when that tab's stream closes (a call leaves after a grace period). */
  onClose(connId: string, fn: () => void): void {
    const list = this.closers.get(connId) ?? [];
    list.push(fn);
    this.closers.set(connId, list);
  }

  open(user: AuthUser, res: Response, lastEventId: string | undefined, expiresAt: number | undefined): Conn {
    const set = this.conns.get(user.id) ?? new Set<Conn>();
    // the oldest tab gives way: a person can't hold more than a few streams
    while (set.size >= PER_USER) {
      const oldest = set.values().next().value as Conn;
      this.close(oldest);
    }
    const c: Conn = { connId: randomUUID(), userId: user.id, role: String(user.role), res, timers: [], touchedAt: new Map(), closed: false };
    set.add(c);
    this.conns.set(user.id, set);
    this.byId.set(c.connId, c);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    this.raw(c, 'hello', { connId: c.connId, boot: this.boot, now: new Date().toISOString() });
    this.replay(c, lastEventId);
    // a real event, not a comment: the browser's EventSource never shows comments, and the page watches for silence
    c.timers.push(setInterval(() => this.raw(c, 'ping', {}), PING_MS));
    // the stream ends with the session that opened it: the client refreshes and comes back
    if (expiresAt) c.timers.push(setTimeout(() => this.close(c), Math.max(1000, expiresAt - Date.now())));
    res.on('close', () => this.close(c));
    return c;
  }

  onModuleDestroy(): void {
    for (const c of [...this.byId.values()]) this.close(c);
    for (const t of this.pendingTouch.values()) clearTimeout(t);
  }

  private replay(c: Conn, lastEventId: string | undefined): void {
    if (!lastEventId) return;
    const [boot, raw] = lastEventId.split('.');
    const after = Number(raw);
    const oldest = this.ring[0]?.seq ?? this.seq + 1;
    if (boot !== this.boot || !Number.isFinite(after) || after + 1 < oldest) {
      this.raw(c, 'resync', {});
      return;
    }
    for (const f of this.ring) if (f.seq > after && f.userId === c.userId && (!f.connId || f.connId === c.connId)) this.write(c, f);
  }

  private deliver(userId: string, connId: string | undefined, ev: LiveEvent): void {
    const seq = ++this.seq;
    const f: Frame = { id: `${this.boot}.${seq}`, seq, userId, connId, at: Date.now(), ev };
    if (!ev.ephemeral) {
      this.ring.push(f);
      const cutoff = Date.now() - RING_MS;
      while (this.ring.length > RING_MAX || (this.ring[0] && this.ring[0].at < cutoff)) this.ring.shift();
    }
    for (const c of this.conns.get(userId) ?? []) if (!connId || c.connId === connId) this.write(c, f);
  }

  private write(c: Conn, f: Frame): void {
    if (c.closed) return;
    const data = JSON.stringify({ type: f.ev.type, topic: f.ev.topic, data: f.ev.data ?? null });
    c.res.write(`${f.ev.ephemeral ? '' : `id: ${f.id}\n`}event: message\ndata: ${data}\n\n`);
  }

  private raw(c: Conn, type: string, data: unknown): void {
    if (c.closed) return;
    c.res.write(`event: message\ndata: ${JSON.stringify({ type, topic: 'system', data })}\n\n`);
  }

  private close(c: Conn): void {
    if (c.closed) return;
    c.closed = true;
    for (const t of c.timers) clearTimeout(t);
    this.conns.get(c.userId)?.delete(c);
    if (!this.conns.get(c.userId)?.size) this.conns.delete(c.userId);
    this.byId.delete(c.connId);
    for (const fn of this.closers.get(c.connId) ?? []) {
      try {
        fn();
      } catch (err) {
        console.warn('[live] onClose', (err as Error)?.message);
      }
    }
    this.closers.delete(c.connId);
    try {
      c.res.end();
    } catch {
      /* already gone */
    }
  }
}

/** The session's expiry, read from the access token the guard has already verified. */
function tokenExpiry(req: Request): number | undefined {
  const token = (req as Request & { cookies?: Record<string, string> }).cookies?.[ACCESS_COOKIE] ?? req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { exp?: number };
    return payload.exp ? payload.exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

@Controller('live')
export class LiveController {
  constructor(private bus: LiveBus) {}

  @Get()
  stream(@CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response, @Query('lastEventId') lastEventId?: string): void {
    const header = req.headers['last-event-id'];
    this.bus.open(user, res, lastEventId ?? (typeof header === 'string' ? header : undefined), tokenExpiry(req));
  }
}
