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
  lead: z.string().min(3).max(200).optional(),
  empty: z.string().min(3).max(200).optional(),
  custom: z.boolean().optional(),
  components: z.array(z.string()).optional(),
  map: z.strictObject({
    sections: z.array(z.strictObject({
      id: z.string().regex(/^[a-z][a-z0-9-]*$/),
      title: z.string().min(1).max(80),
      intent: z.string().min(3).max(240),
      shows: z.strictObject({ entity: z.string().min(1), fields: z.array(z.string()).max(14).default([]), filter: z.string().max(160).optional() }).optional(),
      actions: z.array(z.string()).max(8).optional(),
      links: z.array(z.string()).max(8).optional(),
      // the kit elements the section is built with (sitemap.ts checks the names against the app's usable elements)
      uses: z.array(z.string()).max(4).optional(),
    })).min(1).max(8),
  }).optional(),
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

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The page the plan made for one of the brief's screens (by key or title), if any. */
export function pageForScreen(plan: Pick<ScreensPlan, 'pages'>, screen: { key: string; title: string }): ScreenPage | undefined {
  return plan.pages.find((p) => norm(p.id) === norm(screen.key)) ?? plan.pages.find((p) => norm(p.title) === norm(screen.title));
}

/** The kit elements a brief screen of this kind is built with: a board's page is a board, a calendar's a schedule or a calendar. */
export const SCREEN_ELEMENTS: Partial<Record<string, readonly string[]>> = { board: ['board'], calendar: ['schedule', 'calendar'] };

/** The plan's pages that are the brief's board and calendar screens, with that kind. */
export function screenKinds(plan: Pick<ScreensPlan, 'pages'>, screens: readonly { key: string; title: string; kind: string }[]): Map<string, { kind: string; title: string }> {
  const out = new Map<string, { kind: string; title: string }>();
  for (const s of screens) {
    const p = SCREEN_ELEMENTS[s.kind] ? pageForScreen(plan, s) : undefined;
    if (p && !out.has(p.id)) out.set(p.id, { kind: s.kind, title: s.title });
  }
  return out;
}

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
  if (/message|chat|conversation/.test(p.id)) return 'messages';
  if (/inbox|notification/.test(p.id)) return 'inbox';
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
      ...(was?.lead ? { lead: was.lead } : {}), ...(was?.empty ? { empty: was.empty } : {}), ...(was?.custom ? { custom: true } : {}), ...(was?.components?.length ? { components: was.components } : {}),
      // its site map stays with the page (the Sitemap shows it after the build too)
      ...(was?.map ? { map: was.map } : {}),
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
