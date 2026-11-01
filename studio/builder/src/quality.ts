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

export type Quality = { ok: boolean; summary: string; missing: string[] };

const size = (p: string) => (existsSync(p) ? statSync(p).size : 0);
const json = (p: string): any => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/* ---------- distinctness: no two apps may look alike ---------- */

function hexLab(hex: unknown): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92));
  const [x, y, z] = [(r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, r * 0.2126 + g * 0.7152 + b * 0.0722, (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Look = { app: string; fonts: string; accent: [number, number, number] | null; accentHex: string; canvas: number; corners: string; signIn: string };
const CANVAS = ['dark', 'mid-tone', 'light'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
function lookOf(app: string, m: any): Look | null {
  const d = m?.frontend?.design;
  if (!d) return null;
  const fe = m.frontend;
  const sign = (fe.pages ?? []).find((p: { id?: string }) => p.id === fe.auth?.signInPage);
  const canvas = hexLab(d.colors?.background)?.[0] ?? -1;
  return {
    app,
    fonts: `${d.typography?.heading ?? fe.theme?.font ?? ''}/${d.typography?.body ?? fe.theme?.font ?? ''}`,
    accent: hexLab(d.colors?.primary),
    accentHex: String(d.colors?.primary ?? ''),
    canvas: canvas < 0 ? -1 : canvas < 35 ? 0 : canvas < 80 ? 1 : 2, // dark / mid / light
    corners: String(d.shape?.corners ?? fe.theme?.radius ?? ''),
    signIn: sign?.view ? 'view' : sign?.aside?.style ? `aside:${sign.aside.style}` : 'kit',
  };
}

/** The other apps this one resembles too closely, with what they share. */
export function lookalikes(root: string, slug: string): string[] {
  return lookalikesOf(root, slug, json(path.join(root, 'specs', slug, `${slug}.manifest.json`)));
}

/** Every other app's look, for comparing (`slug` left out). */
function otherLooks(root: string, slug: string): Look[] {
  return readdirSync(path.join(root, 'specs'))
    .filter((app) => app !== slug)
    .map((app) => lookOf(app, json(path.join(root, 'specs', app, `${app}.manifest.json`))))
    .filter((l): l is Look => !!l);
}

/**
 * The same, for a look not yet on disk (the Spec stage's look agent): `m` is a manifest, or just `{ frontend }`.
 * `fontsOnly`: the person chose the colours themselves (two apps may both be cream and green), so only the same
 * font pair counts. Each match says what is shared, with the other app's values, so the next try can move away.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
export function lookalikesOf(root: string, slug: string, m: any, opts: { fontsOnly?: boolean } = {}): string[] {
  const own = lookOf(slug, m);
  if (!own) return [];
  const out: string[] = [];
  for (const other of otherLooks(root, slug)) {
    if (own.fonts !== '/' && own.fonts === other.fonts) out.push(`${other.app} (the same fonts: ${own.fonts})`);
    else if (!opts.fontsOnly && own.accent && other.accent && deltaE(own.accent, other.accent) < 12 && own.canvas === other.canvas && own.corners === other.corners) {
      out.push(`${other.app} (accent ${other.accentHex} on a ${CANVAS[other.canvas] ?? ''} canvas with ${other.corners} corners: move the accent well away from it, or change the corners)`);
    }
  }
  return out;
}

/** The looks other apps already have, one line each, so a new look can be distinct on its first try. */
export function takenLooks(root: string, slug: string): string[] {
  return otherLooks(root, slug).map((l) => `${l.app}: fonts ${l.fonts} · accent ${l.accentHex || '—'} · ${CANVAS[l.canvas] ?? '?'} canvas · ${l.corners || '?'} corners`);
}

/** `look`: the look was approved in the Spec stage — its colours and fonts are fixed, so they aren't judged again here. */
export function quality(root: string, slug: string, brief?: Brief | null, opts: { frozen?: boolean; look?: boolean } = {}): Quality {
  const dir = path.join(root, 'specs', slug);
  const m = json(path.join(dir, `${slug}.manifest.json`));
  if (!m) return { ok: false, summary: 'No manifest yet', missing: [`write specs/${slug}/${slug}.manifest.json`] };

  const entities: { model: string }[] = m.backend?.entities ?? [];
  const pages: { id?: string; roles?: string }[] = m.frontend?.pages ?? [];
  const roles = ['ADMIN', ...((m.backend?.roles ?? []) as { name: string }[]).map((r) => r.name)];
  const design = m.frontend?.design ?? {};
  const demo: unknown[] = m.frontend?.auth?.demoAccounts ?? [];
  const wfDir = path.join(dir, 'workflows');
  const workflows = existsSync(wfDir) ? readdirSync(wfDir).filter((f) => f.endsWith('.workflow.json')).length : 0;
  const seedBytes = size(path.join(dir, 'seed', 'catalog.json')) + size(path.join(dir, 'seed', 'scenarios.json'));
  const scenarios = (json(path.join(dir, 'seed', 'scenarios.json'))?.scenarios ?? []).length;

  const records = brief?.records.length ?? 0;
  const briefRoles = brief?.roles.length ?? 2;
  const lifecycles = brief?.lifecycles.length ?? 0;
  const want = {
    entities: Math.max(8, records + 4),
    pages: Math.max(24, Math.ceil(3 * briefRoles + 1.5 * entities.length)),
    elements: 5,
    styles: 10,
    seedKb: 20,
    scenarios: 2,
    workflows: Math.max(1, lifecycles),
  };

  const pageText = pages.map((p) => JSON.stringify(p));
  const pagesFor = (model: string) => pageText.filter((t) => t.includes(`"${model}"`)).length;
  const rolePages = (role: string) =>
    pages.filter((p, i) => (!p.roles || String(p.roles).split('|').includes(role)) && /"(chart|kpi|kpiCard|statGrid|kpis)"/.test(pageText[i])).length;

  const missing: string[] = [];
  // after an approved spec, the data model, workflows and seed are fixed: only the app itself is judged here
  const frozen = !!opts.frozen;
  if (!frozen && entities.length < want.entities) missing.push(`entities: ${entities.length} of ${want.entities} — add the supporting records a real team needs (people, settings, history, reference data)`);
  if (pages.length < want.pages) missing.push(`pages: ${pages.length} of ${want.pages} — every record needs a list page and a record page; every role a dashboard; plus inbox, settings/profile, admin`);
  const thin = entities.filter((e) => pagesFor(e.model) < 1).map((e) => e.model);
  if (thin.length > Math.floor(entities.length * 0.3)) missing.push(`records with no page: ${thin.slice(0, 8).join(', ')} — give each a list page and a record page`);
  if (brief) {
    for (const r of brief.records) {
      const e = entities.find((x) => norm(x.model) === norm(r.key) || norm(x.model) === norm(r.label));
      if (e && pagesFor(e.model) < 2) missing.push(`${e.model} (from the brief) needs both a list page and a record page`);
    }
  }
  const noDash = roles.filter((r) => rolePages(r) < 1);
  if (noDash.length) missing.push(`roles without a dashboard (KPIs/charts): ${noDash.join(', ')}`);
  // an approved look was checked (dark palette, fonts, distinctness) when the Spec stage chose it
  const look = !!opts.look;
  if (!look && !design.colors?.dark) missing.push('design.colors.dark — a real dark palette');
  if (!look && !design.typography) missing.push('design.typography — heading and body fonts');
  if (Object.keys(design.elements ?? {}).length < want.elements) missing.push(`design.elements presets: ${Object.keys(design.elements ?? {}).length} of ${want.elements} (pageHeader, dataTable, card, emptyState, field, tabs …)`);
  if (Object.keys(design.styles ?? {}).length < want.styles) missing.push(`design.styles named classes: ${Object.keys(design.styles ?? {}).length} of ${want.styles} — define the look once and use them as @name`);
  if (demo.length < roles.length - 0) missing.push(`demoAccounts: ${demo.length} for ${roles.length} roles (${roles.join(', ')}) — one per role`);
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
    `${Math.round(seedBytes / 1024)} KB seed · ${demo.length} demo logins`;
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
