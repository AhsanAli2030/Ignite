'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import type { StoredJobEvent } from 'studio-shared';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { BuildStage, type PageDrafts } from '@/components/studio/build/build-stage';
import { foldBuild } from '@/components/studio/build/build-state';
import { describe } from '@/components/studio/build/describe';
import { GateList } from '@/components/studio/build/gates';
import { PhaseTimeline } from '@/components/studio/build/phase-timeline';
import { EmptyNote, Eyebrow, Ghost, StatusMark, duration, money } from '@/components/studio/primitives';
import { keys, subscribeJob, useJob, useJobAction, useProject } from '@/lib/studio/api';
import { SiteBuildJob } from '@/components/studio/site/build';
import { useAuthStore } from '@/lib/stores';

const NO_DRAFTS: PageDrafts = {};

/** Re-renders every second while `on`, so elapsed time ticks. */
function useTick(on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

/** A website's build has its own page (pages as tiles, four gates); an app's is below. */
export default function JobPage({ params }: { params: Promise<{ slug: string; job: string }> }) {
  const { slug, job: jobId } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-6"><Ghost className="h-8 w-64" /><Ghost className="h-96" /></div>;
  return project.kind === 'SITE' ? <SiteBuildJob slug={slug} jobId={jobId} /> : <AppJob slug={slug} jobId={jobId} />;
}

function AppJob({ slug, jobId }: { slug: string; jobId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: job, isLoading, error } = useJob(jobId);
  const { data: project } = useProject(slug);
  const action = useJobAction(slug);
  // Events are kept per job id, so moving to another build (Retry) starts from an empty list
  // without resetting state inside the effect.
  const [stream, setStream] = useState<{ jobId: string; events: StoredJobEvent[] }>({ jobId, events: [] });
  const events = useMemo(() => (stream.jobId === jobId ? stream.events : []), [stream, jobId]);
  // what each page writer is writing right now (live-only), by page
  const [live, setLive] = useState<{ jobId: string; drafts: PageDrafts }>({ jobId, drafts: {} });
  const drafts = live.jobId === jobId ? live.drafts : NO_DRAFTS;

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
    }, (e) => {
      if (e.type !== 'build.draft') return;
      setLive((cur) => ({ jobId, drafts: { ...(cur.jobId === jobId ? cur.drafts : {}), [e.page]: { sketch: e.sketch, writer: e.writer } } }));
    });
  }, [jobId, slug, qc]);

  const view = useMemo(() => describe(events, job?.status), [events, job?.status]);
  const build = useMemo(() => foldBuild(events), [events]);
  const admin = useAuthStore((st) => st.user?.roles?.includes('ADMIN') ?? false);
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
  // "Continue from here": a new build that keeps what this one wrote and checked
  const resume = async () => {
    try {
      const next = await action.mutateAsync({ id: jobId, action: 'continue' });
      router.push(`/p/${slug}/build/${next.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not continue the build');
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

  const cancelDialog = running ? (
    <AlertDialog>
      <AlertDialogTrigger className="inline-flex h-9 items-center rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">Stop</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="studio-display text-xl font-normal">Stop build #{job.number}?</AlertDialogTitle>
          <AlertDialogDescription>Studio stops where it is. Nothing is lost: the pages written so far are kept, so you can continue from there — or build again from the start.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep building</AlertDialogCancel>
          <AlertDialogAction onClick={cancel} className="bg-danger text-background hover:bg-danger/90">Stop the build</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ) : null;

  // what admins see under "Behind the scenes": the generator's phases, its checks, Claude's notes, usage
  const behind = (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
      <section aria-labelledby="phases-h" className="min-w-0">
        <h3 id="phases-h" className="studio-display mb-6 text-[1.25rem] leading-none">Phases</h3>
        {!view.started ? <p className="text-[0.9375rem] text-muted-foreground">Queued — the builder starts in a moment.</p> : <PhaseTimeline phases={view.phases} activity={view.activity} />}
        {view.error && <p className="mt-6 text-[0.9375rem] text-danger">{view.error.message}</p>}
        {status !== 'PASSED' && notes.length > 0 && <p className="mt-2 text-meta text-muted-foreground">Last note: {notes[notes.length - 1]}</p>}
      </section>
      <aside className="space-y-8">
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
      </aside>
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href={`/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> All builds</Link>
        <div className="flex items-center gap-4">
          <span className="studio-num text-meta text-muted-foreground">Build #{job.number} · brief v{job.briefVersion}</span>
          <StatusMark status={status} />
        </div>
      </div>

      {view.done && status === 'PASSED' && view.done.simulated ? (
        <section className="studio-rise grid gap-3 border-y border-border py-8">
          <Eyebrow>Simulated build</Eyebrow>
          <h2 className="studio-display text-[2rem] leading-tight">Build #{job.number} was a rehearsal.</h2>
          <p className="max-w-2xl text-[1rem] leading-relaxed text-muted-foreground">This prototype replays what a build looks like; no app was generated.</p>
        </section>
      ) : (
        <>
          <BuildStage s={build} job={job} project={project} slug={slug} admin={admin} behind={behind} onRetry={retry} onContinue={resume} retrying={action.isPending} cancel={cancelDialog} drafts={drafts} />
          {/* what the build could not deliver or prove, said plainly: nothing the person asked for is dropped in silence */}
          {view.done && (view.done.gaps?.length ?? 0) > 0 && (
            <section aria-labelledby="gaps-h" className="studio-rise space-y-3 border-t border-border pt-6">
              <h2 id="gaps-h" className="studio-display text-[1.375rem] leading-tight">Not in this build yet</h2>
              <p className="max-w-2xl text-[0.9375rem] text-muted-foreground">You asked for these, and this build doesn’t do them yet. Change the brief, or build again once they are possible.</p>
              <ul className="space-y-2">
                {view.done.gaps!.map((g, i) => (
                  <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem]">{g}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
