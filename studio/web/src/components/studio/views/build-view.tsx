'use client';

/**
 * The Build view (building.html, first-build.html, needs-help.html, technical-build.html): the map from the plan at the build
 * stage, in the same places, where Studio builds. A build (thread/build.tsx: `?job=` one of them, else the newest) drives it:
 * each page node fills with the page in the app's own look as it is written, part by part, then cools; a page it couldn't
 * finish keeps the danger edge. The head says what Studio is doing (Building and a clock, Stopped, Didn't finish, Live) and
 * how much is made, and offers Open the app once it runs. Technical puts the checks and the log beside the map in one split
 * (key `tbuild`) whose panes widen or fold.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { miniWho, type MapData, type MapNode } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Split } from '@/components/kiln/split';
import { miniHTML } from '@/components/studio/build/mini';
import { fitMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { FollowSwitch } from '@/components/studio/workspace/follow-switch';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useBuild, type Turn } from '@/components/studio/thread/build';
import type { BuildRun } from '@/components/studio/thread/build-run';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { usePlan } from '@/components/studio/thread/plan';
import { useTicks } from '@/components/studio/thread/runs';
import type { Job } from '@/lib/mock/studio/schemas';
import { useSpecModel } from '@/lib/studio/api';
import type { Detail } from '@/lib/studio/detail';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { BuildTechPanel } from './build-tech-panel';
import { Unreadable } from './unreadable';
import './build-view.css';

const MAP_LABEL = 'The build, on the map of how the app flows';
const SITE_MAP_LABEL = 'The build, on the map of the site: its pages under the home page';
const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${Math.floor(s % 60)}s`;
const secsOf = (from?: string | null, to?: string | number | null) => (from ? Math.max(0, ((typeof to === 'number' ? to : to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 1000) : 0);

/** How long Studio has been building. */
function Clock({ from }: { from: string | null | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  return <span className="s-build-clock k-num">{fmt(secsOf(from, now))}</span>;
}

/** The panel's head: what Studio is doing, how much is made, and Open the app once it runs. It follows the run's every tick. */
function Head({ run, job, turn, data, detail, site, onOpen }: { run: BuildRun | null; job: Job | null; turn: Turn | null; data: MapData | null; detail: Detail; site: boolean; onOpen: () => void }) {
  useTicks(run);
  useGoogleFonts([run?.design?.fonts.headingFamily, run?.design?.fonts.bodyFamily]);   // the pages are drawn in the app's own faces
  const state = !run ? null : run.outcome?.ok ? 'done' : run.cancelled ? 'stopped' : run.outcome ? 'failed' : 'running';
  const tech = detail === 'technical', start = job?.startedAt;   // this run's own time: a wait before Fix it for me doesn't count
  const pages = run?.pages.length || data?.nodes.length || 0, made = run?.pages.filter((p) => p.show === 'built').length ?? 0;
  const things = data?.records.length ?? 0, took = fmt(secsOf(start, job?.endedAt));
  const cost = turn?.runs.reduce((c, x) => c + x.job.costUsd, 0) ?? 0;   // what the whole build cost, every run of it
  const n = (x: number | string) => <span className="k-num">{x}</span>;
  return (
    <header className="k-briefpanel__head s-build-head">
      <h2 className="k-sr">Build</h2>
      <div className="s-build-state" data-state={state ?? ''}>
        <span className="s-build-state__run"><span className="k-live s-build-state__live" aria-hidden="true" /><span>Building</span>{state === 'running' && <Clock from={start} />}</span>
        <span className="s-build-state__stop"><Icon name="stop" size="sm" className="s-build-state__stop-i" /><span>Stopped</span></span>
        <span className="s-build-state__fail"><Icon name="warning-circle" size="sm" className="s-build-state__fail-i" /><span>Didn’t finish</span></span>
        <span className="s-build-state__done"><Icon name="check-circle" size="sm" className="s-build-state__done-i" /><span>Live</span></span>
      </div>
      <span className="k-briefpanel__meta s-build-counts" aria-live="off" data-trunc data-k-fade>
        {state !== 'done' ? <>{n(made)} of {n(pages)} {tech ? 'routes' : 'pages'}</>
          : tech ? <>{n(pages)} routes<span className="s-build-c-more"> · {n(things)} {site ? 'forms' : 'tables'}</span> · {n(took)}<span className="s-build-c-more"> · {n(`$${cost.toFixed(2)}`)}</span></>
          : <>{n(pages)} pages<span className="s-build-c-more"> · {n(things)} {site ? (things === 1 ? 'form' : 'forms') : 'kinds of things'}</span><span className="s-build-c-time"> · <span className="s-build-c-in">built in </span>{n(took)}</span></>}
      </span>
      <FollowSwitch />
      {state === 'done' && <button type="button" className="k-btn k-btn--primary k-btn--sm s-build-open" onClick={onOpen}><span className="k-btn__label">{site ? 'Open the site' : 'Open the app'}</span></button>}
    </header>
  );
}

export default function BuildView() {
  const { slug, project, cinder, detail, setView } = useWorkspace();
  const site = project?.kind === 'SITE';   // a website builds on the same map: each page node fills with its sections as they are written
  const plan = usePlan(), build = useBuild();
  useSiteFonts([plan.look?.type.heading, plan.look?.type.body]);
  const asked = useSearchParams().get('job');
  const entry = (asked ? build.runs.find((x) => x.job.id === asked) : null) ?? build.newest;
  const run = entry?.run ?? null, data = plan.map;
  const turn = (entry && build.turns.find((t) => t.runs.includes(entry))) ?? null;
  // the map's engine as state, not a ref: a map made again (a remount, StrictMode's second mount) brings everything to the new one
  const [map, setMap] = useState<FlowMapEngine | null>(null);

  // each page is drawn in the app's own look with what the plan knows: the app's name, its lanes' menus, who signs in, the records
  const { data: model } = useSpecModel(slug, !site);
  const demo = model?.seed.demo;
  const ctx = useMemo((): MiniCtx | null => (data && !site ? { app: project?.name ?? data.name, data, tech: detail === 'technical', ...miniWho(data, demo) } : null), [data, demo, project?.name, detail, site]);
  const draw = useCallback((node: MapNode, parts: MiniPart[]) => (ctx ? miniHTML(node, parts, ctx) : ''), [ctx]);

  // the run drives the map: a map drawn again (new data, Simple ↔ Technical, another run) is brought up to date at once
  useLayoutEffect(() => {
    run?.attach(map, cinder, site ? null : draw);
    return () => run?.attach(null, null);
  }, [run, map, data, cinder, draw, site]);

  // each page fills its slot: scaled as a slot appears or its page is drawn again (the engine's render, a part written), and as it resizes
  useLayoutEffect(() => {
    if (!map || site) return;   // a website's pages are the engine's own sections, which size themselves
    const ro = new ResizeObserver((es) => es.forEach((e) => fitMini(e.target as HTMLElement)));
    const mo = new MutationObserver((ms) => {
      const fitted = new Set<Element>();   // (a slot with many records of change is fitted once)
      for (const m of ms) {
        const slot = (m.target as Element).closest?.('.s-fm-node__slot');
        if (slot && !fitted.has(slot)) { fitted.add(slot); fitMini(slot as HTMLElement); }
      }
      // a slot drawn again is a new element: it is fitted now, in the task that drew it (the swap, hidden by the dip), not by the observer's first call in the frame after it
      map.board.querySelectorAll<HTMLElement>('.s-fm-node__slot').forEach((s) => { ro.observe(s); if (!s.style.getPropertyValue('--mini-s')) fitMini(s); });
    });
    mo.observe(map.board, { childList: true, subtree: true });
    map.board.querySelectorAll<HTMLElement>('.s-fm-node__slot').forEach((s) => ro.observe(s));
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [map, site]);

  const head = <Head run={run} job={entry?.job ?? null} turn={turn} data={data} detail={detail} site={site} onOpen={() => setView('app')} />;
  if (!data) return <div className="k-briefpanel s-build-panel">{head}<PanelState thing="The build" read={plan.read} /></div>;

  const flow = <FlowMap ref={setMap} data={data} stage="build" state="raw" look={data.look ?? null} content={(n) => run?.content(n.id) ?? null} />;
  return (
    <div className="k-briefpanel s-build-panel">
      {head}
      <div className="s-panel-body">
      <StaleNotice thing="The build" read={plan.read} />
      {/* one Split in Simple and in Technical (the checks are its second pane, only in Technical): the map is not made again for the switch */}
      <Split
        className="s-build-body"
        opts={{
          key: 'tbuild', label: 'Resize the map and the checks', kind: 'line', def: 'calc(100% - 361px)', min: { a: 480, b: 320 },
          fold: { a: { icon: 'flow-arrow', label: 'Map' }, b: { icon: 'list-checks', label: 'Checks and log' } },
        }}
        a={{ className: 's-build-map', label: site ? SITE_MAP_LABEL : MAP_LABEL, fade: 'veil', children: <>{flow}<Unreadable open={plan.unreadable} /></> }}
        b={detail === 'technical' ? { className: 's-build-side', label: 'Checks and log', live: !!run?.live, fade: true, children: <BuildTechPanel run={run} site={site} /> } : undefined}
      />
      </div>
    </div>
  );
}
