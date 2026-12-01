/**
 * U1–U9, U11, A9 (`backend.auth`): the account lifecycle and user admin, for every generated app that asks for it.
 *
 * Signing in still ends in the base project's `AuthService` (one way to issue a session, one hashing path). This
 * feature puts a step in front of `POST /auth/login` (a confirmed address when the role needs one, a two-factor code
 * when the account has it on) and follows each signed-in device from there.
 *
 *   POST /auth/forgot { email }                       a reset link by email (the answer never says whether the address has an account)
 *   GET  /auth/links/:token                           what a link is for, before it is used (reset, invite, verify, magic)
 *   POST /auth/reset { token, password }              a new password; every other device is signed out
 *   POST /auth/verify { token }                       confirm an address (a new sign-up's, or a changed one)
 *   POST /auth/verify/resend { email }
 *   POST /auth/magic { email } · POST /auth/magic/sign-in { token }
 *   POST /auth/two-factor { ticket, code | recoveryCode }   the second step of a sign-in
 *   GET  /auth/account · PATCH /auth/account { firstName, lastName, locale, timeZone, theme, prefs }
 *   POST /auth/account/password { current, password } · POST /auth/account/email { email, password }
 *   GET  /auth/account/export · DELETE /auth/account { password }
 *   POST /auth/two-factor/setup · /enable { code } · /disable { password, code } · /recovery { password }
 *   GET  /auth/sessions · DELETE /auth/sessions/:id · POST /auth/sessions/sign-out-others
 *   GET  /auth/events                                  this account's security log
 *   POST /auth/invites { email, role, firstName?, lastName? } · GET /auth/invites · DELETE /auth/invites/:id
 *   POST /auth/invites/accept { token, password, firstName, lastName }
 *   POST /auth/view-as/end
 *   GET  /admin/users · PATCH /admin/users/:id { role, isActive, firstName, lastName }
 *   POST /admin/users/:id/reset · /sign-out · /view-as · GET /admin/users/:id/events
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
  NestMiddleware,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Observable } from 'rxjs';
import { ACCESS_COOKIE, REFRESH_COOKIE, setAuthCookies } from '../../../auth/auth.cookies';
import { AuthService } from '../../../auth/auth.service';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { SessionCheckInterceptor } from '../../context';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { ScopeService } from '../../scope';
import type { Actor, AuthConfig, Tx } from '../../types';
import { matchStep, newSecret, otpauthUri, recoveryCodes, sha256 } from './totp';

export type { AuthConfig } from '../../types';

const HOUR = 3_600_000;
const TTL = { reset: HOUR, verify: 48 * HOUR, email: 24 * HOUR, invite: 7 * 24 * HOUR, magic: 15 * 60_000, twofactor: 5 * 60_000 } as const;
type Kind = keyof typeof TTL;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD = 8;

/** The claims of a JWT, read without checking it (the guard already has; this only reads `iat`, `jti`, `viewAs`). */
export function claims(token?: string | null): Record<string, any> | null {
  if (!token) return null;
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

const accessTokenOf = (req: Request) => req.cookies?.[ACCESS_COOKIE] ?? (/^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ''))?.[1] || null);
const ipOf = (req: Request) => (String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.ip || req.socket?.remoteAddress || '').slice(0, 64) || null;
const secure = () => process.env.COOKIE_SECURE === 'true';
const webUrl = () => (process.env.APP_WEB_URL ?? `http://localhost:${Number(process.env.PORT ?? 3001) - 1}`).replace(/\/$/, '');
const gone = () => new NotFoundException({ message: 'This link has expired or was already used', statusCode: 404, code: 'LINK_EXPIRED' });
const bad = (path: string, message: string) => new BadRequestException({ message, statusCode: 400, errors: [{ path: [path], message }] });

function checkPassword(pw: unknown, path = 'password'): string {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw bad(path, `Use at least ${MIN_PASSWORD} characters`);
  if (Buffer.byteLength(pw) > 72) throw bad(path, 'Use at most 72 characters');
  return pw;
}

interface UserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  passwordHash: string;
}

@Injectable()
export class AccountService {
  private readonly log = new Logger('Account');
  private readonly jwt = new JwtService({});

  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private registry: AppRegistry,
    private rt: Runtime,
    private clock: Clock,
    private scope: ScopeService,
    private sessionCheck: SessionCheckInterceptor,
  ) {
    rt.account = {
      signedUp: (tx, user) => this.signedUp(tx, user),
      mustVerify: (role) => this.cfg.verify.includes(role),
    };
  }

  get cfg(): AuthConfig {
    const c = this.registry.auth;
    if (!c) throw new NotFoundException({ message: 'Accounts are not set up in this app', statusCode: 404 });
    return c;
  }

  private now(): Date {
    return this.clock.now();
  }

  // ── links and tickets ───────────────────────────────────────────────────────

  private async issue(kind: Kind, email: string, o: { userId?: string | null; data?: Record<string, unknown>; by?: string | null } = {}, tx: Tx = this.prisma as never): Promise<string> {
    const raw = randomBytes(24).toString('base64url');
    await tx.appToken.create({
      data: { kind, email: email.toLowerCase(), userId: o.userId ?? null, tokenHash: sha256(raw), data: (o.data ?? undefined) as never, expiresAt: new Date(this.now().getTime() + TTL[kind]), createdById: o.by ?? null },
    });
    return raw;
  }

  /** The link's row if it is still good; `use` spends it (once, even when two requests race). */
  private async redeem(kinds: Kind[], raw: unknown, use: boolean) {
    if (typeof raw !== 'string' || raw.length < 16) throw gone();
    const t = await this.prisma.appToken.findUnique({ where: { tokenHash: sha256(raw) } });
    if (!t || !kinds.includes(t.kind as Kind) || t.usedAt || t.expiresAt <= this.now()) throw gone();
    if (use) {
      const spent = await this.prisma.appToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: this.now() } });
      if (spent.count !== 1) throw gone();
    }
    return t;
  }

  private async mail(to: string, subject: string, text: string, cta: { label: string; url: string }, template: string, tx: Tx = this.prisma as never) {
    if (!this.rt.outbox) {
      this.log.warn(`no Outbox in this app: "${subject}" to ${to} was not sent`);
      return;
    }
    await this.rt.outbox.send(tx, { to, subject, text, cta, template: `account.${template}` });
  }

  async event(userId: string, kind: string, o: { actorId?: string | null; ip?: string | null; data?: Record<string, unknown> } = {}, tx: Tx = this.prisma as never) {
    await tx.appSecurityEvent.create({ data: { userId, kind, actorId: o.actorId ?? null, ip: o.ip ?? null, data: (o.data ?? undefined) as never, at: this.now() } });
  }

  /** This account's row, made if it has none yet: an account that existed before (seeded, invited) has a confirmed address. */
  private account(userId: string) {
    return this.prisma.appAccount.upsert({ where: { userId }, create: { userId, emailVerifiedAt: this.now() }, update: {} });
  }

  // ── sessions ────────────────────────────────────────────────────────────────

  /** Sign this account in on this device: the base project's session, its cookies, and a row for the device. */
  async startSession(user: UserRow, req: Request, res: Response, extra: Record<string, unknown> = {}) {
    // tokens carry their time in whole seconds: one issued in the second every device was signed out would count as
    // from before it, so a new session waits for the next second (only ever after a reset or "sign out everywhere")
    const cut = (await this.prisma.appAccount.findUnique({ where: { userId: user.id }, select: { sessionsValidAfter: true } }))?.sessionsValidAfter?.getTime();
    if (cut && Math.floor(Date.now() / 1000) * 1000 < cut) await new Promise((r) => setTimeout(r, Math.ceil(cut / 1000) * 1000 - Date.now() + 5));
    const s = await (this.auth as unknown as { issueSession(u: unknown): Promise<any> }).issueSession(user);
    setAuthCookies(res, { ...s, secure: secure() });
    const jti = claims(s.refreshToken)?.jti;
    if (jti) {
      await this.prisma.appSession.create({ data: { userId: user.id, jti, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 255) || null, ip: ipOf(req), createdAt: this.now(), lastSeenAt: this.now() } });
    }
    await this.event(user.id, 'signIn', { ip: ipOf(req), data: extra.method ? { method: extra.method } : undefined });
    const roles = [user.role, ...((await this.rt.tenancy?.rolesOf(user.id)) ?? [])];
    const twoFactorSetup = roles.some((r) => this.cfg.twoFactor.require.includes(r)) && !(await this.prisma.appAccount.findUnique({ where: { userId: user.id } }))?.totpEnabledAt;
    return { user: s.user, expiresAt: s.accessExpiresAt, ...(twoFactorSetup ? { twoFactorSetup: true } : {}) };
  }

  /** Every device signed out (refresh tokens revoked; access tokens issued before now stop counting). */
  async endSessions(userId: string, keepJti?: string | null) {
    const now = new Date();
    await this.prisma.refreshToken.updateMany({ where: { userId, revoked: false, ...(keepJti ? { id: { not: keepJti } } : {}) }, data: { revoked: true } });
    await this.prisma.appSession.updateMany({ where: { userId, endedAt: null, ...(keepJti ? { jti: { not: keepJti } } : {}) }, data: { endedAt: this.now() } });
    if (!keepJti) await this.prisma.appAccount.upsert({ where: { userId }, create: { userId, emailVerifiedAt: this.now(), sessionsValidAfter: now }, update: { sessionsValidAfter: now } });
    this.sessionCheck.forget(userId);
    AccountInterceptor.forget(userId);
  }

  /** Sign out everywhere but here: the others end, and this device gets a fresh session issued after the cut-off. */
  private async keepOnlyThis(user: UserRow, req: Request, res: Response) {
    await this.endSessions(user.id);
    const old = claims(req.cookies?.[REFRESH_COOKIE])?.jti;
    const s = await this.startSession(user, req, res);
    if (old) await this.prisma.appSession.updateMany({ where: { jti: old }, data: { endedAt: this.now() } });
    return s;
  }

  // ── signing in ──────────────────────────────────────────────────────────────

  private async findUser(email: string): Promise<UserRow | null> {
    const e = email.trim().toLowerCase();
    return ((await this.prisma.user.findUnique({ where: { email: e } })) ?? (await this.prisma.user.findFirst({ where: { email: email.trim() } }))) as UserRow | null;
  }

  /** `POST /auth/login`, in front of the base project's: a confirmed address, then a second step when it is on. */
  async login(req: Request, res: Response) {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) throw bad('email', 'Enter your email and password');
    const user = await this.findUser(email);
    if (!user || !user.isActive || !bcrypt.compareSync(password, user.passwordHash)) throw new UnauthorizedException('Invalid email or password');
    return this.afterFirstFactor(user, req, res, 'password');
  }

  private async afterFirstFactor(user: UserRow, req: Request, res: Response, method: string) {
    const acct = await this.prisma.appAccount.findUnique({ where: { userId: user.id } });
    if (acct && !acct.emailVerifiedAt && this.cfg.verify.includes(user.role)) {
      throw new ForbiddenException({ message: 'Confirm your email address first: we sent you a link', statusCode: 403, code: 'VERIFY_EMAIL', email: user.email });
    }
    if (acct?.totpEnabledAt && this.cfg.twoFactor.offered) {
      const ticket = await this.issue('twofactor', user.email, { userId: user.id, data: { method } });
      return { twoFactor: { ticket, expiresAt: new Date(this.now().getTime() + TTL.twofactor) } };
    }
    return this.startSession(user, req, res, { method });
  }

  async secondFactor(body: { ticket?: unknown; code?: unknown; recoveryCode?: unknown }, req: Request, res: Response) {
    if (typeof body.ticket !== 'string') throw gone();
    const t = await this.prisma.appToken.findUnique({ where: { tokenHash: sha256(body.ticket) } });
    if (!t || t.kind !== 'twofactor' || t.usedAt || t.expiresAt <= this.now() || !t.userId) throw gone();
    const acct = await this.prisma.appAccount.findUnique({ where: { userId: t.userId } });
    const user = (await this.prisma.user.findUnique({ where: { id: t.userId } })) as UserRow | null;
    if (!acct?.totpSecret || !acct.totpEnabledAt || !user?.isActive) throw gone();
    const ok = await this.checkSecondFactor(acct, body.code, body.recoveryCode);
    if (!ok) {
      // five wrong codes and this sign-in has to start again
      const n = t.attempts + 1;
      await this.prisma.appToken.update({ where: { id: t.id }, data: { attempts: n, ...(n >= 5 ? { usedAt: this.now() } : {}) } });
      await this.event(user.id, 'twoFactorFailed', { ip: ipOf(req) });
      throw new UnauthorizedException({ message: n >= 5 ? 'Too many wrong codes: sign in again' : 'That code is not right', statusCode: 401, code: n >= 5 ? 'LINK_EXPIRED' : 'BAD_CODE' });
    }
    const spent = await this.prisma.appToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: this.now() } });
    if (spent.count !== 1) throw gone();
    return this.startSession(user, req, res, { method: `${(t.data as any)?.method ?? 'password'}+totp` });
  }

  /** A current code (each step works once) or an unused recovery code (spent). */
  private async checkSecondFactor(acct: { userId: string; totpSecret: string | null; totpLastStep: number | null; recoveryCodes: unknown }, code: unknown, recovery: unknown): Promise<boolean> {
    if (typeof recovery === 'string' && recovery.trim()) {
      const h = sha256(recovery.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const left = (Array.isArray(acct.recoveryCodes) ? acct.recoveryCodes : []) as string[];
      if (!left.includes(h)) return false;
      await this.prisma.appAccount.update({ where: { userId: acct.userId }, data: { recoveryCodes: left.filter((x) => x !== h) } });
      await this.event(acct.userId, 'recoveryCodeUsed', { data: { left: left.length - 1 } });
      return true;
    }
    if (!acct.totpSecret || typeof code !== 'string') return false;
    const step = matchStep(acct.totpSecret, code);
    if (step === null || (acct.totpLastStep !== null && step <= acct.totpLastStep)) return false;
    const claimed = await this.prisma.appAccount.updateMany({ where: { userId: acct.userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return claimed.count === 1;
  }

  // ── reset, confirm, magic links ─────────────────────────────────────────────

  async forgot(email: unknown) {
    if (!this.cfg.reset) throw new NotFoundException({ message: 'Password reset is not available', statusCode: 404 });
    if (typeof email !== 'string' || !EMAIL.test(email.trim())) throw bad('email', 'Enter a valid email address');
    const user = await this.findUser(email);
    if (user?.isActive) await this.sendReset(user);
    // the same answer whether or not there is an account, so the form can't be used to find out who has one
    return { ok: true };
  }

  private async sendReset(user: UserRow, by?: string | null) {
    // one link a minute per account is plenty
    const recent = await this.prisma.appToken.count({ where: { kind: 'reset', userId: user.id, createdAt: { gt: new Date(this.now().getTime() - 60_000) } } });
    if (recent) return;
    const token = await this.issue('reset', user.email, { userId: user.id, by });
    await this.mail(
      user.email,
      `Reset your ${this.cfg.appName} password`,
      `Hi ${user.firstName || 'there'},\n\nSomeone asked to reset the password for ${user.email}. The link works once, for the next hour.\n\nIf it wasn't you, ignore this email: your password stays as it is.`,
      { label: 'Choose a new password', url: `${webUrl()}/reset/${token}` },
      'reset',
    );
    await this.event(user.id, 'resetRequested', { actorId: by ?? null });
  }

  async peek(raw: string) {
    const t = await this.redeem(['reset', 'verify', 'email', 'invite', 'magic'], raw, false);
    const d = (t.data ?? {}) as Record<string, any>;
    const by = t.createdById ? await this.prisma.user.findUnique({ where: { id: t.createdById }, select: { firstName: true, lastName: true } }) : null;
    return {
      kind: t.kind,
      email: t.email,
      expiresAt: t.expiresAt,
      ...(t.kind === 'invite' ? { hasAccount: !!(await this.prisma.user.findUnique({ where: { email: t.email }, select: { id: true } })), role: d.role, roleLabel: (d.workspaceId ? this.registry.tenancy?.roleLabels[d.role] : this.cfg.roleLabels[d.role]) ?? d.role, invitedBy: by ? `${by.firstName} ${by.lastName}`.trim() : null, firstName: d.firstName ?? '', lastName: d.lastName ?? '', workspace: d.workspaceName ?? null } : {}),
    };
  }

  async reset(body: { token?: unknown; password?: unknown }, req: Request, res: Response) {
    const password = checkPassword(body.password);
    const t = await this.redeem(['reset'], body.token, true);
    const user = (await this.prisma.user.findUnique({ where: { id: t.userId ?? '' } })) as UserRow | null;
    if (!user?.isActive) throw gone();
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: bcrypt.hashSync(password, 10) } });
    // the link came by email, so the address is confirmed too
    await this.prisma.appAccount.upsert({ where: { userId: user.id }, create: { userId: user.id, emailVerifiedAt: this.now() }, update: { emailVerifiedAt: this.now() } });
    await this.endSessions(user.id);
    await this.event(user.id, 'passwordReset', { ip: ipOf(req) });
    return this.afterFirstFactor({ ...user, isActive: true }, req, res, 'reset');
  }

  /** A new sign-up (registration): its account row, and a confirmation link when its role must confirm. */
  async signedUp(tx: Tx, user: { id: string; email: string; role: string; firstName: string }) {
    const verify = this.registry.auth?.verify.includes(user.role);
    await tx.appAccount.create({ data: { userId: user.id, emailVerifiedAt: verify ? null : this.now() } });
    if (verify) await this.sendVerify(user, tx);
  }

  private async sendVerify(user: { id: string; email: string; firstName: string }, tx: Tx = this.prisma as never) {
    const token = await this.issue('verify', user.email, { userId: user.id }, tx);
    await this.mail(
      user.email,
      `Confirm your email for ${this.cfg.appName}`,
      `Hi ${user.firstName || 'there'},\n\nConfirm this is your address to finish setting up your account. The link works for 48 hours.`,
      { label: 'Confirm my email', url: `${webUrl()}/verify/${token}` },
      'verify',
      tx,
    );
  }

  async resendVerify(email: unknown) {
    if (typeof email !== 'string' || !EMAIL.test(email.trim())) throw bad('email', 'Enter a valid email address');
    const user = await this.findUser(email);
    const acct = user ? await this.prisma.appAccount.findUnique({ where: { userId: user.id } }) : null;
    if (user?.isActive && acct && !acct.emailVerifiedAt) {
      const recent = await this.prisma.appToken.count({ where: { kind: 'verify', userId: user.id, createdAt: { gt: new Date(this.now().getTime() - 60_000) } } });
      if (!recent) await this.sendVerify(user);
    }
    return { ok: true };
  }

  async verify(raw: unknown) {
    const t = await this.redeem(['verify', 'email'], raw, true);
    if (!t.userId) throw gone();
    if (t.kind === 'email') {
      const taken = await this.prisma.user.findFirst({ where: { email: t.email, NOT: { id: t.userId } }, select: { id: true } });
      if (taken) throw new ConflictException({ message: 'That address belongs to another account now', statusCode: 409 });
      const before = await this.prisma.user.findUnique({ where: { id: t.userId }, select: { email: true } });
      await this.prisma.user.update({ where: { id: t.userId }, data: { email: t.email } });
      await this.prisma.appAccount.update({ where: { userId: t.userId }, data: { pendingEmail: null, emailVerifiedAt: this.now() } });
      await this.event(t.userId, 'emailChanged', { data: { from: before?.email, to: t.email } });
      return { ok: true, email: t.email, changed: true };
    }
    await this.prisma.appAccount.upsert({ where: { userId: t.userId }, create: { userId: t.userId, emailVerifiedAt: this.now() }, update: { emailVerifiedAt: this.now() } });
    await this.event(t.userId, 'emailVerified');
    return { ok: true, email: t.email };
  }

  async magic(email: unknown) {
    if (!this.cfg.magicLink) throw new NotFoundException({ message: 'Email sign-in links are not available', statusCode: 404 });
    if (typeof email !== 'string' || !EMAIL.test(email.trim())) throw bad('email', 'Enter a valid email address');
    const user = await this.findUser(email);
    if (user?.isActive) {
      const recent = await this.prisma.appToken.count({ where: { kind: 'magic', userId: user.id, createdAt: { gt: new Date(this.now().getTime() - 60_000) } } });
      if (!recent) {
        const token = await this.issue('magic', user.email, { userId: user.id });
        await this.mail(user.email, `Your ${this.cfg.appName} sign-in link`, `Hi ${user.firstName || 'there'},\n\nUse this link to sign in. It works once, for the next 15 minutes.\n\nIf you didn't ask for it, ignore this email.`, { label: 'Sign in', url: `${webUrl()}/magic/${token}` }, 'magic');
      }
    }
    return { ok: true };
  }

  async magicSignIn(raw: unknown, req: Request, res: Response) {
    if (!this.cfg.magicLink) throw gone();
    const t = await this.redeem(['magic'], raw, true);
    const user = (await this.prisma.user.findUnique({ where: { id: t.userId ?? '' } })) as UserRow | null;
    if (!user?.isActive) throw gone();
    // the link came by email: the address is confirmed
    await this.prisma.appAccount.upsert({ where: { userId: user.id }, create: { userId: user.id, emailVerifiedAt: this.now() }, update: { emailVerifiedAt: this.now() } });
    return this.afterFirstFactor(user, req, res, 'magic');
  }

  // ── my account ──────────────────────────────────────────────────────────────

  private async me(actor: Actor): Promise<UserRow> {
    const u = (await this.prisma.user.findUnique({ where: { id: actor.id } })) as UserRow | null;
    if (!u?.isActive) throw new UnauthorizedException();
    return u;
  }

  private assertPassword(user: UserRow, pw: unknown, path = 'password') {
    if (typeof pw !== 'string' || !bcrypt.compareSync(pw, user.passwordHash)) throw bad(path, 'That password is not right');
  }

  async overview(actor: Actor, req: Request) {
    const u = await this.me(actor);
    const a = await this.prisma.appAccount.findUnique({ where: { userId: u.id } });
    const left = Array.isArray(a?.recoveryCodes) ? (a!.recoveryCodes as unknown[]).length : 0;
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role,
      roleLabel: this.cfg.roleLabels[u.role] ?? u.role,
      verified: !a || !!a.emailVerifiedAt,
      pendingEmail: a?.pendingEmail ?? null,
      twoFactor: { enabled: !!a?.totpEnabledAt, required: this.cfg.twoFactor.require.includes(u.role), offered: this.cfg.twoFactor.offered, recoveryLeft: left },
      preferences: { locale: a?.locale ?? null, timeZone: a?.timeZone ?? null, theme: a?.theme ?? null, ...((a?.prefs as object) ?? {}) },
      features: { magicLink: this.cfg.magicLink, deleteAccount: this.cfg.deleteAccount, reset: this.cfg.reset },
      viewAs: claims(accessTokenOf(req))?.viewAs ? true : undefined,
    };
  }

  async update(actor: Actor, body: Record<string, unknown>) {
    const u = await this.me(actor);
    const name = (k: 'firstName' | 'lastName') => {
      const v = body[k];
      if (v === undefined) return undefined;
      if (typeof v !== 'string' || (k === 'firstName' && !v.trim()) || v.length > 80) throw bad(k, k === 'firstName' ? 'Enter your first name' : 'At most 80 characters');
      return v.trim();
    };
    const data = { firstName: name('firstName'), lastName: name('lastName') };
    if (data.firstName !== undefined || data.lastName !== undefined) await this.prisma.user.update({ where: { id: u.id }, data: Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) });
    const pref: Record<string, unknown> = {};
    if (body.locale !== undefined) {
      if (body.locale !== null && (typeof body.locale !== 'string' || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(body.locale))) throw bad('locale', 'Choose a language');
      pref.locale = body.locale;
    }
    if (body.timeZone !== undefined) {
      if (body.timeZone !== null) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: String(body.timeZone) });
        } catch {
          throw bad('timeZone', 'Choose a time zone');
        }
      }
      pref.timeZone = body.timeZone;
    }
    if (body.theme !== undefined) {
      if (body.theme !== null && !['light', 'dark', 'system'].includes(String(body.theme))) throw bad('theme', 'Choose light, dark or system');
      pref.theme = body.theme;
    }
    if (body.prefs !== undefined) {
      if (typeof body.prefs !== 'object' || body.prefs === null || Array.isArray(body.prefs) || JSON.stringify(body.prefs).length > 4000) throw bad('prefs', 'Preferences must be a small object');
      const a = await this.prisma.appAccount.findUnique({ where: { userId: u.id } });
      pref.prefs = { ...((a?.prefs as object) ?? {}), ...(body.prefs as object) };
    }
    if (Object.keys(pref).length) await this.prisma.appAccount.upsert({ where: { userId: u.id }, create: { userId: u.id, emailVerifiedAt: this.now(), ...pref } as never, update: pref as never });
    return { ok: true };
  }

  async changePassword(actor: Actor, body: { current?: unknown; password?: unknown }, req: Request, res: Response) {
    const u = await this.me(actor);
    this.assertPassword(u, body.current, 'current');
    const pw = checkPassword(body.password);
    if (bcrypt.compareSync(pw, u.passwordHash)) throw bad('password', 'Choose a password you are not using now');
    await this.prisma.user.update({ where: { id: u.id }, data: { passwordHash: bcrypt.hashSync(pw, 10) } });
    await this.event(u.id, 'passwordChanged', { ip: ipOf(req) });
    // every other device signs in again; this one carries on
    return this.keepOnlyThis(u, req, res);
  }

  async changeEmail(actor: Actor, body: { email?: unknown; password?: unknown }) {
    const u = await this.me(actor);
    this.assertPassword(u, body.password);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email)) throw bad('email', 'Enter a valid email address');
    if (email === u.email.toLowerCase()) throw bad('email', 'That is your address now');
    if (await this.prisma.user.findUnique({ where: { email } })) throw bad('email', 'Another account uses that address');
    await this.prisma.appAccount.upsert({ where: { userId: u.id }, create: { userId: u.id, emailVerifiedAt: this.now(), pendingEmail: email }, update: { pendingEmail: email } });
    const token = await this.issue('email', email, { userId: u.id });
    await this.mail(email, `Confirm your new email for ${this.cfg.appName}`, `Hi ${u.firstName || 'there'},\n\nConfirm this address to use it for your account. Until then your old address (${u.email}) still works.`, { label: 'Confirm my new email', url: `${webUrl()}/verify/${token}` }, 'email');
    await this.mail(u.email, `Your ${this.cfg.appName} email is changing`, `Hi ${u.firstName || 'there'},\n\nSomeone asked to change your account's address to ${email}. If it wasn't you, change your password now.`, { label: 'Open my account', url: `${webUrl()}/account` }, 'emailNotice');
    await this.event(u.id, 'emailChangeRequested', { data: { to: email } });
    return { ok: true, pendingEmail: email };
  }

  async setupTwoFactor(actor: Actor) {
    if (!this.cfg.twoFactor.offered) throw new NotFoundException({ message: 'Two-factor sign-in is not available', statusCode: 404 });
    const u = await this.me(actor);
    const a = await this.account(u.id);
    if (a.totpEnabledAt) throw new ConflictException({ message: 'Two-factor sign-in is already on', statusCode: 409 });
    const secret = newSecret();
    await this.prisma.appAccount.update({ where: { userId: u.id }, data: { totpSecret: secret, totpLastStep: null } });
    return { secret, uri: otpauthUri(secret, u.email, this.cfg.appName) };
  }

  async enableTwoFactor(actor: Actor, code: unknown, req: Request) {
    const u = await this.me(actor);
    const a = await this.account(u.id);
    if (a.totpEnabledAt) throw new ConflictException({ message: 'Two-factor sign-in is already on', statusCode: 409 });
    if (!a.totpSecret) throw bad('code', 'Start the setup first');
    const step = matchStep(a.totpSecret, String(code ?? ''));
    if (step === null) throw bad('code', 'That code is not right: check the time on your phone and try the next one');
    const { codes, hashes } = recoveryCodes();
    await this.prisma.appAccount.update({ where: { userId: u.id }, data: { totpEnabledAt: this.now(), totpLastStep: step, recoveryCodes: hashes } });
    AccountInterceptor.forget(u.id);
    await this.event(u.id, 'twoFactorOn', { ip: ipOf(req) });
    return { recoveryCodes: codes };
  }

  async disableTwoFactor(actor: Actor, body: { password?: unknown; code?: unknown }, req: Request) {
    const u = await this.me(actor);
    if (this.cfg.twoFactor.require.includes(u.role)) throw new ForbiddenException({ message: 'Your role must keep two-factor sign-in on', statusCode: 403 });
    this.assertPassword(u, body.password);
    const a = await this.account(u.id);
    if (!a.totpEnabledAt) return { ok: true };
    if (!(await this.checkSecondFactor(a, body.code, undefined))) throw bad('code', 'That code is not right');
    await this.prisma.appAccount.update({ where: { userId: u.id }, data: { totpEnabledAt: null, totpSecret: null, totpLastStep: null, recoveryCodes: [] } });
    AccountInterceptor.forget(u.id);
    await this.event(u.id, 'twoFactorOff', { ip: ipOf(req) });
    return { ok: true };
  }

  async newRecoveryCodes(actor: Actor, password: unknown) {
    const u = await this.me(actor);
    this.assertPassword(u, password);
    const a = await this.account(u.id);
    if (!a.totpEnabledAt) throw new ConflictException({ message: 'Turn two-factor sign-in on first', statusCode: 409 });
    const { codes, hashes } = recoveryCodes();
    await this.prisma.appAccount.update({ where: { userId: u.id }, data: { recoveryCodes: hashes } });
    await this.event(u.id, 'recoveryCodesRenewed');
    return { recoveryCodes: codes };
  }

  async sessions(actor: Actor, req: Request) {
    const current = claims(req.cookies?.[REFRESH_COOKIE])?.jti;
    const rows = await this.prisma.appSession.findMany({ where: { userId: actor.id, endedAt: null }, orderBy: { lastSeenAt: 'desc' }, take: 50 });
    // a device whose refresh token has run out is gone, whether or not it said goodbye
    const live = await this.prisma.refreshToken.findMany({ where: { id: { in: rows.map((r) => r.jti) }, revoked: false, expiresAt: { gt: new Date() } }, select: { id: true } });
    const ok = new Set(live.map((l) => l.id));
    return { data: rows.filter((r) => ok.has(r.jti)).map((r) => ({ id: r.id, userAgent: r.userAgent, ip: r.ip, createdAt: r.createdAt, lastSeenAt: r.lastSeenAt, current: r.jti === current })) };
  }

  async endSession(actor: Actor, id: string) {
    const s = await this.prisma.appSession.findFirst({ where: { id, userId: actor.id, endedAt: null } });
    if (!s) throw new NotFoundException({ message: 'No such session', statusCode: 404 });
    await this.prisma.refreshToken.updateMany({ where: { id: s.jti }, data: { revoked: true } });
    await this.prisma.appSession.update({ where: { id }, data: { endedAt: this.now() } });
    await this.event(actor.id, 'sessionEnded', { data: { session: id } });
    return { ok: true };
  }

  async signOutOthers(actor: Actor, req: Request, res: Response) {
    const u = await this.me(actor);
    await this.event(u.id, 'signedOutOthers', { ip: ipOf(req) });
    return this.keepOnlyThis(u, req, res);
  }

  async events(userId: string) {
    const rows = await this.prisma.appSecurityEvent.findMany({ where: { userId }, orderBy: { at: 'desc' }, take: 100 });
    const actors = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x && x !== userId))];
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: actors } }, select: { id: true, firstName: true, lastName: true } })).map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
    return { data: rows.map((r) => ({ id: r.id, kind: r.kind, at: r.at, ip: r.ip, by: r.actorId && r.actorId !== userId ? (names.get(r.actorId) ?? null) : null, data: r.data })) };
  }

  /** U7: everything this account owns, as one JSON file (what its role may read of it). */
  async export(actor: Actor) {
    const u = await this.me(actor);
    const a = await this.prisma.appAccount.findUnique({ where: { userId: u.id } });
    const records: Record<string, unknown[]> = {};
    for (const meta of this.registry.entities.values()) {
      if (!meta.scopes[actor.role] || !meta.access.list.includes(actor.role)) continue;
      const where = await this.scope.where(this.prisma as never, meta, actor);
      const rows = (await (this.prisma as any)[meta.delegate].findMany({ where, take: 1000, orderBy: { createdAt: 'asc' } })) as Record<string, unknown>[];
      const hidden = this.scope.hiddenFor(meta, actor);
      if (rows.length) records[meta.name] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !hidden.includes(k))));
    }
    await this.event(u.id, 'dataExported');
    return {
      exportedAt: new Date().toISOString(),
      app: this.cfg.appName,
      account: { email: u.email, firstName: u.firstName, lastName: u.lastName, role: u.role, preferences: { locale: a?.locale, timeZone: a?.timeZone, theme: a?.theme, ...((a?.prefs as object) ?? {}) } },
      records,
      securityLog: (await this.events(u.id)).data,
    };
  }

  /** U7: the account closes: signed out everywhere, its name and address cleared (its records stay, unnamed). */
  async deleteMe(actor: Actor, password: unknown, res: Response) {
    if (!this.cfg.deleteAccount) throw new NotFoundException({ message: 'Accounts are closed by an admin here', statusCode: 404 });
    const u = await this.me(actor);
    this.assertPassword(u, password);
    if (u.role === 'ADMIN' && (await this.prisma.user.count({ where: { role: 'ADMIN' as never, isActive: true } })) <= 1) {
      throw new ConflictException({ message: 'You are the only admin: make someone else an admin first', statusCode: 409 });
    }
    await this.prisma.user.update({ where: { id: u.id }, data: { isActive: false, email: `deleted+${u.id}@invalid.local`, firstName: 'Deleted', lastName: 'account', passwordHash: bcrypt.hashSync(randomBytes(24).toString('hex'), 4) } });
    await this.prisma.appAccount.upsert({ where: { userId: u.id }, create: { userId: u.id }, update: { totpSecret: null, totpEnabledAt: null, recoveryCodes: [], pendingEmail: null, prefs: undefined } });
    await this.endSessions(u.id);
    await this.event(u.id, 'accountDeleted');
    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: '/apis/v1/auth' });
    return { ok: true };
  }

  // ── invitations ─────────────────────────────────────────────────────────────

  async invite(actor: Actor, body: { email?: unknown; role?: unknown; firstName?: unknown; lastName?: unknown }) {
    const c = this.cfg;
    if (!c.invite.by.includes(actor.role)) throw new ForbiddenException({ message: 'You cannot invite people', statusCode: 403 });
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email)) throw bad('email', 'Enter a valid email address');
    const role = String(body.role ?? '');
    if (!c.invite.roles.includes(role) || (role === 'ADMIN' && actor.role !== 'ADMIN')) throw bad('role', 'Choose a role you may give');
    if (await this.prisma.user.findUnique({ where: { email } })) throw bad('email', 'This person already has an account');
    // a new invitation replaces any still open for the address
    const open = await this.prisma.appToken.findMany({ where: { kind: 'invite', email, usedAt: null }, select: { id: true, data: true } });
    const stale = open.filter((o) => !(o.data as any)?.workspaceId).map((o) => o.id);
    if (stale.length) await this.prisma.appToken.updateMany({ where: { id: { in: stale } }, data: { usedAt: this.now() } });
    const by = await this.me(actor);
    const str = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : '');
    const token = await this.issue('invite', email, { by: actor.id, data: { role, firstName: str(body.firstName), lastName: str(body.lastName) } });
    const inviter = `${by.firstName} ${by.lastName}`.trim();
    await this.mail(
      email,
      `${inviter} invited you to ${c.appName}`,
      `Hi${str(body.firstName) ? ` ${str(body.firstName)}` : ''},\n\n${inviter} invited you to join ${c.appName} as ${c.roleLabels[role] ?? role}. Choose a password to start. The invitation works for 7 days.`,
      { label: 'Accept the invitation', url: `${webUrl()}/invite/${token}` },
      'invite',
    );
    return { ok: true, email, role };
  }

  async invites(actor: Actor) {
    const admin = this.cfg.admin.includes(actor.role);
    if (!admin && !this.cfg.invite.by.includes(actor.role)) throw new ForbiddenException({ message: 'You cannot see invitations', statusCode: 403 });
    const rows = await this.prisma.appToken.findMany({ where: { kind: 'invite', usedAt: null, expiresAt: { gt: this.now() }, ...(admin ? {} : { createdById: actor.id }) }, orderBy: { createdAt: 'desc' }, take: 200 });
    return { data: rows.filter((r) => !(r.data as any)?.workspaceId).map((r) => ({ id: r.id, email: r.email, role: (r.data as any)?.role, roleLabel: this.cfg.roleLabels[(r.data as any)?.role] ?? (r.data as any)?.role, createdAt: r.createdAt, expiresAt: r.expiresAt })) };
  }

  async revokeInvite(actor: Actor, id: string) {
    const r = await this.prisma.appToken.findFirst({ where: { id, kind: 'invite', usedAt: null } });
    if (!r || (!this.cfg.admin.includes(actor.role) && r.createdById !== actor.id)) throw new NotFoundException({ message: 'No such invitation', statusCode: 404 });
    await this.prisma.appToken.update({ where: { id }, data: { usedAt: this.now(), data: { ...((r.data as object) ?? {}), revoked: true } } });
    return { ok: true };
  }

  async accept(body: { token?: unknown; password?: unknown; firstName?: unknown; lastName?: unknown }, req: Request, res: Response) {
    const peeked = await this.redeem(['invite'], body.token, false);
    const d = (peeked.data ?? {}) as Record<string, any>;
    const hasAccount = !!(await this.prisma.user.findUnique({ where: { email: peeked.email }, select: { id: true } }));
    // someone who already has an account joins a workspace as themselves: no password or name to give
    const password = hasAccount && d.workspaceId ? '' : checkPassword(body.password);
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim().slice(0, 80) : '';
    if (!firstName && !(hasAccount && d.workspaceId)) throw bad('firstName', 'Enter your first name');
    const lastName = typeof body.lastName === 'string' ? body.lastName.trim().slice(0, 80) : '';
    if (this.registry.tenancy && d.workspaceId) return this.rt.tenancy!.acceptInvite(peeked, { password, firstName, lastName }, req, res);
    if (await this.prisma.user.findUnique({ where: { email: peeked.email } })) throw new ConflictException({ message: 'This address already has an account: sign in instead', statusCode: 409 });
    const t = await this.redeem(['invite'], body.token, true);
    const created = await this.auth.createUser({ email: t.email, password, firstName, lastName, role: String(d.role) });
    await this.prisma.appAccount.create({ data: { userId: created.id, emailVerifiedAt: this.now() } });
    await this.event(created.id, 'inviteAccepted', { actorId: t.createdById, ip: ipOf(req), data: { role: d.role } });
    const user = (await this.prisma.user.findUnique({ where: { id: created.id } })) as UserRow;
    return this.startSession(user, req, res, { method: 'invite' });
  }

  // ── user admin (A9) ─────────────────────────────────────────────────────────

  private assertAdmin(actor: Actor) {
    if (!this.cfg.admin.includes(actor.role)) throw new ForbiddenException({ message: 'Only an admin manages accounts', statusCode: 403 });
  }

  async users(actor: Actor, q: { q?: string; role?: string; active?: string; page?: string; limit?: string }) {
    this.assertAdmin(actor);
    const limit = Math.min(Math.max(Number(q.limit) || 25, 1), 100);
    const page = Math.max(Number(q.page) || 1, 1);
    const where: Record<string, unknown> = { NOT: { email: { endsWith: '@invalid.local' } } };
    if (q.role) where.role = q.role;
    if (q.active === 'true' || q.active === 'false') where.isActive = q.active === 'true';
    if (q.q?.trim()) where.OR = ['email', 'firstName', 'lastName'].map((k) => ({ [k]: { contains: q.q!.trim() } }));
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: [{ isActive: 'desc' }, { firstName: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit, select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, createdAt: true } }),
      this.prisma.user.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [accts, seen] = await Promise.all([
      this.prisma.appAccount.findMany({ where: { userId: { in: ids } } }),
      this.prisma.appSession.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _max: { lastSeenAt: true } }),
    ]);
    const acct = new Map(accts.map((a) => [a.userId, a]));
    const last = new Map(seen.map((s) => [s.userId, s._max.lastSeenAt]));
    return {
      data: rows.map((r) => ({
        ...r,
        roleLabel: this.cfg.roleLabels[r.role] ?? r.role,
        verified: !acct.get(r.id) || !!acct.get(r.id)!.emailVerifiedAt,
        twoFactor: !!acct.get(r.id)?.totpEnabledAt,
        lastSeenAt: last.get(r.id) ?? null,
        canChangeRole: this.cfg.plainRoles.includes(r.role),
      })),
      total,
      page,
      limit,
      roles: this.cfg.plainRoles.map((r) => ({ value: r, label: this.cfg.roleLabels[r] ?? r })),
      inviteRoles: this.cfg.invite.roles.map((r) => ({ value: r, label: this.cfg.roleLabels[r] ?? r })),
    };
  }

  private async target(actor: Actor, id: string): Promise<UserRow> {
    this.assertAdmin(actor);
    const u = (await this.prisma.user.findUnique({ where: { id } })) as UserRow | null;
    if (!u || u.email.endsWith('@invalid.local')) throw new NotFoundException({ message: 'No such account', statusCode: 404 });
    return u;
  }

  private async assertNotLastAdmin(u: UserRow) {
    if (u.role !== 'ADMIN' || !u.isActive) return;
    if ((await this.prisma.user.count({ where: { role: 'ADMIN' as never, isActive: true } })) <= 1) throw new ConflictException({ message: 'This is the only admin: make someone else an admin first', statusCode: 409 });
  }

  async adminUpdate(actor: Actor, id: string, body: { role?: unknown; isActive?: unknown; firstName?: unknown; lastName?: unknown }, req: Request) {
    const u = await this.target(actor, id);
    const data: Record<string, unknown> = {};
    if (body.role !== undefined && body.role !== u.role) {
      const role = String(body.role);
      if (u.id === actor.id) throw bad('role', 'You cannot change your own role');
      if (!this.cfg.plainRoles.includes(role) || !this.cfg.plainRoles.includes(u.role)) throw bad('role', 'This role has its own sign-up and profile: it cannot be given here');
      await this.assertNotLastAdmin(u);
      data.role = role;
    }
    if (body.isActive !== undefined && body.isActive !== u.isActive) {
      if (typeof body.isActive !== 'boolean') throw bad('isActive', 'Yes or no');
      if (u.id === actor.id) throw bad('isActive', 'You cannot deactivate yourself');
      if (!body.isActive) await this.assertNotLastAdmin(u);
      data.isActive = body.isActive;
    }
    for (const k of ['firstName', 'lastName'] as const) {
      if (body[k] === undefined) continue;
      if (typeof body[k] !== 'string' || (k === 'firstName' && !(body[k] as string).trim())) throw bad(k, 'Enter a name');
      data[k] = (body[k] as string).trim().slice(0, 80);
    }
    if (!Object.keys(data).length) return { ok: true };
    await this.prisma.user.update({ where: { id }, data: data as never });
    // a new role or a closed account counts on the next request, on every device
    if (data.role !== undefined || data.isActive === false) await this.endSessions(id);
    if (data.role !== undefined) await this.event(id, 'roleChanged', { actorId: actor.id, ip: ipOf(req), data: { from: u.role, to: data.role } });
    if (data.isActive !== undefined) await this.event(id, data.isActive ? 'reactivated' : 'deactivated', { actorId: actor.id, ip: ipOf(req) });
    return { ok: true };
  }

  async adminReset(actor: Actor, id: string) {
    const u = await this.target(actor, id);
    if (!u.isActive) throw new ConflictException({ message: 'Reactivate the account first', statusCode: 409 });
    await this.sendReset(u, actor.id);
    return { ok: true };
  }

  async adminSignOut(actor: Actor, id: string, req: Request) {
    const u = await this.target(actor, id);
    await this.endSessions(u.id);
    await this.event(u.id, 'signedOutByAdmin', { actorId: actor.id, ip: ipOf(req) });
    return { ok: true };
  }

  /** A9 "view as": this browser reads the app as that person for 15 minutes; nothing it sends can change anything. */
  async viewAs(actor: Actor, id: string, req: Request, res: Response) {
    const u = await this.target(actor, id);
    if (u.id === actor.id || !u.isActive) throw new ConflictException({ message: 'Choose another active account', statusCode: 409 });
    if (this.cfg.admin.includes(u.role)) throw new ForbiddenException({ message: 'Admins cannot be viewed as', statusCode: 403 });
    const ttl = 15 * 60_000;
    const token = await this.jwt.signAsync({ sub: u.id, role: u.role, viewAs: actor.id }, { secret: process.env.JWT_ACCESS_SECRET!, expiresIn: '15m' as never });
    res.cookie(ACCESS_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secure(), path: '/', maxAge: ttl });
    await this.event(u.id, 'viewedAs', { actorId: actor.id, ip: ipOf(req) });
    await this.event(actor.id, 'viewAsStarted', { actorId: actor.id, ip: ipOf(req), data: { user: u.id, email: u.email } });
    return { ok: true, user: { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, fullName: `${u.firstName} ${u.lastName}`.trim(), roles: [u.role] }, expiresAt: Date.now() + ttl };
  }

  /** Back to the admin's own session (its refresh cookie never changed). */
  async endViewAs(req: Request, res: Response) {
    const s = await this.auth.rotate(req.cookies?.[REFRESH_COOKIE]);
    setAuthCookies(res, { ...s, secure: secure() });
    return { user: s.user, expiresAt: s.accessExpiresAt };
  }
}

/** The routes a person reaches signed out, and their own account's. */
@Controller('auth')
export class AccountController {
  constructor(private account: AccountService) {}

  @Public() @Post('forgot') @HttpCode(200) forgot(@Body() b: { email?: unknown }) { return this.account.forgot(b.email); }
  @Public() @Get('links/:token') peek(@Param('token') token: string) { return this.account.peek(token); }
  @Public() @Post('reset') @HttpCode(200) reset(@Body() b: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.reset(b, req, res); }
  @Public() @Post('verify') @HttpCode(200) verify(@Body() b: { token?: unknown }) { return this.account.verify(b.token); }
  @Public() @Post('verify/resend') @HttpCode(200) resend(@Body() b: { email?: unknown }) { return this.account.resendVerify(b.email); }
  @Public() @Post('magic') @HttpCode(200) magic(@Body() b: { email?: unknown }) { return this.account.magic(b.email); }
  @Public() @Post('magic/sign-in') @HttpCode(200) magicIn(@Body() b: { token?: unknown }, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.magicSignIn(b.token, req, res); }
  @Public() @Post('two-factor') @HttpCode(200) second(@Body() b: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.secondFactor(b, req, res); }
  @Public() @Post('invites/accept') @HttpCode(200) accept(@Body() b: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.accept(b, req, res); }
  @Public() @Post('view-as/end') @HttpCode(200) endViewAs(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.endViewAs(req, res); }

  @Get('account') overview(@CurrentUser() u: AuthUser, @Req() req: Request) { return this.account.overview(u, req); }
  @Patch('account') update(@CurrentUser() u: AuthUser, @Body() b: Record<string, unknown>) { return this.account.update(u, b ?? {}); }
  @Post('account/password') @HttpCode(200) password(@CurrentUser() u: AuthUser, @Body() b: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.changePassword(u, b, req, res); }
  @Post('account/email') @HttpCode(200) email(@CurrentUser() u: AuthUser, @Body() b: any) { return this.account.changeEmail(u, b); }
  @Get('account/export') export(@CurrentUser() u: AuthUser) { return this.account.export(u); }
  @Post('account/close') @HttpCode(200) close(@CurrentUser() u: AuthUser, @Body() b: { password?: unknown }, @Res({ passthrough: true }) res: Response) { return this.account.deleteMe(u, b?.password, res); }
  @Delete('account') remove(@CurrentUser() u: AuthUser, @Body() b: { password?: unknown }, @Res({ passthrough: true }) res: Response) { return this.account.deleteMe(u, b?.password, res); }
  @Post('two-factor/setup') @HttpCode(200) setup(@CurrentUser() u: AuthUser) { return this.account.setupTwoFactor(u); }
  @Post('two-factor/enable') @HttpCode(200) enable(@CurrentUser() u: AuthUser, @Body() b: { code?: unknown }, @Req() req: Request) { return this.account.enableTwoFactor(u, b.code, req); }
  @Post('two-factor/disable') @HttpCode(200) disable(@CurrentUser() u: AuthUser, @Body() b: any, @Req() req: Request) { return this.account.disableTwoFactor(u, b, req); }
  @Post('two-factor/recovery') @HttpCode(200) recovery(@CurrentUser() u: AuthUser, @Body() b: { password?: unknown }) { return this.account.newRecoveryCodes(u, b.password); }
  @Get('sessions') sessions(@CurrentUser() u: AuthUser, @Req() req: Request) { return this.account.sessions(u, req); }
  @Post('sessions/sign-out-others') @HttpCode(200) others(@CurrentUser() u: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.signOutOthers(u, req, res); }
  @Delete('sessions/:id') endOne(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.account.endSession(u, id); }
  @Get('events') events(@CurrentUser() u: AuthUser) { return this.account.events(u.id); }
  @Post('invites') @HttpCode(200) invite(@CurrentUser() u: AuthUser, @Body() b: any) { return this.account.invite(u, b ?? {}); }
  @Get('invites') invites(@CurrentUser() u: AuthUser) { return this.account.invites(u); }
  @Delete('invites/:id') revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.account.revokeInvite(u, id); }
}

/** A9: the admin's account list. */
@Controller('admin/users')
export class AdminUsersController {
  constructor(private account: AccountService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) { return this.account.users(u, q); }
  @Patch(':id') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any, @Req() req: Request) { return this.account.adminUpdate(u, id, b ?? {}, req); }
  @Post(':id/reset') @HttpCode(200) reset(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.account.adminReset(u, id); }
  @Post(':id/sign-out') @HttpCode(200) signOut(@CurrentUser() u: AuthUser, @Param('id') id: string, @Req() req: Request) { return this.account.adminSignOut(u, id, req); }
  @Post(':id/view-as') @HttpCode(200) viewAs(@CurrentUser() u: AuthUser, @Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.account.viewAs(u, id, req, res); }
  @Get(':id/events') async events(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.account['target'](u, id);
    return this.account.events(id);
  }
}

/**
 * In front of the base project's `/auth/login` (the confirmed-address and two-factor steps), and beside its
 * `/auth/refresh` and `/auth/logout` (to follow each device across token rotations).
 */
@Injectable()
export class AccountMiddleware implements NestMiddleware {
  private readonly log = new Logger('Account');

  constructor(
    private account: AccountService,
    private prisma: PrismaService,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    if (req.method !== 'POST') return next();
    const path = req.originalUrl.split('?')[0];
    if (/\/auth\/login$/.test(path)) {
      // a lockout answer (429) has already been sent by the protection in front of this
      if (res.headersSent) return;
      this.account
        .login(req, res)
        .then((body) => {
          if (!res.headersSent) res.status(200).json(body);
        })
        .catch((err: unknown) => {
          if (res.headersSent) return;
          if (err instanceof HttpException) {
            const r = err.getResponse();
            res.status(err.getStatus()).json(typeof r === 'string' ? { message: r, statusCode: err.getStatus() } : r);
          } else {
            this.log.error(err);
            res.status(500).json({ message: 'Sign-in failed', statusCode: 500 });
          }
        });
      return;
    }
    if (/\/auth\/(refresh|logout)$/.test(path)) {
      const old = claims(req.cookies?.[REFRESH_COOKIE]);
      const logout = path.endsWith('/logout');
      res.on('finish', () => {
        if (!old?.jti || res.statusCode >= 300) return;
        void (async () => {
          if (logout) {
            await this.prisma.appSession.updateMany({ where: { jti: old.jti }, data: { endedAt: new Date() } });
            return;
          }
          const set = ([] as string[]).concat((res.getHeader('set-cookie') as string[] | string | undefined) ?? []);
          const raw = set.map((c) => new RegExp(`^${REFRESH_COOKIE}=([^;]*)`).exec(c)?.[1]).find(Boolean);
          const jti = claims(raw ? decodeURIComponent(raw) : null)?.jti;
          if (!jti) return;
          const moved = await this.prisma.appSession.updateMany({ where: { jti: old.jti, endedAt: null }, data: { jti, lastSeenAt: new Date() } });
          if (!moved.count && old.sub) {
            await this.prisma.appSession.create({ data: { userId: old.sub, jti, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 255) || null, ip: ipOf(req) } });
          }
        })().catch((err) => this.log.warn(`session not followed: ${(err as Error).message}`));
      });
    }
    next();
  }
}

/**
 * On every signed-in request: an access token from before "sign out everywhere" stops counting; a "view as" session
 * can read but not change anything; and a role that must use two-factor sign-in can only reach its account settings
 * until it has.
 */
@Injectable()
export class AccountInterceptor implements NestInterceptor {
  private static cache = new Map<string, { validAfter: number; twoFactor: boolean; at: number }>();

  static forget(userId: string): void {
    AccountInterceptor.cache.delete(userId);
  }

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
  ) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: { id?: string; role?: string } }>();
    const id = req.user?.id;
    if (!id || !this.registry.auth) return next.handle();
    const path = req.originalUrl.split('?')[0];
    const token = claims(accessTokenOf(req));
    if (token?.viewAs && req.method !== 'GET' && !/\/auth\/(refresh|logout|view-as\/end)$/.test(path)) {
      throw new HttpException({ message: 'You are viewing as someone else: nothing can be changed', statusCode: 403, code: 'VIEW_AS' }, HttpStatus.FORBIDDEN);
    }
    const now = Date.now();
    let seen = AccountInterceptor.cache.get(id);
    if (!seen || now - seen.at > 5_000) {
      const a = await this.prisma.appAccount.findUnique({ where: { userId: id }, select: { sessionsValidAfter: true, totpEnabledAt: true } });
      seen = { validAfter: a?.sessionsValidAfter?.getTime() ?? 0, twoFactor: !!a?.totpEnabledAt, at: now };
      AccountInterceptor.cache.set(id, seen);
    }
    if (seen.validAfter && typeof token?.iat === 'number' && token.iat * 1000 < seen.validAfter && !token.viewAs) {
      throw new HttpException({ message: 'You were signed out: please sign in again', statusCode: 401, code: 'SESSION_ENDED' }, HttpStatus.UNAUTHORIZED);
    }
    if (!seen.twoFactor && !token?.viewAs && this.registry.auth.twoFactor.require.includes(String(req.user?.role)) && !/\/(auth|notifications|live)(\/|$)/.test(path)) {
      throw new HttpException({ message: 'Turn on two-factor sign-in to continue', statusCode: 403, code: 'TWO_FACTOR_SETUP' }, HttpStatus.FORBIDDEN);
    }
    return next.handle();
  }
}
