'use client';

/**
 * The end of a build on its stage (the Approve design §5): the conversation is folded away while the build runs, so its end and its actions are said here.
 *
 *   Ready         "Your app is ready": its name, how long it took (from Approve), its live address and Open the app, then Sign in as: one row per demo
 *                 person (one per role), with their email and password in full (each copied with a press; where copying is not allowed the text is
 *                 selected for ⌘C) and Open as <role>, which opens the App view signed in as them (lib/studio/open-as.ts). Watch the build replays it.
 *   Stopped       what a stop left unmade, in one sentence, and Carry on (the thread's, thread/build.tsx `useBuild().fix`).
 *   Didn't finish what went wrong, in one sentence (build-run.ts `errorSentence`), and Fix it for me and Try again (`fix`, `retry`).
 *
 * Null while the build runs (a replay: until it reaches its end). One card that reads well in a column of ~560 px and as a card floating over the stage;
 * Ready has a calm celebration (its tick drawn in, a soft ember glow), still under reduced motion.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { DemoLogin } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { useBuild } from '@/components/studio/thread/build';
import { errorSentence, type BuildRun } from '@/components/studio/thread/build-run';
import { usePlan } from '@/components/studio/thread/plan';
import { useTicks } from '@/components/studio/thread/runs';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { setOpenAs } from '@/lib/studio/open-as';
import { roleBook, roleVars, toneOf, type RoleBook } from '@/lib/studio/theater/roles';
import { cn } from '@/lib/utils';
import type { BuildStage } from './build-canvas';
import { filmState, stateOf, type HeadState } from './build-header';
import type { LiveWindowState } from './live-window';
import './build-end.css';

const fmt = (s: number) => `${Math.floor(s / 60) ? `${Math.floor(s / 60)}m ` : ''}${Math.floor(s % 60)}s`;
/** A build that has ended, as its job says it, for a run that has not heard its end yet (the head's rule). */
const ENDED: Partial<Record<Job['status'], HeadState>> = { PASSED: 'done', CANCELLED: 'stopped', FAILED: 'failed' };
const words = (role: string) => role.toLowerCase().replace(/_+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const nameOf = (l: DemoLogin) => l.label.split(' · ')[0] || l.email;
const roleOf = (l: DemoLogin) => l.label.split(' · ').slice(1).join(' · ') || (l.role ? words(l.role) : 'Demo person');
const hostOf = (url: string) => { try { return new URL(url).host; } catch { return url; } };
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** What a stop left unmade, in one sentence (the thread's Stop note says the same). */
function stoppedLine(run: BuildRun | null, app: string): string {
  if (!run) return 'Stopped. Everything made so far is kept.';
  const cur = run.pages.find((x) => x.show === 'stopped'), left = run.pages.filter((x) => x.show === 'raw').length;
  if (cur) return `${cur.title}${left ? ` and the ${left === 1 ? 'page' : `${left} pages`} after it aren’t` : ' isn’t'} made yet. Nothing is lost.`;
  const started = run.steps.find((s) => s.key === 'start')?.state === 'stopped';
  return started ? `Every page is made and checked; ${app} isn’t running yet.` : 'Every page is made; the checks didn’t finish. Nothing is lost.';
}

export function BuildEnd({ stage, project, live, className }: { stage: BuildStage; project: Project; live: LiveWindowState | null; className?: string }) {
  const { slug, setView } = useWorkspace();
  const build = useBuild();
  const plan = usePlan();
  const router = useRouter(), q = useSearchParams();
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
  if (state !== 'done' && state !== 'stopped' && state !== 'failed') return null;

  // the actions are the newest build's (and the newest plan's): an older turn's end only says how it ended
  const newest = !!entry && entry === build.newest && !replay;
  const name = project.name;
  if (state === 'done') {
    const from = th?.run.spec.startedAt ?? th?.run.spec.createdAt ?? job?.startedAt;
    const to = job?.endedAt;
    const took = from && to ? fmt(Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000)) : th?.m.done != null ? fmt(th.m.done / 1000) : null;
    const logins = live?.logins.length ? live.logins : project.preview?.logins ?? [];
    const url = project.preview?.webUrl ?? live?.webUrl ?? null;
    const book = live?.roles ?? roleBook(stage.brief);
    const watch = th && !replay ? () => {
      const p = new URLSearchParams(q.toString());
      p.set('watch', th.run.spec.id); p.delete('from'); p.delete('speed');
      router.replace(`?${p.toString()}`, { scroll: false });
    } : undefined;
    return (
      <section className={cn('s-be', className)} data-end="ready" aria-labelledby="s-be-title">
        <header className="s-be__head">
          <span className="s-be__seal" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M6.5 12.4l3.6 3.6 7.4-8" pathLength={1} /></svg>
          </span>
          <div className="s-be__words">
            <h2 id="s-be-title" className="s-be__title">Your app is ready</h2>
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
            <span className="k-btn__label">Open the app<Icon name="arrow-right" size="sm" /></span>
          </button>
        </div>
        {logins.length > 0 && (
          <div className="s-be__people">
            <h3 className="s-be__h">Sign in as</h3>
            <ul className="s-be__list">
              {logins.map((l, i) => (
                <Person key={l.email} login={l} book={book} i={i} onOpen={() => { setOpenAs(slug, l); setView('app'); }} />
              ))}
            </ul>
            <p className="s-be__note">Demo people, one for each kind of user. Their data is made up.</p>
          </div>
        )}
        {watch && (
          <footer className="s-be__foot">
            <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={watch}>
              <span className="k-btn__label"><Icon name="play" size="sm" />Watch the build</span>
            </button>
          </footer>
        )}
      </section>
    );
  }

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

/** One demo person: who they are, their sign-in in full (each part copied with a press), and Open as. */
function Person({ login, book, i, onOpen }: { login: DemoLogin; book: RoleBook; i: number; onOpen: () => void }) {
  const tone = login.role ? toneOf(book, login.role) : null;
  const v = tone ? roleVars(tone) : null;
  const style = { '--i': i, ...(v ? { '--be-role': v.line, '--be-role-chip': v.chip, '--be-role-ink': v.ink } : {}) } as CSSProperties;
  const role = roleOf(login);
  return (
    <li className="s-be__person" style={style}>
      <span className="s-be__av" aria-hidden="true">{(nameOf(login).trim()[0] ?? '?').toUpperCase()}</span>
      <span className="s-be__who">
        <b className="s-be__name">{nameOf(login)}</b>
        <span className="s-be__role">{role}</span>
      </span>
      <button type="button" className="k-btn k-btn--secondary k-btn--sm s-be__as" onClick={onOpen} aria-label={`Open the app signed in as ${nameOf(login)}, ${role}`}>
        <span className="k-btn__label">Open as {role}<Icon name="arrow-right" size="sm" /></span>
      </button>
      <span className="s-be__keys">
        <Secret icon="envelope-simple" label="Email" text={login.email} />
        <Secret icon="key" label="Password" text={login.password} />
      </span>
    </li>
  );
}

/** A sign-in's part, shown whole: copied with a press (a tick says so); where copying is not allowed the text is selected, to copy with the keys. */
function Secret({ icon, label, text }: { icon: string; label: string; text: string }) {
  const [said, setSaid] = useState<'copied' | 'press' | null>(null);
  const copy = (el: HTMLElement | null) => {
    const shown = (s: 'copied' | 'press') => { setSaid(s); setTimeout(() => setSaid((x) => (x === s ? null : x)), s === 'press' ? 2600 : 1600); };
    (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(
      () => shown('copied'),
      () => {
        // (copying needs https or localhost: the text is selected instead)
        const value = el?.parentElement?.querySelector('code');
        const sel = window.getSelection();
        if (value && sel) { sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(value); sel.addRange(r); }
        shown('press');
      },
    );
  };
  return (
    <span className="s-be__key" data-said={said ?? undefined}>
      <Icon name={icon} size="sm" className="s-be__key-i" />
      <span className="k-sr">{label}: </span>
      <code className="s-be__val">{text}</code>
      <button type="button" className="k-iconbtn k-iconbtn--xs s-be__copy" aria-label={`Copy the ${label.toLowerCase()}`} {...tip(said === 'press' ? null : `Copy the ${label.toLowerCase()}`)} onClick={(e) => copy(e.currentTarget)}>
        <Icon name={said === 'copied' ? 'check' : 'copy'} size="sm" />
      </button>
      {said && <span className="s-be__said" role="status">{said === 'copied' ? 'Copied' : `Press ${isMac() ? '⌘C' : 'Ctrl+C'}`}</span>}
    </span>
  );
}
