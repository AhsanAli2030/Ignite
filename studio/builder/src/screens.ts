/**
 * The screens agent: every page of an app and the way around it — its areas, navigation, menus, labels,
 * sign-in and landing pages, and each record's access and list/form fields — planned in the Spec stage (or
 * first thing in a build whose spec has none), checked by the generator against the data model with a stub
 * for every page. Its plan (specs/<slug>/screens.json) is what the page writers build, several at once.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { COMPONENTS, autoRoleOf, componentEls, mentionsAdmin, publicSiteOf, type Brief, type ComponentSpec, type PublicSite, type RawEntity, type RawRole, type RawWorkflow, type ScreensPlan } from 'studio-shared';
import { componentsForScreens, plannedComponents } from './components-plan.ts';
import { def, doneTool, reply, zodWhy, type Agent } from './agent.ts';
import { log } from './events.ts';
import { effort, model } from './models.ts';
import { Checker, pointer, stubPage, type Manifest, type Problem } from './checker.ts';
import { pageTarget } from './quality.ts';
import { compactEntities, compactWorkflows, roleWords, type SeedUser } from './context.ts';
import { elementDigest, screensPack, usableElements } from './pack.ts';
import { partialJson } from './partial-json.ts';
import { PLAN_ENTITY_KEYS, SCREEN_ELEMENTS, ScreensSchema, pageForScreen } from './screens-file.ts';
import { repairScreens, repairWords } from './screens-repair.ts';
import { appIndustryNotes } from './site/industry.ts';

export { PLAN_ENTITY_KEYS, ScreensSchema, pageForScreen, readScreens, screensFile, screensFromManifest, writeScreens } from './screens-file.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_THEME = { preset: 'default', font: 'inter' };

/* ---------- the plan, as the generator sees it ---------- */

/**
 * The screens plan says who may do what on each record, for its screens; it never widens what the data model allows (a
 * screens writer gave customers delete on paid orders and edit on picked-up tickets, QA 2026-11-27). Each operation keeps
 * only roles the data model already has for it; one the data model leaves unsaid stays as the plan wrote it.
 */
function withinAccess(model: Record<string, unknown> | undefined, plan: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(model ?? {}) };
  for (const [op, roles] of Object.entries(plan)) {
    const allowed = model?.[op];
    if (typeof allowed !== 'string' || typeof roles !== 'string') {
      if (allowed === undefined) out[op] = roles;
      continue;
    }
    const ok = new Set(allowed.split('|').map((r) => r.trim()));
    // a group (@STAFF) can't be compared by name: the data model's wins
    const kept = roles.split('|').map((r) => r.trim()).filter((r) => ok.has(r) || r === 'ADMIN');
    out[op] = kept.length ? kept.join('|') : allowed;
  }
  return out;
}

/**
 * `base` (the manifest's app, backend and look) with the plan's shell and entity keys, the seeded people as
 * demo accounts, and `pages` (a stub for each planned page unless given).
 */
// `users` stays in the signature (callers pass the seeded people), but the sign-in page no longer lists them: no demo-account cards
export function planManifest(base: Manifest, plan: ScreensPlan, _users: SeedUser[], pages?: unknown[]): Manifest {
  const fe = base?.frontend ?? {};
  const roles = (base?.backend?.roles ?? []) as RawRole[];
  const entities = ((base?.backend?.entities ?? []) as RawEntity[]).map((e) => {
    const over = plan.entities?.[e.model] as (Record<string, unknown> & { api?: Record<string, unknown> }) | undefined;
    if (!over) return e;
    return { ...e, ...over, ...(over.api ? { api: withinAccess((e as { api?: Record<string, unknown> }).api, over.api) } : {}) };
  });
  return {
    ...base,
    backend: { ...base?.backend, entities },
    frontend: {
      ...fe,
      theme: fe.theme ?? DEFAULT_THEME,
      brand: fe.brand ?? { name: base?.app?.title ?? base?.app?.name ?? 'App' },
      auth: { ...plan.auth },
      surfaces: plan.surfaces,
      navbar: plan.navbar,
      ...(plan.footer ? { footer: plan.footer } : {}),
      menus: plan.menus,
      ...(plan.labels ? { labels: plan.labels } : {}),
      pages: pages ?? plan.pages.map(stubPage),
    },
  };
}

/* ---------- the checks ---------- */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export type ScreensCtx = {
  brief: Brief;
  checker: Checker;
  /** The manifest's app, backend and look as they are now (the Spec stage holds them in memory). */
  base: () => Manifest;
  /** The workflow files by name, when they live in memory (else the checker's copy stands). */
  workflowFiles?: () => Record<string, unknown>;
  users: () => SeedUser[];
  /** The brief's administrator (the built-in ADMIN), or undefined: then ADMIN gets no page, menu, landing or access. */
  admin?: RawRole;
};

/**
 * The brief's sign-in decision on the plan: an app without sign-in opens as its one person (`auth.auto`) and has no
 * sign-up page; one with sign-in has no `auto`.
 */
export function withSignIn<P extends ScreensPlan>(plan: P, brief: Brief): P {
  const auto = autoRoleOf(brief);
  const { auto: _was, registerPage, ...rest } = plan.auth as P['auth'] & { auto?: string };
  void _was;
  return { ...plan, auth: auto ? { ...rest, auto } : { ...rest, ...(registerPage ? { registerPage } : {}) } } as P;
}

/** The quality bar `quality.ts` holds a build to, on the plan: enough pages, the right kinds, for every role. */
/**
 * The most links any one role of an area sees in its menu (a header row holds HEADER_LINKS_MAX: see views/chrome-lint.ts).
 * The same count the generator makes when it checks the area's header, from the plan's menus and the roles that may open it.
 */
export function menuLoad(plan: ScreensPlan, surface: string): { role: string; links: number } | null {
  const area = plan.surfaces[surface];
  const sections = area?.menu ? plan.menus[area.menu] : undefined;
  if (!area || !sections) return null;
  const roles = (expr?: string) => (expr ? expr.split('|').map((x) => x.trim()).filter(Boolean) : []);
  const may = (expr: string | undefined, role: string) => !roles(expr).length || roles(expr).includes(role);
  const who = area.access === 'public' ? [''] : roles(area.access).filter((r) => !r.startsWith('@'));
  let worst: { role: string; links: number } | null = null;
  for (const role of who.length ? who : ['']) {
    const links = sections.filter((x) => may(x.roles, role)).reduce((n, x) => n + x.items.filter((i) => may(i.roles, role)).length, 0);
    if (!worst || links > worst.links) worst = { role, links };
  }
  return worst;
}

/** The areas no one signs in to. */
const publicAreas = (plan: ScreensPlan) => new Set(Object.entries(plan.surfaces).filter(([, a]) => a.access === 'public').map(([id]) => id));

/**
 * The way into the app, as the person asked for it (`app.publicSite`): nothing before sign-in unless they wanted it,
 * so "/" is the sign-in page; never a marketing home they didn't ask for; and everyone lands, once signed in, on the
 * screen the brief says they start from — never back on a public page. The account menu holds the person's own
 * things only: the pages they work in are in their area's menu.
 */
export function entryProblems(plan: ScreensPlan, brief: Brief, roles: RawRole[]): string[] {
  const out: string[] = [];
  const site: PublicSite = publicSiteOf(brief);
  const open = publicAreas(plan);
  const signIn = plan.auth.signInPage;
  const publicScreens = brief.screens.filter((s) => s.kind === 'public');
  const asked = new Set(publicScreens.map((s) => pageForScreen(plan, s)?.id).filter((x): x is string => !!x));
  const outside = plan.pages.filter((p) => open.has(p.surface) && p.kind !== 'auth' && !asked.has(p.id));
  const root = Object.entries(plan.surfaces).find(([, a]) => a.basePath === '/');
  if (site === 'none') {
    // legal pages and the like may stay; anything else before sign-in wasn't asked for
    const extra = outside.filter((p) => p.kind !== 'content');
    if (extra.length) out.push(`the person wants nothing before sign-in (Public pages: none), but ${extra.slice(0, 5).map((p) => `"${p.id}"`).join(', ')} ${extra.length === 1 ? 'is' : 'are'} public: remove ${extra.length === 1 ? 'it' : 'them'}, or move ${extra.length === 1 ? 'it' : 'them'} into a signed-in area`);
    if (!root || root[1].access !== 'public' || root[1].home !== signIn) out.push(`the app opens on its sign-in page: the public area at basePath "/" has home "${signIn}" (the sign-in page, kind "auth", path "/") and holds only the sign-in and sign-up pages`);
  }
  if (site === 'pages') {
    const homes = outside.filter((p) => p.kind === 'home');
    if (homes.length) out.push(`no marketing home (Public pages: only the ones the person named): ${homes.map((p) => `"${p.id}"`).join(', ')} ${homes.length === 1 ? 'goes' : 'go'} — the public area's home is the first of ${publicScreens.map((s) => `"${s.title}"`).join(', ')}`);
    const home = root && plan.pages.find((p) => p.id === root[1].home);
    if (root && root[1].access === 'public' && home && !asked.has(home.id) && home.id !== signIn) out.push(`the public area at "/" opens on "${home.id}": make its home the first page the person named (${publicScreens.map((s) => `"${s.title}"`).join(', ')}) or the sign-in page`);
  }
  // where each role lands: the screen the brief says it starts from, in an area it works in
  const pageOf = (id: string | undefined) => plan.pages.find((p) => p.id === id);
  for (const [who, id] of Object.entries(plan.auth.landing ?? {})) {
    const p = pageOf(id);
    if (p && (open.has(p.surface) || p.kind === 'auth')) out.push(`auth.landing "${who}" sends people to "${id}", a public page: everyone signed in lands in an area they work in (their own home there)`);
  }
  // a brief role keyed "admin" is the built-in ADMIN
  const roleNames = new Set(['ADMIN', ...roles.map((r) => r.name)]);
  for (const r of brief.roles) {
    if (!r.landsOn) continue;
    const name = [...roleNames].find((n) => norm(n) === norm(r.key) || norm(n) === norm(r.label));
    const screen = brief.screens.find((s) => s.key === r.landsOn);
    const page = screen && pageForScreen(plan, screen);
    if (!name || !page || open.has(page.surface)) continue;
    if (plan.auth.landing?.[name] !== page.id) out.push(`${name} starts from "${screen!.title}" (the brief): set auth.landing.${name} to "${page.id}"`);
  }
  // the account menu: the person's own things (profile, settings, another area they work in), not the way around
  const menuPages = new Set(Object.values(plan.menus ?? {}).flatMap((sections) => sections.flatMap((x) => x.items.map((i) => i.page).filter(Boolean))));
  const byRole = ((plan.navbar as { account?: { byRole?: Record<string, { page?: string; label?: string }[]> } }).account?.byRole ?? {}) as Record<string, { page?: string; label?: string }[]>;
  for (const [who, links] of Object.entries(byRole)) {
    if (!Array.isArray(links)) continue;
    const dup = links.filter((l) => l.page && menuPages.has(l.page));
    if (links.length > 4) out.push(`navbar.account.byRole.${who} has ${links.length} links: the account menu holds the person's own things only (profile, settings, another area they work in) — 4 at most; the pages they work in belong in their area's menu`);
    else if (dup.length) out.push(`navbar.account.byRole.${who} repeats ${dup.map((l) => `"${l.page}"`).join(', ')} from the area's menu: people get around through the menu, so the account menu keeps only their profile, settings and other areas`);
  }
  return out;
}

/** The account features' elements (tools/modctl views/widgets.ts) a plan names on its settings and People pages. */
const ACCOUNT_ELEMENTS = new Set(['accountSettings', 'sessions', 'userAdmin']);

function qualityProblems(plan: ScreensPlan, ctx: ScreensCtx, entities: RawEntity[], roles: RawRole[]): string[] {
  const out: string[] = [];
  // every component the person asked for is on a page; a page that places an element is a designed page
  for (const c of plannedComponents(ctx.brief)) {
    const at = plan.pages.filter((p) => p.components?.includes(c.id));
    if (!at.length) out.push(`"${c.ask}" (${c.id}) is on no page: add "${c.id}" to the "components" of the page it belongs on`);
    const s = (COMPONENTS as Record<string, ComponentSpec>)[c.id];
    for (const p of at) if (s && s.via === 'element' && !p.custom) out.push(`page "${p.id}" holds ${c.id}, which needs its element placed: set "custom": true on it`);
  }
  // a screen the brief calls a board or a calendar is designed with that element, never a plain table from a recipe: its
  // page is custom (and its map names the element: sitemap.ts)
  for (const sc of ctx.brief.screens) {
    const els = SCREEN_ELEMENTS[sc.kind];
    const p = els ? pageForScreen(plan, sc) : undefined;
    if (els && p && !p.custom) out.push(`page "${p.id}" is the brief's "${sc.title}" screen, a ${sc.kind}: set "custom": true on it (a writer builds it with the ${els.join(' or ')} element) and say so in its about`);
  }
  // the app's own account elements (the settings page's accountSettings and sessions, the People page's userAdmin, as the
  // screens prompt asks for them) are the platform's, not the brief's: placed by the writers, never refused here
  for (const p of plan.pages) for (const id of p.components ?? []) if (!(id in COMPONENTS) && !ACCOUNT_ELEMENTS.has(id) && !ctx.brief.components.some((c) => c.id === id)) out.push(`page "${p.id}": "${id}" is not one of the brief's components`);
  // sign-in as the interview decided it: a sign-up page only for people who sign up themselves; the account pages are the app's own
  const signUp = ctx.brief.access?.signUp ?? [];
  if (signUp.length && !signUp.some((s) => s.how === 'self') && plan.auth.registerPage) out.push(`nobody signs up themselves in this app (the brief's sign-in): remove auth.registerPage and the "${plan.auth.registerPage}" page`);
  for (const p of plan.pages.filter((x) => x.kind === 'auth' && x.id !== plan.auth.signInPage && x.id !== plan.auth.registerPage)) {
    if (/forgot|reset|password|verify|invite|two-?factor|magic/i.test(`${p.id} ${p.path}`)) out.push(`page "${p.id}": the app already has its ${p.path} page (forgot and reset password, invitations, two-step sign-in come built in) — remove it`);
  }
  if (!ctx.admin && mentionsAdmin(plan)) out.push(`ADMIN is not one of this app's roles (the brief has no administrator): pages, areas, menus, landings and access use the brief's roles (${roles.map((r) => r.name).join(', ')})`);
  const want = pageTarget(ctx.brief.roles.length, entities.length);
  if (plan.pages.length < want) out.push(`pages: ${plan.pages.length} of at least ${want} — every record needs a list and a record page, every role a home of its own, plus inbox, profile and settings`);
  for (const r of ctx.brief.records) {
    const e = entities.find((x) => norm(x.model) === norm(r.key) || norm(x.model) === norm(r.label));
    if (!e) continue;
    const about = plan.pages.filter((p) => p.entity === e.model).length;
    if (about < 2) out.push(`${e.model} (from the brief) needs at least two pages about it (entity "${e.model}"): a list and a record page, or a record page and a form`);
  }
  out.push(...entryProblems(plan, ctx.brief, roles));
  // people who may message each other need somewhere to do it: a messages page in each area they work in
  const chat = (ctx.base()?.backend as { chat?: { direct?: unknown[]; records?: unknown[] } } | undefined)?.chat;
  if (chat && (chat.direct?.length || chat.records?.length)) {
    for (const [id, area] of Object.entries(plan.surfaces)) {
      if (area.layout === 'storefront' || (area as { access?: string }).access === 'public') continue;
      if (!plan.pages.some((p) => p.surface === id && p.kind === 'messages')) out.push(`the app has chat: area "${id}" needs a page of kind "messages" (its conversations, and video calls when they're on)`);
    }
  }
  const signIn = plan.pages.find((p) => p.id === plan.auth.signInPage);
  if (signIn && signIn.kind !== 'auth') out.push(`the sign-in page "${signIn.id}" has kind "auth"`);
  // a staff or customer area's navigation is a side menu when it has this many links: say so now, not after the pages are written
  for (const [id, area] of Object.entries(plan.surfaces)) {
    const load = area.layout === 'storefront' ? null : menuLoad(plan, id);
    if (load && load.links > 12) out.push(`the menu of "${id}" has ${load.links} links for ${load.role || 'its visitors'}: group them into at most 12 (a long side menu is hard to scan), moving rarely used ones under the page that leads to them`);
  }
  return out;
}

/** What the plan gets wrong (before the generator), in the agent's terms. */
function shapeProblems(plan: ScreensPlan, entities: RawEntity[]): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const paths = new Map<string, string>();
  const models = new Set(entities.map((e) => e.model));
  for (const p of plan.pages) {
    if (ids.has(p.id)) out.push(`pages: "${p.id}" appears twice`);
    ids.add(p.id);
    const canon = p.path.replace(/\[[^\]]+\]/g, '[*]');
    if (paths.has(canon)) out.push(`pages/${p.id}: path "${p.path}" is also "${paths.get(canon)}"'s`);
    paths.set(canon, p.id);
    const s = plan.surfaces[p.surface];
    if (!s) out.push(`pages/${p.id}: there is no area "${p.surface}" (areas: ${Object.keys(plan.surfaces).join(', ')})`);
    else if (s.basePath !== '/' && p.path !== s.basePath && !p.path.startsWith(`${s.basePath}/`)) out.push(`pages/${p.id}: path "${p.path}" must live under its area's basePath "${s.basePath}"`);
    if (p.entity && !models.has(p.entity)) out.push(`pages/${p.id}: there is no record "${p.entity}"`);
  }
  for (const [k, s] of Object.entries(plan.surfaces)) if ((s as Record<string, unknown>).chrome) out.push(`surfaces/${k}: leave out "chrome" — the build designs each area's header and footer`);
  for (const m of Object.keys(plan.entities ?? {})) if (!models.has(m)) out.push(`entities: there is no record "${m}"`);
  // the stub pages list nothing, so the generator can't see this: a list or record page whose record nobody may read
  for (const p of plan.pages) {
    if (!p.entity || !['list', 'record'].includes(p.kind)) continue;
    const base = entities.find((e) => e.model === p.entity) as { api?: { list?: unknown }; ui?: { public?: unknown[] } } | undefined;
    const keys = { ...(base ?? {}), ...((plan.entities?.[p.entity] ?? {}) as object) } as { api?: { list?: unknown }; ui?: { public?: unknown[] } };
    if (!keys.api?.list && !keys.ui?.public?.length) out.push(`entities/${p.entity}: the page "${p.id}" shows ${p.entity}, but nobody may list it — give it "api" (who may list, read, create, update, delete) or "ui.public"`);
  }
  return out;
}

/** The generator's errors on the plan's own parts; anything else belongs to the data model. */
const isPlans = (e: Problem) => e.owner.kind === 'shell' || e.owner.kind === 'page' || (e.owner.kind === 'entity' && PLAN_ENTITY_KEYS.includes(e.owner.key));

/**
 * The whole check of a plan: its shape, the quality bar, and the generator. `problems` are the plan's to fix;
 * `elsewhere` are the data model's (the plan can't be judged until they are fixed).
 */
export function checkScreens(plan: ScreensPlan, ctx: ScreensCtx): { problems: string[]; elsewhere: string[] } {
  const base = ctx.base();
  const entities = (base?.backend?.entities ?? []) as RawEntity[];
  const roles = (base?.backend?.roles ?? []) as RawRole[];
  const problems = [...shapeProblems(plan, entities), ...qualityProblems(plan, ctx, entities, roles)];
  if (ctx.workflowFiles) ctx.checker.workflows(ctx.workflowFiles());
  const v = ctx.checker.check(planManifest(base, plan, ctx.users()));
  problems.push(...v.errors.filter(isPlans).map((e) => `${pointer(e.where)}: ${e.message}`));
  const elsewhere = v.errors.filter((e) => !isPlans(e)).map((e) => `${pointer(e.where)}: ${e.message}`);
  if (!v.ran && !problems.length && !elsewhere.length) elsewhere.push('the generator could not read the spec');
  return { problems: [...new Set(problems)], elsewhere };
}

/**
 * Role expressions as the generator reads them ("BOOKSELLER|MANAGER"), from what models often write instead:
 * a list of names, or names joined with commas. Applied to every `roles`, `access`, `api` operation and
 * landing key of a plan before it is checked.
 */
function roleExpr(v: unknown): unknown {
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string').map((x) => x.trim()).join('|');
  return typeof v === 'string' ? v.split(/\s*[,|]\s*/).filter(Boolean).join('|') : v;
}

function normalizeRoles(v: unknown, key = '', parent = ''): unknown {
  if (key === 'roles' || key === 'access' || parent === 'api') return roleExpr(v);
  if (Array.isArray(v)) return v.map((x) => normalizeRoles(x, '', key));
  if (!v || typeof v !== 'object') return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[parent === 'auth' && key === 'landing' ? String(roleExpr(k)) : k] = normalizeRoles(x, k, key);
  return out;
}

/**
 * When the brief has an administrator, ADMIN opens every staff page, so it may do with a record whatever a staff role
 * may (the generator refuses a page that shows ADMIN rows ADMIN may not list): added to each `api` operation that names
 * a staff role and not ADMIN. An app without an administrator is left as planned.
 */
export function adminAccess<P extends ScreensPlan>(plan: P, roles: RawRole[], admin?: RawRole): P {
  if (!admin) return plan;
  const staff = new Set(roles.filter((r) => r.staff).map((r) => r.name));
  if (!staff.size || !plan.entities) return plan;
  const entities = Object.fromEntries(Object.entries(plan.entities).map(([model, keys]) => {
    const api = (keys as { api?: Record<string, unknown> }).api;
    if (!api) return [model, keys];
    const next = Object.fromEntries(Object.entries(api).map(([op, expr]) => {
      if (typeof expr !== 'string') return [op, expr];
      const names = expr.split('|').map((s) => s.trim()).filter(Boolean);
      return [op, names.some((n) => staff.has(n)) && !names.includes('ADMIN') ? [...names, 'ADMIN'].join('|') : expr];
    }));
    return [model, { ...(keys as object), api: next }];
  }));
  return { ...plan, entities };
}

/* ---------- the agent ---------- */

const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A change merged in: objects key by key at every depth, `null` removes a key, anything else replaces. */
function mergeDeep(base: unknown, change: unknown): unknown {
  if (change === null) return undefined;
  if (!plain(change) || !plain(base)) return plain(change) ? mergeDeep({}, change) : change;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(change)) {
    const m = mergeDeep(out[k], v);
    if (m === undefined) delete out[k];
    else out[k] = m;
  }
  return out;
}

/**
 * A plan with a patch applied, at every depth — only the keys sent change: pages by id (a new id is added at the
 * end; `null` removes a page), every other part merged into what it has (`{ "entities": { "Order": { "ui": { "form":
 * […] } } } }` changes Order's form and nothing else; `null` removes a key).
 */
export function patchPlan(plan: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = structuredClone(plan);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (k === 'pages' && plain(v)) {
      const pages = (Array.isArray(out.pages) ? [...out.pages] : []) as Record<string, unknown>[];
      for (const [id, page] of Object.entries(v)) {
        const i = pages.findIndex((p) => p.id === id);
        if (page === null) {
          if (i >= 0) pages.splice(i, 1);
          continue;
        }
        const next = { ...(mergeDeep(i >= 0 ? pages[i] : {}, page) as Record<string, unknown>), id };
        if (i >= 0) pages[i] = next;
        else pages.push(next);
      }
      out.pages = pages;
    } else {
      const m = mergeDeep(out[k], v);
      if (m === undefined) delete out[k];
      else out[k] = m;
    }
  }
  return out;
}

const OBJECT = z.record(z.string(), z.unknown());

/**
 * The screens agent. `onPlan`: a plan it set that passed the checks; `onDraft`: its plan while still being
 * written (the pages finished so far); `onDone`: it called `done`. `start`: the plan as it is (an edit patches it).
 */
export function screensAgent(root: string, ctx: ScreensCtx, on: { onPlan: (plan: ScreensPlan) => void; onDraft?: (pages: unknown[]) => void; onDone?: () => void; start?: ScreensPlan | null }): Agent {
  const { onPlan, onDraft } = on;
  // the plan as the agent last set or patched it, passed or not: a fix patches it instead of writing it again
  let last: Record<string, unknown> | null = on.start ? structuredClone(on.start) as unknown as Record<string, unknown> : null;
  // `value` is the plan the agent's patches apply to: repairs made in code (screens-repair.ts) are made in it, so they stay
  const accept = (value: Record<string, unknown>) => {
    const repaired = repairWords(value);
    const said = () => {
      if (repaired.length) log(`screens-repair: ${repaired.join(' · ')}`);
    };
    for (let pass = 0; ; pass++) {
      const r = ScreensSchema.safeParse(normalizeRoles(value));
      if (!r.success) {
        said();
        log(`screens: rejected — ${zodWhy(r.error)}`);
        return reply(`Rejected: ${zodWhy(r.error)}. Fix exactly that with patch_screens (only what changes).`, true);
      }
      const plan = withSignIn(adminAccess(r.data as unknown as ScreensPlan, (ctx.base()?.backend?.roles ?? []) as RawRole[], ctx.admin), ctx.brief);
      // a lead that doesn't hold is dropped, not refused: the plan passes, and the agent is told so it can patch it
      const leadDropped = value.lead != null && !plan.lead;
      const { problems, elsewhere } = checkScreens(plan, ctx);
      // what only one change can answer is answered here, and the plan checked again (twice at most)
      if (problems.length && pass < 2) {
        const fixed = repairScreens(value, problems, (ctx.base()?.backend?.entities ?? []) as RawEntity[]);
        if (fixed.length) {
          repaired.push(...fixed);
          continue;
        }
      }
      said();
      const note = repaired.length ? `\nAlready repaired by Studio (keep these): ${repaired.slice(0, 12).join('; ')}` : '';
      if (problems.length) {
        log(`screens: ${problems.length} problem(s) — ${problems.slice(0, 4).join(' · ')}`);
        return reply(`Not yet:\n${problems.slice(0, 25).map((x) => `- ${x}`).join('\n')}\nFix exactly these with patch_screens (only what changes).${note}`, true);
      }
      onPlan(plan);
      return reply({
        ok: true, pages: plan.pages.length, ...(repaired.length ? { repaired: repaired.slice(0, 12) } : {}),
        ...(elsewhere.length ? { note: 'the data model still has problems of its own; the plan is checked again once they are fixed' } : {}),
        ...(leadDropped ? { lead: 'dropped: "page" must be the id of one of the pages and "because" must start with "because " and run at most 140 characters; set it again with patch_screens' } : {}),
      });
    }
  };
  const agent: Agent = {
    name: 'screens agent',
    model: model('PLAN'),
    effort: effort('GENERATE'),
    maxTurns: 16,
    system: `${prompt('spec-screens.md')}\n\n---\n\n${screensPack(root, publicSiteOf(ctx.brief))}`,
    tools: [
      def(tool(
        'set_screens',
        'Set the whole screens plan: the object { pages, surfaces, navbar, footer, menus, labels, auth, entities, lead } itself. Returns what to fix, or ok.',
        { plan: OBJECT },
        async ({ plan }) => {
          last = structuredClone(plan);
          return accept(last);
        },
      )),
      def(tool(
        'patch_screens',
        'Change part of the plan as it was last set, sending only the keys that change — they are merged in at every depth: "pages" by id ({ "<id>": { "roles": "…" } } changes that key of that page, a new id adds a page, { "<id>": null } removes one); surfaces, navbar, footer, menus, labels, auth, entities and lead the same way ({ "entities": { "Order": { "ui": { "form": […] } } } } changes Order\'s form and nothing else). null removes a key. Returns what to fix, or ok.',
        { pages: z.record(z.string(), OBJECT.nullable()).optional(), surfaces: OBJECT.optional(), navbar: OBJECT.optional(), footer: OBJECT.optional(), menus: OBJECT.optional(), labels: OBJECT.optional(), auth: OBJECT.optional(), entities: OBJECT.optional(), lead: OBJECT.nullable().optional() },
        async (patch) => {
          if (!last) return reply('There is no plan yet: set the whole plan with set_screens first.', true);
          last = patchPlan(last, patch as Record<string, unknown>);
          return accept(last);
        },
      )),
      doneTool(() => on.onDone?.()),
    ],
  };
  if (onDraft) {
    agent.onDraft = (name, input) => {
      if (name === 'set_screens') onDraft(draftPages(input));
    };
  }
  // a plan that passed is the plan: the run ends there (the mappers start at once), not one more turn later to say done
  agent.endAfter = (tool, text) => {
    const passed = (tool === 'set_screens' || tool === 'patch_screens') && /^\{"ok":true\b/.test(text);
    if (passed) on.onDone?.();
    return passed;
  };
  return agent;
}

/** The pages of a plan still being written, as far as each one is whole. */
function draftPages(input: string): unknown[] {
  const v = (partialJson(input) as { plan?: { pages?: unknown[] } } | undefined)?.plan;
  return Array.isArray(v?.pages) ? v.pages : [];
}

/**
 * What the screens agent is told: the brief, the data model and workflows, the direction, and the bar it is held
 * to, named exactly (the roles that need a dashboard, the records that need pages) so its first plan can pass.
 */
/** The "Public pages" line: what people who aren't signed in may see, as the person chose it. */
export function publicLine(brief: Brief): string {
  const site = publicSiteOf(brief);
  const named = brief.screens.filter((x) => x.kind === 'public').map((x) => `"${x.title}"`);
  if (site === 'none') return 'Public pages: none. Nobody asked for a website: the app opens on its sign-in page. Plan one public area at basePath "/" whose home is the sign-in page (kind "auth", path "/"), holding only sign-in and sign-up — no home page, no about, no marketing.';
  if (site === 'pages') return `Public pages: only the ones the person named (${named.join(', ') || 'see the brief'}). The public area at "/" opens on the first of them (or the sign-in page) — no marketing home, no hero landing page.`;
  return 'Public pages: a website. The person asked for one: a public area at "/" with a home page (kind "home") and the pages a visitor needs, then sign-in.';
}

/**
 * Who signs in and how, from the brief's sign-in decisions: a sign-up page only for the roles that sign up themselves;
 * the account pages (forgot and reset password, invitations, two-step sign-in, links by email) come with the app.
 */
function accessLines(brief: Brief): string {
  if (autoRoleOf(brief)) {
    return [
      'Sign-in (decided in the interview): **none** — the app opens straight away as its one person (auth.auto is set for you).',
      '- Keep the sign-in page (it only forwards, the app opens on the landing page) — no sign-up page, no "create an account" link, no profile, password or account-settings pages, nothing about signing out.',
    ].join('\n');
  }
  const signUp = brief.access?.signUp ?? [];
  if (!signUp.length) return '';
  const label = (k: string) => brief.roles.find((r) => r.key === k)?.label ?? k;
  const self = signUp.filter((s) => s.how === 'self').map((s) => label(s.role));
  const others = signUp.filter((s) => s.how !== 'self').map((s) => `${label(s.role)} (${s.how === 'invite' ? 'invited' : 'account from the start'})`);
  return [
    'Sign-in (decided in the interview):',
    self.length ? `- ${self.join(', ')} sign up themselves: a sign-up page for them (frontend.auth.registerPage, from their registration).` : '- Nobody signs up: **no sign-up page** and no "create an account" link anywhere.',
    others.length ? `- ${others.join(', ')}: no sign-up page for them.` : '',
    '- Never plan forgot-password, reset-password, verify-email, invitation or two-step pages: the app has them already (at /forgot, /reset/…, /verify/…, /invite/…, /two-factor/setup), in the sign-in page\'s look. The public area holds the sign-in page and only what the brief makes public.',
  ].filter(Boolean).join('\n');
}

/** Where each role starts, from the brief's `landsOn`. */
function landingLines(brief: Brief): string {
  const lines = brief.roles.filter((r) => r.landsOn).map((r) => {
    const sc = brief.screens.find((x) => x.key === r.landsOn);
    return `- ${r.label} (${r.key}) starts from "${sc?.title ?? r.landsOn}"${sc?.purpose ? `: ${sc.purpose}` : ''}`;
  });
  return lines.length ? `Where each person starts once signed in (their auth.landing page):\n${lines.join('\n')}` : '';
}

export function screensTask(brief: Brief, roles: RawRole[], entities: RawEntity[], workflows: RawWorkflow[], navigation: string, groups?: Record<string, string>, account?: string, admin?: RawRole): string {
  const want = pageTarget(brief.roles.length, entities.length);
  const names = roleWords(roles, admin).map((r) => r.name);
  const records = brief.records
    .map((r) => entities.find((e) => norm(e.model) === norm(r.key) || norm(e.model) === norm(r.label))?.model)
    .filter((m): m is string => !!m);
  const groupNames = Object.keys(groups ?? {});
  // the kit elements this app can use (its data model and the person's components say which), by the job each does
  const usable = usableElements({ backend: { entities } }, plannedComponents(brief).flatMap((c) => componentEls(c.id)), { stateful: workflows.some((w) => (w as { kind?: string }).kind === 'stateMachine') });
  return [
    `<brief>\n${JSON.stringify(brief)}\n</brief>`,
    appIndustryNotes(brief.context.industry, brief.app.oneLiner),
    `<roles>\n${JSON.stringify(roleWords(roles, admin))}\n</roles>`,
    `<data_model>\n${JSON.stringify(compactEntities(entities))}\n</data_model>`,
    `<workflows>\n${JSON.stringify(compactWorkflows(workflows))}\n</workflows>`,
    `<elements>\n${elementDigest(usable, { planning: true })}\n</elements>`,
    `Navigation direction for this app (the frame its signed-in areas are drawn in): ${navigation}`,
    publicLine(brief),
    landingLines(brief),
    accessLines(brief),
    account ? `Account control direction for this app: ${account} — navbar.account.signedOut takes the form it gives, and its words and icons are this business's own.` : '',
    [
      '## The bar your plan is checked against',
      `- At least ${want} pages.`,
      `- Each of ${names.join(', ')} lands, once signed in, on a home of their own in an area they work in (auth.landing per role, never a public page): the screen the brief says they start from, built for their main job — a queue, a day plan, a board, a map, a feed — not a row of KPIs by habit. A "dashboard" with KPIs and charts only for people who watch numbers.`,
      '- navbar.account.byRole: the person\'s own things only (profile, settings, another area they also work in), at most 4. The pages they work in are in their area\'s menu.',
      records.length ? `- At least two pages about each of these records (their "entity"): ${records.join(', ')}.` : '',
      `- Role expressions are role names joined with | ("${names.slice(-2).join('|')}"): never a list, never commas, never "*". ${groupNames.length ? `The groups you may use: ${groupNames.map((g) => `@${g}`).join(', ')}.` : 'This app has no role groups (no @NAME): write the roles out.'} What outsiders may read is "ui.public", not "api".`,
    ].filter(Boolean).join('\n'),
    componentsForScreens(plannedComponents(brief)).trim(),
    'Plan the screens now with set_screens, then call done.',
  ].filter(Boolean).join('\n\n');
}
