/**
 * The questions the interview left open, as notes on the flow map (the Brief stage's dashed pieces: interview-v2's `ASKS`). A pure
 * derivation from the brief's `openQuestions` and the question being asked now; the map the screens come from is not touched.
 */
import type { OpenQuestion } from '../brief';
import type { MapData, MapEdge, MapNode, MapNote } from './types';
import { clause, kebab } from './from-brief';

/** The question waiting for an answer: its words, and what the interviewer said of it (its label and what it is about). */
export type AskedQuestion = { text: string; label?: string; about?: string };

/** The longest label the map draws before it cuts one made from the question's own words. */
const LABEL_MAX = 32;

/** What the map says of a question that came without a label: its first clause, cut at a word and ended with "…" when long, plus "?". */
export function askLabel(text: string): string {
  const first = clause(text).replace(/[\s?.!…]+$/, '');
  if (first.length <= LABEL_MAX) return `${first}?`;
  const cut = first.slice(0, LABEL_MAX + 1), space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut.slice(0, LABEL_MAX)).trimEnd()}…?`;
}

/**
 * The node a mention ref (`page:<key>`, `role:<key>`, `rec:<key>`) is about, or null when it names nothing the map has. A page is
 * the node whose id is the key (or its kebab case: an app's ids are; or whose route is the key); a person's is the first screen in
 * their lane; a record's is the screen about it, else the first that shows it. The sign-in gate is never one.
 */
export function nodeOfRef(d: MapData, ref: string | null | undefined): string | null {
  const at = ref ? ref.indexOf(':') : -1;
  if (!ref || at < 0) return null;
  const kind = ref.slice(0, at), key = ref.slice(at + 1), nodes = d.nodes.filter((n) => !n.gate);
  let hit: MapNode | undefined;
  if (kind === 'page') hit = nodes.find((n) => n.id === key || n.id === kebab(key) || n.route === key);
  else if (kind === 'role') {
    const lane = d.lanes.findIndex(([, k]) => k === key);
    hit = lane < 0 ? undefined : nodes.filter((n) => n.lane === lane).reduce<MapNode | undefined>((first, n) => (!first || (n.col ?? 0) < (first.col ?? 0) ? n : first), undefined);
  } else if (kind === 'rec') hit = nodes.find((n) => n.secs.some((s) => s.uses[0] === key)) ?? nodes.find((n) => n.secs.some((s) => s.uses.includes(key)));
  return hit?.id ?? null;
}

/** The cells (`lane:col`) a note would sit on a line in: the journey's runs and the lanes' quiet links, as the engine draws them. */
export function journeyCells(d: MapData): Set<string> {
  const node = new Map(d.nodes.filter((n) => !n.gate).map((n) => [n.id, n]));
  const out = new Set<string>();
  const between = (a: number, b: number, f: (i: number) => void) => { for (let i = Math.min(a, b) + 1; i < Math.max(a, b); i++) f(i); };
  for (const e of d.edges) {
    const a = node.get(e.a), b = node.get(e.b);
    if (!a || !b) continue;
    const [la, ra, lb, rb] = [a.lane ?? 0, a.col ?? 0, b.lane ?? 0, b.col ?? 0];
    if (e.path === 'u') between(ra, rb, (r) => out.add(`${la}:${r}`));   // along a lane, over the rows between two pages
    else if (e.path === 'end-side') {   // down the lane to the row of the page it enters, then across to it
      for (let r = ra + 1; r <= rb; r++) out.add(`${la}:${r}`);
      between(la, lb, (l) => out.add(`${l}:${rb}`));
    } else if (e.path === 'side-start') {   // out of the side, across to the lane, then down into its top
      between(la, lb, (l) => out.add(`${l}:${ra}`));
      for (let r = ra; r < rb; r++) out.add(`${lb}:${r}`);
    }
  }
  return out;
}

/**
 * The notes for `open` (the question waiting for an answer: state `ask`, id `q-open`) and for each of `b.openQuestions` (state `raw`,
 * id `q-<i>`, left out when it is `open`'s own words), with the dashed link from each to the screen it is about (interview-v2's q3c).
 * `cols` is the map's columns, grown when a note needs one. A question that is about nothing the map has (`about`, then `match(text)`,
 * a ref for the words) gets no note: it stays a sentence in the brief.
 *
 * Where a note hangs is searched outward from its screen: its column first, the nearest lane first (a tie goes to the lane below), then the
 * neighbouring columns, nearest first (a tie goes to the later), each in the same lane order; the screen's own lane is not a place (the
 * link would run along the lane's line, under its screens), unless the map has no other. A cell is a place when it is free (no screen, no
 * note, no line of the journey or of a lane, no link) and so is every cell the link to it crosses: the cells of the note's row between
 * the screen's lane and its own (the engine draws the link out of the screen's side, along the gutter beside its lane when the note is in
 * another row, and across the lanes in the note's row). With no place on the board, a new column is made, the nearest to the board first.
 * `keep`: the cells some notes already have (by id; a map drawn for a preview keeps the real map's): such a note takes its cell first, when it is
 * still a place, so what is real does not move.
 */
export function questionNotes(
  b: { openQuestions: OpenQuestion[] }, d: MapData, open?: AskedQuestion | null, match?: (text: string) => string | null,
  keep?: ReadonlyMap<string, { lane?: number; col?: number }>,
): { notes: MapNote[]; edges: MapEdge[]; cols: number } {
  const tree = d.layout === 'tree', node = new Map(d.nodes.map((n) => [n.id, n])), nl = d.lanes.length;
  const taken = new Set([...d.nodes.flatMap((n) => (n.gate || n.lane == null ? [] : [`${n.lane}:${n.col ?? 0}`])), ...(tree ? [] : journeyCells(d))]);
  const openText = open?.text.trim();
  const sources = [
    ...(open ? [{ id: 'q-open', q: open, asking: true }] : []),
    ...b.openQuestions.flatMap((q, i) => (q.text.trim() === openText ? [] : [{ id: `q-${i}`, q, asking: false }])),
  ].sort((x, y) => Number(!keep?.has(x.id)) - Number(!keep?.has(y.id)));   // the notes that have their cell first (a stable sort)
  /** The lanes to try for a screen in `lane`, nearest first, the one below first of two. */
  const lanesFrom = (lane: number) => (nl < 2 ? [lane] : Array.from({ length: nl - 1 }, (_, i) => i + 1).flatMap((far) => [lane + far, lane - far]).filter((l) => l >= 0 && l < nl));
  /** The cells of the note's row that the link crosses: the lanes strictly between the screen's and the note's. */
  const crossing = (from: number, to: number, row: number) => Array.from({ length: Math.max(0, Math.abs(to - from) - 1) }, (_, i) => `${Math.min(from, to) + 1 + i}:${row}`);
  const notes: MapNote[] = [], edges: MapEdge[] = [];
  let cols = d.cols;
  /** The cell for a note about a screen at (`lane`, `col`): see above. */
  const place = (lane: number, col: number, own?: { lane?: number; col?: number }): { lane: number; col: number } => {
    const fits = (l: number, c: number) => ![`${l}:${c}`, ...crossing(lane, l, c)].some((k) => taken.has(k));
    if (own?.lane !== undefined && own.col !== undefined && fits(own.lane, own.col)) return { lane: own.lane, col: own.col };
    const at = (c: number) => { const l = lanesFrom(lane).find((x) => fits(x, c)); return l === undefined ? undefined : { lane: l, col: c }; };
    for (let i = 0; i < cols; i++) for (const c of i ? [col + i, col - i] : [col]) { const hit = c >= 0 && c < cols ? at(c) : undefined; if (hit) return hit; }
    for (let c = cols; ; c++) { const hit = at(c); if (hit) return hit; }   // a new column has room (each note takes a column's neighbours of one lane at most), so this ends
  };
  for (const { id, q, asking } of sources) {
    const text = q.text.trim();
    let ref = q.about?.trim() || null, anchor = nodeOfRef(d, ref);
    if (!anchor && match) anchor = nodeOfRef(d, (ref = match(text)));
    const from = anchor ? node.get(anchor) : undefined;
    if (!text || !anchor || !from) continue;
    const cell = tree ? undefined : place(from.lane ?? 0, from.col ?? 0, keep?.get(id));
    if (cell) {
      [`${cell.lane}:${cell.col}`, ...crossing(from.lane ?? 0, cell.lane, cell.col)].forEach((k) => taken.add(k));
      cols = Math.max(cols, cell.col + 1);
    }
    const label = q.label?.trim() || askLabel(text);
    notes.push({
      id, kind: 'ask', t: [label, label], tip: text, uses: ref?.startsWith('rec:') ? [ref.slice(4)] : [], anchor,
      ...(cell ?? {}), ...(asking ? { asking: true } : {}),
    });
    edges.push({ id: `qe-${id}`, a: anchor, b: `note:${id}`, path: tree ? 'u' : 'note', kind: 'soft' });
  }
  return { notes, edges, cols };
}
