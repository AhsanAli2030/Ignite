import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
  fields: { name: string; user?: 'firstName' | 'lastName' }[];
  schema: ZodType;
  after?: (ctx: StepCtx, a: { user: any; principal: any }) => Promise<void>;
}

function zodMessage(err: unknown): string {
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] })?.issues;
  return issues?.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ') || 'Invalid input';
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
  async register(body: unknown, res: Response, secure: boolean, name?: string) {
    const cfg = name === undefined ? this.registry.registration : this.registry.registrations.get(name);
    if (!cfg) throw new NotFoundException({ message: name === undefined ? 'Sign-up is not available' : `No sign-up called "${name}"`, statusCode: 404 });
    const parsed = cfg.schema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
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
        const actor = { id: created.id, role: cfg.role };
        const data: Record<string, unknown> = { [cfg.principal.userFk]: created.id, [cfg.emailField]: email, createdAt: this.rt.now() };
        for (const f of cfg.fields) if (dto[f.name] !== undefined) data[f.name] = dto[f.name];
        const meta = this.registry.entity(cfg.principal.entity);
        if (meta.numbering) data[meta.numbering.field] = await this.rt.number(tx, meta.name);
        if (meta.audit) data.createdById = data.updatedById = created.id;
        const principal = await (tx as any)[cfg.principal.delegate].create({ data });
        await this.rt.created(tx, actor, meta.name, principal.id, 'registration');
        if (cfg.after) {
          const user = { id: created.id, email, firstName, lastName, role: cfg.role };
          await cfg.after({ tx, rt: this.rt, actor, row: principal, input: dto, note: null, depth: 0, cause: 'registration' }, { user, principal });
        }
      }, TX_OPTS),
    );
    const session = await this.auth.login(email, dto.password);
    setAuthCookies(res, { ...session, secure });
    return { user: session.user, expiresAt: session.accessExpiresAt };
  }
}
