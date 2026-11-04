'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowUp, PanelRightOpen } from 'lucide-react';
import { toast } from 'sonner';
import { DIMENSIONS, STAGES, applyPatch, coverage, isBlocked, lint, stageOf, type Brief, type DimensionKey } from 'studio-shared';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { BriefOutline, dimensionOfPath } from '@/components/studio/interview/brief-outline';
import { SiteExplore } from '@/components/studio/site/explore';
import { SiteInterview } from '@/components/studio/site/interview';
import { Dots, EmptyNote, Ghost, Kbd } from '@/components/studio/primitives';
import { useDictation } from '@/components/studio/voice/use-dictation';
import { Listening, VoiceButton, withSpoken } from '@/components/studio/voice/voice';
import { keys, sendAnswer, useBrief, useMessages, useProject } from '@/lib/studio/api';
import type { Message } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';

const dimLabel = (d: string | null) => DIMENSIONS.find((x) => x.key === d)?.label ?? 'Opening';
/** A question's heading: the agenda stage its topic belongs to ("The work itself"), not the raw dimension. */
const stageLabel = (d: string | null) => STAGES.find((s) => (s.dims as readonly string[]).includes(d ?? ''))?.label ?? 'Opening';

/** A finished exchange: the question in the serif, the answer in the sans, hairline between. */
function Exchange({ m, latest }: { m: Message; latest: boolean }) {
  if (m.role === 'STUDIO') {
    return (
      <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
        <div className="studio-eyebrow pt-1.5 text-primary">Studio</div>
        <div>
          {m.dimension && <div className="studio-eyebrow mb-1.5">{stageLabel(m.dimension)}</div>}
          <p className={cn('studio-display text-pretty', latest ? 'text-[1.5rem] leading-[1.3] sm:text-[1.75rem]' : 'text-[1.1875rem] leading-[1.4] text-foreground/80')}>{m.text}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
      <div className="studio-eyebrow pt-1">You</div>
      <p className="max-w-[60ch] text-[1rem] leading-relaxed whitespace-pre-line text-foreground">{m.text}</p>
    </div>
  );
}

type Pending = { answer: string; patched: DimensionKey[]; question: string; done: boolean };

/** A website's interview is its own (site Brief, uploads); an app's is below. */
export default function InterviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-8">{[0, 1, 2].map((i) => <div key={i} className="space-y-2"><Ghost className="h-3 w-16" /><Ghost className="h-7 w-full max-w-xl" /></div>)}</div>;
  if (project.kind !== 'SITE') return <AppInterview slug={slug} />;
  return project.source ? <SiteExplore slug={slug} /> : <SiteInterview slug={slug} />;
}

function AppInterview({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const { data: messages, isLoading } = useMessages(slug);
  const { data: briefView } = useBrief(slug);
  const { data: project } = useProject(slug);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [liveBrief, setLiveBrief] = useState<Brief | null>(null);
  const [flashing, setFlashing] = useState<Set<DimensionKey>>(new Set());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // answering out loud: the words join what was typed before the microphone opened
  const typed = useRef('');
  const voice = useDictation((spoken) => setDraft(withSpoken(typed.current, spoken)), () => setDraft(typed.current));
  const dictate = { ...voice, start: () => { typed.current = draft; voice.start(); } };
  useEffect(() => {
    if (voice.error) toast.error(voice.error);
  }, [voice.error]);

  const brief = liveBrief ?? briefView?.data ?? null;
  const cov = useMemo(() => (brief ? coverage(brief) : null), [brief]);
  const stage = useMemo(() => (brief && cov ? stageOf(brief, cov) : null), [brief, cov]);
  const blocked = useMemo(() => (brief ? isBlocked(lint(brief)) : true), [brief]);
  const open = [...(messages ?? [])].reverse().find((m) => m.role === 'STUDIO');
  const readonly = project && !['DRAFTING', 'READY'].includes(project.status) && project.status !== 'FAILED';
  const approved = !!briefView?.approvedAt;
  // Studio is still writing the opening question (POST /projects returns before it does).
  const thinking = !!project?.thinking && !pending;
  const busy = !!pending || thinking;

  // When the opening question lands, fetch it and the brief it may have filled in.
  const wasThinking = useRef(false);
  useEffect(() => {
    if (wasThinking.current && !project?.thinking) {
      void qc.invalidateQueries({ queryKey: keys.messages(slug) });
      void qc.invalidateQueries({ queryKey: keys.brief(slug) });
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    wasThinking.current = !!project?.thinking;
  }, [project?.thinking, qc, slug]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages?.length, pending?.question, pending?.answer, thinking]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const flash = (d: DimensionKey) => {
    setFlashing((s) => new Set(s).add(d));
    setTimeout(() => setFlashing((s) => { const n = new Set(s); n.delete(d); return n; }), 1300);
  };

  const send = async (text: string) => {
    const answer = text.trim();
    if (!answer || busy || !brief) return;
    if (voice.listening) voice.stop();
    setDraft('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    setPending({ answer, patched: [], question: '', done: false });
    abortRef.current = new AbortController();
    let working = brief;
    try {
      for await (const e of sendAnswer(slug, answer, abortRef.current.signal)) {
        if (e.type === 'brief.patch') {
          working = applyPatch(working, { path: e.path, value: e.value });
          setLiveBrief(working);
          const d = dimensionOfPath(e.path);
          flash(d);
          setPending((p) => p && { ...p, patched: p.patched.includes(d) ? p.patched : [...p.patched, d] });
        } else if (e.type === 'question.delta') {
          setPending((p) => p && { ...p, question: p.question + e.text });
        } else if (e.type === 'question.done') {
          setPending((p) => p && { ...p, done: true });
        } else if (e.type === 'error') {
          throw new Error(e.message);
        }
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.messages(slug) }),
        qc.invalidateQueries({ queryKey: keys.brief(slug) }),
        qc.invalidateQueries({ queryKey: keys.project(slug) }),
      ]);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast.error((err as Error).message || 'The interview stopped. Try again.');
      setDraft(answer);
    } finally {
      setPending(null);
      setLiveBrief(null);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const shown = messages ?? [];

  if (isLoading || !brief || !cov) {
    return <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]"><div className="space-y-8">{[0, 1, 2].map((i) => <div key={i} className="space-y-2"><Ghost className="h-3 w-16" /><Ghost className="h-7 w-full max-w-xl" /></div>)}</div><Ghost className="hidden h-96 lg:block" /></div>;
  }

  const lastIdx = shown.length - 1;
  const outline = <BriefOutline slug={slug} brief={brief} cov={cov} flashing={flashing} />;

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
      <section aria-label="Interview" className="min-w-0">
        <div className="mb-6 flex justify-end lg:hidden">
          <Sheet>
            <SheetTrigger className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted"><PanelRightOpen className="size-3.5" /> Brief outline</SheetTrigger>
            <SheetContent side="right" className="w-[22rem] max-w-[92vw] overflow-y-auto bg-background p-6">
              <SheetHeader className="p-0 pb-4"><SheetTitle className="studio-display text-xl font-normal">Brief</SheetTitle></SheetHeader>
              {outline}
            </SheetContent>
          </Sheet>
        </div>

        {shown.length === 0 ? (
          <EmptyNote title="The interview hasn’t started.">Describe what you want to build, in a sentence or two.</EmptyNote>
        ) : (
          <ol className="space-y-9">
            {shown.map((m, i) => (
              <li key={m.id} className={cn(i > 0 && m.role === 'STUDIO' && 'border-t border-border pt-9')}>
                <Exchange m={m} latest={!pending && i === lastIdx && m.role === 'STUDIO'} />
              </li>
            ))}
            {thinking && (
              <li className="studio-rise border-t border-border pt-9" aria-live="polite">
                <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
                  <div className="studio-eyebrow pt-1.5 text-primary">Studio</div>
                  <div className="space-y-4">
                    <p className="flex items-center gap-2.5 text-meta text-muted-foreground" role="status">
                      <Dots className="text-primary" /> Reading your idea and preparing the first question…
                    </p>
                    <div className="space-y-2.5" aria-hidden>
                      <Ghost className="h-6 w-full max-w-lg" />
                      <Ghost className="h-6 w-2/3 max-w-sm" />
                    </div>
                  </div>
                </div>
              </li>
            )}
            {pending && (
              <>
                <li><Exchange m={{ id: 'p', role: 'PERSON', text: pending.answer, dimension: null, suggestions: [], createdAt: '' }} latest={false} /></li>
                <li className="border-t border-border pt-9" aria-live="polite">
                  <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
                    <div className="studio-eyebrow pt-1.5 text-primary">Studio</div>
                    <div className="space-y-3">
                      <p className="studio-num text-meta text-muted-foreground">
                        {pending.patched.length ? <>Brief updated: <span className="text-foreground">{pending.patched.map(dimLabel).join(', ')}</span></> : <span className="motion-safe:animate-pulse">Reading your answer…</span>}
                      </p>
                      {pending.question && <p className="studio-display text-[1.5rem] leading-[1.3] text-pretty sm:text-[1.75rem]">{pending.question}{!pending.done && <span className="ml-0.5 inline-block h-[1.1em] w-px translate-y-[0.15em] bg-foreground motion-safe:animate-pulse" />}</p>}
                    </div>
                  </div>
                </li>
              </>
            )}
          </ol>
        )}

        {readonly ? (
          <div className="mt-12 border-t border-border pt-6 text-[0.9375rem] text-muted-foreground">
            {project && ['SPECCING', 'SPEC_READY', 'SPEC_FAILED'].includes(project.status)
              ? <>The brief is approved and its spec is being reviewed. To change the data or the workflows, ask on the <Link href={`/p/${slug}/spec`} className="text-foreground underline underline-offset-4">Spec</Link> page; to change the brief itself, edit it on the <Link href={`/p/${slug}/brief`} className="text-foreground underline underline-offset-4">Brief</Link> page.</>
              : <>The brief behind this build is frozen. To change the app, use <Link href={`/p/${slug}/preview`} className="text-foreground underline underline-offset-4">Preview → Ask for a change</Link>, which starts a new brief version.</>}
          </div>
        ) : (
          <div className="mt-10 pb-5 lg:sticky lg:bottom-0 lg:bg-gradient-to-t lg:from-background lg:from-80% lg:to-transparent lg:pt-6">
            {cov.total >= 85 && !blocked && !busy && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success-soft px-4 py-3">
                <p className="text-sm"><span className="text-foreground">The brief is ready to review.</span> <span className="text-muted-foreground">Keep answering to sharpen it, or approve it now.</span></p>
                <Link href={`/p/${slug}/brief`} className="inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4">{approved ? 'See the brief' : 'Review and approve'} <ArrowRight className="size-3.5" /></Link>
              </div>
            )}
            {!busy && open?.suggestions?.length ? (
              <div className="mb-3 flex flex-wrap gap-2" aria-label="Suggested answers">
                {open.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => (s === 'Review the brief' ? (window.location.href = `/p/${slug}/brief`) : send(s))} className="rounded-md border border-border-strong bg-card px-3 py-1.5 text-left text-sm leading-snug text-foreground transition-colors hover:border-foreground/50 hover:bg-card-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
            {stage && (
              <div className="mb-3 flex items-center gap-3 text-meta text-muted-foreground" aria-label="Interview progress">
                {brief?.context.depthLocked && <span className="studio-eyebrow rounded border border-border px-1.5 py-0.5">{brief.context.depth}</span>}
                <span className="studio-num text-faint">Stage {stage.number} of {stage.of}</span>
                <span className="text-foreground">{stage.label}</span>
                <span className="hidden h-px flex-1 bg-border sm:block" aria-hidden />
                <span className="hidden gap-1 sm:flex" aria-hidden>
                  {STAGES.map((s, i) => <span key={s.key} className={cn('h-[3px] w-4 rounded-full', i + 1 < stage.number ? 'bg-foreground/60' : i + 1 === stage.number ? 'bg-primary' : 'bg-border')} />)}
                </span>
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); send(draft); }} className={cn('overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-sm)] transition-colors focus-within:border-foreground/50', voice.listening ? 'border-danger/40' : 'border-border-strong')}>
              {voice.listening && <Listening d={dictate} />}
              <label htmlFor="answer" className="sr-only">Your answer</label>
              <textarea
                id="answer"
                ref={inputRef}
                rows={2}
                value={draft}
                disabled={busy}
                onChange={(e) => { setDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 220)}px`; }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft); } }}
                placeholder={busy ? 'Studio is thinking…' : voice.listening ? 'Speak — your words appear here' : 'Answer in your own words…'}
                data-gramm="false"
                data-gramm_editor="false"
                data-enable-grammarly="false"
                className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[1rem] leading-relaxed placeholder:text-faint focus:outline-none disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-3 px-3 pt-1 pb-2.5">
                <div className="flex items-center gap-3 text-meta text-muted-foreground">
                  <VoiceButton d={dictate} disabled={busy} className="-ml-1" />
                  <button type="button" disabled={busy} onClick={() => send('Decide for me')} className="rounded px-1 py-0.5 hover:text-foreground disabled:opacity-40">Decide for me</button>
                  <span className="hidden items-center gap-1 sm:inline-flex"><Kbd>Shift</Kbd><Kbd>Enter</Kbd> new line</span>
                </div>
                <button type="submit" disabled={!draft.trim() || busy} aria-label="Send answer" className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-25">
                  <ArrowUp className="size-4" />
                </button>
              </div>
            </form>
          </div>
        )}
        <div ref={endRef} />
      </section>
      <aside className="hidden lg:block">
        <div className="sticky top-24">{outline}</div>
      </aside>
    </div>
  );
}
