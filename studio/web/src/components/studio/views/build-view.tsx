'use client';

/**
 * The Build view (building.html, first-build.html, needs-help.html, technical-build.html; planning.html and technical-plan.html,
 * now that the plan is made in the build): the map from the interview, where Studio plans and builds in one turn of work. The
 * newest plan (thread/plan.tsx) and the build that follows it (thread/build.tsx: `?job=` one of them, else the newest) drive one
 * map. It starts as the Brief's canvas (lib/studio/brief/canvas.ts: what the Brief view drew at Approve, planned and wearing its
 * look); what the plan changes fires and cools, the pages take their places as the site map lands, and each page
 * then fills with the page in the app's own look as it is written, part by part, then cools; a page it couldn't finish keeps the
 * danger edge. Which run draws a piece is build-run.ts `buildHas`; the character is the plan's until the first page is written,
 * then the build's. The head says what Studio is doing (Building and one clock from Approve, Ready to build for a plan that waits,
 * Stopped, Didn't finish, Live) and how much the build has made, and offers Open the app once it runs. In Simple a press on a page
 * zooms the map into it (plan-page-zoom.tsx): the page's diagram, and what is said next is about that page. Technical puts a pane
 * beside the map in one split (key `tbuild`) whose panes widen or fold: the checks and the log, or the spec (an app's), switched in
 * its head; a piece on the map opens its file in the spec.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { miniWho, type MapData, type MapNode } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Split } from '@/components/kiln/split';
import { miniHTML } from '@/components/studio/build/mini';
import { fitMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { FollowSwitch } from '@/components/studio/workspace/follow-switch';
import { FlowMap } from '@/components/studio/map/flow-map';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { useBuild, type Turn } from '@/components/studio/thread/build';
import { buildHas, type BuildRun } from '@/components/studio/thread/build-run';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { usePlan } from '@/components/studio/thread/plan';
import type { PlanRun } from '@/components/studio/thread/plan-run';
import { useTicks } from '@/components/studio/thread/runs';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { builtAfter } from '@/lib/studio/one-run';
import { PLAN_GAP } from '@/lib/studio/views';
import { useSpecModel } from '@/lib/studio/api';
import type { Detail } from '@/lib/studio/detail';
import { siteSize } from '@/lib/studio/site-plan';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { useSplits } from '@/hooks/use-split';
import { BuildTechPanel } from './build-tech-panel';
import { PlanPageZoom, type Picked } from './plan-page-zoom';
import { PlanSpecPanel, type SpecPick } from './plan-spec-panel';
import { Unreadable } from './unreadable';
import './build-view.css';
import './plan-view.css';

const MAP_LABEL = 'The build, on the map of how the app flows';
const SITE_MAP_LABEL = 'The build, on the map of the site: its pages under the home page';
const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${Math.floor(s % 60)}s`;
const secsOf = (from?: string | null, to?: string | number | null) => (from ? Math.max(0, ((typeof to === 'number' ? to : to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 1000) : 0);
const noSub = () => () => {};

/** How long Studio has been at it: from Approve, the plan and the build being one turn of work. */
function Clock({ from }: { from: string | null | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  return <span className="s-build-clock k-num">{fmt(secsOf(from, now))}</span>;
}

/**
 * The panel's head: what Studio is doing, how much the build has made, and Open the app once it runs. It follows both runs' every tick.
 * `plan`: the plan of this turn, while it is on the map (with its job, whose start is the turn's).
 */
function Head({ run, job, plan, turn, data, detail, project: p, onOpen }: { run: BuildRun | null; job: Job | null; plan: { run: PlanRun; job: Job } | null; turn: Turn | null; data: MapData | null; detail: Detail; project: Project | undefined; onOpen: () => void }) {
  useTicks(run);
  useTicks(plan?.run);
  useGoogleFonts([run?.design?.fonts.headingFamily, run?.design?.fonts.bodyFamily]);   // the pages are drawn in the app's own faces
  const site = p?.kind === 'SITE', pr = plan?.run;
  const planOver = !!pr && !pr.outcome?.ok && (pr.halted || pr.cancelled || !!pr.outcome);   // a plan that stopped or failed ends the turn, whatever its build has heard yet
  const state = planOver && (!run || run.live) ? (pr.halted || pr.cancelled ? 'stopped' : 'failed')
    : run ? (run.outcome?.ok ? 'done' : run.cancelled ? 'stopped' : run.outcome ? 'failed' : 'running')
    : pr ? (pr.outcome?.ok && p?.status === 'SPEC_READY' ? 'ready' : 'running')   // a plan that passed waits for its build only once it is truly waiting (views.ts `shown`)
    : null;
  const tech = detail === 'technical', start = job?.startedAt;   // this run's own time: a wait before Fix it for me doesn't count
  const from = plan ? plan.job.startedAt ?? plan.job.createdAt : start;   // the turn began at Approve, with its plan
  const pages = run?.pages.length || data?.nodes.length || 0, made = run?.pages.filter((x) => x.show === 'built').length ?? 0;
  const things = data?.records.length ?? 0, took = fmt(secsOf(start, job?.endedAt));
  // what the turn cost: every run of its build and the plan it was started from. Not the look, which is made while the brief is written, before Approve, and kept for every build of that brief
  const cost = (turn?.runs.reduce((c, x) => c + x.job.costUsd, 0) ?? 0) + (plan?.job.costUsd ?? 0);
  const n = (x: number | string) => <span className="k-num">{x}</span>;
  const size = tech ? <>{n(pages)} routes<span className="s-build-c-more"> · {n(things)} {site ? 'forms' : 'tables'}</span></>
    : <>{n(pages)} pages<span className="s-build-c-more"> · {n(things)} {site ? (things === 1 ? 'form' : 'forms') : 'kinds of things'}</span></>;
  // a website's plan that waits is counted as its plan was: pages, their sections, its forms
  const secs = siteSize(data).sections;
  const ready = site ? <>{n(pages)} {tech ? 'routes' : 'pages'} · {n(secs)} {secs === 1 ? 'section' : 'sections'} · {n(things)} {things === 1 ? 'form' : 'forms'}</> : size;
  return (
    <header className="k-briefpanel__head s-build-head">
      <h2 className="k-sr">Build</h2>
      <div className="s-build-state" data-state={state ?? ''}>
        <span className="s-build-state__run"><span className="k-live s-build-state__live" aria-hidden="true" /><span>Building</span>{state === 'running' && <Clock from={from} />}</span>
        <span className="s-build-state__ready"><Icon name="list-checks" size="sm" className="s-build-state__ready-i" /><span>Ready to build</span></span>
        <span className="s-build-state__stop"><Icon name="stop" size="sm" className="s-build-state__stop-i" /><span>Stopped</span></span>
        <span className="s-build-state__fail"><Icon name="warning-circle" size="sm" className="s-build-state__fail-i" /><span>Didn’t finish</span></span>
        <span className="s-build-state__done"><Icon name="check-circle" size="sm" className="s-build-state__done-i" /><span>Live</span></span>
      </div>
      <span className="k-briefpanel__meta s-build-counts" aria-live="off" data-trunc data-k-fade>
        {state === 'ready' ? ready
          : state !== 'done' ? <>{n(made)} of {n(pages)} {tech ? 'routes' : 'pages'}</>
          : tech ? <>{size}<span className="s-build-c-time"> · {n(took)}</span><span className="s-build-c-more"> · {n(`$${cost.toFixed(2)}`)}</span></>
          : <>{size}<span className="s-build-c-time"> · <span className="s-build-c-in">built in </span>{n(took)}</span></>}
      </span>
      <FollowSwitch />
      {state === 'done' && <button type="button" className="k-btn k-btn--primary k-btn--sm s-build-open" onClick={onOpen}><span className="k-btn__label">{site ? 'Open the site' : 'Open the app'}</span></button>}
    </header>
  );
}

export default function BuildView() {
  const { slug, project, cinder, detail, setView, setAbout, focusComposer, say } = useWorkspace();
  const site = project?.kind === 'SITE';   // a website builds on the same map, a tree: each page node fills with its sections as they are written
  const plan = usePlan(), build = useBuild();
  useSiteFonts([plan.look?.type.heading, plan.look?.type.body]);
  const asked = useSearchParams().get('job');
  const entry = (asked ? build.runs.find((x) => x.job.id === asked) : null) ?? build.newest;
  const turn = (entry && build.turns.find((t) => t.runs.includes(entry))) ?? null;
  // the plan on the map with the build: one made in the same run (the turn's first build follows it, `ref`), or a newer one being
  // made before its build (a brief with no skeleton, a change to the plan): then the build before it is not this turn's
  const newestPlan = plan.newest;
  const ahead = !!newestPlan && !asked && (!entry || newestPlan.job.number > entry.job.number);
  const first = turn?.runs[0].job;
  // the turn's plan: the one its first build follows (`ref`), or the one that build was started from by itself as it passed (no `ref`: one clock all the same)
  const planned = newestPlan && (ahead || first?.ref === newestPlan.job.id || builtAfter(first, newestPlan.job, PLAN_GAP)) ? newestPlan : null;
  const shownBuild = ahead ? null : entry;
  // an app's build made the old way, in two steps, keeps its picture: the plan it was made from draws only what the build has not begun (as the plan left it,
  // never raw), and is not this turn's (its clock, its cost)
  const beside = planned ?? (site || asked ? null : newestPlan);
  const run = shownBuild?.run ?? null, pr = beside?.run ?? null, data = plan.map;
  useGoogleFonts(site ? [] : [data?.look?.head, data?.look?.body]);   // the pages wear the app's look in its own faces from the first frame, as the Brief view drew them
  // the map's engine as state, not a ref: a map made again (a remount, StrictMode's second mount) brings everything to the new one
  const [map, setMap] = useState<FlowMapEngine | null>(null);
  const spec = useRef<SpecPick>(null);
  const splits = useSplits();
  // Technical's pane: the checks and the log, or the spec (an app's; its reads begin the first time it is shown, and it is kept once shown)
  const [side, setSide] = useState<'checks' | 'spec'>('checks');
  const [specShown, setSpecShown] = useState(false);
  if (side === 'spec' && !specShown) setSpecShown(true);
  const [pick, setPick] = useState<string | null>(null);   // a piece pressed before the spec was there: it opens when the spec is

  // in Simple a press on a page zooms the map into it (plan-page-zoom.tsx), and the composer's chip says the words are about it
  const [drill, setDrill] = useState<{ id: string; key: boolean; pick?: Picked | null } | null>(null);
  if (drill && detail !== 'simple') setDrill(null);
  const opened = drill ? data?.nodes.find((n) => n.id === drill.id) : undefined;
  const openedId = opened?.id, openedName = opened?.name, sec = (opened && drill?.pick?.id) || null, part = (opened && drill?.pick?.label) || '';
  useEffect(() => { setAbout(openedId && openedName ? { id: openedId, title: openedName, ...(sec ? { sec, part } : {}) } : null); }, [setAbout, openedId, openedName, sec, part]);
  useEffect(() => () => setAbout(null), [setAbout]);

  // each page is drawn in the app's own look with what the plan knows: the app's name, its lanes' menus, who signs in, the records;
  // the same read gives a zoomed page the plan's workflows, roles and choices
  const { data: model } = useSpecModel(slug, !site);
  const demo = model?.seed.demo;
  const ctx = useMemo((): MiniCtx | null => (data && !site ? { app: project?.name ?? data.name, data, tech: detail === 'technical', ...miniWho(data, demo) } : null), [data, demo, project?.name, detail, site]);
  const draw = useCallback((node: MapNode, parts: MiniPart[]) => (ctx ? miniHTML(node, parts, ctx) : ''), [ctx]);

  // the plan has the character until the build writes its first page, then the build has it
  const writing = useSyncExternalStore(run?.subscribe ?? noSub, () => !!run?.pages.some((x) => x.show !== 'raw'), () => false);
  const planLeads = !!pr && !writing;
  // both runs drive the map: a map drawn again (new data, Simple ↔ Technical, another run, the character changing hands) is brought up to date at once, in one go
  useLayoutEffect(() => {
    const go = () => {
      pr?.attach(map, planLeads ? cinder : null, run ? (id) => buildHas(run, id) : undefined, planLeads);
      run?.attach(map, planLeads ? null : cinder, site ? null : draw, !!pr);
    };
    if (map) map.dress(go); else go();
    return () => { pr?.attach(null, null); run?.attach(null, null); };
  }, [run, pr, map, data, cinder, draw, site, planLeads, detail]);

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

  // a piece pressed in Technical opens its file in the spec, once the spec is there
  useEffect(() => {
    if (!pick || !spec.current) return;
    setPick(null);
    spec.current.pick(pick);
  }, [pick, specShown]);
  // the spec says when a press found a file: the pane goes to it then (and unfolds), and not before
  const showSpec = useCallback(() => { setSide('spec'); splits.find((s) => s.key === 'tbuild')?.open('b', true); }, [splits]);

  const head = <Head run={run} job={shownBuild?.job ?? null} plan={planned} turn={ahead ? null : turn} data={data} detail={detail} project={project} onOpen={() => setView('app')} />;
  if (!project || !data) return <div className="k-briefpanel s-build-panel">{head}<PanelState thing="The build" read={plan.read} /></div>;

  const tech = detail === 'technical', specs = tech && !site;   // a website's plan has no spec files: its Technical pane is the checks and the log
  const onPick = (key: string) => {
    if (tech) { if (specs) { setSpecShown(true); setPick(key); } }
    else if (key.startsWith('node:')) setDrill({ id: key.slice(5), key: window.Kiln.byKey() });
  };
  const flow = <FlowMap ref={setMap} data={data} stage="build" state="raw" look={data.look ?? null} content={(n) => run?.content(n.id) ?? null} onPick={onPick} />;
  const onSpec = specs && side === 'spec';
  return (
    <div className="k-briefpanel s-build-panel">
      {head}
      <div className="s-panel-body">
      <StaleNotice thing="The build" read={plan.read} />
      {/* one Split in Simple and in Technical (the checks, the log and the spec are its second pane, only in Technical): the map is not made again for the switch */}
      <Split
        className="s-build-body"
        opts={{
          key: 'tbuild', label: onSpec ? 'Resize the map and the spec' : 'Resize the map and the checks', kind: 'line', def: 'calc(100% - 361px)', min: { a: 480, b: 320 },
          fold: { a: { icon: 'flow-arrow', label: 'Map' }, b: onSpec ? { icon: 'file-text', label: 'Spec' } : { icon: 'list-checks', label: 'Checks and log' } },
        }}
        a={{ className: opened ? 's-build-map s-build-map--zoom' : 's-build-map', label: site ? SITE_MAP_LABEL : MAP_LABEL, live: !!(pr?.live || run?.live), fade: 'veil', children: <>
          {flow}<Unreadable open={plan.unreadable} />
          {opened && drill && <PlanPageZoom slug={slug} data={data} node={opened} model={site ? null : model} picked={drill.pick ?? null} onPick={(p) => { setDrill({ ...drill, pick: p }); if (p) focusComposer(); }} onSay={say} piece={() => map?.node(opened.id) ?? null} mapRoot={() => map?.root ?? null} instant={drill.key} onClose={() => setDrill(null)} onOpen={(id) => setDrill({ id, key: drill.key })} />}
        </> }}
        b={tech ? {
          className: onSpec ? 's-build-side s-build-side--spec' : 's-build-side', label: onSpec ? 'Spec' : 'Checks and log', live: !!run?.live, fade: true, children: <>
            {specs && (
              <header className="s-build-side__head">
                <Seg label="Show" size="sm">
                  <SegItem pressed={side === 'checks'} onClick={() => setSide('checks')}>Checks and log</SegItem>
                  <SegItem pressed={side === 'spec'} onClick={() => setSide('spec')}>Spec</SegItem>
                </Seg>
              </header>
            )}
            <div className="s-build-checks"><BuildTechPanel run={run} site={site} /></div>
            {specs && specShown && <PlanSpecPanel key={slug} ref={spec} slug={slug} data={data} onOpen={showSpec} />}
          </>,
        } : undefined}
      />
      </div>
    </div>
  );
}
