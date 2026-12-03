'use client';

/**
 * The Build view (building.html, first-build.html, needs-help.html, technical-build.html; planning.html and technical-plan.html,
 * now that the plan is made in the build): where Studio plans and builds in one turn of work. The newest plan (thread/plan.tsx)
 * and the build that follows it (thread/build.tsx: `?job=` one of them, else the newest) are one turn, told in the thread.
 * An app's is performed on the canvas (build-canvas.tsx, one-canvas design §3.8): it starts as the world the Brief view drew at
 * Approve, and plays what is new (the site map landing, the pages written live, the launch); its scenes are the head, in place of
 * the counts. A website's is its own film (site-stage.tsx, on lib/studio/theater/use-site-film.ts): Design, Site map, Pages (a board of page cards with a crew, beside the
 * running site), Launch; its scenes are the head too. The head says
 * what Studio is doing (build-header.tsx: an app's is the stage's progress across the top, its steps, the line of what is happening, the clock, Stop and Show chat;
 * Building, Ready to build for a plan that waits, Stopped, Didn't finish, Live) and offers Open the app once it runs. In Simple a page's Open (in what the canvas says of it when it is pressed) zooms into it (plan-page-zoom.tsx), starting
 * from its card: the page's diagram, and what is said next is about that page; minimized, it is a chip at the canvas's foot. Technical puts a pane beside the canvas in one split (key
 * `tbuild`) whose panes widen or fold: the checks and the log, or the spec (an app's), switched in its head; a piece pressed opens
 * its file in the spec.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { kebab } from 'studio-shared';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Split } from '@/components/kiln/split';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { useBuild } from '@/components/studio/thread/build';
import { PanelState, StaleNotice } from '@/components/studio/states/states';
import { usePlan } from '@/components/studio/thread/plan';
import { useTicks } from '@/components/studio/thread/runs';
import { builtAfter } from '@/lib/studio/one-run';
import { PLAN_GAP } from '@/lib/studio/views';
import { useSpecModel } from '@/lib/studio/api';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import type { SiteScene } from '@/lib/studio/theater/site-director';
import { useSiteFilm } from '@/lib/studio/theater/use-site-film';
import { useSplits } from '@/hooks/use-split';
import { BuildCanvas, useBuildStage, type Picked as Aim } from './build-canvas';
import { BuildHeader, stateOf } from './build-header';
import { BuildTechPanel } from './build-tech-panel';
import { AppStage, STUDIO_SCENES, studioOf } from './pages-studio';
import { PlanPageZoom, type Picked } from './plan-page-zoom';
import { PlanSpecPanel, type SpecPick } from './plan-spec-panel';
import { SiteStage } from './site-stage';
import { Unreadable } from './unreadable';
import { TheaterDebug } from '@/components/studio/theater/debug-panel';
import './build-view.css';
import './plan-view.css';

const MAP_LABEL = 'The build, on the canvas of the app: its database, demo data, look and pages';
const SITE_MAP_LABEL = 'The build of the site: its design, site map, pages and launch';

/** How long a build watched to its end stays on its Ready before the Site tab opens (ms). */
const OPEN_AFTER_MS = 1500;

export default function BuildView() {
  const { slug, project, cinder, detail, setView, setAbout, focusComposer, say } = useWorkspace();
  const site = project?.kind === 'SITE';   // a website builds on the same map, a tree: each page node fills with its sections as they are written
  const plan = usePlan(), build = useBuild();
  useSiteFonts([plan.look?.type.heading, plan.look?.type.body]);
  const q = useSearchParams(), asked = q.get('job');
  const debug = q.get('theater') === 'debug';   // a developer's readout of the film over its stage (theater/debug-panel.tsx)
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
  const spec = useRef<SpecPick>(null);
  const splits = useSplits();
  // Technical's pane: the checks and the log, or the spec (an app's; its reads begin the first time it is shown, and it is kept once shown)
  const [side, setSide] = useState<'checks' | 'spec'>('checks');
  const [specShown, setSpecShown] = useState(false);
  if (side === 'spec' && !specShown) setSpecShown(true);
  const [pick, setPick] = useState<string | null>(null);   // a piece pressed before the spec was there: it opens when the spec is

  // an app's build is performed on the canvas (build-canvas.tsx): the plan on it and the turn's builds, up to the one shown; the camera is the
  // build's until the person picks a scene in the head, or moves it themselves
  const app = !!project && !site;
  const builds = useMemo(() => (shownBuild && turn ? turn.runs.slice(0, turn.runs.indexOf(shownBuild) + 1).map((x) => x.job) : []), [shownBuild, turn]);
  const stage = useBuildStage({ slug, project, plan: beside?.job ?? null, builds, on: app });
  // a website's build is performed on its own stage (site-stage.tsx): its plan and the turn's builds on the film's clock; its scenes are the head
  const film = useSiteFilm({ slug, project, spec: site ? planned?.job ?? newestPlan?.job ?? null : null, builds, on: site });
  const [sitePick, setSitePick] = useState<SiteScene | null>(null);
  const [aim, setAim] = useState<Aim>(null);
  const [follow, setFollow] = useState(true);
  // the stage is the canvas (the database, the demo data, the look) or the Pages Studio (the site map, the pages, the launch): the build's own place
  // (`studioOf`), unless the person picked a step of the other one in the head; a step of the studio picked while the build is there follows the build
  const state = stateOf(run, planned?.run, project);
  // a build watched to its end opens what it made (the Site tab) a moment after it is ready: a website once its film has reached Ready, an app once it
  // has passed. One opened when it had already finished stays here (2026-12-04)
  const working = site ? film?.mode === 'live' && film.frame.end === 'running' : state === 'running';
  const finished = site ? film?.mode === 'live' && film.frame.end === 'ready' : state === 'done';
  const watched = useRef(false);
  useEffect(() => {
    if (working) { watched.current = true; return; }
    if (!finished || !watched.current) return;
    watched.current = false;
    const t = window.setTimeout(() => setView('app'), OPEN_AFTER_MS);
    return () => clearTimeout(t);
  }, [working, finished, setView]);
  // once the Pages Studio has come on for a build being made, it stays: the planner starting its site map over (its draft back to a few pages)
  // sent the stage back to the Look and then forward again (petalroute, 2026-11-26). A replay, another build or the person's own pick still decide.
  const [studied, setStudied] = useState<string | null>(null);
  const runKey = stage.th?.mode === 'live' ? (shownBuild?.job.id ?? beside?.job?.id ?? null) : null;
  const autoNowRaw = app && studioOf(stage, state);
  if (autoNowRaw && runKey && studied !== runKey) setStudied(runKey);
  const auto = autoNowRaw || (!!runKey && studied === runKey);
  const autoNow = useRef(auto);
  useLayoutEffect(() => { autoNow.current = auto; });
  if (auto && typeof aim === 'string' && STUDIO_SCENES.has(aim)) setAim(null);   // (the build has come to the step picked ahead of it: it is followed)
  const studio = app && (aim === null ? auto : typeof aim === 'string' && STUDIO_SCENES.has(aim));
  const pickScene = useCallback((s: Aim) => { setAim(typeof s === 'string' && STUDIO_SCENES.has(s) && autoNow.current ? null : s); setFollow(true); }, []);
  const canvasRoot = useRef<HTMLDivElement>(null);
  useTicks(app ? run : null);   // the page being written, for the character
  // the head's scenes keep the one playing in view where they do not all fit (a narrow pane, a phone)
  const scene = stage.th?.frame.rail.find((r) => r.status === 'playing' || r.status === 'live' || r.status === 'waiting')?.scene;
  useEffect(() => {   // (the rail alone scrolls: scrollIntoView would scroll the panel it is in too, which clips and does not scroll)
    const ol = document.querySelector<HTMLElement>('.s-build-rail'), li = ol?.querySelector('[aria-current="step"]')?.closest('li');
    if (!ol || !li) return;
    const a = ol.getBoundingClientRect(), b = li.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) ol.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
  }, [scene]);

  // in Simple a page's Open zooms the map into it (plan-page-zoom.tsx), and the composer's chip says the words are about it (`min`: minimized to a chip)
  const [drill, setDrill] = useState<{ id: string; key: boolean; pick?: Picked | null; min?: boolean } | null>(null);
  if (drill && (detail !== 'simple' || studio)) setDrill(null);   // (the zoom is the canvas's: the Pages Studio has no page zoomed into)
  const opened = drill ? data?.nodes.find((n) => n.id === drill.id) : undefined;
  const openedId = opened?.id, openedName = opened?.name, sec = (opened && drill?.pick?.id) || null, part = (opened && drill?.pick?.label) || '';
  useEffect(() => { setAbout(openedId && openedName ? { id: openedId, title: openedName, ...(sec ? { sec, part } : {}) } : null); }, [setAbout, openedId, openedName, sec, part]);
  useEffect(() => () => setAbout(null), [setAbout]);

  // the plan's data model, for a zoomed page: its workflows, roles and choices
  const { data: model } = useSpecModel(slug, !site);

  // a piece pressed in Technical opens its file in the spec, once the spec is there
  useEffect(() => {
    if (!pick || !spec.current) return;
    setPick(null);
    spec.current.pick(pick);
  }, [pick, specShown]);
  // the spec says when a press found a file: the pane goes to it then (and unfolds), and not before
  const showSpec = useCallback(() => { setSide('spec'); splits.find((s) => s.key === 'tbuild')?.open('b', true); }, [splits]);

  const head = <BuildHeader run={run} job={shownBuild?.job ?? null} plan={planned} turn={ahead ? null : turn} data={data} detail={detail} project={project} onOpen={() => setView('app')} stage={app ? stage : undefined} onPick={pickScene} picked={aim} film={site ? film : undefined} onPickSite={(s) => setSitePick(sitePick === s ? null : s)} sitePicked={sitePick} />;
  if (!project || (!data && !site)) return <div className="k-briefpanel s-build-panel">{head}<PanelState thing="The build" read={plan.read} /></div>;

  // (a website's film needs none of the plan's map: it is read only for an app)
  const md = data as NonNullable<typeof data>;
  const tech = detail === 'technical', specs = tech && !site;   // a website's plan has no spec files: its Technical pane is the checks and the log
  // a page of the map by its canvas id (a plan's page is its node; a Brief's screen is its node by its key in kebab)
  const nodeOf = (id: string) => md.nodes.find((n) => n.id === id) ?? md.nodes.find((n) => n.id === kebab(id));
  const pieceOf = (id: string) => canvasRoot.current?.querySelector<HTMLElement>(`[data-key="page:${CSS.escape(id)}"]`)
    ?? [...(canvasRoot.current?.querySelectorAll<HTMLElement>('[data-key^="page:"]') ?? [])].find((e) => kebab(e.dataset.key!.slice(5)) === id) ?? null;
  // a press on the canvas opens the piece's facts beside it (the canvas's own); in Technical any piece also opens its file. A page's facts offer Open: its zoom from its card (Simple)
  const onPress = (key: string) => { if (tech) { setSpecShown(true); setPick(key); } };
  const onOpenPage = (id: string) => { const n = !tech ? nodeOf(id) : undefined; if (n) setDrill({ id: n.id, key: window.Kiln.byKey() }); };
  const failed = run?.pages.find((x) => x.show === 'failed')?.id ?? null;
  const outcome = state === 'done' || state === 'ready' ? 'ok' : state === 'failed' ? 'failed' : state === 'stopped' ? 'stopped' : 'running';
  // an app's stage: the canvas, crossfading into the Pages Studio once the site map takes the stage (pages-studio.tsx `AppStage`); a website's is its own film (site-stage.tsx)
  const flow = site
    ? <SiteStage film={film} project={project} detail={detail} cinder={cinder} picked={sitePick} setPicked={setSitePick} />
    : <AppStage
        stage={stage} project={project} detail={detail} studio={studio} state={state} outcome={outcome} watched={!!run?.watched} cinder={cinder}
        canvas={(
          <BuildCanvas
            stage={stage} detail={detail} picked={aim} setPicked={setAim} follow={follow} setFollow={setFollow} rootRef={canvasRoot}
            outcome={outcome} current={run?.current ?? null} watched={!!run?.watched} failedPage={failed} cinder={cinder} onPress={onPress} onOpen={tech ? undefined : onOpenPage}
          />
        )}
      />;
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
          fold: { a: { icon: 'flow-arrow', label: site ? 'Map' : 'Canvas' }, b: onSpec ? { icon: 'file-text', label: 'Spec' } : { icon: 'list-checks', label: 'Checks and log' } },
        }}
        a={{ className: opened && !drill?.min ? 's-build-map s-build-map--zoom' : 's-build-map', label: site ? SITE_MAP_LABEL : MAP_LABEL, live: !!(pr?.live || run?.live), fade: 'veil', children: <>
          {flow}{site && <Unreadable open={plan.unreadable} />}
          {debug && <TheaterDebug th={app ? stage.th : null} film={site ? film : null} />}
          {opened && drill && <PlanPageZoom slug={slug} data={md} node={opened} model={site ? null : model} picked={drill.pick ?? null} onPick={(p) => { setDrill({ ...drill, pick: p }); if (p) focusComposer(); }} onSay={say} piece={() => pieceOf(opened.id)} mapRoot={() => canvasRoot.current} instant={drill.key} onClose={() => setDrill(null)} onOpen={(id) => setDrill({ id, key: drill.key })} minimized={!!drill.min} onMinimize={(min) => setDrill({ ...drill, min })} />}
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
            {specs && specShown && <PlanSpecPanel key={slug} ref={spec} slug={slug} data={md} onOpen={showSpec} />}
          </>,
        } : undefined}
      />
      </div>
    </div>
  );
}
