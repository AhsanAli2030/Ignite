import type { MapData } from './types';

/** What would stop the engine laying a map out: empty when the map is sound (the tests' invariant for every fixture). */
export function problems(m: MapData): string[] {
  const out: string[] = [], ids = m.nodes.map((n) => n.id), sec = m.nodes.flatMap((n) => n.secs), when = (ok: boolean, what: string) => { if (!ok) out.push(what); };
  when(new Set(ids).size === ids.length, 'node ids repeat');
  const lanes = m.layout !== 'tree';   // a website's tree has no lanes, columns or rows to be outside of
  for (const n of m.nodes) if (lanes && !n.gate) when(n.lane! >= 0 && n.lane! < m.lanes.length && n.col! >= 0 && n.col! < m.cols, `${n.id} is outside the grid`);
  const notes = m.notes ?? [], end = (x: string) => ids.includes(x) || (x.startsWith('note:') && notes.some((n) => `note:${n.id}` === x));
  for (const e of m.edges) when(end(e.a) && end(e.b), `edge ${e.id} has a missing end`);
  when(new Set(m.edges.map((e) => e.id)).size === m.edges.length, 'edge ids repeat');
  for (const v of m.verbs) when(m.edges.some((e) => e.id === v.edge), `verb ${v.id} has no edge`);
  if (lanes) when(new Set(m.records.map((r) => r.col)).size === m.records.length, 'two records share a row');
  if (lanes) for (const r of m.records) when(r.col < m.cols, `record ${r.id} is past the last row`);
  for (const s of sec) for (const u of s.uses) when(m.records.some((r) => r.id === u), `section ${s.id} uses a missing record ${u}`);
  when(new Set(notes.map((n) => n.id)).size === notes.length, 'note ids repeat');
  const cells = new Map(m.nodes.filter((n) => !n.gate && n.lane != null).map((n) => [`${n.lane}:${n.col}`, 'a screen']));
  for (const n of notes) {
    when(ids.includes(n.anchor), `note ${n.id} has no anchor`);
    if (n.kind !== 'ask' || n.lane == null || n.col == null) continue;   // a website's tree has no cells
    when(n.lane >= 0 && n.lane < m.lanes.length && n.col >= 0 && n.col < m.cols, `note ${n.id} is outside the grid`);
    const at = `${n.lane}:${n.col}`;
    when(!cells.has(at), `note ${n.id} sits on ${cells.get(at)}`);
    cells.set(at, `note ${n.id}`);
  }
  if (m.gate) when(m.gate.from >= 0 && m.gate.to < m.lanes.length && m.nodes.some((n) => n.id === m.gate!.id && n.gate), 'the gate is not in the map');
  for (const n of m.nodes) if (n.areas) for (const s of n.secs) when(n.areas.includes(s.id), `${n.id} has no area for ${s.id}`);
  return out;
}
