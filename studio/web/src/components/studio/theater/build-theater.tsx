'use client';

/**
 * The Build theater: one canvas on which the app is drawn as it is built. The data model, the workflows, the look and
 * the demo data — ready within seconds of Approve — are performed at a watchable pace; the site map and the pages are
 * shown live, with every agent at work beside them; at the end the camera pulls back over everything made. Live by
 * default; `?watch=<spec job>` replays a finished build; the person can look around at any time and follow again.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { DesignTokens } from 'studio-shared';
import { foldBuild } from '@/components/studio/build/build-state';
import { ReadyBody, Stopped } from '@/components/studio/build/build-stage';
import { duration, money } from '@/components/studio/primitives';
import { nowOf } from '@/components/studio/run/run-stage';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { keys, useJob, useJobAction, useProject } from '@/lib/studio/api';
import { foldSpec } from '@/lib/studio/spec-state';
import { liveTimes } from '@/lib/studio/theater/director';
import type { RegionKey, SceneKey } from '@/lib/studio/theater/types';
import { useTheater, type Theater } from '@/lib/studio/theater/use-theater';
import { REGION_TITLE, draftedPages, layoutWorld, worldShape, type Rect, type World } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { AgentsRail } from './agents-rail';
import { AgentsButton, Caption, CloseUp, Controls, LaunchSteps, NowLine, SceneRail, StopButton } from './hud';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useStage } from './store';
import { WorldCanvas, type CameraTarget, type Insets } from './world-canvas';

const REGION: Record<SceneKey, RegionKey | 'storyboard'> = { intro: 'data', data: 'data', workflows: 'workflows', look: 'look', demo: 'demo', sitemap: 'pages', pages: 'pages', launch: 'storyboard' };
/** A region without its title band: the caption says what it is while the camera is on it. */
const contentOf = (r: Rect): Rect => ({ x: r.x, y: r.y + REGION_TITLE, width: r.width, height: Math.max(200, r.height - REGION_TITLE) });
const INSETS: Insets = { top: 176, right: 40, bottom: 104, left: 40 };
/** With the Ready (or Stopped) panel open on the right: the overview keeps clear of it. */
const PANEL_INSETS: Insets = { ...INSETS, right: 540 };

/** A page or area being drafted live: it appears when it is first seen (the page remembers when, see `seen`). */
const DRAFTED = -1;

/** When each thing on the canvas appears, by key, from the schedule and the live scenes. */
function revealOf(th: Theater): Record<string, number> {
  const r: Record<string, number> = {};
  const R = th.schedule.reveal;
  const min = (xs: number[]) => (xs.length ? Math.min(...xs) : Number.POSITIVE_INFINITY);
  for (const x of R.data.tables) r[`table:${x.id}`] = x.at;
  for (const x of R.data.relations) r[`rel:${x.id}`] = x.at;
  r.base = R.data.baseAt;
  r['region:data'] = min(R.data.tables.map((x) => x.at));
  for (const m of R.flows.machines) {
    r[`flow:${m.key}`] = m.at;
    for (const s of m.states) r[`state:${m.key}:${s.id}`] = s.at;
    for (const v of m.moves) r[`move:${m.key}:${v.id}`] = v.at;
    if (m.tokenAt !== null) r[`token:${m.key}`] = m.tokenAt;
  }
  r['flows:other'] = R.flows.otherAt;
  r['region:workflows'] = min([...R.flows.machines.map((m) => m.at), R.flows.otherAt]);
  r['look:direction'] = R.look.directionAt;
  for (const s of R.look.swatches) r[`look:swatch:${s.id}`] = s.at;
  r['look:type'] = R.look.typeAt;
  r['look:name'] = R.look.nameAt;
  r['look:card'] = R.look.cardAt;
  r['look:wash'] = R.look.washAt;
  const first = (k: SceneKey) => th.schedule.beats.find((x) => x.scene === k)?.start;
  r['region:look'] = Math.min(first('look') ?? Number.POSITIVE_INFINITY, R.look.directionAt);
  r.counts = R.demo.countsAt;
  r['region:demo'] = Math.min(first('demo') ?? Number.POSITIVE_INFINITY, R.demo.countsAt);
  for (const x of R.demo.rows) r[`demo:${x.model}:${x.i}`] = x.at;
  for (const p of R.demo.people) r[`person:${p.id}`] = p.at;
  // the site map: drafted pages are there as soon as they are drafted; the frame's pages when the scene shows them
  const live = liveTimes(th.schedule, th.m);
  const drafting = !th.m.frame && draftedPages(th.ev.drafts.screens).length > 0;
  const pagesAt = drafting ? DRAFTED : Math.max(live.sitemap, th.m.frame ?? live.sitemap);
  r['region:pages'] = drafting ? Math.min(th.t, live.sitemap) : live.sitemap;
  const pages = th.spec.screens?.pages ?? draftedPages(th.ev.drafts.screens);
  const firstOf = new Map<string, number>();
  pages.forEach((p, i) => {
    const at = drafting ? DRAFTED : pagesAt + Math.min(i, 40) * 45;
    r[`page:${p.id}`] = at;
    if (!firstOf.has(p.surface)) firstOf.set(p.surface, at);
  });
  for (const [surface, at] of firstOf) r[`area:${surface}`] = at === DRAFTED ? DRAFTED : Math.max(0, at - 250);
  // pages the build added that the plan didn't have
  for (const b of th.build?.pages ?? []) if (r[`page:${b.id}`] === undefined) r[`page:${b.id}`] = pagesAt;
  return r;
}

/** Which page each mapper is on, from its own line ("Mapping Find your pet, Browse pets"). */
function mappersOf(th: Theater): Record<string, string> {
  const pages = th.spec.screens?.pages ?? [];
  const key = (x: string) => x.toLowerCase().replace(/\{[^}]*\}/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const byTitle = new Map<string, string>();
  for (const p of pages) { byTitle.set(key(p.title), p.id); byTitle.set(key(p.id), p.id); }
  const out: Record<string, string> = {};
  for (const tr of th.tracks) {
    if (tr.group !== 'map' || tr.state !== 'working' || !tr.id.startsWith('map-')) continue;
    const names = (tr.task ?? '').replace(/^mapping\s+/i, '').split(/,\s*|\s+and\s+/);
    for (const n of names) { const id = byTitle.get(key(n)); if (id) out[id] = tr.label; }
  }
  return out;
}

/** The app's look, as far as there is one: the run's, else the build's, else the Brief's, else what is being drawn. */
function designOf(th: Theater): DesignTokens | null {
  const brief = th.brief?.look?.tokens as DesignTokens | undefined;
  return th.spec.look?.design ?? th.build?.design ?? brief ?? th.ev.drafts.look ?? null;
}

export function BuildTheater({ slug }: { slug: string }) {
  const q = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const watch = q.get('watch');
  const th = useTheater({ slug, watch, sim: q.get('sim') === '1', from: Number(q.get('from') ?? 0) || 0, speed: Number(q.get('speed') ?? 1) });
  const { data: project } = useProject(slug);
  const action = useJobAction(slug);
  const name = project?.name ?? 'Your app';
  const dark = useTheme().resolvedTheme === 'dark';
  const [agentsOpen, setAgentsOpen] = useState(false);

  // everything the page knows, for the layout (what is revealed is the director's call, not the layout's)
  const specEvents = th?.ev.spec.events;
  const newest = th?.ev.builds[th.ev.builds.length - 1];
  const buildEvents = newest?.events;
  const specAll = useMemo(() => (specEvents ? foldSpec(specEvents) : null), [specEvents]);
  const buildAll = useMemo(() => (buildEvents ? foldBuild(buildEvents) : null), [buildEvents]);
  const brief = th?.brief ?? null;
  const drafted = th?.ev.drafts.screens ?? null;
  const sample = th?.sample ?? null;
  const input = useMemo(() => (specAll ? { spec: specAll, brief, drafted, built: buildAll?.pages ?? [], name, sample } : null), [specAll, buildAll, brief, drafted, name, sample]);
  const shape = input ? worldShape(input) : '';
  const [world, setWorld] = useState<World | null>(null);
  const flyingRef = useRef(false);
  useEffect(() => {
    if (!input) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // the first layout at once; later ones settle for 250 ms (pages arrive in bursts) and wait out any flight
    const apply = (w: World) => {
      if (off) return;
      if (flyingRef.current) { timer = setTimeout(() => apply(w), 300); return; }
      setWorld(w);
    };
    timer = setTimeout(() => { void layoutWorld(input).then(apply); }, world ? 250 : 0);
    return () => { off = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` stands for what changes the layout
  }, [shape]);

  // the stage store: what the canvas's nodes read, every tick
  const design = th ? designOf(th) : null;
  // pages and areas first seen while the site map was drafted keep that moment: the frame landing never hides them again
  const seen = useRef(new Map<string, number>());
  useEffect(() => {
    if (!th) return;
    const reveal = revealOf(th);
    for (const [k, v] of Object.entries(reveal)) {
      if (!k.startsWith('page:') && !k.startsWith('area:')) continue;
      const first = seen.current.get(k);
      if (v === DRAFTED) {
        if (first === undefined) seen.current.set(k, th.t);
        reveal[k] = first ?? th.t;
      } else if (first !== undefined && first < v) reveal[k] = first;
    }
    useStage.setState({
      t: th.t,
      reveal,
      reduced: th.reduced,
      design,
      accent: th.frame.accent,
      grown: th.frame.grown,
      mapPhase: th.frame.map.phase,
      pages: Object.fromEntries((th.build?.pages ?? []).map((p) => [p.id, p])),
      drafts: th.ev.drafts.pages,
      mapped: th.m.mapAt,
      paths: Object.fromEntries(th.sizes.machines.map((m) => [m.key, m.path])),
      focus: th.frame.pagesFocus,
      thinking: th.ev.drafts.thinking,
      mappers: mappersOf(th),
    });
  });

  // the camera: the director's, unless the person picked a scene or moved it themselves
  const [follow, setFollow] = useState(true);
  const [picked, setPicked] = useState<SceneKey | 'overview' | null>(null);
  const [flying, setFlying] = useState(false);
  useEffect(() => { flyingRef.current = flying; }, [flying]);
  const cam = th?.frame.camera;
  const target = useMemo<CameraTarget | null>(() => {
    if (!world || !cam) return null;
    if (picked) {
      const region = picked === 'overview' ? 'storyboard' : REGION[picked];
      const r = region === 'storyboard' ? world.storyboard : world.regions[region];
      return r ? { key: `pick:${picked}`, rect: region === 'storyboard' ? r : contentOf(r), zoom: region === 'storyboard' ? 'storyboard' : 'region' } : null;
    }
    if (cam.region === 'storyboard' || cam.zoom === 'storyboard') return { key: 'storyboard', rect: world.storyboard, zoom: 'storyboard' };
    if (cam.focus) {
      const id = cam.region === 'data' ? `t:${cam.focus}` : cam.region === 'workflows' ? `wf:${cam.focus}` : `pg:${cam.focus}`;
      const n = world.nodes.find((x) => x.id === id);
      if (n) return { key: id, rect: { x: n.position.x - 60, y: n.position.y - 60, width: n.width + 120, height: n.height + 120 }, zoom: 'item' };
    }
    const r = world.regions[cam.region];
    return r ? { key: cam.region, rect: contentOf(r), zoom: 'region' } : { key: 'storyboard', rect: world.storyboard, zoom: 'storyboard' };
  }, [world, cam, picked]);

  const takeOver = useCallback(() => { setFollow(false); }, []);
  const followAgain = useCallback(() => { setPicked(null); setFollow(true); }, []);
  const pick = useCallback((s: SceneKey | 'overview') => { setPicked(s); setFollow(true); }, []);

  // the build's own job, when it stopped: whether it can continue from where it stopped
  const buildJob = th?.run.builds[th.run.builds.length - 1];
  const running = !!th && [th.run.spec, ...th.run.builds].some((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
  const stoppedJob = useJob(buildJob?.id ?? '', !!buildJob && !running).data;
  const [asking, setAsking] = useState(false);

  if (!th) {
    return <div className="grid h-[70dvh] place-items-center rounded-2xl border border-border text-sm text-muted-foreground">Opening the build…</div>;
  }

  const replay = th.mode !== 'live';
  const ended = th.frame.launch === 'ready' || th.frame.launch === 'stopped';
  const b = th.build ?? foldBuild([]);
  const activity = nowOf(th.spec, b, name, th.frame.launch === 'stopped', th.frame.launch === 'stopped' && !th.m.done);
  // the build's own length once it is over (not the time since, when it is opened later)
  const shown = Math.min(th.t, (th.m.done ?? th.m.stopped ?? th.t) + 0);
  const elapsed = duration(new Date(th.ev.t0).toISOString(), new Date(th.ev.t0 + shown).toISOString());
  const setParams = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null) p.delete(k); else p.set(k, v); }
    router.replace(`?${p.toString()}`, { scroll: false });
  };
  const stopBoth = async () => {
    try {
      for (const j of [th.run.spec, ...th.run.builds]) if (j.status === 'RUNNING' || j.status === 'QUEUED') await action.mutateAsync({ id: j.id, action: 'cancel' });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      toast('The build was stopped.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not stop the build'); }
  };
  const again = async () => {
    try {
      await action.mutateAsync({ id: th.run.spec.status === 'PASSED' && buildJob ? buildJob.id : th.run.spec.id, action: 'retry' });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not start again'); }
  };
  const resume = async () => {
    if (!buildJob) return;
    try {
      await action.mutateAsync({ id: buildJob.id, action: 'continue' });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not continue the build'); }
  };
  const titleOf = (id: string) => {
    const p = th.spec.screens?.pages.find((x) => x.id === id) ?? th.build?.pages.find((x) => x.id === id);
    return p ? { title: p.title, path: p.path ?? '' } : null;
  };
  const breaks = replay && th.map.breaks.length ? `${th.map.breaks.reduce((n, x) => n + x.skipped, 0)} s of waiting shortened` : null;

  return (
    <div
      className={cn('theater grid h-[max(620px,calc(100dvh-8.75rem))] grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]', flying && 'world-flying')}
      data-accent={th.frame.accent ? 'app' : 'studio'}
      style={{ ['--app-primary' as string]: (dark ? design?.dark?.primary : undefined) ?? design?.colors.primary ?? undefined }}
    >
      <div className="relative min-h-0 overflow-hidden rounded-2xl border border-border bg-background">
        {world ? (
          <WorldCanvas world={world} target={target} follow={follow} onTakeOver={takeOver} insets={ended && !picked ? PANEL_INSETS : INSETS} reduced={th.reduced} onFlying={setFlying} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">Laying out the canvas…</div>
        )}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-x-4 top-4 flex">
            <SceneRail rail={th.frame.rail} onPick={pick} picked={picked && picked !== 'overview' ? picked : null} />
          </div>
          <div className="absolute top-[5.25rem] left-4"><Caption caption={th.frame.caption} /></div>
          {th.frame.scene === 'launch' && !ended && (
            <div className="absolute top-[5.25rem] right-4"><LaunchSteps step={th.frame.launch} name={name} /></div>
          )}
          {th.frame.scene === 'pages' && (
            <div className="absolute right-4 bottom-[5.5rem] hidden md:block"><CloseUp titleOf={titleOf} /></div>
          )}
          <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[18rem] flex-1"><NowLine activity={activity} elapsed={elapsed} cost={th.cost ? money(th.cost) : null} breaks={breaks} /></div>
            <Controls
              follow={follow && !picked}
              onFollow={followAgain}
              onOverview={() => pick('overview')}
              canSkip={!replay && th.frame.canSkip}
              onSkip={th.skip}
              replay={replay}
              clock={th.clock}
              onWatch={ended && !replay ? () => setParams({ watch: th.run.spec.id }) : undefined}
              onLive={() => setParams({ watch: null, sim: null, from: null, speed: null })}
              detailsHref="?view=details"
              stop={running && !replay ? <StopButton onStop={() => setAsking(true)} /> : undefined}
              agents={<AgentsButton working={th.tracks.filter((x) => x.state === 'working' && x.kind === 'ai').length} onOpen={() => setAgentsOpen(true)} />}
            />
          </div>
          {ended && !picked && (
            <div className="pointer-events-auto absolute top-[10.5rem] right-4 bottom-20 w-[min(30rem,92%)] overflow-y-auto rounded-xl border border-border-strong bg-background/95 p-5 shadow-[var(--shadow-lift)] backdrop-blur-[8px] studio-rise">
              {th.frame.launch === 'ready' && buildJob ? (
                <>
                  <h3 className="studio-display mb-3 text-[1.625rem] leading-tight">{name} is live</h3>
                  <ReadyBody s={b} job={buildJob} project={project} slug={slug} extra={!replay ? <button type="button" onClick={() => setParams({ watch: th.run.spec.id })} className="inline-flex h-10 items-center rounded-md border border-border-strong px-4 text-sm hover:bg-muted">Watch the build</button> : undefined} />
                </>
              ) : buildJob && b.done ? (
                <Stopped s={b} job={stoppedJob?.id === buildJob.id ? stoppedJob : buildJob} onRetry={again} onContinue={th.run.spec.status === 'PASSED' && (stoppedJob ?? buildJob).resume?.ok ? resume : undefined} busy={action.isPending} />
              ) : (
                <div className="space-y-3">
                  <h3 className="studio-display text-[1.5rem] leading-tight">The build stopped</h3>
                  <p className="text-[0.9375rem] text-muted-foreground">{th.spec.error ?? th.run.spec.error ?? 'It stopped before your app was ready.'}</p>
                  <button type="button" onClick={again} disabled={action.isPending} className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">Build again</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <aside className="hidden min-h-0 rounded-2xl border border-border bg-card/60 p-4 xl:flex">
        <AgentsRail tracks={th.tracks} t={th.t} until={(th.m.done ?? th.m.stopped ?? th.t) + 4000} className="w-full" />
      </aside>
      <Sheet open={agentsOpen} onOpenChange={setAgentsOpen}>
        <SheetContent side="right" className="flex w-[22rem] max-w-[92vw] flex-col bg-background p-5">
          <SheetTitle className="sr-only">The agents building {name}</SheetTitle>
          <AgentsRail tracks={th.tracks} t={th.t} until={(th.m.done ?? th.m.stopped ?? th.t) + 4000} className="min-h-0 flex-1" />
        </SheetContent>
      </Sheet>

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="studio-display text-xl font-normal">Stop building {name}?</AlertDialogTitle>
            <AlertDialogDescription>Studio stops the data side and the page writers where they are. The pages written so far are kept, so the build can continue from there — or start again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep building</AlertDialogCancel>
            <AlertDialogAction onClick={stopBoth} className="bg-danger text-background hover:bg-danger/90">Stop the build</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
