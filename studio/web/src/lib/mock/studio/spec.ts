/**
 * The generated spec folder. Tidemark is real (specs/tidemark on disk); for the other projects the
 * mock writes the folder the Builder would, from the approved Brief, so the reading view has
 * believable documents to show.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fieldInfo, type Brief, type RawEntity } from 'studio-shared';
import type { SpecNode } from './schemas';
import type { Plan } from './spec-model';

// Tidemark's spec is read from the repo on disk, at run time. This file is compiled into every build (its route is under /api/mock,
// which next.config.ts only lets through in mock mode); `turbopackIgnore` keeps the build's file trace from taking these paths (the
// walk up to `specs/`) for the whole project.
const REAL: Record<string, string> = { tidemark: 'specs/tidemark' };
/** Projects whose folder is the one a real build leaves: the manifest, the plan, the look, the proof and the demo data, with no documents (README, SPEC, modules …) as the other mock folders have. */
const BARE = new Set(['copperleaf-lettings']);

function repoRoot(): string {
  let dir = /*turbopackIgnore: true*/ process.cwd();
  while (!existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, 'specs')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return dir;
}

function walk(abs: string, rel = ''): SpecNode[] {
  return readdirSync(/*turbopackIgnore: true*/ abs)
    .filter((n) => !n.startsWith('.'))
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .flatMap((n): SpecNode[] => {
      const full = path.join(/*turbopackIgnore: true*/ abs, n);
      const p = rel ? `${rel}/${n}` : n;
      if (statSync(/*turbopackIgnore: true*/ full).isDirectory()) return [{ name: n, path: p, kind: 'dir', children: walk(full, p) }];
      if (n.endsWith('.md')) return [{ name: n, path: p, kind: 'md' }];
      if (n.endsWith('.json')) return [{ name: n, path: p, kind: 'json' }];
      return [];
    });
}
const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };

/* ---------- synthesised from a Brief ---------- */

const mermaidId = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_');

/** A model's fields as rows of a table in its spec file: name and type, and (`more`) whether it must be filled and a note. */
function fieldRows(e: RawEntity, more = true): string {
  return Object.entries(e.fields).map(([key, raw]) => {
    const f = fieldInfo(key, raw);
    const type = f.type === 'relation' ? `→ ${f.target}` : f.type === 'enum' ? `one of ${f.values?.join(' · ')}` : f.type;
    return more ? `| ${key} | ${type} | ${f.optional ? '' : 'yes'} | ${f.unique ? 'Unique' : f.default ? `Starts as ${f.default}` : ''} |` : `| ${key} | ${type} |`;
  }).join('\n');
}

/**
 * What the spec stage writes for `plan`'s screens: each model's lists and forms. A list shows a model's first three plain fields; a
 * form every field, the ones that point at another model last.
 */
function entityUi(plan: Plan) {
  return Object.fromEntries(plan.model.entities.map((e) => {
    const infos = Object.entries(e.fields).map(([key, raw]) => fieldInfo(key, raw));
    const plain = infos.filter((f) => f.type !== 'relation').map((f) => f.name);
    return [e.model, { ui: { list: plain.slice(0, 3), form: [...plain, ...infos.filter((f) => f.type === 'relation').map((f) => f.name)] } }];
  }));
}

/** The folder the Spec stage writes for `plan` (its model, pages and look) from the approved Brief. */
function synth(b: Brief, plan: Plan): Record<string, string> {
  const name = b.app.name;
  const files: Record<string, string> = {};
  files['README.md'] = `# ${name} — spec folder

**What it is.** ${b.app.oneLiner}

**Who it's for.** ${b.app.audience}.

Written by Studio from the approved brief. The compiler generates the app from the manifest, workflows and seed in this folder.

| File | What it holds |
|---|---|
| [SPEC.md](SPEC.md) | Product, roles, lifecycles, rules, notifications |
| [data-model.md](data-model.md) | Every record and field |
| [access.md](access.md) | Role × screen and role × move |
| [flows.md](flows.md) | End-to-end journeys |
| [design.md](design.md) | The visual language |
| [elements.md](elements.md) | Kit elements used, and the gaps |

\`\`\`bash
bun run app:create ${b.app.slug}
bun --cwd gen-projects/${b.app.slug} dev
\`\`\`
`;
  files['SPEC.md'] = `# ${name} — master spec

## 1. Summary
${b.app.oneLiner} Built for ${b.app.audience.toLowerCase()}.

## 2. Roles
| Role | Who | Lands on |
|---|---|---|
${b.roles.map((r) => `| **${r.label}** | ${r.description} | ${b.screens.find((s) => s.key === r.landsOn)?.title ?? '—'} |`).join('\n')}

## 3. Lifecycles
${b.lifecycles.map((l) => {
    const rec = b.records.find((r) => r.key === l.record)?.label ?? l.record;
    return `### ${rec}

\`\`\`mermaid
stateDiagram-v2
  direction LR
  [*] --> ${mermaidId(l.states[0]?.key ?? 'NEW')}
${l.moves.flatMap((m) => m.from.map((f) => `  ${mermaidId(f)} --> ${mermaidId(m.to)}: ${m.label}${m.needsNote ? ' (note)' : ''}`)).join('\n')}
${l.states.filter((s) => s.final).map((s) => `  ${mermaidId(s.key)} --> [*]`).join('\n')}
\`\`\`

| Move | From | To | Who | Guard |
|---|---|---|---|---|
${l.moves.map((m) => `| ${m.label} | ${m.from.join(', ')} | ${m.to} | ${m.roles.map((r) => b.roles.find((x) => x.key === r)?.label ?? r).join(', ')} | ${m.guard ?? (m.needsNote ? 'A note is required' : '—')} |`).join('\n')}`;
  }).join('\n\n')}

## 4. Business rules
${b.rules.map((r, i) => `${i + 1}. **${r.kind[0].toUpperCase() + r.kind.slice(1)}.** ${r.text}.`).join('\n')}

## 5. Notifications
| When | To |
|---|---|
${b.notifications.map((n) => `| ${n.when} | ${n.to} |`).join('\n')}

## 6. Reports
${b.reports.map((r) => `- **${r.title}:** ${r.measures}`).join('\n')}
`;
  files['data-model.md'] = `# ${name} — data model

${plan.model.entities.map((e) => `## ${e.model}

| Field | Type | Required | Notes |
|---|---|---|---|
${fieldRows(e)}`).join('\n\n')}
`;
  files['access.md'] = `# ${name} — access

| Screen | ${b.roles.map((r) => r.label).join(' | ')} |
|---|${b.roles.map(() => '---').join('|')}|
${b.screens.map((s) => `| ${s.title} | ${b.roles.map((r) => (s.roles.includes(r.key) ? '✓' : '—')).join(' | ')} |`).join('\n')}
`;
  const first = b.lifecycles[0];
  files['flows.md'] = `# ${name} — flows

## A ${b.records.find((r) => r.key === first?.record)?.label.toLowerCase() ?? 'record'} from start to finish
\`\`\`mermaid
sequenceDiagram
${b.roles.slice(0, 3).map((r) => `  participant ${mermaidId(r.key)} as ${r.label}`).join('\n')}
${(first?.moves ?? []).slice(0, 5).map((m) => `  ${mermaidId(m.roles[0] ?? b.roles[0]?.key ?? 'user')}->>${mermaidId(m.roles[m.roles.length - 1] ?? b.roles[0]?.key ?? 'user')}: ${m.label}`).join('\n')}
\`\`\`
`;
  files['design.md'] = `# ${name} — design

**Direction.** ${b.design.direction}

| Token | Value |
|---|---|
| Canvas | \`${b.design.palette.canvas}\` |
| Ink | \`${b.design.palette.ink}\` |
| Accent | \`${b.design.palette.accent}\` |
| Headings | ${b.design.typeface.heading} |
| Body | ${b.design.typeface.body} |
| Density | ${b.design.density} |
| Corners | ${b.design.corners} |
`;
  files['elements.md'] = `# ${name} — kit elements and gaps

## Reused
- \`dataTable\` for every list, with facets and search
- \`calendar\` for date-led screens
- \`status\` chips for every lifecycle state
- \`facts\` and \`card\` on record pages

## Gaps (listed, not built)
| # | Gap | Fallback |
|---|---|---|
| C12 | \`periodPicker\` | Typed date range in the query |
| D17 | Background sweeps (reminders) | A manual action on the record |
`;
  b.screens.forEach((sc, i) => {   // one file per page, as the Builder writes them (specs/tidemark/modules)
    const id = sc.key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    const entity = plan.model.entities.find((e) => e.model === plan.screens.pages.find((p) => p.id === id)?.entity);
    files[`modules/${String(i + 1).padStart(2, '0')}-${id}.md`] = `# ${sc.title}

${sc.purpose}.
${entity ? `
## What it shows

| Field | Type |
|---|---|
${fieldRows(entity, false)}
` : ''}
## Where it shows up

\`/${id}\` is for ${sc.roles.map((r) => b.roles.find((x) => x.key === r)?.label ?? r).join(', ') || 'everyone'}.
`;
  });
  files[`${b.app.slug}.manifest.json`] = JSON.stringify({
    app: { name: b.app.slug, title: name, description: b.app.oneLiner, currency: b.app.currency, locale: b.app.locale, timezone: b.app.timezone },
    backend: { roles: plan.model.roles.filter((r) => r.name !== 'ADMIN').map(({ name, label, staff }) => ({ name, label, staff })), entities: plan.model.entities },
    frontend: { brand: { name }, design: { colors: { background: b.design.palette.canvas, foreground: b.design.palette.ink, primary: b.design.palette.accent }, typography: { heading: b.design.typeface.heading.toLowerCase(), body: b.design.typeface.body.toLowerCase() } }, auth: plan.screens.auth, pages: b.screens.map((s) => ({ id: s.key, title: s.title, roles: s.roles.map((r) => r.toUpperCase()).join('|') })) },
  }, null, 2);
  files['screens.json'] = JSON.stringify({ ...plan.screens, entities: entityUi(plan) }, null, 2);
  if (BARE.has(b.app.slug)) {
    for (const f of Object.keys(files)) if (f.endsWith('.md')) delete files[f];
    files['look.json'] = JSON.stringify({ v: 2, tokens: plan.look, direction: plan.direction.summary }, null, 2);
    files['proof.json'] = JSON.stringify({ gaps: [], tier: 'simple', domain: null }, null, 2);
    files['seed/catalog.json'] = JSON.stringify(plan.seed.sample, null, 2);
    files['seed/names.json'] = JSON.stringify(Object.fromEntries(plan.model.entities.map((e) => [e.model, {}])), null, 2);
    files['seed/users.json'] = JSON.stringify({ users: plan.seed.demo.map(({ role, email, password, firstName, lastName }) => ({ role, email, password, firstName, lastName })) }, null, 2);
  }
  for (const l of b.lifecycles) {
    files[`workflows/${l.record}.workflow.json`] = JSON.stringify({ name: l.record, entity: b.records.find((r) => r.key === l.record)?.label.replace(/\s+/g, ''), states: l.states.map((s) => s.key), transitions: l.moves.map((m) => ({ action: m.key, from: m.from.length === 1 ? m.from[0] : m.from, to: m.to, roles: m.roles.map((r) => r.toUpperCase()).join('|'), ...(m.needsNote ? { input: { note: 'text!' } } : {}) })) }, null, 2);
  }
  return files;
}

function treeOf(files: Record<string, string>): SpecNode[] {
  const root: SpecNode[] = [];
  for (const p of Object.keys(files).sort((a, b) => order(a.split('/')[0]) - order(b.split('/')[0]) || a.localeCompare(b))) {
    const parts = p.split('/');
    let level = root;
    parts.forEach((part, i) => {
      const at = parts.slice(0, i + 1).join('/');
      let node = level.find((n) => n.name === part);
      if (!node) {
        node = i === parts.length - 1 ? { name: part, path: at, kind: part.endsWith('.json') ? 'json' : 'md' } : { name: part, path: at, kind: 'dir', children: [] };
        level.push(node);
      }
      level = node.children ?? [];
    });
  }
  return root;
}

/**
 * The spec folder of an app as one job left it: the files and their tree. Tidemark's is the real folder on disk, whatever the
 * job; the others are written from the Brief and the plan the job ran with.
 */
export function specFolder(slug: string, brief: Brief, plan: Plan): { files: Record<string, string> | null; tree: SpecNode[] } {
  if (REAL[slug]) {
    const abs = path.join(/*turbopackIgnore: true*/ repoRoot(), REAL[slug]);
    if (existsSync(/*turbopackIgnore: true*/ abs)) return { files: null, tree: walk(abs) };
  }
  const files = synth(brief, plan);
  return { files, tree: treeOf(files) };
}

/** One file of a folder `specFolder` made (null: the folder is Tidemark's, on disk): its text, or null when there is none. */
export function specFile(slug: string, files: Record<string, string> | null, rel: string): string | null {
  if (rel.includes('..')) return null;
  if (files) return files[rel] ?? null;
  const abs = path.join(/*turbopackIgnore: true*/ repoRoot(), REAL[slug], rel);
  return existsSync(/*turbopackIgnore: true*/ abs) ? readFileSync(/*turbopackIgnore: true*/ abs, 'utf8') : null;
}
