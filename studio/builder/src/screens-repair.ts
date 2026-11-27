/**
 * The screens plan's mechanical problems, repaired in code before the screens agent hears of them: exactly the change
 * each check asks for, when only one change can answer it (a required field added to a form, a filter renamed off a
 * facet, a component the brief doesn't have dropped from a page…). The agent was spending a round on each of these (in
 * 251 of 286 Spec runs), while the page writers waited for the plan. What takes judgment (grouping a long menu, a missing
 * page, a role) still goes back to the agent. Each repair is logged (`screens-repair:`), so the prompt can learn it.
 *
 * Works on the plan as the agent wrote it (`raw`, the object its patches apply to), in place.
 */
import type { RawEntity } from 'studio-shared';

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** The `ui` of a record in the plan, made the plan's own (the plan's `ui` replaces the data model's whole: planManifest). */
function uiOf(raw: Obj, model: string, base: RawEntity[]): Obj {
  const entities = (obj(raw.entities) ? raw.entities : (raw.entities = {})) as Obj;
  const keys = (obj(entities[model]) ? entities[model] : (entities[model] = {})) as Obj;
  if (!obj(keys.ui)) keys.ui = structuredClone(((base.find((e) => e.model === model) as { ui?: unknown } | undefined)?.ui as Obj | undefined) ?? {});
  return keys.ui as Obj;
}

/** The record a problem's pointer names (`entities/3/…`: the data model's fourth record, as the plan is checked). */
const modelAt = (problem: string, base: RawEntity[]) => {
  const i = /^entities\/(\d+)\//.exec(problem)?.[1];
  return i === undefined ? undefined : base[Number(i)]?.model;
};

/** A filter's new name: off the facets and the reserved query words, and free in this record's filters. */
function freeName(filters: Obj, name: string): string {
  for (let n = `${name}Filter`, i = 2; ; n = `${name}Filter${i++}`) if (!(n in filters)) return n;
}

/** Text cut to `max` characters at its last sentence (or word) end. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 1)).replace(/[\s,;:–—-]+$/, '')}…`.slice(0, max);
}

/** Before the plan's shape is checked: page words over their limits (screens-file.ts PlanPage), cut at a sentence. */
export function repairWords(raw: Obj): string[] {
  const done: string[] = [];
  for (const p of Array.isArray(raw.pages) ? raw.pages : []) {
    if (!obj(p)) continue;
    for (const [key, max] of [['about', 300], ['lead', 200], ['empty', 200]] as const) {
      const v = p[key];
      if (typeof v === 'string' && v.length > max) {
        p[key] = clip(v, max);
        done.push(`page "${String(p.id)}": ${key} cut to ${max} characters`);
      }
    }
  }
  return done;
}

/** The problems code can answer, answered in `raw`; returns what it changed (empty: nothing it could). */
export function repairScreens(raw: Obj, problems: string[], base: RawEntity[]): string[] {
  const done: string[] = [];
  for (const problem of problems) {
    let m: RegExpExecArray | null;
    // a required field a create could never supply: it goes in the form
    if ((m = /^entities\/\d+\/ui\/form: (\w+)\.(\w+) is required but not in "ui\.form"/.exec(problem))) {
      const ui = uiOf(raw, m[1], base);
      const form = Array.isArray(ui.form) ? (ui.form as unknown[]) : (ui.form = []) as unknown[];
      if (!form.includes(m[2])) {
        form.push(m[2]);
        done.push(`${m[1]}.ui.form + ${m[2]} (required)`);
      }
      continue;
    }
    // a public key that isn't a unique string field: the record keeps its own address
    if ((m = /^entities\/\d+\/ui\/publicKey: "[^"]*" must be a unique string field/.exec(problem))) {
      const model = modelAt(problem, base);
      if (!model) continue;
      const ui = uiOf(raw, model, base);
      if ('publicKey' in ui) {
        delete ui.publicKey;
        done.push(`${model}.ui.publicKey removed (not a unique string field)`);
      }
      continue;
    }
    // a filter named like a facet the list already has, or a reserved query word: renamed
    if ((m = /^entities\/\d+\/ui\/filters\/(\w+): "\w+" (?:is already a facet of \w+|is a reserved query param)/.exec(problem))) {
      const model = modelAt(problem, base);
      if (!model) continue;
      const filters = uiOf(raw, model, base).filters;
      if (!obj(filters) || !(m[1] in filters)) continue;
      const to = freeName(filters, m[1]);
      filters[to] = filters[m[1]];
      delete filters[m[1]];
      done.push(`${model}.ui.filters.${m[1]} renamed ${to}`);
      continue;
    }
    // a filter on a relation: the relation is a facet of the list already
    if ((m = /^entities\/\d+\/ui\/filters\/(\w+)\/op: "[^"]*" doesn't apply to relation field/.exec(problem))) {
      const model = modelAt(problem, base);
      if (!model) continue;
      const filters = uiOf(raw, model, base).filters;
      if (!obj(filters) || !(m[1] in filters)) continue;
      delete filters[m[1]];
      done.push(`${model}.ui.filters.${m[1]} removed (a relation is a facet already)`);
      continue;
    }
    // a filter on a field that isn't there, with the one it surely meant
    if ((m = /^entities\/\d+\/ui\/filters\/(\w+)\/field: \w+ has no field "\w+" \(did you mean "(\w+)"\?\)/.exec(problem))) {
      const model = modelAt(problem, base);
      if (!model) continue;
      const filter = (uiOf(raw, model, base).filters as Obj | undefined)?.[m[1]];
      if (!obj(filter)) continue;
      filter.field = m[2];
      done.push(`${model}.ui.filters.${m[1]}.field → ${m[2]}`);
      continue;
    }
    // a list column that isn't a field of the record
    if ((m = /^entities\/\d+\/ui\/list: \w+ has no field "(\w+)"/.exec(problem))) {
      const model = modelAt(problem, base);
      if (!model) continue;
      const ui = uiOf(raw, model, base);
      if (!Array.isArray(ui.list) || !ui.list.includes(m[1])) continue;
      ui.list = (ui.list as unknown[]).filter((x) => x !== m![1]);
      done.push(`${model}.ui.list − ${m[1]} (no such field)`);
      continue;
    }
    // a component the brief doesn't have, named on a page
    if ((m = /^page "([^"]+)": "([^"]+)" is not one of the brief's components/.exec(problem))) {
      const page = (Array.isArray(raw.pages) ? raw.pages : []).find((p) => obj(p) && p.id === m![1]) as Obj | undefined;
      if (!page || !Array.isArray(page.components)) continue;
      page.components = (page.components as unknown[]).filter((c) => c !== m![2]);
      if (!(page.components as unknown[]).length) delete page.components;
      done.push(`page "${m[1]}": component "${m[2]}" removed (not in the brief)`);
      continue;
    }
    // a page holding a component an element delivers is designed by a writer
    if ((m = /^page "([^"]+)" holds \w+, which needs its element placed: set "custom": true on it/.exec(problem))) {
      const page = (Array.isArray(raw.pages) ? raw.pages : []).find((p) => obj(p) && p.id === m![1]) as Obj | undefined;
      if (!page || page.custom === true) continue;
      page.custom = true;
      done.push(`page "${m[1]}": custom (it holds an element)`);
      continue;
    }
    // the brief's board or calendar screen is designed with that element
    if ((m = /^page "([^"]+)" is the brief's ".*" screen, a (board|calendar): set "custom": true on it/.exec(problem))) {
      const page = (Array.isArray(raw.pages) ? raw.pages : []).find((p) => obj(p) && p.id === m![1]) as Obj | undefined;
      if (!page || page.custom === true) continue;
      page.custom = true;
      done.push(`page "${m[1]}": custom (the brief's ${m[2]})`);
      continue;
    }
    // the account menu repeating the area's menu: it keeps the person's own things
    if ((m = /^navbar\.account\.byRole\.(\w+) repeats (.+) from the area's menu/.exec(problem))) {
      const repeated = new Set([...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
      const byRole = ((raw.navbar as Obj | undefined)?.account as Obj | undefined)?.byRole as Obj | undefined;
      const links = byRole?.[m[1]];
      if (!Array.isArray(links)) continue;
      byRole![m[1]] = links.filter((l) => !(obj(l) && typeof l.page === 'string' && repeated.has(l.page)));
      done.push(`navbar.account.byRole.${m[1]} − ${[...repeated].join(', ')} (in the area's menu)`);
      continue;
    }
  }
  return done;
}
