'use client';

/**
 * One exchange in the workspace chat: what the person asked, then Studio's turn. While it works the turn shows the
 * agent's reasoning ("Thinking…"), what it says and each step it takes (a step about a page opens that page);
 * once done, a card for the change — its name, the pages it touched, Compare, Undo — and its answer.
 */
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight, ArrowUpRight, Brain, Check, ChevronRight, Database, Eye, FilePlus2, FileText, Loader2, Menu, MessageSquare, Palette, Pencil,
  RefreshCw, RotateCcw, ShieldCheck, SplitSquareHorizontal, Square, Trash2, Type, Undo2, X, type LucideIcon,
} from 'lucide-react';
import type { StepVerb } from 'studio-shared';
import { CHANGE_STEPS, foldChange, type Beat, type ChangeState, type Shot, type Step } from '@/components/studio/preview/change-state';
import { Dots, ago, duration, money } from '@/components/studio/primitives';
import type { Job } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';
import { changeActivity } from '../avatar/activity';
import { AgentAvatar, type AvatarState } from '../avatar/agent-avatar';
import { useNoun } from './noun';
import { useJobStream } from './use-job-stream';

export type Live = { state: ChangeState; thinking: string[] };

const VERB: Record<StepVerb, LucideIcon> = {
  read: Eye, edit: Pencil, add: FilePlus2, remove: Trash2, look: Palette, menu: Menu, text: Type, data: Database,
  check: ShieldCheck, update: RefreshCw, answer: MessageSquare,
};

const openable = (path?: string) => !!path && !path.includes('[');

export function Mark({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('grid shrink-0 place-items-center bg-primary/12 text-primary', size === 'lg' ? 'size-12 rounded-2xl' : 'size-6 rounded-md')} aria-hidden>
      <svg viewBox="0 0 24 24" className={size === 'lg' ? 'size-5' : 'size-3.5'} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
      </svg>
    </span>
  );
}

/** What the person asked, and the page they were on. */
export function YouAsked({ job }: { job: Job }) {
  const noun = useNoun();
  if (job.ref) {
    return <p className="flex items-center justify-center gap-1.5 text-[0.75rem] text-muted-foreground"><Undo2 className="size-3" /> You asked to put the {noun} back</p>;
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="max-w-[88%] rounded-2xl rounded-br-md border border-border bg-card px-3.5 py-2.5 text-[0.875rem] leading-relaxed whitespace-pre-wrap text-foreground shadow-[var(--shadow-sm)]">{job.prompt}</div>
      {job.pagePath && <span className="studio-num pr-1 text-[0.6875rem] text-faint">on {job.pagePath}</span>}
    </div>
  );
}

/** The agent's reasoning: open while it thinks, folded once it acts. */
function Thinking({ text, active }: { text: string[]; active: boolean }) {
  const [open, setOpen] = useState(false);
  if (!text.length && !active) return null;
  const shown = active || open;
  return (
    <div className="text-[0.8125rem]">
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={active} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground disabled:hover:text-muted-foreground">
        <Brain className="size-3.5" />
        {active ? <span className="studio-shimmer-text">Thinking</span> : 'Finished thinking'}
        {!active && <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />}
      </button>
      {shown && text.length > 0 && (
        <div className="mt-1.5 max-h-48 overflow-y-auto border-l-2 border-border pl-3 text-[0.78125rem] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {text.join('\n\n')}
        </div>
      )}
    </div>
  );
}

function StepRow({ step, onOpen }: { step: Step; onOpen: (path: string) => void }) {
  const Icon = VERB[step.verb] ?? Pencil;
  const go = step.page && openable(step.page.path) ? () => onOpen(step.page!.path!) : null;
  return (
    <li className="group flex items-center gap-2 py-[3px] text-[0.8125rem]">
      <span className="grid size-4 shrink-0 place-items-center" aria-hidden>
        {step.state === 'run' ? <Loader2 className="size-3.5 text-primary motion-safe:animate-spin" /> : step.state === 'fail' ? <X className="size-3.5 text-danger" /> : <Icon className="size-3.5 text-muted-foreground" />}
      </span>
      <span className={cn('min-w-0 truncate', step.state === 'run' ? 'text-foreground' : 'text-muted-foreground')}>{step.label}</span>
      {go && (
        <button type="button" onClick={go} className="studio-num ml-auto inline-flex shrink-0 items-center gap-1 rounded px-1 text-[0.6875rem] text-faint opacity-70 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground" title="Open it in the preview">
          {step.page!.path} <ArrowUpRight className="size-3" />
        </button>
      )}
      {step.detail && step.state === 'fail' && <span className="sr-only">{step.detail}</span>}
    </li>
  );
}

/** Reads one after another are one line ("Read Home, Shop and 2 more"); everything else as it came. */
function Timeline({ beats, onOpen }: { beats: Beat[]; onOpen: (path: string) => void }) {
  const out: ReactNode[] = [];
  let steps: Step[] = [];
  const flush = (key: string) => {
    if (!steps.length) return;
    const rows: ReactNode[] = [];
    for (let i = 0; i < steps.length; ) {
      let j = i;
      while (j < steps.length && steps[j].verb === 'read' && steps[j].state === 'ok') j++;
      if (j - i >= 3) {
        const names = steps.slice(i, j).map((s) => s.page?.title ?? s.label.replace(/^Read /, ''));
        rows.push(<StepRow key={steps[i].id} step={{ id: steps[i].id, verb: 'read', state: 'ok', label: `Read ${names.slice(0, 2).join(', ')} and ${names.length - 2} more` }} onOpen={onOpen} />);
        i = j;
      } else {
        rows.push(<StepRow key={steps[i].id} step={steps[i]} onOpen={onOpen} />);
        i++;
      }
    }
    out.push(<ul key={key} className="rounded-lg border border-border bg-background/60 px-2.5 py-1.5">{rows}</ul>);
    steps = [];
  };
  beats.forEach((b, i) => {
    if (b.kind === 'step') steps.push(b.step);
    else {
      flush(`s${i}`);
      out.push(<p key={`p${i}`} className="text-[0.875rem] leading-relaxed whitespace-pre-wrap text-foreground/90">{b.text}</p>);
    }
  });
  flush('end');
  return <div className="space-y-2.5">{out}</div>;
}

/** The fixed steps, for a change whose runner reports no steps of its own. */
function Checklist({ state, undo }: { state: ChangeState | null; undo: boolean }) {
  const noun = useNoun();
  const at = state?.step ?? 0;
  const steps: readonly string[] = undo ? [`Putting the ${noun} back as it was`] : CHANGE_STEPS.slice(0, 4);
  return (
    <ol className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
      {steps.map((label, i) => {
        const s = undo ? 'now' : i < at ? 'done' : i === at ? 'now' : 'next';
        return (
          <li key={label} className={cn('flex items-start gap-2.5 text-[0.8125rem]', s === 'next' ? 'text-faint' : s === 'done' ? 'text-muted-foreground' : 'text-foreground')}>
            <span className="mt-px grid size-4 shrink-0 place-items-center" aria-hidden>
              {s === 'done' ? <Check className="size-3.5 text-success" /> : s === 'now' ? <Loader2 className="size-3.5 text-primary motion-safe:animate-spin" /> : <span className="size-1.5 rounded-full bg-border-strong" />}
            </span>
            <span className="min-w-0">{label}{s === 'now' && state?.activity && <span className="mt-0.5 block truncate text-[0.75rem] text-muted-foreground">{state.activity}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

function useTicker(on: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

type Badge = { text: string; tone: 'ok' | 'muted' | 'info' | 'bad' };
const BADGE: Record<Badge['tone'], string> = {
  ok: 'bg-success-soft text-success',
  muted: 'bg-muted text-muted-foreground',
  info: 'bg-info-soft text-info',
  bad: 'bg-danger-soft text-danger',
};

function Header({ children, at, pose }: { children?: ReactNode; at?: string | null; pose?: AvatarState }) {
  return (
    <div className="flex items-center gap-2 text-[0.75rem]">
      {pose ? <AgentAvatar state={pose} size={28} className="-ml-0.5" /> : <Mark />}
      <span className="font-medium text-foreground">Studio</span>
      {children}
      {at && <span className="ml-auto text-faint">{ago(at)}</span>}
    </div>
  );
}

/** A change that reached the app: its name, the pages it touched, and what can be done with it. */
function VersionCard({ job, state, badge, latest, busy, onOpen, onUndo, onCompare }: {
  job: Job; state: ChangeState | null; badge: Badge; latest: boolean; busy: boolean;
  onOpen: (path: string) => void; onUndo: () => void; onCompare: (shots: Shot[]) => void;
}) {
  const noun = useNoun();
  const pages = (state?.pages ?? []).filter((p) => p.id !== '#look');
  const look = state?.pages.some((p) => p.id === '#look');
  const took = job.startedAt && job.endedAt ? duration(job.startedAt, job.endedAt) : null;
  const meta = [took, job.costUsd > 0 ? money(job.costUsd) : null].filter(Boolean).join(' · ');
  // changes made before they had names are numbered (their message sits right above)
  const title = state?.title ?? job.title ?? (job.ref ? `Put the ${noun} back` : `Change #${job.number}`);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-sm)]">
      <div className="flex items-start gap-2.5 px-3.5 pt-3 pb-2.5">
        <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', badge.tone === 'ok' ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')} aria-hidden>
          {job.ref ? <Undo2 className="size-3" /> : <Check className="size-3" />}
        </span>
        <p className="min-w-0 flex-1 text-[0.875rem] leading-snug font-medium text-foreground line-clamp-2">{title}</p>
        <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[0.6875rem]', BADGE[badge.tone])}>{badge.text}</span>
      </div>
      {(pages.length > 0 || look) && (
        <div className="flex flex-wrap gap-1.5 px-3.5 pb-2.5">
          {look && <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[0.75rem] text-muted-foreground"><Palette className="size-3" /> The look</span>}
          {pages.slice(0, 8).map((p) =>
            openable(p.path) ? (
              <button key={p.id} type="button" onClick={() => onOpen(p.path!)} title={p.path} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[0.75rem] text-foreground/85 hover:bg-primary/12 hover:text-primary">
                <FileText className="size-3" /> {p.title}
              </button>
            ) : (
              <span key={p.id} title={p.path ? `${p.path} — open one from its list` : undefined} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[0.75rem] text-muted-foreground"><FileText className="size-3" /> {p.title}</span>
            ),
          )}
        </div>
      )}
      <div className="flex items-center gap-1 border-t border-border bg-muted/30 px-2 py-1.5">
        {!!state?.shots.length && (
          <button type="button" onClick={() => onCompare(state.shots)} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[0.75rem] text-muted-foreground hover:bg-muted hover:text-foreground">
            <SplitSquareHorizontal className="size-3.5" /> Compare
          </button>
        )}
        {latest && !job.ref && (
          <button type="button" onClick={onUndo} disabled={busy} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[0.75rem] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40">
            <Undo2 className="size-3.5" /> Undo
          </button>
        )}
        {meta && <span className="studio-num ml-auto pr-1.5 text-[0.6875rem] text-faint" title="How long it took, and its API-equivalent cost">{meta}</span>}
      </div>
    </div>
  );
}

/** A finished turn's steps, fetched when someone opens them (the change running now streams its own). */
function Details({ job, onOpen, onState }: { job: Job; onOpen: (path: string) => void; onState: (s: ChangeState) => void }) {
  const { events, loaded } = useJobStream(job.id);
  const state = foldChange(events);
  const ready = loaded && events.some((e) => e.type === 'done');
  useEffect(() => {
    if (ready) onState(state);
    // the state is derived from `events`: report once they're all in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, events.length]);
  if (!loaded) return <p className="text-[0.75rem] text-faint">Loading the steps…</p>;
  return state.beats.length ? <Timeline beats={state.beats} onOpen={onOpen} /> : <p className="text-[0.75rem] text-faint">No steps were recorded for this change.</p>;
}

export function StudioTurn({ job, live, latest, undone, busy, slug, onOpen, onUndo, onRetry, onStop, onCompare }: {
  job: Job; live: Live | null; latest: boolean; undone: boolean; busy: boolean; slug: string;
  onOpen: (path: string) => void; onUndo: () => void; onRetry: () => void; onStop: () => void; onCompare: (shots: Shot[]) => void;
}) {
  const noun = useNoun();
  const working = job.status === 'QUEUED' || job.status === 'RUNNING';
  useTicker(working);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<ChangeState | null>(null);
  const state = live?.state ?? loaded;
  const needsSpec = state?.needsSpec ?? job.needsSpec;
  const reply = state?.reply ?? job.reply;
  const unchanged = state?.unchanged || !!job.unchanged;

  if (working) {
    const acting = !!state && (state.beats.length > 0 || state.done);
    return (
      <div className="space-y-2.5">
        <Header pose={noun === 'site' ? changeActivity(state).state : undefined}><span className="inline-flex items-center gap-1 text-primary"><Dots className="text-primary" /> {job.status === 'QUEUED' ? 'Starting' : 'Working'}</span></Header>
        <div className="space-y-2.5 pl-8">
          <Thinking text={live?.thinking ?? []} active={!acting && job.status === 'RUNNING' && !!live?.thinking.length} />
          {state?.beats.length ? <Timeline beats={state.beats} onOpen={onOpen} /> : !live?.thinking.length && <Checklist state={state} undo={!!job.ref} />}
          <div className="flex items-center justify-between text-[0.75rem] text-muted-foreground">
            <span className="studio-num">{duration(job.startedAt ?? job.createdAt, null)}</span>
            <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground">
              <Square className="size-3" /> Stop
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsSpec) {
    return (
      <div className="space-y-2.5">
        <Header at={job.endedAt ?? job.createdAt}><span className={cn('rounded-full px-1.5 py-px text-[0.6875rem]', BADGE.info)}>Needs new data</span></Header>
        <div className="ml-8 space-y-3 rounded-xl border border-border bg-card p-3.5">
          <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-foreground"><Database className="size-4 text-info" /> This needs a change to the data model</p>
          <blockquote className="border-l-2 border-info/50 pl-3 text-[0.8125rem] leading-relaxed text-foreground/85">{needsSpec}</blockquote>
          <p className="text-[0.75rem] leading-relaxed text-muted-foreground">Data changes are reviewed on the Spec page, then the app is rebuilt with them.</p>
          <Link href={`/p/${slug}/spec?ask=${encodeURIComponent(needsSpec)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[0.8125rem] text-primary-foreground hover:bg-primary-bright">
            Change it on the Spec page <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  if (job.status !== 'PASSED') {
    return (
      <div className="space-y-2.5">
        <Header at={job.endedAt ?? job.createdAt}><span className={cn('rounded-full px-1.5 py-px text-[0.6875rem]', BADGE.bad)}>{job.status === 'CANCELLED' ? 'Stopped' : 'Didn’t work'}</span></Header>
        <div className="space-y-2.5 pl-8">
          {live?.state.beats.length ? <Timeline beats={live.state.beats} onOpen={onOpen} /> : null}
          <p className="text-[0.875rem] leading-relaxed text-foreground/90">
            {job.status === 'CANCELLED' ? `Stopped before it finished — the ${noun} is as it was.` : `I couldn’t make this change, so the ${noun} is as it was. Try again, or put it another way.`}
          </p>
          <button type="button" onClick={onRetry} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-[0.8125rem] hover:bg-muted disabled:opacity-40">
            <RotateCcw className="size-3.5" /> Try again
          </button>
        </div>
      </div>
    );
  }

  const badge: Badge = undone ? { text: 'Undone', tone: 'muted' } : job.ref ? { text: 'Put back', tone: 'ok' } : { text: 'Live', tone: 'ok' };
  const steps = live ? live.state.beats : null;
  return (
    <div className="space-y-2.5">
      <Header at={job.endedAt ?? job.createdAt} />
      <div className="space-y-2.5 pl-8">
        {live && <Thinking text={live.thinking} active={false} />}
        {unchanged ? null : (
          <VersionCard job={job} state={state} badge={badge} latest={latest} busy={busy} onOpen={onOpen} onUndo={onUndo} onCompare={onCompare} />
        )}
        <p className="text-[0.875rem] leading-relaxed whitespace-pre-wrap text-foreground/90">{reply || (unchanged ? 'Nothing needed changing.' : 'Done — the change is live.')}</p>
        {!job.ref && (
          <div>
            <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-[0.75rem] text-faint hover:text-foreground">
              <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} /> {open ? 'Hide the steps' : 'Show the steps'}
            </button>
            {open && <div className="mt-2">{steps?.length ? <Timeline beats={steps} onOpen={onOpen} /> : <Details job={job} onOpen={onOpen} onState={setLoaded} />}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
