import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { badInput } from './errors';
import type { Response } from 'express';
import type { ZodType } from 'zod';
import { setAuthCookies } from '../auth/auth.cookies';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { TX_OPTS, withTxRetry } from './tx';
import type { StepCtx } from './types';

/** The registration capability's mapping, built by generated code from `kind: "registration"`. */
export interface RegistrationConfig {
  role: string;
  principal: { entity: string; delegate: string; userFk: string };
  emailField: string;
  /** `fk` + `target` (a delegate) for a relation field: the sign-up form picks a row (a clinic, a team) by its id. */
  fields: { name: string; user?: 'firstName' | 'lastName'; fk?: string; target?: string; label?: string }[];
  schema: ZodType;
  after?: (ctx: StepCtx, a: { user: any; principal: any }) => Promise<void>;
}


/**
 * Public sign-up: one transaction creates the User (hashed by the chassis
 * AuthService — one hashing path) and its principal row, runs the declared
 * `after` steps, then signs the new account in (httpOnly cookies).
 */
@Injectable()
export class RegistrationService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private rt: Runtime,
    private registry: AppRegistry,
  ) {}

  /** `name` picks one of several sign-ups (its kebab name); without it, the default one. */
  /**
   * No sign-in (`frontend.auth.auto`): the app's one person — its first active account of `role`, seeded with the
   * app — is signed in without a password, the way a link by email signs someone in. Only an app whose manifest has
   * no sign-in emits the route that calls this.
   */
  async autoSignIn(role: string, res: Response, secure: boolean) {
    const user = await this.prisma.user.findFirst({ where: { role: role as never, isActive: true }, orderBy: { createdAt: 'asc' } });
    if (!user) throw new NotFoundException({ message: 'There is nobody to open the app as yet: seed the app first', statusCode: 404 });
    const session = await (this.auth as unknown as { issueSession(u: unknown): Promise<{ user: unknown; accessExpiresAt: unknown } & Parameters<typeof setAuthCookies>[1]> }).issueSession(user);
    setAuthCookies(res, { ...session, secure });
    return { user: session.user, expiresAt: session.accessExpiresAt };
  }

  async register(body: unknown, res: Response, secure: boolean, name?: string) {
    const cfg = name === undefined ? this.registry.registration : this.registry.registrations.get(name);
    if (!cfg) throw new NotFoundException({ message: name === undefined ? 'Sign-up is not available' : `No sign-up called "${name}"`, statusCode: 404 });
    const parsed = cfg.schema.safeParse(body ?? {});
    if (!parsed.success) throw badInput(parsed.error);
    const dto = parsed.data as Record<string, unknown> & { email: string; password: string };
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException({ message: 'An account with this email already exists — sign in instead', statusCode: 409 });
    }
    const userName = (k: 'firstName' | 'lastName') => {
      const f = cfg.fields.find((x) => x.user === k);
      return f ? String(dto[f.name] ?? '').trim() : '';
    };
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const firstName = userName('firstName') || email.split('@')[0];
        const lastName = userName('lastName') || '';
        const created = await this.auth.createUser({ email, password: dto.password, firstName, lastName, role: cfg.role }, tx as never);
        // U2: the account's own row, and a link to confirm the address when the role must
        await this.rt.account?.signedUp(tx as never, { id: created.id, email, role: cfg.role, firstName });
        const actor = { id: created.id, role: cfg.role };
        const data: Record<string, unknown> = { [cfg.principal.userFk]: created.id, [cfg.emailField]: email, createdAt: this.rt.now() };
        for (const f of cfg.fields) {
          const v = dto[f.name];
          if (v === undefined || v === null || v === '') continue;
          if (f.fk && f.target) {
            // a relation is stored by its key, and must name a row that exists (S14)
            const there = await (tx as any)[f.target].findUnique({ where: { id: String(v) }, select: { id: true } });
            if (!there) throw new BadRequestException({ message: `Choose a valid ${f.label ?? f.name}`, statusCode: 400 });
            data[f.fk] = String(v);
          } else data[f.name] = v;
        }
        const meta = this.registry.entity(cfg.principal.entity);
        // the richer types into their columns, and what the server fills in (a list, `$actor`, now+P3D …)
        await this.rt.values.toData(tx as never, meta, data, 'create', actor);
        if (meta.numbering) data[meta.numbering.field] = await this.rt.number(tx, meta.name, data);
        if (meta.audit) data.createdById = data.updatedById = created.id;
        // through the write gateway (S1): the principal's hooks and invariants hold for sign-ups too
        const principal = await this.rt.write.create(tx, { actor, depth: 0, cause: 'registration' }, meta.name, () => (tx as any)[cfg.principal.delegate].create({ data }));
        if (cfg.after) {
          const user = { id: created.id, email, firstName, lastName, role: cfg.role };
          await cfg.after({ tx, rt: this.rt, actor, row: principal, input: dto, note: null, depth: 0, cause: 'registration' }, { user, principal });
        }
      }, TX_OPTS),
    );
    // a role that confirms its address first signs in from the link it was sent
    if (this.rt.account?.mustVerify(cfg.role)) return { verify: true, email };
    const session = await this.auth.login(email, dto.password);
    setAuthCookies(res, { ...session, secure });
    return { user: session.user, expiresAt: session.accessExpiresAt };
  }
}
