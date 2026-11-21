/**
 * The data model as a diagram, without React: which tables and links are drawn for a spec, how big each table is
 * before it is measured, and where ELK puts them. Shared by the Spec page's ERD (`erd-live.tsx`) and the Build
 * theater's world, so both draw the same tables in the same places.
 */
import ELK from 'elkjs/lib/elk.bundled.js';
import { entityTable, needsNotifications, type ErdRelation, type ErdTable, type RawEntity } from 'studio-shared';
import type { SpecState } from '@/lib/studio/spec-state';

export const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
export const ROW = 22;
export const HEAD = 38;

export type Detail = 'keys' | 'all';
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

/** The columns a table shows: its keys (and unique columns) only, or all of them; an enum always lists its values. */
export const shownColumns = (t: ErdTable, detail: Detail, ghost = false) =>
  ghost || detail === 'all' || t.kind === 'enum' ? t.columns : t.columns.filter((c) => c.pk || c.fk || (!c.system && c.unique));

/** A table's size before it is drawn, so the layout and the camera know it in advance. */
export function tableSize(t: ErdTable, detail: Detail, ghost = false) {
  const cols = shownColumns(t, detail, ghost);
  const widest = cols.reduce((m, c) => Math.max(m, textWidth(c.name, `12px ${MONO}`) + textWidth(c.type, `11px ${MONO}`)), 0);
  const width = Math.ceil(Math.min(400, Math.max(190, textWidth(t.label, `600 13px ${MONO}`) + 70, widest + 64)));
  return { width, height: HEAD + 8 + ROW * Math.max(1, cols.length) };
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

/** ELK's options for the data model: layered left to right, orthogonal links, the model's own order kept. */
export const ERD_LAYOUT = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '44',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '70',
} as const;

let elk: InstanceType<typeof ELK> | null = null;

/** Where each table goes (top-left corners), and the size of the whole diagram. */
export async function layoutErd(doc: ErdDoc, detail: Detail): Promise<{ positions: Record<string, Pt>; width: number; height: number }> {
  elk ??= new ELK();
  const graph = {
    id: 'root',
    layoutOptions: ERD_LAYOUT,
    children: doc.tables.map((t) => ({ id: t.table.id, ...tableSize(t.table, detail, t.ghost) })),
    edges: doc.relations.map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
  };
  const out = (await elk.layout(graph as never)) as unknown as { width?: number; height?: number; children?: { id: string; x?: number; y?: number }[] };
  return {
    positions: Object.fromEntries((out.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])),
    width: out.width ?? 0,
    height: out.height ?? 0,
  };
}
