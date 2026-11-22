'use client';

/**
 * The website Build theater: one canvas on which the site is made. The design made before Approve is performed first —
 * where it came from, its colours, its type, its idea — then the site map's shell (the navigation, a card per page),
 * then the pages live: their words landing all at once, each laid out, then written section by section until the
 * running site's own picture takes the card; then the checks, and the site is live. Every agent is beside it. Live by
 * default; `?watch=<plan job>` replays a finished run; the person can look around at any time and follow again.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Inbox, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { laneAvatar, type Activity } from '@/components/studio/avatar/activity';
import { money } from '@/components/studio/primitives';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useJobAction, useJobs, useProject, useSiteBrief } from '@/lib/studio/api';
import { directSite, foldSiteRun, siteTracks, type SiteScene } from '@/lib/studio/theater/site';
import { siteWorld } from '@/lib/studio/theater/site-world';
import { costAt, type Compressed } from '@/lib/studio/theater/timeline';
import { runJobsOf, useRunEvents } from '@/lib/studio/theater/use-run-events';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { useTheaterClock, type Speed } from '@/lib/studio/theater/use-theater-clock';
import { cn } from '@/lib/utils';
import { siteLookKey } from 'studio-shared';
import { AgentsRail } from './agents-rail';
import { AgentsButton, Caption, Controls, NowLine, SceneRail, StopButton } from './hud';
import { siteEdgeTypes, siteNodeTypes, useSiteStage } from './site-nodes';
import { WorldCanvas, type CameraTarget, type Insets } from './world-canvas';

const INSETS: Insets = { top: 176, right: 40, bottom: 104, left: 40 };
const PANEL_INSETS: Insets = { ...INSETS, right: 540 };
const GROUPS = [{ key: 'build', title: 'Building the site' }, { key: 'words', title: 'Pages and layouts' }, { key: 'design', title: 'Design' }];
const clockText = (ms: number) => `${Math.floor(ms / 60000)}m ${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}s`;

export function SiteTheater({ slug }: { slug: string }) {
  const q = useSearchParams();
  const router = useRouter();
  const watch = q.get('watch');
  const speed = (Number(q.get('speed')) || 1) as Speed;
  const reduced = useReducedMotion();
  const { data: project } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  const { data: briefView } = useSiteBrief(slug);
  const action = useJobAction(slug);
  const run = useMemo(() => runJobsOf(jobs, watch), [jobs, watch]);
  const ev = useRunEvents(run);
  const brief = briefView?.data;
  const prepared = brief?.prepared && brief.prepared.key === siteLookKey(brief) ? brief.prepared : null;

  // a replay plays the run's own length, a little after its end
  const lastAt = useMemo(() => {
    if (!ev) return 0;
    const all = [...ev.spec.events, ...ev.builds.flatMap((b) => b.events)];
    return all.length ? Math.max(...all.map((e) => Date.parse(e.at) || 0)) - ev.t0 : 0;
  }, [ev]);
  const map = useMemo<Compressed>(() => ({ toVirtual: (r) => r, toReal: (v) => v, end: lastAt + 2500, breaks: [] }), [lastAt]);
  const over = !!ev && ev.builds.length > 0 && ev.builds.every((b) => b.ended) && ev.spec.ended;
  const [skipAt, setSkipAt] = useState<number | null>(null);
  const hzOf = useCallback((t: number) => (over && t > lastAt + 3000 ? 0 : t < 30000 ? 10 : 4), [over, lastAt]);
  const clock = useTheaterClock({ mode: watch ? 'replay' : 'live', t0: ev?.t0 ?? 0, skew: ev?.skew ?? 0, hzOf, map, speed });
  const t = clock.t;

  const pagesOfBrief = useMemo(() => (brief?.pages ?? []).map((p) => ({ key: p.key, sections: p.sections })), [brief]);
  const state = useMemo(() => (ev ? foldSiteRun(ev, prepared, pagesOfBrief, t) : null), [ev, prepared, pagesOfBrief, t]);
  const cycle = Math.floor(t / (5000 * (watch ? clock.speed : 1)));
  const name = brief?.site.name || project?.name || 'Your site';
  const frame = useMemo(() => (state ? directSite(state, t, name, skipAt, cycle) : null), [state, t, name, skipAt, cycle]);
  const tracks = useMemo(() => (ev ? siteTracks(ev, t, state?.end) : []), [ev, t, state?.end]);
  const keysOfPages = state?.pages.map((p) => p.key).join(',') ?? '';
  const world = useMemo(() => siteWorld(keysOfPages ? keysOfPages.split(',') : []), [keysOfPages]);

  const [follow, setFollow] = useState(true);
  const [picked, setPicked] = useState<SiteScene | null>(null);
  const [overview, setOverview] = useState(false);
  const [flying, setFlying] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const focus = frame?.camera.focus ?? null;

  useEffect(() => { useSiteStage.setState({ run: state, frame, name, focus }); }, [state, frame, name, focus]);

  const ended = state?.end.kind !== 'running' && state?.end.kind !== undefined;
  const panel = ended && t >= (state?.end.at ?? 0) + 1500;
  const insets = panel ? PANEL_INSETS : INSETS;
  const target = useMemo<CameraTarget | null>(() => {
    if (!frame) return null;
    const scene = picked ?? (overview ? null : frame.scene);
    const whole = { x: 0, y: 0, width: world.width, height: world.height };
    if (!scene || scene === 'launch') return { key: 'storyboard', rect: whole, zoom: 'storyboard' };
    if (scene === 'design') return { key: 'design', rect: world.regions.design, zoom: 'region' };
    if (!picked && frame.camera.focus && world.pages[frame.camera.focus]) return { key: `page:${frame.camera.focus}`, rect: world.pages[frame.camera.focus], zoom: 'item' };
    return { key: 'site', rect: world.regions.site, zoom: 'region' };
  }, [frame, picked, overview, world]);

  if (!ev || !state || !frame) {
    return <div className="grid h-[max(620px,calc(100dvh-8.75rem))] place-items-center rounded-2xl border border-border bg-card/40 text-muted-foreground">Opening the build…</div>;
  }

  const spec = ev.spec.job;
  const build = ev.builds[ev.builds.length - 1]?.job;
  const running = !ended && !watch;
  const working = tracks.filter((x) => x.state === 'working');
  const now = working.sort((a, b) => (b.since ?? 0) - (a.since ?? 0))[0];
  const activity: Activity = now
    ? { state: laneAvatar(now.id.replace(/^[slb]:/, '').replace(/^words-.*/, 'content').replace(/^w\d+$/, 'writer').replace(/^fix-.*/, 'fixer'), 'working') ?? 'writing', text: `${now.label}: ${now.task ?? 'working'}` }
    : {
      state: ended ? (state.end.kind === 'ready' ? 'done' : 'stuck') : state.checkAt !== null ? 'checking' : 'thinking',
      text: ended ? (state.end.kind === 'ready' ? `${name} is ready` : 'The build stopped')
        : state.checkAt !== null ? 'Checking the site: types, the production build, every page and form'
        : state.pages.length && state.pages.every((p) => p.checkedAt !== null) ? 'Every page is written: the final checks are next'
        : state.pages.some((p) => p.wordsAt !== null) ? 'Between steps: the next page is on its way'
        : 'Setting the site up from the design',
    };
  const cost = costAt(ev, ev.t0 + t);
  const samples = state.pages.reduce((n, p) => n + p.sections.filter((s) => s.samples).length, 0);
  const look = state.look;

  const stopBoth = () => {
    for (const j of [spec, build].filter(Boolean)) if (j && (j.status === 'RUNNING' || j.status === 'QUEUED')) action.mutate({ id: j.id, action: 'cancel' });
    setStopping(false);
  };
  const again = () => {
    const j = spec.status === 'PASSED' && build ? build : spec;
    action.mutate({ id: j.id, action: 'retry' }, { onSuccess: () => toast.success('Started again: what was written is kept'), onError: (e) => toast.error(e instanceof Error ? e.message : 'It couldn’t start again') });
  };

  return (
    <div
      className={cn('theater relative h-[max(620px,calc(100dvh-8.75rem))] overflow-hidden rounded-2xl border border-border bg-background', flying && 'world-flying')}
      data-accent={frame.accent ? 'app' : undefined}
      style={look ? ({ '--app-primary': look.palette.light.accent } as React.CSSProperties) : undefined}
    >
      <div className="absolute inset-0 xl:right-[22rem]">
        <WorldCanvas world={world} target={target} follow={follow} onTakeOver={() => setFollow(false)} insets={insets} reduced={reduced} onFlying={setFlying} types={{ nodes: siteNodeTypes, edges: siteEdgeTypes }} />
        <div className="pointer-events-none absolute inset-x-0 top-0 space-y-3 p-4">
          <SceneRail rail={frame.rail} picked={picked} onPick={(s) => { setPicked((p) => (p === s ? null : s)); setOverview(false); setFollow(true); }} />
          <Caption caption={frame.caption} />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="pointer-events-auto min-w-0 max-w-xl"><NowLine activity={activity} elapsed={clockText(Math.min(t, ended ? state.end.at ?? t : t))} cost={cost ? money(cost) : null} /></div>
          <Controls
            follow={follow}
            onFollow={() => { setFollow(true); setPicked(null); setOverview(false); }}
            onOverview={() => { setOverview(true); setPicked(null); setFollow(true); }}
            canSkip={frame.canSkip}
            onSkip={() => setSkipAt(t)}
            replay={!!watch}
            clock={clock}
            onWatch={ended ? () => router.push(`/p/${slug}/spec?watch=${spec.id}`) : undefined}
            onLive={() => router.push(`/p/${slug}/spec`)}
            detailsHref={`/p/${slug}/spec?view=details`}
            stop={running ? <StopButton onStop={() => setStopping(true)} /> : undefined}
            agents={<span className="xl:hidden"><AgentsButton working={working.length} onOpen={() => setAgentsOpen(true)} /></span>}
          />
        </div>
        {panel && (
          <aside className="studio-rise pointer-events-auto absolute top-28 right-4 max-h-[calc(100%-13rem)] w-[min(31rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-border-strong bg-background/95 p-6 shadow-[var(--shadow-md)] backdrop-blur-[6px]">
            {state.end.kind === 'ready' ? (
              <div className="space-y-5">
                <div>
                  <h3 className="studio-display text-[1.75rem] leading-tight" style={look ? { fontFamily: 'inherit' } : undefined}>{name} is live</h3>
                  <p className="mt-1 text-[0.9375rem] text-muted-foreground">{state.pages.length} pages and {state.plan?.forms.length ?? 0} form{state.plan?.forms.length === 1 ? '' : 's'}, written, checked on desktop and phone, every form sent.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/p/${slug}/preview`} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright">Open the site <ArrowUpRight className="size-4" /></Link>
                  <Link href={`/p/${slug}/preview`} className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong px-4 text-sm hover:bg-muted"><Inbox className="size-4" /> The Inbox</Link>
                </div>
                {brief && brief.contact.forms.length > 0 && <p className="text-meta text-muted-foreground">Form messages go to <span className="text-foreground">{[...new Set(brief.contact.forms.map((f) => f.sendTo).filter(Boolean))].join(', ') || 'your account’s email'}</span>; in Studio they land in the Inbox.</p>}
                {samples > 0 && (
                  <div className="rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 text-meta">
                    <p className="text-foreground">{samples} section{samples === 1 ? ' uses' : 's use'} sample words</p>
                    <p className="mt-1 text-muted-foreground">Made-up quotes, figures or names where the brief had none. Replace them in the Preview by asking for a change: “Use our real prices on the menu”.</p>
                  </div>
                )}
                {prepared?.library && <p className="text-meta text-muted-foreground">The design came from the library: “{prepared.library.name}”, made {name}’s own.</p>}
              </div>
            ) : (
              <div className="space-y-4">
                <h3 className="studio-display text-[1.75rem] leading-tight">The build stopped</h3>
                <p className="text-[0.9375rem] text-muted-foreground">{state.end.summary || 'Something stopped it before the site was finished.'} What was already written is kept.</p>
                {!watch && <button type="button" onClick={again} disabled={action.isPending} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-60"><RotateCcw className="size-4" /> Build again</button>}
              </div>
            )}
          </aside>
        )}
      </div>
      <AgentsRail tracks={tracks} t={t} until={ended ? state.end.at ?? undefined : undefined} groups={GROUPS} className="absolute top-0 right-0 bottom-0 hidden w-[22rem] border-l border-border bg-background/70 p-5 xl:flex" />
      <Sheet open={agentsOpen} onOpenChange={setAgentsOpen}>
        <SheetContent side="right" className="w-full p-5 sm:max-w-md">
          <SheetTitle className="sr-only">The agents</SheetTitle>
          <AgentsRail tracks={tracks} t={t} groups={GROUPS} className="h-full" />
        </SheetContent>
      </Sheet>
      <AlertDialog open={stopping} onOpenChange={setStopping}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop the build?</AlertDialogTitle>
            <AlertDialogDescription>The planning and the build both stop. What was already written is kept, and Build again picks it up.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep building</AlertDialogCancel>
            <AlertDialogAction onClick={stopBoth}>Stop</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
