/**
 * P1: the Outbox. An `email` step or a notification sent by email (`channels: ["email"]`) queues a message inside the
 * write that caused it — a write that rolls back sends nothing — and a worker delivers what is queued. Until a real
 * provider is set up (an integration, later) delivery is the dev Mailbox: the message is kept, marked sent, and shown
 * at /dev/mailbox with its links working.
 *
 *   GET /outbox?to=&limit=&before=   the messages (an admin sees all; anyone else the ones sent to them)
 *   GET /outbox/:id                   one message, with its HTML
 *
 *   APP_MAIL=mailbox  (default) keep messages for the dev Mailbox
 */
import { Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy, Param, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { Runtime } from '../../runtime';
import { afterCommit } from '../../tx';
import type { Actor, Tx } from '../../types';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A message's HTML: paragraphs at blank lines, `[label](url)` as links, and its call to action as a button. */
export function emailHtml(text: string, cta?: { label: string; url: string } | null): string {
  const link = (s: string) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_m, l: string, u: string) => `<a href="${u}" style="color:#2563eb">${l}</a>`);
  const paras = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.55">${link(p).replace(/\n/g, '<br>')}</p>`).join('');
  const button = cta && /^(https?:\/\/|\/)/.test(cta.url) ? `<p style="margin:22px 0 0"><a href="${esc(cta.url)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(cta.label)}</a></p>` : '';
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;color:#111827;max-width:560px">${paras}${button}</div>`;
}

@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Outbox');
  private handle?: ReturnType<typeof setInterval>;
  private delivering = false;

  constructor(
    private prisma: PrismaService,
    private rt: Runtime,
    private clock: Clock,
  ) {
    rt.outbox = this;
    rt.workers.push({ name: 'outbox', run: (asOf) => this.deliver(asOf) });
  }

  onApplicationBootstrap(): void {
    const every = Math.min(Number(process.env.APP_TIMER_INTERVAL_MS ?? 60_000), 15_000);
    if (process.env.APP_TIMERS === 'off' || !(every > 0)) return;
    this.handle = setInterval(() => void this.deliver().catch((err) => this.log.error(err)), every);
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  /**
   * Queue a message, inside the caller's write. `to` is a user id, an email address, or a list of either; a user
   * without an email, or an address that isn't one, is left out. Returns how many were queued.
   */
  async send(tx: Tx, m: { to: unknown; subject: string; text: string; template?: string; cta?: { label: string; url: string } | null }): Promise<number> {
    const list = (Array.isArray(m.to) ? m.to : [m.to]).filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim());
    const emails = list.filter((x) => EMAIL.test(x)).map((x) => ({ to: x.toLowerCase(), toUserId: null as string | null }));
    const ids = list.filter((x) => !EMAIL.test(x));
    if (ids.length) {
      const users = await tx.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, email: true } });
      for (const u of users) if (u.email) emails.push({ to: u.email.toLowerCase(), toUserId: u.id });
    }
    // an address named directly may still be a user's (the mailbox shows it as theirs)
    const loose = emails.filter((e) => !e.toUserId).map((e) => e.to);
    if (loose.length) {
      const owners = await tx.user.findMany({ where: { email: { in: loose } }, select: { id: true, email: true } });
      for (const e of emails) e.toUserId ??= owners.find((o) => o.email.toLowerCase() === e.to)?.id ?? null;
    }
    const seen = new Set<string>();
    const rows = emails.filter((e) => (seen.has(e.to) ? false : (seen.add(e.to), true)));
    if (!rows.length) return 0;
    const now = this.clock.now();
    const html = emailHtml(m.text, m.cta);
    await tx.appOutbox.createMany({
      data: rows.map((r) => ({ channel: 'email', to: r.to, toUserId: r.toUserId, subject: m.subject.slice(0, 255), text: m.text, html, template: m.template ?? null, status: 'queued', createdAt: now, nextAttemptAt: now })),
    });
    // delivered right after the write commits (the worker catches anything left)
    afterCommit(() => void this.deliver().catch((err) => this.log.error(err)));
    return rows.length;
  }

  /** Deliver what is queued (the dev Mailbox: kept and marked sent). Retries wait longer each time. */
  async deliver(asOf: Date = this.clock.now()): Promise<{ sent: number; failed: number }> {
    const out = { sent: 0, failed: 0 };
    if (this.delivering) return out;
    this.delivering = true;
    try {
      const due = await this.prisma.appOutbox.findMany({ where: { status: 'queued', nextAttemptAt: { lte: asOf } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 200 });
      const provider = process.env.APP_MAIL ?? 'mailbox';
      for (const m of due) {
        try {
          if (provider !== 'mailbox') throw new Error(`no "${provider}" email provider in this app yet (APP_MAIL=mailbox keeps messages for the dev Mailbox)`);
          await this.prisma.appOutbox.update({ where: { id: m.id }, data: { status: 'sent', provider, sentAt: asOf, attempts: m.attempts + 1 } });
          out.sent++;
        } catch (err) {
          const attempts = m.attempts + 1;
          const failed = attempts >= 5;
          await this.prisma.appOutbox.update({ where: { id: m.id }, data: { attempts, status: failed ? 'failed' : 'queued', error: String((err as Error).message).slice(0, 2000), nextAttemptAt: new Date(asOf.getTime() + 2 ** attempts * 60_000) } });
          out.failed++;
        }
      }
    } finally {
      this.delivering = false;
    }
    return out;
  }

  async list(actor: Actor, q: { to?: string; limit?: string; before?: string }) {
    const admin = actor.role === 'ADMIN';
    const where: Record<string, unknown> = admin ? {} : { toUserId: actor.id };
    if (q.to) where.to = q.to.toLowerCase();
    if (q.before) where.createdAt = { lt: new Date(q.before) };
    const rows = await this.prisma.appOutbox.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: Math.min(Math.max(Number(q.limit) || 50, 1), 200), select: { id: true, to: true, subject: true, text: true, status: true, template: true, createdAt: true, sentAt: true } });
    return { data: rows };
  }

  async one(actor: Actor, id: string) {
    const m = await this.prisma.appOutbox.findUnique({ where: { id } });
    if (!m) throw new NotFoundException({ message: 'No such message', statusCode: 404 });
    if (actor.role !== 'ADMIN' && m.toUserId !== actor.id) throw new ForbiddenException({ message: 'Not your message', statusCode: 403 });
    return m;
  }
}

@Controller('outbox')
export class OutboxController {
  constructor(private outbox: OutboxService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: { to?: string; limit?: string; before?: string }) {
    return this.outbox.list(user, q);
  }

  @Get(':id')
  one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.outbox.one(user, id);
  }
}
