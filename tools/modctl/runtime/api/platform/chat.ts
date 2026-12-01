/**
 * Chat (`backend.chat`): direct conversations between people the manifest lets talk, groups, and one conversation per
 * record for the people on it. Reading or writing a conversation takes being its member, checked on every call (a
 * stranger gets 404, as if it weren't there); a record's members are worked out from the record each time it is opened
 * or written to, so someone taken off the record loses its chat.
 *
 * Messages page newest first by cursor, send once however often they are retried (the sender's `clientId`), can be
 * replied to, edited for a while, removed, and reacted to; reading moves a marker forward, which gives unread counts and
 * "seen". Everything that changes is told to the members on the live channel once it has committed; someone with no
 * tab open gets a notification instead.
 */
import { postgres } from './dialect';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AttachmentService } from './attachments';
import { LiveBus } from './live';
import { AppRegistry } from './registry';
import { ScopeService } from './scope';
import { TX_OPTS, afterCommit, withTxRetry } from './tx';
import type { Actor, Tx, Notifier } from './types';

export interface ChatConfig {
  /** who may start a direct conversation with whom: each rule's `a` roles with its `b` roles, both ways */
  direct: { a: readonly string[]; b: readonly string[] }[];
  /** who may start a group */
  groups: readonly string[];
  records: { entity: string; delegate: string; staff: readonly string[]; members: (tx: Tx, row: any) => Promise<(string | null | undefined)[]> }[];
  calls: { video: boolean; screen: boolean } | null;
  files: { accept: readonly string[]; maxMb: number };
  /** the page that lists conversations (a notification opens it), when there is one */
  page?: string;
}

const LIMIT = 50;
const EDIT_MS = 15 * 60_000;
const GROUP_MAX = 20;
const BODY_MAX = 4000;
const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)_(.+)$/;
const EMOJI = /^[\p{Extended_Pictographic}‍️\u{1F3FB}-\u{1F3FF}]{1,16}$/u;

const notFound = () => new NotFoundException({ message: 'Conversation not found', statusCode: 404 });
const bad = (message: string) => new BadRequestException({ message, statusCode: 400 });
const nameOf = (u: { firstName?: string | null; lastName?: string | null; email?: string | null }) => `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || (u.email ?? '');

type Conv = { id: string; kind: string; title: string | null; entity: string | null; recordId: string | null; lastMessageAt: Date; lastMessageId: string | null; createdById: string | null };

@Injectable()
export class ChatService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private scope: ScopeService,
    private live: LiveBus,
    private files: AttachmentService,
  ) {}

  /** Tells people who are away about a message (set by the notifications feature, which every chat app has). */
  notifications?: Notifier;

  onModuleInit(): void {
    this.files.messageReader = async (tx, userId, messageId) => {
      const m = await (tx as Tx).chatMessage.findUnique({ where: { id: messageId }, select: { conversationId: true } });
      return !!m && !!(await this.memberRow(tx as Tx, m.conversationId, userId));
    };
    // read when a file is sent, not now: the app's own registry fills `chat` after the platform starts
    this.files.chatRules = async (userId, conversationId) => {
      const c = this.registry.chat;
      if (!c) return null;
      return (await this.memberRow(this.prisma as unknown as Tx, conversationId, userId)) ? c.files : null;
    };
  }

  config() {
    const c = this.registry.chat;
    if (!c) throw new NotFoundException({ message: 'This app has no chat', statusCode: 404 });
    return c;
  }

  /** Roles this role may start a direct conversation with. */
  reachable(role: string): Set<string> {
    const out = new Set<string>();
    for (const r of this.config().direct) {
      if (r.a.includes(role)) r.b.forEach((x) => out.add(x));
      if (r.b.includes(role)) r.a.forEach((x) => out.add(x));
    }
    return out;
  }

  private memberRow(tx: Tx, conversationId: string, userId: string) {
    return tx.chatMember.findFirst({ where: { conversationId, userId, leftAt: null } });
  }

  /** The conversation, if this person is in it (a record's chat first catches up with who is on the record). */
  async open(tx: Tx, id: string, actor: Actor): Promise<Conv> {
    const conv = await tx.chatConversation.findUnique({ where: { id } });
    if (!conv) throw notFound();
    if (conv.kind === 'RECORD' && conv.entity && conv.recordId) await this.sync(tx, conv, actor);
    if (!(await this.memberRow(tx, id, actor.id))) throw notFound();
    return conv;
  }

  /** A record's chat: its people now, plus staff who joined; those no longer on it leave. */
  private async sync(tx: Tx, conv: Conv, actor?: Actor): Promise<string[]> {
    const rule = this.config().records.find((r) => r.entity === conv.entity);
    if (!rule) return [];
    const row = await (tx as any)[rule.delegate].findUnique({ where: { id: conv.recordId } });
    if (!row) return [];
    const people = [...new Set((await rule.members(tx, row)).filter((x): x is string => !!x && x !== 'system'))];
    const now = await tx.chatMember.findMany({ where: { conversationId: conv.id } });
    for (const p of people) {
      const m = now.find((x) => x.userId === p);
      if (!m) await tx.chatMember.create({ data: { conversationId: conv.id, userId: p } });
      else if (m.leftAt) await tx.chatMember.update({ where: { conversationId_userId: { conversationId: conv.id, userId: p } }, data: { leftAt: null } });
    }
    for (const m of now) if (m.role !== 'STAFF' && !m.leftAt && !people.includes(m.userId)) await tx.chatMember.update({ where: { conversationId_userId: { conversationId: conv.id, userId: m.userId } }, data: { leftAt: new Date() } });
    // staff who may see the record join when they open its chat
    if (actor && !people.includes(actor.id) && rule.staff.includes(actor.role)) {
      const meta = this.registry.entities.get(rule.entity);
      if (meta && (meta.access.detail.includes(actor.role) || meta.access.list.includes(actor.role))) {
        try {
          await this.scope.assertCanSee(tx, meta, row, actor);
          await tx.chatMember.upsert({ where: { conversationId_userId: { conversationId: conv.id, userId: actor.id } }, create: { conversationId: conv.id, userId: actor.id, role: 'STAFF' }, update: { leftAt: null } });
        } catch {
          /* can't see the record: not a member */
        }
      }
    }
    return people;
  }

  private async memberIds(tx: Tx, conversationId: string): Promise<string[]> {
    return (await tx.chatMember.findMany({ where: { conversationId, leftAt: null }, select: { userId: true } })).map((m) => m.userId);
  }

  private tell(userIds: string[], type: string, conversationId: string, data: Record<string, unknown> = {}, ephemeral = false): void {
    afterCommit(() => this.live.toUsers(userIds, { type, topic: `chat:${conversationId}`, data: { conversationId, ...data }, ephemeral }));
  }

  // ── conversations ─────────────────────────────────────────────────────────

  async list(actor: Actor, q: { q?: string; limit?: string; before?: string }) {
    this.config();
    const take = Math.min(Math.max(Number(q.limit) || 30, 1), 50);
    const mine = await this.prisma.chatMember.findMany({ where: { userId: actor.id, leftAt: null }, select: { conversationId: true, lastReadAt: true, mutedUntil: true } });
    if (!mine.length) return { data: [], next: null };
    const where: Record<string, unknown> = { id: { in: mine.map((m) => m.conversationId) } };
    if (q.before) {
      const m = CURSOR.exec(q.before);
      if (!m) throw bad('invalid cursor');
      where.OR = [{ lastMessageAt: { lt: new Date(m[1]) } }, { lastMessageAt: new Date(m[1]), id: { lt: m[2] } }];
    }
    const convs = await this.prisma.chatConversation.findMany({ where, orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }], take: take + 1 });
    const page = convs.slice(0, take);
    const ids = page.map((c) => c.id);
    const [members, lastMsgs, unread] = await Promise.all([
      this.prisma.chatMember.findMany({ where: { conversationId: { in: ids }, leftAt: null } }),
      this.prisma.chatMessage.findMany({ where: { id: { in: page.map((c) => c.lastMessageId).filter((x): x is string => !!x) } } }),
      this.unreadBy(actor.id),
    ]);
    const people = await this.people(members.map((m) => m.userId));
    let data = await Promise.all(
      page.map(async (c) => {
        const others = members.filter((m) => m.conversationId === c.id && m.userId !== actor.id);
        const last = lastMsgs.find((m) => m.id === c.lastMessageId);
        return {
          id: c.id,
          kind: c.kind,
          title: c.title ?? (c.kind === 'RECORD' ? await this.recordLabel(c) : others.map((o) => people.get(o.userId)?.name ?? '').filter(Boolean).join(', ') || null),
          entity: c.entity,
          recordId: c.recordId,
          members: members.filter((m) => m.conversationId === c.id).map((m) => ({ id: m.userId, name: people.get(m.userId)?.name ?? '', role: people.get(m.userId)?.role ?? null, staff: m.role === 'STAFF' })),
          lastMessageAt: c.lastMessageAt,
          last: last ? { id: last.id, body: last.deletedAt ? null : last.body, kind: last.kind, senderId: last.senderId, senderName: last.senderId ? (people.get(last.senderId)?.name ?? null) : null, deleted: !!last.deletedAt, meta: last.meta } : null,
          unread: unread.get(c.id) ?? 0,
          muted: !!mine.find((m) => m.conversationId === c.id)?.mutedUntil,
        };
      }),
    );
    const text = q.q?.trim().toLowerCase();
    if (text) data = data.filter((c) => (c.title ?? '').toLowerCase().includes(text) || c.members.some((m) => m.name.toLowerCase().includes(text)));
    const last = page[page.length - 1];
    return { data, next: convs.length > take && last ? `${last.lastMessageAt.toISOString()}_${last.id}` : null };
  }

  private async recordLabel(c: Conv): Promise<string | null> {
    const meta = c.entity ? this.registry.entities.get(c.entity) : undefined;
    if (!meta || !c.recordId) return null;
    const row = await (this.prisma as any)[meta.delegate].findUnique({ where: { id: c.recordId }, select: Object.fromEntries([...meta.label, 'id'].map((f) => [f, true])) });
    return row ? meta.label.map((f) => row[f]).filter(Boolean).join(' ') : null;
  }

  async people(ids: string[]): Promise<Map<string, { name: string; role: string }>> {
    const want = [...new Set(ids)];
    if (!want.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, firstName: true, lastName: true, email: true, role: true } });
    return new Map(users.map((u) => [u.id, { name: nameOf(u), role: String(u.role) }]));
  }

  /** Unread messages per conversation for this person: newer than their marker, not their own, not removed. */
  async unreadBy(userId: string): Promise<Map<string, number>> {
    const rows = postgres()
      ? await this.prisma.$queryRaw<{ conversationId: string; n: bigint | number }[]>`
      SELECT m."conversationId" AS "conversationId", COUNT(*) AS n
      FROM "ChatMessage" m
      JOIN "ChatMember" b ON b."conversationId" = m."conversationId" AND b."userId" = ${userId} AND b."leftAt" IS NULL
      WHERE (b."lastReadAt" IS NULL OR m."createdAt" > b."lastReadAt")
        AND (m."senderId" IS NULL OR m."senderId" <> ${userId})
        AND m."deletedAt" IS NULL
      GROUP BY m."conversationId"`
      : await this.prisma.$queryRaw<{ conversationId: string; n: bigint | number }[]>`
      SELECT m.conversationId AS conversationId, COUNT(*) AS n
      FROM ChatMessage m
      JOIN ChatMember b ON b.conversationId = m.conversationId AND b.userId = ${userId} AND b.leftAt IS NULL
      WHERE (b.lastReadAt IS NULL OR m.createdAt > b.lastReadAt)
        AND (m.senderId IS NULL OR m.senderId <> ${userId})
        AND m.deletedAt IS NULL
      GROUP BY m.conversationId`;
    return new Map(rows.map((r) => [r.conversationId, Number(r.n)]));
  }

  async unread(actor: Actor) {
    if (!this.registry.chat) return { total: 0, byConversation: {} };
    const by = await this.unreadBy(actor.id);
    return { total: [...by.values()].reduce((a, b) => a + b, 0), byConversation: Object.fromEntries(by) };
  }

  /** The people this person may start a conversation with. */
  async directory(actor: Actor, q?: string) {
    const roles = [...this.reachable(actor.role)];
    if (!roles.length) return [];
    const text = q?.trim();
    const users = await this.prisma.user.findMany({
      where: {
        role: { in: roles as never },
        isActive: true,
        id: { not: actor.id },
        ...(text ? { OR: [{ firstName: { contains: text } }, { lastName: { contains: text } }] } : {}),
      },
      select: { id: true, firstName: true, lastName: true, role: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 20,
    });
    return users.map((u) => ({ id: u.id, name: nameOf(u), role: String(u.role) }));
  }

  async start(actor: Actor, body: { kind?: string; userId?: string; userIds?: string[]; title?: string }) {
    const c = this.config();
    if (body.kind === 'group') {
      if (!c.groups.includes(actor.role)) throw new ForbiddenException({ message: 'You can\'t start a group here', statusCode: 403 });
      const ids = [...new Set((body.userIds ?? []).filter((x) => typeof x === 'string' && x !== actor.id))];
      if (!ids.length) throw bad('Pick who is in the group');
      if (ids.length + 1 > GROUP_MAX) throw bad(`A group has at most ${GROUP_MAX} people`);
      const ok = this.reachable(actor.role);
      const users = await this.prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, role: true } });
      if (users.length !== ids.length || users.some((u) => !ok.has(String(u.role)))) throw bad('You can\'t add some of those people');
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : null;
      return withTxRetry(() =>
        this.prisma.$transaction(async (tx) => {
          const conv = await tx.chatConversation.create({ data: { kind: 'GROUP', title, createdById: actor.id } });
          await tx.chatMember.createMany({ data: [{ conversationId: conv.id, userId: actor.id, role: 'OWNER' }, ...ids.map((userId) => ({ conversationId: conv.id, userId }))] });
          await this.system(tx, conv.id, `${(await this.people([actor.id])).get(actor.id)?.name ?? ''} started the group`);
          this.tell([actor.id, ...ids], 'chat.conversation', conv.id);
          return { id: conv.id };
        }, TX_OPTS),
      );
    }
    const other = body.userId;
    if (typeof other !== 'string' || other === actor.id) throw bad('Say who to talk to');
    const u = await this.prisma.user.findFirst({ where: { id: other, isActive: true }, select: { id: true, role: true } });
    if (!u || !this.reachable(actor.role).has(String(u.role))) throw new NotFoundException({ message: 'No one to talk to there', statusCode: 404 });
    const directKey = [actor.id, other].sort().join(':');
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const have = await tx.chatConversation.findUnique({ where: { directKey } });
        if (have) {
          await tx.chatMember.updateMany({ where: { conversationId: have.id }, data: { leftAt: null } });
          return { id: have.id };
        }
        const conv = await tx.chatConversation.create({ data: { kind: 'DIRECT', directKey, createdById: actor.id } });
        await tx.chatMember.createMany({ data: [{ conversationId: conv.id, userId: actor.id }, { conversationId: conv.id, userId: other }] });
        this.tell([actor.id, other], 'chat.conversation', conv.id);
        return { id: conv.id };
      }, TX_OPTS),
    );
  }

  /** A record's chat, made the first time someone on it (or staff who may see it) opens it. */
  async forRecord(actor: Actor, entity: string, recordId: string) {
    const rule = this.config().records.find((r) => r.entity === entity);
    if (!rule) throw notFound();
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await (tx as any)[rule.delegate].findUnique({ where: { id: recordId } });
        if (!row) throw notFound();
        let conv = await tx.chatConversation.findUnique({ where: { entity_recordId: { entity, recordId } } });
        if (!conv) {
          const people = (await rule.members(tx, row)).filter((x): x is string => !!x);
          if (!people.includes(actor.id) && !rule.staff.includes(actor.role)) throw notFound();
          conv = await tx.chatConversation.create({ data: { kind: 'RECORD', entity, recordId, createdById: actor.id } });
        }
        await this.sync(tx, conv, actor);
        if (!(await this.memberRow(tx, conv.id, actor.id))) throw notFound();
        return { id: conv.id };
      }, TX_OPTS),
    );
  }

  async detail(actor: Actor, id: string) {
    const conv = await withTxRetry(() => this.prisma.$transaction((tx) => this.open(tx, id, actor), TX_OPTS));
    const members = await this.prisma.chatMember.findMany({ where: { conversationId: id, leftAt: null } });
    const people = await this.people(members.map((m) => m.userId));
    return {
      id: conv.id,
      kind: conv.kind,
      title: conv.title ?? (conv.kind === 'RECORD' ? await this.recordLabel(conv) : members.filter((m) => m.userId !== actor.id).map((m) => people.get(m.userId)?.name).filter(Boolean).join(', ')),
      entity: conv.entity,
      recordId: conv.recordId,
      calls: this.config().calls,
      owner: members.find((m) => m.userId === actor.id)?.role === 'OWNER',
      members: members.map((m) => ({ id: m.userId, name: people.get(m.userId)?.name ?? '', role: people.get(m.userId)?.role ?? null, staff: m.role === 'STAFF', owner: m.role === 'OWNER', lastReadAt: m.lastReadAt, online: this.live.connected(m.userId) > 0 })),
    };
  }

  // ── messages ──────────────────────────────────────────────────────────────

  async messages(actor: Actor, id: string, q: { before?: string; after?: string; limit?: string }) {
    await withTxRetry(() => this.prisma.$transaction((tx) => this.open(tx, id, actor), TX_OPTS));
    const take = Math.min(Math.max(Number(q.limit) || LIMIT, 1), 100);
    const where: Record<string, unknown> = { conversationId: id };
    const cursor = q.before ?? q.after;
    if (cursor) {
      const m = CURSOR.exec(cursor);
      if (!m) throw bad('invalid cursor');
      const at = new Date(m[1]);
      where.OR = q.before ? [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: m[2] } }] : [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: m[2] } }];
    }
    const rows = await this.prisma.chatMessage.findMany({ where, orderBy: q.after ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'desc' }], take: take + 1, include: { reactions: true } });
    const page = rows.slice(0, take);
    const ordered = q.after ? page : [...page].reverse();
    const replyIds = ordered.map((m) => m.replyToId).filter((x): x is string => !!x);
    const [replies, files] = await Promise.all([
      replyIds.length ? this.prisma.chatMessage.findMany({ where: { id: { in: replyIds } }, select: { id: true, body: true, senderId: true, deletedAt: true } }) : [],
      this.prisma.appAttachment.findMany({ where: { messageId: { in: ordered.map((m) => m.id) } }, orderBy: { createdAt: 'asc' } }),
    ]);
    const people = await this.people([...ordered.map((m) => m.senderId), ...replies.map((r) => r.senderId), ...ordered.flatMap((m) => m.reactions.map((r) => r.userId))].filter((x): x is string => !!x));
    const edge = page[page.length - 1];
    return {
      data: ordered.map((m) => {
        const r = replies.find((x) => x.id === m.replyToId);
        const counts = new Map<string, { emoji: string; count: number; mine: boolean; names: string[] }>();
        for (const x of m.reactions) {
          const c = counts.get(x.emoji) ?? { emoji: x.emoji, count: 0, mine: false, names: [] };
          c.count++;
          c.mine ||= x.userId === actor.id;
          c.names.push(people.get(x.userId)?.name ?? '');
          counts.set(x.emoji, c);
        }
        return {
          id: m.id,
          kind: m.kind,
          senderId: m.senderId,
          senderName: m.senderId ? (people.get(m.senderId)?.name ?? '') : null,
          body: m.deletedAt ? null : m.body,
          meta: m.meta,
          deleted: !!m.deletedAt,
          editedAt: m.editedAt,
          createdAt: m.createdAt,
          clientId: m.clientId,
          replyTo: r ? { id: r.id, body: r.deletedAt ? null : (r.body ?? '').slice(0, 140), senderName: r.senderId ? (people.get(r.senderId)?.name ?? '') : null } : null,
          reactions: [...counts.values()],
          files: m.deletedAt ? [] : files.filter((f) => f.messageId === m.id).map((f) => this.files.view(f)),
        };
      }),
      more: rows.length > take,
      cursor: edge ? `${edge.createdAt.toISOString()}_${edge.id}` : null,
    };
  }

  async send(actor: Actor, id: string, body: { body?: unknown; replyTo?: unknown; clientId?: unknown; attachmentIds?: unknown }) {
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    const ids = Array.isArray(body.attachmentIds) ? body.attachmentIds.filter((x): x is string => typeof x === 'string').slice(0, 10) : [];
    if (!text && !ids.length) throw bad('Write something, or add a file');
    if (text.length > BODY_MAX) throw bad(`At most ${BODY_MAX} characters`);
    const clientId = typeof body.clientId === 'string' && body.clientId ? body.clientId.slice(0, 64) : null;
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await this.open(tx, id, actor);
        if (clientId) {
          const again = await tx.chatMessage.findFirst({ where: { conversationId: id, senderId: actor.id, clientId } });
          if (again) return { id: again.id, createdAt: again.createdAt, repeated: true };
        }
        let replyToId: string | null = null;
        if (typeof body.replyTo === 'string' && body.replyTo) {
          const r = await tx.chatMessage.findFirst({ where: { id: body.replyTo, conversationId: id }, select: { id: true } });
          if (!r) throw bad('That message isn\'t in this conversation');
          replyToId = r.id;
        }
        const m = await tx.chatMessage.create({ data: { conversationId: id, senderId: actor.id, kind: 'TEXT', body: text || null, replyToId, clientId } });
        if (ids.length && (await this.files.claimForMessage(tx, actor.id, id, m.id, ids)) !== ids.length) throw bad('Some of those files aren\'t yours to send here');
        await tx.chatConversation.update({ where: { id }, data: { lastMessageAt: m.createdAt, lastMessageId: m.id } });
        // their own message is read by the sender
        await tx.chatMember.updateMany({ where: { conversationId: id, userId: actor.id }, data: { lastReadAt: m.createdAt } });
        const members = await this.memberIds(tx, id);
        this.tell(members, 'chat.message', id, { id: m.id, senderId: actor.id });
        // someone with no tab open hears of it as a notification
        const away = members.filter((u) => u !== actor.id && this.live.connected(u) === 0);
        if (away.length) {
          const who = (await this.people([actor.id])).get(actor.id)?.name ?? '';
          const page = this.config().page;
          await this.notifications?.send(tx, { users: away }, { title: `${who}: ${(text || '📎').slice(0, 120)}`, kind: 'messages', link: page ? `${page}?c=${id}` : null, actorId: actor.id });
        }
        return { id: m.id, createdAt: m.createdAt };
      }, TX_OPTS),
    );
  }

  /** A message from the app itself (`chat` step, a call's record): no sender. */
  async system(tx: Tx, conversationId: string, text: string, kind: 'SYSTEM' | 'CALL' = 'SYSTEM', meta?: Record<string, unknown>): Promise<string> {
    const m = await tx.chatMessage.create({ data: { conversationId, senderId: null, kind, body: text.slice(0, BODY_MAX), meta: (meta ?? undefined) as never } });
    await tx.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: m.createdAt, lastMessageId: m.id } });
    this.tell(await this.memberIds(tx, conversationId), 'chat.message', conversationId, { id: m.id, senderId: null });
    return m.id;
  }

  /** `chat` step: say something in a record's chat, making the chat if it isn't there yet. */
  async say(tx: Tx, entity: string, recordId: string, text: string): Promise<void> {
    const rule = this.registry.chat?.records.find((r) => r.entity === entity);
    if (!rule) return;
    let conv = await tx.chatConversation.findUnique({ where: { entity_recordId: { entity, recordId } } });
    if (!conv) conv = await tx.chatConversation.create({ data: { kind: 'RECORD', entity, recordId } });
    await this.sync(tx, conv);
    await this.system(tx, conv.id, text);
  }

  async edit(actor: Actor, messageId: string, body: { body?: unknown }) {
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    if (!text) throw bad('Write something');
    if (text.length > BODY_MAX) throw bad(`At most ${BODY_MAX} characters`);
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const m = await tx.chatMessage.findUnique({ where: { id: messageId } });
        if (!m) throw notFound();
        await this.open(tx, m.conversationId, actor);
        if (m.senderId !== actor.id || m.deletedAt) throw new ForbiddenException({ message: 'Only what you wrote can be changed', statusCode: 403 });
        if (Date.now() - m.createdAt.getTime() > EDIT_MS) throw new ForbiddenException({ message: 'A message can be changed for 15 minutes', statusCode: 403 });
        await tx.chatMessage.update({ where: { id: messageId }, data: { body: text, editedAt: new Date() } });
        this.tell(await this.memberIds(tx, m.conversationId), 'chat.updated', m.conversationId, { id: messageId });
        return { ok: true };
      }, TX_OPTS),
    );
  }

  async remove(actor: Actor, messageId: string) {
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const m = await tx.chatMessage.findUnique({ where: { id: messageId } });
        if (!m) throw notFound();
        await this.open(tx, m.conversationId, actor);
        if (m.senderId !== actor.id) throw new ForbiddenException({ message: 'Only what you wrote can be removed', statusCode: 403 });
        await tx.chatMessage.update({ where: { id: messageId }, data: { body: null, deletedAt: new Date() } });
        await this.files.dropFor(tx, { messageId });
        this.tell(await this.memberIds(tx, m.conversationId), 'chat.updated', m.conversationId, { id: messageId });
      }, TX_OPTS),
    );
  }

  async react(actor: Actor, messageId: string, emoji: string, on: boolean) {
    if (!EMOJI.test(emoji)) throw bad('That isn\'t an emoji');
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const m = await tx.chatMessage.findUnique({ where: { id: messageId } });
        if (!m || m.deletedAt) throw notFound();
        await this.open(tx, m.conversationId, actor);
        if (on) await tx.chatReaction.upsert({ where: { messageId_userId_emoji: { messageId, userId: actor.id, emoji } }, create: { messageId, userId: actor.id, emoji }, update: {} });
        else await tx.chatReaction.deleteMany({ where: { messageId, userId: actor.id, emoji } });
        this.tell(await this.memberIds(tx, m.conversationId), 'chat.updated', m.conversationId, { id: messageId });
      }, TX_OPTS),
    );
  }

  async read(actor: Actor, id: string, messageId?: string) {
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await this.open(tx, id, actor);
        const m = messageId ? await tx.chatMessage.findFirst({ where: { id: messageId, conversationId: id } }) : await tx.chatMessage.findFirst({ where: { conversationId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
        if (!m) return;
        // the marker only moves forward
        const { count } = await tx.chatMember.updateMany({ where: { conversationId: id, userId: actor.id, OR: [{ lastReadAt: null }, { lastReadAt: { lt: m.createdAt } }] }, data: { lastReadAt: m.createdAt } });
        if (count) this.tell(await this.memberIds(tx, id), 'chat.read', id, { userId: actor.id, at: m.createdAt });
      }, TX_OPTS),
    );
    return { ok: true };
  }

  private typingAt = new Map<string, number>();
  async typing(actor: Actor, id: string) {
    const key = `${id}:${actor.id}`;
    if (Date.now() - (this.typingAt.get(key) ?? 0) < 2500) return { ok: true };
    this.typingAt.set(key, Date.now());
    const members = await withTxRetry(() => this.prisma.$transaction(async (tx) => (await this.open(tx, id, actor), this.memberIds(tx, id)), TX_OPTS));
    const name = (await this.people([actor.id])).get(actor.id)?.name ?? '';
    this.live.toUsers(members.filter((m) => m !== actor.id), { type: 'chat.typing', topic: `chat:${id}`, data: { conversationId: id, userId: actor.id, name }, ephemeral: true });
    return { ok: true };
  }

  async members(actor: Actor, id: string, body: { add?: unknown; remove?: unknown; leave?: unknown; title?: unknown }) {
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const conv = await this.open(tx, id, actor);
        const me = await this.memberRow(tx, id, actor.id);
        if (body.leave === true) {
          if (conv.kind !== 'GROUP') throw bad('Only a group can be left');
          await tx.chatMember.update({ where: { conversationId_userId: { conversationId: id, userId: actor.id } }, data: { leftAt: new Date() } });
          await this.system(tx, id, `${(await this.people([actor.id])).get(actor.id)?.name ?? ''} left`);
          return { ok: true };
        }
        if (conv.kind !== 'GROUP' || me?.role !== 'OWNER') throw new ForbiddenException({ message: 'Only whoever started the group can change it', statusCode: 403 });
        if (typeof body.title === 'string') await tx.chatConversation.update({ where: { id }, data: { title: body.title.trim().slice(0, 120) || null } });
        const add = Array.isArray(body.add) ? body.add.filter((x): x is string => typeof x === 'string') : [];
        const remove = Array.isArray(body.remove) ? body.remove.filter((x): x is string => typeof x === 'string' && x !== actor.id) : [];
        if (add.length) {
          const ok = this.reachable(actor.role);
          const users = await tx.user.findMany({ where: { id: { in: add }, isActive: true }, select: { id: true, role: true } });
          if (users.length !== add.length || users.some((u) => !ok.has(String(u.role)))) throw bad('You can\'t add some of those people');
          if ((await this.memberIds(tx, id)).length + add.length > GROUP_MAX) throw bad(`A group has at most ${GROUP_MAX} people`);
          for (const u of add) await tx.chatMember.upsert({ where: { conversationId_userId: { conversationId: id, userId: u } }, create: { conversationId: id, userId: u }, update: { leftAt: null } });
        }
        if (remove.length) await tx.chatMember.updateMany({ where: { conversationId: id, userId: { in: remove } }, data: { leftAt: new Date() } });
        this.tell([...(await this.memberIds(tx, id)), ...remove], 'chat.conversation', id);
        return { ok: true };
      }, TX_OPTS),
    );
  }

  /** Files sent in a conversation, newest first (the rail's details column). */
  async filesOf(actor: Actor, id: string) {
    await withTxRetry(() => this.prisma.$transaction((tx) => this.open(tx, id, actor), TX_OPTS));
    const msgs = await this.prisma.chatMessage.findMany({ where: { conversationId: id, deletedAt: null }, select: { id: true } });
    const rows = await this.prisma.appAttachment.findMany({ where: { messageId: { in: msgs.map((m) => m.id) } }, orderBy: { createdAt: 'desc' }, take: 60 });
    return rows.map((r) => this.files.view(r));
  }
}

@Controller('chat')
export class ChatController {
  constructor(private chat: ChatService) {}

  @Get('conversations')
  list(@CurrentUser() user: AuthUser, @Query() q: { q?: string; limit?: string; before?: string }) {
    return this.chat.list(user, q);
  }

  @Post('conversations')
  start(@CurrentUser() user: AuthUser, @Body() body: { kind?: string; userId?: string; userIds?: string[]; title?: string }) {
    return this.chat.start(user, body ?? {});
  }

  @Post('records/:entity/:id')
  @HttpCode(200)
  forRecord(@CurrentUser() user: AuthUser, @Param('entity') entity: string, @Param('id') id: string) {
    return this.chat.forRecord(user, entity, id);
  }

  @Get('conversations/:id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.detail(user, id);
  }

  @Get('conversations/:id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() q: { before?: string; after?: string; limit?: string }) {
    return this.chat.messages(user, id, q);
  }

  @Post('conversations/:id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { body?: unknown; replyTo?: unknown; clientId?: unknown; attachmentIds?: unknown }) {
    return this.chat.send(user, id, body ?? {});
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { messageId?: string }) {
    return this.chat.read(user, id, body?.messageId);
  }

  @Post('conversations/:id/typing')
  @HttpCode(200)
  typing(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.typing(user, id);
  }

  @Post('conversations/:id/members')
  @HttpCode(200)
  members(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { add?: unknown; remove?: unknown; leave?: unknown; title?: unknown }) {
    return this.chat.members(user, id, body ?? {});
  }

  @Get('conversations/:id/files')
  files(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.filesOf(user, id);
  }

  @Patch('messages/:id')
  edit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { body?: unknown }) {
    return this.chat.edit(user, id, body ?? {});
  }

  @Delete('messages/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.remove(user, id);
  }

  @Put('messages/:id/reactions/:emoji')
  @HttpCode(200)
  react(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('emoji') emoji: string) {
    return this.chat.react(user, id, decodeURIComponent(emoji), true);
  }

  @Delete('messages/:id/reactions/:emoji')
  @HttpCode(200)
  unreact(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('emoji') emoji: string) {
    return this.chat.react(user, id, decodeURIComponent(emoji), false);
  }

  @Get('people')
  people(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return this.chat.directory(user, q);
  }

  @Get('unread')
  unread(@CurrentUser() user: AuthUser) {
    return this.chat.unread(user);
  }
}
