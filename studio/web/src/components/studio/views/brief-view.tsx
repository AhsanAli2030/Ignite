'use client';

/**
 * The Brief view (interview-v2.html): the brief written in place beside the flow map, in one split (key `brief`) whose panes
 * widen or fold into rails; on phones one at a time (Brief · Map). An app's map is the plan's canvas, planned while the person answers
 * (brief-to-build §3.3): drawn at the engine's `plan` stage from the Brief as it is, each page with its parts, the Sign in gate and what it
 * keeps with its details, each piece raw until the Brief says enough about it (`settledOf`); the look and the demo rows made for the Brief
 * as it is go on it. A website's stays at the `brief` stage (its pages; their sections are written in the build). What a change touched
 * heats up: a piece on the map fires and cools, a sentence Studio wrote is tinted. The two are linked both ways (interview-v2-screen.js `light`,
 * `lightRef`, `hold`): a sentence or a mention lights what it names on the map, a screen lights the sentences that name it, and a
 * click on a screen opens its first sentence and keeps both lit until a click elsewhere or Esc.
 *
 * The page's character (any of them) plays through a turn (interview-v3 §5, thread/play.ts): it catches the answer, plays with a spark for each thought while
 * Studio thinks, throws one at each piece Studio writes (`turn.made`: the piece takes its heat edge as the spark lands), goes home when Studio starts the
 * next question, and lets its sparks go when the question comes. With a question open it is at home, on the composer, and looks at the piece an answer is
 * about while that answer is pointed at. It never hops onto a piece Studio wrote.
 *
 * Pointing at an answer of the open question (or focusing it) previews it (interview-v2's `syncPreview`): the brief with the answer's stored patches applied
 * (`iv.ghost`) is drawn as the map, what it adds, changes or takes out in the state `ghost` (dashed), and as dashed sentences in the document whenever the
 * document is in view: the map can only show what it draws (the pages, the journey and what it keeps), the sentences say the rest. What is real keeps its place
 * (`holdPlaces`, and a record its row).
 * Heat and motion read the real brief only: a preview never fires a screen and never animates; the character only looks.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type AskKind, type AskedQuestion, type Brief, type Extras, type MapData, type MapLook, type MapNode, type MapRecord, type PieceState, holdPlaces, lookFromTokens, mapFromBrief, nodeOfRef, questionNotes, withDetails } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Split } from '@/components/kiln/split';
import { BriefDoc, refsIn } from '@/components/studio/brief/brief-doc';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useInterview, type Line, type Made } from '@/components/studio/thread/interview';
import { catchAt, fling } from '@/components/studio/thread/fling';
import { createPlay, midOf, throwSpark, type Play } from '@/components/studio/thread/play';
import { clipOf, scrollersOf } from '@/creature/place';
import { LIVE_HIT, cinderNow, type CinderApi } from '@/hooks/use-cinder';
import { readCharacter } from '@/lib/studio/character';
import { hush, say } from '@/components/studio/cinder-says';
import { followWork, holdWork, workDone, workOver } from '@/components/studio/workspace/follow-work';
import { FollowSwitch } from '@/components/studio/workspace/follow-switch';
import { useSplits } from '@/hooks/use-split';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { keys, useBrief, useJobs, useSiteBrief } from '@/lib/studio/api';
import { demoStateOf, lookStateOf } from '@/lib/studio/brief-prep';
import { docModel, type AnyBrief } from '@/lib/studio/brief/doc-model';
import { askMatch, briefBase } from '@/lib/studio/brief/map-notes';
import { settledOf } from '@/lib/studio/brief/settled';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { useRead } from '@/lib/studio/reads';
import { readOnly, type View } from '@/lib/studio/views';
import '@/components/studio/thread/play.css';
import '@/components/studio/thread/play-bisque.css';
import '@/components/studio/thread/fling.css';
import './brief-view.css';

const SPLIT_AT = 820;   // a narrower panel (a ~1100px window) opens with the map folded, the first time
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = (el: Element | null | undefined): el is Element => !!el && el.getClientRects().length > 0;
const narrow = () => matchMedia('(max-width: 760px)').matches;   // frame.css: the conversation and the panel are tabs
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Something the person can see: drawn, and inside what clips it. */
const inView = (el: Element | null | undefined): el is Element => {
  if (!shown(el)) return false;
  const r = el.getBoundingClientRect(), c = clipOf(scrollersOf(el));
  return r.right > c.l + 4 && r.left < c.r - 4 && r.bottom > c.t + 4 && r.top < c.b - 4;
};
/** Where a spark lands on `el`: its middle, kept inside what clips it (a piece scrolled out of its pane is pointed at from the pane's edge). */
const spotOf = (el: Element): [number, number] => {
  const [x, y] = midOf(el), c = clipOf(scrollersOf(el));
  return [Math.min(Math.max(x, c.l), c.r), Math.min(Math.max(y, c.t), c.b)];
};
/** How long a turn usually takes at most: past it Cinder says so. */
const SLOW_MS = 25_000;
/** A burst of pieces is thrown at this far apart. */
const THROW_MS = 350;
/** What Cinder says of the pieces an answer touched on the map: how many are new, else how many changed. */
const wrote = (n: number, fresh: number, site: boolean) => {
  const thing = site ? 'page' : 'screen';
  return fresh ? (fresh === 1 ? `New ${thing}` : `${fresh} new ${thing}s`) : n === 1 ? 'Updated' : `${n} updated`;
};
/** Home is the composer, or the folded conversation's rail: called again while home is out of sight, Cinder would show where it was. */
const atHome = (c: CinderApi) => !!c.state().perch?.matches('.k-composer, .k-rail__foot');
/** What Cinder keeps clear of on the map, besides the perch itself: screens, records, notes, lane names and verbs. */
const MAP_TEXT = '.s-fm-node, .s-fm-rec, .s-fm-ask, .s-fm-rule, .s-fm-badge, .s-fm-lane__name, .s-fm-verb';
/** How to answer, said once ever by the character at the first question: true of the control on screen. A question for the person's own words needs no telling. */
const HOW: Record<AskKind, string | null> = {
  choice: 'Pick one, or write your own', confirm: 'Pick one, or write your own', multi: 'Tick any, or write your own',
  scale: 'Set it, or write your own', number: 'Set it, or write your own', words: null,
};

/**
 * Whether Cinder can wait on `el`'s top edge (interview-v2's waitBy): `el` is wholly inside the visible map (`pane`), and somewhere along its
 * edge a body's room above it, inside the map too, covers none of what the map says. Cinder finds the clearest place along an edge it sees; but
 * for a perch it cannot see it steps on the nearest other, and a crowded edge leaves it over the words, so the page asks first. The sizes are
 * Cinder's own (`covered` in kiln's bundle: 22 by 18 sprite pixels, at its scale of 2). Whole screens and notes stand for their text.
 */
function perchFree(el: Element, pane: Element): boolean {
  const r = el.getBoundingClientRect(), p = pane.getBoundingClientRect(), s = 2;
  if (!r.width || r.left < p.left || r.right > p.right || r.top < p.top || r.bottom > p.bottom) return false;
  const others = [...pane.querySelectorAll(MAP_TEXT)].filter((o) => o !== el).map((o) => o.getBoundingClientRect()), m = Math.min(8 * s, r.width / 2);
  for (let x = r.left + m; x <= r.right - m + 0.5; x += 6) {
    const l = x - 11 * s, rr = x + 11 * s, t = r.top - 18 * s + 2, b = r.top - 2;
    if (l < p.left || rr > p.right || t < p.top) continue;
    if (!others.some((q) => Math.min(rr, q.right) - Math.max(l, q.left) > 0 && Math.min(b, q.bottom) - Math.max(t, q.top) > 0)) return true;
  }
  return false;
}

/** What a piece is, without where it sits: a screen (or a record) moved by another one is not touched. */
const what = (n: MapNode) => JSON.stringify({ ...n, lane: undefined, col: undefined });
const whatRec = (r: MapRecord) => JSON.stringify({ ...r, col: undefined });
/** Every piece of a map by its key (a page by its id, a record as `rec:<id>`, as the engine knows them), as `what` says it. */
const piecesOf = (d: MapData) => new Map([...d.nodes.map((n): [string, string] => [n.id, what(n)]), ...d.records.map((r): [string, string] => [`rec:${r.id}`, whatRec(r)])]);
/** The piece of the map a mention ref lands on: a record where the map draws what it keeps, else the screen it names (`nodeOfRef`). */
const pieceAt = (d: MapData, ref: string | null | undefined) => (ref?.startsWith('rec:') && d.records.some((r) => `rec:${r.id}` === ref) ? ref : nodeOfRef(d, ref));

/** The data model an app's skeleton compiles to (compiled here, as Approve will: `compileSkeleton`); none while it does not compile, or the Brief has none. */
function modelOf(b: Brief): Extras {
  const c = compileSkeleton(b);
  return c?.ok ? { model: { entities: c.entities } } : {};
}
/** The demo rows made for the Brief as it is (`demoStateOf`), by model, as a plan's seed shows them; none before, or for an earlier brief. */
function rowsOf(b: Brief): Extras {
  const seed = b.demo.seed;
  if (!seed || !demoStateOf(b).ready) return {};
  return { seed: { counts: seed.counts, sample: Object.fromEntries(Object.entries(seed.catalog).filter(([, v]) => Array.isArray(v))) as Record<string, Record<string, unknown>[]> } };
}
/**
 * The map of a brief before its notes. A website's at the brief stage: its pages (their sections are written in the build). An app's at the plan stage: each page with
 * its parts, the Sign in gate and what it keeps, each record with its details (`made`: the compiled data model's, else the Brief's own fields) and its demo rows once made.
 */
const baseOf = (b: AnyBrief, site: boolean, made: Extras): MapData => (site ? briefBase(b, true) : withDetails(mapFromBrief(b as Brief, made)));

/**
 * The questions left, as the artifact says it (`setLeft`): "About 3 more questions", then "One more question". The element stays in the
 * head (a live region has to be there before its words change), empty when there is no count; a new number changes the text in place
 * and fades in over 200ms, so nothing moves.
 */
function Left({ n }: { n: number | null }) {
  const el = useRef<HTMLSpanElement>(null);
  const was = useRef<number | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = n;
    if (before === null || before < 1 || n === null || n < 1 || before === n || !el.current) return;   // words that were not there are not "changed"
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.current.animate(still ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' });
  }, [n]);
  return (
    <span ref={el} className="k-briefpanel__meta" aria-live="polite">
      {n !== null && n >= 1 && (n > 1 ? <>About <span className="k-num">{n}</span> more questions</> : 'One more question')}
    </span>
  );
}

/**
 * The map as the interview left it (`baseOf`), with a dashed note for each question it left open (`questionNotes`). An app's keeps its records in their lane, as
 * the plan stage draws them; a website's brief stage has none, so its pages get the room.
 */
function briefMap(b: AnyBrief, site: boolean, open: AskedQuestion | null, made: Extras): MapData {
  const d = baseOf(b, site, made);
  const q = questionNotes(b, d, open, askMatch(b, site, d));
  return { ...d, notes: q.notes, edges: [...d.edges, ...q.edges], cols: q.cols };
}

/**
 * The map of the brief with a previewed answer applied (`b`), in which what is real does not move (`holdPlaces`): the screens it adds take free cells, the notes
 * keep theirs, a record keeps its row and one the answer adds takes the first row free. `removed`: the screens (and records, as `rec:<id>`) the answer takes out,
 * which stay where they are.
 */
function previewMap(real: MapData, b: AnyBrief, site: boolean, open: AskedQuestion | null, made: Extras): { map: MapData; removed: string[] } {
  const { map: held, removed } = holdPlaces(real, baseOf(b, site, made));
  const at = new Map(real.records.map((r) => [r.id, r.col])), taken = new Set(at.values());
  let row = 0;
  const free = () => { while (taken.has(row)) row++; taken.add(row); return row; };
  const gone = real.records.filter((r) => !held.records.some((x) => x.id === r.id));
  const map = { ...held, records: [...held.records.map((r) => ({ ...r, col: at.get(r.id) ?? free() })), ...gone] };
  const q = questionNotes(b, map, open, askMatch(b, site, map), new Map((real.notes ?? []).map((n) => [n.id, { lane: n.lane, col: n.col }])));
  // the question being asked is the one being answered: a screen the answer adds does not give it a note it did not have
  const asking = (id: string) => id !== 'q-open' || !!real.notes?.some((n) => n.id === 'q-open');
  return { map: { ...map, notes: q.notes.filter((n) => asking(n.id)), edges: [...map.edges, ...q.edges.filter((e) => asking(e.b.slice(5)))], cols: q.cols }, removed: [...removed, ...gone.map((r) => `rec:${r.id}`)] };
}

/** What mentions name, as the map's keys: a page's screen, a record (the screens that show it), a person's screens. */
function keysOf(refs: string[], d: MapData): string[] {
  return [...new Set(refs.flatMap((ref) => {
    const at = ref.indexOf(':'), kind = ref.slice(0, at), key = ref.slice(at + 1);
    if (kind === 'page') return d.nodes.some((n) => n.id === key) ? [`node:${key}`] : [];
    if (kind === 'rec') return [`rec:${key}`];
    if (kind !== 'role') return [];
    const lane = d.lanes.findIndex(([, k]) => k === key);
    return d.nodes.filter((n) => lane >= 0 && n.lane === lane).map((n) => `node:${n.id}`);
  }))];
}

/**
 * The sentences of a piece of the map (`node:<id>` or `rec:<key>`): a screen's (a page's) own and every one that names its page, a record's every one that names it
 * (the mentions too, as the artifact lights them).
 */
function sentencesOf(key: string, site: boolean): Element[] {
  const doc = document.querySelector('.s-brief-doc');
  if (!doc || !/^(node|rec):/.test(key)) return [];
  const node = key.startsWith('node:'), id = key.slice(key.indexOf(':') + 1), ref = node ? `page:${id}` : key, own = node ? `${site ? 'page' : 'screen'}-${id}` : null;
  const pieces = [...doc.querySelectorAll<HTMLElement>('.k-briefpiece')].filter((p) => p.dataset.line === own || refsIn(p).includes(ref));
  return [...pieces.map((p) => p.querySelector('.k-briefpiece__text')!), ...doc.querySelectorAll(`.k-mention[data-ref="${CSS.escape(ref)}"]`)];
}

/** The screen a question is about: where its interviewer said (`about`), else the first thing its words name that has a node. */
function nodeAbout(q: Line | null, b: AnyBrief, d: MapData, site: boolean): string | null {
  return q ? nodeOfRef(d, q.about) ?? nodeOfRef(d, askMatch(b, site, d)(q.text)) : null;
}

/** The groups of the brief's sentences a piece Studio wrote lands in, by the first word of its path. */
const GROUP_OF: Record<string, string[]> = {
  screens: ['screens'], reports: ['screens'], pages: ['pages'], roles: ['people'], records: ['people'], rules: ['how'], lifecycles: ['how'], openQuestions: ['how'],
  notifications: ['messages'], design: ['look'], app: ['people'], site: ['visitors'], contact: ['contact'], images: ['look'],
};

/** Where in the brief a piece Studio wrote is told: the sentence that names what it is about, else the last sentence of its group. */
function briefPlace(m: Made, site: boolean): Element | null {
  const doc = document.querySelector('.s-brief-doc');
  if (!doc) return null;
  const at = m.about?.indexOf(':') ?? -1;
  const named = at > 0 && m.about!.startsWith('page:') ? sentencesOf(`node:${m.about!.slice(at + 1)}`, site)[0] : m.about ? doc.querySelector(`.k-mention[data-ref="${CSS.escape(m.about)}"]`) : null;
  if (named) return named;
  for (const g of GROUP_OF[m.path.split('.')[0]] ?? []) {
    const ps = doc.querySelectorAll(`[data-group="${g}"] .k-briefpiece`);
    if (ps.length) return ps[ps.length - 1];
  }
  return null;
}

/**
 * The sentence of the brief that tells a piece Studio wrote, to show it to someone who asked for it: what names it (`briefPlace`), else, for a piece with no name of
 * its own in the brief (a rule, a notice, a report, a journey), the sentence of its group that holds its words; else where `briefPlace` would land a spark.
 */
function toldAt(m: Made, site: boolean): Element | null {
  const doc = document.querySelector('.s-brief-doc');
  if (!doc) return null;
  const words = m.name.trim().replace(/[.?!]+$/, '').toLowerCase();
  if (!m.about && words) {
    for (const g of GROUP_OF[m.path.split('.')[0]] ?? []) {
      const hit = [...doc.querySelectorAll(`[data-group="${g}"] .k-briefpiece`)].find((p) => p.textContent?.toLowerCase().includes(words));
      if (hit) return hit;
    }
  }
  return briefPlace(m, site);
}

/** The live dot of what hides a pane: its rail, its tab in the panel's head, or the frame's tab on a phone. Where none shows a dot (it comes with the heat), the tab itself. */
function dotOf(pane: 'Brief' | 'Map'): Element | null {
  const root = document.querySelector('.s-brief-panel');
  const bar = [...(root?.querySelectorAll('.s-brief-seg .k-seg__item') ?? [])].find((b) => b.textContent?.trim() === pane);
  for (const it of [root?.querySelector(`.k-rail[aria-label="${pane}"]`), bar, document.querySelector('.s-tabs .k-seg__item:not([aria-pressed="true"])')]) {
    const dot = it?.querySelector('.k-live') ?? it?.querySelector('.k-rail__icon') ?? it;
    if (shown(dot)) return dot;
  }
  return null;
}

export default function BriefView({ slug }: { slug: string; view: View }) {
  const { project: p, cinder } = useWorkspace();
  const site = p?.kind === 'SITE';   // a website's brief is written the same way, over its own sentences and its pages
  const iv = useInterview();
  const appView = useBrief(slug, undefined, p?.kind === 'APP'), siteView = useSiteBrief(slug, undefined, site);   // one endpoint: the server answers with the brief the project has
  const { data: view } = site ? siteView : appView;
  const read = useRead(site ? siteView : appView);
  const splits = useSplits();
  const brief: AnyBrief | undefined = p ? iv.live ?? view?.data : undefined;   // until the project says which it is, there is no brief to draw
  const { said: qText, label: qLabel, about: qAbout } = iv.open ?? { said: '', label: '', about: '' };   // the question waiting for an answer: by its words, so a new Line of the same one redraws nothing
  const asked = useMemo(() => (qText ? { text: qText, label: qLabel, about: qAbout } : null), [qText, qLabel, qAbout]);
  // what is made from an app's Brief before Approve, once per revision of it: the data model its skeleton compiles to, the demo rows made for it
  const made = useMemo(() => (brief && !site ? { ...modelOf(brief as Brief), ...rowsOf(brief as Brief) } : {}), [brief, site]);
  const data = useMemo(() => (brief ? briefMap(brief, site, asked, made) : null), [brief, site, asked, made]);
  // the answer being pointed at: the brief with its patches applied (none that apply, or none that change anything, is no preview)
  const ghostBrief = useMemo(() => {
    if (!brief || !iv.ghost) return null;
    const apply = docModel(site ? 'SITE' : 'APP').apply;
    try { return iv.ghost.reduce(apply, brief); } catch { return null; }
  }, [brief, iv.ghost, site]);
  // a preview draws its own data model when it compiles (else the real one), and the real demo rows: what it does not change is not marked
  const ghostMade = useMemo(() => (ghostBrief && !site ? { ...made, ...modelOf(ghostBrief as Brief) } : made), [ghostBrief, made, site]);
  const [hotIds, setHotIds] = useState<ReadonlySet<string>>(new Set());   // the pieces being made or cooling (what `heat` holds, for a render to read)
  const hot = hotIds.size > 0;
  const ghost = useMemo(() => (ghostBrief && data ? previewMap(data, ghostBrief, site, asked, ghostMade) : null), [ghostBrief, data, site, asked, ghostMade]);
  const heat = useRef(new Map<string, number>());   // a piece being made, and the round that fired it last
  // what the Brief says enough about to be planned; the rest is raw (a website's brief stage draws every page planned, as it always has)
  const settled = useMemo(() => (!data || !brief ? new Set<string>() : site ? new Set(piecesOf(data).keys()) : settledOf(brief as Brief, data)), [data, brief, site]);
  /** The map as it is drawn: the preview's when it differs from the real one; and the pieces it adds, changes or takes out, and the lines it adds. */
  const [shownMap, ghostIds] = useMemo(() => {
    if (!data || !ghost || JSON.stringify({ ...ghost.map, held: undefined }) === JSON.stringify(data)) return [data, null] as const;
    const was = piecesOf(data), lines = new Set(data.edges.map((e) => e.id));
    // a piece that is still firing keeps its heat: a preview never overrides it
    const marked = [...piecesOf(ghost.map)].filter(([id, w]) => (was.get(id) !== w || ghost.removed.includes(id)) && !hotIds.has(id)).map(([id]) => id);
    return [{ ...ghost.map, edges: ghost.map.edges.map((e) => (lines.has(e.id) ? e : { ...e, ghost: true })) }, new Set(marked)] as const;
  }, [data, ghost, hotIds]);   // a piece that has cooled can be previewed again
  const nodeStates = useMemo(() => (shownMap
    ? Object.fromEntries([...piecesOf(shownMap).keys()].map((id): [string, PieceState] => [id, ghostIds?.has(id) ? 'ghost' : hotIds.has(id) ? 'firing' : settled.has(id) ? 'planned' : 'raw']))
    : 'planned' as const), [shownMap, ghostIds, hotIds, settled]);
  const map = useRef<FlowMapEngine>(null);
  const [tab, setTab] = useState<'brief' | 'map'>('brief');
  const gen = useRef(0);       // which firing a screen's heat belongs to: a screen fired again since stays hot
  const previewing = shownMap !== data;   // the board is drawn for a preview: the character keeps to where it is
  const busy = iv.reading;   // Studio is reading an answer (this page's own, or a run it follows), or writing the opening question
  const turn = useRef(0);   // which turn Studio is writing in: each is a run of its own for follow-work.ts (its lines, its counts)
  useLayoutEffect(() => {   // before what a turn writes is drawn
    if (!busy) return;
    const mine = ++turn.current;
    return () => workOver(`brief:${mine}`);
  }, [busy]);
  const note = iv.turn?.note ?? '';   // what Studio says it wrote down for this answer, when it says so
  const latest = useRef({ open: iv.open, brief, data, answering: iv.answering, site, previewing, busy, note, settled });
  useEffect(() => { latest.current = { open: iv.open, brief, data, answering: iv.answering, site, previewing, busy, note, settled }; });

  /**
   * The map piece a trip goes to: the screen the question was about, only when the character can stand on it clear of the map's words and inside the visible map
   * (`perchFree`). A phone has no trip, and a folded map has no piece.
   */
  const aimAt = (q: Line | null): Element | null => {
    const { brief: b, data: d, site: isSite } = latest.current, m = map.current;
    if (!q || !b || !d || !m || narrow()) return null;
    const id = nodeAbout(q, b, d, isSite), el = id ? m.node(id) : null;
    return el && shown(el) && perchFree(el, m.root) ? el : null;
  };
  const noteSaid = useRef('');   // the note Cinder has said this turn: once, at the piece or where it is
  const word = useRef<{ n: number; fresh: number } | null>(null);   // what the page says of the screens a change touched, said where the first of them takes its heat
  const fresh = useRef(new Set<string>());   // the screens a change added: "New screen", not "Updated"

  /** With a question open, the character is at home, on the composer, listening; with none, at home. While Studio reads, the play has it. */
  const rest = () => {
    const { open, answering, busy } = latest.current;
    if (!cinder || !answering || busy) return;
    cinder.mood(open ? 'listening' : 'idle');
    if (!atHome(cinder)) void cinder.home();
  };

  /** Pieces a change touched: the ember edge for a beat (as a spark lands on one, or at once when none is thrown), what the page says of it, then the slow cool to planned, or to raw while the Brief does not say enough about it yet. */
  const fire = async (ids: string[]) => {
    const m = map.current;
    if (!m) return;
    const g = ++gen.current, el = m.node(ids[0]), follows = latest.current.answering;
    ids.forEach((id) => { m.state(id, 'firing'); heat.current.set(id, g); });
    setHotIds(new Set(heat.current.keys()));
    const run = `brief:${turn.current}`, there = follows && shown(el);   // (the view follows the work with no character too)
    if (there) {
      void followWork(el, { run, key: ids[0], say: 'Writing the brief', quiet: true });   // told, not sent to: the character plays, it does not hop onto a piece
      // what the answer did to it: in Studio's own words when it gave some and they have not been said yet this turn (they may not describe the next piece), else the plain fact the page has
      const { note: n, site: isSite } = latest.current, first = !!n && noteSaid.current !== n, w = word.current;
      word.current = null;
      if (first) noteSaid.current = n;
      say(first ? n : wrote(w?.n ?? ids.length, w?.fresh ?? ids.filter((id) => fresh.current.has(id)).length, isSite));
    }
    ids.forEach((id) => fresh.current.delete(id));
    await sleep(there ? 700 : 1100);
    if (follows) workDone(run, ids[0], ids[0].startsWith('rec:') ? 'record' : latest.current.site ? 'page' : 'screen', 'written');
    for (const [id, k] of heat.current) if (k === g) { map.current?.state(id, latest.current.settled.has(id) ? 'planned' : 'raw'); heat.current.delete(id); }   // a piece fired again since stays hot
    setHotIds(new Set(heat.current.keys()));
  };

  /* ---- the character plays through a turn (thread/play.ts; interview-v3 §5) ---- */
  const play = useRef<Play | null>(null);
  const run = useRef<{ id: number; you: string; thoughts: number; made: number; choosing: boolean; asked: boolean } | null>(null);   // the turn the play is for, and how much of it has been played
  const runId = useRef(0);   // a newer turn (or leaving) makes what an older one left to do land at once
  const caught = useRef<Promise<void>>(Promise.resolve());   // the answer is in its hands and its nod is over: only then does it leave the composer, and the thoughts' sparks join
  const caughtAll = useRef(true);
  const thrown = useRef<Promise<void>>(Promise.resolve());   // the queue of throws: a burst is thrown THROW_MS apart
  const owed = useRef(new Map<string, number>());   // a screen's heat edge comes as a spark lands on it: how many are yet to
  const shelf = useRef<Element | null>(null);   // the slot it stands on while Studio thinks
  const leave = () => { ++runId.current; };
  useLayoutEffect(() => {
    const p = play.current = createPlay({
      cinder: cinderNow, who: readCharacter,
      rail: () => document.querySelector('.s-thread'), floor: () => document.querySelector('.k-composer'),
      chips: () => [...document.querySelectorAll('.s-thread .k-trail__chip:not([data-hot])')],
    });
    return () => { leave(); run.current = null; p.dispose(); play.current = null; };
  }, []);

  /** A spark has landed on a piece of the map (or none was thrown): it takes its heat edge. */
  const land = (node: string | null) => {
    if (!node) return;
    const n = (owed.current.get(node) ?? 1) - 1;
    if (n > 0) owed.current.set(node, n); else owed.current.delete(node);
    void fire([node]);
  };
  /** Where a piece Studio wrote is shown: the map piece when the map shows it, else its sentence in the brief, else the live dot of what hides it. */
  const targetOf = (m: Made): Element | null => {
    const { data: d, site: isSite } = latest.current, node = d ? pieceAt(d, m.about) : null, onMap = node ? map.current?.node(node) : null;
    if (inView(onMap)) return onMap;
    const inDoc = briefPlace(m, isSite);
    if (inView(inDoc)) return inDoc;
    return dotOf(onMap ? 'Map' : 'Brief') ?? dotOf(onMap ? 'Brief' : 'Map');
  };
  /** One spark leaves where it is for the piece `m`, in its turn in the queue; `node`: the piece of the map that takes the heat. */
  const throwAt = (p: Play, id: number, m: Made, node: string | null) => {
    const have = caught.current;   // it throws once it has the answer: the first spark thrown is likely the one it was given
    thrown.current = thrown.current.then(() => have).then(async () => {
      const to = runId.current === id && !reduced() && shown(document.querySelector('.s-thread')) ? targetOf(m) : null;
      if (!to) { land(node); return; }
      cinderNow()?.attend(to, 1500);
      throwSpark(p.take(), () => (to.isConnected ? spotOf(to) : null), () => land(node), readCharacter(), to);
      await sleep(THROW_MS);
    }).catch(() => {});
  };
  /** It leaves the composer for the slot, once it has the answer (and while Studio is not yet choosing the next question). */
  const shelve = () => {
    const el = document.querySelector('.s-thread .k-made');
    if (!el || el === shelf.current || !caughtAll.current || run.current?.choosing) return;
    shelf.current = el;
    play.current?.shelf(el);
  };

  // the turn under way, played: before the data effect below, which asks whether a screen is owed a spark
  useLayoutEffect(() => {
    const p = play.current, t = iv.turn;
    let r = run.current;
    if (!p) return;
    // a turn that is over or replaced: one that never asked its question failed: the sparks fade and it goes home
    if (r && (!t || t.made.length < r.made || t.thoughts < r.thoughts || (r.asked && !t.asked) || (r.choosing && !t.choosing) || t.you !== r.you)) {
      if (!r.asked) { ++runId.current; p.end(false); p.home(); }
      run.current = r = null;
    }
    if (!t) return;
    if (!r) {
      const id = ++runId.current, own = !!t.you, c = cinderNow(), who = readCharacter();
      // the opening only (Studio has said nothing yet, so no answer is listed either): the spark comes from the person's idea. A turn this page joined later
      // (a reload mid-turn, another tab's answer, a stream that dropped) also ends on the person's words, and plays with no catch
      const idea = !own && !t.from && !iv.thread.last && iv.thread.answered.length === 0 ? document.querySelector('.s-thread .k-trail__first') : null;
      const from = own ? (t.sent ? [t.sent.x, t.sent.y] as [number, number] : null) : idea ? midOf(idea) : null;
      run.current = r = { id, you: t.you, thoughts: 0, made: 0, choosing: false, asked: false };
      shelf.current = null;
      p.start(() => aimAt(t.from));
      caughtAll.current = false;
      // the answer goes to the character (a pick by key throws nothing: frequent actions do not animate); it has it once its nod is over. A run this page did not start has no catch
      caught.current = own || idea ? new Promise<void>((done) => {
        const give = () => { if (runId.current === id) p.add(); void Promise.race([c ? c.react('nod') : Promise.resolve(true), sleep(1500)]).then(() => done()); };
        if (from && c) fling(who, { kind: 'catch', from, to: catchAt(c), landed: give }); else give();
      }) : Promise.resolve();
      void caught.current.then(() => { if (runId.current !== id) return; caughtAll.current = true; requestAnimationFrame(shelve); });
    }
    const id = r.id;
    for (let i = r.thoughts; i < t.thoughts; i++) void caught.current.then(() => { if (runId.current === id) p.add(); });   // a thought: one more spark in the air
    for (let i = r.made; i < t.made.length; i++) {
      const node = data ? pieceAt(data, t.made[i].about) : null;
      if (node) owed.current.set(node, (owed.current.get(node) ?? 0) + 1);
      throwAt(p, id, t.made[i], node);
    }
    if (t.choosing && !r.choosing) p.home();   // the writing is over: it goes home to the composer
    if (t.asked && !r.asked) {   // the question is here: the sparks go (after the last throws), a long wait ends with them let off
      void thrown.current.then(() => {
        if (runId.current !== id) return;
        p.home();
        if (!p.end(true)) void cinderNow()?.react('nod');
      });
    }
    run.current = { id, you: t.you, thoughts: t.thoughts, made: t.made.length, choosing: t.choosing, asked: !!t.asked };
    shelve();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the play reads the turn as it changes; the rest is read through refs and what the render holds
  }, [iv.turn]);

  /* ---- linked both ways: what one side names, the other lights. Lighting adds classes only: it never moves the caret or scrolls ---- */
  // A row of what an answer became was pressed in the rail (`iv.spot`): the place in the brief that tells that piece comes into view and is lit for a moment. A frame
  // later, so a pane that has just come forward (a phone's tab, another view) has its size. The light is this effect's own: the pointer's (`litDoc`) is not touched.
  const spot = iv.spot, sawSpot = iv.shown;
  const flashed = useRef<{ el: Element; t: number } | null>(null);
  useEffect(() => {
    if (!spot) return;
    const raf = requestAnimationFrame(() => {
      sawSpot();
      const place = toldAt(spot, site), el = place?.matches('.k-briefpiece') ? place.querySelector('.k-briefpiece__text') ?? place : place;
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (flashed.current) { clearTimeout(flashed.current.t); flashed.current.el.classList.remove('is-lit'); }
      el.classList.add('is-lit');
      flashed.current = { el, t: window.setTimeout(() => { el.classList.remove('is-lit'); flashed.current = null; }, 1800) };
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sawSpot` is the host's setter under a new arrow each render
  }, [spot, site]);
  useEffect(() => () => { if (flashed.current) { clearTimeout(flashed.current.t); flashed.current.el.classList.remove('is-lit'); } }, []);
  const docLit = useRef<Element[]>([]);
  const quiet = useRef(false);   // the map lit from the brief: its own onLight is not the pointer's
  const lastKeys = useRef('');
  const held = useRef<string | null>(null);   // a screen or a record clicked (its key): it and its sentences stay lit
  const litDoc = (els: Element[]) => {
    docLit.current.forEach((e) => e.classList.remove('is-lit'));
    els.forEach((e) => e.classList.add('is-lit'));
    docLit.current = els;
  };
  const lightMap = (keys: string[]) => {
    const k = keys.join(' ');
    if (k === lastKeys.current) return;
    lastKeys.current = k;
    quiet.current = true;
    map.current?.light(keys.length ? keys : null);
    quiet.current = false;
  };
  /** From the brief: one mention lights what it names (and wherever else it is named), a sentence what all its mentions name. */
  const fromDoc = (t: Element) => {
    const d = latest.current.data, mention = t.closest<HTMLElement>('.k-mention'), piece = t.closest<HTMLElement>('.k-briefpiece');
    if (!d) return;
    if (mention) {
      litDoc([...document.querySelectorAll(`.s-brief-doc .k-mention[data-ref="${CSS.escape(mention.dataset.ref ?? '')}"]`)]);
      lightMap(keysOf([mention.dataset.ref ?? ''], d));
    } else if (piece) {
      litDoc([piece.querySelector('.k-briefpiece__text')!]);
      lightMap(keysOf(refsIn(piece), d));
    } else {
      litDoc([]);
      lightMap([]);
    }
  };
  /** From the map: the pointer on a screen (one of its parts too) or a record lights its sentences; while one is held, the map keeps it lit. */
  const onMapLight = (key: string | null) => {
    if (quiet.current) return;
    lastKeys.current = '';
    if (held.current) { if (!key) lightMap([held.current]); return; }
    litDoc(key ? sentencesOf(key.startsWith('sec:') ? `node:${key.slice(4).split('/')[0]}` : key, site) : []);
  };
  /** A click on a screen (or a record): the brief opens on its first sentence, and both stay lit. */
  const onMapPick = (key: string) => {
    const els = sentencesOf(key, site);
    if (!els.length) return;   // nothing written about it yet
    held.current = key;
    litDoc(els);
    setTab('brief');
    splits.find((x) => x.key === 'brief')?.open('a', true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const first = els[0], pane = first.closest<HTMLElement>('.s-brief-body');
      if (pane) holdWork(first);   // the person asked for it (they clicked the screen): Studio scrolls the brief for them, and following does not take it back
      if (pane) pane.scrollBy({ top: first.getBoundingClientRect().top - pane.getBoundingClientRect().top - 96, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }));
  };
  useEffect(() => {
    const release = () => { if (!held.current) return; held.current = null; litDoc([]); lightMap([]); };
    const onOver = (e: PointerEvent) => {
      const t = e.target as Element;
      if (held.current || !t.closest || t.closest('.s-fm')) return;   // the map lights itself, and the brief through onLight
      if (t.closest('.s-brief-doc')) fromDoc(t);
      else if (docLit.current.length || lastKeys.current) { litDoc([]); lightMap([]); }
    };
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element;
      if (held.current || !t.closest) return;
      if (t.closest('.s-brief-doc')) fromDoc(t);
      else if (!t.closest('.s-fm') && (docLit.current.length || lastKeys.current)) { litDoc([]); lightMap([]); }   // focus left the sentences for something else: what they lit goes dark, as it does when the pointer leaves (the map lights itself)
    };
    const onClick = (e: MouseEvent) => { const t = e.target as Element; if (!t.closest?.('.s-fm [data-key], .s-brief-doc .k-briefpiece')) release(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') release(); };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the handlers read refs
  }, []);

  // what the brief changed on the map: a new screen or record, one whose name, place in the journey, parts or details changed, or one the Brief now says enough about (or no longer does)
  const was = useRef<Map<string, string> | null>(null);
  useLayoutEffect(() => {
    if (!data) return;
    const now = new Map([...piecesOf(data)].map(([id, w]) => [id, `${w}${settled.has(id)}`]));
    const before = was.current;
    was.current = now;
    const touched = before ? [...now].filter(([id, n]) => before.get(id) !== n).map(([id]) => id) : [];
    if (!touched.length) return;
    const added = touched.filter((id) => !before!.has(id) && !id.startsWith('rec:'));   // what the page says counts the screens it adds ("New screen"); a record is "Updated"
    added.forEach((id) => fresh.current.add(id));
    word.current = { n: touched.length, fresh: added.length };
    const at_once = touched.filter((id) => !owed.current.has(id));   // a piece a spark is on its way to takes its heat as it lands
    if (at_once.length) void fire(at_once);
  }, [data, settled]);

  // Studio is reading an answer: it works (the play has it); with a question open it is at home, listening
  useEffect(() => {
    if (!cinder) return;
    if (busy) cinder.mood('working');   // the opening question too: its mood says what Studio is doing
    else if (iv.answering) rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rest reads refs
  }, [cinder, busy, iv.open?.id]);

  // each thought of Studio's lands in the thread: from home, or from the slot, Cinder looks at it
  const thinks = iv.turn?.thought;
  useEffect(() => {
    const line = thinks ? document.querySelector('.s-thread .k-msg__think[data-state="live"], .s-thread .k-ask__think') : null;
    if (cinder && line && (atHome(cinder) || cinder.state().perch?.matches('.k-made'))) cinder.attend(line, 1400);
  }, [cinder, thinks]);

  /* ---- what Cinder says (cinder-says.tsx): what the person may want to know about the screen, live from Studio when it says so, else a fact the page has ---- */
  // what Studio wrote down that touched no screen on the map has no piece to be said at: Cinder says it where it is
  useEffect(() => {
    if (!note) { noteSaid.current = ''; return; }   // the turn is over (or the next has begun): its note is not the next turn's to have said already
    const t = window.setTimeout(() => { if (noteSaid.current !== note) { noteSaid.current = note; say(note); } }, 1500);
    return () => clearTimeout(t);
  }, [note]);
  // while Studio reads: how long that usually takes (said once ever), and when it is taking longer than that. Both are about the wait: when it ends, the one
  // still up is taken down (a question that has come is not "still going")
  useEffect(() => {
    if (!busy) return;
    const USUAL = 'Usually 10 to 20 seconds', SLOW = 'Longer than usual, still going';
    const usual = window.setTimeout(() => say(USUAL, { once: 'wait' }), 900);
    const slow = window.setTimeout(() => say(SLOW, { ms: 5000 }), SLOW_MS);
    return () => {
      clearTimeout(usual); clearTimeout(slow);
      const up = document.querySelector('[data-cinder-says]')?.textContent;
      if (up === USUAL || up === SLOW) hush();
    };
  }, [busy]);
  // the first question a person ever sees: how to answer it (once ever). What it says is true of the control on screen; a question for the person's own words needs no telling
  const how = !iv.open || busy ? null : HOW[iv.open.control?.kind ?? 'words'];
  useEffect(() => {
    if (!how) return;
    const t = window.setTimeout(() => say(how, { once: 'pick' }), 2200);
    return () => clearTimeout(t);
  }, [how]);
  // the brief has enough in it to be built: said when that happens while the person is here
  const enough = !!p && p.status === 'DRAFTING' && p.briefReady, hadEnough = useRef<boolean | null>(null);
  useEffect(() => {
    if (!p || (enough && busy)) return;   // not while Studio is still reading: it says so when the question is asked
    if (hadEnough.current === false && enough) say('Enough to build now');
    hadEnough.current = enough;
  }, [p, enough, busy]);
  // asked (a click on it), it says where the brief stands
  const stand = useRef('');
  useEffect(() => { stand.current = !p || p.status !== 'DRAFTING' ? '' : enough ? 'Enough to build now' : view?.left != null ? `${p.coverage}% covered, about ${view.left} to go` : `${p.coverage}% covered`; });
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (stand.current && (e.target as Element).closest?.(LIVE_HIT)) say(stand.current, { asked: true }); };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // a beat after the page settles (and with each view that comes back to it), the character is at home
  useEffect(() => {
    if (!cinder) return;
    const t = window.setTimeout(rest, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rest reads refs
  }, [cinder]);

  // The engine draws the board again for a preview, and its pieces are new elements: a character on a trip is set on the new copy of the piece it stands on, where it is,
  // with no hop (it never moves for a preview). The same when the preview ends.
  const wasPreviewing = useRef(false);
  useLayoutEffect(() => {
    const was = wasPreviewing.current;
    wasPreviewing.current = previewing;
    const root = map.current?.root, perch = cinder?.state().perch as HTMLElement | null | undefined;
    if (!(previewing || was) || !cinder || !root || !perch || perch.isConnected || !perch.dataset.key) return;
    const copy = root.querySelector(`[data-key="${CSS.escape(perch.dataset.key)}"]`);
    if (copy) cinder.sit(copy);
  }, [shownMap, previewing, cinder]);

  // an answer being pointed at: the character, at home, looks at the piece it is about (the first the preview adds, changes or takes out) for as long as it is
  const lookAt = ghostIds ? [...ghostIds][0] : undefined;
  useEffect(() => {
    if (!cinder || !lookAt || busy) return;
    const look = () => { const el = map.current?.node(lookAt); if (el && shown(el)) cinder.attend(el, 1200); };
    look();
    const t = window.setInterval(look, 1000);
    return () => clearInterval(t);
  }, [cinder, lookAt, busy]);

  /* ---- the look: only one made for the Brief as it is (`lookStateOf` ready) goes on the map; one being made, or made for an earlier brief, shows none ---- */
  const app = p?.kind === 'APP';
  const qc = useQueryClient();
  const { data: jobs } = useJobs(slug, app && (!!p?.briefReady || !!p?.briefApproved));   // a LOOK job runs only once the brief is open for review
  const look = useMemo(() => (app && brief ? lookStateOf(brief as Brief, jobs) : null), [app, brief, jobs]);
  const tokens = look?.kind === 'ready' ? look.tokens : null;
  const worn = useMemo((): MapLook | null => (tokens ? lookFromTokens(tokens) ?? null : null), [tokens]);
  useGoogleFonts([tokens?.fonts.headingFamily, tokens?.fonts.bodyFamily]);   // the pages are drawn in the app's own faces, as the Build view draws them
  // the look (and the demo rows) a LOOK job made are written into the brief: it is read again when one is done
  const madeLooks = jobs?.filter((j) => j.kind === 'LOOK' && j.status === 'PASSED').length, sawLooks = useRef(madeLooks);
  useEffect(() => {
    if (madeLooks === undefined || madeLooks === sawLooks.current) return;
    const before = sawLooks.current;
    sawLooks.current = madeLooks;
    if (before !== undefined) void qc.invalidateQueries({ queryKey: keys.brief(slug) });
  }, [madeLooks, qc, slug]);
  // Each planned page wears the look, the gate too (records have none to wear), and nothing wears a look that is not this brief's. A look that arrives while the person is
  // here comes as a ripple of heat across the planned pages, one after another (plan-run.ts `ripple`); one that was here already, or with reduced motion, at once.
  const wore = useRef<MapLook | null | undefined>(undefined);   // undefined: no map has been dressed yet
  const unworn = useRef(new Set<string>());   // the pages the ripple has not reached yet
  const ripple = async (ids: string[]) => {
    unworn.current = new Set(ids);
    for (const id of ids) {
      const m = map.current;
      if (!m || !wore.current) { unworn.current.clear(); return; }   // the look went (the brief changed under it): what has not worn it yet does not
      unworn.current.delete(id);
      m.wear(id, true);
      if (heat.current.has(id)) continue;   // a piece being made keeps its own heat
      m.state(id, 'firing');
      await sleep(110);
      if (!heat.current.has(id)) map.current?.state(id, latest.current.settled.has(id) ? 'planned' : 'raw');
    }
  };
  useLayoutEffect(() => {
    const m = map.current;
    if (!m || !shownMap || site) return;
    const was = wore.current;
    wore.current = worn;
    const pages = shownMap.nodes.map((n) => n.id).filter((id) => m.state(id) === 'planned' || m.state(id) === 'firing');
    if (worn && was === null && !reduced()) { void ripple(pages); return; }
    const dress = () => { for (const n of shownMap.nodes) m.wear(n.id, !!worn && pages.includes(n.id) && !unworn.current.has(n.id)); };
    if (worn && was === undefined) m.snap(dress); else dress();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ripple` reads refs
  }, [shownMap, nodeStates, worn, site]);

  if (!p || !brief || !data) {
    return (
      <div className="k-briefpanel s-statepanel">
        <header className="k-briefpanel__head"><h2 className="k-sr">Brief</h2></header>
        {/* the brief while it is read: raw pieces are the panel's empty and loading state (BriefPanel: no skeletons, no spinner) */}
        {read.error ? <PanelState thing="The brief" read={read} /> : (
          <div className="k-briefpanel__body" role="status" aria-busy="true">
            <span className="k-sr">Loading the brief</span>
            <div className="s-brief-doc s-brief-loading" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => <div key={i} className="k-briefpiece" data-state="raw"><div className="k-briefpiece__raw"><span className="k-briefpiece__what" /></div></div>)}
            </div>
          </div>
        )}
      </div>
    );
  }

  const writing = iv.live !== null;
  const ready = p.status === 'DRAFTING' && p.briefReady;
  const state = view?.approvedAt
    ? <span className="k-briefpanel__meta">Version <span className="k-num">{view.version}</span> · approved</span>
    : ready && <span className="s-brief-ready"><Icon name="check" size="sm" />Ready to build</span>;

  return (
    <div className="k-briefpanel s-brief-panel" data-tab={tab}>
      <header className="k-briefpanel__head">
        <h2 className="k-sr">Brief</h2>
        <Seg label="Show" size="sm" className="s-brief-seg">
          <SegItem pressed={tab === 'brief'} live={writing && tab !== 'brief'} onClick={() => setTab('brief')}>Brief</SegItem>
          <SegItem pressed={tab === 'map'} live={hot && tab !== 'map'} onClick={() => setTab('map')}>Map</SegItem>
        </Seg>
        <div className="s-brief-state">
          <Left n={view?.approvedAt || ready ? null : view?.left ?? null} />
          {state}
        </div>
        <FollowSwitch />
      </header>
      <div className="s-panel-body">
      <StaleNotice thing="The brief" read={read} />
      <Split
        className="s-brief-split"
        opts={{
          key: 'brief', label: 'Resize the brief and the map', kind: 'line', def: 'clamp(300px, 36%, 400px)', min: { a: 280, b: 320 },
          fold: { a: { icon: 'file-text', label: 'Brief' }, b: { icon: 'flow-arrow', label: 'Map' } },
          initial: () => { const w = document.querySelector('.s-body > .s-panel')?.clientWidth; return w && w < SPLIT_AT ? { fold: 'b' } : null; },   // never trust a 0: not laid out yet
        }}
        a={{
          className: 'k-briefpanel__body s-brief-body', label: 'Brief', live: writing, fade: true,
          children: <BriefDoc key={slug} slug={slug} kind={site ? 'SITE' : 'APP'} brief={{ data: brief }} ghost={ghostBrief} ask={iv.ask} edit={iv.edit} keep={iv.keep} asking={iv.asking} readOnly={readOnly(p)} onWrote={(el) => { if (latest.current.busy) void followWork(el, { run: `brief:${turn.current}`, key: 'sentence', say: 'Writing the brief', quiet: true }); }} />,
        }}
        b={{
          className: 's-brief-map', label: site ? 'How the site is laid out' : 'How the app flows', live: hot,
          children: data.nodes.length || data.records.length ? <FlowMap ref={map} data={shownMap ?? data} stage={site ? 'brief' : 'plan'} state={nodeStates} look={worn} onLight={onMapLight} onPick={onMapPick} /> : <p className="s-brief-empty">{site ? 'The pages show here as you answer.' : 'The screens show here as you answer.'}</p>,
        }}
      />
      </div>
    </div>
  );
}
