/**
 * The runtime kits — hand-written, reviewed TypeScript that every generated
 * app shares — copied verbatim into the project as `shared` [gen] files:
 *
 *   tools/modctl/runtime/api/platform/*.ts   → api/src/platform/*.ts
 *   tools/modctl/runtime/api/platform/*.prisma → api/prisma/schema/*.prisma
 *   tools/modctl/runtime/api/prisma/client.ts  → api/src/prisma/client.ts      (the app's own Prisma client)
 *   tools/modctl/runtime/api/prisma/schema.prisma → api/prisma/schema/schema.prisma (its generator block)
 *   tools/modctl/runtime/web/**              → web/src/appkit/**
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EmitFile } from '../../gen/def';
import { REPO } from '../../manifests';
import { webEngines } from '../engines';
import type { AppModel } from '../model';

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/app/emit
export const RUNTIME = join(HERE, '..', '..', '..', 'runtime');

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out;
}

/** The repo path of the template a kit file in a generated project comes from (its banner names it). */
export function kitSourceFor(path: string): string {
  if (path === 'api/prisma/schema/schema.prisma') return 'tools/modctl/runtime/api/prisma/schema.prisma';
  if (path === 'api/src/prisma/client.ts') return 'tools/modctl/runtime/api/prisma/client.ts';
  if (path.startsWith('web/src/appkit/')) return `tools/modctl/runtime/web/${path.slice('web/src/appkit/'.length)}`;
  if (path.startsWith('api/src/platform/')) return `tools/modctl/runtime/api/platform/${path.slice('api/src/platform/'.length)}`;
  if (path.startsWith('api/prisma/schema/')) {
    const file = path.slice('api/prisma/schema/'.length);
    const feature = file.replace(/\.prisma$/, '');
    if (existsSync(join(RUNTIME, 'api', 'platform', 'features', feature, file))) return `tools/modctl/runtime/api/platform/features/${feature}/${file}`;
    return `tools/modctl/runtime/api/platform/${file}`;
  }
  return path;
}

/**
 * The platform's optional features (`runtime/api/platform/features/<name>/`: a `.prisma` file, services, controllers),
 * and when an app needs each. Only those go into an app, so an app that never logs edits gets no audit table.
 */
export const FEATURES: Record<string, { needs: (m: AppModel) => boolean; providers: string[]; controllers: string[]; middleware?: string[]; interceptors?: string[] }> = {
  audit: { needs: (m) => m.entities.some((e) => e.auditLog), providers: ['AuditService'], controllers: ['AuditController'] },
  idempotency: { needs: (m) => m.procedures.some((p) => p.idempotent), providers: ['IdempotencyService'], controllers: [] },
  settings: { needs: (m) => [...m.settings.values()].some((s) => !!s.editable), providers: ['SettingsService'], controllers: ['SettingsController'] },
  schedules: { needs: (m) => m.schedules.length > 0, providers: ['ScheduleService'], controllers: [] },
  outbox: { needs: (m) => usesEmail(m), providers: ['OutboxService'], controllers: ['OutboxController'] },
  account: { needs: (m) => !!m.auth || !!m.tenancy, providers: ['AccountService'], controllers: ['AccountController', 'AdminUsersController'], middleware: ['AccountMiddleware'], interceptors: ['AccountInterceptor'] },
  comments: { needs: (m) => m.entities.some((e) => !!e.comments), providers: ['CommentsService'], controllers: ['CommentsController'] },
  // reactions and likes: drawn by the reactions element, a feed's like button or an emoji picker that reacts
  reactions: { needs: (m) => /"el"\s*:\s*"(reactions|feed)"/.test(JSON.stringify(m.frontend?.pages ?? null)) || /"el"\s*:\s*"(reactions|feed)"/.test(JSON.stringify(m.frontend?.views ?? null)), providers: ['ReactionsService'], controllers: ['ReactionsController'] },
  imports: { needs: (m) => m.entities.some((e) => !!e.import), providers: ['ImportsService'], controllers: ['ImportsController'] },
  sharing: { needs: (m) => m.entities.some((e) => !!e.share), providers: ['SharingService'], controllers: ['SharingController'] },
  views: { needs: (m) => !!m.auth || /"views":\s*true/.test(JSON.stringify(m.frontend?.pages ?? null)), providers: ['ViewsService'], controllers: ['ViewsController'] },
  tenancy: { needs: (m) => !!m.tenancy, providers: ['TenancyService', 'BillingService'], controllers: ['WorkspacesController', 'BillingController'], interceptors: ['TenancyInterceptor'] },
  jobs: { needs: (m) => m.jobs.size > 0, providers: ['JobsService'], controllers: ['JobsController'] },
  // in-app notifications: only an app that sends any (or shows a bell, a notification centre or its count) has the table
  notifications: { needs: (m) => usesNotifications(m), providers: ['NotificationService'], controllers: ['NotificationsController'] },
};

/** The steps of every workflow, procedure, hook, schedule, job and sign-up, as one string to look through. */
const allSteps = (m: AppModel) => JSON.stringify([m.workflows.map((w) => w.transitions), m.procedures.map((p) => p.steps), m.entities.map((e) => e.hooks), m.schedules.map((s) => s.steps), [...m.jobs.values()].map((j) => j.do), m.registrations.map((r) => r.after)]);

/**
 * Does the app send notifications, or show them? A notify step (in the app or by email: the people are found through
 * the notifications service), chat (a message to someone away), comments (mentions, replies), sharing, or a bell, a
 * notification centre, a notifications block or a count of them on a page.
 */
export function usesNotifications(m: AppModel): boolean {
  if (m.chat || m.entities.some((e) => !!e.comments || !!e.share)) return true;
  if (/"notify":\{/.test(allSteps(m))) return true;
  const fe = m.frontend as unknown as { navbar?: { notifications?: unknown } } | undefined;
  if (fe?.navbar?.notifications) return true;
  return /"(el|type)"\s*:\s*"(bell|notificationCenter|notifications)"|"source"\s*:\s*"notifications"/.test(JSON.stringify(m.frontend ?? null));
}

/** Does the app send email (P1): templates, an email step, or a notification by email? */
export function usesEmail(m: AppModel): boolean {
  if (m.emails.size || m.auth) return true;
  const all = allSteps(m);
  return /"email":\{/.test(all) || /"channels":\[[^\]]*"email"/.test(all);
}

/** The features this app gets: the ones its spec uses, and (sticky) every one its project already has. */
export function featuresOf(model?: AppModel): string[] {
  if (!model) return [];
  const root = join(REPO, 'gen-projects', model.name);
  return Object.entries(FEATURES)
    // once an app has a feature's tables, dropping the files would make `db push` refuse (data loss), so it stays
    .filter(([name, f]) => f.needs(model) || existsSync(join(root, 'api', 'prisma', 'schema', `${name}.prisma`)) || legacyFeature(root, name))
    .map(([name]) => name);
}

/**
 * An app generated before a feature was split out of the core kit keeps it: notifications used to live in
 * platform.prisma, and dropping that table would make `db push` refuse (data loss).
 */
function legacyFeature(root: string, name: string): boolean {
  if (name !== 'notifications') return false;
  const core = join(root, 'api', 'prisma', 'schema', 'platform.prisma');
  return existsSync(core) && /\bmodel Notification \{/.test(readFileSync(core, 'utf8'));
}

/** The prefix of an app's session cookies: its name, letters and digits only. */
export function cookieBase(model?: AppModel): string {
  return (model?.name ?? 'app').toLowerCase().replace(/[^a-z0-9]/g, '') || 'app';
}

/** api/src/auth/auth.cookies.ts with this app's own cookie names. */
function authCookies(base: string): string {
  return `import type { Response } from 'express';

// Named for this app: apps on one host (localhost:<port>) share cookies whatever the port, so a shared name would let
// one app's sign-in replace another's.
export const ACCESS_COOKIE = '${base}_access';
export const REFRESH_COOKIE = '${base}_refresh';

// The refresh cookie is scoped to the auth routes only, so it isn't sent on
// every API call. Path includes the global \`/apis/v1\` prefix.
const REFRESH_PATH = '/apis/v1/auth';

function cookieOpts(secure: boolean, maxAge: number, path: string) {
  return { httpOnly: true, sameSite: 'lax' as const, secure, path, maxAge };
}

export function setAuthCookies(
  res: Response,
  opts: { accessToken: string; refreshToken: string; accessMaxAge: number; refreshMaxAge: number; secure: boolean },
): void {
  res.cookie(ACCESS_COOKIE, opts.accessToken, cookieOpts(opts.secure, opts.accessMaxAge, '/'));
  res.cookie(REFRESH_COOKIE, opts.refreshToken, cookieOpts(opts.secure, opts.refreshMaxAge, REFRESH_PATH));
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, sameSite: 'lax', secure, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, sameSite: 'lax', secure, path: REFRESH_PATH });
}
`;
}

export function emitPlatform(model?: AppModel): EmitFile[] {
  const files: EmitFile[] = [];
  const kit = (path: string, contents: string): EmitFile => ({ path, contents, shared: true, source: kitSourceFor(path) });
  const apiDir = join(RUNTIME, 'api', 'platform');
  const features = new Set(featuresOf(model));
  for (const abs of walk(apiDir)) {
    const rel = relative(apiDir, abs).split(sep).join('/');
    const contents = readFileSync(abs, 'utf8');
    // features/<name>/…: only the ones this app has
    const feature = /^features\/([^/]+)\//.exec(rel)?.[1];
    if (feature && !features.has(feature)) continue;
    if (rel.endsWith('.prisma')) files.push(kit(`api/prisma/schema/${feature ? `${feature}.prisma` : rel}`, contents));
    else if (rel.endsWith('.ts')) files.push(kit(`api/src/platform/${rel}`, contents));
  }
  // what the platform module registers for this app's features (empty lists for an app with none)
  const used = [...features].sort();
  const all = (f: string) => [...FEATURES[f].providers, ...FEATURES[f].controllers, ...(FEATURES[f].middleware ?? []), ...(FEATURES[f].interceptors ?? [])];
  const imports = used.flatMap((f) => all(f).map((c) => `import { ${c} } from './features/${f}/${f}';`));
  // the workspace is settled first: the account check after it reads the workspace role (two-factor for owners)
  const interceptors = [...used].sort((a, b) => (a === 'tenancy' ? -1 : b === 'tenancy' ? 1 : 0)).flatMap((f) => FEATURES[f].interceptors ?? []);
  files.push({
    path: 'api/src/platform/features.ts',
    contents: `${interceptors.length ? "import { APP_INTERCEPTOR } from '@nestjs/core';\n" : ''}${imports.join('\n')}${imports.length || interceptors.length ? '\n\n' : ''}/** The platform features this app uses (${used.join(', ') || 'none'}): their services and controllers. */
export const FEATURE_PROVIDERS: any[] = [${[...used.flatMap((f) => FEATURES[f].providers), ...used.flatMap((f) => FEATURES[f].middleware ?? []), ...interceptors].join(', ')}];
export const FEATURE_CONTROLLERS = [${used.flatMap((f) => FEATURES[f].controllers).join(', ')}];
/** Middleware in front of every route, after the platform's own protections. */
export const FEATURE_MIDDLEWARE: any[] = [${used.flatMap((f) => FEATURES[f].middleware ?? []).join(', ')}];
/** Interceptors on every request, after the platform's own (the account is checked first). */
export const FEATURE_INTERCEPTORS: any[] = [${interceptors.map((i) => `{ provide: APP_INTERCEPTOR, useExisting: ${i} }`).join(', ')}];
`,
  });
  // the session cookies are named for this app: every app (and Studio's previews) runs on localhost, where cookies
  // ignore the port, so two apps sharing "access_token" sign each other out ("Session expired")
  files.push({ path: 'api/src/auth/auth.cookies.ts', contents: authCookies(cookieBase(model)) });
  const prismaDir = join(RUNTIME, 'api', 'prisma');
  files.push(kit('api/prisma/schema/schema.prisma', readFileSync(join(prismaDir, 'schema.prisma'), 'utf8')));
  files.push(kit('api/src/prisma/client.ts', readFileSync(join(prismaDir, 'client.ts'), 'utf8')));
  const webDir = join(RUNTIME, 'web');
  const engines = new Set(model ? webEngines(model) : []);
  for (const abs of walk(webDir)) {
    const rel = relative(webDir, abs).split(sep).join('/');
    if (!/\.(ts|tsx|js|css)$/.test(rel)) continue;
    // engines/<name>/…: only the engines this app draws (their packages are installed only then)
    const engine = /^engines\/([^/]+)\//.exec(rel)?.[1];
    if (engine && !engines.has(engine)) continue;
    files.push(kit(`web/src/appkit/${rel}`, readFileSync(abs, 'utf8')));
  }
  // the registry kit code loads an engine through: one entry per engine this app has
  const drawn = [...engines].sort();
  files.push({
    path: 'web/src/app-gen/engines.ts',
    contents: `import type * as React from 'react';

/** The engines this app draws (${drawn.join(', ') || 'none'}), each loaded in the browser the first time a page needs it. */
export const ENGINES: Record<string, () => Promise<{ default: React.ComponentType<any> }>> = {${drawn.length ? `\n${drawn.map((e) => `  ${JSON.stringify(e)}: () => import('@/appkit/engines/${e}'),`).join('\n')}\n` : ''}};
`,
  });
  return files;
}
