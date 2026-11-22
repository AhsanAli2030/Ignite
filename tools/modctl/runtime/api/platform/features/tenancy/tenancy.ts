/**
 * A1, A11 (`backend.tenancy`): workspaces. Every tenant entity's rows belong to one workspace; a person reads and
 * writes only in the workspace they are working in, in the role they hold there. The account's own role (ADMIN, USER)
 * still counts for the account routes (`/auth`, `/admin`, `/workspaces`); everywhere else a request acts in its
 * workspace role.
 *
 * The active workspace is the `cc_ws` cookie (set by `POST /workspaces/:id/switch`) or an `X-Workspace` header; when it
 * names none of the person's workspaces, their first one.
 *
 *   GET    /workspaces                            mine, with my role in each and which is active
 *   POST   /workspaces { name, … }                start one (its owner)
 *   POST   /workspaces/:id/switch                 work in it from now on
 *   GET    /workspaces/current                    the active one and my role there
 *   DELETE /workspaces/:id                         close it, with everything in it (its owners)
 *   GET    /workspaces/:id/members                members and open invitations, with the plan's seats
 *   POST   /workspaces/:id/invites { email, role } invite someone (an account or not yet)
 *   DELETE /workspaces/:id/invites/:inviteId
 *   PATCH  /workspaces/:id/members/:userId { role, customRoleId }
 *   DELETE /workspaces/:id/members/:userId        remove someone, or leave
 *   GET    /workspaces/:id/roles · POST · PATCH /:roleId · DELETE /:roleId   (A11, its owners)
 */
import {
  BadRequestException,
  Body,
  CallHandler,
  ConflictException,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NestInterceptor,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { ACCESS_COOKIE } from '../../../auth/auth.cookies';
import { AuthService } from '../../../auth/auth.service';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { InvalidCardError, PaymentGateway } from '../../payments';
import { TX_OPTS, withTxRetry } from '../../tx';
import { SYSTEM_ACTOR, type Actor, type TenancyConfig } from '../../types';

export type { TenancyConfig } from '../../types';

export const WS_COOKIE = 'cc_ws';
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const INVITE_MS = 7 * 24 * 3_600_000;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const bad = (path: string, message: string) => new BadRequestException({ message, statusCode: 400, errors: [{ path: [path], message }] });
const webUrl = () => (process.env.APP_WEB_URL ?? `http://localhost:${Number(process.env.PORT ?? 3001) - 1}`).replace(/\/$/, '');

interface Membership {
  workspaceId: string;
  role: string;
  customRoleId: string | null;
  deny: string[];
}

/** The account's own role, whatever workspace role the request acts in. */
const accountRole = (a: Actor) => a.globalRole ?? a.role;

@Injectable()
export class TenancyService {
  private cache = new Map<string, { list: Membership[]; at: number }>();
  private readonly jwt = new JwtService({});

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private clock: Clock,
    private auth: AuthService,
  ) {
    rt.tenancy = {
      acceptInvite: (token, who, req, res) => this.acceptInvite(token as never, who, req as Request, res as Response),
      rolesOf: async (userId) => [...new Set((await this.memberships(userId)).map((m) => m.role))],
    };
  }

  get cfg(): TenancyConfig {
    return this.registry.tenancy!;
  }

  private get db(): any {
    return (this.prisma as any)[this.cfg.delegate];
  }

  forget(userId: string): void {
    this.cache.delete(userId);
  }

  /** Does any plan cost money (P23)? */
  cfgHasPrices(): boolean {
    return Object.values(this.registry.tenancy?.plans?.limits ?? {}).some((l) => !!l.priceCents);
  }

  /** The workspaces an account belongs to, in the order it joined them (cached for a few seconds). */
  async memberships(userId: string): Promise<Membership[]> {
    const hit = this.cache.get(userId);
    if (hit && Date.now() - hit.at < 5_000) return hit.list;
    const rows = await this.prisma.appMember.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const custom = rows.some((r) => r.customRoleId) ? await this.prisma.appWorkspaceRole.findMany({ where: { id: { in: rows.map((r) => r.customRoleId!).filter(Boolean) } } }) : [];
    const list = rows.map((r) => ({ workspaceId: r.workspaceId, role: r.role, customRoleId: r.customRoleId, deny: ((custom.find((c) => c.id === r.customRoleId)?.deny as string[] | undefined) ?? []).filter((x) => typeof x === 'string') }));
    this.cache.set(userId, { list, at: Date.now() });
    return list;
  }

  private label(role: string): string {
    return this.cfg.roleLabels[role] ?? role;
  }

  private async member(actor: Actor, wsId: string): Promise<Membership> {
    const m = (await this.memberships(actor.id)).find((x) => x.workspaceId === wsId);
    if (!m) throw new NotFoundException({ message: 'No such workspace', statusCode: 404 });
    return m;
  }

  private async manager(actor: Actor, wsId: string): Promise<Membership> {
    const m = await this.member(actor, wsId);
    if (!this.cfg.manage.includes(m.role)) throw new ForbiddenException({ message: 'Only a workspace manager can do that', statusCode: 403 });
    return m;
  }

  private owner(): string {
    return this.cfg.roles[0];
  }

  // ── my workspaces ───────────────────────────────────────────────────────────

  async mine(actor: Actor, req: Request) {
    const ms = await this.memberships(actor.id);
    const rows: any[] = ms.length ? await this.db.findMany({ where: { id: { in: ms.map((m) => m.workspaceId) } } }) : [];
    const counts = ms.length ? await this.prisma.appMember.groupBy({ by: ['workspaceId'], where: { workspaceId: { in: ms.map((m) => m.workspaceId) } }, _count: { _all: true } }) : [];
    const active = this.activeFor(ms, req)?.workspaceId ?? null;
    return {
      data: ms
        .map((m) => {
          const w = rows.find((r) => r.id === m.workspaceId);
          if (!w) return null;
          return { id: w.id, name: w[this.cfg.nameField], role: m.role, roleLabel: this.label(m.role), members: counts.find((c) => c.workspaceId === w.id)?._count._all ?? 1, ...(this.cfg.plans ? { plan: w[this.cfg.plans.field] } : {}), current: w.id === active };
        })
        .filter(Boolean),
      canCreate: this.cfg.create.includes(accountRole(actor)),
    };
  }

  /** The workspace a request works in: the one it names, if the person belongs to it, else their first. */
  activeFor(ms: Membership[], req: Request): Membership | undefined {
    const want = String(req.headers['x-workspace'] ?? '') || (req.cookies?.[WS_COOKIE] as string | undefined) || '';
    return ms.find((m) => m.workspaceId === want) ?? ms[0];
  }

  async current(actor: Actor, req: Request) {
    const m = this.activeFor(await this.memberships(actor.id), req);
    if (!m) return { workspace: null, role: null };
    const w = await this.db.findUnique({ where: { id: m.workspaceId } });
    return {
      workspace: w ? { id: w.id, name: w[this.cfg.nameField], ...(this.cfg.plans ? { plan: w[this.cfg.plans.field] } : {}) } : null,
      role: m.role,
      roleLabel: this.label(m.role),
      customRole: m.customRoleId,
      deny: m.deny,
      manage: this.cfg.manage.includes(m.role),
      owner: m.role === this.owner(),
    };
  }

  async create(actor: Actor, body: Record<string, unknown>, res: Response) {
    if (!this.cfg.create.includes(accountRole(actor))) throw new ForbiddenException({ message: 'You cannot start a workspace', statusCode: 403 });
    const name = typeof body[this.cfg.nameField] === 'string' ? (body[this.cfg.nameField] as string).trim() : typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) throw bad(this.cfg.nameField, 'Give the workspace a name');
    const meta = this.registry.entity(this.cfg.entity);
    // the spec's own create rules (defaults, its plan) through the one write path
    const data: Record<string, unknown> = { [this.cfg.nameField]: name };
    const ws = await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await this.rt.values.toData(tx as never, meta, data, 'create', { ...actor, role: accountRole(actor) });
        const row = await this.rt.write.create(tx as never, { actor, depth: 0, cause: 'workspace' }, meta.name, () => (tx as any)[meta.delegate].create({ data }));
        await tx.appMember.create({ data: { workspaceId: row.id, userId: actor.id, role: this.owner() } });
        return row;
      }, TX_OPTS),
    );
    this.forget(actor.id);
    this.setCookie(res, ws.id);
    return { id: ws.id, name, role: this.owner(), roleLabel: this.label(this.owner()) };
  }

  private setCookie(res: Response, id: string) {
    res.cookie(WS_COOKIE, id, { httpOnly: false, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 365 * 24 * 3_600_000 });
  }

  async switch(actor: Actor, id: string, res: Response) {
    const m = await this.member(actor, id);
    this.setCookie(res, id);
    return { id, role: m.role, roleLabel: this.label(m.role) };
  }

  async close(actor: Actor, id: string) {
    const m = await this.member(actor, id);
    if (m.role !== this.owner()) throw new ForbiddenException({ message: 'Only an owner can close the workspace', statusCode: 403 });
    const ids = (await this.prisma.appMember.findMany({ where: { workspaceId: id }, select: { userId: true } })).map((x) => x.userId);
    await this.prisma.$transaction(async (tx) => {
      await (tx as any)[this.cfg.delegate].delete({ where: { id } });
      await tx.appMember.deleteMany({ where: { workspaceId: id } });
      await tx.appWorkspaceRole.deleteMany({ where: { workspaceId: id } });
    }, TX_OPTS);
    for (const u of ids) this.forget(u);
    this.rt.touched(this.cfg.entity);
    return { ok: true };
  }

  /** Sign up and start a workspace in one step (`tenancy.signUp`): an account (role USER) that owns it. */
  async signUp(body: Record<string, unknown>, res: Response) {
    if (!this.cfg.signUp) throw new NotFoundException({ message: 'Sign-up is not available', statusCode: 404 });
    const str = (k: string, max = 80) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : '');
    const email = str('email', 191).toLowerCase();
    if (!EMAIL.test(email)) throw bad('email', 'Enter a valid email address');
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) throw bad('password', 'Use at least 8 characters');
    if (Buffer.byteLength(password) > 72) throw bad('password', 'Use at most 72 characters');
    const firstName = str('firstName');
    if (!firstName) throw bad('firstName', 'Enter your first name');
    const name = str('workspace', 120);
    if (!name) throw bad('workspace', 'Name your workspace');
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException({ message: 'An account with this email already exists: sign in instead', statusCode: 409 });
    const meta = this.registry.entity(this.cfg.entity);
    const { userId, wsId } = await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await this.auth.createUser({ email, password, firstName, lastName: str('lastName'), role: 'USER' }, tx as never);
        await this.rt.account?.signedUp(tx as never, { id: created.id, email, role: 'USER', firstName });
        const actor: Actor = { id: created.id, role: 'USER' };
        const data: Record<string, unknown> = { [this.cfg.nameField]: name };
        await this.rt.values.toData(tx as never, meta, data, 'create', actor);
        const row = await this.rt.write.create(tx as never, { actor, depth: 0, cause: 'workspace' }, meta.name, () => (tx as any)[meta.delegate].create({ data }));
        await tx.appMember.create({ data: { workspaceId: row.id, userId: created.id, role: this.owner() } });
        return { userId: created.id, wsId: row.id as string };
      }, TX_OPTS),
    );
    this.setCookie(res, wsId);
    // a role that confirms its address first signs in from the link it was sent
    if (this.rt.account?.mustVerify('USER')) return { verify: true, email, workspace: wsId };
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const s = await (this.auth as unknown as { issueSession(u: unknown): Promise<any> }).issueSession(user);
    const { setAuthCookies } = await import('../../../auth/auth.cookies');
    setAuthCookies(res, { ...s, secure: process.env.COOKIE_SECURE === 'true' });
    return { user: s.user, expiresAt: s.accessExpiresAt, workspace: wsId };
  }

  // ── members ─────────────────────────────────────────────────────────────────

  private async openInvites(wsId: string) {
    const rows = await this.prisma.appToken.findMany({ where: { kind: 'invite', usedAt: null, expiresAt: { gt: this.clock.now() } }, orderBy: { createdAt: 'desc' }, take: 500 });
    return rows.filter((r) => (r.data as any)?.workspaceId === wsId);
  }

  private async seats(wsId: string): Promise<{ used: number; limit: number | null; plan: string | null }> {
    const used = (await this.prisma.appMember.count({ where: { workspaceId: wsId } })) + (await this.openInvites(wsId)).length;
    if (!this.cfg.plans) return { used, limit: null, plan: null };
    const w = await this.db.findUnique({ where: { id: wsId } });
    const plan = (w?.[this.cfg.plans.field] as string | null) ?? null;
    return { used, limit: (plan && this.cfg.plans.limits[plan]?.seats) ?? null, plan };
  }

  async members(actor: Actor, wsId: string) {
    const me = await this.member(actor, wsId);
    const rows = await this.prisma.appMember.findMany({ where: { workspaceId: wsId }, orderBy: { createdAt: 'asc' } });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, email: true, firstName: true, lastName: true, isActive: true } });
    const custom = this.cfg.customRoles ? await this.prisma.appWorkspaceRole.findMany({ where: { workspaceId: wsId }, orderBy: { name: 'asc' } }) : [];
    const manage = this.cfg.manage.includes(me.role);
    return {
      data: rows.map((r) => {
        const u = users.find((x) => x.id === r.userId);
        return {
          userId: r.userId,
          name: u ? `${u.firstName} ${u.lastName}`.trim() : '',
          email: manage ? u?.email : undefined,
          active: !!u?.isActive,
          role: r.role,
          roleLabel: this.label(r.role),
          customRoleId: r.customRoleId,
          customRole: custom.find((c) => c.id === r.customRoleId)?.name ?? null,
          joinedAt: r.createdAt,
          you: r.userId === actor.id,
        };
      }),
      invites: manage ? (await this.openInvites(wsId)).map((i) => ({ id: i.id, email: i.email, role: (i.data as any).role, roleLabel: this.label((i.data as any).role), expiresAt: i.expiresAt, createdAt: i.createdAt })) : [],
      seats: await this.seats(wsId),
      roles: this.cfg.roles.map((r) => ({ value: r, label: this.label(r) })),
      customRoles: custom.map((c) => ({ value: c.id, label: c.name, base: c.base })),
      you: { role: me.role, manage, owner: me.role === this.owner() },
    };
  }

  async invite(actor: Actor, wsId: string, body: { email?: unknown; role?: unknown }) {
    const me = await this.manager(actor, wsId);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email)) throw bad('email', 'Enter a valid email address');
    const role = String(body.role ?? '');
    if (!this.cfg.roles.includes(role)) throw bad('role', 'Choose a workspace role');
    if (role === this.owner() && me.role !== this.owner()) throw bad('role', `Only an ${this.label(this.owner()).toLowerCase()} can invite another`);
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing && (await this.prisma.appMember.findUnique({ where: { workspaceId_userId: { workspaceId: wsId, userId: existing.id } } }))) throw bad('email', 'Already a member');
    const open = (await this.openInvites(wsId)).filter((i) => i.email === email);
    // KH3: a plan's seats count members and invitations still open
    const seats = await this.seats(wsId);
    if (seats.limit !== null && seats.used - open.length >= seats.limit) {
      throw new ConflictException({ message: `The ${seats.plan ?? ''} plan has ${seats.limit} seats, all taken: upgrade to invite more people`.replace('  ', ' '), statusCode: 409, code: 'PLAN_LIMIT', seats });
    }
    if (open.length) await this.prisma.appToken.updateMany({ where: { id: { in: open.map((o) => o.id) } }, data: { usedAt: this.clock.now() } });
    const w = await this.db.findUnique({ where: { id: wsId } });
    const by = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { firstName: true, lastName: true } });
    const raw = randomBytes(24).toString('base64url');
    const wsName = String(w?.[this.cfg.nameField] ?? 'a workspace');
    await this.prisma.appToken.create({
      data: { kind: 'invite', email, tokenHash: sha256(raw), data: { role, workspaceId: wsId, workspaceName: wsName }, expiresAt: new Date(this.clock.now().getTime() + INVITE_MS), createdById: actor.id },
    });
    const inviter = `${by?.firstName ?? ''} ${by?.lastName ?? ''}`.trim() || 'Someone';
    await this.rt.outbox?.send(this.prisma as never, {
      to: email,
      subject: `${inviter} invited you to ${wsName}`,
      text: `Hi,\n\n${inviter} invited you to join ${wsName} on ${this.registry.auth?.appName ?? 'the app'} as ${this.label(role)}.${existing ? ' Sign in to accept.' : ' Choose a password to start.'} The invitation works for 7 days.`,
      cta: { label: 'Accept the invitation', url: `${webUrl()}/invite/${raw}` },
      template: 'account.workspaceInvite',
    });
    return { ok: true, email, role };
  }

  async revokeInvite(actor: Actor, wsId: string, id: string) {
    await this.manager(actor, wsId);
    const r = (await this.openInvites(wsId)).find((i) => i.id === id);
    if (!r) throw new NotFoundException({ message: 'No such invitation', statusCode: 404 });
    await this.prisma.appToken.update({ where: { id }, data: { usedAt: this.clock.now(), data: { ...((r.data as object) ?? {}), revoked: true } } });
    return { ok: true };
  }

  /** Who sent this request, from its access cookie (an invitation link is opened on a public route). */
  private async signedIn(req: Request): Promise<string | null> {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) return null;
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; viewAs?: string }>(token, { secret: process.env.JWT_ACCESS_SECRET! });
      return p.viewAs ? null : p.sub;
    } catch {
      return null;
    }
  }

  async acceptInvite(t: { id: string; email: string; data: unknown; createdById: string | null }, who: { password: string; firstName: string; lastName: string }, req: Request, res: Response) {
    const d = (t.data ?? {}) as { role: string; workspaceId: string };
    const ws = await this.db.findUnique({ where: { id: d.workspaceId } });
    if (!ws) throw new NotFoundException({ message: 'That workspace is gone', statusCode: 404, code: 'LINK_EXPIRED' });
    const existing = await this.prisma.user.findUnique({ where: { email: t.email } });
    if (existing) {
      // someone with an account accepts while signed in as that account
      const me = await this.signedIn(req);
      if (me !== existing.id) throw new ForbiddenException({ message: `Sign in as ${t.email} to accept this invitation`, statusCode: 403, code: 'SIGN_IN_TO_ACCEPT', email: t.email });
    }
    const spent = await this.prisma.appToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: this.clock.now() } });
    if (spent.count !== 1) throw new NotFoundException({ message: 'This link has expired or was already used', statusCode: 404, code: 'LINK_EXPIRED' });
    const seats = await this.seats(d.workspaceId);
    // an invitation counted as a seat while open; it is a member now
    void seats;
    let userId = existing?.id;
    if (!userId) {
      const created = await this.auth.createUser({ email: t.email, password: who.password, firstName: who.firstName, lastName: who.lastName, role: 'USER' });
      userId = created.id;
      await this.prisma.appAccount.create({ data: { userId, emailVerifiedAt: this.clock.now() } });
    }
    await this.prisma.appMember.upsert({ where: { workspaceId_userId: { workspaceId: d.workspaceId, userId } }, create: { workspaceId: d.workspaceId, userId, role: d.role, invitedById: t.createdById }, update: {} });
    this.forget(userId);
    this.setCookie(res, d.workspaceId);
    await this.prisma.appSecurityEvent.create({ data: { userId, actorId: t.createdById, kind: 'joinedWorkspace', data: { workspace: d.workspaceId, role: d.role } } });
    if (existing) return { ok: true, joined: d.workspaceId, role: d.role };
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const s = await (this.auth as unknown as { issueSession(u: unknown): Promise<any> }).issueSession(user);
    const { setAuthCookies } = await import('../../../auth/auth.cookies');
    setAuthCookies(res, { ...s, secure: process.env.COOKIE_SECURE === 'true' });
    return { user: s.user, expiresAt: s.accessExpiresAt, joined: d.workspaceId, role: d.role };
  }

  async changeMember(actor: Actor, wsId: string, userId: string, body: { role?: unknown; customRoleId?: unknown }) {
    const me = await this.manager(actor, wsId);
    const m = await this.prisma.appMember.findUnique({ where: { workspaceId_userId: { workspaceId: wsId, userId } } });
    if (!m) throw new NotFoundException({ message: 'No such member', statusCode: 404 });
    const data: Record<string, unknown> = {};
    if (body.role !== undefined && body.role !== m.role) {
      const role = String(body.role);
      if (!this.cfg.roles.includes(role)) throw bad('role', 'Choose a workspace role');
      const owner = this.owner();
      if ((role === owner || m.role === owner) && me.role !== owner) throw bad('role', `Only an ${this.label(owner).toLowerCase()} can change who owns the workspace`);
      if (m.role === owner && (await this.prisma.appMember.count({ where: { workspaceId: wsId, role: owner } })) <= 1) throw new ConflictException({ message: `A workspace needs an ${this.label(owner).toLowerCase()}: make someone else one first`, statusCode: 409 });
      data.role = role;
      data.customRoleId = null;
    }
    if (body.customRoleId !== undefined) {
      if (!this.cfg.customRoles) throw bad('customRoleId', 'This app has no custom roles');
      if (body.customRoleId === null) data.customRoleId = null;
      else {
        const c = await this.prisma.appWorkspaceRole.findFirst({ where: { id: String(body.customRoleId), workspaceId: wsId } });
        if (!c) throw bad('customRoleId', 'No such role');
        if (m.role === this.owner()) throw bad('customRoleId', 'An owner keeps every ability');
        data.customRoleId = c.id;
        data.role = c.base;
      }
    }
    if (Object.keys(data).length) await this.prisma.appMember.update({ where: { id: m.id }, data });
    this.forget(userId);
    return { ok: true };
  }

  async removeMember(actor: Actor, wsId: string, userId: string) {
    const me = await this.member(actor, wsId);
    const self = userId === actor.id;
    if (!self && !this.cfg.manage.includes(me.role)) throw new ForbiddenException({ message: 'Only a workspace manager can remove people', statusCode: 403 });
    const m = await this.prisma.appMember.findUnique({ where: { workspaceId_userId: { workspaceId: wsId, userId } } });
    if (!m) throw new NotFoundException({ message: 'No such member', statusCode: 404 });
    const owner = this.owner();
    if (m.role === owner && !self && me.role !== owner) throw new ForbiddenException({ message: `Only an ${this.label(owner).toLowerCase()} can remove another`, statusCode: 403 });
    if (m.role === owner && (await this.prisma.appMember.count({ where: { workspaceId: wsId, role: owner } })) <= 1) throw new ConflictException({ message: `A workspace needs an ${this.label(owner).toLowerCase()}: make someone else one first`, statusCode: 409 });
    await this.prisma.appMember.delete({ where: { id: m.id } });
    this.forget(userId);
    return { ok: true };
  }

  // ── A11: roles a workspace defines ──────────────────────────────────────────

  /** Every ability the spec gives a workspace role: what a custom role may take away. */
  abilities(base: string) {
    const out: { ability: string; entity: string; verb: string }[] = [];
    for (const meta of this.registry.entities.values()) {
      if (!meta.tenant) continue;
      for (const verb of ['list', 'detail', 'create', 'update', 'delete'] as const) if (meta.access[verb].includes(base)) out.push({ ability: `${meta.name}:${verb}`, entity: meta.name, verb });
    }
    return out;
  }

  async roles(actor: Actor, wsId: string) {
    await this.member(actor, wsId);
    if (!this.cfg.customRoles) throw new NotFoundException({ message: 'This app has no custom roles', statusCode: 404 });
    const rows = await this.prisma.appWorkspaceRole.findMany({ where: { workspaceId: wsId }, orderBy: { name: 'asc' } });
    return { data: rows, bases: this.cfg.roles.slice(1).map((r) => ({ value: r, label: this.label(r), abilities: this.abilities(r) })) };
  }

  private async ownerOf(actor: Actor, wsId: string) {
    const m = await this.member(actor, wsId);
    if (m.role !== this.owner()) throw new ForbiddenException({ message: `Only an ${this.label(this.owner()).toLowerCase()} defines roles`, statusCode: 403 });
    if (!this.cfg.customRoles) throw new NotFoundException({ message: 'This app has no custom roles', statusCode: 404 });
  }

  private roleData(body: { name?: unknown; base?: unknown; deny?: unknown }, partial: boolean) {
    const data: Record<string, unknown> = {};
    if (!partial || body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 64) throw bad('name', 'Name the role');
      data.name = body.name.trim();
    }
    if (!partial || body.base !== undefined) {
      if (!this.cfg.roles.slice(1).includes(String(body.base))) throw bad('base', 'Choose the role it starts from');
      data.base = String(body.base);
    }
    if (!partial || body.deny !== undefined) {
      const base = String(data.base ?? body.base ?? '');
      const allowed = new Set(this.abilities(base).map((a) => a.ability));
      const deny = Array.isArray(body.deny) ? body.deny.map(String) : [];
      const unknown = deny.filter((x) => !allowed.has(x));
      if (unknown.length && base) throw bad('deny', `Not abilities of this role: ${unknown.join(', ')}`);
      data.deny = [...new Set(deny)];
    }
    return data;
  }

  async addRole(actor: Actor, wsId: string, body: any) {
    await this.ownerOf(actor, wsId);
    const data = this.roleData(body ?? {}, false);
    return this.prisma.appWorkspaceRole.create({ data: { workspaceId: wsId, name: data.name as string, base: data.base as string, deny: data.deny as string[] } }).catch((e: { code?: string }) => {
      if (e?.code === 'P2002') throw bad('name', 'A role with this name exists');
      throw e;
    });
  }

  async editRole(actor: Actor, wsId: string, id: string, body: any) {
    await this.ownerOf(actor, wsId);
    const r = await this.prisma.appWorkspaceRole.findFirst({ where: { id, workspaceId: wsId } });
    if (!r) throw new NotFoundException({ message: 'No such role', statusCode: 404 });
    const data = this.roleData({ base: r.base, ...(body ?? {}) }, true);
    const updated = await this.prisma.appWorkspaceRole.update({ where: { id }, data: data as never });
    if (data.base) await this.prisma.appMember.updateMany({ where: { customRoleId: id }, data: { role: data.base as string } });
    this.cache.clear();
    return updated;
  }

  async removeRole(actor: Actor, wsId: string, id: string) {
    await this.ownerOf(actor, wsId);
    const r = await this.prisma.appWorkspaceRole.findFirst({ where: { id, workspaceId: wsId } });
    if (!r) throw new NotFoundException({ message: 'No such role', statusCode: 404 });
    await this.prisma.appMember.updateMany({ where: { customRoleId: id }, data: { customRoleId: null } });
    await this.prisma.appWorkspaceRole.delete({ where: { id } });
    this.cache.clear();
    return { ok: true };
  }
}

@Controller('workspaces')
export class WorkspacesController {
  constructor(private t: TenancyService) {}

  @Public() @Post('sign-up') @HttpCode(200) signUp(@Body() b: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    return this.t.signUp(b ?? {}, res);
  }
  @Get() mine(@CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.t.mine(u, req);
  }
  @Get('current') current(@CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.t.current(u, req);
  }
  @Post() @HttpCode(200) create(@CurrentUser() u: AuthUser, @Body() b: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    return this.t.create(u, b ?? {}, res);
  }
  @Post(':id/switch') @HttpCode(200) switch(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return this.t.switch(u, id, res);
  }
  @Delete(':id') close(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.t.close(u, id);
  }
  @Get(':id/members') members(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.t.members(u, id);
  }
  @Post(':id/invites') @HttpCode(200) invite(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.t.invite(u, id, b ?? {});
  }
  @Delete(':id/invites/:inviteId') revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('inviteId') inviteId: string) {
    return this.t.revokeInvite(u, id, inviteId);
  }
  @Patch(':id/members/:userId') change(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('userId') userId: string, @Body() b: any) {
    return this.t.changeMember(u, id, userId, b ?? {});
  }
  @Delete(':id/members/:userId') remove(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('userId') userId: string) {
    return this.t.removeMember(u, id, userId);
  }
  @Get(':id/roles') roles(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.t.roles(u, id);
  }
  @Post(':id/roles') @HttpCode(200) addRole(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.t.addRole(u, id, b);
  }
  @Patch(':id/roles/:roleId') editRole(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('roleId') roleId: string, @Body() b: any) {
    return this.t.editRole(u, id, roleId, b);
  }
  @Delete(':id/roles/:roleId') removeRole(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('roleId') roleId: string) {
    return this.t.removeRole(u, id, roleId);
  }
}

// ── P23: paying for a plan ───────────────────────────────────────────────────────

/**
 * A workspace pays for a priced plan by card, monthly (on the plan's billing day, or the day it was taken). The card is
 * kept by the payment gateway (the simulated one, until a provider is set up): only its token, brand and last four
 * digits are stored. A renewal that fails marks the workspace past due — its owners are told, and nothing in it can be
 * changed until a card that works is given (it is charged at once). Cancelling keeps the plan to the end of what was
 * paid for, then the workspace goes back to the free plan.
 *
 *   GET  /workspaces/:id/billing                     the plan, the plans, the subscription and its charges (managers)
 *   POST /workspaces/:id/billing/subscribe { plan, card }   take a priced plan (its first month charged now) — owners
 *   POST /workspaces/:id/billing/card { card }        another card (a workspace past due is charged with it at once)
 *   POST /workspaces/:id/billing/cancel               stop at the end of the period
 */
@Injectable()
export class BillingService {
  private readonly log = new Logger('Billing');
  private standing = new Map<string, { pastDue: boolean; at: number }>();

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private clock: Clock,
    private tenancy: TenancyService,
    private gateway: PaymentGateway,
  ) {
    rt.workers.push({ name: 'billing', run: (asOf) => this.renew(asOf) });
  }

  private get plans() {
    const p = this.registry.tenancy?.plans;
    if (!p || !Object.values(p.limits).some((l) => l.priceCents)) throw new NotFoundException({ message: 'This app has no paid plans', statusCode: 404 });
    return p;
  }

  private freePlan(): string {
    return Object.entries(this.plans.limits).find(([, l]) => !l.priceCents)![0];
  }

  /** Is this workspace's payment past due (cached for a few seconds)? */
  async pastDue(wsId: string): Promise<boolean> {
    const hit = this.standing.get(wsId);
    if (hit && Date.now() - hit.at < 5_000) return hit.pastDue;
    const s = (this.prisma as any).appSubscription ? await this.prisma.appSubscription.findUnique({ where: { workspaceId: wsId }, select: { status: true } }) : null;
    const pastDue = s?.status === 'past_due';
    this.standing.set(wsId, { pastDue, at: Date.now() });
    return pastDue;
  }

  /** The renewal after `from`: the plan's billing day of the next month, or the same day next month. */
  private nextDate(from: Date): Date {
    const day = this.plans.billingDay;
    const d = new Date(from);
    if (day) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, day, 6));
    const want = d.getUTCDate();
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(want, last), d.getUTCHours(), d.getUTCMinutes()));
  }

  private async setPlan(wsId: string, plan: string) {
    const meta = this.registry.entity(this.registry.tenancy!.entity);
    const field = this.plans.field;
    await this.prisma.$transaction((tx) => this.rt.write.update(tx as never, { actor: SYSTEM_ACTOR, depth: 0, cause: 'billing' }, meta.name, wsId, () => (tx as any)[meta.delegate].update({ where: { id: wsId }, data: { [field]: plan } })), TX_OPTS);
  }

  private async owner(actor: Actor, wsId: string) {
    const m = (await this.tenancy.memberships(actor.id)).find((x) => x.workspaceId === wsId);
    if (!m) throw new NotFoundException({ message: 'No such workspace', statusCode: 404 });
    if (m.role !== this.registry.tenancy!.roles[0]) throw new ForbiddenException({ message: 'Only an owner pays for the workspace', statusCode: 403 });
  }

  async view(actor: Actor, wsId: string) {
    const m = (await this.tenancy.memberships(actor.id)).find((x) => x.workspaceId === wsId);
    if (!m || !this.registry.tenancy!.manage.includes(m.role)) throw new NotFoundException({ message: 'No such workspace', statusCode: 404 });
    const meta = this.registry.entity(this.registry.tenancy!.entity);
    const ws = await (this.prisma as any)[meta.delegate].findUnique({ where: { id: wsId } });
    const sub = await this.prisma.appSubscription.findUnique({ where: { workspaceId: wsId } });
    const charges = await this.prisma.appSubscriptionCharge.findMany({ where: { workspaceId: wsId }, orderBy: { createdAt: 'desc' }, take: 24 });
    return {
      plan: ws?.[this.plans.field] ?? null,
      plans: Object.entries(this.plans.limits).map(([value, l]) => ({ value, seats: l.seats ?? null, priceCents: l.priceCents ?? 0 })),
      currency: this.registry.currency,
      subscription: sub ? { plan: sub.plan, priceCents: sub.priceCents, status: sub.status, card: { brand: sub.cardBrand, last4: sub.cardLast4 }, nextChargeAt: sub.nextChargeAt, failedAt: sub.failedAt } : null,
      charges: charges.map((c) => ({ id: c.id, plan: c.plan, amountCents: c.amountCents, status: c.status, reference: c.reference, message: c.message, periodStart: c.periodStart, periodEnd: c.periodEnd, at: c.createdAt })),
      owner: m.role === this.registry.tenancy!.roles[0],
    };
  }

  private card(b: { card?: unknown }) {
    const c = (b.card ?? {}) as Record<string, unknown>;
    return { number: String(c.number ?? ''), expMonth: Number(c.expMonth), expYear: Number(c.expYear), cvc: String(c.cvc ?? ''), name: typeof c.name === 'string' ? c.name : undefined };
  }

  private async keepCard(b: { card?: unknown }) {
    try {
      return await this.gateway.save(this.card(b));
    } catch (err) {
      if (err instanceof InvalidCardError) throw new BadRequestException({ message: err.message, statusCode: 400, errors: [{ path: ['card', 'number'], message: err.message }] });
      throw err;
    }
  }

  /** One charge for one period, recorded whichever way it went. */
  private async charge(wsId: string, plan: string, amountCents: number, token: string, periodStart: Date, periodEnd: Date) {
    const r = await this.gateway.chargeSaved({ amountCents, currency: this.registry.currency, token, reference: `SUB-${wsId.slice(-6)}` });
    await this.prisma.appSubscriptionCharge.create({ data: { workspaceId: wsId, plan, amountCents, status: r.approved ? 'paid' : 'failed', reference: r.reference || null, message: r.message.slice(0, 255), periodStart, periodEnd } });
    return r;
  }

  async subscribe(actor: Actor, wsId: string, b: { plan?: unknown; card?: unknown }) {
    await this.owner(actor, wsId);
    const plan = String(b.plan ?? '');
    const price = this.plans.limits[plan]?.priceCents;
    if (!price) throw new BadRequestException({ message: 'Choose a paid plan', statusCode: 400, errors: [{ path: ['plan'], message: 'Choose a paid plan' }] });
    const kept = await this.keepCard(b);
    const now = this.clock.now();
    const next = this.nextDate(now);
    const r = await this.charge(wsId, plan, price, kept.token, now, next);
    if (!r.approved) throw new HttpException({ message: r.message, statusCode: 402, code: r.code, errors: [{ path: ['card', 'number'], message: r.message }] }, HttpStatus.PAYMENT_REQUIRED);
    await this.prisma.appSubscription.upsert({
      where: { workspaceId: wsId },
      create: { workspaceId: wsId, plan, priceCents: price, status: 'active', cardToken: kept.token, cardBrand: kept.brand, cardLast4: kept.last4, periodStart: now, nextChargeAt: next },
      update: { plan, priceCents: price, status: 'active', cardToken: kept.token, cardBrand: kept.brand, cardLast4: kept.last4, periodStart: now, nextChargeAt: next, failedAt: null, failures: 0 },
    });
    await this.setPlan(wsId, plan);
    this.standing.delete(wsId);
    return this.view(actor, wsId);
  }

  async changeCard(actor: Actor, wsId: string, b: { card?: unknown }) {
    await this.owner(actor, wsId);
    const sub = await this.prisma.appSubscription.findUnique({ where: { workspaceId: wsId } });
    if (!sub) throw new NotFoundException({ message: 'This workspace pays for nothing yet', statusCode: 404 });
    const kept = await this.keepCard(b);
    if (sub.status === 'past_due') {
      // the period it couldn't pay for, charged now with the new card
      const r = await this.charge(wsId, sub.plan, sub.priceCents, kept.token, sub.nextChargeAt, this.nextDate(sub.nextChargeAt));
      if (!r.approved) throw new HttpException({ message: r.message, statusCode: 402, code: r.code, errors: [{ path: ['card', 'number'], message: r.message }] }, HttpStatus.PAYMENT_REQUIRED);
      await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { cardToken: kept.token, cardBrand: kept.brand, cardLast4: kept.last4, status: 'active', periodStart: sub.nextChargeAt, nextChargeAt: this.nextDate(sub.nextChargeAt), failedAt: null, failures: 0 } });
    } else await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { cardToken: kept.token, cardBrand: kept.brand, cardLast4: kept.last4 } });
    this.standing.delete(wsId);
    return this.view(actor, wsId);
  }

  async cancel(actor: Actor, wsId: string) {
    await this.owner(actor, wsId);
    const sub = await this.prisma.appSubscription.findUnique({ where: { workspaceId: wsId } });
    if (!sub || sub.status === 'ended') throw new NotFoundException({ message: 'This workspace pays for nothing', statusCode: 404 });
    if (sub.status === 'past_due') {
      // nothing more to pay for: back to the free plan now
      await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { status: 'ended' } });
      await this.setPlan(wsId, this.freePlan());
    } else await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { status: 'canceled' } });
    this.standing.delete(wsId);
    return this.view(actor, wsId);
  }

  /** Renewals that are due: charged (a failure makes the workspace past due and tells its owners); cancellations end. */
  async renew(asOf: Date): Promise<{ renewed: number; failed: number; ended: number }> {
    const out = { renewed: 0, failed: 0, ended: 0 };
    if (!(this.prisma as any).appSubscription || !this.registry.tenancy?.plans) return out;
    const due = await this.prisma.appSubscription.findMany({ where: { status: { in: ['active', 'canceled'] }, nextChargeAt: { lte: asOf } }, take: 200 });
    for (const sub of due) {
      try {
        if (sub.status === 'canceled') {
          await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { status: 'ended' } });
          await this.setPlan(sub.workspaceId, this.freePlan());
          out.ended++;
          continue;
        }
        const end = this.nextDate(sub.nextChargeAt);
        const r = await this.charge(sub.workspaceId, sub.plan, sub.priceCents, sub.cardToken, sub.nextChargeAt, end);
        if (r.approved) {
          await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { periodStart: sub.nextChargeAt, nextChargeAt: end, failures: 0, failedAt: null } });
          out.renewed++;
        } else {
          await this.prisma.appSubscription.update({ where: { id: sub.id }, data: { status: 'past_due', failedAt: asOf, failures: sub.failures + 1 } });
          await this.tellOwners(sub.workspaceId, r.message);
          out.failed++;
        }
        this.standing.delete(sub.workspaceId);
      } catch (err) {
        this.log.error(`renewal of ${sub.workspaceId}: ${(err as Error).message}`);
      }
    }
    return out;
  }

  private async tellOwners(wsId: string, why: string) {
    const owner = this.registry.tenancy!.roles[0];
    const owners = (await this.prisma.appMember.findMany({ where: { workspaceId: wsId, role: owner }, select: { userId: true } })).map((m) => m.userId);
    if (!owners.length) return;
    const meta = this.registry.entity(this.registry.tenancy!.entity);
    const ws = await (this.prisma as any)[meta.delegate].findUnique({ where: { id: wsId } });
    const name = String(ws?.[this.registry.tenancy!.nameField] ?? 'Your workspace');
    await this.prisma.$transaction((tx) =>
      this.rt.notify(tx as never, { users: owners }, { title: `${name}: the payment for its plan failed`, body: `${why} Update the card to keep working: until then nothing in ${name} can be changed.`, kind: 'billing', channels: this.rt.outbox ? ['app', 'email'] : ['app'] }),
    );
  }
}

@Controller('workspaces/:id/billing')
export class BillingController {
  constructor(private billing: BillingService) {}

  @Get() view(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.billing.view(u, id);
  }
  @Post('subscribe') @HttpCode(200) subscribe(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.billing.subscribe(u, id, b ?? {});
  }
  @Post('card') @HttpCode(200) card(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.billing.changeCard(u, id, b ?? {});
  }
  @Post('cancel') @HttpCode(200) cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.billing.cancel(u, id);
  }
}

/**
 * Puts each signed-in request in its workspace: the active one (`actor.ws`), and the role held there in place of the
 * account's own (kept as `globalRole`), except on the account routes, which go by the account's role.
 */
@Injectable()
export class TenancyInterceptor implements NestInterceptor {
  constructor(
    private t: TenancyService,
    private billing: BillingService,
  ) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: Actor }>();
    const u = req.user;
    if (!u?.id) return next.handle();
    const m = this.t.activeFor(await this.t.memberships(u.id), req);
    if (!m) return next.handle();
    u.ws = m.workspaceId;
    const path = req.originalUrl.split('?')[0];
    if (!/\/apis\/v1\/(auth|admin|workspaces)(\/|$)/.test(path)) {
      u.globalRole = u.role;
      u.role = m.role;
      if (m.deny.length) u.deny = m.deny;
      // P23: a workspace whose payment failed is read only until a card that works is given
      if (req.method !== 'GET' && !/\/apis\/v1\/(notifications|live)(\/|$)/.test(path) && this.t.cfgHasPrices() && (await this.billing.pastDue(m.workspaceId))) {
        throw new HttpException({ message: "This workspace's payment failed: an owner updates the card, then everything can be changed again", statusCode: 402, code: 'PAST_DUE' }, HttpStatus.PAYMENT_REQUIRED);
      }
    }
    return next.handle();
  }
}
