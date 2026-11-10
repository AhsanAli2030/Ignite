import { type Brief, type MapData, mapFromBrief, mapFromSite, nodeOfRef, questionNotes, type SiteBrief } from 'studio-shared';
import { docModel, type AnyBrief } from './doc-model';
import { linker, refsOf } from './sentences';

/** The screens and the journey of a brief, with no notes yet (and no records: the Brief stage draws none, so the screens get the room). */
export function briefBase(b: AnyBrief, site: boolean): MapData {
  const whole = site ? mapFromSite(b as SiteBrief) : mapFromBrief(b as Brief);
  return { ...whole, records: [], cols: Math.max(1, ...whole.nodes.map((n) => (n.col ?? 0) + 1)) };
}

/**
 * A question's words matched to a screen: the first thing they name (a page, a person, a record, by the linker the document uses) that the
 * map has a node for, as a mention ref; null when they name none. Built once, on its first question.
 */
export function askMatch(b: AnyBrief, site: boolean, d: MapData): (text: string) => string | null {
  let link: ((text: string) => string) | undefined;
  return (text) => {
    link ??= linker(docModel(site ? 'SITE' : 'APP').things(b));
    return refsOf(link(text)).find((ref) => nodeOfRef(d, ref)) ?? null;
  };
}

/**
 * The plan's (or the build's) map with a dashed note for each question the brief left open: the same map stays from the Brief on (spec §11.1), so what the
 * interview left undecided is not lost at approval. Each note hangs in the cell the Brief view gave it when that cell is still free on this map.
 */
export function withOpenQuestions(d: MapData, b: AnyBrief, site: boolean): MapData {
  if (!b.openQuestions.length) return d;
  const base = briefBase(b, site);
  const first = questionNotes(b, base, null, askMatch(b, site, base));
  const q = questionNotes(b, d, null, askMatch(b, site, d), new Map(first.notes.map((n) => [n.id, { lane: n.lane, col: n.col }])));
  return { ...d, notes: [...(d.notes ?? []), ...q.notes], edges: [...d.edges, ...q.edges], cols: q.cols };
}
