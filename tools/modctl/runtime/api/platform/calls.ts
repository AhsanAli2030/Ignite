/**
 * Calls in a conversation (`backend.chat.calls`): voice or video for up to four people, with screen sharing, peer to peer
 * in the browsers (WebRTC). This server only rings people, keeps who is in a call, and passes each browser's connection
 * details to the exact tab it is talking to over the live channel; the sound and pictures never pass through it.
 *
 * A call rings (45 seconds), is answered (active), and ends when the last but one person leaves; a direct call can be
 * declined; one nobody answers is missed; a caller who hangs up first cancels it. Each call is one message in its
 * conversation, rewritten as it goes ("Video call · 12:04"). A tab that drops out of the live channel leaves its calls
 * after a short grace. One process: the calls in progress live in its memory (a restart ends them, marked so).
 *
 * Address finding for browsers behind routers: STUN from RTC_STUN (default Google's public server; "none" turns it off),
 * and a relay (TURN) from RTC_TURN_URL with RTC_TURN_USER / RTC_TURN_PASS, or RTC_TURN_SECRET for short-lived passwords.
 */
import { postgres } from './dialect';
import { Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, OnModuleInit, Param, Post } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { ChatService } from './chat';
import { LiveBus } from './live';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor } from './types';

/** A call message's state inside its JSON `meta`: a key path on Postgres, a JSON path on MySQL. */
const statePath = () => (postgres() ? ['state'] : '$.state') as never;

const MAX = 4;
const RING_MS = Number(process.env.CALL_RING_S ?? 45) * 1000;
const GRACE_MS = 20_000;

type State = 'ringing' | 'active' | 'ended' | 'declined' | 'missed' | 'cancelled';
interface Seat {
  connId: string;
  userId: string;
  name: string;
  joinedAt: number;
  media: { mic: boolean; cam: boolean; screen: boolean };
}
interface Call {
  id: string;
  conversationId: string;
  video: boolean;
  state: State;
  by: string;
  startedAt: number;
  answeredAt?: number;
  seats: Map<string, Seat>;
  declined: Set<string>;
  messageId: string;
  ring?: NodeJS.Timeout;
  members: string[];
}

const nf = () => new NotFoundException({ message: 'Call not found', statusCode: 404 });

export function iceServers(userId: string): { urls: string | string[]; username?: string; credential?: string }[] {
  const out: { urls: string | string[]; username?: string; credential?: string }[] = [];
  const stun = process.env.RTC_STUN ?? 'stun:stun.l.google.com:19302';
  if (stun && stun !== 'none') out.push({ urls: stun.split(',').map((s) => s.trim()) });
  const turn = process.env.RTC_TURN_URL;
  if (turn) {
    const secret = process.env.RTC_TURN_SECRET;
    if (secret) {
      // the TURN REST convention: a username that says when it expires, and its HMAC as the password
      const username = `${Math.floor(Date.now() / 1000) + 3600}:${userId}`;
      out.push({ urls: turn.split(',').map((s) => s.trim()), username, credential: createHmac('sha1', secret).update(username).digest('base64') });
    } else out.push({ urls: turn.split(',').map((s) => s.trim()), username: process.env.RTC_TURN_USER, credential: process.env.RTC_TURN_PASS });
  }
  return out;
}

@Injectable()
export class CallService implements OnModuleInit {
  private calls = new Map<string, Call>();
  private byConversation = new Map<string, string>();

  constructor(private prisma: PrismaService, private chat: ChatService, private live: LiveBus) {}

  async onModuleInit(): Promise<void> {
    // calls this process didn't finish: they are over
    try {
      const open = await this.prisma.chatMessage.findMany({ where: { kind: 'CALL', OR: [{ meta: { path: statePath(), equals: 'ringing' } }, { meta: { path: statePath(), equals: 'active' } }] }, take: 200 });
      for (const m of open) await this.prisma.chatMessage.update({ where: { id: m.id }, data: { meta: { ...(m.meta as object), state: 'ended', interrupted: true } } });
    } catch {
      /* no chat tables yet */
    }
  }

  private rules() {
    const c = this.chat.config().calls;
    if (!c) throw new NotFoundException({ message: 'This app has no calls', statusCode: 404 });
    return c;
  }

  private ownConn(actor: Actor, connId: unknown): string {
    if (typeof connId !== 'string' || this.live.ownerOf(connId) !== actor.id) throw new ForbiddenException({ message: 'Open the app in this tab first', statusCode: 403 });
    return connId;
  }

  private view(c: Call) {
    return {
      callId: c.id,
      conversationId: c.conversationId,
      video: c.video,
      state: c.state,
      by: c.by,
      startedAt: new Date(c.startedAt).toISOString(),
      answeredAt: c.answeredAt ? new Date(c.answeredAt).toISOString() : null,
      seats: [...c.seats.values()].map((s) => ({ connId: s.connId, userId: s.userId, name: s.name, media: s.media })),
      declined: [...c.declined],
    };
  }

  private tell(c: Call, type = 'call.state'): void {
    // everyone in the conversation hears the state: those in it, and those still being rung
    this.live.toUsers(c.members, { type, topic: `call:${c.id}`, data: this.view(c), ephemeral: true });
  }

  private wording(c: Call): string {
    const kind = c.video ? 'Video call' : 'Voice call';
    if (c.state === 'missed') return `Missed ${kind.toLowerCase()}`;
    if (c.state === 'declined') return `${kind} declined`;
    if (c.state === 'cancelled') return `${kind} cancelled`;
    if (c.state === 'ended' && c.answeredAt) {
      const s = Math.round((Date.now() - c.answeredAt) / 1000);
      return `${kind} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
    return c.state === 'active' ? `${kind} in progress` : kind;
  }

  private async record(c: Call): Promise<void> {
    const durationS = c.answeredAt && ['ended'].includes(c.state) ? Math.round((Date.now() - c.answeredAt) / 1000) : undefined;
    await this.prisma.chatMessage.update({ where: { id: c.messageId }, data: { body: this.wording(c), meta: { callId: c.id, video: c.video, state: c.state, startedAt: new Date(c.startedAt).toISOString(), answeredAt: c.answeredAt ? new Date(c.answeredAt).toISOString() : null, durationS: durationS ?? null } } });
    this.live.toUsers(c.members, { type: 'chat.updated', topic: `chat:${c.conversationId}`, data: { conversationId: c.conversationId, id: c.messageId } });
  }

  private async finish(c: Call, state: State): Promise<void> {
    if (['ended', 'declined', 'missed', 'cancelled'].includes(c.state)) return;
    c.state = state;
    if (c.ring) clearTimeout(c.ring);
    this.calls.delete(c.id);
    if (this.byConversation.get(c.conversationId) === c.id) this.byConversation.delete(c.conversationId);
    this.tell(c);
    await this.record(c);
  }

  private seat(c: Call, actor: Actor, connId: string, name: string): void {
    c.seats.set(connId, { connId, userId: actor.id, name, joinedAt: Date.now(), media: { mic: true, cam: c.video, screen: false } });
    this.live.onClose(connId, () => {
      setTimeout(() => {
        if (c.seats.has(connId) && !this.live.isOpen(connId)) void this.leaveConn(c, connId);
      }, GRACE_MS);
    });
  }

  async start(actor: Actor, conversationId: string, body: { video?: unknown; connId?: unknown }) {
    const rules = this.rules();
    const connId = this.ownConn(actor, body.connId);
    const video = !!body.video && rules.video;
    const members = await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await this.chat.open(tx, conversationId, actor);
        return (await tx.chatMember.findMany({ where: { conversationId, leftAt: null }, select: { userId: true } })).map((m) => m.userId);
      }, TX_OPTS),
    );
    // one call per conversation: starting while one goes on joins it
    const going = this.byConversation.get(conversationId);
    if (going && this.calls.has(going)) return this.join(actor, going, { connId });
    const name = (await this.chat.people([actor.id])).get(actor.id)?.name ?? '';
    const messageId = await withTxRetry(() => this.prisma.$transaction((tx) => this.chat.system(tx, conversationId, video ? 'Video call' : 'Voice call', 'CALL', { video, state: 'ringing' }), TX_OPTS));
    const c: Call = { id: messageId, conversationId, video, state: 'ringing', by: actor.id, startedAt: Date.now(), seats: new Map(), declined: new Set(), messageId, members };
    this.seat(c, actor, connId, name);
    this.calls.set(c.id, c);
    this.byConversation.set(conversationId, c.id);
    c.ring = setTimeout(() => void (c.state === 'ringing' && this.finish(c, 'missed')), RING_MS);
    const title = (await this.chat.detail(actor, conversationId)).title;
    this.live.toUsers(members.filter((m) => m !== actor.id), { type: 'call.ring', topic: `call:${c.id}`, data: { ...this.view(c), from: name, title }, ephemeral: true });
    await this.record(c);
    return { ...this.view(c), ice: iceServers(actor.id) };
  }

  async join(actor: Actor, callId: string, body: { connId?: unknown }) {
    const connId = this.ownConn(actor, body.connId);
    const c = this.calls.get(callId);
    if (!c || !c.members.includes(actor.id)) throw nf();
    if (!c.seats.has(connId) && c.seats.size >= MAX) throw new ConflictException({ message: `A call holds ${MAX} people`, statusCode: 409 });
    const name = (await this.chat.people([actor.id])).get(actor.id)?.name ?? '';
    if (!c.seats.has(connId)) this.seat(c, actor, connId, name);
    c.declined.delete(actor.id);
    if (c.state === 'ringing' && c.seats.size >= 2) {
      c.state = 'active';
      c.answeredAt = Date.now();
      if (c.ring) clearTimeout(c.ring);
      await this.record(c);
    }
    this.tell(c);
    return { ...this.view(c), ice: iceServers(actor.id) };
  }

  private async leaveConn(c: Call, connId: string): Promise<void> {
    const seat = c.seats.get(connId);
    if (!seat) return;
    c.seats.delete(connId);
    if (c.state === 'ringing' && seat.userId === c.by) return this.finish(c, 'cancelled');
    if (c.state === 'active' && c.seats.size <= 1) return this.finish(c, 'ended');
    if (c.seats.size === 0) return this.finish(c, c.answeredAt ? 'ended' : 'cancelled');
    this.tell(c);
  }

  async leave(actor: Actor, callId: string, body: { connId?: unknown }) {
    const connId = this.ownConn(actor, body.connId);
    const c = this.calls.get(callId);
    if (!c) return { ok: true };
    if (c.seats.get(connId)?.userId !== actor.id) throw nf();
    await this.leaveConn(c, connId);
    return { ok: true };
  }

  async decline(actor: Actor, callId: string) {
    const c = this.calls.get(callId);
    if (!c || !c.members.includes(actor.id)) throw nf();
    c.declined.add(actor.id);
    // a direct call declined is over; in a group the others may still answer
    if (c.state === 'ringing' && c.members.length === 2) await this.finish(c, 'declined');
    else this.tell(c);
    return { ok: true };
  }

  /** One browser's connection details (an offer, an answer, network candidates) for one other tab in the call. */
  signal(actor: Actor, callId: string, body: { from?: unknown; to?: unknown; description?: unknown; candidates?: unknown }) {
    const from = this.ownConn(actor, body.from);
    const c = this.calls.get(callId);
    if (!c || !c.seats.has(from)) throw nf();
    if (typeof body.to !== 'string' || !c.seats.has(body.to)) throw new ConflictException({ message: 'That person has left the call', statusCode: 409 });
    this.live.toConn(body.to, { type: 'call.signal', topic: `call:${c.id}`, data: { callId: c.id, from, fromUser: actor.id, description: body.description ?? null, candidates: Array.isArray(body.candidates) ? body.candidates.slice(0, 50) : [] }, ephemeral: true });
    return { ok: true };
  }

  media(actor: Actor, callId: string, body: { connId?: unknown; mic?: unknown; cam?: unknown; screen?: unknown }) {
    const connId = this.ownConn(actor, body.connId);
    const c = this.calls.get(callId);
    const s = c?.seats.get(connId);
    if (!c || !s) throw nf();
    if (typeof body.mic === 'boolean') s.media.mic = body.mic;
    if (typeof body.cam === 'boolean') s.media.cam = body.cam;
    if (typeof body.screen === 'boolean') {
      if (body.screen && !this.rules().screen) throw new ForbiddenException({ message: 'Screen sharing is off in this app', statusCode: 403 });
      s.media.screen = body.screen;
    }
    this.tell(c);
    return { ok: true };
  }

  /** The calls this person is being rung for, or is in (a tab that opens late still rings). */
  mine(actor: Actor) {
    return [...this.calls.values()].filter((c) => c.members.includes(actor.id) && !c.declined.has(actor.id)).map((c) => this.view(c));
  }
}

@Controller('chat')
export class CallsController {
  constructor(private calls: CallService) {}

  @Post('conversations/:id/call')
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { video?: unknown; connId?: unknown }) {
    return this.calls.start(user, id, body ?? {});
  }

  @Post('calls/:id/join')
  @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { connId?: unknown }) {
    return this.calls.join(user, id, body ?? {});
  }

  @Post('calls/:id/leave')
  @HttpCode(200)
  leave(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { connId?: unknown }) {
    return this.calls.leave(user, id, body ?? {});
  }

  @Post('calls/:id/decline')
  @HttpCode(200)
  decline(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.calls.decline(user, id);
  }

  @Post('calls/:id/signal')
  @HttpCode(200)
  signal(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { from?: unknown; to?: unknown; description?: unknown; candidates?: unknown }) {
    return this.calls.signal(user, id, body ?? {});
  }

  @Post('calls/:id/media')
  @HttpCode(200)
  media(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { connId?: unknown; mic?: unknown; cam?: unknown; screen?: unknown }) {
    return this.calls.media(user, id, body ?? {});
  }

  @Get('calls')
  mine(@CurrentUser() user: AuthUser) {
    return this.calls.mine(user);
  }

  @Get('ice')
  ice(@CurrentUser() user: AuthUser) {
    return iceServers(user.id);
  }
}
