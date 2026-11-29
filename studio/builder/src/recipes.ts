/**
 * Routine pages written by code instead of a model: the staff area's lists, records and forms, a profile, an inbox. They are the
 * same in every business but for what the plan already says (the record, its list columns and form fields, its workflow), and a
 * writer paid to think about them costs more than everything else on the page. Each follows the structure drawn for this app
 * (the seed's list, record and form axes) and takes its look from the app's presets and tones.
 *
 * What a recipe can't say comes back null and goes to a writer: anything marked `custom` in the plan, a customer's own page, an
 * area's first page (its writer also draws the area's header and footer), the "object" record direction.
 *
 *   bun studio/builder/src/recipes.ts --self-test [slug ...]    every axis on real plans, through the generator's check
 */
import { mkdtempSync, readdirSync, existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ScreenPage, ScreensPlan } from 'studio-shared';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Json = any;

export type Axes = { list?: string; record?: string; form?: string };
export type RecipeFlow = { name: string; subject: string; states: string[]; final?: string[] };
export type RecipeInput = { plan: ScreensPlan; manifest: Json; flows: RecipeFlow[]; axes: Axes };

const humanize = (s: string) => s.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const param = (p: ScreenPage) => /\[([A-Za-z][A-Za-z0-9]*)\]/.exec(p.path)?.[1];
/** How many ids a page's address needs: a link from a recipe can only give one, its own row's. */
const params = (p: ScreenPage) => (p.path.match(/\[/g) ?? []).length;
const isEdit = (p: ScreenPage) => params(p) === 1 && p.path.endsWith('/edit');
const rolesOf = (s: unknown) => (typeof s === 'string' ? s.split('|').map((r) => r.trim()).filter(Boolean) : []);
const base = (p: ScreenPage) => ({ id: p.id, surface: p.surface, path: p.path, title: p.title, ...(p.roles ? { roles: p.roles } : {}) });
const kindOf = (def: unknown): string => {
  if (typeof def === 'string') return /^[a-z]+/.exec(def)?.[0] ?? 'string';
  const d = (def ?? {}) as { relation?: string; values?: unknown; type?: string };
  return d.relation ? 'relation' : d.values ? 'enum' : (d.type ?? 'string');
};

const block = (b: Record<string, unknown>) => ({ el: 'block', block: b });
/** Things one under another: a page's own nodes have no gap between them. */
const stack = (children: Json[]) => ({ el: 'div', class: 'grid min-w-0 gap-8', children });
const split = (main: Json[], side: Json[], cols = 'lg:grid-cols-[minmax(0,1fr)_20rem]') => ({ el: 'div', class: `grid gap-10 ${cols}`, children: [{ el: 'div', class: 'grid min-w-0 content-start gap-10', children: main }, { el: 'div', class: 'grid min-w-0 content-start gap-8', children: side }] });

function context(p: ScreenPage, i: RecipeInput) {
  const e = (i.manifest?.backend?.entities ?? []).find((x: { model: string }) => x.model === p.entity);
  const flow = i.flows.find((f) => f.subject === p.entity);
  const same = (kind: string) => i.plan.pages.filter((x) => x.surface === p.surface && x.entity === p.entity && x.kind === kind && x.id !== p.id);
  const labels = i.manifest?.frontend?.labels ?? {};
  const labelOf = (f: string) => labels.fields?.[`${p.entity}.${f}`] ?? humanize(f);
  const stateWord = (s: string) => (flow && labels.states?.[flow.name]?.[s]?.text) ?? humanize(s);
  const noun = String(labels.entities?.[p.entity ?? '']?.singular ?? humanize(p.entity ?? '')).toLowerCase();
  const nouns = String(labels.entities?.[p.entity ?? '']?.plural ?? `${noun}s`).toLowerCase();
  return {
    e,
    flow,
    labelOf,
    stateWord,
    noun,
    nouns,
    list: same('list').find((x) => !params(x)),
    record: same('record').find((x) => params(x) === 1),
    create: same('form').find((x) => !params(x)),
    edit: same('form').find(isEdit),
  };
}
type Ctx = ReturnType<typeof context>;

/** The row's columns, in the app's words: at most five, money and dates formatted, the state as a pill. */
function columns(c: Ctx, as: string) {
  const listed: string[] = c.e.ui?.list ?? Object.keys(c.e.fields ?? {});
  // a link to a user account can't be read in a view: the kit's table block leaves it out too
  const shown = listed.filter((f) => f !== 'state' && f !== 'id' && !many(c, f) && (c.e.fields?.[f] as { relation?: string } | undefined)?.relation !== 'User').slice(0, c.flow ? 4 : 5);
  const out: Record<string, unknown>[] = shown.map((f, n) => {
    const kind = kindOf(c.e.fields?.[f]);
    const at = `$${as}.${f}`;
    const value = kind === 'money' ? `{money:${at}}` : kind === 'date' || kind === 'datetime' ? `{date:${at}}` : `{${at}}`;
    return { label: c.labelOf(f), value, ...(n > 1 ? { hide: 'sm' } : {}), ...(kind === 'money' ? { align: 'end' } : {}) };
  });
  if (c.flow) out.push({ label: 'Status', status: `$${as}.state`, align: 'end' });
  return out;
}

const sortOf = (c: Ctx) => {
  const by = c.e.ui?.dateField as string | undefined;
  return by ? `${by}:desc` : undefined;
};
const rowTo = (c: Ctx, as: string) => (c.record ? { to: { page: c.record.id, params: { [param(c.record) ?? 'id']: `$${as}.${param(c.record) ?? 'id'}` } } } : {});
const enums = (c: Ctx) => Object.entries(c.e.fields ?? {}).filter(([, d]) => kindOf(d) === 'enum').map(([f]) => f).slice(0, 2);
/** The first kind field (an enum) with 2–6 values, and its words: what a list with no workflow can be grouped by. */
/** Only what reads as one cell's text: lists, groups, pictures and places are left out (the record page shows them). */
const many = (c: Ctx, f: string) => { const d = c.e.fields?.[f] as { many?: boolean } | string | undefined; return !TEXTUAL.has(kindOf(d)) || (typeof d === 'string' ? d.includes('[]') : !!d?.many); };
/** Field kinds a cell can show as text (`kindOf`); a relation shows its label. */
const TEXTUAL = new Set(['string', 'text', 'email', 'phone', 'url', 'enum', 'int', 'decimal', 'float', 'money', 'date', 'datetime', 'time', 'boolean', 'relation', 'slug', 'percent']);
const enumValues = (c: Ctx) => {
  for (const [f, d] of Object.entries(c.e.fields ?? {})) {
    const values = (d as { values?: string[] })?.values;
    if (kindOf(d) === 'enum' && Array.isArray(values) && values.length >= 2 && values.length <= 6) {
      return { field: f, values, word: (v: string) => humanize(v.toLowerCase()) };
    }
  }
  return undefined;
};
const open = (c: Ctx) => (c.flow ? c.flow.states.filter((s) => !(c.flow!.final ?? []).includes(s)) : []);
const tabs = (c: Ctx) => (c.flow && c.flow.states.length > 1 && c.flow.states.length <= 7 ? [{ label: 'All' }, ...c.flow.states.map((s) => ({ label: c.stateWord(s), state: [s] }))] : undefined);

function heading(p: ScreenPage, c: Ctx) {
  return {
    el: 'pageHeader',
    ...(p.lead ? { lead: p.lead } : {}),
    ...(c.create ? { actions: [{ label: `New ${c.noun}`, to: c.create.id, icon: 'Plus' }] } : {}),
  };
}

function search(p: ScreenPage, c: Ctx) {
  return {
    el: 'form',
    action: { query: p.id },
    initial: { q: '$query.q' },
    class: 'flex max-w-md gap-2',
    children: [
      { el: 'input', name: 'q', type: 'text', label: `Search ${c.nouns}`, placeholder: `Search ${c.nouns}` },
      { el: 'button', action: 'submit', class: 'inline-flex shrink-0 items-center rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted', text: 'Search' },
    ],
  };
}

function listRecipe(p: ScreenPage, c: Ctx, axis: string | undefined) {
  const empty = p.empty ? { empty: p.empty } : {};
  const sort = sortOf(c);
  const searchable = (c.e.ui?.search ?? []).length > 0;
  const table = (extra: Record<string, unknown>) =>
    block({ type: 'table', entity: p.entity, search: searchable, ...(sort ? { sort } : {}), ...(c.record ? { rowLink: { page: c.record.id } } : {}), ...empty, ...extra });
  const rows = (source: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ el: 'dataTable', variant: 'rows', source: { entity: p.entity, ...(sort ? { sort } : {}), limit: 50, ...source }, as: 'r', columns: columns(c, 'r'), ...rowTo(c, 'r'), caption: p.title, ...empty, ...extra });
  const head = heading(p, c);
  if (axis === 'rows') {
    return { ...base(p), layout: 'wide', ...(searchable ? { query: { q: 'string' } } : {}), view: [head, stack([...(searchable ? [search(p, c)] : []), rows(searchable ? { query: { q: '$query.q' } } : {})])] };
  }
  if (axis === 'grouped' && open(c).length > 1) {
    const groups = open(c).slice(0, 4).map((s) => ({ el: 'section', class: 'grid gap-3', children: [{ el: 'h2', class: 'text-lede font-medium text-foreground', text: c.stateWord(s) }, rows({ filter: { state: [s] }, limit: 20 }, { caption: c.stateWord(s) })] }));
    return { ...base(p), layout: 'wide', view: [head, { el: 'div', class: 'grid gap-10', children: groups }] };
  }
  // grouped with no workflow to group by: the values of its first kind field (a category, a type), each a short run of rows
  const kinds = enumValues(c);
  if (axis === 'grouped' && kinds) {
    const groups = kinds.values.slice(0, 5).map((v) => ({ el: 'section', class: 'grid gap-3', children: [{ el: 'h2', class: 'text-lede font-medium text-foreground', text: kinds.word(v) }, rows({ filter: { where: { [kinds.field]: v } }, limit: 20 }, { caption: kinds.word(v), empty: `No ${c.nouns} here yet.` })] }));
    return { ...base(p), layout: 'wide', view: [head, { el: 'div', class: 'grid gap-10', children: groups }] };
  }
  // a board, a column per state: records that move through a workflow, moved by dragging
  if (axis === 'board' && c.flow && open(c).length > 1) {
    const listed: string[] = c.e.ui?.list ?? [];
    // the card's own name (the board's default), a line naming who or what it is about, never the column's own state
    const title = undefined as string | undefined;
    const subtitle = listed.find((f) => f !== 'state' && !many(c, f) && kindOf(c.e.fields?.[f]) === 'relation' && (c.e.fields?.[f] as { relation?: string }).relation !== 'User')
      ?? listed.find((f) => f !== 'state' && ['string', 'enum'].includes(kindOf(c.e.fields?.[f])));
    const due = listed.find((f) => ['date', 'datetime'].includes(kindOf(c.e.fields?.[f])));
    return { ...base(p), layout: 'wide', view: [head, { el: 'board', variant: 'columns', source: { entity: p.entity }, as: 'b', ...(title ? { title: `{$b.${title}}` } : {}), ...(subtitle ? { subtitle: `{$b.${subtitle}}` } : {}), ...(due ? { due: `$b.${due}` } : {}), ...rowTo(c, 'b') }] };
  }
  // the list and the chosen record side by side, the choice kept in the address
  if (axis === 'split' && c.record) {
    const pick = 'pick';
    const fieldsShown = (c.e.ui?.list ?? Object.keys(c.e.fields ?? {})).filter((f: string) => f !== 'id' && f !== 'state' && c.e.fields?.[f] !== undefined && (c.e.fields?.[f] as { relation?: string } | undefined)?.relation !== 'User').slice(0, 6);
    const detail = { el: 'div', class: 'grid content-start gap-5 p-1', children: [
      { el: 'facts', record: `$page.${pick}`, fields: fieldsShown },
      { el: 'a', to: { page: c.record.id, params: { [param(c.record) ?? 'id']: `$page.${pick}.id` } }, class: 'text-sm font-medium text-primary underline-offset-4 hover:underline', text: `Open this ${c.noun}` },
    ] };
    const listing = { el: 'dataTable', variant: 'rows', source: { entity: p.entity, ...(sort ? { sort } : {}), limit: 50 }, as: 'r', columns: columns(c, 'r').slice(0, 3), to: { page: p.id, query: { [pick]: '$r.id' } }, caption: p.title, ...empty };
    return { ...base(p), layout: 'wide', load: { [pick]: { entity: p.entity, by: { id: `$query.${pick}` } } }, view: [head, { el: 'splitView', variant: 'panes', param: pick, record: `$page.${pick}`, empty: `Choose a ${c.noun} to see it here`, children: [listing, detail] }] };
  }
  if (axis === 'cards') {
    const listed: string[] = c.e.ui?.list ?? [];
    const title = listed.find((f) => kindOf(c.e.fields?.[f]) === 'string') ?? c.e.label?.[0];
    if (title) {
      const image = Object.keys(c.e.fields ?? {}).find((f) => /(image|photo|cover|picture)(url)?$/i.test(f));
      return { ...base(p), layout: 'wide', view: [head, block({ type: 'cards', entity: p.entity, titleField: title, fields: listed.filter((f) => f !== title && f !== 'state').slice(0, 3), ...(image ? { image } : {}), ...(c.record ? { rowLink: { page: c.record.id } } : {}), ...(sort ? { sort } : {}) })] };
    }
  }
  const facets = enums(c);
  const asTabs = axis === 'filter-side' && facets.length ? {} : (tabs(c) ? { tabs: tabs(c) } : {});
  return { ...base(p), layout: 'wide', view: [head, table({ ...asTabs, ...(facets.length ? { facets } : {}) })] };
}

function formRecipe(p: ScreenPage, c: Ctx, axis: string | undefined) {
  const id = param(p);
  const fields: string[] = (c.e.ui?.form ?? []).filter((f: string) => !(c.e.system ?? []).includes(f));
  const back = c.list ? { back: { to: c.list.id, label: c.list.title } } : {};
  const load = id ? { load: { r: { entity: p.entity, by: { [id]: `$param.${id}` } } } } : {};
  const done = c.list ? { onSuccess: { page: c.list.id } } : {};
  // each drawn form is its own structure (runtime/web/forms.tsx FormLayout), not the same card in another place
  const form = (layout: string) => block({ type: 'form', entity: p.entity, mode: id ? 'edit' : 'create', ...(id ? { record: 'r' } : {}), ...(fields.length ? { fields } : {}), layout, ...done });
  const head = { el: 'pageHeader', ...back, ...(p.lead ? { lead: p.lead } : {}) };
  if (axis === 'beside') return { ...base(p), layout: 'wide', ...load, view: [head, { el: 'div', class: 'grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]', children: [{ el: 'p', class: 'text-sm text-muted-foreground', text: process.env.STUDIO_VARIETY2 === 'off' ? (p.lead ?? `The details of this ${c.noun}.`) : (c.list ? `Once saved it is in ${c.list.title}, and can be changed there at any time.` : `Saved as soon as you send it; it can be changed at any time.`) }, { el: 'div', class: 'min-w-0', children: [form('columns')] }] }] };
  if (axis === 'sections') return { ...base(p), layout: 'wide', ...load, view: [head, form('sections')] };
  if (axis === 'card') return { ...base(p), layout: 'narrow', ...load, view: [{ el: 'band', tone: 'surface', pad: 'sm', width: 'narrow', class: 'rounded-xl', children: [head, form('columns')] }] };
  if (axis === 'inline') return { ...base(p), layout: 'wide', ...load, view: [head, form('inline')] };
  if (axis === 'aside') return { ...base(p), layout: 'wide', ...load, view: [head, form('aside')] };
  if (axis === 'steps') return { ...base(p), layout: 'narrow', ...load, view: [head, form(id ? 'sections' : 'steps')] };
  return { ...base(p), layout: 'narrow', ...load, view: [head, form('single')] };
}

function recordRecipe(p: ScreenPage, c: Ctx, axis: string | undefined, extra: { talk: boolean } = { talk: false }) {
  const id = param(p);
  if (!id || axis === 'object') return null;
  // a record with its own conversation shows it, and one that takes files shows them (each in the app's drawn layout)
  const talk = extra.talk ? [{ el: 'chat', record: '$page.r', height: 'h-[28rem]' }] : [];
  const files = c.e.attachments ? [{ el: 'attachments', record: '$page.r' }] : [];
  // the record's name as its title: the first label field that reads as text (a list or a group can't be a title)
  const titleField = ((c.e.label ?? []) as string[]).find((f) => TEXTUAL.has(kindOf(c.e.fields?.[f])) && !String(c.e.fields?.[f]).includes('[]') && (c.e.fields?.[f] as { relation?: string } | undefined)?.relation !== 'User');
  const head = {
    el: 'pageHeader',
    ...(c.list ? { back: { to: c.list.id, label: c.list.title } } : {}),
    ...(titleField ? { title: `{$page.r.${titleField}}` } : {}),
    ...(p.lead ? { lead: p.lead } : {}),
    ...(c.edit ? { actions: [{ label: 'Edit', to: { page: c.edit.id, params: { [param(c.edit) ?? 'id']: `$page.r.${param(c.edit) ?? 'id'}` } }, icon: 'Pencil', variant: 'outline' }] } : {}),
    ...(c.flow ? { children: [{ el: 'status', value: '$page.r.state', size: 'md' }] } : {}),
  };
  const moves = c.flow ? [block({ type: 'workflowActions', record: 'r', workflow: c.flow.name })] : [];
  const history = c.flow ? [block({ type: 'timeline', record: 'r', workflow: c.flow.name, title: 'History' })] : [];
  const details = block({ type: 'record', record: 'r' });
  const related = Object.entries((c.e.detail?.include ?? {}) as Record<string, string[]>).filter(([, cols]) => Array.isArray(cols) && cols.length).map(([name, cols]) => block({ type: 'related', record: 'r', include: name, columns: cols, title: humanize(name) }));
  const load = { load: { r: { entity: p.entity, by: { [id]: `$param.${id}` } } } };
  if (axis === 'side-actions') return { ...base(p), layout: 'wide', ...load, view: [head, split([details, ...related, ...talk], [...moves, ...files, ...history])] };
  if (axis === 'opening-band') return { ...base(p), layout: 'wide', ...load, view: [{ el: 'band', tone: 'surface', pad: 'sm', class: 'mb-8 rounded-xl', children: [head, ...moves] }, stack([details, ...files, ...related, ...talk, ...history])] };
  if (axis === 'timeline' && c.flow) return { ...base(p), layout: 'wide', ...load, view: [head, stack([...moves, split([...history, ...related], [details, ...files], 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'), ...talk])] };
  return { ...base(p), layout: 'wide', ...load, view: [head, stack([...moves, details, ...files, ...related, ...talk, ...history])] };
}

/** The page written by code, or null when a writer should do it. */
export function recipeFor(p: ScreenPage, i: RecipeInput): Json | null {
  if (p.custom) return null;
  // the notification centre, in the layout drawn for this app (design.elements.notificationCenter)
  if (p.kind === 'inbox') return { ...base(p), layout: 'wide', view: [{ el: 'pageHeader', ...(p.lead ? { lead: p.lead } : {}) }, { el: 'notificationCenter', limit: 30 }] };
  // the conversations, in the layout drawn for this app (design.elements.chat)
  if (p.kind === 'messages' && i.manifest?.backend?.chat) return { ...base(p), layout: 'wide', view: [{ el: 'pageHeader', ...(p.lead ? { lead: p.lead } : {}) }, { el: 'chat', height: 'h-[40rem]' }] };
  const area = i.plan.surfaces[p.surface] as { layout?: string; home?: string } | undefined;
  if (!area || area.home === p.id || !p.entity) return null;
  const c = context(p, i);
  if (!c.e) return null;
  if (p.kind === 'settings') {
    const own = Object.values(c.e.fields ?? {}).some((d) => (d as { relation?: string; unique?: boolean })?.relation === 'User' && (d as { unique?: boolean }).unique);
    if (!own) return null;
    // `me/<entity>` answers only someone who has that profile: everyone allowed on this page must be one of them
    const seers = rolesOf(p.roles ?? (area as { access?: string }).access);
    const scopes: { role: string; principal: string }[] = i.manifest?.backend?.scopes ?? [];
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const profile = plain(p.entity);
    const hasOne = (r: string) => scopes.some((s) => s.role === r && s.principal === p.entity) || [plain(r), `${plain(r)}profile`].includes(profile);
    if (!seers.length || !seers.every(hasOne)) return null;
    const fields: string[] = (c.e.ui?.form ?? []).filter((f: string) => !(c.e.system ?? []).includes(f) && kindOf(c.e.fields?.[f]) !== 'relation');
    return { ...base(p), layout: 'narrow', load: { me: { principal: p.entity } }, view: [{ el: 'pageHeader', ...(p.lead ? { lead: p.lead } : {}) }, block({ type: 'form', entity: p.entity, mode: 'edit', record: 'me', ...(fields.length ? { fields } : {}) })] };
  }
  // a customer's own lists and records are what they judge the business by, and need its own scope: a writer's
  if (area.layout !== 'console') return null;
  if (p.kind === 'list') {
    // a list inside a record needs its parent, and a list some of the page's people can't load needs thinking about
    const seers = rolesOf(p.roles ?? (area as { access?: string }).access);
    const allowed = rolesOf(c.e.api?.list);
    if (params(p) || !seers.length || seers.some((r) => !allowed.includes(r))) return null;
    return listRecipe(p, c, i.axes.list);
  }
  // an address with an id that doesn't end in /edit is a step (move, check in, reschedule), not the record's own form
  if (p.kind === 'form') return !params(p) || isEdit(p) ? formRecipe(p, c, i.axes.form) : null;
  if (p.kind === 'record') return params(p) === 1 ? recordRecipe(p, c, i.axes.record, { talk: !!(i.manifest?.backend?.chat?.records as { entity: string }[] | undefined)?.some((r) => r.entity === p.entity) }) : null;
  return null;
}

/* ---------- proof ---------- */

async function selfTest(slugs: string[]) {
  const { Checker } = await import('./checker.ts');
  const { specOnDisk } = await import('./context.ts');
  const { planManifest } = await import('./screens.ts');
  const root = process.cwd();
  const AXES = { list: ['lined', 'rows', 'cards', 'filter-side', 'grouped', 'board', 'split'], record: ['sheet', 'side-actions', 'opening-band', 'timeline'], form: ['narrow', 'beside', 'sections', 'card', 'inline', 'aside', 'steps'] };
  const all = slugs.length ? slugs : readdirSync(path.join(root, 'specs')).filter((s) => existsSync(path.join(root, 'specs', s, 'screens.json')));
  let bad = 0;
  let pages = 0;
  for (const slug of all) {
    const spec = specOnDisk(root, slug);
    if (!spec.manifest) continue;
    const plan = JSON.parse(readFileSync(path.join(root, 'specs', slug, 'screens.json'), 'utf8')) as ScreensPlan & { plan?: ScreensPlan };
    const pl = plan.pages ? plan : plan.plan!;
    const flows = Object.values(spec.files as Record<string, RecipeFlow>).filter((f) => f?.subject && Array.isArray(f.states));
    for (let n = 0; n < 7; n++) {
      const axes = { list: AXES.list[n % 7], record: AXES.record[n % 4], form: AXES.form[n % 7] };
      // a plan that was never built has no pages yet: the plan's own stubs stand in for them
      const m = spec.manifest.frontend?.pages?.length ? structuredClone(spec.manifest) : planManifest(structuredClone(spec.manifest), pl, spec.users);
      const made = new Map<string, Json>();
      for (const p of pl.pages) {
        const r = recipeFor(p, { plan: pl, manifest: m, flows, axes });
        if (r) made.set(p.id, r);
      }
      m.frontend.pages = m.frontend.pages.map((x: { id: string }) => made.get(x.id) ?? x);
      const checker = new Checker(root, slug, mkdtempSync(path.join(os.tmpdir(), 'recipes-')));
      const v = checker.check(m);
      const wrong = v.errors.filter((e) => [...made.keys()].some((id) => e.where.includes(`/pages/${id}`)));
      pages += made.size;
      if (wrong.length || !v.ran) {
        bad++;
        console.log(`BAD ${slug} ${JSON.stringify(axes)}: ${v.ran ? '' : 'the generator could not read it; '}${(v.ran ? wrong : v.errors).slice(0, 4).map((e) => `${e.where.split('#').pop()}: ${e.message}`).join(' | ')}`);
      }
    }
    console.log(`ok  ${slug}`);
  }
  console.log(bad ? `${bad} combinations failed` : `all passed: ${pages} pages written over ${all.length} plans`);
  process.exit(bad ? 1 : 0);
}

if (import.meta.main && process.argv.includes('--self-test')) await selfTest(process.argv.slice(process.argv.indexOf('--self-test') + 1));
