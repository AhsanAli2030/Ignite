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
import type { Brief, RawEntity, RawRole, RawWorkflow, ScreensPlan } from 'studio-shared';
import { def, doneTool, parseJson, reply, zodWhy, type Agent } from './agent.ts';
import { log } from './events.ts';
import { Checker, pointer, stubPage, type Manifest, type Problem } from './checker.ts';
import { compactEntities, compactWorkflows, demoAccounts, roleWords, type SeedUser } from './context.ts';
import { decodeKey } from './live-pages.ts';
import { screensPack } from './pack.ts';
import { partialJson } from './partial-json.ts';
import { PLAN_ENTITY_KEYS, ScreensSchema } from './screens-file.ts';

export { PLAN_ENTITY_KEYS, ScreensSchema, readScreens, screensFile, screensFromManifest, writeScreens } from './screens-file.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODEL = 'claude-sonnet-5-5'; // the Spec stage's agents are Sonnet 5.5: fast, structured work

const DEFAULT_THEME = { preset: 'default', font: 'inter' };

/* ---------- the plan, as the generator sees it ---------- */

/**
 * `base` (the manifest's app, backend and look) with the plan's shell and entity keys, the seeded people as
 * demo accounts, and `pages` (a stub for each planned page unless given).
 */
export function planManifest(base: Manifest, plan: ScreensPlan, users: SeedUser[], pages?: unknown[]): Manifest {
  const fe = base?.frontend ?? {};
  const roles = (base?.backend?.roles ?? []) as RawRole[];
  const entities = ((base?.backend?.entities ?? []) as RawEntity[]).map((e) => ({ ...e, ...(plan.entities?.[e.model] ?? {}) }));
  return {
    ...base,
    backend: { ...base?.backend, entities },
    frontend: {
      ...fe,
      theme: fe.theme ?? DEFAULT_THEME,
      brand: fe.brand ?? { name: base?.app?.title ?? base?.app?.name ?? 'App' },
      auth: { ...plan.auth, demoAccounts: demoAccounts(users, roles) },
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
};

/** The quality bar `quality.ts` holds a build to, on the plan: enough pages, the right kinds, for every role. */
function qualityProblems(plan: ScreensPlan, ctx: ScreensCtx, entities: RawEntity[], roles: RawRole[]): string[] {
  const out: string[] = [];
  const want = Math.max(24, Math.ceil(3 * ctx.brief.roles.length + 1.5 * entities.length));
  if (plan.pages.length < want) out.push(`pages: ${plan.pages.length} of at least ${want} — every record needs a list and a record page, every role a dashboard, plus inbox, profile and settings`);
  for (const r of ctx.brief.records) {
    const e = entities.find((x) => norm(x.model) === norm(r.key) || norm(x.model) === norm(r.label));
    if (!e) continue;
    const about = plan.pages.filter((p) => p.entity === e.model).length;
    if (about < 2) out.push(`${e.model} (from the brief) needs at least two pages about it (entity "${e.model}"): a list and a record page, or a record page and a form`);
  }
  for (const role of roleWords(roles).map((r) => r.name)) {
    if (!plan.pages.some((p) => p.kind === 'dashboard' && (!p.roles || p.roles.split('|').includes(role)))) out.push(`${role} has no dashboard (kind "dashboard" with KPIs and charts)`);
  }
  const signIn = plan.pages.find((p) => p.id === plan.auth.signInPage);
  if (signIn && signIn.kind !== 'auth') out.push(`the sign-in page "${signIn.id}" has kind "auth"`);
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

/* ---------- the agent ---------- */

const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

/**
 * The screens agent. `onPlan`: a plan it set that passed the checks; `onDraft`: its plan while still being
 * written (the pages finished so far); `onDone`: it called `done`.
 */
export function screensAgent(root: string, ctx: ScreensCtx, on: { onPlan: (plan: ScreensPlan) => void; onDraft?: (pages: unknown[]) => void; onDone?: () => void }): Agent {
  const { onPlan, onDraft } = on;
  const agent: Agent = {
    name: 'screens agent',
    model: MODEL,
    effort: 'medium',
    maxTurns: 16,
    system: `${prompt('spec-screens.md')}\n\n---\n\n${screensPack(root)}`,
    tools: [
      def(tool(
        'set_screens',
        'Set the whole screens plan: { pages, surfaces, navbar, footer, menus, labels, auth, entities } as JSON. Returns what to fix, or ok.',
        { screens_json: z.string() },
        async ({ screens_json }) => {
          const p = parseJson(screens_json);
          if (!p.ok) return reply(p.why, true);
          const r = ScreensSchema.safeParse(normalizeRoles(p.value));
          if (!r.success) {
            log(`screens: rejected — ${zodWhy(r.error)}`);
            return reply(`Rejected: ${zodWhy(r.error)}. Fix it and set the whole plan again.`, true);
          }
          const plan = r.data as unknown as ScreensPlan;
          const { problems, elsewhere } = checkScreens(plan, ctx);
          if (problems.length) {
            log(`screens: ${problems.length} problem(s) — ${problems.slice(0, 4).join(' · ')}`);
            return reply(`Not yet:\n${problems.slice(0, 25).map((x) => `- ${x}`).join('\n')}\nSet the whole plan again.`, true);
          }
          onPlan(plan);
          return reply({ ok: true, pages: plan.pages.length, ...(elsewhere.length ? { note: 'the data model still has problems of its own; the plan is checked again once they are fixed' } : {}) });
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
  return agent;
}

/** The pages of a plan still being written, as far as each one is whole. */
function draftPages(input: string): unknown[] {
  const v = partialJson(decodeKey(input, 'screens_json')) as { pages?: unknown[] } | undefined;
  return Array.isArray(v?.pages) ? v.pages : [];
}

/**
 * What the screens agent is told: the brief, the data model and workflows, the direction, and the bar it is held
 * to, named exactly (the roles that need a dashboard, the records that need pages) so its first plan can pass.
 */
export function screensTask(brief: Brief, roles: RawRole[], entities: RawEntity[], workflows: RawWorkflow[], navigation: string, groups?: Record<string, string>): string {
  const want = Math.max(24, Math.ceil(3 * brief.roles.length + 1.5 * entities.length));
  const names = roleWords(roles).map((r) => r.name);
  const records = brief.records
    .map((r) => entities.find((e) => norm(e.model) === norm(r.key) || norm(e.model) === norm(r.label))?.model)
    .filter((m): m is string => !!m);
  const groupNames = Object.keys(groups ?? {});
  return [
    `<brief>\n${JSON.stringify(brief)}\n</brief>`,
    `<roles>\n${JSON.stringify(roleWords(roles))}\n</roles>`,
    `<data_model>\n${JSON.stringify(compactEntities(entities))}\n</data_model>`,
    `<workflows>\n${JSON.stringify(compactWorkflows(workflows))}\n</workflows>`,
    `Navigation direction for this app: ${navigation}`,
    [
      '## The bar your plan is checked against',
      `- At least ${want} pages.`,
      `- A page of kind "dashboard" that each of ${names.join(', ')} may open (a dashboard without "roles" counts for everyone).`,
      records.length ? `- At least two pages about each of these records (their "entity"): ${records.join(', ')}.` : '',
      `- Role expressions are role names joined with | ("${names.slice(-2).join('|')}"): never a list, never commas, never "*". ${groupNames.length ? `The groups you may use: ${groupNames.map((g) => `@${g}`).join(', ')}.` : 'This app has no role groups (no @NAME): write the roles out.'} What outsiders may read is "ui.public", not "api".`,
    ].filter(Boolean).join('\n'),
    'Plan the screens now with set_screens, then call done.',
  ].join('\n\n');
}
