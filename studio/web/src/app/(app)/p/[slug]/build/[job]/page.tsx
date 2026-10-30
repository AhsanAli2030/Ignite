'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import type { StoredJobEvent } from 'studio-shared';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { describe } from '@/components/studio/build/describe';
import { GateList } from '@/components/studio/build/gates';
import { PhaseTimeline } from '@/components/studio/build/phase-timeline';
import { EmptyNote, Eyebrow, Ghost, StatusMark, duration, money } from '@/components/studio/primitives';
import { keys, subscribeJob, useJob, useJobAction, useProject } from '@/lib/studio/api';

/** Re-renders every second while `on`, so elapsed time ticks. */
function useTick(on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

export default function JobPage({ params }: { params: Promise<{ slug: string; job: string }> }) {
  const { slug, job: jobId } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const { data: job, isLoading, error } = useJob(jobId);
  const { data: project } = useProject(slug);
  const action = useJobAction(slug);
  // Events are kept per job id, so moving to another build (Retry) starts from an empty list
  // without resetting state inside the effect.
  const [stream, setStream] = useState<{ jobId: string; events: StoredJobEvent[] }>({ jobId, events: [] });
  const events = useMemo(() => (stream.jobId === jobId ? stream.events : []), [stream, jobId]);

  useEffect(() => {
    return subscribeJob(jobId, (e) => {
      setStream((cur) => {
        const xs = cur.jobId === jobId ? cur.events : [];
        return { jobId, events: xs.some((x) => x.seq === e.seq) ? xs : [...xs, e].sort((a, b) => a.seq - b.seq) };
      });
      if (e.type === 'done') {
        qc.invalidateQueries({ queryKey: keys.job(jobId) });
        qc.invalidateQueries({ queryKey: keys.project(slug) });
        qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      }
    });
  }, [jobId, slug, qc]);

  const view = useMemo(() => describe(events, job?.status), [events, job?.status]);
  const finished = !!view.done || (job && job.status !== 'RUNNING' && job.status !== 'QUEUED');
  const running = !finished;
  useTick(running);

  const retry = async () => {
    try {
      const next = await action.mutateAsync({ id: jobId, action: 'retry' });
      router.push(`/p/${slug}/build/${next.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start a new build');
    }
  };
  const cancel = async () => {
    try {
      await action.mutateAsync({ id: jobId, action: 'cancel' });
      qc.invalidateQueries({ queryKey: keys.job(jobId) });
      toast('The build was cancelled.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not cancel the build');
    }
  };

  if (isLoading) {
    return <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]"><div className="space-y-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="flex gap-4"><Ghost className="size-5 rounded-full" /><Ghost className="h-5 w-64" /></div>)}</div><Ghost className="hidden h-72 lg:block" /></div>;
  }
  if (error || !job) {
    return <EmptyNote title="This build isn’t here." action={<Link href={`/p/${slug}/build`} className="text-sm underline underline-offset-4">See all builds</Link>}>The link may be from an older version of the project.</EmptyNote>;
  }

  const status = view.done ? (job.status === 'CANCELLED' ? 'CANCELLED' : view.done.ok ? 'PASSED' : 'FAILED') : job.status;
  const turns = view.usage?.turns ?? job.turns;
  const cost = view.usage?.costUsd ?? job.costUsd;
  const notes = events.filter((e) => e.type === 'note').map((e) => (e as Extract<StoredJobEvent, { type: 'note' }>).text);

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href={`/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> All builds</Link>
        <div className="flex items-center gap-4">
          <span className="studio-num text-meta text-muted-foreground">Build #{job.number} · brief v{job.briefVersion}</span>
          <StatusMark status={status} />
        </div>
      </div>

      {view.done && status === 'PASSED' && view.done.simulated && (
        <section className="studio-rise grid gap-3 border-y border-border py-8">
          <Eyebrow>Simulated build</Eyebrow>
          <h2 className="studio-display text-[2rem] leading-tight">Build #{job.number} was a rehearsal.</h2>
          <p className="max-w-2xl text-[1rem] leading-relaxed text-muted-foreground">
            This prototype replays what a build looks like. The Builder that writes the spec, generates the app and starts it isn’t connected yet, so
            no app was generated and there is nothing to preview. Once it is connected, the same brief builds for real and this page links to the running app.
          </p>
        </section>
      )}

      {view.done && status === 'PASSED' && !view.done.simulated && (
        <section className="studio-rise grid gap-6 border-y border-success/30 py-8 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="space-y-3">
            <Eyebrow className="text-success">All gates green</Eyebrow>
            <h2 className="studio-display text-[2rem] leading-tight">Build #{job.number} passed.</h2>
            <p className="max-w-2xl text-[1rem] leading-relaxed text-muted-foreground">{view.done.summary}</p>
            {view.done.gaps.length > 0 && (
              <div className="pt-2">
                <p className="text-meta text-muted-foreground">Built with a fallback where the kit has a gap:</p>
                <ul className="mt-1.5 space-y-1 text-[0.9375rem]">{view.done.gaps.map((g) => <li key={g} className="flex gap-2"><span className="text-faint">—</span><span>{g}</span></li>)}</ul>
              </div>
            )}
          </div>
          <Link href={`/p/${slug}/preview`} className="inline-flex h-10 items-center gap-1.5 self-start rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright sm:self-end">
            Open the preview <ArrowUpRight className="size-3.5" />
          </Link>
        </section>
      )}

      {view.done && status !== 'PASSED' && (
        <section className="studio-rise grid gap-6 border-y border-danger/30 py-8 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="space-y-3">
            <Eyebrow className="text-danger">{status === 'CANCELLED' ? 'Cancelled' : 'Needs attention'}</Eyebrow>
            <h2 className="studio-display text-[2rem] leading-tight">{status === 'CANCELLED' ? `Build #${job.number} was cancelled.` : `Build #${job.number} stopped.`}</h2>
            <p className="max-w-2xl text-[1rem] leading-relaxed text-foreground/85">{view.error?.message ?? view.done.summary}</p>
            {status !== 'CANCELLED' && notes.length > 0 && <p className="max-w-2xl text-[0.9375rem] text-muted-foreground">Studio’s last step: {notes[notes.length - 1].replace(/\.$/, '')}.</p>}
          </div>
          <button type="button" onClick={retry} disabled={action.isPending} className="inline-flex h-10 items-center gap-1.5 self-start rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50 sm:self-end">
            <RotateCcw className="size-3.5" /> {action.isPending ? 'Starting…' : 'Build again'}
          </button>
        </section>
      )}

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
        <section aria-labelledby="phases-h" className="min-w-0">
          <h2 id="phases-h" className="studio-display mb-6 text-[1.5rem] leading-none">What Studio is doing</h2>
          {!view.started ? (
            <div className="flex items-center gap-4 text-[0.9375rem] text-muted-foreground">
              <span className="relative grid size-5 place-items-center"><span className="absolute size-3 rounded-full bg-primary/30 motion-safe:animate-ping" /><span className="relative size-2 rounded-full bg-primary" /></span>
              Queued — the builder starts in a moment.
            </div>
          ) : (
            <PhaseTimeline phases={view.phases} activity={view.activity} />
          )}
        </section>

        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <GateList gates={view.gates} running={running} />
          <section aria-label="Usage">
            <Eyebrow className="mb-2">Usage</Eyebrow>
            <dl className="grid grid-cols-3 border-y border-border">
              {[
                ['Turns', String(turns)],
                [job.billing === 'subscription' ? 'Cost (API-equivalent)' : 'Cost', money(cost)],
                ['Elapsed', duration(job.startedAt && events.length > 0 ? job.startedAt : null, view.done ? (job.endedAt ?? events[events.length - 1]?.at ?? null) : null)],
              ].map(([k, v], i) => (
                <div key={k} className={i > 0 ? 'border-l border-border py-3 pl-3' : 'py-3'}>
                  <dt className="text-meta text-muted-foreground">{k}</dt>
                  <dd className="studio-num mt-0.5 text-[1.0625rem]">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="flex flex-wrap gap-3">
            {running && (
              <AlertDialog>
                <AlertDialogTrigger className="inline-flex h-9 items-center rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">Cancel build</AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="studio-display text-xl font-normal">Cancel build #{job.number}?</AlertDialogTitle>
                    <AlertDialogDescription>Studio stops where it is. Nothing is lost: the brief stays approved, and you can build again at any time.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep building</AlertDialogCancel>
                    <AlertDialogAction onClick={cancel} className="bg-danger text-background hover:bg-danger/90">Cancel the build</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </aside>
      </div>


    </div>
  );
}
