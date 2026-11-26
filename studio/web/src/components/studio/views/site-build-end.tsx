'use client';

/**
 * The end of a website's build on its stage (the app's is build-end.tsx; same card, same classes): the conversation is folded away while the build runs,
 * so its end and its actions are said here.
 *
 *   Ready         "Your site is ready": its name, how long it took (from Approve), its address and Open the site, the Inbox; where each form's messages
 *                 go; the sample words to replace (the plan's own note, and how many sections still hold made-up quotes, figures or names); where the
 *                 design came from, and that it was saved to the library when it was a new one and the build left nothing to look at. Watch the build
 *                 replays it.
 *   Stopped       what a stop left unmade, in one sentence, and Carry on.
 *   Didn't finish what went wrong, and Fix it for me and Try again (the thread's own, thread/build.tsx).
 * Null while the build runs (a replay: until it reaches its end).
 */
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { useBuild } from '@/components/studio/thread/build';
import { usePlan } from '@/components/studio/thread/plan';
import type { Project } from '@/lib/mock/studio/schemas';
import type { SiteFilm } from '@/lib/studio/theater/use-site-film';
import { cn } from '@/lib/utils';
import './build-end.css';
import './site-build-end.css';

const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${Math.floor(s % 60)}s`;
const hostOf = (url: string) => { try { return new URL(url, window.location.href).host; } catch { return url; } };

export function SiteBuildEnd({ film, project, className }: { film: SiteFilm; project: Project; className?: string }) {
  const { setView } = useWorkspace();
  const build = useBuild();
  const plan = usePlan();
  const router = useRouter(), q = useSearchParams();
  const { state, frame, name } = film;
  const replay = film.mode !== 'live';
  const end = frame.end;
  if (end === 'running') return null;
  const newest = !replay && film.run.spec.id === plan.newest?.job.id;

  if (end === 'ready') {
    const took = state.end.at !== null ? fmt(state.end.at / 1000) : null;
    const url = project.preview?.webUrl ?? film.url;
    const forms = state.plan?.forms ?? [];
    const samples = state.pages.reduce((n, p) => n + p.sections.filter((s) => s.samples).length, 0);
    const design = frame.design;
    const watch = !replay ? () => {
      const p = new URLSearchParams(q.toString());
      p.set('watch', film.run.spec.id); p.delete('from'); p.delete('speed');
      router.replace(`?${p.toString()}`, { scroll: false });
    } : undefined;
    return (
      <section className={cn('s-be s-sbe', className)} data-end="ready" aria-labelledby="s-be-title">
        <header className="s-be__head">
          <span className="s-be__seal" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6.5 12.4l3.6 3.6 7.4-8" pathLength={1} /></svg></span>
          <div className="s-be__words">
            <h2 id="s-be-title" className="s-be__title">Your site is ready</h2>
            <p className="s-be__line"><b>{name}</b> is live{took && <> · <span className="k-num">Built in {took}</span></>}</p>
          </div>
        </header>
        <div className="s-be__go">
          {url && (
            <a className="s-be__url" href={url} target="_blank" rel="noopener noreferrer" {...tip('Open it in a new tab')}>
              <Icon name="lock-simple" size="sm" className="s-be__url-i" /><span>{hostOf(url)}</span><Icon name="arrow-up-right" size="sm" className="s-be__url-i" />
            </a>
          )}
          <button type="button" className="k-btn k-btn--primary k-btn--sm s-be__open" onClick={() => setView('app')}>
            <span className="k-btn__label">Open the site<Icon name="arrow-right" size="sm" /></span>
          </button>
          {forms.length > 0 && (
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setView('app')}>
              <span className="k-btn__label"><Icon name="envelope-simple" size="sm" />The Inbox</span>
            </button>
          )}
        </div>
        {forms.length > 0 && (
          <div className="s-be__people">
            <h3 className="s-be__h">Where messages go</h3>
            <ul className="s-be__list">
              {forms.map((f) => (
                <li key={f.key} className="s-be__person" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
                  <span className="s-be__who"><b className="s-be__name">{f.title}</b><span className="s-be__role">{f.sendTo ? `Sent to ${f.sendTo}` : 'Sent to your account’s email'} and kept in the Inbox</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {(samples > 0 || state.say) && (
          <div className="s-be__people">
            <h3 className="s-be__h">Sample words to replace</h3>
            {state.say && <p className="s-be__note" style={{ marginTop: 0 }}>{state.say}</p>}
            {samples > 0 && <p className="s-be__note">{samples} section{samples === 1 ? ' uses' : 's use'} made-up quotes, figures or names where the brief had none. Ask for a change in the Preview with the real ones, like “Use these words from our clients: …”.</p>}
          </div>
        )}
        {design && (
          <p className="s-be__note">
            {design.from === 'library' ? <>The design came from the library: “{design.name}”, made {name}’s own.</>
              // (the build says so in a note once it has saved the design: studio/builder/src/site/build-run.ts `saveDesign`)
              : state.notes.some((n) => /saved to the design library/i.test(n)) ? <>Your design was saved to the library, so a future site can start from it.</> : <>The design is a new one, {design.name}.</>}
          </p>
        )}
        {watch && (
          <footer className="s-be__foot">
            <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={watch}><span className="k-btn__label"><Icon name="play" size="sm" />Watch the build</span></button>
          </footer>
        )}
      </section>
    );
  }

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
