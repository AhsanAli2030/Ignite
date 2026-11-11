/**
 * The approved spec, compact, for the agents that build on it (the screens agent, the page writers and their
 * fixers): each record's fields and keys, each workflow's states, moves and the inputs every action takes, the
 * seeded people — the facts a page needs, without the steps and effects behind them.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { workflowKey, type RawEntity, type RawField, type RawRole, type RawWorkflow } from 'studio-shared';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
export const readJson = (p: string): any => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};

export type SeedUser = { email: string; password: string; role: string; firstName: string; lastName: string };

/** The spec on disk: the manifest, the workflow files by name, the seeded people. */
export function specOnDisk(root: string, slug: string) {
  const dir = path.join(root, 'specs', slug);
  const manifest = readJson(path.join(dir, `${slug}.manifest.json`));
  const wfDir = path.join(dir, 'workflows');
  const files: Record<string, RawWorkflow> = {};
  if (existsSync(wfDir)) for (const f of readdirSync(wfDir).filter((n) => n.endsWith('.json')).sort()) files[f] = readJson(path.join(wfDir, f));
  const users = (readJson(path.join(dir, 'seed', 'users.json'))?.users ?? []) as SeedUser[];
  const catalog = (readJson(path.join(dir, 'seed', 'catalog.json')) ?? {}) as Record<string, unknown>;
  return { dir, manifest, files, users, catalog };
}

const fieldType = (f: RawField) => (typeof f === 'string' ? f : 'values' in f ? `enum(${f.values.join('|')})${f.optional ? '?' : ''}` : `→ ${f.relation}${f.optional ? '?' : ''}`);
const inputs = (input: unknown) =>
  input && typeof input === 'object' ? Object.entries(input as Record<string, { type?: string; required?: boolean; entity?: string; of?: string }>).map(([k, v]) => `${k}${v?.required ? '!' : ''}:${v?.type ?? '?'}${v?.entity ? `(${v.entity})` : v?.of ? `(${v.of})` : ''}`) : [];

/** Each record: its fields with their types, and the access and presentation keys it already has. */
export function compactEntities(entities: RawEntity[]) {
  return entities.map((e) => ({
    model: e.model,
    fields: Object.fromEntries(Object.entries(e.fields).map(([k, f]) => [k, fieldType(f)])),
    ...(e.system?.length ? { system: e.system } : {}),
    ...Object.fromEntries(['api', 'ui', 'publicWhere', 'detail'].filter((k) => e[k] !== undefined).map((k) => [k, e[k]])),
  }));
}

/** What a list of steps does, in a few words: what a screen may honestly promise about the action. */
function does(steps: unknown): string {
  const out: string[] = [];
  const walk = (list: unknown) => {
    for (const st of (Array.isArray(list) ? list : []) as Record<string, any>[]) {
      if (st.set) out.push(`sets ${Object.keys(st.set).join(', ')}`);
      else if (st.update) out.push(`updates ${st.update}${st.require ? ' (or refuses)' : ''}`);
      else if (st.adjust) out.push(`adds to ${st.adjust}.${st.field}`);
      else if (st.create) out.push(`creates a ${st.create}`);
      else if (st.dispatch) out.push('works out the price of the trip on the server');
      else if (st.stay) out.push('books the dates');
      else if (st.charge) out.push('takes a card payment');
      else if (st.transition) out.push(`moves ${st.transition.workflow ?? 'it'} by ${st.transition.action}`);
      else if (st.notify) out.push('notifies someone');
      else if (st.assert) out.push(`refuses unless: ${st.message}`);
      if (st.then) walk(st.then);
      if (st.else) walk(st.else);
      if (st.do) walk(st.do);
    }
  };
  walk(steps);
  return [...new Set(out)].join('; ');
}

type Asks = { requireNote?: unknown; requireFields?: string[] };

/** What a move refuses without, beyond its inputs. */
const asks = ({ pre }: { pre?: Asks }) => `${pre?.requireNote ? ' · needs a note' : ''}${pre?.requireFields?.length ? ` · the record must already have: ${pre.requireFields.join(', ')}` : ''}`;

/**
 * Each workflow: who it moves, its states, each move (who may make it, what it asks for), each procedure. `effects` adds
 * what each one really does, for the people writing the words around it. The test binder doesn't get those: it must say
 * what should happen, not what does.
 */
export function compactWorkflows(workflows: RawWorkflow[], opts: { effects?: boolean } = {}) {
  const say = (steps: unknown) => {
    const d = opts.effects ? does(steps) : '';
    return d ? ` · does: ${d}` : '';
  };
  return workflows.map((w) => ({
    key: workflowKey(w),
    kind: w.kind,
    ...(w.label ? { label: w.label } : {}),
    ...(w.subject ? { subject: w.subject } : {}),
    ...(w.role ? { role: w.role } : {}),
    ...(w.principal ? { principal: w.principal } : {}),
    ...(w.states ? { states: w.states, initial: w.initial } : {}),
    ...(w.transitions?.length
      ? { moves: w.transitions.map((t) => `${t.action}: ${[t.from].flat().join('|')} → ${t.to} by ${t.roles}${t.input ? ` · inputs ${inputs(t.input).join(', ')}` : ''}${asks(t as { pre?: Asks })}${say((t as { effects?: unknown }).effects)}`) }
      : {}),
    ...(w.procedures?.length
      ? { procedures: w.procedures.map((p) => `${p.name} (${p.label}) by ${p.roles}${(p as { subject?: string }).subject ? ` · on a ${(p as { subject?: string }).subject}: needs "on"` : ''}${(p as { input?: unknown }).input ? ` · inputs ${inputs((p as { input?: unknown }).input).join(', ')}` : ''}${say((p as { steps?: unknown }).steps)}`) }
      : {}),
  }));
}

/** The roles with their words: ADMIN always exists. */
export const roleWords = (roles: RawRole[]) => [{ name: 'ADMIN', label: 'Admin', staff: true }, ...roles.filter((r) => r.name !== 'ADMIN')];

/** One demo sign-in per role, from the seeded people, as `frontend.auth.demoAccounts`. */
export function demoAccounts(users: SeedUser[], roles: RawRole[]) {
  const label = (role: string) => roleWords(roles).find((r) => r.name === role)?.label ?? role;
  return users
    .filter((u, i) => users.findIndex((x) => x.role === u.role) === i)
    .map((u) => ({ label: `${u.firstName} ${u.lastName} · ${label(u.role)}`, email: u.email, password: u.password }));
}

/** The demo data in a line per record ("Book 14 · Order 22"), for prompts. */
export const catalogCounts = (catalog: Record<string, unknown>) =>
  Object.entries(catalog).filter(([k, v]) => k !== '$schema' && Array.isArray(v)).map(([k, v]) => `${k} ${(v as unknown[]).length}`).join(' · ');
