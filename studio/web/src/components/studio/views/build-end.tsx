'use client';

/**
 * A build that stopped or didn't finish, on its stage: the conversation is folded away while the build runs, so its end and its actions are said here.
 *
 *   Stopped       what a stop left unmade, in one sentence, and Carry on (the thread's, thread/build.tsx `useBuild().fix`).
 *   Didn't finish what went wrong, in one sentence (build-run.ts `errorSentence`), and Fix it for me and Try again (`fix`, `retry`).
 *
 * Null while the build runs (a replay: until it reaches its end) and once the app is ready: the head says it is live, with Open the app and Watch the build
 * (build-header.tsx), and the demo people to sign in as are under the live window (demo-logins.tsx). One card that reads well in a column of ~560 px and as
 * a card floating over the stage, still under reduced motion.
 */
import type { ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { useBuild } from '@/components/studio/thread/build';
import { errorSentence, type BuildRun } from '@/components/studio/thread/build-run';
import { usePlan } from '@/components/studio/thread/plan';
import { useTicks } from '@/components/studio/thread/runs';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';
import type { BuildStage } from './build-canvas';
import { filmState, stateOf, type HeadState } from './build-header';
import './build-end.css';

/** A build that has ended, as its job says it, for a run that has not heard its end yet (the head's rule). */
const ENDED: Partial<Record<Job['status'], HeadState>> = { PASSED: 'done', CANCELLED: 'stopped', FAILED: 'failed' };

/** What a stop left unmade, in one sentence (the thread's Stop note says the same). */
function stoppedLine(run: BuildRun | null, app: string): string {
  if (!run) return 'Stopped. Everything made so far is kept.';
  const cur = run.pages.find((x) => x.show === 'stopped'), left = run.pages.filter((x) => x.show === 'raw').length;
  if (cur) return `${cur.title}${left ? ` and the ${left === 1 ? 'page' : `${left} pages`} after it aren’t` : ' isn’t'} made yet. Nothing is lost.`;
  const started = run.steps.find((s) => s.key === 'start')?.state === 'stopped';
  return started ? `Every page is made and checked; ${app} isn’t running yet.` : 'Every page is made; the checks didn’t finish. Nothing is lost.';
}

export function BuildEnd({ stage, project, className }: { stage: BuildStage; project: Project; className?: string }) {
  const build = useBuild();
  const plan = usePlan();
  const th = stage.th;
  const turn = th?.run.builds ?? [];
  const last = turn[turn.length - 1] ?? null;
  const entry = (last ? build.runs.find((x) => x.job.id === last.id) : null) ?? (th ? null : build.newest);
  const run = entry?.run ?? null;
  useTicks(run);
  const planEntry = th ? plan.runs.find((x) => x.job.id === th.run.spec.id) : plan.newest;
  useTicks(planEntry?.run);
  const told = stateOf(run, planEntry?.run, project);
  const job = entry?.job ?? last;
  const real = told === 'running' && run && !run.outcome && job ? ENDED[job.status] ?? told : told;
  // a replay ends when it reaches its end: until then it is the build running
  const replay = !!th && th.mode !== 'live';
  const state: HeadState = !replay ? filmState(th, real) : th.end.kind === 'running' ? 'running' : th.end.kind === 'ready' ? 'done' : real === 'failed' ? 'failed' : 'stopped';
  if (state !== 'stopped' && state !== 'failed') return null;

  // the actions are the newest build's (and the newest plan's): an older turn's end only says how it ended
  const newest = !!entry && entry === build.newest && !replay;
  const name = project.name;
  // stopped, or didn't finish: the plan's when the plan ended the turn, else the build's
  const planEnded = !!planEntry && (!run || run.live) && !planEntry.run.outcome?.ok && (planEntry.run.halted || planEntry.run.cancelled || !!planEntry.run.outcome);
  const helped = [...(turn.map((j) => build.runs.find((x) => x.job.id === j.id)).filter(Boolean) as { job: Job; run: BuildRun }[])].reverse()
    .find((x) => x.run.outcome && !x.run.outcome.ok && !x.run.cancelled);
  const failedPage = helped?.run.pages.find((x) => x.show === 'failed') ?? helped?.run.pages.find((x) => x.show === 'stopped');
  const stopped = state === 'stopped';
  const sentence = planEnded
    ? (stopped ? 'The plan stopped before the pages were written. Everything made so far is kept.' : 'Studio couldn’t finish the plan, so it can’t be built yet.')
    : stopped ? stoppedLine(run, name) : `${errorSentence(helped?.run ?? run ?? undefined, failedPage)} Every page made so far is kept.`;
  const busy = planEnded ? plan.retrying : !!build.acting;
  const actions: ReactNode = !newest && !(planEnded && planEntry === plan.newest && !replay) ? null
    : planEnded ? <Act primary busy={plan.retrying} onClick={plan.carryOn} icon="play">Carry on</Act>
    : stopped ? <Act primary busy={build.acting === 'continue'} disabled={busy} onClick={build.fix} icon="play">Carry on</Act>
    : <>
        <Act primary busy={build.acting === 'continue'} disabled={busy} onClick={build.fix} icon="wrench">Fix it for me</Act>
        {build.tries > 0 && <Act busy={build.acting === 'retry'} disabled={busy} onClick={build.retry} icon="arrow-counter-clockwise">Try again</Act>}
      </>;
  return (
    <section className={cn('s-be', className)} data-end={stopped ? 'stopped' : 'failed'} aria-labelledby="s-be-title" role={stopped ? undefined : 'alert'}>
      <header className="s-be__head">
        <span className="s-be__mark" aria-hidden="true"><Icon name={stopped ? 'stop' : 'warning-circle'} /></span>
        <div className="s-be__words">
          <h2 id="s-be-title" className="s-be__title">{stopped ? (planEnded ? 'The plan stopped' : 'The build stopped') : planEnded ? 'The plan didn’t finish' : 'The build didn’t finish'}</h2>
          <p className="s-be__line">{sentence}</p>
        </div>
      </header>
      {actions && <div className="s-be__acts">{actions}</div>}
    </section>
  );
}

function Act({ primary, busy, disabled, onClick, icon, children }: { primary?: boolean; busy?: boolean; disabled?: boolean; onClick: () => void; icon: string; children: ReactNode }) {
  return (
    <button type="button" className={cn('k-btn k-btn--sm', primary ? 'k-btn--primary' : 'k-btn--secondary')} aria-busy={busy || undefined} disabled={disabled && !busy} onClick={onClick}>
      <span className="k-btn__label"><Icon name={icon} size="sm" />{children}</span><span className="k-spinner" />
    </button>
  );
}
