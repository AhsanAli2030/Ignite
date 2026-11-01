'use client';

/**
 * The Preview's side panel: a chat with Studio about the running app. You describe a change — typed or
 * spoken — and Studio's answer shows its steps while it works, then what it changed (open a page, undo
 * it), what it cost, or why it needs the Spec page. Sign-ins and versions sit in tabs beside the chat.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, BarChart3, Check, Database, FileText, ImageIcon, Loader2, Palette, RotateCcw, Sparkles, Square, Type, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/studio/preview/copy';
import { Dots, ago, duration, money } from '@/components/studio/primitives';
import { useDictation } from '@/components/studio/voice/use-dictation';
import { Listening, VoiceButton, withSpoken } from '@/components/studio/voice/voice';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { useJobAction, useRequestChange, useUndoChange } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { CHANGE_STEPS, type ChangeState } from './change-state';

const SUGGESTIONS = [
  { icon: Palette, text: 'Make the colours warmer' },
  { icon: ImageIcon, text: 'Give the home page a bigger photo' },
  { icon: BarChart3, text: 'Add a chart of this month’s sales to the dashboard' },
  { icon: Type, text: 'Rename “Orders” to “Bookings” everywhere' },
];

type Tab = 'chat' | 'signins' | 'versions';

function Mark({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('grid shrink-0 place-items-center bg-primary/12 text-primary', size === 'lg' ? 'size-12 rounded-2xl' : 'size-7 rounded-lg')} aria-hidden>
      <Sparkles className={size === 'lg' ? 'size-5' : 'size-3.5'} />
    </span>
  );
}

type Badge = { text: string; tone: 'ok' | 'muted' | 'info' | 'bad' | 'live' };
const BADGE: Record<Badge['tone'], string> = {
  ok: 'bg-success-soft text-success',
  muted: 'bg-muted text-muted-foreground',
  info: 'bg-info-soft text-info',
  bad: 'bg-danger-soft text-danger',
  live: 'bg-primary/12 text-primary',
};

/** One message from Studio: a name line with its state, then what it has to say. */
function StudioSays({ badge, at, children }: { badge: Badge; at: string | null; children: ReactNode }) {
  return (
    <div className="studio-rise flex gap-3">
      <Mark />
      <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
        <div className="flex items-center gap-2 text-[0.75rem]">
          <span className="font-medium text-foreground">Studio</span>
          <span className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[0.6875rem]', BADGE[badge.tone])}>
            {badge.tone === 'live' ? <Dots className="text-primary" /> : badge.tone === 'ok' ? <Check className="size-3" /> : null}
            {badge.text}
          </span>
          {at && <span className="text-faint">{ago(at)}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}

/** The pages a change touched, each one a click away in the preview. */
function Changed({ pages, onOpen }: { pages: ChangeState['pages']; onOpen: (path: string) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="border-b border-border bg-muted/40 px-3 py-1.5 text-[0.6875rem] font-medium tracking-[0.08em] text-muted-foreground uppercase">Changed</div>
      <ul className="divide-y divide-border">
        {pages.slice(0, 6).map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen(p.path!)} className="group flex w-full items-center gap-2.5 px-3 py-2 text-left text-[0.8125rem] hover:bg-muted/50">
              <FileText className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              <span className="studio-num truncate text-[0.6875rem] text-faint">{p.path}</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Studio's answer to one change: its steps while it works, then the result. */
function Answer({ job, live, latest, undone, busy, slug, onOpen, onUndo, onRetry, onStop }: {
  job: Job; live: ChangeState | null; latest: boolean; undone: boolean; busy: boolean; slug: string;
  onOpen: (path: string) => void; onUndo: () => void; onRetry: () => void; onStop: () => void;
}) {
  const working = job.status === 'QUEUED' || job.status === 'RUNNING';
  const needsSpec = live?.needsSpec ?? job.needsSpec;
  const reply = live?.reply ?? job.reply;
  const unchanged = live?.unchanged || !!job.unchanged;
  const pages = (live?.pages ?? []).filter((p) => p.path && !p.path.includes('['));
  const took = job.startedAt && job.endedAt ? duration(job.startedAt, job.endedAt) : null;
  const meta = [took, job.costUsd > 0 ? money(job.costUsd) : null].filter(Boolean).join(' · ');

  if (working) {
    const at = live?.step ?? 0;
    const steps: readonly string[] = job.ref ? ['Putting the app back as it was'] : CHANGE_STEPS.slice(0, 4);
    return (
      <StudioSays badge={{ text: job.status === 'QUEUED' ? 'Starting' : 'Working', tone: 'live' }} at={null}>
        <div className="rounded-xl border border-border bg-background/70 p-3.5">
          <ol className="space-y-2.5">
            {steps.map((label, i) => {
              const state = job.ref ? 'now' : i < at ? 'done' : i === at ? 'now' : 'next';
              return (
                <li key={label} className={cn('flex items-start gap-2.5 text-[0.8125rem]', state === 'next' ? 'text-faint' : state === 'done' ? 'text-muted-foreground' : 'text-foreground')}>
                  <span className="mt-px grid size-4 shrink-0 place-items-center" aria-hidden>
                    {state === 'done' ? <Check className="size-3.5 text-success" /> : state === 'now' ? <Loader2 className="size-3.5 text-primary motion-safe:animate-spin" /> : <span className="size-1.5 rounded-full bg-border-strong" />}
                  </span>
                  <span className="min-w-0">
                    {label}
                    {state === 'now' && live?.activity && <span className="mt-0.5 block truncate text-[0.75rem] text-muted-foreground">{live.activity}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-3.5 flex items-center justify-between border-t border-border pt-2.5 text-[0.75rem] text-muted-foreground">
            <span className="studio-num">{duration(job.startedAt ?? job.createdAt, null)}</span>
            <button type="button" onClick={onStop} className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground">
              <Square className="size-3" /> Stop
            </button>
          </div>
        </div>
        {pages.length > 0 && <Changed pages={pages} onOpen={onOpen} />}
      </StudioSays>
    );
  }

  if (needsSpec) {
    return (
      <StudioSays badge={{ text: 'Needs new data', tone: 'info' }} at={job.endedAt ?? job.createdAt}>
        <div className="space-y-3 rounded-xl border border-border bg-background/70 p-3.5">
          <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-foreground"><Database className="size-4 text-info" /> This needs a change to the data model</p>
          <blockquote className="border-l-2 border-info/50 pl-3 text-[0.8125rem] leading-relaxed text-foreground/85">{needsSpec}</blockquote>
          <p className="text-[0.75rem] leading-relaxed text-muted-foreground">Data changes are reviewed on the Spec page, then the app is rebuilt with them.</p>
          <Link href={`/p/${slug}/spec?ask=${encodeURIComponent(needsSpec)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[0.8125rem] text-primary-foreground hover:bg-primary-bright">
            Change it on the Spec page <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </StudioSays>
    );
  }

  if (job.status !== 'PASSED') {
    return (
      <StudioSays badge={{ text: job.status === 'CANCELLED' ? 'Stopped' : 'Didn’t work', tone: 'bad' }} at={job.endedAt ?? job.createdAt}>
        <p className="text-[0.875rem] leading-relaxed text-foreground/90">
          {job.status === 'CANCELLED' ? 'Stopped before it finished — the app is as it was.' : 'I couldn’t make this change, so the app is as it was. Try again, or put it another way.'}
        </p>
        <button type="button" onClick={onRetry} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-[0.8125rem] hover:bg-muted disabled:opacity-40">
          <RotateCcw className="size-3.5" /> Try again
        </button>
      </StudioSays>
    );
  }

  const badge: Badge = undone ? { text: 'Undone', tone: 'muted' } : unchanged ? { text: 'No change needed', tone: 'muted' } : job.ref ? { text: 'Put back', tone: 'ok' } : { text: 'Live', tone: 'ok' };
  return (
    <StudioSays badge={badge} at={job.endedAt ?? job.createdAt}>
      <p className="text-[0.875rem] leading-relaxed text-foreground/90">{reply || 'Done — the change is live.'}</p>
      {pages.length > 0 && <Changed pages={pages} onOpen={onOpen} />}
      <div className="flex items-center gap-2">
        {latest && !unchanged && !job.ref && (
          <button type="button" onClick={onUndo} disabled={busy} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-[0.75rem] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40">
            <Undo2 className="size-3" /> Undo
          </button>
        )}
        {meta && <span className="studio-num ml-auto text-[0.6875rem] text-faint" title="How long it took, and its API-equivalent cost">{meta}</span>}
      </div>
    </StudioSays>
  );
}

function Empty({ onPick }: { onPick: (s: string) => void }) {
  // centred when there is room; from the top when the panel is short (my-auto, not justify-center, so nothing is cut off)
  return (
    <div className="flex min-h-full flex-col">
      <div className="my-auto flex flex-col items-center px-1 py-2 text-center">
        <Mark size="lg" />
        <h3 className="mt-3.5 text-[1rem] font-medium text-foreground">What should change?</h3>
        <p className="mt-1.5 max-w-[32ch] text-[0.8125rem] leading-relaxed text-muted-foreground">Describe it the way you’d tell a designer — type it or say it. Studio changes the running app, and every change can be undone.</p>
        <div className="mt-5 grid w-full gap-2">
          {SUGGESTIONS.map(({ icon: Icon, text }) => (
            <button key={text} type="button" onClick={() => onPick(text)} className="group flex items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-2 text-left text-[0.8125rem] text-foreground/85 transition-colors hover:border-foreground/25 hover:text-foreground">
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">{text}</span>
              <ArrowUp className="size-3.5 shrink-0 rotate-45 text-faint transition-colors group-hover:text-foreground" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ChangesPanel({ slug, project, jobs, live, onOpen }: {
  slug: string; project: Project; jobs: Job[]; live: { jobId: string; state: ChangeState } | null; onOpen: (path: string) => void;
}) {
  const [tab, setTab] = useState<Tab>('chat');
  const [text, setText] = useState('');
  const request = useRequestChange(slug);
  const undo = useUndoChange(slug);
  const action = useJobAction(slug);
  const changes = jobs.filter((j) => j.kind === 'CHANGE').sort((a, b) => a.number - b.number);
  const busy = jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
  const running = changes.find((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
  // only the latest change that reached the app can be undone (a request sent to the Spec page changed nothing)
  const lastPassed = [...changes].reverse().find((j) => j.status === 'PASSED' && !j.needsSpec && !j.unchanged);
  const builds = jobs.filter((j) => j.kind === 'BUILD' && j.status === 'PASSED');
  const applied = changes.filter((c) => c.status === 'PASSED' && !c.needsSpec && !c.unchanged && !c.ref).length;
  const undone = new Set(changes.filter((c) => c.ref && c.status === 'PASSED').map((c) => c.ref));
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // dictation adds to what was typed before it started
  const typed = useRef('');
  const voice = useDictation((spoken) => setText(withSpoken(typed.current, spoken)), () => setText(typed.current));
  const dictate = { ...voice, start: () => { typed.current = text; voice.start(); } };

  // keep the newest answer in view as it grows (the thread scrolls, never the page)
  const tail = changes.map((c) => `${c.id}:${c.status}`).join();
  useEffect(() => {
    if (tail) thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' });
  }, [tail, tab, live?.state.step, live?.state.reply, live?.state.pages.length]);

  useEffect(() => {
    if (voice.error) toast.error(voice.error);
  }, [voice.error]);

  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  };
  const send = async (prompt: string) => {
    const t = prompt.trim();
    if (t.length < 3 || busy || request.isPending) return;
    if (voice.listening) voice.stop();
    try {
      await request.mutateAsync(t);
      setText('');
      if (input.current) input.current.style.height = 'auto';
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The change couldn’t start');
    }
  };
  const doUndo = async (id: string) => {
    try {
      await undo.mutateAsync(id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It couldn’t be undone');
    }
  };
  const stop = (id: string) => action.mutate({ id, action: 'cancel' }, { onError: (e) => toast.error(e instanceof Error ? e.message : 'It couldn’t be stopped') });

  return (
    <aside aria-label="Changes" className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-sm)]">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Mark />
        <div className="min-w-0 flex-1">
          <h2 className="text-[0.9375rem] leading-tight font-medium text-foreground">Live changes</h2>
          <p className="truncate text-[0.75rem] text-muted-foreground">{running ? 'Working on it…' : applied ? `${applied} live change${applied === 1 ? '' : 's'}` : 'Edits the running app'}</p>
        </div>
        <div role="tablist" aria-label="Panel" className="flex shrink-0 rounded-lg bg-muted p-0.5 text-[0.75rem]">
          {([['chat', 'Chat'], ['signins', 'Sign-ins'], ['versions', 'Versions']] as const).map(([k, label]) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('h-6 rounded-md px-2 transition-colors', tab === k ? 'bg-card text-foreground shadow-[var(--shadow-sm)]' : 'text-muted-foreground hover:text-foreground')}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <div ref={thread} className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        {tab === 'chat' && (
          changes.length === 0 ? (
            <Empty onPick={(s) => { setText(s); input.current?.focus(); }} />
          ) : (
            <ol className="space-y-6">
              {changes.map((j) => (
                <li key={j.id} className="space-y-3">
                  {j.ref ? (
                    <p className="flex items-center justify-center gap-1.5 text-[0.75rem] text-muted-foreground"><Undo2 className="size-3" /> You asked to undo the last change</p>
                  ) : (
                    <div className="flex justify-end">
                      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-[0.875rem] leading-relaxed text-foreground">{j.prompt}</div>
                    </div>
                  )}
                  <Answer
                    job={j}
                    live={live?.jobId === j.id ? live.state : null}
                    latest={lastPassed?.id === j.id}
                    undone={undone.has(j.id)}
                    busy={busy}
                    slug={slug}
                    onOpen={onOpen}
                    onUndo={() => doUndo(j.id)}
                    onRetry={() => j.prompt && send(j.prompt)}
                    onStop={() => stop(j.id)}
                  />
                </li>
              ))}
            </ol>
          )
        )}

        {tab === 'signins' && (
          <div className="space-y-3">
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">Demo people, one per role. Sign in as any of them in the preview — your Studio session isn’t affected.</p>
            <ul className="space-y-2">
              {(project.preview?.logins ?? []).map((l) => (
                <li key={l.email} className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5">
                  <div className="text-[0.75rem] font-medium text-foreground">{l.label}</div>
                  <div className="mt-1 flex items-center justify-between gap-2"><span className="studio-num truncate text-[0.75rem] text-muted-foreground">{l.email}</span><CopyButton value={l.email} label={`Copy ${l.email}`} /></div>
                  <div className="flex items-center justify-between gap-2"><span className="studio-num text-[0.75rem] text-muted-foreground">{l.password}</span><CopyButton value={l.password} label="Copy the password" /></div>
                </li>
              ))}
              {!project.preview?.logins.length && <li className="text-[0.8125rem] text-muted-foreground">This app has no demo accounts.</li>}
            </ul>
          </div>
        )}

        {tab === 'versions' && (
          <div className="space-y-3">
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {[...builds].reverse().map((j, i) => (
                <li key={j.id}>
                  <Link href={`/p/${slug}/build/${j.id}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[0.8125rem] hover:bg-muted/50">
                    <span><span className="text-foreground">Build #{j.number}</span><span className="text-muted-foreground"> · {ago(j.endedAt)}</span></span>
                    {i === 0 ? <span className="rounded-full bg-success-soft px-1.5 py-px text-[0.6875rem] text-success">Current</span> : <ArrowUpRight className="size-3.5 text-faint" />}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-[0.75rem] text-muted-foreground">{applied} live change{applied === 1 ? '' : 's'} since the last build · <Link href={`/p/${slug}/usage`} className="text-foreground underline underline-offset-4">what each cost</Link></p>
          </div>
        )}
      </div>

      {tab === 'chat' && (
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="border-t border-border p-3">
          <div className={cn('overflow-hidden rounded-xl border bg-background shadow-[var(--shadow-sm)] transition-colors focus-within:border-foreground/40', voice.listening ? 'border-danger/40' : 'border-border-strong')}>
            {voice.listening && <Listening d={dictate} />}
            <label htmlFor="change-text" className="sr-only">Describe a change</label>
            <textarea
              id="change-text"
              ref={input}
              rows={2}
              value={text}
              disabled={busy}
              onChange={(e) => { setText(e.target.value); grow(e.target); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
              placeholder={busy ? 'Studio is working on your last change…' : voice.listening ? 'Speak — your words appear here' : 'Describe a change…'}
              data-gramm="false"
              data-gramm_editor="false"
              data-enable-grammarly="false"
              className="block max-h-[168px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[0.875rem] leading-relaxed placeholder:text-faint focus:outline-none disabled:opacity-60"
            />
            <div className="flex items-center gap-1 px-2 pb-2">
              <VoiceButton d={dictate} disabled={busy} />
              <span className="ml-1 hidden truncate text-[0.6875rem] text-faint sm:inline">Enter to send · Shift+Enter for a new line</span>
              <button type="submit" disabled={busy || text.trim().length < 3 || request.isPending} aria-label="Send the change" className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-25">
                {request.isPending ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            </div>
          </div>
        </form>
      )}
    </aside>
  );
}
