/**
 * Lint: contradictions in a Brief. Blocking items stop Approve; advisory items are shown beside them.
 */
import type { Brief } from './brief';

export type LintItem = { level: 'blocking' | 'advisory'; section: string; message: string };

export function lint(b: Brief): LintItem[] {
  const out: LintItem[] = [];
  const block = (section: string, message: string) => out.push({ level: 'blocking', section, message });
  const advise = (section: string, message: string) => out.push({ level: 'advisory', section, message });

  const roles = new Set(b.roles.map((r) => r.key));
  const records = new Set(b.records.map((r) => r.key));

  const dupes = (section: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) block(section, `"${k}" is used twice`);
      seen.add(k);
    }
  };
  dupes('Roles', b.roles.map((r) => r.key));
  dupes('Records', b.records.map((r) => r.key));
  dupes('Screens', b.screens.map((s) => s.key));

  for (const r of b.records) {
    for (const f of r.fields) {
      if (f.type === 'relation' && (!f.relation || !records.has(f.relation.to))) {
        block('Records', `${r.label} → ${f.label} links to a record that doesn't exist`);
      }
      if (f.type === 'enum' && !(f.options && f.options.length)) advise('Records', `${r.label} → ${f.label} has no options yet`);
    }
    if (r.ownedBy && !roles.has(r.ownedBy)) block('Records', `${r.label} is owned by an unknown role "${r.ownedBy}"`);
  }

  for (const l of b.lifecycles) {
    const label = b.records.find((r) => r.key === l.record)?.label ?? l.record;
    if (!records.has(l.record)) block('Lifecycles', `The lifecycle "${l.record}" has no record`);
    const states = new Set(l.states.map((s) => s.key));
    for (const m of l.moves) {
      for (const s of [...m.from, m.to]) if (!states.has(s)) block('Lifecycles', `${label}: "${m.label}" uses an unknown state "${s}"`);
      for (const r of m.roles) if (!roles.has(r)) block('Lifecycles', `${label}: "${m.label}" names an unknown role "${r}"`);
    }
    if (l.states.length && !l.states.some((s) => s.final)) advise('Lifecycles', `${label} has no final state`);
  }

  for (const s of b.screens) for (const r of s.roles) if (!roles.has(r)) block('Screens', `"${s.title}" names an unknown role "${r}"`);
  for (const r of b.roles) if (!b.screens.some((s) => s.roles.includes(r.key))) advise('Screens', `${r.label} has no screen yet`);
  for (const r of b.records) {
    if (!b.screens.some((s) => s.key.toLowerCase().includes(r.key.toLowerCase()))) advise('Screens', `${r.label} has no list or record screen`);
  }
  for (const p of b.demo.personas) if (!roles.has(p.role)) block('Demo data', `${p.name} has an unknown role "${p.role}"`);

  return out;
}

export const isBlocked = (items: LintItem[]) => items.some((i) => i.level === 'blocking');
