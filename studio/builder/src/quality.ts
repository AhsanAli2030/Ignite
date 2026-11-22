/**
 * The quality gate: does specs/<slug> describe a complete, premium product, not a sketch? A
 * deterministic score against targets scaled from the brief, calibrated on the golden specs
 * (TIDEMARK, HAVEN). The Builder's Stop hook keeps the agent going until it passes.
 *
 *   bun studio/builder/src/quality.ts <slug> [--brief <file>]    # prints the report (exit 0 = pass)
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Brief } from 'studio-shared';
import { lookalikes } from './distinct.ts';

export type Quality = { ok: boolean; summary: string; missing: string[] };

const size = (p: string) => (existsSync(p) ? statSync(p).size : 0);
const json = (p: string): any => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/* ---------- distinctness: no two apps may look alike (./distinct.ts) ---------- */

export { lookalikes, lookalikesOf, takenLooks } from './distinct.ts';

/** `look`: the look was approved in the Spec stage — its colours and fonts are fixed, so they aren't judged again here. */
export function quality(root: string, slug: string, brief?: Brief | null, opts: { frozen?: boolean; look?: boolean } = {}): Quality {
  const dir = path.join(root, 'specs', slug);
  const m = json(path.join(dir, `${slug}.manifest.json`));
  if (!m) return { ok: false, summary: 'No manifest yet', missing: [`write specs/${slug}/${slug}.manifest.json`] };

  const entities: { model: string }[] = m.backend?.entities ?? [];
  const pages: { id?: string; roles?: string }[] = m.frontend?.pages ?? [];
  const design = m.frontend?.design ?? {};
  const wfDir = path.join(dir, 'workflows');
  const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => f.endsWith('.workflow.json')).length : 0;
  const seedBytes = size(path.join(dir, 'seed', 'catalog.json')) + size(path.join(dir, 'seed', 'scenarios.json'));
  const scenarios = (json(path.join(dir, 'seed', 'scenarios.json'))?.scenarios ?? []).length;

  const records = brief?.records.length ?? 0;
  const briefRoles = brief?.roles.length ?? 2;
  const lifecycles = brief?.lifecycles.length ?? 0;
  const want = {
    // what the brief asks for, no more: a simple app isn't padded with records or pages nobody asked for
    entities: Math.max(1, records),
    pages: pageTarget(briefRoles, entities.length),
    elements: 5,
    styles: 10,
    seedKb: 20,
    scenarios: 2,
    workflows: Math.max(1, lifecycles),
  };

  const pageText = pages.map((p) => JSON.stringify(p));
  const pagesFor = (model: string) => pageText.filter((t) => t.includes(`"${model}"`)).length;

  const missing: string[] = [];
  // after an approved spec, the data model, workflows and seed are fixed: only the app itself is judged here
  const frozen = !!opts.frozen;
  if (!frozen && entities.length < want.entities) missing.push(`entities: ${entities.length} of ${want.entities} — add the supporting records a real team needs (people, settings, history, reference data)`);
  if (pages.length < want.pages) missing.push(`pages: ${pages.length} of ${want.pages} — every record needs a list page and a record page; every role a home of its own; plus inbox, settings and profile`);
  const thin = entities.filter((e) => pagesFor(e.model) < 1).map((e) => e.model);
  if (thin.length > Math.floor(entities.length * 0.3)) missing.push(`records with no page: ${thin.slice(0, 8).join(', ')} — give each a list page and a record page`);
  if (brief) {
    for (const r of brief.records) {
      const e = entities.find((x) => norm(x.model) === norm(r.key) || norm(x.model) === norm(r.label));
      if (e && pagesFor(e.model) < 2) missing.push(`${e.model} (from the brief) needs both a list page and a record page`);
    }
  }
  // everyone signed in lands in an area they work in, never on a public page (a role's home is built for its job:
  // a dashboard of KPIs is one way among many, so it is no longer asked of every role)
  const surfaces = (m.frontend?.surfaces ?? {}) as Record<string, { access?: string }>;
  const pageSurface = new Map(pages.map((p) => [p.id, (p as { surface?: string }).surface ?? '']));
  const toPublic = Object.entries((m.frontend?.auth?.landing ?? {}) as Record<string, string>).filter(([, id]) => surfaces[pageSurface.get(id) ?? '']?.access === 'public');
  if (toPublic.length) missing.push(`auth.landing sends ${toPublic.map(([k]) => k).join(', ')} to a public page: land each role in an area it works in`);
  // an approved look was checked (dark palette, fonts, distinctness) when the Spec stage chose it
  const look = !!opts.look;
  if (!look && !design.colors?.dark) missing.push('design.colors.dark — a real dark palette');
  if (!look && !design.typography) missing.push('design.typography — heading and body fonts');
  if (Object.keys(design.elements ?? {}).length < want.elements) missing.push(`design.elements presets: ${Object.keys(design.elements ?? {}).length} of ${want.elements} (pageHeader, dataTable, card, emptyState, field, tabs …)`);
  if (Object.keys(design.styles ?? {}).length < want.styles) missing.push(`design.styles named classes: ${Object.keys(design.styles ?? {}).length} of ${want.styles} — define the look once and use them as @name`);
  if (!frozen && workflows < want.workflows) missing.push(`workflows: ${workflows} of ${want.workflows} — one per lifecycle in the brief`);
  if (!frozen && seedBytes < want.seedKb * 1024) missing.push(`seed: ${Math.round(seedBytes / 1024)} KB of catalog + scenarios, want ≥ ${want.seedKb} KB — 15–40 believable rows per main record, with history`);
  if (!frozen && scenarios < want.scenarios) missing.push(`scenarios: ${scenarios} of ${want.scenarios} — people sign up, then rows move through the real workflows`);
  if (frozen) {
    // the sign-in page is designed for this app: a view, not the stock form
    const signIn = pages.find((p) => p.id === m.frontend?.auth?.signInPage) as ({ view?: unknown } & Record<string, unknown>) | undefined;
    if (!signIn?.view) missing.push(`the sign-in page "${m.frontend?.auth?.signInPage ?? '?'}" must be a view (layout "auth" + "view", FORMAT §4.9) designed for this app, with { "el": "form", "action": { "auth": "signIn" } }`);
    else if (JSON.stringify(signIn).includes('"authForm"')) missing.push('the sign-in page uses the stock authForm block: write the form yourself in the view');
    const like = look ? [] : lookalikes(root, slug);
    if (like.length) missing.push(`the design is too close to ${like.slice(0, 2).join(' and ')} — change the fonts and the colour story so this app looks like itself`);
  }

  const summary = `${entities.length}/${want.entities} entities · ${pages.length}/${want.pages} pages · ${workflows} workflows · ` +
    `${Object.keys(design.elements ?? {}).length} presets · ${Object.keys(design.styles ?? {}).length} styles · ` +
    `${Math.round(seedBytes / 1024)} KB seed`;
  return { ok: missing.length === 0, summary, missing };
}

if (import.meta.main) {
  const [slug] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const bi = process.argv.indexOf('--brief');
  const brief = bi > -1 ? (JSON.parse(readFileSync(process.argv[bi + 1], 'utf8')) as Brief) : null;
  const q = quality(process.cwd(), slug, brief);
  console.log(`${q.ok ? '✓' : '✗'} quality ${slug}: ${q.summary}`);
  for (const x of q.missing) console.log(`  - ${x}`);
  process.exit(q.ok ? 0 : 1);
}

/**
 * How many pages an app needs, from its people and its records: a list, a record page and a form for each record,
 * a home for each role, and sign-in, profile and settings. A to-do app gets about ten, a business system thirty or
 * more — never a fixed floor that pads a simple app.
 */
export function pageTarget(roles: number, entities: number): number {
  return Math.max(6, Math.ceil(2.5 * entities + roles + 3));
}
