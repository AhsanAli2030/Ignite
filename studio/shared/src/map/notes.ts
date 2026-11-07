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

/** A ref's shape (`page:today`, `role:frontDesk`, `rec:appointment`): what names a thing the map may or may not have. */
const REF = /^(page|role|rec):\S+$/;

/**
 * What the interviewer said of its question (the `ask` tool's `label` and `about`), as the API keeps it and the page reads it: a label
 * trimmed and cut at 60 characters, and an `about` only when it has a ref's shape. Both '' when they are not words.
 */
export function cleanAsk(e: { label?: unknown; about?: unknown }): { label: string; about: string } {
  const label = typeof e.label === 'string' ? e.label.trim().slice(0, 60).trimEnd() : '';
  const about = typeof e.about === 'string' && REF.test(e.about.trim()) ? e.about.trim() : '';
  return { label, about };
}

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
function crossed(d: MapData): Set<string> {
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
 * id `q-<i>`, left out when it is `open`'s own words), with the soft edge from each to the screen it is about. Each hangs where the
 * artifact hangs its pending piece: the anchor's column, in the nearest free lane (a tie goes below), else the anchor's lane to the
 * right. `cols` is the map's columns, grown when a note needs one. A question that is about nothing the map has (`about`, then
 * `match(text)`, a ref for the words) gets no note: it stays a sentence in the brief.
 */
export function questionNotes(
  b: { openQuestions: OpenQuestion[] }, d: MapData, open?: AskedQuestion | null, match?: (text: string) => string | null,
): { notes: MapNote[]; edges: MapEdge[]; cols: number } {
  const tree = d.layout === 'tree', node = new Map(d.nodes.map((n) => [n.id, n]));
  const taken = new Set([...d.nodes.flatMap((n) => (n.gate || n.lane == null ? [] : [`${n.lane}:${n.col ?? 0}`])), ...(tree ? [] : crossed(d))]);
  const openText = open?.text.trim();
  const sources = [
    ...(open ? [{ id: 'q-open', q: open, asking: true }] : []),
    ...b.openQuestions.flatMap((q, i) => (q.text.trim() === openText ? [] : [{ id: `q-${i}`, q, asking: false }])),
  ];
  const notes: MapNote[] = [], edges: MapEdge[] = [];
  let cols = d.cols;
  for (const { id, q, asking } of sources) {
    const text = q.text.trim();
    let ref = q.about?.trim() || null, anchor = nodeOfRef(d, ref);
    if (!anchor && match) anchor = nodeOfRef(d, (ref = match(text)));
    const from = anchor ? node.get(anchor) : undefined;
    if (!text || !anchor || !from) continue;
    let cell: { lane: number; col: number } | undefined;
    if (!tree) {
      const lane = from.lane ?? 0, col = from.col ?? 0, free = (l: number, c: number) => !taken.has(`${l}:${c}`);
      let at: { lane: number; col: number } | undefined;
      for (let far = 1; far < d.lanes.length && !at; far++) {
        for (const l of [lane + far, lane - far]) if (!at && l >= 0 && l < d.lanes.length && free(l, col)) at = { lane: l, col };   // a tie goes to the lane below
      }
      for (let c = col + 1; !at; c++) if (free(lane, c)) at = { lane, col: c };
      cell = at;
      taken.add(`${cell.lane}:${cell.col}`);
      cols = Math.max(cols, cell.col + 1);
    }
    const label = q.label?.trim() || askLabel(text);
    notes.push({
      id, kind: 'ask', t: [label, label], tip: text, uses: ref?.startsWith('rec:') ? [ref.slice(4)] : [], anchor,
      ...(cell ?? {}), ...(asking ? { asking: true } : {}),
    });
    edges.push({ id: `qe-${id}`, a: anchor, b: `note:${id}`, path: !cell || cell.lane === from.lane ? 'u' : 'note', kind: 'soft' });
  }
  return { notes, edges, cols };
}
