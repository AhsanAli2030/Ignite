/**
 * The Build theater's one canvas: where every region and every thing in it goes. Row one holds what is ready within
 * seconds of Approve — the data model, the workflows, the look, the demo data — and row two the site map, whose page
 * cards become the wall of pages. Laid out once from everything the page knows (a region's box only grows), so nothing
 * jumps while it is revealed; the director decides when each thing appears, not where.
 */
import { fieldInfo, machineOf, workflowKey, workflowSummary, type Brief, type ErdTable, type RawEntity, type ScreenPage } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { asPage } from '@/components/studio/spec/sitemap-view';
import { erdDoc, layoutErd, tableSize } from '@/components/studio/spec/erd-model';
import { NODE_H, happyPath, layoutMachine, machineLoops, machineMoves, nodeWidth, styleOf, BAD_END, human, type Pt, type Route, type Style } from '@/components/studio/spec/workflow-model';
import type { SpecState } from '@/lib/studio/spec-state';
import type { RegionKey } from './types';

export type Rect = { x: number; y: number; width: number; height: number };

/* ---------- what each node carries ---------- */

export type RegionData = { region: RegionKey; title: string; w: number; h: number };
export type TableData = { key: string; table: ErdTable; entity?: RawEntity; base: boolean };
export type MachineData = { key: string; label: string; summary: string; w: number; h: number };
export type FlowsListData = { key: 'flows:other'; items: { label: string; summary: string }[] };
export type StateNodeData = { key: string; machine: string; label: string; initial: boolean; final: boolean; bad: boolean; loops: string[]; along: number };
export type LookData = { key: 'look'; name: string; facets: string[] };
export type CountsData = { key: 'counts'; tables: [string, number][] };
export type SeedTableData = { key: string; model: string; columns: string[]; rows: Record<string, unknown>[]; types: Record<string, string>; total: number };
export type PersonData = { key: string; name: string; role: string; email: string; story?: string };
export type AreaData = { surface: string; title: string; basePath: string; access: string; menu: string[]; w: number; h: number };
export type PageNodeData = { key: string; id: string; page: ScreenPage; who: string | null; lands: string[] };
export type RelationEdgeData = { key: string; optional: boolean };
export type MoveEdgeData = { key: string; from: string; route: Route; style: Style; label: string | null; t: ReturnType<typeof machineMoves>[number]['t'] };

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

export type World = { regions: Partial<Record<RegionKey, Rect>>; storyboard: Rect; nodes: WorldNode[]; edges: WorldEdge[]; shape: string };

/** The pages of the site map's draft that are complete enough to draw. */
export const draftedPages = (drafted: unknown[] | null | undefined): ScreenPage[] => (drafted ?? []).map(asPage).filter((p): p is ScreenPage => !!p);

/* ---------- sizes ---------- */

const TITLE = 150;
/** The band at the top of each region that holds its title. */
export const REGION_TITLE = TITLE;
const PAD = 48;
const GAP_X = 260;
const GAP_Y = 340;
export const PAGE_W = 320;
export const PAGE_H = 228;
const PAGE_GAP = 28;
const COLS = 10;
export const LOOK_W = 1240;
export const LOOK_H = 720;
const SEED_W = 460;
const PERSON_W = 236;
const PERSON_H = 118;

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
};

/** The layout's identity: what changes it (so it is computed again only then). */
export function worldShape(i: WorldInput): string {
  const pages = (i.spec.screens?.pages ?? draftedPages(i.drafted)).map((p) => `${p.id}@${p.surface}`).join(',');
  return [i.spec.order.join(','), i.spec.wfOrder.join(','), Object.keys(i.brief?.demo.seed?.counts ?? i.spec.seed?.counts ?? {}).join(','), Object.keys(i.sample ?? {}).length, pages, i.built.length].join('|');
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

export async function layoutWorld(i: WorldInput): Promise<World> {
  const nodes: WorldNode[] = [];
  const edges: WorldEdge[] = [];
  const boxes: { key: RegionKey; title: string; w: number; h: number; place: (x: number, y: number) => void }[] = [];

  /* the data model: the ERD, laid out by ELK, the sign-in tables with it */
  const doc = erdDoc({ ...i.spec, live: false }, { showBase: true });
  if (doc.tables.length) {
    const lay = await cached(`erd:${doc.tables.map((t) => `${t.table.id}:${t.table.columns.length}`).join('|')}#${doc.relations.map((r) => r.id).join('|')}`, () => layoutErd(doc, 'keys'));
    const w = Math.max(900, lay.width) + PAD * 2;
    const h = lay.height + TITLE + PAD;
    boxes.push({
      key: 'data', title: 'The data model', w, h,
      place: (x, y) => {
        for (const t of doc.tables) {
          const p = lay.positions[t.table.id];
          if (!p) continue;
          const size = tableSize(t.table, 'keys');
          nodes.push({ id: `t:${t.table.id}`, type: 'table', position: { x: x + PAD + p.x, y: y + TITLE + p.y }, ...size, data: { key: t.table.layer === 'base' ? 'base' : `table:${t.table.id}`, table: t.table, entity: t.entity, base: t.table.layer === 'base' } });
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
      const lay = await cached(`wf:${workflowKey(w)}:${m.states.join(',')}#${moves.map((x) => `${x.from}>${x.t.to}:${x.t.label}`).join(',')}`, () => layoutMachine(m, moves));
      return { w, m, moves, lay };
    }));
    // the biggest first, as the director plays them
    laid.sort((a, b) => b.m.states.length + b.moves.length - (a.m.states.length + a.moves.length));
    const HEAD = 70;
    const width = laid.reduce((n, x) => n + x.lay.width, 0) + Math.max(0, laid.length - 1) * 120;
    const height = Math.max(0, ...laid.map((x) => x.lay.height + HEAD));
    const others = flows.filter((w) => w.kind !== 'stateMachine');
    const w = Math.max(700, width + (others.length ? 420 : 0)) + PAD * 2;
    const h = Math.max(height, others.length ? 120 + others.length * 70 : 0) + TITLE + PAD;
    boxes.push({
      key: 'workflows', title: 'The workflows', w, h,
      place: (x, y) => {
        let cx = x + PAD;
        for (const { w: wf, m, moves, lay } of laid) {
          const key = workflowKey(wf);
          const ox = cx;
          const oy = y + TITLE + HEAD;
          nodes.push({ id: `wf:${key}`, type: 'machine', position: { x: ox, y: y + TITLE }, width: lay.width, height: lay.height + HEAD, zIndex: -1, data: { key: `flow:${key}`, label: wf.label ?? `${m.subject} flow`, summary: workflowSummary(wf), w: lay.width, h: lay.height + HEAD } });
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
            edges.push({
              id: `mv:${key}:${n}`, type: 'move', source: `s:${key}:${mv.from}`, target: `s:${key}:${mv.t.to}`,
              data: { key: `move:${key}:e${n}`, from: mv.from, route: { points: r.points.map(shift), ...(r.label ? { label: { ...r.label, x: r.label.x + ox, y: r.label.y + oy } } : {}) }, style: styleOf(mv.t, path), label: mv.labelled ? mv.t.label : null, t: mv.t },
            });
          });
          cx += lay.width + 120;
        }
        if (others.length) {
          const items = others.map((w) => ({ label: w.label ?? workflowKey(w), summary: workflowSummary(w) }));
          nodes.push({ id: 'wf:other', type: 'flowsList', position: { x: cx, y: y + TITLE }, width: 380, height: 120 + items.length * 70, data: { key: 'flows:other', items } });
        }
      },
    });
  }

  /* the look: one board, its swatches, type and a page painted in it */
  {
    boxes.push({
      key: 'look', title: 'The look', w: LOOK_W + PAD * 2, h: LOOK_H + TITLE + PAD,
      place: (x, y) => nodes.push({ id: 'look', type: 'look', position: { x: x + PAD, y: y + TITLE }, width: LOOK_W, height: LOOK_H, data: { key: 'look', name: i.name, facets: (i.spec.direction?.facets ?? i.brief?.look?.direction.facets ?? []).map((f) => f.text).filter(Boolean).slice(0, 4) } }),
    });
  }

  /* the demo data: every table's count, the rows of the biggest few, the people you can sign in as */
  const seed = i.brief?.demo.seed;
  const counts = Object.entries(seed?.counts ?? i.spec.seed?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  if (!counts.length) {
    boxes.push({ key: 'demo', title: 'The demo data', w: 1200, h: 620 + TITLE + PAD, place: () => {} });
  } else {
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
      return { model, total, rows, columns, types, h: 64 + 40 + rows.length * 40 };
    });
    const logins = seed?.logins.length ? seed.logins : i.spec.seed?.demo ?? [];
    const personas = i.brief?.demo.personas ?? [];
    const people = logins.slice(0, 6).map((u) => {
      const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
      const story = personas.find((p) => p.name && name.toLowerCase().startsWith(p.name.toLowerCase().split(' ')[0]))?.story;
      return { name, role: human(u.role), email: u.email, story };
    });
    const countsH = 64 + counts.length * 34;
    const tablesW = tables.length * (SEED_W + 24);
    const peopleW = Math.min(6, people.length) * (PERSON_W + 20);
    const w = 360 + Math.max(tablesW, peopleW, 600) + PAD * 2;
    const rowsH = Math.max(0, ...tables.map((t) => t.h));
    const h = Math.max(countsH, rowsH + (people.length ? 48 + PERSON_H : 0)) + TITLE + PAD;
    boxes.push({
      key: 'demo', title: 'The demo data', w, h,
      place: (x, y) => {
        nodes.push({ id: 'counts', type: 'counts', position: { x: x + PAD, y: y + TITLE }, width: 320, height: countsH, data: { key: 'counts', tables: counts } });
        tables.forEach((t, n) => nodes.push({ id: `d:${t.model}`, type: 'seedTable', position: { x: x + PAD + 360 + n * (SEED_W + 24), y: y + TITLE }, width: SEED_W, height: t.h, data: { key: `demo:${t.model}`, model: t.model, columns: t.columns, rows: t.rows, types: t.types, total: t.total } }));
        people.forEach((p, n) => nodes.push({ id: `p:${p.email}`, type: 'person', position: { x: x + PAD + 360 + n * (PERSON_W + 20), y: y + TITLE + rowsH + 48 }, width: PERSON_W, height: PERSON_H, data: { key: `person:${p.email}`, ...p } }));
      },
    });
  }

  /* the site map, which becomes the wall of pages: each area, its menu, a cell per page */
  // the planner's draft streams in as it is written: only pages complete enough to draw (an id, an area, an address, a title)
  const known = i.spec.screens?.pages ?? draftedPages(i.drafted);
  const pages = known.length ? known : i.built.map((b) => ({ id: b.id, surface: b.surface ?? 'app', path: b.path ?? '', title: b.title, kind: 'content', about: '' } as ScreenPage));
  if (pages.length) {
    const surfaces = i.spec.screens?.surfaces ?? {};
    const labels = Object.fromEntries(i.spec.roles.map((r) => [r.name, r.label ?? r.name]));
    const landing = new Map<string, string[]>();
    for (const [role, page] of Object.entries(i.spec.screens?.auth?.landing ?? {})) if (role !== '*') landing.set(page, [...(landing.get(page) ?? []), labels[role] ?? human(role)]);
    const areas = new Map<string, ScreenPage[]>();
    for (const p of pages) areas.set(p.surface, [...(areas.get(p.surface) ?? []), p]);
    // as many columns as make the wall about as wide as the stage is (16:10), never more than a row of the biggest area
    const AREA_HEAD = 104;
    const most = Math.max(...[...areas.values()].map((l) => l.length));
    const heightFor = (c: number) => [...areas.values()].reduce((sum, l) => sum + AREA_HEAD + Math.ceil(l.length / c) * (PAGE_H + PAGE_GAP) + 56, 0) + TITLE;
    const widthFor = (c: number) => c * PAGE_W + (c - 1) * PAGE_GAP + PAD * 2 + 48;
    let cols = Math.min(most, 4);
    for (let c = Math.min(most, 4); c <= Math.min(most, COLS); c++) if (Math.abs(widthFor(c) / heightFor(c) - 1.6) < Math.abs(widthFor(cols) / heightFor(cols) - 1.6)) cols = c;
    const blockH = (n: number) => AREA_HEAD + Math.ceil(n / cols) * (PAGE_H + PAGE_GAP);
    const w = cols * PAGE_W + (cols - 1) * PAGE_GAP + PAD * 2 + 48;
    const h = [...areas.values()].reduce((sum, l) => sum + blockH(l.length) + 56, 0) + TITLE;
    boxes.push({
      key: 'pages', title: 'The site map', w, h,
      place: (x, y) => {
        let cy = y + TITLE;
        for (const [surface, list] of areas) {
          const area = surfaces[surface];
          const menu = area?.menu ? (i.spec.screens?.menus?.[area.menu] ?? []).flatMap((g) => g.items).map((it) => it.label) : [];
          const bh = blockH(list.length);
          nodes.push({
            id: `a:${surface}`, type: 'area', position: { x: x + PAD, y: cy }, width: w - PAD * 2, height: bh, zIndex: -1,
            data: { surface, title: area?.access === 'public' ? 'Public site' : `${human(surface)}${area?.layout === 'console' ? ' console' : ' area'}`, basePath: area?.basePath ?? '', access: area ? (area.access === 'public' ? 'Everyone' : roleWords(area.access, labels)) : '', menu: (menu.length ? menu : list.slice(0, 6).map(plainTitle)).slice(0, 7), w: w - PAD * 2, h: bh },
          });
          list.forEach((p, n) => {
            const who = p.roles ? roleWords(p.roles, labels) : area ? (area.access === 'public' ? 'Everyone' : roleWords(area.access, labels)) : null;
            nodes.push({
              id: `pg:${p.id}`, type: 'page', position: { x: x + PAD + 24 + (n % cols) * (PAGE_W + PAGE_GAP), y: cy + AREA_HEAD + Math.floor(n / cols) * (PAGE_H + PAGE_GAP) },
              width: PAGE_W, height: PAGE_H, data: { key: `page:${p.id}`, id: p.id, page: p, who, lands: landing.get(p.id) ?? [] },
            });
          });
          cy += bh + 56;
        }
      },
    });
  }

  /* pack: row one left to right, row two under it */
  const regions: Partial<Record<RegionKey, Rect>> = {};
  const row1 = boxes.filter((b) => b.key !== 'pages');
  let x = 0;
  const top = Math.max(0, ...row1.map((b) => b.h));
  for (const b of row1) {
    regions[b.key] = { x, y: 0, width: b.w, height: b.h };
    nodes.push({ id: `region:${b.key}`, type: 'region', position: { x, y: 0 }, width: b.w, height: b.h, zIndex: -2, selectable: false, draggable: false, data: { region: b.key, title: b.title, w: b.w, h: b.h } });
    b.place(x, 0);
    x += b.w + GAP_X;
  }
  const pagesBox = boxes.find((b) => b.key === 'pages');
  if (pagesBox) {
    const y = row1.length ? Math.max(top, LOOK_H + TITLE + PAD) + GAP_Y : 0;
    regions.pages = { x: 0, y, width: pagesBox.w, height: pagesBox.h };
    nodes.push({ id: 'region:pages', type: 'region', position: { x: 0, y }, width: pagesBox.w, height: pagesBox.h, zIndex: -2, selectable: false, draggable: false, data: { region: 'pages', title: pagesBox.title, w: pagesBox.w, h: pagesBox.h } });
    pagesBox.place(0, y);
  }
  const all = Object.values(regions);
  const minX = Math.min(...all.map((r) => r.x));
  const minY = Math.min(...all.map((r) => r.y));
  const maxX = Math.max(...all.map((r) => r.x + r.width));
  const maxY = Math.max(...all.map((r) => r.y + r.height));
  const storyboard = all.length ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : { x: 0, y: 0, width: 1200, height: 800 };
  return { regions, storyboard, nodes, edges, shape: worldShape(i) };
}
