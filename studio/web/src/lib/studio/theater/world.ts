/**
 * The canvas's one world: where every region and every thing in it goes. Row one is the order an app is told in and made in: the interview's film first
 * (the app, its people: two scenes in fixed places, ./film-world.ts), then its modules (a card each, its workflows inside), then what Approve makes — the
 * database (its card and its schema, each table with room under its fields for its own demo rows), the demo data (its summary and the people you can sign
 * in as), the look — and row two the site map, whose page cards become the wall of pages. A view draws the regions it is given
 * (`regions`, all by default): the Brief view draws the film, the Build view everything, the film's scenes as done. On a phone (`narrow`) the regions
 * are stacked, the film's scenes 600 wide; in every other pane (one beside the brief too) the world is the same wide one, and the pane only changes what
 * the camera frames of it (theater/canvas.tsx). Laid out from everything the page knows, so nothing jumps while it is revealed; the director (or the
 * Brief view) decides when each thing appears, not where. A layout carries its reserve forward (`reserve`): a region's box, a workflow's slot and a
 * lane only grow, so a workflow that gains a state while the person answers never pushes the rest back and forth (a phone's layout and a wide one keep
 * their own: a layout in the other keeps nothing of the last).
 */
import { fieldInfo, kebab, machineOf, workflowKey, workflowSummary, type Brief, type ErdTable, type RawEntity, type ScreenPage } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { asPage, briefPages, human as words } from '@/components/studio/theater/pages';
import { SANS, columnWords, erdDoc, layoutErd, tableSize, textWidth, type Detail as TableDetail, type ErdDoc, type ErdItem } from '@/components/studio/spec/erd-model';
import { NODE_H, happyPath, layoutMachine, machineLoops, machineMoves, nodeWidth, styleOf, BAD_END, human, type Pt, type Route, type Style } from '@/components/studio/spec/workflow-model';
import { filmOf, type Film, type FilmIntro, type FilmModule, type FilmRole } from '@/lib/studio/brief/film';
import type { SiteFilm } from '@/lib/studio/brief/site-film';
import { layoutSiteFilm, siteShape, type SiteFeelData, type SiteFormData, type SiteIntroData, type SitePageData, type SiteVisitorsData } from './site-film-world';
import type { Detail } from '@/lib/studio/detail';
import type { SpecState } from '@/lib/studio/spec-state';
import { LANE_ITEM, NARROW_GAP, NARROW_SLOT, SCENES, isScene, laneBox, laneItems, machineHeadH, sceneBoxes, sceneW, type Box, type RoleSlots } from './film-world';
import { rolesIn } from './roles';
import type { RegionKey } from './types';

export type Rect = { x: number; y: number; width: number; height: number };

/* ---------- what each node carries ---------- */

/** `title`: its heading ('' for none: the app's scene is bare); in the film, `eyebrow` (its step) over it and `line` (what it shows) under it. */
export type RegionData = { region: RegionKey; title: string; eyebrow?: string; line?: string; w: number; h: number };
/**
 * A table's demo rows on the schema (`TableData.seed`), a panel under its fields that opens as the demo data loads (build-nodes.tsx `SeedPanel`): `top` where
 * it begins (the card's own height, its fields; the table's box is `top + h` tall, so the room is kept from the first layout), its `columns` and the share of
 * the grid each takes (`widths`), its first `rows` and each one's height (`rowH`: its words wrap whole), the fields' `types`, the table's count of demo rows.
 */
export type SeedPanel = { top: number; columns: string[]; widths: number[]; rows: Record<string, unknown>[]; rowH: number[]; types: Record<string, string>; total: number; h: number };
/** `detail`: how the table is drawn (Simple: its fields in words; Technical: every column and its type); `seed`: its demo rows, where the demo data is drawn. */
export type TableData = { key: string; table: ErdTable; entity?: RawEntity; base: boolean; detail: TableDetail; seed?: SeedPanel };
/** `roles`: the roles that make its moves, in the order they first do; `caption`: the film's line for it ("A booking goes: Booked → In progress → Completed"), only where the world draws the film. */
export type MachineData = {
  key: string; label: string; summary: string; roles: string[]; w: number; h: number; caption?: string;
  /** drawn in the film: its title and line wrap whole (its head is as tall as they need) */ film?: boolean;
  /** in the film: its record's words ("An appointment goes") and its way through, as chips */ goes?: string; path?: string[];
};
/** A sign-up or an action done in one step, in words, with who does it. */
export type FlowItem = { label: string; summary: string; roles: string[] };
/**
 * A list of them: `flows:other` beside the workflows, or `flows:<part>` in a part's lane; `title` and `line` its heading (else "Sign-ups and quick actions"); `film`:
 * a part's lane of the film, each item's words 15 px (./film-world.ts `LANE_ITEM`).
 */
export type FlowsListData = { key: string; items: FlowItem[]; title?: string; line?: string; film?: boolean };
/** The film's first scene (./film-world.ts): the app's hero card, its name, its one line, its chips and its story; `narrow`: a phone's, one under another. */
export type IntroData = { key: 'intro'; intro: FilmIntro; narrow: boolean };
/**
 * A module's card's head (`module:<key>`): `n` its place in the film, from 1; `lane` the key of the card's body (while that is not drawn yet the head is the
 * card, folded); `open`: the card has something inside (a workflow, a one-step action).
 */
export type ModuleData = { key: string; module: FilmModule; n: number; narrow: boolean; lane: string; open: boolean };
/**
 * A kind of person's card (`role:<Brief role key>`): `n` its place in the film, from 1; `row` its row of cards; `slots` its row's parts' heights as estimated
 * (every card of a row reads across: theater/film-nodes.tsx `RoleNode` measures them as drawn).
 */
export type RoleData = { key: string; role: FilmRole; n: number; narrow: boolean; row: string; slots: RoleSlots };
/** A module's card's body (`lane:<part>`), a backdrop: under its head (`head` tall: `module:<part>`), its workflows and its one-step actions. */
export type LaneData = { key: string; label: string; summary: string; roles: string[]; w: number; h: number; head: number };
export type StateNodeData = { key: string; machine: string; label: string; initial: boolean; final: boolean; bad: boolean; loops: string[]; along: number };
/** `narrow`: never set now (the world is laid out wide in every pane); nodes.tsx `LookNode` still reads it. */
export type LookData = { key: 'look'; name: string; facets: string[]; narrow?: boolean };
/** The demo data's summary (`counts`): every table's count; `people` how many you can sign in as. */
export type CountsData = { key: 'counts'; tables: [string, number][]; people?: number };
/**
 * A demo table's compact grid (nodes.tsx `SeedTableNode`, links.ts's facts). The world lays out none since 2026-11-25: a table's demo rows are its own panel on
 * the schema (`TableData.seed`).
 */
export type SeedTableData = { key: string; model: string; columns: string[]; rows: Record<string, unknown>[]; types: Record<string, string>; total: number; rowH?: number[] };
/** The database's card (`db`): the app's database, its tables and links, powering on as the Build makes it (build-nodes.tsx `DbCardNode`). */
export type DbData = { key: 'db'; name: string; tables: number; links: number };
/** The demo people (`people`), a card each (`person:<email>`), `cols` to a row: "Sign in as …". */
export type PeopleData = { key: 'people'; people: Omit<PersonData, 'key'>[]; cols: number; cardW: number; cardH: number };
/** `roleName`: the role as the Spec names it (its colour); `role`: in words. */
export type PersonData = { key: string; name: string; role: string; roleName: string; email: string; story?: string };
/** `role`: the role the area is for (its colour), none for the public site. */
export type AreaData = { key: string; surface: string; title: string; basePath: string; access: string; role: string | null; menu: string[]; w: number; h: number };
/** `roles`: every role the page is for (a chip each). */
export type PageNodeData = { key: string; id: string; page: ScreenPage; who: string | null; roles: string[]; lands: string[] };
export type RelationEdgeData = { key: string; optional: boolean };
/** `from` and `t.to` name the move (the token walks it); `t.roles` colour it. */
export type MoveEdgeData = { key: string; machine: string; from: string; route: Route; style: Style; label: string | null; t: ReturnType<typeof machineMoves>[number]['t'] };

export type WorldNode =
  | { id: string; type: 'region'; position: Pt; width: number; height: number; data: RegionData; zIndex?: number; selectable?: boolean; draggable?: boolean }
  | { id: string; type: 'table'; position: Pt; width: number; height: number; data: TableData }
  | { id: string; type: 'machine'; position: Pt; width: number; height: number; data: MachineData; zIndex?: number }
  | { id: string; type: 'flowsList'; position: Pt; width: number; height: number; data: FlowsListData }
  | { id: string; type: 'state'; position: Pt; width: number; height: number; data: StateNodeData }
  | { id: string; type: 'look'; position: Pt; width: number; height: number; data: LookData }
  | { id: string; type: 'counts'; position: Pt; width: number; height: number; data: CountsData }
  | { id: string; type: 'seedTable'; position: Pt; width: number; height: number; data: SeedTableData }
  | { id: string; type: 'person'; position: Pt; width: number; height: number; data: PersonData }
  | { id: string; type: 'db'; position: Pt; width: number; height: number; data: DbData }
  | { id: string; type: 'people'; position: Pt; width: number; height: number; data: PeopleData }
  | { id: string; type: 'area'; position: Pt; width: number; height: number; data: AreaData; zIndex?: number }
  | { id: string; type: 'page'; position: Pt; width: number; height: number; data: PageNodeData }
  | { id: string; type: 'intro'; position: Pt; width: number; height: number; data: IntroData }
  | { id: string; type: 'module'; position: Pt; width: number; height: number; data: ModuleData }
  | { id: string; type: 'role'; position: Pt; width: number; height: number; data: RoleData }
  | { id: string; type: 'lane'; position: Pt; width: number; height: number; data: LaneData; zIndex?: number }
  // a website's interview film (./site-film-world.ts)
  | { id: string; type: 'siteIntro'; position: Pt; width: number; height: number; data: SiteIntroData }
  | { id: string; type: 'sitePage'; position: Pt; width: number; height: number; data: SitePageData }
  | { id: string; type: 'siteVisitors'; position: Pt; width: number; height: number; data: SiteVisitorsData }
  | { id: string; type: 'siteForm'; position: Pt; width: number; height: number; data: SiteFormData }
  | { id: string; type: 'siteFeel'; position: Pt; width: number; height: number; data: SiteFeelData };

export type WorldEdge =
  | { id: string; type: 'relation'; source: string; target: string; data: RelationEdgeData }
  | { id: string; type: 'move'; source: string; target: string; data: MoveEdgeData };

/**
 * What a layout leaves for the next one: each region's box, each workflow's slot and each lane's (`lane:<part>`), which only grow. The site map's box is
 * kept for pages from the same source (`pages`: the Brief's screens, or the plan's pages, which replace them); all of it only for a layout made the same
 * way (`narrow`: a phone's, or a wide one).
 */
export type Reserve = { regions: Partial<Record<RegionKey, { w: number; h: number }>>; slots: Record<string, { w: number; h: number }>; pages?: 'brief' | 'plan'; narrow?: boolean };
export type World = { regions: Partial<Record<RegionKey, Rect>>; storyboard: Rect; nodes: WorldNode[]; edges: WorldEdge[]; shape: string; reserve: Reserve };

/** The pages of the site map's draft that are complete enough to draw. */
export const draftedPages = (drafted: unknown[] | null | undefined): ScreenPage[] => (drafted ?? []).map(asPage).filter((p): p is ScreenPage => !!p);

/** A move's key: its machine, where it goes from and to, and its action (stable while other moves come and go). */
export const moveKey = (machine: string, from: string, to: string, action: string) => `move:${machine}:${from}>${to}:${action}`;

/* ---------- sizes ---------- */

const TITLE = 150;
/** The band at the top of each region that holds its heading. */
export const REGION_TITLE = TITLE;
const PAD = 48;
const GAP_X = 260;
const GAP_Y = 340;
export const PAGE_W = 320;
export const PAGE_H = 228;
const PAGE_GAP = 28;
/**
 * Between two rows of page cards, and under an area's head: room for the character standing whole on a card's top edge, clear of the card above (at its
 * smallest it is about 61 px tall with its hover; 84 is 67 px at the canvas's zoom floor). The data model's tables are as far apart (erd-model.ts).
 */
const PAGE_GAP_Y = 84;
const COLS = 10;
export const LOOK_W = 1240;
export const LOOK_H = 720;
/** The database's card, left of its schema: its five steps (build-nodes.tsx `DbCardNode`), the demo data's the last. */
export const DB_W = 440;
export const DB_H = 534;
const DB_GAP = 150;
/** The demo data's own region: its summary across the top (at least `SUMMARY_W` wide, `SUMMARY_H` tall), then the people you can sign in as, three to a row. */
const SUMMARY_W = 860;
const SUMMARY_H = 128;
const PERSON_W = 300;
const PERSON_GAP = 28;
const PERSON_H = 132;
const PEOPLE_HEAD = 64;
const PEOPLE_GAP = 40;

/* ---------- the demo rows, on the schema ---------- */

/** The demo rows a table shows in its panel (the rest are "+N more"). */
export const SEED_ROWS = 3;
/** A table with demo rows is at least this wide: its rows read in up to three columns. */
export const SEED_CARD_W = 400;
/**
 * A demo rows panel's parts (px; build-nodes.tsx `SeedPanel` draws them so): above its grid (its rule, its padding, its words and its counter, the gap), the
 * grid's frame (its two hairlines), its head, a row's padding and each line of its words, the foot ("+11 more rows"), the padding under it; a cell's own
 * padding, and the grid's width less than the card's (the panel's padding and the frame's hairlines).
 */
export const SEED = { top: 50, frame: 2, head: 30, pad: 17, line: 20, more: 36, end: 16, cell: 24, inset: 34 } as const;
const SEED_FONT = `400 14px ${SANS}`;

/** One of the tables the Build shows the demo rows of: its model, its count of demo rows, its first rows, the columns shown of them and its fields' types. */
export type DemoTable = { model: string; total: number; rows: Record<string, unknown>[]; columns: string[]; types: Record<string, string> };

/** A value a person never reads on a record: a file's address, a link, another row's own reference (`seed-bill-2`). */
const machineValue = (v: unknown) => typeof v === 'string' && /^(\/|https?:|seed-)/.test(v);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A demo value as the panel draws it (theater/nodes.tsx `cell`, which it mirrors): money in units (it is stored in cents), relative dates in words, a
 * state in words. Measured here to lay the panel out, so its words wrap whole.
 */
export function demoText(v: unknown, type?: string): string {
  if (v === null || v === undefined) return '';
  if (type === 'money' && typeof v === 'number') return (v / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (typeof v === 'string') {
    const m = /^now(?:([+-])(\d+)d)?(?:@(\d{1,2}:\d{2}))?$/.exec(v);
    if (m) {
      const n = Number(m[2] ?? 0);
      const day = !n ? 'today' : m[1] === '-' ? (n === 1 ? 'yesterday' : `${n} days ago`) : n === 1 ? 'tomorrow' : `in ${n} days`;
      return m[3] ? `${day}, ${m[3]}` : day;
    }
    return /^[A-Z][A-Z_]+$/.test(v) ? words(v.toLowerCase()) : v;
  }
  return String(v);
}

/** A column's heading in a demo rows panel: its field in words (Simple), or its name (Technical). */
export const demoHead = (c: string, detail: TableDetail) => (detail === 'all' ? c : columnWords(c));

/**
 * The app's own tables in the order their demo rows go in, as the database takes them: a table after the tables it points at (so the camera reads the
 * schema from the database's card outwards: a table stands right of the tables it points at, `layoutWorld`); within a column of the schema, as ELK is likely
 * to stack them (by where what they point at stands, the tables pointing at nothing of the app's last), every other column read the other way, so the camera
 * goes down one column and up the next.
 */
export function seedOrder(doc: ErdDoc): string[] {
  const all = doc.tables.map((t) => t.table.id);
  const own = doc.tables.filter((t) => t.table.layer !== 'base').map((t) => t.table.id);
  const up = new Map(own.map((id) => [id, [...new Set(doc.relations.filter((r) => r.from === id && r.to !== id).map((r) => r.to))]]));
  const depth = new Map<string, number>();
  const depthOf = (id: string, path: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (path.has(id) || !up.has(id)) return 0;
    path.add(id);
    const d = Math.max(0, ...up.get(id)!.filter((p) => up.has(p)).map((p) => depthOf(p, path) + 1));
    path.delete(id);
    depth.set(id, d);
    return d;
  };
  const cols = new Map<number, string[]>();
  for (const id of own) { const d = depthOf(id, new Set()); cols.set(d, [...(cols.get(d) ?? []), id]); }
  const out: string[] = [];
  const at = new Map(all.map((id, k) => [id, k]));
  for (const d of [...cols.keys()].sort((a, b) => a - b)) {
    // (where what it points at stands: a table of this app by its place so far, a built-in one by the schema's order; pointing at nothing, last)
    const place = (id: string) => { const ps = up.get(id) ?? []; return ps.length ? ps.reduce((n, p) => n + (out.includes(p) ? out.indexOf(p) : at.get(p) ?? 0), 0) / ps.length : Number.POSITIVE_INFINITY; };
    const col = [...cols.get(d)!].sort((a, b) => place(a) - place(b) || at.get(a)! - at.get(b)!);
    out.push(...(d % 2 ? col.reverse() : col));
  }
  return out;
}

/**
 * The columns of a table's demo rows a person reads first, up to three: the record's own name, its words, its money, its state, how to reach a person, its
 * numbers, its dates, its links to other records last; never an id, another row's reference or a file, and the generator's stand-ins ("Bill 1": a model's
 * name and a number) only when there is nothing else. A column some of the rows leave empty comes after the full ones.
 */
function demoColumns(rows: Record<string, unknown>[], entity: RawEntity | undefined, models: string[]): { columns: string[]; types: Record<string, string> } {
  const fields = Object.keys(entity?.fields ?? {});
  const types = Object.fromEntries(Object.entries(entity?.fields ?? {}).map(([k, f]) => [k, fieldInfo(k, f).type]));
  const standIn = new RegExp(`^(${models.map(escapeRe).join('|')}) \\d+$`, 'i');
  const has = (v: unknown) => v !== null && v !== undefined && v !== '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    .filter((c) => c !== 'id' && !/Id$/.test(c) && rows.some((r) => has(r[c]) && typeof r[c] !== 'object') && !rows.some((r) => machineValue(r[c]) || (has(r[c]) && typeof r[c] === 'object')));
  const all = (c: string, re: RegExp) => rows.every((r) => !has(r[c]) || (typeof r[c] === 'string' && re.test(r[c] as string)));
  // (a long note reads after the record's short words and its links: in a column of three it wraps to many lines)
  const long = (c: string) => rows.reduce((n, r) => n + String(r[c] ?? '').length, 0) / Math.max(1, rows.length) > 48;
  const rank = (c: string) => {
    const t = types[c];
    if (models.length && all(c, standIn)) return 9;
    const empty = rows.some((r) => !has(r[c])) ? 2 : 0;
    if (entity?.label?.includes(c)) return empty;
    if (t === 'string' || t === 'text') return 1 + empty + (long(c) ? 6 : 0);
    if (t === 'money') return 2 + empty;
    if (t === 'enum' || (!t && all(c, /^[A-Z][A-Z_]+$/))) return 3 + empty;
    if (t !== 'relation' && all(c, /^([^\s@]+@[^\s@]+\.[^\s@]+|\+?[\d][\d ()-]{6,})$/)) return 4 + empty;
    if (t === 'int' || t === 'boolean') return 5 + empty;
    if (t === 'date' || t === 'datetime' || all(c, /^now/)) return 6 + empty;
    if (t === 'relation') return 7 + empty;
    return 8 + empty;
  };
  const order = (c: string) => { const k = fields.indexOf(c); return k < 0 ? 999 : k; };
  const ranked = cols.sort((a, b) => rank(a) - rank(b) || order(a) - order(b));
  const read = ranked.filter((c) => rank(c) < 9);
  return { columns: (read.length ? read : ranked).slice(0, 3), types };
}

/**
 * The tables the Build shows the demo rows of, in the order they go in (`seedOrder`): every one of the app's own tables with rows a person can read (the
 * Brief's demo rows, else the spec's first rows), its first `SEED_ROWS` and the columns shown of them. The world draws a panel for each (`seedPanelOf`), and the
 * director times them (director.ts `sizesOf`): the same list for both.
 */
export function demoTables(doc: ErdDoc, counts: Record<string, number>, rowsOf: (m: string) => Record<string, unknown>[], entities: Record<string, RawEntity | undefined>): DemoTable[] {
  const models = doc.tables.map((t) => t.table.label);
  return seedOrder(doc).flatMap((model) => {
    const all = rowsOf(model);
    if (!all.length || counts[model] === 0) return [];
    const rows = all.slice(0, SEED_ROWS);
    const { columns, types } = demoColumns(rows, entities[model], models);
    return columns.length ? [{ model, total: Math.max(counts[model] ?? all.length, rows.length), rows, columns, types }] : [];
  });
}

/**
 * A value's words as the panel wraps them: at its spaces, or an address (no spaces, an @) after its @ and before its dots (build-nodes.tsx `soft`); a number,
 * a phone number or a single word is one, never broken while there is room for it.
 */
export const demoWords = (text: string) => (!/\s/.test(text) && text.includes('@') ? text.split(/(?=[.])|(?<=@)/) : text.split(/\s+/)).filter(Boolean);
/** A width of the panel's words, a little wider than measured (a face not loaded yet is measured in another). */
const seedWidth = (text: string) => textWidth(text, SEED_FONT) * 1.04;

/** How many lines `text` takes `w` wide at the panel's 14 px, wrapping between its words (`demoWords`), a word too long broken where it must. */
function linesOf(text: string, w: number): number {
  if (!text) return 1;
  const parts = demoWords(text), joined = parts.length > 1 && !/\s/.test(text);
  const space = joined ? 0 : textWidth(' ', SEED_FONT);
  let lines = 1, at = 0;
  for (const p of parts) {
    const pw = seedWidth(p);
    if (at && at + space + pw > w) { lines++; at = 0; }
    if (pw > w) { lines += Math.ceil(pw / w) - 1; at = pw % w; continue; }
    at += (at ? space : 0) + pw;
  }
  return lines;
}

/** A table's demo rows panel `w` wide (the card's width), under its fields (`top`): each column's share of the grid, each row's height, the panel's. */
export function seedPanelOf(t: DemoTable, w: number, top: number, detail: TableDetail): SeedPanel {
  const grid = w - SEED.inset;
  const text = (r: Record<string, unknown>, c: string) => demoText(r[c], t.types[c]);
  // what each column wants (its longest value on one line, within reason, and its heading) and the least it needs (its widest word: a price, a phone
  // number, a name is never broken). Where every value fits on its line, each column a share of the grid as it wants; else each its widest word first, the
  // room left shared out, the column needing least more first, each never more than an even share of what is left, so the long words wrap; where even the
  // words do not fit, each by what it needs
  const want = t.columns.map((c) => Math.min(230 * 1.04, Math.max(textWidth(demoHead(c, detail), `500 13px ${SANS}`) * 1.04, ...t.rows.map((r) => seedWidth(text(r, c))))) + SEED.cell);
  const least = t.columns.map((c, k) => Math.min(want[k], Math.max(0, ...t.rows.flatMap((r) => demoWords(text(r, c)).map(seedWidth))) + SEED.cell));
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0) || 1;
  let px: number[];
  if (sum(want) <= grid) px = want.map((x) => (grid * x) / sum(want));
  else if (sum(least) <= grid) {
    px = [...least];
    let left = grid - sum(least);
    const order = t.columns.map((_, k) => k).sort((a, b) => want[a] - least[a] - (want[b] - least[b]));
    order.forEach((k, j) => { const more = j === order.length - 1 ? left : Math.min(want[k] - least[k], left / (order.length - j)); px[k] += more; left -= more; });
  } else px = least.map((x) => (grid * x) / sum(least));
  const rowH = t.rows.map((r) => SEED.pad + SEED.line * Math.max(1, ...t.columns.map((c, k) => linesOf(text(r, c), px[k] - SEED.cell))));
  const more = t.total > t.rows.length;
  const h = SEED.top + SEED.frame + SEED.head + rowH.reduce((a, b) => a + b, 0) + (more ? SEED.more : 0) + SEED.end;
  return { top, columns: t.columns, widths: px.map((x) => x / grid), rows: t.rows, rowH, types: t.types, total: t.total, h };
}
/** A workflow card's head: its 28 px title, its roles as a legend, and two lines for its line under them (or what the roles shown can do). */
export const MACHINE_HEAD = 166;
const MACHINE_GAP = 120;
/** A sign-up or action in the list beside the workflows. */
const FLOW_ITEM = 84;
/**
 * The first row, left to right: the order the app is told in during the interview (the film: the app, its parts, its people, its workflows) and the order
 * the Build makes the rest after Approve (the database, the demo data, the look).
 */
const ROW_ONE: RegionKey[] = ['intro', 'roles', 'workflows', 'data', 'demo', 'look'];
/** The regions in the world's order: row one left to right, then the site map under it (a phone's: one under another, in this order). */
export const ROWS: RegionKey[] = [...ROW_ONE, 'pages', 'sitepages', 'visitors', 'feel'];   // (the last three: a website's film, ./site-film-world.ts)

const plainTitle = (p: { title: string; id: string }) => p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || human(p.id);
const roleWords = (r: string, labels: Record<string, string>) => r.split('|').map((x) => { const k = x.replace(/^@/, ''); return labels[k] ?? human(k); }).join(', ');

export type WorldInput = {
  spec: SpecState;
  brief: Brief | null;
  /** the site map as it is being drafted (live), when there is no frame yet */
  drafted: ScreenPage[] | null;
  /** the Build's pages (the frame's, with any it added) */
  built: BuildPage[];
  name: string;
  /** the spec's first rows per table, when the Brief doesn't carry its demo rows */
  sample?: Record<string, Record<string, unknown>[]> | null;
  /** Simple or Technical: how a table is drawn (its size, so its place); the rest of the world is the same in both */
  detail?: Detail;
  /**
   * the regions drawn: all by default, the film's scenes too (the Build view's world, where they are done); the Brief view draws the film (`intro`,
   * `roles`, `workflows`: the modules' cards). The data model and the site map are laid out only when drawn (no ELK for a film).
   */
  regions?: RegionKey[];
  /** the film as a stage gives it (the Brief view staging a change one scene at a time, the Build view's computed once); else `filmOf` the Brief */
  film?: Film;
  /** a phone's world (a viewport of 760 px or less): the regions one under another, the film's scenes 600 wide */
  narrow?: boolean;
  /**
   * a website's interview film (lib/studio/brief/site-film.ts): when set, the world is the website's four scenes (the site, its pages, what visitors do,
   * how it feels: theater/site-film-world.ts) and nothing of an app's; `brief` is then null and `spec` empty
   */
  site?: SiteFilm;
};

const tableDetail = (d: Detail | undefined): TableDetail => (d === 'technical' ? 'all' : 'words');
/** The film the world draws: the stage's own, else the Brief's (none without a Brief). */
const filmIn = (i: WorldInput): Film | null => (i.brief ? i.film ?? filmOf(i.brief, i.spec, i.name) : null);
/** A film as the layout's identity has it, kept per film (the shape is asked for on every render). */
const filmShapes = new WeakMap<Film, string>();
const shapeOfFilm = (f: Film) => { let s = filmShapes.get(f); if (s === undefined) filmShapes.set(f, (s = JSON.stringify(f))); return s; };

/** The pages the site map draws: the plan's, else its draft, else the Build's, else the Brief's screens. */
function pagesOf(i: WorldInput): { pages: ScreenPage[]; surfaces: NonNullable<SpecState['screens']>['surfaces'] | null; fromBrief: boolean } {
  const known = i.spec.screens?.pages ?? draftedPages(i.drafted);
  if (known.length) return { pages: known, surfaces: i.spec.screens?.surfaces ?? null, fromBrief: false };
  if (i.built.length) return { pages: i.built.map((b) => ({ id: b.id, surface: b.surface ?? 'app', path: b.path ?? '', title: b.title, kind: 'content', about: '', ...(b.roles ? { roles: b.roles } : {}) } as ScreenPage)), surfaces: null, fromBrief: false };
  if (i.brief?.screens.length) { const b = briefPages(i.brief); return { pages: b.pages, surfaces: b.surfaces, fromBrief: true }; }
  return { pages: [], surfaces: null, fromBrief: false };
}

/** The layout's identity: what changes it (so it is computed again only then). */
export function worldShape(i: WorldInput): string {
  if (i.site) return siteShape(i.site, !!i.narrow);   // a website's film is laid out by ./site-film-world.ts
  const pages = pagesOf(i).pages.map((p) => `${p.id}@${p.surface}:${p.roles ?? ''}:${p.title}`).join(',');
  // a workflow or a table that changes while the person answers lays the world out again
  const flows = i.spec.wfOrder.map((k) => { const w = i.spec.workflows[k]; return w ? JSON.stringify([k, w.states, w.transitions, w.kind === 'procedures' ? w.procedures?.length : 0]) : k; }).join('|');
  const tables = i.spec.order.map((m) => `${m}:${Object.keys(i.spec.entities[m]?.fields ?? {}).join('.')}`).join(',');
  // the film is drawn whole (the app's words, its parts, its people, the lanes and their lists): any change to it lays the world out again
  const film = filmIn(i);
  // (the demo rows the tables show: the Brief's, made for one data model, else the spec's first rows)
  const seed = i.brief?.demo.seed;
  return [tables, flows, Object.keys(seed?.counts ?? i.spec.seed?.counts ?? {}).join(','), seed ? `${seed.key}:${seed.rows}` : '', Object.keys(i.sample ?? {}).length, pages, i.built.length, i.detail ?? 'simple', i.regions?.join('.') ?? '', film ? shapeOfFilm(film) : '', i.narrow ? 'narrow' : ''].join('|');
}

/** The demo tables a world draws on its schema (`demoTables`): the Brief's demo rows, else the spec's first rows. */
export function demoOf(i: Pick<WorldInput, 'spec' | 'brief' | 'sample'>, doc: ErdDoc): DemoTable[] {
  const seed = i.brief?.demo.seed;
  const rowsOf = (m: string) => ((seed?.catalog?.[m] as Record<string, unknown>[] | undefined) ?? i.sample?.[m] ?? []).filter((r) => r && typeof r === 'object');
  return demoTables(doc, seed?.counts ?? i.spec.seed?.counts ?? {}, rowsOf, i.spec.entities);
}

/** ELK's answers, kept by what was laid out: a world laid out again (a page drafted) reuses them. */
const layouts = new Map<string, Promise<unknown>>();
function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  let hit = layouts.get(key) as Promise<T> | undefined;
  if (!hit) {
    if (layouts.size > 64) layouts.clear();
    hit = make();
    layouts.set(key, hit);
    hit.catch(() => layouts.delete(key));
  }
  return hit;
}

const NO_RESERVE: Reserve = { regions: {}, slots: {} };

/** `reserve`: what the last layout of this world left (its regions, workflow slots and lanes never shrink below it). */
export async function layoutWorld(i: WorldInput, reserve: Reserve = NO_RESERVE): Promise<World> {
  if (i.site) return layoutSiteFilm(i, reserve);   // a website's interview film: its own four scenes, nothing of an app's
  const nodes: WorldNode[] = [];
  const edges: WorldEdge[] = [];
  const push = (n: WorldNode) => { nodes.push(n); };
  const boxes: Box[] = [];
  const narrow = !!i.narrow;
  // a layout made the other way (a phone's after a wide one, or back) keeps nothing of the last: its boxes were for another world
  const same = !!reserve.narrow === narrow;
  const slots: Reserve['slots'] = same ? { ...reserve.slots } : {};
  const detail = tableDetail(i.detail);
  const drawn = (k: RegionKey) => !i.regions || i.regions.includes(k);
  const film = filmIn(i);
  // the film is drawn where there is one and any of its scenes is (the Brief view's interview; the Build view's world, which draws everything): its
  // scenes keep their places there, and its workflows are its lanes
  const scenes = !!film && SCENES.some(drawn);

  /* the film's scenes: the app, its parts, its people (./film-world.ts), each once it has something to show */
  if (film) for (const b of sceneBoxes(film, narrow, push)) if (drawn(b.key)) boxes.push(b);

  /* the data model (the database the Build makes): the ERD, laid out by ELK, the sign-in tables with it; not laid out at all where it is not drawn (the film).
     Where the demo data is drawn, a table with demo rows keeps room under its fields for them (its panel opens as they load): it is laid out that tall from
     the first, so nothing moves or covers another when it opens */
  const doc = drawn('data') ? erdDoc({ ...i.spec, live: false }, { showBase: true }) : null;
  if (doc?.tables.length) {
    const panels = new Map<string, SeedPanel>();
    if (drawn('demo')) {
      for (const d of demoOf(i, doc)) {
        const t = doc.tables.find((x) => x.table.id === d.model);
        if (!t) continue;
        const own = tableSize(t.table, detail, t.ghost);
        panels.set(d.model, seedPanelOf(d, Math.max(own.width, SEED_CARD_W), own.height, detail));
      }
    }
    const sizeOf = (t: ErdItem) => {
      const own = tableSize(t.table, detail, t.ghost), p = panels.get(t.table.id);
      return p ? { width: Math.max(own.width, SEED_CARD_W), height: own.height + p.h } : own;
    };
    const seeds = [...panels].map(([m, p]) => `${m}:${Math.round(p.h)}`).join(',');
    const lay = await cached(`erd:${detail}:${doc.tables.map((t) => `${t.table.id}:${t.table.columns.map((c) => c.name).join('.')}`).join('|')}#${doc.relations.map((r) => r.id).join('|')}#${seeds}`, () => layoutErd(doc, detail, sizeOf));
    // the database's card first (it powers on before any table is made), its schema to its right, the card in the middle of the schema's height
    const card = DB_W + DB_GAP;
    const w = card + Math.max(900, lay.width) + PAD * 2;
    const h = Math.max(lay.height, DB_H) + TITLE + PAD;
    const own = doc.tables.filter((t) => t.table.layer !== 'base').length;
    boxes.push({
      key: 'data', title: 'The database', w, h,
      place: (x, y) => {
        nodes.push({ id: 'dbcard', type: 'db', position: { x: x + PAD, y: y + TITLE + Math.max(0, Math.round((Math.max(lay.height, DB_H) - DB_H) / 2)) }, width: DB_W, height: DB_H, data: { key: 'db', name: i.name, tables: own, links: doc.relations.length } });
        for (const t of doc.tables) {
          const p = lay.positions[t.table.id];
          if (!p) continue;
          const size = sizeOf(t), seed = panels.get(t.table.id);
          // (mirrored: the tables pointed at stand nearest the card, those that point at them further out, so the schema is drawn from the card outwards)
          nodes.push({ id: `t:${t.table.id}`, type: 'table', position: { x: x + PAD + card + lay.width - (p.x + size.width), y: y + TITLE + p.y }, ...size, data: { key: t.table.layer === 'base' ? 'base' : `table:${t.table.id}`, table: t.table, entity: t.entity, base: t.table.layer === 'base', detail, ...(seed ? { seed } : {}) } });
        }
        for (const r of doc.relations) edges.push({ id: `r:${r.id}`, type: 'relation', source: `t:${r.from}`, target: `t:${r.to}`, data: { key: `rel:${r.id}`, optional: r.optional } });
      },
    });
  }

  /* the workflows: each state machine drawn top to bottom; in the film's lanes (a part's workflows side by side, its one-step actions after them), else side
     by side with the other kinds as a list beside them (a world with no film: no Brief, none of its parts known yet, or none of its scenes drawn) */
  const flows = i.spec.wfOrder.map((k) => i.spec.workflows[k]).filter(Boolean);
  const machines = flows.map((w) => ({ w, m: machineOf(w) })).filter((x): x is { w: typeof x.w; m: NonNullable<typeof x.m> } => !!x.m);
  // (the film's modules are drawn as soon as it has them, a card each: a workflow comes into its card later)
  const carded = !!film && !!i.brief && scenes && film.modules.length > 0;
  if (drawn('workflows') && (machines.length || flows.length || carded)) {
    // where the world draws the film (the Brief view's interview), a workflow's card says the film's line for it in Simple, its words whole
    const captions = !!i.regions?.some(isScene);
    const laid = await Promise.all(machines.map(async ({ w, m }) => {
      const moves = machineMoves(m);
      const lay = await cached(`wf:${workflowKey(w)}:${m.states.join(',')}#${moves.map((x) => `${x.from}>${x.t.to}:${x.t.label}:${x.t.roles.join('.')}`).join(',')}`, () => layoutMachine(m, moves));
      // a workflow's slot only grows: states added while the person answers never push the next one back and forth
      const key = workflowKey(w);
      const sw = Math.max(lay.width, slots[key]?.w ?? 0);
      const told = film?.flows[key];
      const head = captions ? machineHeadH(MACHINE_HEAD, w.label ?? `${m.subject} flow`, [told?.goes ?? '', workflowSummary(w)], sw, told?.path) : MACHINE_HEAD;
      const slot = { w: sw, h: Math.max(lay.height + head, slots[key]?.h ?? 0) };
      slots[key] = slot;
      return { w, m, moves, lay, slot, head };
    }));
    type Laid = (typeof laid)[number];
    // the biggest first, as the director plays them
    laid.sort((a, b) => b.m.states.length + b.moves.length - (a.m.states.length + a.moves.length));
    /** A workflow's card at `cx`, `cy` (its top left), with its states and its moves. */
    const placeMachine = ({ w: wf, m, moves, lay, slot, head }: Laid, cx: number, cy: number, caption?: string) => {
      const key = workflowKey(wf);
      // the drawing sits in the middle of its card, under the card's head
      const ox = cx + (slot.w - lay.width) / 2;
      const oy = cy + head;
      const roles = [...new Set(moves.flatMap((x) => x.t.roles))];
      const told = captions ? film?.flows[key] : undefined;
      nodes.push({ id: `wf:${key}`, type: 'machine', position: { x: cx, y: cy }, width: slot.w, height: slot.h, zIndex: -1, data: { key: `flow:${key}`, label: wf.label ?? `${m.subject} flow`, summary: workflowSummary(wf), roles, w: slot.w, h: slot.h, ...(caption ? { caption } : {}), ...(captions ? { film: true } : {}), ...(told ? { goes: told.goes, path: told.path } : {}) } });
      const path = happyPath(m);
      const along = [m.initial, ...path.map((t) => t.to)];
      const loops = machineLoops(m);
      for (const s of m.states) {
        const p = lay.positions[s];
        if (!p) continue;
        nodes.push({ id: `s:${key}:${s}`, type: 'state', position: { x: ox + p.x, y: oy + p.y }, width: nodeWidth(s), height: NODE_H, data: { key: `state:${key}:${s}`, machine: key, label: human(s), initial: s === m.initial, final: m.final.includes(s), bad: BAD_END.test(s), loops: loops[s] ?? [], along: along.indexOf(s) } });
      }
      moves.forEach((mv, n) => {
        const r = lay.routes[`e${n}`];
        if (!r) return;
        const shift = (q: Pt) => ({ x: q.x + ox, y: q.y + oy });
        const k = moveKey(key, mv.from, mv.t.to, mv.t.action);
        edges.push({
          id: `mv${k.slice(4)}`, type: 'move', source: `s:${key}:${mv.from}`, target: `s:${key}:${mv.t.to}`,
          data: { key: k, machine: key, from: mv.from, route: { ...r, points: r.points.map(shift), at: { x: ox, y: oy }, ...(r.label ? { label: { ...r.label, x: r.label.x + ox, y: r.label.y + oy } } : {}) }, style: styleOf(mv.t, path), label: mv.labelled ? mv.t.label : null, t: mv.t },
        });
      });
    };
    const others = flows.filter((w) => w.kind !== 'stateMachine');
    const lanes = film && i.brief && carded
      ? laneBox(film, i.brief, laid, laneItems(film, i.brief, others), { narrow, slots, pad: PAD, gap: MACHINE_GAP, item: LANE_ITEM, captions }, placeMachine, push)
      : null;
    if (lanes) boxes.push(lanes);
    else {
      const width = laid.reduce((n, x) => n + x.slot.w, 0) + Math.max(0, laid.length - 1) * MACHINE_GAP;
      const height = Math.max(0, ...laid.map((x) => x.slot.h));
      // a sign-up, and each action a person takes on its own, in words, with who does it
      const items = others.flatMap((w) => (w.kind === 'procedures'
        ? (w.procedures ?? []).map((p) => ({ label: p.label || words(p.name), summary: p.subject ? `On ${words(p.subject).toLowerCase()}` : 'Done in one step', roles: rolesIn(p.roles) }))
        : [{ label: w.kind === 'registration' ? 'Signs up' : w.label ?? words(workflowKey(w)), summary: w.kind === 'registration' ? 'Makes their own account' : workflowSummary(w), roles: rolesIn(w.kind === 'registration' ? String(w.role ?? '') : '') }]));
      const listH = 120 + items.length * FLOW_ITEM;
      const w = Math.max(700, width + (items.length ? 420 + (laid.length ? MACHINE_GAP : 0) : 0)) + PAD * 2;
      const h = Math.max(height, items.length ? listH : 0) + TITLE + PAD;
      boxes.push({
        key: 'workflows', title: 'How the work flows', w, h,
        place: (x, y) => {
          let cx = x + PAD;
          const cy = y + TITLE;
          for (const it of laid) { placeMachine(it, cx, cy); cx += it.slot.w + MACHINE_GAP; }
          if (items.length) nodes.push({ id: 'wf:other', type: 'flowsList', position: { x: cx, y: cy }, width: 420, height: listH, data: { key: 'flows:other', items } });
        },
      });
    }
  }

  /* the look: one board, its swatches, type and a page painted in it */
  if (drawn('look')) {
    boxes.push({
      key: 'look', title: 'The look', w: LOOK_W + PAD * 2, h: LOOK_H + TITLE + PAD,
      place: (x, y) => nodes.push({ id: 'look', type: 'look', position: { x: x + PAD, y: y + TITLE }, width: LOOK_W, height: LOOK_H, data: { key: 'look', name: i.name, facets: (i.spec.direction?.facets ?? i.brief?.look?.direction.facets ?? []).map((f) => f.text).filter(Boolean).slice(0, 4) } }),
    });
  }

  /* the demo data's own region (its rows are on the schema's tables, above): its summary, and the people you can sign in as under it, so the camera reads
     the region whole */
  const seed = i.brief?.demo.seed;
  const counts = Object.entries(seed?.counts ?? i.spec.seed?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  if (drawn('demo') && !counts.length) {
    boxes.push({ key: 'demo', title: 'The demo data', w: 1200, h: 620 + TITLE + PAD, place: () => {} });
  } else if (drawn('demo')) {
    const logins = seed?.logins.length ? seed.logins : i.spec.seed?.demo ?? [];
    const personas = i.brief?.demo.personas ?? [];
    const people = logins.slice(0, 6).map((u) => {
      const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
      const story = personas.find((p) => p.name && name.toLowerCase().startsWith(p.name.toLowerCase().split(' ')[0]))?.story;
      return { name, role: human(u.role), roleName: u.role, email: u.email, story };
    });
    // (fewer than three people: their cards as wide as the summary, two at most halves of it, one no wider than a card reads well)
    const pc = Math.max(1, Math.min(3, people.length)), prows = Math.ceil(people.length / pc), gaps = (pc - 1) * PERSON_GAP;
    const innerW = Math.max(SUMMARY_W, pc * PERSON_W + gaps);
    const cardW = Math.min(420, (innerW - gaps) / pc), peopleW = pc * cardW + gaps;
    const peopleH = people.length ? PEOPLE_HEAD + prows * PERSON_H + (prows - 1) * 16 : 0;
    const w = innerW + PAD * 2;
    const h = TITLE + SUMMARY_H + (people.length ? PEOPLE_GAP + peopleH : 0) + PAD;
    boxes.push({
      key: 'demo', title: 'The demo data', w, h,
      place: (x, y) => {
        const gy = y + TITLE;
        nodes.push({ id: 'counts', type: 'counts', position: { x: x + PAD, y: gy }, width: innerW, height: SUMMARY_H, data: { key: 'counts', tables: counts, people: seed?.people || logins.length } });
        if (people.length) nodes.push({ id: 'people', type: 'people', position: { x: x + PAD, y: gy + SUMMARY_H + PEOPLE_GAP }, width: peopleW, height: peopleH, data: { key: 'people', people, cols: pc, cardW, cardH: PERSON_H } });
      },
    });
  }

  /* the site map, which becomes the wall of pages: each area (one per role, the public site apart), its menu, a cell per page; only where it is drawn */
  // the planner's draft streams in as it is written: only pages complete enough to draw (an id, an area, an address, a title)
  const { pages, surfaces: known, fromBrief } = pagesOf(i);
  if (drawn('pages') && pages.length) {
    const surfaces = known ?? {};
    const labels = Object.fromEntries([...(i.brief?.roles ?? []).map((r) => [r.key, r.label] as const), ...i.spec.roles.map((r) => [r.name, r.label ?? r.name] as const)]);
    const landing = new Map<string, string[]>();
    const lands: [string, string][] = fromBrief ? (i.brief?.roles ?? []).filter((r) => r.landsOn).map((r) => [r.key, kebab(r.landsOn!)]) : Object.entries(i.spec.screens?.auth?.landing ?? {});
    for (const [role, page] of lands) if (role !== '*') landing.set(page, [...(landing.get(page) ?? []), labels[role] ?? human(role)]);
    const areas = new Map<string, ScreenPage[]>();
    for (const p of pages) areas.set(p.surface, [...(areas.get(p.surface) ?? []), p]);
    // as many columns as make the wall about as wide as the stage is (16:10), never more than a row of the biggest area
    const AREA_HEAD = 104 + PAGE_GAP_Y;
    const most = Math.max(...[...areas.values()].map((l) => l.length));
    const heightFor = (c: number) => [...areas.values()].reduce((sum, l) => sum + AREA_HEAD + Math.ceil(l.length / c) * (PAGE_H + PAGE_GAP_Y) + 56, 0) + TITLE;
    const widthFor = (c: number) => c * PAGE_W + (c - 1) * PAGE_GAP + PAD * 2 + 48;
    let cols = Math.min(most, 4);
    for (let c = Math.min(most, 4); c <= Math.min(most, COLS); c++) if (Math.abs(widthFor(c) / heightFor(c) - 1.6) < Math.abs(widthFor(cols) / heightFor(cols) - 1.6)) cols = c;
    // never narrower than an area's head needs (its title, its menu)
    cols = Math.max(cols, Math.min(3, most));
    const blockH = (n: number) => AREA_HEAD + Math.ceil(n / cols) * (PAGE_H + PAGE_GAP_Y);
    const w = cols * PAGE_W + (cols - 1) * PAGE_GAP + PAD * 2 + 48;
    const h = [...areas.values()].reduce((sum, l) => sum + blockH(l.length) + 56, 0) + TITLE;
    boxes.push({
      key: 'pages', title: 'The site map', w, h,
      place: (x, y) => {
        let cy = y + TITLE;
        for (const [surface, list] of areas) {
          const area = surfaces[surface];
          const role = area && area.access !== 'public' ? rolesIn(area.access)[0] ?? null : null;
          const menu = area?.menu ? (i.spec.screens?.menus?.[area.menu] ?? []).flatMap((g) => g.items).map((it) => it.label) : [];
          const bh = blockH(list.length);
          const title = area?.access === 'public' ? 'Public site' : `${role ? (labels[role] ?? human(role)) : human(surface)}${area?.layout === 'console' ? ' console' : ' area'}`;
          nodes.push({
            id: `a:${surface}`, type: 'area', position: { x: x + PAD, y: cy }, width: w - PAD * 2, height: bh, zIndex: -1,
            data: { key: `area:${surface}`, surface, title, basePath: area?.basePath ?? '', access: area ? (area.access === 'public' ? 'Everyone' : roleWords(area.access, labels)) : '', role, menu: (menu.length ? menu : list.slice(0, 6).map(plainTitle)).slice(0, 7), w: w - PAD * 2, h: bh },
          });
          list.forEach((p, n) => {
            const who = p.roles ? roleWords(p.roles, labels) : area ? (area.access === 'public' ? 'Everyone' : roleWords(area.access, labels)) : null;
            nodes.push({
              id: `pg:${p.id}`, type: 'page', position: { x: x + PAD + 24 + (n % cols) * (PAGE_W + PAGE_GAP), y: cy + AREA_HEAD + Math.floor(n / cols) * (PAGE_H + PAGE_GAP_Y) },
              width: PAGE_W, height: PAGE_H, data: { key: `page:${p.id}`, id: p.id, page: p, who, roles: rolesIn(p.roles ?? (area?.access === 'public' ? '' : area?.access)), lands: landing.get(p.id) ?? [] },
            });
          });
          cy += bh + 56;
        }
      },
    });
  }

  /* pack: row one left to right (the film's scenes in their fixed places, then the workflows, the database, the demo data, the look), row two under it (a
     phone's: one under another); a region's box only grows */
  const regions: Partial<Record<RegionKey, Rect>> = {};
  // (the Brief's screens' box is not kept for the plan's pages that replace them)
  const from = fromBrief ? 'brief' : 'plan';
  const kept: Reserve['regions'] = same ? { ...reserve.regions } : {};
  if (reserve.pages && reserve.pages !== from) delete kept.pages;
  for (const b of boxes) {
    const r = kept[b.key];
    b.w = Math.max(b.w, r?.w ?? 0);
    b.h = Math.max(b.h, r?.h ?? 0);
    kept[b.key] = { w: b.w, h: b.h };
  }
  const box = (k: RegionKey) => boxes.find((b) => b.key === k);
  const rowOf = (keys: RegionKey[]) => keys.map(box).filter((b): b is Box => !!b);
  /** A region at `x`, `y`. */
  const put = (b: Box, x: number, y: number) => {
    regions[b.key] = { x, y, width: b.w, height: b.h };
    // (the Build's own regions draw their parts `PAD` in from their box: their heading and its hairline line up with them)
    const inset = !b.eyebrow && (b.key === 'data' || b.key === 'demo' || b.key === 'look') ? PAD : 0, w = b.w - inset * 2;
    nodes.push({ id: `region:${b.key}`, type: 'region', position: { x: x + inset, y }, width: w, height: b.h, zIndex: -2, selectable: false, draggable: false, data: { region: b.key, title: b.title, ...(b.eyebrow ? { eyebrow: b.eyebrow } : {}), ...(b.line ? { line: b.line } : {}), w, h: b.h } });
    b.place(x, y);
  };
  if (narrow) {
    // one under another; a scene of the film not written yet keeps its room (its last height, else a phone's slot), so what is under it stays put
    let y = 0;
    for (const k of ROWS) {
      const b = box(k);
      if (b) { put(b, 0, y); y += b.h + NARROW_GAP; }
      else if (scenes && isScene(k) && drawn(k)) y += (kept[k]?.h ?? NARROW_SLOT) + NARROW_GAP;
    }
  } else {
    // the film's scenes each in its own place, written yet or not (where the world draws the film at all), the rest of row one after them
    let x = 0;
    for (const k of SCENES) { const b = box(k); if (b) put(b, x, 0); if (scenes) x += sceneW(k) + GAP_X; }
    for (const b of rowOf(ROW_ONE.filter((k) => !isScene(k)))) { put(b, x, 0); x += b.w + GAP_X; }
    const row1 = rowOf(ROW_ONE);
    const pagesBox = box('pages');
    if (pagesBox) put(pagesBox, 0, row1.length ? Math.max(0, ...row1.map((b) => b.h), LOOK_H + TITLE + PAD) + GAP_Y : 0);
  }
  const all = Object.values(regions);
  const minX = Math.min(...all.map((r) => r.x));
  const minY = Math.min(...all.map((r) => r.y));
  const maxX = Math.max(...all.map((r) => r.x + r.width));
  const maxY = Math.max(...all.map((r) => r.y + r.height));
  const storyboard = all.length ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : { x: 0, y: 0, width: 1200, height: 800 };
  return { regions, storyboard, nodes, edges, shape: worldShape(i), reserve: { regions: kept, slots, pages: from, narrow } };
}
