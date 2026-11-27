'use client';

/**
 * The end of a website's build on its stage (the app's is build-end.tsx; same card, same classes): the conversation is folded away while the build runs,
 * so its end and its actions are said here.
 *
 *   Stopped       what a stop left unmade, in one sentence, and Carry on.
 *   Didn't finish what went wrong, and Fix it for me and Try again (the thread's own, thread/build.tsx).
 * Nothing is drawn while the build runs, nor once the site is ready: the head says it is live, with Open the site.
 */
import type { ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { useBuild } from '@/components/studio/thread/build';
import { usePlan } from '@/components/studio/thread/plan';
import type { SiteFilm } from '@/lib/studio/theater/use-site-film';
import { cn } from '@/lib/utils';
import './build-end.css';

export function SiteBuildEnd({ film, className }: { film: SiteFilm; className?: string }) {
  const build = useBuild();
  const plan = usePlan();
  const { state, frame } = film;
  const replay = film.mode !== 'live';
  const end = frame.end;
  if (end === 'running' || end === 'ready') return null;
  const newest = !replay && film.run.spec.id === plan.newest?.job.id;

  const planEnded = !!state.end.plan;
  const stopped = end === 'stopped';
  const left = state.pages.filter((p) => p.phase !== 'ready').length;
  const sentence = planEnded
    ? (stopped ? 'The plan stopped before the pages were written. Everything made so far is kept.' : 'Studio couldn’t finish the plan, so it can’t be built yet.')
    : stopped ? (left ? `${left} of ${state.pages.length} pages ${left === 1 ? 'isn’t' : 'aren’t'} made yet. Nothing is lost.` : 'Every page is made; the checks didn’t finish. Nothing is lost.')
    : `${state.end.summary || 'Something went wrong.'} Every page made so far is kept.`;
  const busy = planEnded ? plan.retrying : !!build.acting;
  const actions: ReactNode = !newest ? null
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
