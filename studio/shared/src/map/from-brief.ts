/**
 * The flow map's data, derived from what the interview decided (the Brief): a lane per role, a node per screen, the
 * journey from the first lifecycle, what the app keeps from its records. Pure functions: no DOM, no fixtures. The Plan
 * and Build views draw the same map from the plan (`mapFromPlan`, which shares `buildMap`); a website's is `mapFromSite`.
 */
import type { Brief, BriefRecord } from '../brief';
import type { DesignTokens } from '../events';
import type { Sketch, SketchKind } from '../page-sketch';
import { fieldInfo, type SpecModel } from '../spec-graph';
import type { MapData, MapEdge, MapLook, MapNode, MapRecord, MapSection, MapVerb, Pair, RecordCol, RecordRow, SecKind } from './types';
import { iconOf } from './icons';

/* ---------------- words ---------------- */
export const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
export const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
export const pascal = (s: string) => s.replace(/(^|[^A-Za-z0-9]+)(.)/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');
// ponytail: English plurals by suffix (no irregulars: person, child); a record the rule gets wrong shows a plain table name
/** A table's name from its key: the app generator's own rule (skeleton/schema.ts `pluralize`), whatever the word. */
export const tablePlural = (s: string) => (/[^aeiou]y$/i.test(s) ? s.slice(0, -1) + 'ies' : /(s|x|z|ch|sh)$/i.test(s) ? s + 'es' : s + 's');
/** A label's plural, for a person to read. A label that already reads as one ("Opening hours", "Notes") is left as it is: only "ss" and "us" end a singular ("Class", "Status"). */
export const plural = (s: string) => (/s$/i.test(s) && !/(ss|us)$/i.test(s) ? s : tablePlural(s));
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tableOf = (key: string) => tablePlural(snake(key));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
export const clause = (s: string) => s.split(/[:;]|\s[—–]\s/)[0].trim();

/* ---------------- the app's look ---------------- */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const rgb = (h: string) => { const x = h.slice(1), f = x.length === 3 ? x.replace(/./g, '$&$&') : x; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const mix = (a: string, b: string, t: number) => { const B = rgb(b); return '#' + rgb(a).map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); };
const luma = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const SERIF = /fraunces|playfair|lora|merriweather|cormorant|garamond|newsreader|baskerville|crimson|georgia|(?<!sans )serif/i;

type Palette = { canvas: string; ink: string; accent: string } & Partial<Record<'surface' | 'muted' | 'on' | 'soft' | 'rule', string>>;
/** Three colours (the Brief's) or the whole set (a plan's) as the nodes' look; the colours not given are mixed from the three. None without all three. */
export function paletteLook(p: Palette, head: string, body: string, name?: string): MapLook | undefined {
  const { canvas, ink, accent } = p;
  if (![canvas, ink, accent].every((c) => HEX.test(c))) return undefined;
  return {
    ...(name ? { name } : {}), canvas, ink, accent,
    surface: p.surface ?? (luma(canvas) > 0.5 ? '#FFFFFF' : mix(canvas, '#FFFFFF', 0.06)),
    muted: p.muted ?? mix(ink, canvas, 0.32),
    on: p.on ?? (luma(accent) < 0.4 ? '#FFFFFF' : luma(canvas) < luma(ink) ? canvas : ink),
    soft: p.soft ?? mix(canvas, accent, 0.12),
    rule: p.rule ?? mix(canvas, ink, 0.12),
    head, body, serif: SERIF.test(head),
  };
}
export const lookOf = (d: Brief['design']) => paletteLook(d.palette, d.typeface.heading || 'Inter', d.typeface.body || 'Inter', clause(d.direction) || undefined);
/** A plan's look (manifest colour keys: canvas = background, surface = card, ink = foreground, muted = muted-foreground, accent = primary, on = primary-foreground, soft = muted, rule = border). */
export function lookFromTokens(t: DesignTokens): MapLook | undefined {
  const c = t.colors;
  return paletteLook(
    { canvas: c.background, ink: c.foreground, accent: c.primary, surface: c.card, muted: c['muted-foreground'], on: c['primary-foreground'], soft: c.muted, rule: c.border },
    t.fonts.headingFamily ?? t.fonts.heading ?? 'Inter', t.fonts.bodyFamily ?? t.fonts.body ?? 'Inter',
  );
}

/* ---------------- a page's sections ---------------- */
/** What a page of each kind is drawn with (page-sketch.ts's vocabulary); the sections a build writes replace these once they exist. */
const SKETCH: Record<string, Sketch[]> = {
  dashboard: [{ k: 'kpis', n: 3 }, { k: 'list', n: 5 }, { k: 'table', n: 4 }],
  list: [{ k: 'search' }, { k: 'table', n: 5 }],
  record: [{ k: 'facts', n: 6 }, { k: 'list', n: 4 }],
  board: [{ k: 'tabs', n: 4 }, { k: 'board', n: 3 }],
  calendar: [{ k: 'tabs', n: 4 }, { k: 'calendar' }],
  form: [{ k: 'form', n: 4 }],
  public: [{ k: 'hero' }, { k: 'form', n: 3 }],
  home: [{ k: 'hero' }, { k: 'cards', n: 3 }, { k: 'cta' }],
  content: [{ k: 'hero' }, { k: 'text', n: 3 }],
  inbox: [{ k: 'search' }, { k: 'list', n: 5 }],
  settings: [{ k: 'tabs', n: 3 }, { k: 'form', n: 4 }],
};
/** The engine draws a sketch part as one of its section kinds; chrome (nav, header, footer) and parts it cannot draw are left out. */
const SEC: Partial<Record<SketchKind, SecKind>> = {
  kpis: 'nums', stats: 'nums', table: 'table', list: 'list', timeline: 'list', thread: 'list', calendar: 'cal', tabs: 'chips', search: 'search',
  form: 'form', auth: 'form', facts: 'rec', board: 'cards', cards: 'cards', features: 'cards', gallery: 'cards', product: 'cards',
  hero: 'hero', cta: 'band', banner: 'band', text: 'text', map: 'map', logos: 'ticker',
};
/** The sections that show a record's data: they light with it. */
const DATA = new Set<SecKind>(['nums', 'list', 'table', 'cal', 'chips', 'search', 'form', 'rec', 'times']);

type RecInfo = { key: string; label: string; table: string; rels: string[] };

const labelOf = (k: SecKind, rec: RecInfo | undefined, name: string, many: string): Pair | undefined => {
  switch (k) {
    case 'list': case 'table': return rec && [cap(many), rec.table];
    case 'cal': return ['Calendar', 'calendar'];
    case 'chips': return ['Filter', 'filter'];
    case 'search': return ['Search', 'search'];
    case 'form': return ['Details', 'details'];
    case 'rec': return [`One ${name}`, '[id]'];
    default: return undefined;
  }
};
const tipOf = (k: SecKind, name: string, many: string): string => {
  switch (k) {
    case 'nums': return `Counts of ${many}`;
    case 'list': return `Every ${name}, as a list`;
    case 'table': return `Every ${name}, in a table`;
    case 'cal': return `${cap(many)} on a calendar`;
    case 'chips': return 'Pick what to show';
    case 'search': return `Find ${many}`;
    case 'form': return `A form for a ${name}`;
    case 'rec': return `One ${name}, with its details`;
    case 'hero': return 'The top of the page';
    case 'cards': return 'A few cards';
    case 'band': return 'A call to action';
    case 'text': return 'A few lines of text';
    default: return k;
  }
};

/**
 * grid-template-areas for a node's sections: one per row, a map two rows tall, a band and the form after it side by side
 * (every row repeats its last cell to fill the width, as the artifact's `"h h" "o o" "c c" "b n"`).
 */
export function areasOf(secs: { id: string; kind: SecKind }[]): string | undefined {
  const rows: string[][] = [];
  let band = false;
  for (const s of secs) {
    if (s.kind === 'form' && band) rows[rows.length - 1].push(s.id); else rows.push([s.id]);
    if (s.kind === 'map') rows.push([s.id]);
    band = s.kind === 'band';
  }
  const w = Math.max(0, ...rows.map((r) => r.length));
  return w ? rows.map((r) => '"' + Array.from({ length: w }, (_, i) => r[Math.min(i, r.length - 1)]).join(' ') + '"').join(' ') : undefined;
}

function secsOf(kind: string, rec?: RecInfo): Pick<MapNode, 'secs' | 'areas'> {
  const name = rec ? rec.label.toLowerCase() : 'item', many = plural(name), secs: MapSection[] = [];
  for (const sk of SKETCH[kind] ?? []) {
    const k = SEC[sk.k];
    if (!k) continue;
    const data = !!rec && DATA.has(k), label = labelOf(k, rec, name, many);
    secs.push({
      id: `s${secs.length + 1}`, kind: k, ...(label ? { label } : {}),
      ...(k === 'nums' ? { nums: Array.from({ length: Math.min(4, Math.max(2, sk.n ?? 3)) }, () => '–') } : {}),
      tip: [tipOf(k, name, many), data ? `${k} · ${rec.table}` : k],
      uses: data ? [rec.key, ...rec.rels] : [],
    });
  }
  const areas = areasOf(secs);
  return { secs, ...(areas ? { areas } : {}) };
}

/* ---------------- a record ---------------- */
const TYPE: Record<string, string> = { string: 'text', text: 'longText', int: 'number' };
const AV = ['#c9b8f0', '#9fd8c4', '#f2c49b', '#a9c7f2', '#e9b8c9', '#b9d39a'];

function colOf(f: Brief['records'][number]['fields'][number]): RecordCol {
  if (f.type === 'relation') return [snake(f.key) + '_id', `→ ${tableOf(f.relation?.to ?? '')}`];
  return [snake(f.key), f.type === 'enum' ? `enum · ${f.options?.length ?? 0}` : f.type];
}

/** The seeded people and things as the app's records show them; `locale` and `currency` write the money. */
export type Seed = { counts?: Record<string, number>; sample?: Record<string, Record<string, unknown>[]> };
export type Extras = {
  /** Each role's landing screen, by role key → screen id (a plan's `auth.landing`); the Brief's `landsOn` when missing. */
  landing?: Record<string, string>;
  /** The plan's data model: columns the Brief does not have show too. */
  model?: Partial<SpecModel>;
  seed?: Seed;
  look?: MapLook;
};

function recordOf(b: Brief, r: BriefRecord, col: number, x: Extras): MapRecord {
  const model = x.model?.entities?.find((e) => e.model === pascal(r.label) || e.model === pascal(r.key));
  const cols = r.fields.map(colOf), have = new Set(r.fields.map((f) => f.key));
  for (const [k, raw] of Object.entries(model?.fields ?? {})) {
    if (have.has(k)) continue;
    const f = fieldInfo(k, raw);
    cols.push(f.type === 'relation' ? [snake(k) + '_id', `→ ${tableOf(f.target ?? '')}`] : [snake(k), f.type === 'enum' ? `enum · ${f.values?.length ?? 0}` : TYPE[f.type] ?? f.type]);
  }
  const name = model?.model ?? pascal(r.label), sample = x.seed?.sample?.[name] ?? x.seed?.sample?.[pascal(r.key)] ?? [];
  const money = new Set(r.fields.filter((f) => f.type === 'money').map((f) => f.key));
  const fmt = (k: string, v: unknown) => {
    if (!money.has(k) || typeof v !== 'number') return String(v);
    try { return new Intl.NumberFormat(b.app.locale, { style: 'currency', currency: b.app.currency }).format(v / 100); } catch { return (v / 100).toFixed(2); }
  };
  const label = model?.label?.[0];
  // a card shows what the model has: a sample's key the record does not have is not drawn, so a real build and a mock read the same card from the same model
  const known = new Set([...have, ...Object.keys(model?.fields ?? {})]);
  const had = (o: Record<string, unknown>) => Object.entries(o).filter(([k, v]) => known.has(k) && v !== null && v !== undefined && v !== '');
  const pair = (o: Record<string, unknown>) => {
    const es = had(o), lead = es.find(([k]) => k === label) ?? es.find(([, v]) => typeof v === 'string') ?? es[0];
    return [lead, es.find((e) => e !== lead)] as const;
  };
  const rows = sample.filter((o) => had(o).length).slice(0, 4).map((o, i): RecordRow => {
    const [lead, rest] = pair(o), who = lead ? fmt(lead[0], lead[1]) : '';
    return [who.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join(''), who, rest ? fmt(rest[0], rest[1]) : '', AV[i % AV.length]];
  });
  const first = sample.find((o) => had(o).length), [lead, rest] = first ? pair(first) : [];
  const heads: [string, string] | undefined = lead && [cap(snake(lead[0]).replace(/_/g, ' ')), rest ? cap(snake(rest[0]).replace(/_/g, ' ')) : ''];
  return { id: r.key, col, name: plural(r.label), table: tableOf(r.key), n: x.seed?.counts?.[name] ?? rows.length, ...(r.description ? { tip: r.description } : {}), rows, ...(heads ? { heads } : {}), cols };
}

/** The record a screen is named after: the longest record key or label its key or title starts with ("workItemBoard" → workItem). */
export function recOfName(b: Brief, ...names: string[]): string | undefined {
  let best: string | undefined, len = 0;
  for (const r of b.records) {
    for (const w of [r.key, r.label].map(norm)) {
      if (w.length > len && names.some((s) => [w, plural(w)].some((c) => norm(s).startsWith(c)))) { best = r.key; len = w.length; }
    }
  }
  return best;
}

/* ---------------- the map ---------------- */
/** A screen (the Brief's) or a page (the plan's), in the one shape the map is built from. */
export type Screen = {
  id: string;
  title: string;
  route: string;
  /** A brief screen kind or a plan page kind (what its icon and sections follow). */
  kind: string;
  /** The kind its icon follows when it is not `kind` (a plan page matched to a brief screen keeps the screen's icon: the plan's page kinds have no board, calendar or public). */
  iconKind?: string;
  /** What happens there. */
  sub: string;
  /** Brief role keys, in order: the first that exists is its lane. */
  roles: string[];
  /** The record it is named after (the row of that record), and the one it is about. */
  named?: string;
  rec?: string;
  signIn?: boolean;
};

const SIGN_IN = /^(sign|log)[ -]?in$/i;
const STUB: Screen = { id: 'sign-in', title: 'Sign in', route: '/sign-in', kind: 'auth', sub: '', roles: [] };

/** Lanes, nodes, the gate, edges and records for a set of screens; the same function draws the brief, the plan and the build. */
export function buildMap(b: Brief, screens: Screen[], x: Extras = {}): MapData {
  const roles = [...b.roles.filter((r) => !r.staff), ...b.roles.filter((r) => r.staff)];
  const staff = roles.findIndex((r) => r.staff);
  const gateIn = staff < 0 ? undefined : screens.find((s) => s.signIn) ?? STUB;
  const body = screens.filter((s) => s !== gateIn);
  const nl = roles.length || (body.length ? 1 : 0);
  const laneOf = (s: Screen) => { for (const r of s.roles) { const i = roles.findIndex((o) => o.key === r); if (i >= 0) return i; } return 0; };
  const find = (k?: string) => (k ? body.find((s) => s.id === k || s.id === kebab(k)) : undefined);
  const landOf = (i: number) => find(x.landing?.[roles[i]?.key]) ?? find(roles[i]?.landsOn);

  /** Each lane's pages, its role's landing page first (where the journey joins it), then the brief order. */
  const lanes = Array.from({ length: nl }, (_, i) => {
    const all = body.filter((s) => laneOf(s) === i), first = landOf(i);
    return first && all.includes(first) ? [first, ...all.filter((s) => s !== first)] : all;
  });

  /* the journey, from the first lifecycle: from one role's landing page to the next role's */
  const laneIx = (key: string) => roles.findIndex((r) => r.key === key);
  const links: { a: number; c: number; t?: Pair }[] = [];
  const link = (from: string, to: string, t?: Pair) => {
    const a = laneIx(from), c = laneIx(to);
    if (a < 0 || c < 0 || a === c || !lanes[a]?.[0] || !lanes[c]?.[0] || links.some((l) => l.a === a && l.c === c)) return;
    links.push({ a, c, t });
  };
  const lc = b.lifecycles[0], moves = (lc?.moves ?? []).filter((m) => roles.some((r) => r.key === m.roles[0]));
  /* someone from outside (a non-staff role in the moves) starts it: "Book online" verbs "books" when the record starts "Booked" */
  const entry = roles.find((r) => !r.staff && moves.some((m) => m.roles.includes(r.key))), lead = moves[0]?.roles[0];
  const seen = new Set<string>();
  if (entry && lead && entry.key !== lead) {
    const title = lanes[laneIx(entry.key)]?.[0]?.title ?? '', word = /^[A-Za-z]{3,}/.exec(title)?.[0].toLowerCase();
    // ponytail: the entry verb is the first word of the entry page's title, only when the first state's label starts with it; add a verb to the Brief if this reads wrong
    link(entry.key, lead, word && lc?.states[0]?.label.toLowerCase().startsWith(word) ? [plural(word), word] : undefined);
    seen.add(entry.key);
  }
  let prev: string | undefined;
  for (const m of moves) {
    const r = m.roles[0];
    if (r === prev) continue;
    if (prev && !seen.has(r)) link(prev, r, [m.label, snake(m.key)]);   // a role back in the journey adds no edge: the map has no loops
    seen.add(r);
    prev = r;
  }

  /*
   * Rows: the map reads top-down. A landing page reached by the journey sits at least one row below the page it is reached
   * from (flowmap.js HARBOUR: Book online, then Today, then My day); a lane's other pages fill its free rows from the top,
   * so the rows above a landing page are not left empty.
   */
  const off = lanes.map(() => 0);
  for (let k = 0; k < nl; k++) for (const l of links) off[l.c] = Math.max(off[l.c], off[l.a] + 1);
  const rowOf = new Map<string, number>();
  lanes.forEach((lane, li) => {
    if (!lane.length) return;
    rowOf.set(lane[0].id, off[li]);
    let r = 0;
    for (const s of lane.slice(1)) { if (r === off[li]) r++; rowOf.set(s.id, r++); }
  });
  const byRow = lanes.map((lane) => [...lane].sort((p, q) => rowOf.get(p.id)! - rowOf.get(q.id)!));

  const recs = new Map(b.records.map((r): [string, RecInfo] => [r.key, { key: r.key, label: r.label, table: tableOf(r.key), rels: [...new Set(r.fields.flatMap((f) => (f.relation && f.relation.to !== r.key && b.records.some((o) => o.key === f.relation!.to) ? [f.relation.to] : [])))] }]));
  const nodes: MapNode[] = byRow.flatMap((lane, li) => lane.map((s): MapNode => ({
    id: s.id, lane: li, col: rowOf.get(s.id)!, name: s.title, icon: iconOf(s.iconKind ?? s.kind), route: s.route, ...(s.sub ? { sub: s.sub } : {}), ...secsOf(s.kind, s.rec ? recs.get(s.rec) : undefined),
  })));
  if (gateIn) {
    nodes.push({ id: gateIn.id, gate: true, name: gateIn.title, icon: iconOf('auth'), route: gateIn.route, sub: 'staff only',
      secs: [{ id: 'f', kind: 'form', label: ['Email and password', 'credentials'], tip: [gateIn.sub || 'Staff sign in, then land on their first page', 'form · email, password'], uses: [] }] });
  }

  /* what it keeps: each record in the row of the page named after it (else the page it is about), no two in one row */
  const taken = new Set<number>();
  const records = b.records.map((r) => {
    const prefer = [...body.filter((s) => s.named === r.key), ...body.filter((s) => s.rec === r.key)].map((s) => rowOf.get(s.id)!);
    let col = prefer.find((c) => !taken.has(c)) ?? 0;
    while (taken.has(col)) col++;
    taken.add(col);
    return recordOf(b, r, col, x);
  });

  /* quiet links down each lane; the journey across them: down from a page with nothing under it, else out of its side and down */
  const edges: MapEdge[] = [], verbs: MapVerb[] = [];
  for (const lane of byRow) lane.slice(1).forEach((s, i) => edges.push({ id: `soft-${lane[i].id}-${s.id}`, a: lane[i].id, b: s.id, path: 'u', kind: 'soft' }));
  for (const l of links) {
    const a = lanes[l.a][0], c = lanes[l.c][0], id = `go-${a.id}-${c.id}`;
    const under = lanes[l.a].some((s) => rowOf.get(s.id) === rowOf.get(a.id)! + 1);
    edges.push({ id, a: a.id, b: c.id, path: under ? 'side-start' : 'end-side' });
    if (l.t) verbs.push({ id: `say-${id}`, edge: id, seg: under ? 1 : 0, t: l.t });   // on the long run down
  }

  const look = x.look ?? lookOf(b.design);
  return {
    name: b.app.name, cols: Math.max(1, ...[...rowOf.values()].map((r) => r + 1), records.length),
    lanes: roles.length || !body.length ? roles.map((r): [string, string] => [r.label, r.key]) : [['Everyone', 'everyone']],
    keeps: ['What it keeps', 'tables'],
    ...(gateIn ? { gate: { id: gateIn.id, from: staff, to: nl - 1 } } : {}),
    nodes, records, edges, verbs, ...(look ? { look } : {}),
  };
}

/**
 * The map as the interview left it: a node per screen, the journey, the records. `x`: what is made from the Brief before
 * there is a plan (the data model its skeleton compiles to, the demo rows made for it), drawn as a plan's are.
 */
export function mapFromBrief(b: Brief, x: Extras = {}): MapData {
  return buildMap(b, b.screens.map((s): Screen => {
    const named = recOfName(b, s.key, s.title);
    return { id: kebab(s.key), title: s.title, route: '/' + kebab(s.key), kind: s.kind, sub: clause(s.purpose), roles: s.roles, named, rec: named, signIn: SIGN_IN.test(s.key) || SIGN_IN.test(s.title) };
  }), x);
}
