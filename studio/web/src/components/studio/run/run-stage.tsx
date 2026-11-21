'use client';

/**
 * One run, from the Brief's Approve to a running app, on the Build tab. The data model, the workflows, the look and the
 * demo data are ready in seconds (made from the Brief); the site map is planned, then mapped page by page by several
 * mappers at once; each page is written the moment its map lands, by up to a dozen writers side by side; then the
 * whole app is checked, generated and started. Underneath are two jobs (the Spec, and the Build that follows it); on
 * top, one page and one Stop: every part's progress, the agents of each part in their own group, and what Studio is
 * doing now, in a sentence.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, LayoutGrid, Palette, Rocket, ShieldCheck, Sprout, Table2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import type { LaneState, LiveEvent, StoredJobEvent } from 'studio-shared';
import { AgentLanes, type AgentLane } from '@/components/studio/agent-lanes';
import type { Activity } from '@/components/studio/avatar/activity';
import { AgentStage } from '@/components/studio/avatar/agent-stage';
import { ReadyCard, Stopped, type PageDrafts } from '@/components/studio/build/build-stage';
import { foldBuild, type BuildState } from '@/components/studio/build/build-state';
import { Eyebrow, Meter, duration, money } from '@/components/studio/primitives';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { keys, subscribeJob, useJob, useJobAction } from '@/lib/studio/api';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import type { SpecState } from '@/lib/studio/spec-state';
export { oneRunOf } from '@/lib/studio/one-run';
import { cn } from '@/lib/utils';

const NO_EVENTS: StoredJobEvent[] = [];
const NO_DRAFTS: PageDrafts = {};
const active = (j?: Job) => !!j && (j.status === 'RUNNING' || j.status === 'QUEUED');

/** Re-renders every second while `on`, so the elapsed time ticks. */
function useTick(on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

/**
 * The Build that follows the Spec: its events replayed from the start and then live, and what each writer is writing
 * right now — both batched per frame (a dozen writers stream their pages at once).
 */
export function useFollowingBuild(jobId: string | undefined, slug: string): { s: BuildState; drafts: PageDrafts } {
  const qc = useQueryClient();
  const [stream, setStream] = useState<{ id: string; events: StoredJobEvent[] }>({ id: '', events: [] });
  const [live, setLive] = useState<{ id: string; drafts: PageDrafts }>({ id: '', drafts: {} });
  const buffer = useRef<StoredJobEvent[]>([]);
  const pending = useRef<PageDrafts>({});
  useEffect(() => {
    if (!jobId) return;
    const id = jobId;
    buffer.current = [];
    pending.current = {};
    const seen = new Set<number>();
    let frame = 0;
    const flush = () => {
      frame = 0;
      const next = buffer.current;
      const drafts = pending.current;
      buffer.current = [];
      pending.current = {};
      if (next.length) setStream((prev) => ({ id, events: prev.id === id ? [...prev.events, ...next] : next }));
      if (Object.keys(drafts).length) setLive((prev) => ({ id, drafts: { ...(prev.id === id ? prev.drafts : {}), ...drafts } }));
    };
    const stop = subscribeJob(id, (e) => {
      if (seen.has(e.seq)) return;
      seen.add(e.seq);
      buffer.current.push(e);
      frame ||= requestAnimationFrame(flush);
      if (e.type === 'done') {
        void qc.invalidateQueries({ queryKey: keys.job(id) });
        void qc.invalidateQueries({ queryKey: keys.project(slug) });
        void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      }
    }, (e: LiveEvent) => {
      if (e.type !== 'build.draft') return;
      pending.current[e.page] = { sketch: e.sketch, writer: e.writer };
      frame ||= requestAnimationFrame(flush);
    });
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, [jobId, slug, qc]);
  const events = jobId && stream.id === jobId ? stream.events : NO_EVENTS;
  const s = useMemo(() => foldBuild(events), [events]);
  return { s, drafts: jobId && live.id === jobId ? live.drafts : NO_DRAFTS };
}

/* ---------- every part, side by side ---------- */

export type PartState = 'waiting' | 'working' | 'done' | 'failed';
export type Part = { key: string; label: string; icon: ComponentType<{ className?: string }>; state: PartState; text: string; value: number };

const both = (a: LaneState, b: LaneState): PartState => (a === 'failed' || b === 'failed' ? 'failed' : a === 'done' && b === 'done' ? 'done' : a === 'working' || b === 'working' || a === 'done' || b === 'done' ? 'working' : 'waiting');
const amount = (s: PartState) => (s === 'done' ? 1 : s === 'working' ? 0.5 : 0);
export const WEIGHT: Record<string, number> = { data: 7, look: 4, seed: 6, map: 15, pages: 52, app: 16 };

/** "3 of 12" in a lane's last line: how far the mappers are. */
const counted = (text?: string) => { const m = /(\d+) of (\d+)/.exec(text ?? ''); return m ? { done: Number(m[1]), all: Number(m[2]) } : null; };

export function partsOf(spec: SpecState, b: BuildState, ended: boolean): Part[] {
  const L = spec.lanes;
  const tables = spec.order.length;
  const flows = spec.wfOrder.length;
  const data = both(L.schema.state, L.workflows.state);
  const look: PartState = spec.look || b.design ? 'done' : L.look.state === 'failed' ? 'failed' : L.look.state === 'working' ? 'working' : 'waiting';
  const seed: PartState = L.seed.state === 'done' ? 'done' : L.seed.state === 'failed' ? 'failed' : L.seed.state === 'working' ? 'working' : 'waiting';
  // the site map: the frame (every page, its area, its menu), then each page a writer designs, mapped section by section
  const pages = spec.screens?.pages ?? [];
  const mappers = spec.agents.filter((a) => a.id.startsWith('map-'));
  const progress = counted(L.screens.text);
  const mapsOver = L.screens.state === 'done' || (mappers.length > 0 && mappers.every((a) => a.state !== 'working') && (!progress || progress.done >= progress.all));
  const map: PartState = L.screens.state === 'failed' ? 'failed' : pages.length && mapsOver ? 'done' : pages.length || L.screens.state === 'working' ? 'working' : 'waiting';
  const mapped = pages.filter((p) => p.map).length;
  const mapValue = map === 'done' ? 1 : !pages.length ? (L.screens.state === 'working' ? 0.1 : 0) : 0.25 + 0.75 * (progress ? progress.done / Math.max(1, progress.all) : mapped / Math.max(1, pages.length));
  // the pages, as the Build reports them
  const total = b.pages.length;
  const ready = b.pages.filter((p) => p.state === 'ready').length;
  const writers = b.agents.filter((a) => /^w\d+$/.test(a.id) && a.state === 'working').length;
  const pagesState: PartState = b.stage === 'stopped' && ready < total ? 'failed' : total && ready >= total ? 'done' : total ? 'working' : 'waiting';
  // the whole app: checked, generated, started
  // every page written while the data side still proves its rules: the app is generated right after
  const proving = b.stage === 'pages' && total > 0 && ready >= total && L.check.state === 'working';
  const app: PartState = b.stage === 'ready' ? 'done' : b.stage === 'stopped' ? 'failed' : b.stage === 'review' || b.stage === 'assemble' || b.stage === 'launch' || proving ? 'working' : 'waiting';
  const appValue = proving ? 0.15 : { ready: 1, launch: 0.85, assemble: 0.6, review: 0.3 }[b.stage as string] ?? 0;
  const stoppedHere = (s: PartState): PartState => (ended && s === 'working' ? 'failed' : s);
  return [
    { key: 'data', label: 'Data model', icon: Table2, state: stoppedHere(data), value: amount(data), text: tables || flows ? `${tables} table${tables === 1 ? '' : 's'} · ${flows} workflow${flows === 1 ? '' : 's'}` : (L.schema.text ?? 'From your brief') },
    { key: 'look', label: 'Look', icon: Palette, state: stoppedHere(look), value: amount(look), text: L.look.text ?? (look === 'done' ? 'From your brief' : 'Choosing colours and type') },
    { key: 'seed', label: 'Demo data', icon: Sprout, state: stoppedHere(seed), value: amount(seed), text: spec.seed ? `${spec.seed.rows} rows · ${spec.seed.users} ${spec.seed.users === 1 ? "person" : "people"}` : (L.seed.text ?? 'Made from your brief') },
    { key: 'map', label: 'Site map', icon: LayoutGrid, state: stoppedHere(map), value: mapValue, text: pages.length ? `${pages.length} pages · ${progress ? `${progress.done} of ${progress.all}` : mapped} mapped` : (L.screens.text ?? 'Planned from the data model') },
    { key: 'pages', label: 'Pages', icon: Workflow, state: stoppedHere(pagesState), value: total ? ready / total : 0, text: total ? `${ready} of ${total} ready${writers ? ` · ${writers} writing` : ''}` : 'Each starts once it is mapped' },
    { key: 'app', label: 'Check & launch', icon: Rocket, state: stoppedHere(app), value: appValue, text: app === 'waiting' ? 'Once every page is written' : app === 'done' ? 'Running' : proving ? (L.check.text ?? 'Proving the rules') : b.activity ?? 'Checking the whole app' },
  ];
}

function PartsRail({ parts }: { parts: Part[] }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Every part of the build">
      {parts.map(({ key, label, icon: Icon, state, text, value }) => (
        <li key={key} className={cn('min-w-0 rounded-lg border px-3 py-2.5 transition-colors duration-500', state === 'working' ? 'border-primary/40 bg-primary/[0.04]' : state === 'failed' ? 'border-danger/40' : state === 'done' ? 'border-success/30 bg-card' : 'border-border bg-card')}>
          <div className="flex items-center gap-1.5 text-sm">
            <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">{label}</span>
            <span className="ml-auto shrink-0">
              {state === 'done' ? <Check className="size-3.5 text-success" aria-label="Done" />
                : state === 'working' ? <span className="relative flex size-1.5"><span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" /><span className="relative size-1.5 rounded-full bg-primary" /></span>
                : state === 'failed' ? <span className="size-1.5 rounded-full bg-danger" aria-label="Stopped" />
                : <span className="size-1.5 rounded-full bg-faint" aria-label="Waiting" />}
            </span>
          </div>
          <p className="mt-1 truncate text-meta text-muted-foreground" title={text}>{text}</p>
          <Meter value={value * 100} tone={state === 'failed' ? 'bad' : state === 'done' ? 'ok' : 'accent'} className="mt-2" label={`${label} progress`} />
        </li>
      ))}
    </ol>
  );
}

/* ---------- the agents, in groups ---------- */

/** Made from the Brief by a generator (no AI), or written by an agent: the lane's own words say which. */
export const whoOf = (text: string | undefined, agent: string) => (/from your brief|Preparing your/i.test(text ?? '') ? 'Generator' : agent);

function AgentGroup({ title, lanes, live, wide }: { title: string; lanes: AgentLane[]; live: boolean; wide?: boolean }) {
  const working = lanes.filter((l) => l.state === 'working').length;
  const failed = lanes.filter((l) => l.state === 'failed').length;
  const busy = live && (working > 0 || failed > 0);
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? busy;
  if (!lanes.length) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <button type="button" onClick={() => setOpen(!shown)} aria-expanded={shown} className="group flex w-full items-center gap-2 text-left">
        <Eyebrow>{title}</Eyebrow>
        <span className="text-meta text-muted-foreground">
          {live && working ? <span className="text-primary">{working} at work</span> : null}
          {live && working ? ' · ' : ''}
          {lanes.length} agent{lanes.length === 1 ? '' : 's'}
          {failed ? <span className="text-danger"> · {failed} stopped</span> : null}
        </span>
        <ChevronDown className={cn('ml-auto size-3.5 text-muted-foreground transition-transform group-hover:text-foreground', shown && 'rotate-180')} aria-hidden />
      </button>
      {shown ? (
        <AgentLanes lanes={lanes} live={live} label={title} avatars className={wide ? 'xl:grid-cols-4' : 'xl:grid-cols-5'} />
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label={title}>
          {lanes.map((l) => (
            <li key={l.key} className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.75rem]', l.state === 'failed' ? 'border-danger/40 text-danger' : 'border-border text-muted-foreground')}>
              {l.state === 'done' ? <Check className="size-3 text-success" aria-hidden /> : <span className={cn('size-1.5 rounded-full', l.state === 'failed' ? 'bg-danger' : l.state === 'working' ? 'bg-primary' : 'bg-faint')} />}
              {l.label}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- what Studio is doing now ---------- */

const listed = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(', ')}…` : xs.join(', '));

export function nowOf(spec: SpecState, b: BuildState, name: string, ended: boolean, failed: boolean): Activity {
  if (b.stage === 'ready') return { state: 'done', text: `${name} is ready` };
  if (failed || b.stage === 'stopped' || ended) return { state: 'stuck', text: 'The build stopped' };
  if (b.stage === 'launch') return { state: 'building', text: 'Starting your app' };
  if (b.stage === 'assemble') return { state: 'building', text: 'Generating your app — its API, screens and database' };
  if (b.stage === 'review') return { state: 'checking', text: 'Checking the whole app, every page against the data' };
  const writing = b.agents.filter((a) => /^w\d+$/.test(a.id) && a.state === 'working');
  const mapping = spec.agents.filter((a) => a.id.startsWith('map-') && a.state === 'working');
  const fixing = b.agents.some((a) => a.id === 'fixer' && a.state === 'working');
  if (writing.length) {
    const pages = writing.map((w) => w.label.replace(/ header$/, ' header and footer'));
    return { state: 'writing', text: `${writing.length} writer${writing.length === 1 ? '' : 's'} at work — ${listed(pages)}${mapping.length ? ` · ${mapping.length} mapper${mapping.length === 1 ? '' : 's'} ahead of them` : ''}` };
  }
  if (mapping.length) return { state: 'exploring', text: `${mapping.length} mapper${mapping.length === 1 ? '' : 's'} mapping pages, section by section — the writers start on each one as it lands` };
  if (fixing) return { state: 'fixing', text: 'Fixing what the checker found' };
  const written = b.pages.length > 0 && b.pages.every((p) => p.state === 'ready');
  if (written && spec.lanes.check.state === 'working') {
    const doing = spec.lanes.check.text ?? 'Proving the rules';
    return { state: 'checking', text: `Every page is written — ${doing.charAt(0).toLowerCase()}${doing.slice(1)}, then the app is generated` };
  }
  if (spec.lanes.screens.state === 'working' && !spec.screens) return { state: 'designing', text: 'Planning every page, the areas and the way around them' };
  if (spec.lanes.schema.state === 'working' || spec.lanes.workflows.state === 'working') return { state: 'building', text: 'Preparing the data model and workflows from your brief' };
  if (spec.lanes.look.state === 'working') return { state: 'designing', text: 'Finishing the look' };
  if (b.activity) return { state: 'thinking', text: b.activity };
  return { state: 'thinking', text: 'Starting — the data model first, from your brief' };
}

/* ---------- the run ---------- */

export function RunStage({
  slug, project, spec, build, state, follow, admin,
}: {
  /** `build`: the run's newest Build — its companion, or one that continued it or built it again */
  slug: string; project?: Project; spec: Job; build?: Job; state: SpecState; follow: { s: BuildState; drafts: PageDrafts }; admin: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const action = useJobAction(slug);
  const b = follow.s;
  const running = active(spec) || active(build);
  // a stopped Build as its own view has it: whether it can continue from where it stopped (the jobs list leaves it out)
  const stopped = useJob(build?.id ?? '', !!build && !running).data;
  const buildJob = stopped?.id === build?.id ? stopped : build;
  useTick(running);
  const name = project?.name ?? 'Your app';
  // the data side ended without passing: the run is over, whatever the Build last said
  const specFailed = !active(spec) && spec.status !== 'PASSED';
  const ended = !running;
  const parts = partsOf(state, b, ended && b.stage !== 'ready');
  const progress = b.stage === 'ready' ? 100 : Math.round(parts.reduce((n, p) => n + WEIGHT[p.key] * p.value, 0));
  const now = nowOf(state, b, name, ended && b.stage !== 'ready', specFailed);
  // the companion counts from the Spec's start with the Spec's cost; a Build that came after it, from its own
  const companion = !build || build.ref === spec.id;
  const cost = (companion ? (state.usage?.costUsd ?? 0) : 0) + (b.usage?.costUsd ?? 0);
  const from = companion ? (spec.startedAt ?? spec.createdAt) : (build!.startedAt ?? build!.createdAt);
  const to = running ? null : (build?.endedAt ?? spec.endedAt);
  const live = running;

  const dataLanes: AgentLane[] = [
    { key: 'schema', label: 'Data model', who: whoOf(state.lanes.schema.text, 'Schema agent'), icon: Table2, state: state.lanes.schema.state, text: state.lanes.schema.text },
    { key: 'workflows', label: 'Workflows', who: whoOf(state.lanes.workflows.text, 'Workflows agent'), icon: Workflow, state: state.lanes.workflows.state, text: state.lanes.workflows.text },
    { key: 'look', label: 'Look', who: 'Look agent', icon: Palette, state: state.look && state.lanes.look.state === 'waiting' ? 'done' : state.lanes.look.state, text: state.lanes.look.text ?? (state.look ? 'From your brief' : undefined) },
    { key: 'seed', label: 'Demo data', who: 'Generator', icon: Sprout, state: state.lanes.seed.state, text: state.lanes.seed.text },
    { key: 'check', label: 'Checker', who: 'app:check', icon: ShieldCheck, state: state.lanes.check.state, text: state.lanes.check.text },
  ];
  const settle = (s: LaneState): LaneState => (ended && s === 'working' ? (b.stage === 'ready' ? 'done' : 'failed') : s);
  const mapLanes: AgentLane[] = [
    { key: 'screens', label: 'Site plan', who: 'Screens agent', icon: LayoutGrid, state: settle(state.lanes.screens.state), text: state.lanes.screens.text },
    ...state.agents.map((a) => ({ key: a.id, label: a.label, who: a.model, state: settle(a.state), text: a.text })),
  ];
  const pageLanes: AgentLane[] = b.agents.map((a) => ({ key: a.id, label: a.label, who: a.model, state: settle(a.state), text: a.text }));

  const stopBoth = async () => {
    try {
      // the Spec first: a Spec that stops ends its Build too; a Build still writing after its Spec passed stops by itself
      if (active(spec)) await action.mutateAsync({ id: spec.id, action: 'cancel' });
      if (active(build)) await action.mutateAsync({ id: build!.id, action: 'cancel' });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      toast('The build was stopped.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not stop the build');
    }
  };
  // again: the whole run when the data side didn't pass (it stays on this page), the Build alone when it did (its page)
  const again = async () => {
    try {
      const next = await action.mutateAsync({ id: spec.status === 'PASSED' && build ? build.id : spec.id, action: 'retry' });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      if (next.kind === 'BUILD') router.push(`/p/${slug}/build/${next.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start again');
    }
  };
  const resume = async () => {
    if (!build) return;
    try {
      const next = await action.mutateAsync({ id: build.id, action: 'continue' });
      router.push(`/p/${slug}/build/${next.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not continue the build');
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <AgentStage activity={now} size={64} className="min-w-0 flex-1">
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-meta text-muted-foreground">
              <span>Build #{build?.number ?? spec.number}</span>
              <span>·</span>
              <span className="studio-num">{duration(from, to)}</span>
              {cost > 0 && <><span>·</span><span className="studio-num" title="API-equivalent cost of the data side and the pages together">{money(cost)}</span></>}
              {!running && b.stage !== 'ready' && build && <><span>·</span><Link href={`/p/${slug}/build/${build.id}`} className="underline underline-offset-4 hover:text-foreground">Its log</Link></>}
            </p>
          </AgentStage>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {running && (
              <AlertDialog>
                <AlertDialogTrigger className="inline-flex h-9 items-center rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">Stop</AlertDialogTrigger>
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
            )}
          </div>
        </div>
        <Meter value={progress} tone={b.stage === 'ready' ? 'ok' : !running ? 'bad' : 'accent'} label="Build progress" />
        <PartsRail parts={parts} />
      </header>

      {b.stage === 'ready' && build && <ReadyCard s={b} job={build} project={project} slug={slug} />}
      {!running && b.stage !== 'ready' && (build && b.done ? (
        <Stopped s={b} job={buildJob ?? build} onRetry={again} onContinue={spec.status === 'PASSED' && buildJob?.resume?.ok ? resume : undefined} busy={action.isPending} />
      ) : (
        <section className="studio-rise flex flex-wrap items-start justify-between gap-4 rounded-xl border border-danger/30 bg-danger-soft/40 px-5 py-4">
          <p className="max-w-2xl text-[0.9375rem] text-foreground/90">{state.error ?? spec.error ?? 'The build stopped before your app was ready.'}</p>
          <button type="button" onClick={again} disabled={action.isPending} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">Build again</button>
        </section>
      ))}

      <div className="space-y-5">
        <AgentGroup title="Pages" lanes={pageLanes} live={live} wide />
        <AgentGroup title="Site map" lanes={mapLanes} live={live} wide />
        <AgentGroup title="Data, look and demo data" lanes={dataLanes} live={live} />
      </div>
      {admin && b.error && !running && <p className="text-meta text-muted-foreground">{b.error}</p>}
    </div>
  );
}
