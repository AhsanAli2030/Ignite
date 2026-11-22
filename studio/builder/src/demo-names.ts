/**
 * The demo data's names and titles in the business's own words. `app:autoseed` makes the demo rows from the data
 * model alone (no AI), so its words suit any business: a wedding planner's tasks read "Set up the new workstation"
 * and its weddings "Orchard Wedding". It lists the fields it filled from its word lists (`nameable`); one short call
 * writes values for them from the brief, kept in specs/<app>/seed/names.json, which every later reseed reads.
 *
 * A value may name the row its own row is linked to (a wedding its couple) and no other: the generator says which
 * row that is, and a value that names another one is sent back, so the demo never shows "Priya and Sam's wedding"
 * as Hana and Joe's.
 */
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { def, reply, type Agent, type AnyTool } from './agent.ts';
import { effort } from './models.ts';

type Links = Record<string, { record: string; rows: number[] }>;
export type Nameable = Record<string, { rows: number; fields: string[]; long?: string[]; owner?: string; links?: Links }>;
export type SeedNames = Record<string, Record<string, string[]>>;
type Ask = Record<string, { values: number; fields: string[]; long?: string[]; firstRowBelongsTo?: string; links?: Links }>;

/** A row's label first (its title or name), then other short fields, then long text: three a record at most. */
const LABEL = /^(title|name|names|label|subject|headline|company)$|(Title|Name)$/;
const PER_RECORD = 3;
/** More rows than this reuse the list from the top. */
const MAX_VALUES = 40;

const ranked = (x: Nameable[string]) => {
  const long = x.long ?? [];
  const rank = (f: string) => (LABEL.test(f) ? 0 : long.includes(f) ? 2 : 1);
  return [...x.fields].sort((a, b) => rank(a) - rank(b)).slice(0, PER_RECORD);
};

/** What has no words of its own yet: by record, the fields (the ones a person reads first) and how many values. */
export function missingNames(nameable: Nameable, have: SeedNames, people: { role: string; name: string }[]): Ask {
  const ask: Ask = {};
  for (const [entity, x] of Object.entries(nameable)) {
    const fields = ranked(x).filter((f) => !have[entity]?.[f]?.length);
    if (!fields.length) continue;
    const owner = x.owner ? people.find((p) => p.role === x.owner)?.name : undefined;
    const long = fields.filter((f) => x.long?.includes(f));
    const values = Math.min(x.rows, MAX_VALUES);
    const links = Object.fromEntries(Object.entries(x.links ?? {}).map(([f, l]) => [f, { record: l.record, rows: l.rows.slice(0, values) }]));
    ask[entity] = { values, fields, ...(long.length ? { long } : {}), ...(owner ? { firstRowBelongsTo: owner } : {}), ...(Object.keys(links).length ? { links } : {}) };
  }
  return ask;
}

/** The lists already written for the records the ask links to and doesn't ask for: the namer names those rows by them. */
export function knownNames(nameable: Nameable, ask: Ask, have: SeedNames): SeedNames {
  const out: SeedNames = {};
  for (const a of Object.values(ask)) {
    for (const l of Object.values(a.links ?? {})) {
      const label = nameable[l.record] ? ranked(nameable[l.record])[0] : undefined;
      if (label && have[l.record]?.[label] && !ask[l.record]?.fields.includes(label)) (out[l.record] ??= {})[label] = have[l.record][label];
    }
  }
  return out;
}

const COMMON = new Set(['The', 'And', 'For', 'With', 'From', 'Into', 'Our', 'Their', 'This', 'That', 'New', 'All', 'Not']);
/** The capitalised words of each row's label that no other row's has: what names that row. */
function ownWords(list: string[]): Set<string>[] {
  const words = list.map((v) => new Set((v.match(/\b[A-Z][\p{L}-]{2,}/gu) ?? []).map((w) => w.replace(/['’]s$/, '')).filter((w) => !COMMON.has(w))));
  const count = new Map<string, number>();
  for (const s of words) for (const w of s) count.set(w, (count.get(w) ?? 0) + 1);
  return words.map((s) => new Set([...s].filter((w) => count.get(w) === 1)));
}

/**
 * Lists that are whole, by the ask: enough values, none empty or too long, a short field's all different, none naming
 * a row it isn't linked to. Records in the ask's order, parents before children (the generator's): a child is checked
 * against the names its parent was given in the same call (`label` reads what is good so far).
 */
function check(ask: Ask, given: SeedNames, label: (record: string, now: SeedNames) => string[] | undefined): { good: SeedNames; problems: string[] } {
  const good: SeedNames = {};
  const problems: string[] = [];
  for (const [entity, a] of Object.entries(ask)) {
    for (const field of a.fields) {
      const list = given[entity]?.[field];
      const where = `${entity}.${field}`;
      if (!Array.isArray(list)) { problems.push(`${where}: missing (${a.values} values)`); continue; }
      const values = list.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
      const long = a.long?.includes(field);
      const max = long ? 400 : 120;
      if (values.length < a.values) { problems.push(`${where}: ${values.length} values, needs ${a.values}`); continue; }
      const tooLong = values.find((v) => v.length > max);
      if (tooLong) { problems.push(`${where}: "${tooLong.slice(0, 60)}…" is longer than ${max} characters`); continue; }
      if (!long && new Set(values.map((v) => v.toLowerCase())).size < values.length) { problems.push(`${where}: some values repeat; every one must be different`); continue; }
      const wrong = Object.entries(a.links ?? {}).flatMap(([rel, l]) => misnamed(values.slice(0, a.values), rel, l, label(l.record, good)));
      if (wrong.length) { problems.push(`${where}: ${wrong.slice(0, 4).join('; ')}${wrong.length > 4 ? ` (and ${wrong.length - 4} more)` : ''}`); continue; }
      (good[entity] ??= {})[field] = values.slice(0, a.values);
    }
  }
  return { good, problems };
}

/** The values that name a row of `link.record` other than the one their row is linked to (none when that record has no names). */
function misnamed(values: string[], rel: string, link: Links[string], parents: string[] | undefined): string[] {
  if (!parents) return [];
  const words = ownWords(parents);
  const wrong: string[] = [];
  values.forEach((v, k) => {
    const own = link.rows[k] ?? -1;
    const hit = words.findIndex((ws, j) => j !== own && [...ws].some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(v) && !(own >= 0 && words[own]?.has(w))));
    if (hit >= 0) wrong.push(`value ${k} "${v.slice(0, 50)}" names ${link.record} ${hit} ("${parents[hit]}"), but its ${rel} is ${own >= 0 ? `${link.record} ${own} ("${parents[own]}")` : 'none'}`);
  });
  return wrong;
}

/**
 * The names written before, without the lists that no longer fit the rows' links: the generator links rows anew when
 * the data model or the workflows change (a state that needs a couple sends a wedding to the demo couple), so a title
 * that named its couple may now name another. Those lists, and the lists that named a row of a record whose names
 * went, are dropped, to be written again; never kept wrong.
 */
export function dropMislinked(nameable: Nameable, have: SeedNames): { names: SeedNames; dropped: string[] } {
  const names: SeedNames = structuredClone(have);
  const dropped: string[] = [];
  const labelOf = (record: string) => (nameable[record] ? ranked(nameable[record])[0] : undefined);
  // the generator's order: parents before children
  for (const [entity, x] of Object.entries(nameable)) {
    const lists = names[entity];
    if (!lists) continue;
    for (const [field, values] of Object.entries(lists)) {
      const stale = Object.entries(x.links ?? {}).some(([rel, l]) => {
        const lf = labelOf(l.record) ?? '';
        const gone = have[l.record]?.[lf] && !names[l.record]?.[lf];
        // its parent's names went: it may name none of them any more
        if (gone) return misnamed(values.slice(0, x.rows), rel, { record: l.record, rows: values.map(() => -1) }, have[l.record][lf]).length > 0;
        return misnamed(values.slice(0, x.rows), rel, l, names[l.record]?.[lf]).length > 0;
      });
      if (!stale) continue;
      delete lists[field];
      dropped.push(`${entity}.${field}`);
    }
    if (!Object.keys(lists).length) delete names[entity];
  }
  return { names, dropped };
}

export function namerAgent(model: string, system: string, nameable: Nameable, ask: Ask, have: SeedNames, onNames: (n: SeedNames) => void): Agent {
  let kept: SeedNames = {};
  // a parent's names: from this call, an earlier one, or written before
  const label = (record: string, now: SeedNames) => {
    const f = nameable[record] ? ranked(nameable[record])[0] : undefined;
    return f ? (now[record]?.[f] ?? kept[record]?.[f] ?? have[record]?.[f]) : undefined;
  };
  const tools: AnyTool[] = [
    def(tool(
      'set_names',
      'Set the values: { names: { <Record>: { <field>: [values…] } } }, every record and field the ask lists. Returns ok, or what to put again.',
      { names: z.record(z.string(), z.record(z.string(), z.array(z.string()))) },
      async ({ names }) => {
        const { good, problems } = check(ask, names, label);
        kept = mergeNames(kept, good);
        onNames(good);
        // what was right is kept: only what's listed needs putting again
        for (const [e, fields] of Object.entries(good)) for (const f of Object.keys(fields)) ask[e].fields = ask[e].fields.filter((x) => x !== f);
        for (const e of Object.keys(ask)) if (!ask[e].fields.length) delete ask[e];
        if (problems.length) return reply(`Kept the rest. Put these again with set_names:\n${problems.map((p) => `- ${p}`).join('\n')}`, true);
        return reply({ ok: true });
      },
    )),
  ];
  return { name: 'namer', model, effort: effort('SMALL'), maxTurns: 4, system, tools, endAfter: (t) => t === 'set_names' };
}

export const namerTask = (briefText: string, ask: Ask, known: SeedNames) =>
  `${briefText}\n\n<ask>\n${JSON.stringify(ask)}\n</ask>${Object.keys(known).length ? `\n\n<known>\n${JSON.stringify(known)}\n</known>` : ''}\n\nCall set_names now.`;

export function mergeNames(have: SeedNames, more: SeedNames): SeedNames {
  const out: SeedNames = structuredClone(have);
  for (const [e, fields] of Object.entries(more)) out[e] = { ...(out[e] ?? {}), ...fields };
  return out;
}
