/**
 * The canvas's one world: where every region and every thing in it goes. Row one holds what the interview decides and
 * what is ready within seconds of Approve — the workflows first (the person decides them while they answer, so they lead
 * and the camera frames them first), then the data model, the look, the demo data — and row two the site map, whose page
 * cards become the wall of pages; for a tall pane (`stack`) the regions go one under the other instead, each about as wide as
 * the pane at the canvas's zoom floor. Laid out from everything the page knows, so nothing jumps while it is revealed; the
 * director (or the Brief view) decides when each thing appears, not where. A layout carries its reserve forward (`reserve`):
 * a region's box and a workflow's slot only grow, so a workflow that gains a state while the person answers never pushes
 * the rest back and forth.
 */
import { fieldInfo, kebab, machineOf, workflowKey, workflowSummary, type Brief, type ErdTable, type RawEntity, type ScreenPage } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { asPage, briefPages, human as words } from '@/components/studio/theater/pages';
import { erdDoc, layoutErd, tableSize, type Detail as TableDetail } from '@/components/studio/spec/erd-model';
import { NODE_H, happyPath, layoutMachine, machineLoops, machineMoves, nodeWidth, styleOf, BAD_END, human, type Pt, type Route, type Style } from '@/components/studio/spec/workflow-model';
import type { Detail } from '@/lib/studio/detail';
import type { SpecState } from '@/lib/studio/spec-state';
import { rolesIn } from './roles';
import type { RegionKey } from './types';

export type Rect = { x: number; y: number; width: number; height: number };

/* ---------- what each node carries ---------- */

export type RegionData = { region: RegionKey; title: string; w: number; h: number };
/** `detail`: how the table is drawn (Simple: its fields in words; Technical: every column and its type). */
export type TableData = { key: string; table: ErdTable; entity?: RawEntity; base: boolean; detail: TableDetail };
/** `roles`: the roles that make its moves, in the order they first do. */
export type MachineData = { key: string; label: string; summary: string; roles: string[]; w: number; h: number };
export type FlowsListData = { key: 'flows:other'; items: { label: string; summary: string; roles: string[] }[] };
export type StateNodeData = { key: string; machine: string; label: string; initial: boolean; final: boolean; bad: boolean; loops: string[]; along: number };
/** `narrow`: in one column (a tall pane), the colours and the type over the page painted in them. */
export type LookData = { key: 'look'; name: string; facets: string[]; narrow: boolean };
export type CountsData = { key: 'counts'; tables: [string, number][] };
export type SeedTableData = { key: string; model: string; columns: string[]; rows: Record<string, unknown>[]; types: Record<string, string>; total: number };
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
  | { id: string; type: 'area'; position: Pt; width: number; height: number; data: AreaData; zIndex?: number }
  | { id: string; type: 'page'; position: Pt; width: number; height: number; data: PageNodeData };

export type WorldEdge =
  | { id: string; type: 'relation'; source: string; target: string; data: RelationEdgeData }
  | { id: string; type: 'move'; source: string; target: string; data: MoveEdgeData };

/**
 * What a layout leaves for the next one: each region's box and each workflow's slot, which only grow. The boxes are kept for a layout of the same shape
 * (`mode`: in a row, or stacked to a width) and the site map's for pages from the same source (`pages`: the Brief's screens, or the plan's pages, which replace them).
 */
export type Reserve = { regions: Partial<Record<RegionKey, { w: number; h: number }>>; slots: Record<string, { w: number; h: number }>; mode?: string; pages?: 'brief' | 'plan' };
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
/** Between two regions stacked one under the other. */
const GAP_STACK = 220;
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
/** The look in one column (a tall pane): its colours and its type over the page painted in them. */
const LOOK_NARROW_MIN = 560;
const LOOK_NARROW_H = 1240;
const SEED_W = 460;
const PERSON_W = 236;
const PERSON_H = 118;
/** A workflow card's head: its 28 px title, its roles as a legend, and two lines for its line under them (or what the roles shown can do). */
export const MACHINE_HEAD = 166;
const MACHINE_GAP = 120;
/** A sign-up or action in the list beside the workflows. */
const FLOW_ITEM = 84;
/** The first row, left to right: what the interview decides first comes first. */
const ROW_ONE: RegionKey[] = ['workflows', 'data', 'look', 'demo'];
/** Stacked, top to bottom: what the interview decides, its screens, then what is made from it. */
export const STACK: RegionKey[] = ['workflows', 'data', 'pages', 'look', 'demo'];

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
  /** the regions drawn (all by default): the Brief view draws the look and the demo data only once they are being made */
  regions?: RegionKey[];
  /**
   * laid out for a tall pane (the Brief view's beside the brief, the Build view's beside its agents, a phone's), `stack` world px wide (the pane's
   * width at the canvas's zoom floor): the regions one under the other (the workflows, the data model, the site map, the look, the demo data: what the
   * interview decides, its screens, then what is made from it), each laid out to about that width where it can (a workflow's card under the last, as
   * wide as the pane; the site map in as many columns as fit; the look in one column; the demo rows a table under the last), so a region framed at the
   * floor fills the pane; and what comes last arrives below, moving nothing
   */
  stack?: number;
};

const tableDetail = (d: Detail | undefined): TableDetail => (d === 'technical' ? 'all' : 'words');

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
  const pages = pagesOf(i).pages.map((p) => `${p.id}@${p.surface}:${p.roles ?? ''}:${p.title}`).join(',');
  // a workflow or a table that changes while the person answers lays the world out again
  const flows = i.spec.wfOrder.map((k) => { const w = i.spec.workflows[k]; return w ? JSON.stringify([k, w.states, w.transitions, w.kind === 'procedures' ? w.procedures?.length : 0]) : k; }).join('|');
  const tables = i.spec.order.map((m) => `${m}:${Object.keys(i.spec.entities[m]?.fields ?? {}).join('.')}`).join(',');
  return [tables, flows, Object.keys(i.brief?.demo.seed?.counts ?? i.spec.seed?.counts ?? {}).join(','), Object.keys(i.sample ?? {}).length, pages, i.built.length, i.detail ?? 'simple', i.regions?.join('.') ?? '', i.stack ?? ''].join('|');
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

/** `reserve`: what the last layout of this world left (its regions and workflow slots never shrink below it). */
export async function layoutWorld(i: WorldInput, reserve: Reserve = NO_RESERVE): Promise<World> {
  const nodes: WorldNode[] = [];
  const edges: WorldEdge[] = [];
  const boxes: { key: RegionKey; title: string; w: number; h: number; place: (x: number, y: number) => void }[] = [];
  const slots: Reserve['slots'] = { ...reserve.slots };
  const detail = tableDetail(i.detail);

  /* the data model: the ERD, laid out by ELK, the sign-in tables with it */
  const doc = erdDoc({ ...i.spec, live: false }, { showBase: true });
  if (doc.tables.length) {
    const lay = await cached(`erd:${detail}:${doc.tables.map((t) => `${t.table.id}:${t.table.columns.map((c) => c.name).join('.')}`).join('|')}#${doc.relations.map((r) => r.id).join('|')}`, () => layoutErd(doc, detail));
    const w = Math.max(900, lay.width) + PAD * 2;
    const h = lay.height + TITLE + PAD;
    boxes.push({
      key: 'data', title: 'The data model', w, h,
      place: (x, y) => {
        for (const t of doc.tables) {
          const p = lay.positions[t.table.id];
          if (!p) continue;
          const size = tableSize(t.table, detail);
          nodes.push({ id: `t:${t.table.id}`, type: 'table', position: { x: x + PAD + p.x, y: y + TITLE + p.y }, ...size, data: { key: t.table.layer === 'base' ? 'base' : `table:${t.table.id}`, table: t.table, entity: t.entity, base: t.table.layer === 'base', detail } });
        }
        for (const r of doc.relations) edges.push({ id: `r:${r.id}`, type: 'relation', source: `t:${r.from}`, target: `t:${r.to}`, data: { key: `rel:${r.id}`, optional: r.optional } });
      },
    });
  }

  /* the workflows: each state machine drawn top to bottom, side by side; the other kinds as a list beside them */
  const flows = i.spec.wfOrder.map((k) => i.spec.workflows[k]).filter(Boolean);
  const machines = flows.map((w) => ({ w, m: machineOf(w) })).filter((x): x is { w: typeof x.w; m: NonNullable<typeof x.m> } => !!x.m);
  if (machines.length || flows.length) {
    const laid = await Promise.all(machines.map(async ({ w, m }) => {
      const moves = machineMoves(m);
      const lay = await cached(`wf:${workflowKey(w)}:${m.states.join(',')}#${moves.map((x) => `${x.from}>${x.t.to}:${x.t.label}:${x.t.roles.join('.')}`).join(',')}`, () => layoutMachine(m, moves));
      // a workflow's slot only grows: states added while the person answers never push the next one back and forth
      const key = workflowKey(w);
      const slot = { w: Math.max(lay.width, slots[key]?.w ?? 0), h: Math.max(lay.height + MACHINE_HEAD, slots[key]?.h ?? 0) };
      slots[key] = slot;
      return { w, m, moves, lay, slot };
    }));
    // the biggest first, as the director plays them
    laid.sort((a, b) => b.m.states.length + b.moves.length - (a.m.states.length + a.moves.length));
    const width = laid.reduce((n, x) => n + x.slot.w, 0) + Math.max(0, laid.length - 1) * MACHINE_GAP;
    const height = Math.max(0, ...laid.map((x) => x.slot.h));
    const others = flows.filter((w) => w.kind !== 'stateMachine');
    // a sign-up, and each action a person takes on its own, in words, with who does it
    const items = others.flatMap((w) => (w.kind === 'procedures'
      ? (w.procedures ?? []).map((p) => ({ label: p.label || words(p.name), summary: p.subject ? `On ${words(p.subject).toLowerCase()}` : 'Done in one step', roles: rolesIn(p.roles) }))
      : [{ label: w.kind === 'registration' ? 'Signs up' : w.label ?? words(workflowKey(w)), summary: w.kind === 'registration' ? 'Makes their own account' : workflowSummary(w), roles: rolesIn(w.kind === 'registration' ? String(w.role ?? '') : '') }]));
    const listH = 120 + items.length * FLOW_ITEM;
    // stacked: each card under the last, all as wide as the widest drawing or the pane, the list under them
    const cardW = i.stack ? Math.max(i.stack - PAD * 2, items.length ? 420 : 0, ...laid.map((x) => x.slot.w)) : 0;
    const w = i.stack ? cardW + PAD * 2 : Math.max(700, width + (items.length ? 420 + (laid.length ? MACHINE_GAP : 0) : 0)) + PAD * 2;
    const h = (i.stack ? laid.reduce((n, x) => n + x.slot.h + MACHINE_GAP, 0) + (items.length ? listH : laid.length ? -MACHINE_GAP : 0) : Math.max(height, items.length ? listH : 0)) + TITLE + PAD;
    boxes.push({
      key: 'workflows', title: 'The workflows', w, h,
      place: (x, y) => {
        let cx = x + PAD, cy = y + TITLE;
        for (const { w: wf, m, moves, lay, slot } of laid) {
          const key = workflowKey(wf);
          const cw = i.stack ? cardW : slot.w;
          // the drawing sits in the middle of its card, under the card's head
          const ox = cx + (cw - lay.width) / 2;
          const oy = cy + MACHINE_HEAD;
          const roles = [...new Set(moves.flatMap((x) => x.t.roles))];
          nodes.push({ id: `wf:${key}`, type: 'machine', position: { x: cx, y: cy }, width: cw, height: slot.h, zIndex: -1, data: { key: `flow:${key}`, label: wf.label ?? `${m.subject} flow`, summary: workflowSummary(wf), roles, w: cw, h: slot.h } });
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
          if (i.stack) cy += slot.h + MACHINE_GAP; else cx += slot.w + MACHINE_GAP;
        }
        if (items.length) {
          nodes.push({ id: 'wf:other', type: 'flowsList', position: { x: cx, y: cy }, width: i.stack ? cardW : 420, height: listH, data: { key: 'flows:other', items } });
        }
      },
    });
  }

  const drawn = (k: RegionKey) => !i.regions || i.regions.includes(k);

  /* the look: one board, its swatches, type and a page painted in it */
  if (drawn('look')) {
    // a pane narrower than the board: one column
    const narrow = !!i.stack && i.stack < LOOK_W + PAD * 2;
    const lw = narrow ? Math.max(LOOK_NARROW_MIN, i.stack! - PAD * 2) : LOOK_W, lh = narrow ? LOOK_NARROW_H : LOOK_H;
    boxes.push({
      key: 'look', title: 'The look', w: lw + PAD * 2, h: lh + TITLE + PAD,
      place: (x, y) => nodes.push({ id: 'look', type: 'look', position: { x: x + PAD, y: y + TITLE }, width: lw, height: lh, data: { key: 'look', name: i.name, facets: (i.spec.direction?.facets ?? i.brief?.look?.direction.facets ?? []).map((f) => f.text).filter(Boolean).slice(0, 4), narrow } }),
    });
  }

  /* the demo data: every table's count, the rows of the biggest few, the people you can sign in as */
  const seed = i.brief?.demo.seed;
  const counts = Object.entries(seed?.counts ?? i.spec.seed?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  if (drawn('demo') && !counts.length) {
    boxes.push({ key: 'demo', title: 'The demo data', w: i.stack ?? 1200, h: 620 + TITLE + PAD, place: () => {} });
  } else if (drawn('demo')) {
    const rowsOf = (m: string) => ((seed?.catalog?.[m] as Record<string, unknown>[] | undefined) ?? i.sample?.[m] ?? []);
    const featured = counts.filter(([m]) => rowsOf(m).length).slice(0, 3);
    const tables = featured.map(([model, total]) => {
      const rows = rowsOf(model).slice(0, 4);
      const entity = i.spec.entities[model];
      const fields = Object.keys(entity?.fields ?? {});
      // the columns a person reads first: the record's own words, not ids
      const order = (c: string) => { const n = fields.indexOf(c); return n < 0 ? 999 : n; };
      const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => c !== 'id' && !/Id$/.test(c)).sort((a, b) => order(a) - order(b)).slice(0, 4);
      const types = Object.fromEntries(Object.entries(entity?.fields ?? {}).map(([k, f]) => [k, fieldInfo(k, f).type]));
      return { model, total, rows, columns, types, h: 88 + 40 + rows.length * 40 };
    });
    const logins = seed?.logins.length ? seed.logins : i.spec.seed?.demo ?? [];
    const personas = i.brief?.demo.personas ?? [];
    const people = logins.slice(0, 6).map((u) => {
      const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
      const story = personas.find((p) => p.name && name.toLowerCase().startsWith(p.name.toLowerCase().split(' ')[0]))?.story;
      return { name, role: human(u.role), roleName: u.role, email: u.email, story };
    });
    const countsH = 110 + counts.length * 40;
    if (i.stack) {
      // stacked: the counts, each table's rows under them, the people under those in as many columns as fit
      const inner = i.stack - PAD * 2, tw = Math.max(360, Math.min(640, inner));
      const cols = Math.max(1, Math.floor((inner + 20) / (PERSON_W + 20)));
      const peopleY = countsH + 48 + tables.reduce((n, t) => n + t.h + 24, 0) + 24;
      const peopleH = Math.ceil(people.length / cols) * (PERSON_H + 20);
      boxes.push({
        key: 'demo', title: 'The demo data', w: Math.max(inner, tw, Math.min(cols, people.length) * (PERSON_W + 20) - 20) + PAD * 2, h: peopleY + peopleH + TITLE + PAD,
        place: (x, y) => {
          const top = y + TITLE;
          nodes.push({ id: 'counts', type: 'counts', position: { x: x + PAD, y: top }, width: Math.min(inner, 480), height: countsH, data: { key: 'counts', tables: counts } });
          let ty = top + countsH + 48;
          for (const t of tables) {
            nodes.push({ id: `d:${t.model}`, type: 'seedTable', position: { x: x + PAD, y: ty }, width: tw, height: t.h, data: { key: `demo:${t.model}`, model: t.model, columns: t.columns, rows: t.rows, types: t.types, total: t.total } });
            ty += t.h + 24;
          }
          people.forEach((p, n) => nodes.push({ id: `p:${p.email}`, type: 'person', position: { x: x + PAD + (n % cols) * (PERSON_W + 20), y: top + peopleY + Math.floor(n / cols) * (PERSON_H + 20) }, width: PERSON_W, height: PERSON_H, data: { key: `person:${p.email}`, ...p } }));
        },
      });
    }
    const tablesW = tables.length * (SEED_W + 24);
    const peopleW = Math.min(6, people.length) * (PERSON_W + 20);
    const w = 360 + Math.max(tablesW, peopleW, 600) + PAD * 2;
    const rowsH = Math.max(0, ...tables.map((t) => t.h));
    const h = Math.max(countsH, rowsH + (people.length ? 48 + PERSON_H : 0)) + TITLE + PAD;
    if (!i.stack) boxes.push({
      key: 'demo', title: 'The demo data', w, h,
      place: (x, y) => {
        nodes.push({ id: 'counts', type: 'counts', position: { x: x + PAD, y: y + TITLE }, width: 320, height: countsH, data: { key: 'counts', tables: counts } });
        tables.forEach((t, n) => nodes.push({ id: `d:${t.model}`, type: 'seedTable', position: { x: x + PAD + 360 + n * (SEED_W + 24), y: y + TITLE }, width: SEED_W, height: t.h, data: { key: `demo:${t.model}`, model: t.model, columns: t.columns, rows: t.rows, types: t.types, total: t.total } }));
        people.forEach((p, n) => nodes.push({ id: `p:${p.email}`, type: 'person', position: { x: x + PAD + 360 + n * (PERSON_W + 20), y: y + TITLE + rowsH + 48 }, width: PERSON_W, height: PERSON_H, data: { key: `person:${p.email}`, ...p } }));
      },
    });
  }

  /* the site map, which becomes the wall of pages: each area (one per role, the public site apart), its menu, a cell per page */
  // the planner's draft streams in as it is written: only pages complete enough to draw (an id, an area, an address, a title)
  const { pages, surfaces: known, fromBrief } = pagesOf(i);
  if (pages.length) {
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
    // stacked: as many columns of cards at least 260 wide as the pane's width holds, the cards widened to fill it (an area as narrow as a column
    // or two keeps its title and folds its menu: nodes.tsx `AreaNode`)
    let pw = PAGE_W;
    if (i.stack) {
      const inner = i.stack - PAD * 2 - 48;
      cols = Math.max(1, Math.min(most, Math.floor((inner + PAGE_GAP) / (260 + PAGE_GAP))));
      pw = Math.round(Math.max(260, Math.min(360, (inner - (cols - 1) * PAGE_GAP) / cols)));
    }
    const blockH = (n: number) => AREA_HEAD + Math.ceil(n / cols) * (PAGE_H + PAGE_GAP_Y);
    const w = cols * pw + (cols - 1) * PAGE_GAP + PAD * 2 + 48;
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
              id: `pg:${p.id}`, type: 'page', position: { x: x + PAD + 24 + (n % cols) * (pw + PAGE_GAP), y: cy + AREA_HEAD + Math.floor(n / cols) * (PAGE_H + PAGE_GAP_Y) },
              width: pw, height: PAGE_H, data: { key: `page:${p.id}`, id: p.id, page: p, who, roles: rolesIn(p.roles ?? (area?.access === 'public' ? '' : area?.access)), lands: landing.get(p.id) ?? [] },
            });
          });
          cy += bh + 56;
        }
      },
    });
  }

  /* pack: row one left to right (the workflows first), row two under it; or, stacked, one under the other; a region's box only grows */
  const regions: Partial<Record<RegionKey, Rect>> = {};
  // (the boxes of another shape are not kept, nor the Brief's screens' box for the plan's pages that replace them)
  const mode = i.stack ? `stack:${i.stack}` : 'row', from = fromBrief ? 'brief' : 'plan';
  const kept: Reserve['regions'] = reserve.mode === undefined || reserve.mode === mode ? { ...reserve.regions } : {};
  if (reserve.pages && reserve.pages !== from) delete kept.pages;
  for (const b of boxes) {
    const r = kept[b.key];
    b.w = Math.max(b.w, r?.w ?? 0, i.stack ?? 0);
    b.h = Math.max(b.h, r?.h ?? 0);
    kept[b.key] = { w: b.w, h: b.h };
  }
  const box = (k: RegionKey) => boxes.find((b) => b.key === k);
  const rowOf = (keys: RegionKey[]) => keys.map(box).filter((b): b is (typeof boxes)[number] => !!b);
  /** A region at `x`, `y`. */
  const put = (b: (typeof boxes)[number], x: number, y: number) => {
    regions[b.key] = { x, y, width: b.w, height: b.h };
    nodes.push({ id: `region:${b.key}`, type: 'region', position: { x, y }, width: b.w, height: b.h, zIndex: -2, selectable: false, draggable: false, data: { region: b.key, title: b.title, w: b.w, h: b.h } });
    b.place(x, y);
  };
  if (i.stack) {
    let y = 0;
    for (const b of rowOf(STACK)) { put(b, 0, y); y += b.h + GAP_STACK; }
  } else {
    let x = 0;
    const row1 = rowOf(ROW_ONE);
    for (const b of row1) { put(b, x, 0); x += b.w + GAP_X; }
    const pagesBox = box('pages');
    if (pagesBox) put(pagesBox, 0, row1.length ? Math.max(0, ...row1.map((b) => b.h), LOOK_H + TITLE + PAD) + GAP_Y : 0);
  }
  const all = Object.values(regions);
  const minX = Math.min(...all.map((r) => r.x));
  const minY = Math.min(...all.map((r) => r.y));
  const maxX = Math.max(...all.map((r) => r.x + r.width));
  const maxY = Math.max(...all.map((r) => r.y + r.height));
  const storyboard = all.length ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : { x: 0, y: 0, width: 1200, height: 800 };
  return { regions, storyboard, nodes, edges, shape: worldShape(i), reserve: { regions: kept, slots, mode, pages: from } };
}
