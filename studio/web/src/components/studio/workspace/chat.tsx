'use client';

/**
 * The workspace chat: every change asked for, each with Studio's turn (turn.tsx), and the box to ask for the next
 * one — typed or spoken, about the page open in the preview (its chip goes with the message unless removed).
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { ArrowDown, ArrowUp, BarChart3, FileText, ImageIcon, Loader2, Palette, Square, Type, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { Shot } from '@/components/studio/preview/change-state';
import { useDictation } from '@/components/studio/voice/use-dictation';
import { Listening, VoiceButton, withSpoken } from '@/components/studio/voice/voice';
import type { Job } from '@/lib/mock/studio/schemas';
import { useJobAction, useRequestChange, useUndoChange } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { Mark, StudioTurn, YouAsked, type Live } from './turn';

const SUGGESTIONS = [
  { icon: Palette, text: 'Make the colours warmer' },
  { icon: ImageIcon, text: 'Give the home page a bigger photo' },
  { icon: BarChart3, text: 'Add a chart of this month’s sales to the dashboard' },
  { icon: Type, text: 'Rename “Orders” to “Bookings” everywhere' },
];

function Empty({ onPick, items = SUGGESTIONS }: { onPick: (s: string) => void; items?: { icon: LucideIcon; text: string }[] }) {
  return (
    <div className="flex min-h-full flex-col">
      <div className="my-auto flex flex-col items-center px-1 py-6 text-center">
        <Mark size="lg" />
        <h3 className="mt-3.5 text-[1rem] font-medium text-foreground">What should change?</h3>
        <p className="mt-1.5 max-w-[34ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
          Describe it the way you’d tell a designer — type it or say it. You’ll see Studio work on the page as it goes, and every change can be undone.
        </p>
        <div className="mt-5 grid w-full gap-2">
          {items.map(({ icon: Icon, text }) => (
            <button key={text} type="button" onClick={() => onPick(text)} className="group flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left text-[0.8125rem] text-foreground/85 transition-colors hover:border-foreground/25 hover:text-foreground">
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

export function Chat({ slug, jobs, live, here, onOpen, onCompare, suggestions, attach }: {
  /** Ideas shown before the first change (a website's differ from an app's). */
  suggestions?: { icon: LucideIcon; text: string }[];
  /** A control beside the microphone that can add a line to the message (a website attaches images with it). */
  attach?: ComponentType<{ add: (line: string) => void }>;
  slug: string;
  jobs: Job[];
  /** The change streaming now (or just finished in this session), by job id. */
  live: { jobId: string; live: Live } | null;
  /** The page open in the preview: sent with the message, so "this page" means it. */
  here: { title: string; path: string } | null;
  onOpen: (path: string) => void;
  onCompare: (shots: Shot[]) => void;
}) {
  const [text, setText] = useState('');
  const [withPage, setWithPage] = useState(true);
  const request = useRequestChange(slug);
  const undo = useUndoChange(slug);
  const action = useJobAction(slug);
  const changes = jobs.filter((j) => j.kind === 'CHANGE').sort((a, b) => a.number - b.number);
  const busy = jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
  const running = changes.find((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
  // only the latest change that reached the app is undone from its card (older ones: restore from Versions)
  const lastPassed = [...changes].reverse().find((j) => j.status === 'PASSED' && !j.needsSpec && !j.unchanged);
  const undone = new Set(changes.filter((c) => c.ref && c.status === 'PASSED').map((c) => c.ref));
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [pinned, setPinned] = useState(true);
  // dictation adds to what was typed before it started
  const typed = useRef('');
  const voice = useDictation((spoken) => setText(withSpoken(typed.current, spoken)), () => setText(typed.current));
  const dictate = { ...voice, start: () => { typed.current = text; voice.start(); } };

  // follow the newest turn as it grows, unless the person scrolled up to read
  const st = live?.live.state;
  const tail = `${changes.map((c) => `${c.id}:${c.status}`).join()}|${st?.beats.length}|${st?.reply}|${live?.live.thinking.join('').length}`;
  useEffect(() => {
    if (pinned) thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' });
  }, [tail, pinned]);
  const onScroll = () => {
    const el = thread.current;
    if (el) setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  useEffect(() => {
    if (voice.error) toast.error(voice.error);
  }, [voice.error]);

  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };
  const send = async (prompt: string) => {
    const t = prompt.trim();
    if (t.length < 3 || busy || request.isPending) return;
    if (voice.listening) voice.stop();
    try {
      await request.mutateAsync({ prompt: t, page: withPage && here ? here.path : null });
      setText('');
      setPinned(true);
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
  const Attach = attach;
  const addLine = (line: string) => { setText((t) => (t.trim() ? `${t.trimEnd()}\n${line}` : line)); input.current?.focus(); };
  const stop = (id: string) => action.mutate({ id, action: 'cancel' }, { onError: (e) => toast.error(e instanceof Error ? e.message : 'It couldn’t be stopped') });

  return (
    <section aria-label="Chat" className="flex h-full min-h-0 flex-col bg-background">
      <div className="relative min-h-0 flex-1">
        <div ref={thread} onScroll={onScroll} className="absolute inset-0 overflow-y-auto px-4 py-5">
          {changes.length === 0 ? (
            <Empty items={suggestions} onPick={(s) => { setText(s); input.current?.focus(); }} />
          ) : (
            <ol className="space-y-7">
              {changes.map((j) => (
                <li key={j.id} className="space-y-3">
                  <YouAsked job={j} />
                  <StudioTurn
                    job={j}
                    live={live?.jobId === j.id ? live.live : null}
                    latest={lastPassed?.id === j.id}
                    undone={undone.has(j.id)}
                    busy={busy}
                    slug={slug}
                    onOpen={onOpen}
                    onUndo={() => doUndo(j.id)}
                    onRetry={() => j.prompt && send(j.prompt)}
                    onStop={() => stop(j.id)}
                    onCompare={onCompare}
                  />
                </li>
              ))}
            </ol>
          )}
        </div>
        {!pinned && (
          <button type="button" onClick={() => setPinned(true)} aria-label="Jump to the latest" className="absolute bottom-3 left-1/2 grid size-8 -translate-x-1/2 place-items-center rounded-full border border-border-strong bg-card text-muted-foreground shadow-[var(--shadow-lift)] hover:text-foreground">
            <ArrowDown className="size-4" />
          </button>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="px-3 pt-1 pb-3">
        <div className={cn('overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-sm)] transition-colors focus-within:border-foreground/40', voice.listening ? 'border-danger/40' : 'border-border-strong')}>
          {voice.listening && <Listening d={dictate} />}
          {here && withPage && (
            <div className="flex px-3 pt-2.5">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted py-0.5 pr-1 pl-2 text-[0.75rem] text-muted-foreground" title="The page you’re looking at goes with your message">
                <FileText className="size-3 shrink-0" />
                <span className="truncate">On <span className="text-foreground">{here.title}</span> <span className="studio-num text-faint">{here.path}</span></span>
                <button type="button" onClick={() => setWithPage(false)} aria-label="Don’t send the page" className="grid size-4 shrink-0 place-items-center rounded hover:bg-background hover:text-foreground"><X className="size-3" /></button>
              </span>
            </div>
          )}
          <label htmlFor="change-text" className="sr-only">Ask Studio for a change</label>
          <textarea
            id="change-text"
            ref={input}
            rows={2}
            value={text}
            onChange={(e) => { setText(e.target.value); grow(e.target); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
            onFocus={() => { if (here && !text) setWithPage(true); }}
            placeholder={busy ? 'Studio is working — you can write your next change' : voice.listening ? 'Speak — your words appear here' : 'Ask Studio to change something…'}
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            className="block max-h-[200px] w-full resize-none bg-transparent px-3.5 pt-2.5 pb-1 text-[0.875rem] leading-relaxed placeholder:text-faint focus:outline-none"
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <VoiceButton d={dictate} disabled={busy} />
            {Attach && <Attach add={addLine} />}
            <span className="ml-1 hidden truncate text-[0.6875rem] text-faint sm:inline">Enter to send · Shift+Enter for a new line</span>
            {running ? (
              <button type="button" onClick={() => stop(running.id)} aria-label="Stop the change" title="Stop" className="ml-auto grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-background hover:opacity-85">
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button type="submit" disabled={busy || text.trim().length < 3 || request.isPending} aria-label="Send" className="ml-auto grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-25">
                {request.isPending ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}
