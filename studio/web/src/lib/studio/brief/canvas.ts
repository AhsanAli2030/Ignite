/**
 * The Brief's canvas (brief-to-build §3.3): the map an app's Brief is planned on while the person answers (the Brief view), and the map the Build view
 * starts from at Approve, until the plan has pages of its own. One picture for both views: the pages with their parts, the Sign in gate and what it keeps,
 * each record with the details of the data model the skeleton compiles to (the Brief's own fields without one) and the demo rows made for the Brief as it
 * is; each piece raw until the Brief says enough about it (`settledOf`); the look made for the Brief as it is (`lookStateOf` ready), which the planned pages
 * wear. A website's is its pages at the brief stage, every one planned (their sections are written in the build).
 */
import { useMemo } from 'react';
import { type AskedQuestion, type Brief, type DesignTokens, type Extras, type MapData, type MapLook, lookFromTokens, mapFromBrief, questionNotes, withDetails } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';
import { demoStateOf, lookStateOf } from '../brief-prep';
import { compileSkeleton } from '../skeleton';
import type { AnyBrief } from './doc-model';
import { askMatch, briefBase } from './map-notes';
import { settledOf } from './settled';

/** The data model an app's skeleton compiles to (compiled here, as Approve will: `compileSkeleton`); none while it does not compile, or the Brief has none. */
export function modelOf(b: Brief): Extras {
  const c = compileSkeleton(b);
  return c?.ok ? { model: { entities: c.entities } } : {};
}
/** The demo rows made for the Brief as it is (`demoStateOf`), by model, as a plan's seed shows them; none before, or for an earlier brief. */
function rowsOf(b: Brief): Extras {
  const seed = b.demo.seed;
  if (!seed || !demoStateOf(b).ready) return {};
  return { seed: { counts: seed.counts, sample: Object.fromEntries(Object.entries(seed.catalog).filter(([, v]) => Array.isArray(v))) as Record<string, Record<string, unknown>[]> } };
}
/** What is made from an app's Brief before Approve, once per revision of it: the data model its skeleton compiles to, the demo rows made for it. */
export const madeOf = (b: Brief): Extras => ({ ...modelOf(b), ...rowsOf(b) });

/**
 * The map of a brief before its notes. A website's at the brief stage: its pages (their sections are written in the build). An app's at the plan stage: each page with
 * its parts, the Sign in gate and what it keeps, each record with its details (`made`: the compiled data model's, else the Brief's own fields) and its demo rows once made.
 */
export const baseOf = (b: AnyBrief, site: boolean, made: Extras): MapData => (site ? briefBase(b, true) : withDetails(mapFromBrief(b as Brief, made)));

/**
 * The map as the interview left it (`baseOf`), with a dashed note for each question it left open (`questionNotes`). An app's keeps its records in their lane, as
 * the plan stage draws them; a website's brief stage has none, so its pages get the room.
 */
export function briefMap(b: AnyBrief, site: boolean, open: AskedQuestion | null, made: Extras): MapData {
  const d = baseOf(b, site, made);
  const q = questionNotes(b, d, open, askMatch(b, site, d));
  return { ...d, notes: q.notes, edges: [...d.edges, ...q.edges], cols: q.cols };
}

export type Canvas = {
  data: MapData;
  /** What is made from the Brief before Approve (`madeOf`): an app's data model and demo rows. */
  made: Extras;
  /** The pieces the Brief says enough about to be drawn planned; the rest are raw. */
  settled: Set<string>;
  /** The look made for the Brief as it is, which the planned pages wear; null while there is none (or it is being made). */
  tokens: DesignTokens | null;
  look: MapLook | null;
  /** A look is being made for the Brief (a `LOOK` job): the one it will wear is on its way. */
  preparing: boolean;
};

/** The canvas of a brief as it is (`open`: the question being asked; `jobs`: the project's, which say whether its look is made or being made). Each part is made again only when what it is made of changes. */
export function useCanvas(b: AnyBrief | undefined, site: boolean, open: AskedQuestion | null, jobs: Job[] | undefined): Canvas | null {
  const made = useMemo(() => (b && !site ? madeOf(b as Brief) : {}), [b, site]);
  const data = useMemo(() => (b ? briefMap(b, site, open, made) : null), [b, site, open, made]);
  const settled = useMemo(() => (!data || !b ? new Set<string>() : site ? new Set([...data.nodes.map((n) => n.id), ...data.records.map((r) => `rec:${r.id}`)]) : settledOf(b as Brief, data)), [data, b, site]);
  const state = useMemo(() => (b && !site ? lookStateOf(b as Brief, jobs) : null), [b, site, jobs]);
  const tokens = state?.kind === 'ready' ? state.tokens : null;
  const look = useMemo(() => (tokens ? lookFromTokens(tokens) ?? null : null), [tokens]);
  return data && { data, made, settled, tokens, look, preparing: state?.kind === 'preparing' };
}
