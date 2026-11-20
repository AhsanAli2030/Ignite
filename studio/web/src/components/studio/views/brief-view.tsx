'use client';

/**
 * The Brief view (interview-v2.html): the brief written in place beside the flow map, in one split (key `brief`) whose panes
 * widen or fold into rails; on phones one at a time (Brief · Map). What a change touched heats up: a screen on the map fires
 * and cools, a sentence Studio wrote is tinted. While Studio interviews, Cinder works on the screen being written, nods, then
 * waits by the screen the open question is about (or at home). The two are linked both ways (interview-v2-screen.js `light`,
 * `lightRef`, `hold`): a sentence or a mention lights what it names on the map, a screen lights the sentences that name it, and a
 * click on a screen opens its first sentence and keeps both lit until a click elsewhere or Esc.
 *
 * Pointing at an answer of the open question (or focusing it) previews it (interview-v2's `syncPreview`): the brief with the answer's stored patches applied
 * (`iv.ghost`) is drawn as the map, what it adds, changes or takes out in the state `ghost` (dashed), and as dashed sentences in the document whenever the
 * document is in view: the map can only show what it draws (screens and the journey), the sentences say the rest. What is real keeps its place (`holdPlaces`).
 * Heat, Cinder and motion read the real brief only: a preview never fires a screen, never moves Cinder and never animates.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type AskedQuestion, type MapData, holdPlaces, nodeOfRef, questionNotes } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Split } from '@/components/kiln/split';
import { BriefDoc, refsIn } from '@/components/studio/brief/brief-doc';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useInterview, type Line } from '@/components/studio/thread/interview';
import { LIVE_HIT, type CinderApi } from '@/hooks/use-cinder';
import { hush, say } from '@/components/studio/cinder-says';
import { followWork, holdWork, workDone, workOver } from '@/components/studio/workspace/follow-work';
import { FollowSwitch } from '@/components/studio/workspace/follow-switch';
import { useSplits } from '@/hooks/use-split';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { useBrief, useSiteBrief } from '@/lib/studio/api';
import { docModel, type AnyBrief } from '@/lib/studio/brief/doc-model';
import { askMatch, briefBase } from '@/lib/studio/brief/map-notes';
import { useRead } from '@/lib/studio/reads';
import { readOnly, type View } from '@/lib/studio/views';
import './brief-view.css';

const SPLIT_AT = 820;   // a narrower panel (a ~1100px window) opens with the map folded, the first time
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = (el: Element | null | undefined): el is Element => !!el && el.getClientRects().length > 0;
const typing = () => !!document.querySelector<HTMLTextAreaElement>('.k-composer__input')?.value.trim();
/** How long a turn usually takes at most: past it Cinder says so. */
const SLOW_MS = 25_000;
/** What Cinder says of the pieces an answer touched on the map: how many are new, else how many changed. */
const wrote = (n: number, fresh: number, site: boolean) => {
  const thing = site ? 'page' : 'screen';
  return fresh ? (fresh === 1 ? `New ${thing}` : `${fresh} new ${thing}s`) : n === 1 ? 'Updated' : `${n} updated`;
};
/** Home is the composer, or the folded conversation's rail: called again while home is out of sight, Cinder would show where it was. */
const atHome = (c: CinderApi) => !!c.state().perch?.matches('.k-composer, .k-rail__foot');
/** What Cinder keeps clear of on the map, besides the perch itself: screens, notes, lane names and verbs. */
const MAP_TEXT = '.s-fm-node, .s-fm-ask, .s-fm-rule, .s-fm-badge, .s-fm-lane__name, .s-fm-verb';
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

/** What a node is, without where it sits: a screen moved by another one is not touched. */
const what = (n: MapData['nodes'][number]) => JSON.stringify({ ...n, lane: undefined, col: undefined });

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
 * The map as the interview left it, with a dashed note for each question it left open (`questionNotes`). The brief stage draws no
 * records, so no lane or row is kept free for them here: the screens get the room (the Plan view draws its own map, with them).
 */
function briefMap(b: AnyBrief, site: boolean, open: AskedQuestion | null): MapData {
  const d = briefBase(b, site);
  const q = questionNotes(b, d, open, askMatch(b, site, d));
  return { ...d, notes: q.notes, edges: [...d.edges, ...q.edges], cols: q.cols };
}

/**
 * The map of the brief with a previewed answer applied (`b`), in which what is real does not move (`holdPlaces`): the screens it adds take free cells, the notes
 * keep theirs. `removed`: the screens the answer takes out, which stay where they are.
 */
function previewMap(real: MapData, b: AnyBrief, site: boolean, open: AskedQuestion | null): { map: MapData; removed: string[] } {
  const { map, removed } = holdPlaces(real, briefBase(b, site));
  const q = questionNotes(b, map, open, askMatch(b, site, map), new Map((real.notes ?? []).map((n) => [n.id, { lane: n.lane, col: n.col }])));
  // the question being asked is the one being answered: a screen the answer adds does not give it a note it did not have
  const asking = (id: string) => id !== 'q-open' || !!real.notes?.some((n) => n.id === 'q-open');
  return { map: { ...map, notes: q.notes.filter((n) => asking(n.id)), edges: [...map.edges, ...q.edges.filter((e) => asking(e.b.slice(5)))], cols: q.cols }, removed };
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

/** A screen's (a page's) sentences: its own, and every one that names its page (the mentions too, as the artifact lights them). */
function sentencesOf(id: string, site: boolean): Element[] {
  const doc = document.querySelector('.s-brief-doc');
  if (!doc) return [];
  const pieces = [...doc.querySelectorAll<HTMLElement>('.k-briefpiece')].filter((p) => p.dataset.line === `${site ? 'page' : 'screen'}-${id}` || refsIn(p).includes(`page:${id}`));
  return [...pieces.map((p) => p.querySelector('.k-briefpiece__text')!), ...doc.querySelectorAll(`.k-mention[data-ref="page:${CSS.escape(id)}"]`)];
}

/** The screen a question is about: where its interviewer said (`about`), else the first thing its words name that has a node. */
function nodeAbout(q: Line | null, b: AnyBrief, d: MapData, site: boolean): string | null {
  return q ? nodeOfRef(d, q.about) ?? nodeOfRef(d, askMatch(b, site, d)(q.text)) : null;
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
  const data = useMemo(() => (brief ? briefMap(brief, site, asked) : null), [brief, site, asked]);
  // the answer being pointed at: the brief with its patches applied (none that apply, or none that change anything, is no preview)
  const ghostBrief = useMemo(() => {
    if (!brief || !iv.ghost) return null;
    const apply = docModel(site ? 'SITE' : 'APP').apply;
    try { return iv.ghost.reduce(apply, brief); } catch { return null; }
  }, [brief, iv.ghost, site]);
  const [hotIds, setHotIds] = useState<ReadonlySet<string>>(new Set());   // the screens being made or cooling (what `heat` holds, for a render to read)
  const hot = hotIds.size > 0;
  const ghost = useMemo(() => (ghostBrief && data ? previewMap(data, ghostBrief, site, asked) : null), [ghostBrief, data, site, asked]);
  const heat = useRef(new Map<string, number>());   // a screen being made, and the round that fired it last
  /** The map as it is drawn: the preview's when it differs from the real one; and the screens it adds, changes or takes out, and the lines it adds. */
  const [shownMap, ghostIds] = useMemo(() => {
    if (!data || !ghost || JSON.stringify({ ...ghost.map, held: undefined }) === JSON.stringify(data)) return [data, null] as const;
    const was = new Map(data.nodes.map((n) => [n.id, what(n)])), lines = new Set(data.edges.map((e) => e.id));
    // a screen that is still firing keeps its heat: a preview never overrides it
    const marked = ghost.map.nodes.filter((n) => (was.get(n.id) !== what(n) || ghost.removed.includes(n.id)) && !hotIds.has(n.id)).map((n) => n.id);
    return [{ ...ghost.map, edges: ghost.map.edges.map((e) => (lines.has(e.id) ? e : { ...e, ghost: true })) }, new Set(marked)] as const;
  }, [data, ghost, hotIds]);   // a screen that has cooled can be previewed again
  const nodeStates = useMemo(() => (shownMap && ghostIds?.size ? Object.fromEntries(shownMap.nodes.map((n) => [n.id, ghostIds.has(n.id) ? 'ghost' as const : 'planned' as const])) : 'planned' as const), [shownMap, ghostIds]);
  const map = useRef<FlowMapEngine>(null);
  const [tab, setTab] = useState<'brief' | 'map'>('brief');
  const gen = useRef(0);       // a newer trip for Cinder makes the older one stop where it is
  const cycling = useRef(false);
  const previewing = shownMap !== data;   // the board is drawn for a preview: Cinder keeps to where it is
  const busy = iv.reading;   // Studio is reading an answer (this page's own, or a run it follows), or writing the opening question
  const turn = useRef(0);   // which turn Studio is writing in: each is a run of its own for follow-work.ts (its lines, its counts)
  useLayoutEffect(() => {   // before what a turn writes is drawn
    if (!busy) return;
    const mine = ++turn.current;
    return () => workOver(`brief:${mine}`);
  }, [busy]);
  const note = iv.turn?.note ?? '';   // what Studio says it wrote down for this answer, when it says so
  const latest = useRef({ open: iv.open, brief, data, answering: iv.answering, site, previewing, busy, note });
  useEffect(() => { latest.current = { open: iv.open, brief, data, answering: iv.answering, site, previewing, busy, note }; });

  /**
   * Where Cinder waits (interview-v2's `waitBy`): the open question's note, else the screen the question is about, each only when Cinder can
   * sit on it clear of the map's words and inside the visible map (`perchFree`); else nowhere, and Cinder is at home.
   */
  const aim = (): Element | null => {
    const { open, brief: b, data: d, site: isSite } = latest.current, m = map.current;
    if (!open || !b || !d || !m) return null;
    const free = (id: string | null) => { const el = id ? m.node(id) : null; return el && shown(el) && perchFree(el, m.root) ? el : null; };
    return free(d.notes?.some((n) => n.id === 'q-open') ? 'note:q-open' : null) ?? free(nodeAbout(open, b, d, isSite));
  };
  const noteSaid = useRef('');   // the note Cinder has said this turn: once, at the piece or where it is
  const sat = useRef<Element | null | undefined>(undefined);   // what Cinder was last sent to wait by (null: home); undefined before the first time

  /** Cinder waits beside what `aim` finds, listening; with none, or the person typing, at home. */
  const waitBy = () => {
    const { open, answering, busy } = latest.current;
    if (!cinder || !answering || cycling.current || busy) return;   // while Studio reads an answer it works where it is: it is not waiting
    ++gen.current;
    const el = aim();
    sat.current = el;
    cinder.mood(open ? 'listening' : 'idle');
    if (el && !typing()) void cinder.work(el, { mood: 'listening' });
    else if (!atHome(cinder)) void cinder.home();
  };

  /** Screens a change touched: the ember edge for a beat, Cinder working on the first, then the slow cool, a nod, and back to waiting. */
  const fire = async (ids: string[], fresh = 0) => {
    const m = map.current;
    if (!m) return;
    const g = ++gen.current, el = m.node(ids[0]), follows = latest.current.answering, lead = !!cinder && follows;   // (the view follows the work with no character too)
    ids.forEach((id) => { m.state(id, 'firing'); heat.current.set(id, g); });
    setHotIds(new Set(heat.current.keys()));
    cycling.current = lead;
    if (lead) cinder!.mood('working');
    const run = `brief:${turn.current}`;
    const landed = follows && shown(el) ? await followWork(el, { run, key: ids[0], say: 'Writing the brief' }) : false;
    // at the piece, what the answer did to it: in Studio's own words when it gave some and they have not been said yet this turn (they may not describe the next piece), else the plain fact the page has
    if (landed && g === gen.current) {
      const { note: n, site: isSite } = latest.current, first = !!n && noteSaid.current !== n;
      if (first) noteSaid.current = n;
      say(first ? n : wrote(ids.length, fresh, isSite));
    }
    await sleep(landed ? 700 : 1100);
    if (follows) workDone(run, ids[0], latest.current.site ? 'page' : 'screen', 'written');
    for (const [id, k] of heat.current) if (k === g) { map.current?.state(id, 'planned'); heat.current.delete(id); }   // a screen fired again since stays hot
    setHotIds(new Set(heat.current.keys()));
    if (!lead || g !== gen.current) return;   // Cinder has gone somewhere newer
    cinder!.mood(latest.current.busy ? 'working' : latest.current.open ? 'listening' : 'idle');   // it wrote one piece; while Studio is still reading, it is still at work
    await cinder!.react('nod');
    if (g !== gen.current) return;
    cycling.current = false;
    waitBy();
  };

  /* ---- linked both ways: what one side names, the other lights. Lighting adds classes only: it never moves the caret or scrolls ---- */
  const docLit = useRef<Element[]>([]);
  const quiet = useRef(false);   // the map lit from the brief: its own onLight is not the pointer's
  const lastKeys = useRef('');
  const held = useRef<string | null>(null);   // a screen clicked: it and its sentences stay lit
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
  /** From the map: the pointer on a screen lights its sentences; while one is held, the map keeps it lit. */
  const onMapLight = (key: string | null) => {
    if (quiet.current) return;
    lastKeys.current = '';
    if (held.current) { if (!key) lightMap([`node:${held.current}`]); return; }
    litDoc(key?.startsWith('node:') ? sentencesOf(key.slice(5), site) : []);
  };
  /** A click on a screen: the brief opens on its first sentence, and both stay lit. */
  const onMapPick = (key: string) => {
    const id = key.startsWith('node:') ? key.slice(5) : null, els = id ? sentencesOf(id, site) : [];
    if (!id || !els.length) return;   // nothing written about it yet
    held.current = id;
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

  // what the brief changed on the map: a new screen, or one whose name, place in the journey or contents changed
  const was = useRef<Map<string, string> | null>(null);
  useLayoutEffect(() => {
    if (!data) return;
    const now = new Map(data.nodes.map((n) => [n.id, what(n)]));
    const before = was.current;
    was.current = now;
    const touched = before ? [...now].filter(([id, n]) => before.get(id) !== n).map(([id]) => id) : [];
    if (touched.length) void fire(touched, touched.filter((id) => !before!.has(id)).length);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire reads refs
  }, [data]);

  // Studio is reading an answer: it works; when it asked the next question without touching the map, it waits by that question
  useEffect(() => {
    if (!cinder) return;
    if (busy) cinder.mood('working');   // the opening question too: its mood says what Studio is doing
    else if (iv.answering && !cycling.current) waitBy();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- waitBy reads refs
  }, [cinder, busy, iv.open?.id]);

  // each thought of Studio's lands in the thread, just above home: from there Cinder looks up at it
  const thinks = iv.turn?.thought;
  useEffect(() => {
    const line = thinks ? document.querySelector('.s-thread .k-msg__think[data-state="live"]') : null;
    if (cinder && line && atHome(cinder)) cinder.attend(line, 1400);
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
  // the first question a person ever sees: how to answer it (once ever)
  const asks = !!iv.open && !busy;
  useEffect(() => {
    if (!asks) return;
    const t = window.setTimeout(() => say('Pick one, or write your own', { once: 'pick' }), 2200);
    return () => clearTimeout(t);
  }, [asks]);
  // the brief has enough in it to be planned: said when that happens while the person is here
  const enough = !!p && p.status === 'DRAFTING' && p.briefReady, hadEnough = useRef<boolean | null>(null);
  useEffect(() => {
    if (!p || (enough && busy)) return;   // not while Studio is still reading: it says so when the question is asked
    if (hadEnough.current === false && enough) say('Enough to plan now');
    hadEnough.current = enough;
  }, [p, enough, busy]);
  // asked (a click on it), it says where the brief stands
  const stand = useRef('');
  useEffect(() => { stand.current = !p || p.status !== 'DRAFTING' ? '' : enough ? 'Enough to plan now' : view?.left != null ? `${p.coverage}% covered, about ${view.left} to go` : `${p.coverage}% covered`; });
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (stand.current && (e.target as Element).closest?.(LIVE_HIT)) say(stand.current, { asked: true }); };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // a beat after the page settles, Cinder goes to sit by the question; typing brings it home; a pane that folds or opens moves it
  useEffect(() => {
    if (!cinder) return;
    const trips = gen, t = window.setTimeout(waitBy, 900);
    const onInput = (e: Event) => { if ((e.target as Element).matches('.k-composer__input') && typing() && !cycling.current && !atHome(cinder)) { ++trips.current; void cinder.home(); } };
    const onPanes = () => requestAnimationFrame(() => { if (!cycling.current) waitBy(); });
    document.addEventListener('input', onInput);
    document.addEventListener('studio:panes', onPanes);
    return () => { clearTimeout(t); ++trips.current; cycling.current = false; document.removeEventListener('input', onInput); document.removeEventListener('studio:panes', onPanes); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- waitBy reads refs
  }, [cinder]);

  // The engine draws the board again for a preview, and its pieces are new elements: Cinder is set on the new copy of the piece it sat on, where it is, with no hop
  // (it never moves for a preview). The same when the preview ends.
  const wasPreviewing = useRef(false);
  useLayoutEffect(() => {
    const was = wasPreviewing.current;
    wasPreviewing.current = previewing;
    const root = map.current?.root, perch = cinder?.state().perch as HTMLElement | null | undefined;
    if (!(previewing || was) || !cinder || !root || !perch || perch.isConnected || !perch.dataset.key) return;
    const copy = root.querySelector(`[data-key="${CSS.escape(perch.dataset.key)}"]`);
    if (copy) cinder.sit(copy);
  }, [shownMap, previewing, cinder]);

  // the check holds while the map is as it was. A fold or an open fires `studio:panes` (above); nothing fires for the map pane scrolling or being resized,
  // which can bring the note in or push it out, so these two are heard here, and Cinder is sent again only when `aim` has changed its mind
  const hasMap = !!data?.nodes.length;
  useEffect(() => {
    const root = map.current?.root;
    if (!cinder || !root) return;
    let frame = 0;
    const recheck = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (sat.current !== undefined && !cycling.current && !latest.current.previewing && latest.current.answering && aim() !== sat.current) waitBy(); });
    };
    const ro = new ResizeObserver(recheck);
    ro.observe(root);
    root.addEventListener('scroll', recheck, { passive: true });
    return () => { cancelAnimationFrame(frame); ro.disconnect(); root.removeEventListener('scroll', recheck); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aim and waitBy read refs
  }, [cinder, hasMap]);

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
    : ready && <span className="s-brief-ready"><Icon name="check" size="sm" />Ready to plan</span>;

  return (
    <div className="k-briefpanel s-brief-panel" data-tab={tab}>
      <header className="k-briefpanel__head">
        <h2 className="k-sr">Brief</h2>
        <Seg label="Show" size="sm" className="s-brief-seg">
          <SegItem pressed={tab === 'brief'} live={writing && tab !== 'brief'} onClick={() => setTab('brief')}>Brief</SegItem>
          <SegItem pressed={tab === 'map'} live={hot && tab !== 'map'} onClick={() => { setTab('map'); requestAnimationFrame(waitBy); }}>Map</SegItem>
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
          children: data.nodes.length ? <FlowMap ref={map} data={shownMap ?? data} stage="brief" state={nodeStates} onLight={onMapLight} onPick={onMapPick} /> : <p className="s-brief-empty">{site ? 'The pages show here as you answer.' : 'The screens show here as you answer.'}</p>,
        }}
      />
      </div>
    </div>
  );
}
