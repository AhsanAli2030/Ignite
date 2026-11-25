/**
 * The data model as a diagram, without React: which tables and links are drawn for a spec, how big each table is
 * before it is measured, and where ELK puts them. The canvas's world (lib/studio/theater/world.ts) lays its data
 * model out with it.
 */
import ELK from 'elkjs/lib/elk.bundled.js';
import { entityTable, needsNotifications, type ErdRelation, type ErdTable, type RawEntity } from 'studio-shared';
import type { SpecState } from '@/lib/studio/spec-state';

export const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
/** Kiln's sans (app/fonts.css), for the canvas's measures: a table's title and, in Simple, its fields in words. */
export const SANS = '"Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif';
/** A table card on the canvas: its head (a 28 px title, a 15 px line under it), then a row per column (one-canvas design §3.2). */
export const ROW = 30;
export const HEAD = 88;
/** The rows' own padding, above the first and below the last. */
const BODY = 16;

/** `words`: Simple, the fields in words (no id, no types); `all`: Technical, every column and its type; `keys`: the keys only. */
export type Detail = 'keys' | 'all' | 'words';
export type ErdItem = { table: ErdTable; entity?: RawEntity; ghost: boolean };
export type ErdDoc = { tables: ErdItem[]; relations: ErdRelation[] };
export type Pt = { x: number; y: number };

let ctx: CanvasRenderingContext2D | null = null;
export function textWidth(text: string, font: string) {
  if (typeof document === 'undefined') return text.length * 7.5;
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx!.font = font;
  return ctx!.measureText(text).width;
}

/** The columns a table shows: its fields in words (no id, nothing the system keeps), its keys (and unique columns) only, or all of them; an enum always lists its values. */
export const shownColumns = (t: ErdTable, detail: Detail, ghost = false) =>
  ghost || detail === 'all' || t.kind === 'enum' ? t.columns
    : detail === 'words' ? t.columns.filter((c) => !c.pk && !c.system)
    : t.columns.filter((c) => c.pk || c.fk || (!c.system && c.unique));

/** A column as a person reads it (Simple): `ownerId` is "Owner", `dateOfBirth` "Date of birth", an enum's `FRONT_DESK` "Front desk". */
export function columnWords(name: string): string {
  const bare = /[a-z]Id$/.test(name) ? name.slice(0, -2) : name;
  const spaced = /^[A-Z0-9_]+$/.test(bare) ? bare.toLowerCase().replace(/_+/g, ' ') : bare.replace(/_+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.replace(/^./, (c) => c.toUpperCase());
}

/** A table's size before it is drawn, so the layout and the camera know it in advance. */
export function tableSize(t: ErdTable, detail: Detail, ghost = false) {
  const cols = shownColumns(t, detail, ghost);
  const widest = cols.reduce((m, c) => Math.max(m, detail === 'words' ? textWidth(columnWords(c.name), `400 15px ${SANS}`) + 48 : textWidth(c.name, `13px ${MONO}`) + textWidth(c.type, `12px ${MONO}`) + 88), 0);
  // the title's measure, with room for a face that has not loaded yet and for the lock a built-in table carries
  const width = Math.ceil(Math.min(460, Math.max(240, textWidth(t.label, `700 28px ${SANS}`) * 1.08 + 56 + (t.layer === 'base' ? 28 : 0), widest)));
  return { width, height: HEAD + BODY + ROW * Math.max(1, cols.length) };
}

/**
 * The diagram of a spec: the built-in tables (sign-in, roles; Notification only when the app sends notifications),
 * then the committed entities in commit order, and the links between tables that are both drawn.
 */
export function erdDoc(state: SpecState, { showBase }: { showBase: boolean }): ErdDoc {
  const subjects = new Set([...Object.values(state.workflows), ...state.plan.machines].filter((w) => w.kind === 'stateMachine').map((w) => w.subject));
  const tables: ErdItem[] = [];
  const relations: ErdRelation[] = [];
  // while the Spec runs, the built-in tables join once the data model is settled (they'd be the only thing on an
  // empty canvas otherwise); a finished spec shows them at once (they stay once joined)
  if (showBase && (!state.live || state.schemaSettled)) {
    const notifies = needsNotifications({ entities: Object.values(state.entities), workflows: Object.values(state.workflows), ui: [state.screens, state.ui], chat: state.chat });
    for (const t of state.base.tables) if (notifies || t.id !== 'Notification') tables.push({ table: t, ghost: false });
    relations.push(...state.base.relations.filter((r) => notifies || r.from !== 'Notification'));
  }
  for (const m of state.order) {
    const e = state.entities[m];
    if (!e) continue;
    const { table, relations: r } = entityTable(e, subjects.has(e.model));
    tables.push({ table, entity: e, ghost: false });
    relations.push(...r);
  }
  // a table appears when it exists: links to a table not drawn (yet) wait for it
  const ids = new Set(tables.map((t) => t.table.id));
  return { tables, relations: relations.filter((r) => ids.has(r.from) && ids.has(r.to) && r.from !== r.to) };
}

/**
 * ELK's options for the data model: layered left to right, orthogonal links, the model's own order kept. Tables one over another are as far apart as page cards
 * are (theater/world.ts `PAGE_GAP_Y`): the character stands whole on a table's edge, clear of the table above.
 */
export const ERD_LAYOUT = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '84',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '70',
} as const;

let elk: InstanceType<typeof ELK> | null = null;

/**
 * Where each table goes (top-left corners), and the size of the whole diagram. `sizeOf`: each table's box, when it is not its own size (the Build's world
 * keeps room under a table for its demo rows, theater/world.ts).
 */
export async function layoutErd(doc: ErdDoc, detail: Detail, sizeOf: (t: ErdItem) => { width: number; height: number } = (t) => tableSize(t.table, detail, t.ghost)): Promise<{ positions: Record<string, Pt>; width: number; height: number }> {
  elk ??= new ELK();
  const graph = {
    id: 'root',
    layoutOptions: ERD_LAYOUT,
    children: doc.tables.map((t) => ({ id: t.table.id, ...sizeOf(t) })),
    edges: doc.relations.map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
  };
  const out = (await elk.layout(graph as never)) as unknown as { width?: number; height?: number; children?: { id: string; x?: number; y?: number }[] };
  return {
    positions: Object.fromEntries((out.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])),
    width: out.width ?? 0,
    height: out.height ?? 0,
  };
}
