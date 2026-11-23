/**
 * The Brief view's canvas (one-canvas design §3.7): what it draws of a Brief, and how each change to it is played.
 *
 * - `stageOf`: what the canvas draws of a Brief as it is: the workflows and the data model its skeleton compiles to (the Brief's own
 *   records and lifecycles while it has no skeleton, or one that does not compile), its screens as the site map's pages (an area per
 *   role), and the look and the demo rows only when they were made for this Brief (`lookStateOf` ready, `demoStateOf`). The look's
 *   and the demo data's regions are drawn once a look is being made, or has been.
 * - `actsOf`: a change from what was played to what is now, as a performance, workflows first. The first whole write (nothing drawn
 *   of the skeleton before) is one act: the camera on the workflows, each drawing state by state along its way through, its moves,
 *   a token walking it; then the data model, its tables one by one and their links; then the site map's areas and pages. A later
 *   change plays a workflow at a time (the camera flies to it, the canvas plays what arrived, changed or left, the token walks the
 *   new way through), then the tables, then the pages. A look made for the Brief plays its own act: the swatches, the type, the
 *   sample page washed in its colours, then the demo rows and the people.
 * - The maps between the brief's mentions and the canvas's pieces (`piecesOfRef`, `toldBy`), and the open questions' notes (`notesOf`).
 * Pure: no React, no DOM.
 */
import { askLabel, deriveContract, kebab, machineOf, modelName, workflowKey, type AskedQuestion, type Brief, type RawWorkflow } from 'studio-shared';
import type { CameraAim } from '@/components/studio/theater/canvas';
import { briefPages } from '@/components/studio/theater/pages';
import { erdDoc } from '@/components/studio/spec/erd-model';
import { happyPath, machineMoves } from '@/components/studio/spec/workflow-model';
import type { Job } from '@/lib/mock/studio/schemas';
import { lookStateOf } from '../brief-prep';
import { emptySpec, type SpecState } from '../spec-state';
import { briefShown, briefSpec } from '../theater/from-brief';
import type { RegionKey } from '../theater/types';
import { moveKey, worldShape, type WorldInput } from '../theater/world';
import { briefThings, linker, refsOf } from './sentences';

/** What the canvas is given (its input, less the detail). */
export type Stage = Omit<WorldInput, 'detail'>;

/* ---------- what the canvas draws of a Brief ---------- */

/** The Brief's own records and lifecycles as a data model and workflows (`deriveContract`): what is drawn while it has no skeleton that compiles. */
function ownSpec(b: Brief): SpecState {
  const c = deriveContract(b);
  const s = emptySpec();
  s.roles = c.roles;
  for (const e of c.entities) { s.entities[e.model] = e; s.order.push(e.model); }
  for (const w of c.machines) {
    const rec = b.records.find((r) => modelName(r.key) === w.subject);
    const k = workflowKey(w);
    s.workflows[k] = { ...w, label: `${rec?.label ?? w.subject} lifecycle` };
    s.wfOrder.push(k);
  }
  s.live = false;
  return s;
}

/**
 * What the canvas draws of `b` (`jobs`: the project's, which say whether its look is made or being made): the world the Build view starts from at
 * Approve (lib/studio/theater/from-brief.ts, so both views lay out the same world), the Brief's own records and lifecycles without a skeleton that compiles.
 * Nothing wears a look, or shows demo rows, that were made for another version of the Brief (`briefShown`).
 */
export function stageOf(b: Brief, jobs: Job[] | undefined): Stage {
  const making = lookStateOf(b, jobs).kind === 'preparing';
  const regions: RegionKey[] = ['workflows', 'data', 'pages'];
  if (b.look || making) regions.push('look');
  if (b.demo.seed || (making && b.skeleton === 1)) regions.push('demo');
  return { spec: briefSpec(b, jobs) ?? ownSpec(b), brief: briefShown(b, jobs), drafted: null, built: [], name: b.app.name || 'Your app', sample: null, regions };
}

/* ---------- the pieces of a stage, by section ---------- */

const json = (x: unknown) => JSON.stringify(x) ?? '';
/** Each workflow, table and page a stage draws, by its key, with what it shows: a change to that is a change to play. */
export function sectionsOf(s: Stage) {
  const flows = new Map(s.spec.wfOrder.filter((k) => s.spec.workflows[k]).map((k) => [k, json(s.spec.workflows[k])]));
  const tables = new Map(s.spec.order.filter((m) => s.spec.entities[m]).map((m) => [m, json(s.spec.entities[m].fields)]));
  const pages = new Map(s.brief?.screens.length ? briefPages(s.brief).pages.map((p) => [p.id, json([p.title, p.surface, p.roles])]) : []);
  return { flows, tables, pages };
}
/** The stage draws nothing yet: no workflow, no table, no page. */
export const blank = (s: Stage) => { const x = sectionsOf(s); return !x.flows.size && !x.tables.size && !x.pages.size; };

/** A state machine's pieces in the order they are drawn: its card, its states along the way through then the rest, its moves, and its way through (for the token). */
export function machinePieces(w: RawWorkflow) {
  const m = machineOf(w);
  if (!m) return null;
  const k = workflowKey(w);
  const along = [m.initial, ...happyPath(m).map((t) => t.to)];
  const states = [...new Set([...along, ...m.states])].filter((x) => m.states.includes(x));
  const moves = machineMoves(m).map((mv) => ({ key: moveKey(k, mv.from, mv.t.to, mv.t.action), from: mv.from, to: mv.t.to, sig: json([mv.t.label, mv.t.roles]) }));
  return { key: k, states, moves, path: along, size: m.states.length + moves.length };
}

/** The data model's pieces: its own tables (as the canvas keys them), whether the sign-in tables are drawn, and the links between them. */
function dataPieces(spec: SpecState) {
  const doc = erdDoc({ ...spec, live: false }, { showBase: true });
  return {
    tables: doc.tables.filter((t) => t.table.layer !== 'base').map((t) => t.table.id),
    base: doc.tables.some((t) => t.table.layer === 'base'),
    relations: doc.relations.map((r) => ({ key: `rel:${r.id}`, from: r.from, to: r.to })),
  };
}

/** The look's pieces, as the canvas keys them (nodes.tsx `LOOK`). */
const SWATCHES = ['background', 'card', 'foreground', 'primary', 'accent', 'border'];
/** The demo data's pieces: the rows of the biggest tables with rows (three at most, four rows each) and the people to sign in as (six at most). */
function demoPieces(s: Stage) {
  const seed = s.brief?.demo.seed;
  if (!seed) return null;
  const rows = Object.entries(seed.counts).filter(([m]) => Array.isArray(seed.catalog?.[m]) && (seed.catalog[m] as unknown[]).length).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .flatMap(([m]) => Array.from({ length: Math.min(4, (seed.catalog[m] as unknown[]).length) }, (_, i) => `demo:${m}:${i}`));
  return { rows, people: seed.logins.slice(0, 6).map((u) => `person:${u.email}`) };
}

/* ---------- the performance ---------- */

/**
 * One act of a performance. The canvas is given `stage` and the camera `aim` at once: the canvas lays the new world out when its
 * flight has landed, and plays what arrived, changed or left as it does. `reveal` times pieces of it (ms after its world is on the
 * canvas: what is not in it draws in as it lands), `aims` move the camera on (ms after the same), and the act lasts `ms` from then.
 */
export type Act = { stage: Stage; aim: CameraAim; reveal: Record<string, number>; aims: [number, CameraAim][]; ms: number };

/** The token takes this long a state (nodes.tsx `TOKEN_STEP`), and the canvas starts it this long after a workflow changed (canvas.tsx). */
const STEP = 450, TOKEN_AFTER = 900, ENTER = 1400;
const walk = (n: number) => (n + 3) * STEP;

/** A workflow drawn from nothing, from `at`: its card, its states one by one along the way through, its moves, then a token walks it. Returns when it is drawn. */
function drawMachine(w: RawWorkflow, at: number, r: Record<string, number>): number {
  const p = machinePieces(w)!;
  r[`flow:${p.key}`] = at;
  p.states.forEach((s, i) => { r[`state:${p.key}:${s}`] = at + 250 + i * 260; });
  const statesAt = (s: string) => r[`state:${p.key}:${s}`] ?? at;
  // a move draws once both its ends are there
  p.moves.forEach((mv, i) => { r[mv.key] = Math.max(statesAt(mv.from), statesAt(mv.to)) + 220 + (i % 3) * 60; });
  const drawn = Math.max(at + 250, ...Object.entries(r).filter(([k]) => k.startsWith(`move:${p.key}:`) || k.startsWith(`state:${p.key}:`)).map(([, t]) => t)) + 300;
  r[`token:${p.key}`] = drawn;
  return drawn;
}

/** The first whole write: the workflows, then the data model, then the site map (what `prev` had of it stays), each with the camera on it. */
function firstWrite(prev: Stage, next: Stage): Act {
  const r: Record<string, number> = {};
  const aims: [number, CameraAim][] = [];
  let at = 0;
  const machines = next.spec.wfOrder.map((k) => next.spec.workflows[k]).filter((w) => w && machinePieces(w)).sort((a, b) => machinePieces(b)!.size - machinePieces(a)!.size);
  const others = next.spec.wfOrder.some((k) => next.spec.workflows[k] && !machineOf(next.spec.workflows[k]));
  // the camera close on each workflow as it draws (the first is where it starts), on the whole region for the other kinds of workflow
  const first: CameraAim = machines.length ? { key: `flow:${workflowKey(machines[0])}` } : others ? { region: 'workflows' } : sectionsOf(next).tables.size ? { region: 'data' } : { region: 'pages' };
  if (machines.length || others) {
    r['region:workflows'] = 0;
    at = 200;
    // each workflow drawn after the last, its token walking while the next draws
    machines.forEach((w, i) => { if (i) aims.push([at - 300, { key: `flow:${workflowKey(w)}` }]); at = drawMachine(w, at, r) + 200; });
    if (others) { if (machines.length) aims.push([at - 300, { region: 'workflows' }]); r['flows:other'] = at + 500; at += 1200; }
    // the last token has walked half its way before the camera moves on
    const last = machines.at(-1);
    if (last) at += Math.min(1600, walk(machinePieces(last)!.path.length) / 2);
  }
  const data = dataPieces(next.spec);
  if (data.tables.length) {
    if (at) aims.push([at, { region: 'data' }]);
    const from = at ? at + 900 : 200;
    r['region:data'] = from - 200;
    data.tables.forEach((t, i) => { r[`table:${t}`] = from + i * 300; });
    if (data.base) r.base = from + data.tables.length * 300;
    const tableAt = (t: string) => r[`table:${t}`] ?? r.base ?? from;
    for (const rel of data.relations) r[rel.key] = Math.max(tableAt(rel.from), tableAt(rel.to)) + 350;
    at = Math.max(from, ...Object.values(r)) + 700;
  }
  const had = sectionsOf(prev).pages;
  const pages = next.brief?.screens.length ? briefPages(next.brief).pages.filter((p) => !had.has(p.id)) : [];
  if (pages.length) {
    if (at) aims.push([at, { region: 'pages' }]);
    const from = at ? at + 900 : 200;
    if (!had.size) r['region:pages'] = from - 200;
    const areas = new Set(briefPages(prev.brief ?? { roles: [], screens: [] }).pages.map((p) => p.surface));
    const areaAt = new Map<string, number>();
    pages.forEach((p, i) => {
      if (!areaAt.has(p.surface)) { areaAt.set(p.surface, from + i * 130 + areaAt.size * 200); if (!areas.has(p.surface)) r[`area:${p.surface}`] = areaAt.get(p.surface)!; }
      r[`page:${p.id}`] = areaAt.get(p.surface)! + 200 + i * 130;
    });
    at = Math.max(...Object.values(r)) + ENTER;
  }
  return { stage: next, aim: first, reveal: r, aims, ms: Math.max(at, ...Object.values(r)) + 400 };
}

/** The look (and the demo rows) made for the Brief: the camera on the look, its swatches drop in, the type, the sample page washed in its colours; then the rows type in and the people appear. */
function lookAct(next: Stage, rows: boolean): Act {
  const r: Record<string, number> = { 'look:direction': 200, 'look:type': 1900, 'look:name': 2400, 'look:wash': 2800 };
  SWATCHES.forEach((s, i) => { r[`look:swatch:${s}`] = 500 + i * 200; });
  const aims: [number, CameraAim][] = [];
  let end = 2800 + 1300;
  const demo = rows ? demoPieces(next) : null;
  if (demo) {
    aims.push([end, { region: 'demo' }]);
    r.counts = end + 900;
    demo.rows.forEach((k, i) => { r[k] = end + 1300 + i * 200; });
    demo.people.forEach((k, i) => { r[k] = end + 1300 + demo.rows.length * 200 + 200 + i * 350; });
    end = Math.max(...Object.values(r)) + 900;
  }
  return { stage: next, aim: { region: 'look' }, reveal: r, aims, ms: end + 400 };
}

/**
 * The change from `prev` (what the canvas played last) to `next`, as acts, workflows first; none when there is nothing to play.
 * `look`: the look last played and the one `next` wears, as their tokens (a look that is the one worn already does not play again).
 */
export function actsOf(prev: Stage, next: Stage, look: { was: string | null; now: string | null }): Act[] {
  const a = sectionsOf(prev), b = sectionsOf(next);
  const acts: Act[] = [];
  if (!a.flows.size && !a.tables.size && (b.flows.size || b.tables.size)) acts.push(firstWrite(prev, next));
  else {
    // the stage the next act starts from, changed one section at a time
    let cur: Stage = { ...prev, brief: prev.brief && next.brief ? { ...prev.brief, roles: next.brief.roles } : prev.brief };
    const workflows = { ...prev.spec.workflows };
    const order = () => [...next.spec.wfOrder, ...prev.spec.wfOrder.filter((k) => !next.spec.workflows[k])].filter((k) => workflows[k]);
    const flowKeys = [...new Set([...b.flows.keys(), ...a.flows.keys()])].filter((k) => a.flows.get(k) !== b.flows.get(k));
    // the state machines one by one (the biggest first, as they stand), then the other kinds of workflow together
    const machine = (k: string) => (next.spec.workflows[k] ?? prev.spec.workflows[k])?.kind === 'stateMachine';
    for (const k of flowKeys.filter(machine)) {
      const w = next.spec.workflows[k];
      if (w) workflows[k] = w; else delete workflows[k];
      cur = { ...cur, spec: { ...cur.spec, roles: next.spec.roles, workflows: { ...workflows }, wfOrder: order() } };
      const p = w ? machinePieces(w) : null;
      const r: Record<string, number> = {};
      // a workflow new to the canvas draws state by state; one that was there plays what changed (the canvas's own), and the token walks its new way through
      const ms = !a.flows.has(k) && p ? drawMachine(w!, 300, r) + walk(p.path.length) : p ? TOKEN_AFTER + walk(p.path.length) : ENTER;
      acts.push({ stage: cur, aim: a.flows.has(k) ? { key: `flow:${k}` } : { region: 'workflows' }, reveal: r, aims: [], ms });
    }
    const rest = flowKeys.filter((k) => !machine(k));
    if (rest.length) {
      for (const k of rest) { if (next.spec.workflows[k]) workflows[k] = next.spec.workflows[k]; else delete workflows[k]; }
      cur = { ...cur, spec: { ...cur.spec, roles: next.spec.roles, workflows: { ...workflows }, wfOrder: order() } };
      acts.push({ stage: cur, aim: { region: 'workflows' }, reveal: {}, aims: [], ms: ENTER + 300 });
    }
    const tables = [...new Set([...b.tables.keys(), ...a.tables.keys()])].filter((m) => a.tables.get(m) !== b.tables.get(m));
    if (tables.length) {
      cur = { ...cur, spec: { ...next.spec, workflows: cur.spec.workflows, wfOrder: cur.spec.wfOrder } };
      const one = tables.length === 1 && a.tables.has(tables[0]) && b.tables.has(tables[0]);
      acts.push({ stage: cur, aim: one ? { region: 'data', focus: tables[0] } : { region: 'data' }, reveal: {}, aims: [], ms: ENTER + 400 });
    }
    const pages = [...new Set([...b.pages.keys(), ...a.pages.keys()])].filter((id) => a.pages.get(id) !== b.pages.get(id));
    if (pages.length && next.brief) {
      cur = { ...cur, brief: cur.brief ? { ...cur.brief, screens: next.brief.screens } : next.brief };
      const one = pages.length === 1 && a.pages.has(pages[0]) && b.pages.has(pages[0]);
      acts.push({ stage: cur, aim: one ? { key: `page:${pages[0]}` } : { region: 'pages' }, reveal: {}, aims: [], ms: ENTER + 400 });
    }
  }
  // the look made for this Brief (one it wore already does not play again), with the demo rows when they came with it
  if (look.now && look.now !== look.was) acts.push(lookAct(next, !prev.brief?.demo.seed && !!next.brief?.demo.seed));
  // what is left (the look's regions, the name, the demo rows on their own) lands with the last act
  if (acts.length) acts[acts.length - 1] = { ...acts[acts.length - 1], stage: next };
  return acts;
}

/** Whether the canvas lays a stage out again when it is given after `prev` (its world's shape changed). */
export const reshapes = (prev: Stage, next: Stage, detail: WorldInput['detail']) => worldShape({ ...prev, detail }) !== worldShape({ ...next, detail });

/** The same acts with no motion: every piece at once, the camera cutting to each act's place and on (reduced motion). */
export const still = (acts: Act[]): Act[] => acts.map((x) => ({ ...x, reveal: {}, aims: x.aims.map(([, aim], i) => [(i + 1) * 900, aim] as [number, CameraAim]), ms: (x.aims.length + 1) * 900 }));

/* ---------- an answer's preview ---------- */

export type Mark = 'ghost' | 'gone';

/** Each piece of a stage that a preview can mark, by its key, with what it shows. */
function piecesOfStage(s: Stage): Map<string, string> {
  const out = new Map<string, string>();
  for (const k of s.spec.wfOrder) {
    const w = s.spec.workflows[k], p = w ? machinePieces(w) : null;
    if (!p) continue;
    for (const st of p.states) out.set(`state:${k}:${st}`, '');
    for (const mv of p.moves) out.set(mv.key, mv.sig);
  }
  for (const m of s.spec.order) if (s.spec.entities[m]) out.set(`table:${m}`, json(s.spec.entities[m].fields));
  if (s.brief?.screens.length) {
    const { pages } = briefPages(s.brief);
    for (const p of pages) { out.set(`page:${p.id}`, json([p.title, p.roles])); out.set(`area:${p.surface}`, ''); }
  }
  return out;
}

/** Two lists as one: `a`'s, then what only `b` has (by `id`). */
const union = <T>(a: T[], b: T[], id: (x: T) => string) => { const seen = new Set(a.map(id)); return [...a, ...b.filter((x) => !seen.has(id(x)))]; };

/**
 * An answer's preview (`ghost`, the Brief with the answer applied, drawn as `stageOf` draws it) over what is real: one stage with
 * both, what the answer adds or changes marked `ghost` and what it takes out marked `gone` (it stays drawn where it is). Null when
 * the answer changes nothing the canvas draws.
 */
export function previewOf(real: Stage, ghost: Stage): { stage: Stage; marks: Record<string, Mark> } | null {
  const workflows = { ...ghost.spec.workflows };
  for (const [k, w] of Object.entries(real.spec.workflows)) {
    const g = workflows[k];
    if (!g) { workflows[k] = w; continue; }
    if (g.kind !== 'stateMachine' || w.kind !== 'stateMachine') continue;
    const move = (t: NonNullable<RawWorkflow['transitions']>[number]) => `${[t.from].flat().join(',')}>${t.to}:${t.action}`;
    workflows[k] = { ...g, states: union(g.states ?? [], w.states ?? [], String), final: union(g.final ?? [], w.final ?? [], String), transitions: union(g.transitions ?? [], w.transitions ?? [], move) };
  }
  const entities = { ...real.spec.entities };
  for (const [m, e] of Object.entries(ghost.spec.entities)) entities[m] = { ...e, fields: { ...real.spec.entities[m]?.fields, ...e.fields } };
  const spec: SpecState = {
    ...ghost.spec, workflows, entities,
    wfOrder: union(ghost.spec.wfOrder, real.spec.wfOrder, String), order: union(ghost.spec.order, real.spec.order, String),
  };
  const brief = ghost.brief && real.brief ? { ...ghost.brief, screens: union(ghost.brief.screens, real.brief.screens, (s) => s.key) } : ghost.brief;
  // the site map keeps what is real where it is: the real pages first, in their own order (as the preview words them), then the preview's own, so a page
  // the answer adds goes after its area's, and an area it adds after the real ones (the world lays out a plan's pages in the order given)
  const none = { pages: [], surfaces: {} };
  const rp = real.brief?.screens.length ? briefPages(real.brief) : none, gp = ghost.brief?.screens.length ? briefPages(ghost.brief) : none;
  if (rp.pages.length || gp.pages.length) {
    const landing = Object.fromEntries((ghost.brief ?? real.brief)?.roles.flatMap((r) => (r.landsOn ? [[r.key, kebab(r.landsOn)]] : [])) ?? []);
    const pages = union(rp.pages.map((p) => gp.pages.find((x) => x.id === p.id) ?? p), gp.pages, (p) => p.id);
    spec.screens = { pages, surfaces: { ...rp.surfaces, ...gp.surfaces }, navbar: {}, menus: {}, auth: { signInPage: '', landing } };
  }
  const stage: Stage = { ...real, spec, brief };
  const was = piecesOfStage(real), will = piecesOfStage(ghost), marks: Record<string, Mark> = {};
  for (const [k] of piecesOfStage(stage)) {
    if (!will.has(k)) marks[k] = 'gone';
    else if (was.get(k) !== will.get(k)) marks[k] = 'ghost';
  }
  return Object.keys(marks).length ? { stage, marks } : null;
}

/* ---------- the brief's mentions and the canvas's pieces ---------- */

const flowOf = (b: Brief, record: string) => (b.lifecycles.some((l) => l.record === record && l.states.length >= 2) ? `${record}Flow` : null);

/** The canvas pieces a mention names: a page (`page:<kebab key>`), a record (its table, and its workflow when it has one), a person (their area, and every screen they use). */
export function piecesOfRef(b: Brief, ref: string): string[] {
  const at = ref.indexOf(':'), kind = ref.slice(0, at), id = ref.slice(at + 1);
  if (kind === 'page') { const s = b.screens.find((x) => kebab(x.key) === id || x.key === id); return s ? [`page:${kebab(s.key)}`] : []; }
  if (kind === 'rec') { const f = flowOf(b, id); return [`table:${modelName(id)}`, ...(f ? [`flow:${f}`] : [])]; }
  if (kind === 'role') return [`area:${id}`, ...b.screens.filter((s) => s.roles.includes(id)).map((s) => `page:${kebab(s.key)}`)];
  return [];
}

/** What in the brief tells a canvas piece: the sentences that are its own (`lines`, their `data-line`), and the mentions that name it (`refs`). */
export function toldBy(b: Brief, key: string): { lines: string[]; refs: string[] } {
  const at = key.indexOf(':'), kind = key.slice(0, at), id = key.slice(at + 1);
  if (kind === 'page') return { lines: [`screen-${kebab(id)}`], refs: [`page:${kebab(id)}`] };
  if (kind === 'table') { const r = b.records.find((x) => modelName(x.key) === id); return { lines: [], refs: r ? [`rec:${r.key}`] : [] }; }
  if (kind === 'area') return { lines: [], refs: [`role:${id}`] };
  if (kind === 'flow' || kind === 'state' || kind === 'move' || kind === 'token') {
    const record = id.split(':')[0].replace(/Flow$/, '');
    return { lines: [`flow-${record}`], refs: [] };
  }
  return { lines: [], refs: [] };
}

/* ---------- the open questions' notes ---------- */

export type Note = { id: string; key: string; label: string; text: string; asking: boolean };

/** What a note says: its question's label, else its first words (`askLabel`). */
const labelOf = (q: { label?: string | null; text: string }) => q.label?.trim() || askLabel(q.text);

/** The piece a question is about, of those the canvas draws (`has`): where its interviewer said (`about`), else the first thing its words name; null for none. */
export function pieceAbout(b: Brief, about: string | null | undefined, text: string, has: (key: string) => boolean): string | null {
  // a question about a person is about their own area: not a screen they share with others
  const of = (ref: string) => piecesOfRef(b, ref).filter((k) => !ref.startsWith('role:') || k.startsWith('area:')).find(has);
  const named = about ? of(about) : undefined;
  if (named) return named;
  const link = linker(briefThings(b));
  for (const ref of refsOf(link(text))) { const k = of(ref); if (k) return k; }
  return null;
}

/**
 * A note for each question the brief holds open (`q-<i>`), and for the one being asked (`q-open`), on the piece it is about: where
 * its interviewer said (`about`), else the first thing its words name that the canvas draws (`has`). A question about nothing drawn
 * has no note: it stays a sentence and a line in the thread.
 */
export function notesOf(b: Brief, open: AskedQuestion | null, has: (key: string) => boolean): Note[] {
  const pieceOf = (about: string | null | undefined, text: string) => pieceAbout(b, about, text, has);
  // the question being asked first (`q-open`), then each the brief holds open but that one (as the flow map's `questionNotes`)
  const sources = [
    ...(open ? [{ id: 'q-open', q: open, asking: true }] : []),
    ...b.openQuestions.flatMap((q, i) => (q.text.trim() === open?.text.trim() ? [] : [{ id: `q-${i}`, q, asking: false }])),
  ];
  return sources.flatMap(({ id, q, asking }) => {
    const key = q.text.trim() ? pieceOf(q.about, q.text) : null;
    return key ? [{ id, key, label: labelOf(q), text: q.text.trim(), asking }] : [];
  });
}
