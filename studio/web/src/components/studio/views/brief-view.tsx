'use client';

/**
 * The Brief view (interview-v2.html): the brief written in place beside the flow map, in one split (key `brief`) whose panes
 * widen or fold into rails; on phones one at a time (Brief · Map). What a change touched heats up: a screen on the map fires
 * and cools, a sentence Studio wrote is tinted. While Studio interviews, Cinder works on the screen being written, nods, then
 * waits by the screen the open question is about (or at home).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Brief } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Split } from '@/components/kiln/split';
import { BriefDoc } from '@/components/studio/brief/brief-doc';
import ViewPlaceholder from '@/components/studio/frame/view-placeholder';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import type { MapData } from '@/components/studio/map/types';
import { useInterview, type Line } from '@/components/studio/thread/interview';
import type { CinderApi } from '@/hooks/use-cinder';
import { useBrief } from '@/lib/studio/api';
import { briefThings, linker } from '@/lib/studio/brief/sentences';
import { mapFromBrief } from '@/lib/studio/map/from-brief';
import { readOnly, type View } from '@/lib/studio/views';
import './brief-view.css';

const SPLIT_AT = 820;   // a narrower panel (a ~1100px window) opens with the map folded, the first time
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = (el: Element | null | undefined): el is Element => !!el && el.getClientRects().length > 0;
const typing = () => !!document.querySelector<HTMLTextAreaElement>('.k-composer__input')?.value.trim();
/** Home is the composer, or the folded conversation's rail: called again while home is out of sight, Cinder would show where it was. */
const atHome = (c: CinderApi) => !!c.state().perch?.matches('.k-composer, .k-rail__foot');
/** What a node is, without where it sits: a screen moved by another one is not touched. */
const what = (n: MapData['nodes'][number]) => JSON.stringify({ ...n, lane: undefined, col: undefined });

/**
 * The map as the interview left it. The brief stage draws no records, so no lane or row is kept free for them here: the screens
 * get the room (the Plan view draws its own map, with them).
 */
function briefMap(b: Brief): MapData {
  const d = mapFromBrief(b);
  return { ...d, records: [], cols: Math.max(1, ...d.nodes.map((n) => (n.col ?? 0) + 1)) };
}

/** The screen a question is about: the first page, person or record it names that has a node (a person's: the first in their lane). */
function nodeAbout(q: Line | null, b: Brief, d: MapData): string | null {
  if (!q) return null;
  for (const [, ref] of linker(briefThings(b))(q.text).matchAll(/\[\[[^|\]]+\|([^\]]+)\]\]/g)) {
    const at = ref.indexOf(':'), kind = ref.slice(0, at), key = ref.slice(at + 1);
    const lane = d.lanes.findIndex(([, k]) => k === key);
    const n = kind === 'page' ? d.nodes.find((x) => x.id === key)
      : kind === 'role' ? d.nodes.find((x) => x.lane === lane && x.col === 0)
      : d.nodes.find((x) => x.secs.some((s) => s.uses[0] === key));
    if (n) return n.id;
  }
  return null;
}

export default function BriefView({ slug }: { slug: string; view: View }) {
  const { project } = useWorkspace();
  return project?.kind === 'SITE' ? <ViewPlaceholder slug={slug} view="brief" /> : <AppBrief slug={slug} />;   // a website's brief: Task 14
}

function AppBrief({ slug }: { slug: string }) {
  const { project: p, cinder } = useWorkspace();
  const iv = useInterview();
  const { data: view } = useBrief(slug);
  const brief = iv.live ?? view?.data;
  const data = useMemo(() => (brief ? briefMap(brief) : null), [brief]);
  const map = useRef<FlowMapEngine>(null);
  const [tab, setTab] = useState<'brief' | 'map'>('brief');
  const [hot, setHot] = useState(false);
  const heat = useRef(new Map<string, number>());   // a screen being made, and the round that fired it last
  const gen = useRef(0);       // a newer trip for Cinder makes the older one stop where it is
  const cycling = useRef(false);
  const latest = useRef({ open: iv.open, brief, data, answering: iv.answering });
  useEffect(() => { latest.current = { open: iv.open, brief, data, answering: iv.answering }; });

  /** Cinder waits beside the screen the open question is about, listening; with none in sight, or the person typing, at home. */
  const waitBy = () => {
    const { open, brief: b, data: d, answering } = latest.current;
    if (!cinder || !answering || cycling.current) return;
    ++gen.current;
    const id = open && b && d ? nodeAbout(open, b, d) : null, el = id ? map.current?.node(id) : null;
    cinder.mood(open ? 'listening' : 'idle');
    if (shown(el) && !typing()) void cinder.work(el, { mood: 'listening' });
    else if (!atHome(cinder)) void cinder.home();
  };

  /** Screens a change touched: the ember edge for a beat, Cinder working on the first, then the slow cool, a nod, and back to waiting. */
  const fire = async (ids: string[]) => {
    const m = map.current;
    if (!m) return;
    const g = ++gen.current, el = m.node(ids[0]), lead = !!cinder && latest.current.answering;
    ids.forEach((id) => { m.state(id, 'firing'); heat.current.set(id, g); });
    setHot(true);
    cycling.current = lead;
    if (lead) cinder!.mood('working');
    const landed = lead && shown(el) ? await cinder!.work(el) : false;
    await sleep(landed ? 700 : 1100);
    for (const [id, k] of heat.current) if (k === g) { map.current?.state(id, 'planned'); heat.current.delete(id); }   // a screen fired again since stays hot
    if (!heat.current.size) setHot(false);
    if (!lead || g !== gen.current) return;   // Cinder has gone somewhere newer
    cinder!.mood(latest.current.open ? 'listening' : 'idle');
    await cinder!.react('nod');
    if (g !== gen.current) return;
    cycling.current = false;
    waitBy();
  };

  // what the brief changed on the map: a new screen, or one whose name, place in the journey or contents changed
  const was = useRef<Map<string, string> | null>(null);
  useLayoutEffect(() => {
    if (!data) return;
    const now = new Map(data.nodes.map((n) => [n.id, what(n)]));
    const before = was.current;
    was.current = now;
    const touched = before ? [...now].filter(([id, n]) => before.get(id) !== n).map(([id]) => id) : [];
    if (touched.length) void fire(touched);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire reads refs
  }, [data]);

  // Studio is reading an answer: it works; when it asked the next question without touching the map, it waits by that question
  const turning = !!iv.turn;
  useEffect(() => {
    if (!cinder || !iv.answering) return;
    if (turning) cinder.mood('working');
    else if (!cycling.current) waitBy();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- waitBy reads refs
  }, [turning, iv.open?.id]);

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

  if (!p || !brief || !data) return <div className="k-briefpanel"><header className="k-briefpanel__head"><h2 className="k-sr">Brief</h2></header></div>;

  const writing = iv.live !== null;
  const state = view?.approvedAt
    ? <span className="k-briefpanel__meta">Version <span className="k-num">{view.version}</span> · approved</span>
    : p.status === 'DRAFTING' && p.briefReady
      ? <span className="s-brief-ready"><Icon name="check" size="sm" />Ready to plan</span>
      : <span className="k-briefpanel__meta"><span className="k-num">{p.coverage}%</span> covered</span>;

  return (
    <div className="k-briefpanel s-brief-panel" data-tab={tab}>
      <header className="k-briefpanel__head">
        <h2 className="k-sr">Brief</h2>
        <Seg label="Show" size="sm" className="s-brief-seg">
          <SegItem pressed={tab === 'brief'} live={writing && tab !== 'brief'} onClick={() => setTab('brief')}>Brief</SegItem>
          <SegItem pressed={tab === 'map'} live={hot && tab !== 'map'} onClick={() => { setTab('map'); requestAnimationFrame(waitBy); }}>Map</SegItem>
        </Seg>
        {state}
      </header>
      <Split
        className="s-brief-split"
        opts={{
          key: 'brief', label: 'Resize the brief and the map', kind: 'line', def: 'clamp(300px, 36%, 400px)', min: { a: 280, b: 320 },
          fold: { a: { icon: 'file-text', label: 'Brief' }, b: { icon: 'flow-arrow', label: 'Map' } },
          initial: () => ((document.querySelector('.s-body > .s-panel')?.clientWidth ?? SPLIT_AT) < SPLIT_AT ? { fold: 'b' } : null),
        }}
        a={{
          className: 'k-briefpanel__body s-brief-body', label: 'Brief', live: writing,
          children: <BriefDoc key={slug} slug={slug} brief={{ data: brief }} ask={iv.ask} asking={iv.asking} readOnly={readOnly(p)} />,
        }}
        b={{
          className: 's-brief-map', label: 'How the app flows', live: hot,
          children: data.nodes.length ? <FlowMap ref={map} data={data} stage="brief" state="planned" /> : <p className="s-brief-empty">The screens show here as you answer.</p>,
        }}
      />
    </div>
  );
}
