/**
 * The screens plan on disk (specs/<slug>/screens.json): its shape, checked with the generator's own schemas, and
 * the plan read back from a finished app (after a build or a change), so the next build starts from the app as
 * it is. No agents and no generator here: the Builder imports it too.
 */
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { PAGE_KINDS, readLead, type RawEntity, type ScreenPage, type ScreensPlan } from 'studio-shared';
import { EntitySchema, FrontendSchema, PageSchema } from '../../../tools/modctl/src/app/schema.ts';
import { readJson } from './context.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Manifest = any;

/* ---------- the plan's shape ---------- */

const F = FrontendSchema.shape;
const PlanPage = z.strictObject({
  id: PageSchema.shape.id,
  surface: z.string().min(1),
  path: PageSchema.shape.path,
  title: z.string().min(1),
  roles: z.string().optional(),
  kind: z.enum(PAGE_KINDS),
  entity: z.string().optional(),
  about: z.string().min(3).max(300),
});
const EntityKeys = z.strictObject({ api: EntitySchema.shape.api, ui: EntitySchema.shape.ui, publicWhere: EntitySchema.shape.publicWhere, detail: EntitySchema.shape.detail }).partial();
export const ScreensSchema = z.strictObject({
  pages: z.array(PlanPage).min(1),
  surfaces: F.surfaces,
  navbar: F.navbar,
  footer: F.footer,
  menus: F.menus,
  labels: F.labels,
  auth: F.auth,
  entities: z.record(z.string(), EntityKeys).optional(),
  // the page the build writes first and why: read below, and dropped (the plan still passes) when it doesn't hold
  lead: z.unknown().optional(),
}).transform(({ lead, ...plan }) => {
  const kept = readLead(plan, lead);
  return kept ? { ...plan, lead: kept } : plan;
});
/** The keys of a record the plan owns: who may do what, and what is listed, searched, shown publicly. */
export const PLAN_ENTITY_KEYS = ['api', 'ui', 'publicWhere', 'detail'];


/* ---------- reading and writing ---------- */

export const screensFile = (root: string, slug: string) => path.join(root, 'specs', slug, 'screens.json');

export function readScreens(root: string, slug: string): ScreensPlan | null {
  const file = screensFile(root, slug);
  if (!existsSync(file)) return null;
  const r = ScreensSchema.safeParse(readJson(file));
  return r.success ? (r.data as unknown as ScreensPlan) : null;
}

export function writeScreens(root: string, slug: string, plan: ScreensPlan) {
  writeFileSync(screensFile(root, slug), `${JSON.stringify(plan, null, 2)}\n`);
}

/** A page's kind, guessed from where it lives, for a page the plan didn't have (one a change added). */
function guessKind(p: { id: string; path: string }, auth: { signInPage?: string; registerPage?: string }): ScreenPage['kind'] {
  if (p.id === auth.signInPage || p.id === auth.registerPage) return 'auth';
  if (p.path.includes('[')) return 'record';
  if (/dashboard|insight|report|overview|today/.test(p.id)) return 'dashboard';
  if (/inbox|message|notification/.test(p.id)) return 'inbox';
  if (/profile|setting|account/.test(p.id)) return 'settings';
  if (/new|create|edit|add/.test(p.id)) return 'form';
  return 'content';
}

/**
 * The plan as the app now is, after a build or a change: its pages, areas (without their chrome), navigation,
 * menus, labels, sign-in and the records' keys — each page keeping what the plan said it is for.
 */
export function screensFromManifest(m: Manifest, prev: ScreensPlan | null): ScreensPlan | null {
  const fe = m?.frontend;
  if (!fe?.pages?.length || !fe.surfaces || !fe.navbar || !fe.menus || !fe.auth) return null;
  const old = new Map((prev?.pages ?? []).map((p) => [p.id, p]));
  const pages = (fe.pages as { id: string; surface: string; path: string; title?: string; roles?: string }[]).map((p): ScreenPage => {
    const was = old.get(p.id);
    const title = String(p.title ?? '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || was?.title || p.id;
    return {
      id: p.id, surface: p.surface, path: p.path, title, ...(p.roles ? { roles: p.roles } : {}),
      kind: was?.kind ?? guessKind(p, fe.auth), ...(was?.entity ? { entity: was.entity } : {}),
      about: was?.about ?? `The ${title} page`,
    };
  });
  const { demoAccounts: _drop, ...auth } = fe.auth as Record<string, unknown>;
  const lead = readLead({ pages }, prev?.lead);   // the plan follows the app, and so does what it said to write first, while that page is there
  const entities = Object.fromEntries(
    ((m.backend?.entities ?? []) as RawEntity[])
      .map((e) => [e.model, Object.fromEntries(PLAN_ENTITY_KEYS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]))] as const)
      .filter(([, keys]) => Object.keys(keys).length),
  );
  return {
    pages,
    surfaces: Object.fromEntries(Object.entries(fe.surfaces as Record<string, Record<string, unknown>>).map(([k, { chrome: _c, ...s }]) => [k, s])) as ScreensPlan['surfaces'],
    navbar: fe.navbar,
    ...(fe.footer ? { footer: fe.footer } : {}),
    menus: fe.menus,
    ...(fe.labels ? { labels: fe.labels } : {}),
    auth: auth as ScreensPlan['auth'],
    ...(Object.keys(entities).length ? { entities } : {}),
    ...(lead ? { lead } : {}),
  };
}
