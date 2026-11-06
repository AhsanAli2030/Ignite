/**
 * The generated spec folder. Tidemark is real (specs/tidemark on disk); for the other projects the
 * mock writes the folder the Builder would, from the approved Brief, so the reading view has
 * believable documents to show.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Brief } from 'studio-shared';
import type { SpecNode } from './schemas';

const REAL: Record<string, string> = { tidemark: 'specs/tidemark' };

function repoRoot(): string {
  let dir = process.cwd();
  while (!existsSync(path.join(dir, 'specs')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return dir;
}

function walk(abs: string, rel = ''): SpecNode[] {
  return readdirSync(abs)
    .filter((n) => !n.startsWith('.'))
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .flatMap((n): SpecNode[] => {
      const full = path.join(abs, n);
      const p = rel ? `${rel}/${n}` : n;
      if (statSync(full).isDirectory()) return [{ name: n, path: p, kind: 'dir', children: walk(full, p) }];
      if (n.endsWith('.md')) return [{ name: n, path: p, kind: 'md' }];
      if (n.endsWith('.json')) return [{ name: n, path: p, kind: 'json' }];
      return [];
    });
}
const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };

/* ---------- synthesised from a Brief ---------- */

const mermaidId = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_');

function synth(b: Brief): Record<string, string> {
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

${b.records.map((r) => `## ${r.label}
${r.description}${r.ownedBy ? ` Scoped to the ${b.roles.find((x) => x.key === r.ownedBy)?.label.toLowerCase()} who owns it.` : ''}

| Field | Type | Required | Notes |
|---|---|---|---|
${r.fields.map((f) => `| ${f.label} | ${f.type === 'relation' ? `→ ${b.records.find((x) => x.key === f.relation?.to)?.label ?? f.relation?.to}` : f.type === 'enum' ? `one of ${f.options?.join(' · ')}` : f.type} | ${f.required ? 'yes' : ''} | ${f.notes ?? ''} |`).join('\n')}`).join('\n\n')}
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
    files[`modules/${String(i + 1).padStart(2, '0')}-${id}.md`] = `# ${sc.title}

${sc.purpose}.

## Where it shows up

\`/${id}\` is for ${sc.roles.map((r) => b.roles.find((x) => x.key === r)?.label ?? r).join(', ') || 'everyone'}.
`;
  });
  files[`${b.app.slug}.manifest.json`] = JSON.stringify({
    app: { name: b.app.slug, title: name, description: b.app.oneLiner, currency: b.app.currency, locale: b.app.locale, timezone: b.app.timezone },
    backend: { roles: b.roles.filter((r) => r.key !== 'admin').map((r) => ({ name: r.key.toUpperCase(), label: r.label, staff: r.staff })), entities: b.records.map((r) => ({ model: r.label.replace(/\s+/g, ''), fields: Object.fromEntries(r.fields.map((f) => [f.key, f.type === 'relation' ? { rel: f.relation?.to } : `${f.type}${f.required ? '' : '?'}`])) })) },
    frontend: { brand: { name }, design: { colors: { background: b.design.palette.canvas, foreground: b.design.palette.ink, primary: b.design.palette.accent }, typography: { heading: b.design.typeface.heading.toLowerCase(), body: b.design.typeface.body.toLowerCase() } }, pages: b.screens.map((s) => ({ id: s.key, title: s.title, roles: s.roles.map((r) => r.toUpperCase()).join('|') })) },
  }, null, 2);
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

export function specTree(slug: string, brief: Brief): SpecNode[] {
  if (REAL[slug]) {
    const abs = path.join(repoRoot(), REAL[slug]);
    if (existsSync(abs)) return walk(abs);
  }
  return treeOf(synth(brief));
}

export function specFile(slug: string, brief: Brief, rel: string): string | null {
  if (rel.includes('..')) return null;
  if (REAL[slug]) {
    const abs = path.join(repoRoot(), REAL[slug], rel);
    return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
  }
  return synth(brief)[rel] ?? null;
}
