'use client';

/**
 * The Plan view (planning.html, plan-ready.html, technical-plan.html): the map from the interview at the plan stage, where
 * Studio plans. The newest Plan job (thread/plan.tsx) drives it: its pieces fill and cool as the run goes, and its head says
 * what Studio is doing (Planning and a clock, Stopped, Plan ready) and how much there is so far. A record lights the pages
 * that show it, a page the records it shows; the rest dims (the engine's own lighting). Technical puts the spec beside the map
 * in one split (key `tplan`) whose panes widen or fold; a piece on the map opens its file there. In Simple a press on a page
 * zooms the map into it (plan-page-zoom.tsx): the page's diagram, and what is said next is about that page.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MapData, PieceState } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Split } from '@/components/kiln/split';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useSpecDoc } from '@/components/studio/spec/use-spec-doc';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { usePlan } from '@/components/studio/thread/plan';
import type { PlanRun } from '@/components/studio/thread/plan-run';
import { useTicks } from '@/components/studio/thread/runs';
import { useSpecModel } from '@/lib/studio/api';
import { useDetailChoice, type Detail } from '@/lib/studio/detail';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { useSplits } from '@/hooks/use-split';
import { FollowSwitch } from '@/components/studio/workspace/follow-switch';
import type { View } from '@/lib/studio/views';
import { PlanPageZoom, type Picked } from './plan-page-zoom';
import { PlanSpecPanel, type SpecPick } from './plan-spec-panel';
import { Unreadable } from './unreadable';
import './plan-view.css';

const MAP_LABEL = 'The plan, on the map of how the app flows';
const SITE_MAP_LABEL = 'The plan, on the map of the site: its pages under the home page';
const made = (s?: PieceState) => s === 'planned' || s === 'built';
const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${s % 60}s`;

/** What is made so far: pages planned, things begun, the details of the things made. */
function tally(d: MapData | null, pieces: Record<string, PieceState>) {
  if (!d) return [0, 0, 0];
  return [
    d.nodes.filter((n) => made(pieces[n.id])).length,
    d.records.filter((r) => (pieces[`rec:${r.id}`] ?? 'raw') !== 'raw').length,
    d.records.filter((r) => made(pieces[`rec:${r.id}`])).reduce((n, r) => n + r.cols.length, 0),
  ];
}
/** A website's: pages made, their sections, the forms begun (site-plan.html). */
function siteTally(d: MapData | null, pieces: Record<string, PieceState>) {
  if (!d) return [0, 0, 0];
  const pages = d.nodes.filter((n) => made(pieces[n.id]));
  return [pages.length, pages.reduce((n, p) => n + p.secs.length, 0), d.records.filter((r) => (pieces[`rec:${r.id}`] ?? 'raw') !== 'raw').length];
}
const UNITS: Record<'simple' | 'technical', [string, string][]> = {
  simple: [['page', 'pages'], ['kind of thing', 'kinds of things'], ['detail', 'details']],
  technical: [['route', 'routes'], ['table', 'tables'], ['column', 'columns']],
};
const SITE_UNITS: Record<'simple' | 'technical', [string, string][]> = {
  simple: [['page', 'pages'], ['section', 'sections'], ['form', 'forms']],
  technical: [['route', 'routes'], ['section', 'sections'], ['form', 'forms']],
};

/** How long Studio has been planning. */
function Clock({ from }: { from: string | null | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  return <span className="s-plan-clock k-num">{fmt(from ? Math.max(0, Math.round((now - Date.parse(from)) / 1000)) : 0)}</span>;
}


/** The panel's head: what Studio is doing and how much is made. It follows the run's every tick; nothing else in the panel does. */
function Head({ run, data, detail, startedAt, site }: { run: PlanRun | null; data: MapData; detail: Detail; startedAt?: string | null; site: boolean }) {
  useTicks(run);
  const stopped = !!run && !run.outcome?.ok && (run.halted || run.cancelled);
  const state = !run ? null : run.outcome?.ok ? 'ready' : stopped ? 'stopped' : run.outcome ? 'failed' : 'running';
  const counts = site ? siteTally(data, run?.pieces ?? {}) : tally(data, run?.pieces ?? {}), units = (site ? SITE_UNITS : UNITS)[detail];
  return (
    <header className="k-briefpanel__head s-plan-head">
      <h2 className="k-sr">Plan</h2>
      <div className="s-plan-state" data-state={state ?? ''}>
        <span className="s-plan-state__run"><span className="k-live s-plan-state__live" aria-hidden="true" /><span>Planning</span>{state === 'running' && <Clock from={startedAt} />}</span>
        <span className="s-plan-state__stop"><Icon name="stop" size="sm" className="s-plan-state__stop-i" /><span>Stopped</span></span>
        <span className="s-plan-state__fail"><Icon name="warning-circle" size="sm" className="s-plan-state__fail-i" /><span>Needs a fix</span></span>
        <span className="s-plan-state__ready"><Icon name="check" size="sm" /><span>Plan ready</span></span>
      </div>
      <span className="k-briefpanel__meta s-plan-counts" aria-live="off" data-trunc data-k-fade>
        {counts.map((n, i) => <span key={i}>{i > 0 && ' · '}<span className="k-num">{n}</span> {units[i][n === 1 ? 0 : 1]}</span>)}
      </span>
      <FollowSwitch />
    </header>
  );
}

export default function PlanView({ slug }: { slug: string; view: View }) {
  const { project: p, cinder, detail, setAbout, focusComposer, say } = useWorkspace();
  const site = p?.kind === 'SITE';   // a website's plan is the same view over a tree: its pages under the home page, its forms in the band
  const plan = usePlan();
  useSiteFonts([plan.look?.type.heading, plan.look?.type.body]);
  const newest = plan.newest, run = newest?.run ?? null, data = plan.map;
  const [map, setMap] = useState<FlowMapEngine | null>(null);   // as state: a map made again (StrictMode's second mount) gets the run too
  const spec = useRef<SpecPick>(null);
  const splits = useSplits();
  const asked = useDetailChoice();
  // in Simple a press on a page zooms the map into it (plan-page-zoom.tsx), and the composer's chip says the words are about it
  const [drill, setDrill] = useState<{ id: string; key: boolean; pick?: Picked | null } | null>(null);
  if (drill && detail !== 'simple') setDrill(null);
  const opened = drill ? data?.nodes.find((n) => n.id === drill.id) : undefined;
  const openedId = opened?.id, openedName = opened?.name, sec = (opened && drill?.pick?.id) || null, part = (opened && drill?.pick?.label) || '';
  useEffect(() => { setAbout(openedId && openedName ? { id: openedId, title: openedName, ...(sec ? { sec, part } : {}) } : null); }, [setAbout, openedId, openedName, sec, part]);
  const { data: model } = useSpecModel(slug, !!drill && !site);   // the plan's workflows, roles and choices, for the page that is open
  useEffect(() => () => setAbout(null), [setAbout]);
  useSpecDoc(slug, !!p && !site && asked === 'technical');   // the spec panel's own reads, begun at the press of Technical (not before: a plan that never shows the spec never asks for it): it arrives with its document, not filling in a beat later at full opacity

  // the newest run drives the map: a map drawn again (new data, Simple ↔ Technical, another run) is brought up to date at once
  useLayoutEffect(() => {
    run?.attach(map, cinder);
    return () => run?.attach(null, null);
  }, [run, map, data, cinder, detail]);

  if (!p || !data) {
    return <div className="k-briefpanel s-plan-panel"><header className="k-briefpanel__head s-plan-head"><h2 className="k-sr">Plan</h2></header><PanelState thing="The plan" read={plan.read} /></div>;
  }

  const tech = detail === 'technical' && !site;
  const onPick = (key: string) => {
    if (detail === 'technical') { if (spec.current?.pick(key)) splits.find((s) => s.key === 'tplan')?.open('b', true); }
    else if (key.startsWith('node:')) setDrill({ id: key.slice(5), key: window.Kiln.byKey() });
  };
  const flow = <FlowMap ref={setMap} data={data} stage="plan" state={run?.pieces ?? 'raw'} look={data.look ?? null} onPick={onPick} />;
  const label = site ? SITE_MAP_LABEL : MAP_LABEL;

  return (
    <div className="k-briefpanel s-plan-panel">
      <Head run={run} data={data} detail={detail} startedAt={newest?.job.startedAt} site={site} />
      <div className="s-panel-body">
      <StaleNotice thing="The plan" read={plan.read} />
      {/* one Split in Simple and in Technical (the spec is its second pane, only in Technical): the map is not made again for the switch */}
      <Split
        className="s-plan-body"
        opts={{
          key: 'tplan', label: 'Resize the map and the spec', kind: 'line', def: 'calc(100% - 361px)', min: { a: 560, b: 320 },
          fold: { a: { icon: 'flow-arrow', label: 'Map' }, b: { icon: 'file-text', label: 'Spec' } },
        }}
        a={{ className: opened ? 's-plan-map s-plan-map--zoom' : 's-plan-map', label, live: !!run?.live, fade: 'veil', children: <>
          {flow}{!tech && <Unreadable open={plan.unreadable} />}
          {opened && drill && <PlanPageZoom slug={slug} data={data} node={opened} model={model} picked={drill.pick ?? null} onPick={(pick) => { setDrill({ ...drill, pick }); if (pick) focusComposer(); }} onSay={say} piece={() => map?.node(opened.id) ?? null} mapRoot={() => map?.root ?? null} instant={drill.key} onClose={() => setDrill(null)} onOpen={(id) => setDrill({ id, key: drill.key })} />}
        </> }}
        b={tech ? { className: 's-plan-spec', label: 'Spec', fade: true, children: <PlanSpecPanel key={slug} ref={spec} slug={slug} data={data} /> } : undefined}
      />
      </div>
    </div>
  );
}
