/**
 * The Brief's UI components through the Spec and the Build: what each needs from the data model, which page shows it,
 * and the check that it is really there at the end (studio-shared `components.ts` is the catalogue).
 *
 *   Spec     the schema agent hears which field kind each component needs on which record, and can't finish while
 *            one is missing; the screens agent puts each component on a page (`pages[].components`).
 *   Build    each page writer hears the components of its page with the element that delivers them and an example
 *            node; after the pages compile, `uncovered` lists the components no page delivers: their pages go back
 *            to their writers once, and what is still missing becomes a gap the person is told about.
 */
import { COMPONENTS, componentEls, componentsIn, type Brief, type BriefComponent, type ComponentSpec } from 'studio-shared';

export interface PlannedComponent extends BriefComponent {
  /** found in the Brief's prose, not recorded by the interview */
  inferred?: boolean;
}

const spec = (id: string): ComponentSpec | undefined => (COMPONENTS as Record<string, ComponentSpec>)[id];

/** Generator shorthand for a catalogue kind (`string[]` stays, `signature` stays). */
const shorthandOf = (kind: string) => kind;

/** The components a build must deliver: the Brief's own, then asks its prose holds that the interview didn't record. */
export function plannedComponents(b: Brief): PlannedComponent[] {
  const out: PlannedComponent[] = b.components.map((c) => ({ ...c }));
  const have = new Set(out.map((c) => c.id));
  const add = (id: string, ask: string, where: { record?: string; field?: string; screen?: string }) => {
    if (have.has(id)) return;
    have.add(id);
    out.push({ id, ask, roles: [], inferred: true, ...where });
  };
  for (const r of b.records) {
    for (const f of r.fields) for (const id of componentsIn(`${f.label} ${f.notes ?? ''}`)) add(id, `${r.label} → ${f.label}${f.notes ? `: ${f.notes}` : ''}`, { record: r.key, field: f.key });
    for (const id of componentsIn(r.description)) add(id, `${r.label}: ${r.description}`, { record: r.key });
  }
  for (const s of b.screens) for (const id of componentsIn(`${s.title} ${s.purpose}`)) add(id, `${s.title}: ${s.purpose}`, { screen: s.key });
  for (const r of b.rules) for (const id of componentsIn(r.text)) add(id, r.text, {});
  return out;
}

/** modelName as the contract writes it (treatmentNote → TreatmentNote). */
const model = (key: string) => key.replace(/[^A-Za-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase());

/** What the schema agent hears: the field each component needs. */
export function componentsForSchema(list: PlannedComponent[]): string {
  const lines = list.flatMap((c) => {
    const s = spec(c.id);
    if (s?.place) return [`- "${c.ask}" (${c.id}): two int fields \`latE6\` and \`lngE6\` (latitude and longitude ×1,000,000) on ${c.record ? model(c.record) : 'the record that is shown on the map'}`];
    if (!s?.kind) return [];
    const on = c.record ? `${model(c.record)}${c.field ? `.${c.field}` : ''}` : 'the record it belongs to';
    if (s.schema) return [`- "${c.ask}" (${c.id}): ${s.schema}${c.record ? ` (it belongs to ${model(c.record)})` : ''}`];
    return [`- "${c.ask}" (${c.id}): a \`${shorthandOf(s.kind)}\` field on ${on}`];
  });
  if (!lines.length) return '';
  return `\n\n<components>\nThe person asked for these on screen. Each needs a field of exactly this kind (never string or text in its place: a signature is "signature", a film "video", a document "pdf", program code "source", tags "string[]"); add it if the record doesn't have it. done refuses while one is missing.\n${lines.join('\n')}\n</components>`;
}

type RawEntities = Map<string, { model: string; fields?: Record<string, unknown> }>;

/** The kind a raw field (shorthand or object) has, as the generator reads it. */
function kindOf(f: unknown): string | undefined {
  if (typeof f !== 'string') return undefined;
  const m = /^([a-z]+)(?:\([^)]*\))?(?:<-\w+)?(\[\])?/.exec(f.trim());
  if (!m) return undefined;
  return m[2] ? `${m[1]}[]` : m[1];
}

/** The components whose field kind no entity has yet: what the schema agent must still add. */
export function missingComponentFields(list: PlannedComponent[], entities: RawEntities): string[] {
  const out: string[] = [];
  // a map needs places: some record with a latitude and a longitude (ints in microdegrees)
  const placed = [...entities.values()].some((e) => {
    const names = Object.entries(e.fields ?? {}).filter(([, f]) => typeof f === 'string' && /^int/.test(f)).map(([n]) => n.toLowerCase());
    return names.some((n) => /^lat/.test(n)) && names.some((n) => /^(lng|lon)/.test(n));
  });
  const mapAsk = list.find((c) => spec(c.id)?.place);
  if (mapAsk && !placed) out.push(`"${mapAsk.ask}" (${mapAsk.id}) needs places on the map: add int fields latE6 and lngE6 to ${mapAsk.record ? model(mapAsk.record) : 'the record shown on the map'}`);
  for (const c of list) {
    const s = spec(c.id);
    if (!s?.kind) continue;
    const want = s.kind;
    const accepts = (k?: string) => !!k && (k === want || (want === 'image' && (k === 'image[]' || k === 'signature')) || (want === 'file' && /^(file|image|pdf|video|audio)(\[\])?$/.test(k)) || k === `${want}[]`);
    // a quiz or poll also keeps each set of answers: a record with a json field and a link to the form's record
    if (s.answers) {
      const forms = [...entities.values()].filter((e) => Object.values(e.fields ?? {}).some((f) => accepts(kindOf(f))));
      const keeps = forms.length > 0 && [...entities.values()].some((e) => {
        const fs = Object.values(e.fields ?? {});
        return fs.some((f) => kindOf(f) === 'json') && fs.some((f) => !!f && typeof f === 'object' && forms.some((x) => x.model === (f as { relation?: string }).relation));
      });
      if (forms.length && !keeps) out.push(`"${c.ask}" (${c.id}) keeps each set of answers: add a record with a relation to ${forms[0].model}, \`answers: "json"\`${c.id === 'quiz' ? ' and a computed int `score` ({"score": [form, answers]})' : ''}`);
    }
    const target = c.record ? entities.get(model(c.record)) : undefined;
    if (target) {
      const ok = c.field ? accepts(kindOf(target.fields?.[c.field])) : Object.values(target.fields ?? {}).some((f) => accepts(kindOf(f)));
      if (!ok) out.push(`${target.model}${c.field ? `.${c.field}` : ''} must be a "${want}" field for "${c.ask}"`);
    } else if (![...entities.values()].some((e) => Object.values(e.fields ?? {}).some((f) => accepts(kindOf(f))))) {
      out.push(`no record has a "${want}" field for "${c.ask}" (${c.id}): add one to the record it belongs to`);
    }
  }
  return out;
}

/** What the screens agent hears: every component must be on a page (`components` on that page). */
export function componentsForScreens(list: PlannedComponent[]): string {
  if (!list.length) return '';
  const lines = list.map((c) => {
    const s = spec(c.id);
    return `- ${c.id}: "${c.ask}"${c.screen ? ` (the brief puts it on screen "${c.screen}")` : ''}${s ? ` — delivered by the ${s.el} element${s.via === 'field' ? ` (a ${s.kind} field's own control and display also deliver it on plain form and record pages)` : ''}` : ' — no kit element: plan the page and describe it plainly'}`;
  });
  return `\n\n<components>\nThe person asked for these on screen. Put each on the page where it belongs by listing its id in that page's \`components\` ("components": ["signaturePad"]), and say it in the page's \`about\`. A page that holds a component delivered by an element (not only a field) must be \`"custom": true\`, so a designer places the element.\n${lines.join('\n')}\n</components>`;
}

/** What one page writer hears about the components its page must hold. */
export function componentsForPage(ids: readonly string[], list: PlannedComponent[]): string {
  const lines = ids.flatMap((id) => {
    const s = spec(id);
    const c = list.find((x) => x.id === id);
    if (!s) return c ? [`- "${c.ask}": no kit element does this; build it from plain parts honestly, or leave it and say so in report_gap`] : [];
    return [`- ${c ? `"${c.ask}"` : s.label} → the \`${s.el}\` element${s.needs ? ` with ${JSON.stringify(s.needs)}` : ''}, e.g. ${JSON.stringify(s.node)} (adapt the names to this app; its reference is in your pack)`];
  });
  if (!lines.length) return '';
  return `\n\n<components>\nThis page must hold these, each with the kit element named — never a text box, a link or a list in its place. A check after the build looks for each element:\n${lines.join('\n')}\n</components>`;
}

/** Elements and their settings in a page's view JSON. */
function usesOf(view: unknown): { el: string; node: Record<string, unknown> }[] {
  const out: { el: string; node: Record<string, unknown> }[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (typeof o.el === 'string') out.push({ el: o.el, node: o });
    Object.values(o).forEach(walk);
  };
  walk(view);
  return out;
}

/** Does this use of the element satisfy the component's settings (a donut is a chart with `type: donut`)? */
function satisfies(s: ComponentSpec, node: Record<string, unknown>): boolean {
  // one of the other elements is the component only set as it (a chart is a ring only as a ring, gauge or donut)
  const needs: Readonly<Record<string, unknown>> | undefined = node.el === s.el ? s.needs : s.alsoNeeds?.[String(node.el)];
  if (!needs) return true;
  return Object.entries(needs).every(([k, v]) => {
    const have = node[k];
    if (typeof v === 'boolean' || typeof v === 'number') return have !== undefined && have !== false;
    if (Array.isArray(v)) return v.includes(have);
    return have === v;
  });
}

/** The elements a page draws, with the shared views it `use`s (and theirs). */
function pageUses(view: unknown, views: Record<string, unknown>): { el: string; node: Record<string, unknown> }[] {
  const out: { el: string; node: Record<string, unknown> }[] = [];
  const seen = new Set<string>();
  const add = (v: unknown) => {
    for (const u of usesOf(v)) {
      out.push(u);
      const name = u.el === 'use' && typeof u.node.view === 'string' ? u.node.view : '';
      if (name && !seen.has(name) && views[name] !== undefined) {
        seen.add(name);
        add(views[name]);
      }
    }
  };
  add(view);
  return out;
}

export interface Coverage {
  /** component id → the pages that deliver it */
  delivered: Map<string, string[]>;
  /** the components no page delivers */
  missing: PlannedComponent[];
}

/**
 * Which components the built pages deliver. A component is delivered by its element (with the settings it needs) on
 * any page or shared view; one delivered `via: field` also by a field of its kind that a plain form or record page
 * draws (those pages draw every field's own control and display).
 */
export function componentCoverage(
  list: PlannedComponent[],
  manifest: { frontend?: { pages?: { id: string; kind?: string; entity?: string; view?: unknown }[]; views?: Record<string, unknown> }; backend?: { entities?: unknown } },
  /** the pages the screens plan put each component on (`pages[].components`): it must be on one of those, not anywhere */
  placedOn?: ReadonlyMap<string, readonly string[]>,
): Coverage {
  const views = manifest.frontend?.views ?? {};
  const all = manifest.frontend?.pages ?? [];
  const delivered = new Map<string, string[]>();
  const ents = manifest.backend?.entities;
  const entities: { model: string; fields?: Record<string, unknown> }[] = Array.isArray(ents) ? ents : Object.entries((ents ?? {}) as Record<string, { fields?: Record<string, unknown> }>).map(([k, v]) => ({ model: k, ...v }));
  const kindFieldOn = (want: string) => new Set(entities.filter((e) => Object.values(e.fields ?? {}).some((f) => kindOf(f) === want || kindOf(f) === `${want}[]`)).map((e) => e.model));
  for (const c of list) {
    const s = spec(c.id);
    if (!s) continue;
    const els = new Set(componentEls(c.id));
    const at: string[] = [];
    // a component planned on certain pages is delivered there (a ring on the course page, not a chart on the admin's)
    const wanted = placedOn?.get(c.id)?.filter((id) => all.some((p) => p.id === id));
    const pages = wanted?.length ? all.filter((p) => wanted.includes(p.id)) : all;
    for (const p of pages) if (pageUses(p.view, views).some((u) => els.has(u.el) && satisfies(s, u.node))) at.push(p.id);
    if (!at.length && s.via === 'field' && s.kind) {
      const on = kindFieldOn(s.kind);
      // plain pages (no view) and record/form pages of an entity with that field draw its control or display
      for (const p of pages) if (p.entity && on.has(p.entity) && (!p.view || ['record', 'form'].includes(p.kind ?? ''))) at.push(p.id);
    }
    if (at.length) delivered.set(c.id, at);
  }
  return { delivered, missing: list.filter((c) => spec(c.id) && !delivered.has(c.id)) };
}

/** The words a person reads for a component the build couldn't deliver. */
export function gapText(c: PlannedComponent): string {
  const s = spec(c.id);
  return `“${c.ask}”: ${s ? `the ${s.label} isn't on any screen yet` : 'Studio has no ready-made part for this yet'}`;
}
