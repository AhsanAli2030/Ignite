/**
 * A map drawn for a preview (the answer being pointed at): the real map with what the answer adds or changes, in which **what is real does not move**.
 * The preview's own layout would shift the real pieces (a page more in a website's row centres the row again; a screen more can change a lane's rows),
 * so every piece the real map has keeps its cell, and a piece only the preview has (`free`) takes a free one beside where it would have gone. Pure; the engine
 * lays out the result on the real map's grid (`MapData.held`), moves a `free` piece to the nearest free cell that lies in view, and grows the board only when
 * none does.
 */
import type { MapData, MapEdge, MapNode } from './types';
import { journeyCells } from './notes';

const cell = (lane: number | undefined, col: number | undefined) => `${lane ?? 0}:${col ?? 0}`;

/** The cells the real notes take: each one's own, and the ones its link crosses (the lanes between its screen's and its own, in its row). */
export function noteCells(d: MapData): Set<string> {
  const out = new Set<string>();
  for (const n of d.notes ?? []) {
    if (n.lane === undefined || n.col === undefined) continue;
    out.add(cell(n.lane, n.col));
    const from = d.nodes.find((x) => x.id === n.anchor)?.lane ?? n.lane;
    for (let l = Math.min(from, n.lane) + 1; l < Math.max(from, n.lane); l++) out.add(cell(l, n.col));
  }
  return out;
}

/**
 * `real`: the map as it is drawn now (its notes too). `preview`: the map of the brief with the answer applied (its own layout, no notes yet).
 * Returns `preview`'s pieces on `real`'s cells, and `removed`: the screens the answer takes out, which stay drawn where they are. A lane the answer adds
 * follows the real ones. The notes are not placed here: `questionNotes` does it on this map, with `real`'s notes as `keep`.
 */
export function holdPlaces(real: MapData, preview: MapData): { map: MapData; removed: string[] } {
  const lanes = [...real.lanes, ...preview.lanes.filter(([, key]) => !real.lanes.some(([, k]) => k === key))];
  const laneIn = (i: number | undefined) => (i === undefined ? undefined : lanes.findIndex(([, k]) => k === preview.lanes[i]?.[1]));
  const was = new Map(real.nodes.map((n) => [n.id, n]));
  const taken = new Set<string>([...journeyCells(real), ...noteCells(real), ...real.nodes.filter((n) => !n.gate && n.lane !== undefined).map((n) => cell(n.lane, n.col))]);
  const kids = real.nodes.filter((n) => n.depth === 1);
  let nextSlot = kids.reduce((m, n) => Math.max(m, (n.idx ?? 0) + 1), 0);
  let cols = real.cols;

  const nodes: MapNode[] = preview.nodes.map((n) => {
    const old = was.get(n.id);
    if (old) return { ...n, lane: old.lane, col: old.col, depth: old.depth, idx: old.idx };   // the answer's words, where it already is
    if (n.gate) return n;
    if (n.depth !== undefined) return n.depth === 0 ? n : { ...n, idx: nextSlot++, free: true };   // a website's page: the next slot in its row, if the engine finds none in view
    const lane = laneIn(n.lane) ?? 0, want = n.col ?? 0;
    for (let d = 0; ; d++) {   // nearest free row in its lane, the later one first
      const at = [want + d, want - d].find((c, i) => c >= 0 && (d > 0 || i === 0) && !taken.has(cell(lane, c)));
      if (at !== undefined) { taken.add(cell(lane, at)); cols = Math.max(cols, at + 1); return { ...n, lane, col: at, free: true }; }
    }
  });
  const removed = real.nodes.filter((n) => !preview.nodes.some((x) => x.id === n.id));
  const ids = new Set([...nodes, ...removed].map((n) => n.id));
  const lines = new Set(preview.edges.map((e) => e.id));
  const gone = new Set(removed.map((n) => n.id));
  const edges: MapEdge[] = [...preview.edges, ...real.edges.filter((e) => !lines.has(e.id) && (gone.has(e.a) || gone.has(e.b)) && ids.has(e.a) && ids.has(e.b)).map((e) => ({ ...e, ghost: true }))];
  const gate = real.gate ?? (preview.gate && { ...preview.gate, from: laneIn(preview.gate.from) ?? 0, to: laneIn(preview.gate.to) ?? 0 });
  return {
    map: {
      ...preview, lanes, nodes: [...nodes, ...removed], edges, cols, ...(gate ? { gate } : {}),
      held: { lanes: real.lanes.length, cols: real.cols, kids: kids.length },
    },
    removed: removed.map((n) => n.id),
  };
}
