'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Loader2, PanelRightOpen, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { DIMENSIONS, STAGES, applyPatch, applySitePatch, coverage, siteCoverage, type AnswersBody, type Brief, type MessageForm, type SiteBrief } from 'studio-shared';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { BriefOutline, dimensionOfPath } from '@/components/studio/interview/brief-outline';
import { BuildCard } from '@/components/studio/interview/build-card';
import { BriefSheet } from '@/components/studio/brief/brief-sheet';
import { lockOf } from '@/components/studio/shell/project-frame';
import { SiteExplore } from '@/components/studio/site/explore';
import { SiteInterviewExtras } from '@/components/studio/site/interview';
import { SiteBriefOutline, siteDimensionOfPath } from '@/components/studio/site/outline';
import { ArrivingQuestions, QuestionForm, clearAnswersDraft } from '@/components/studio/interview/question-form';
import { useInterviewStream, type LiveInterview } from '@/components/studio/interview/use-interview-stream';
import { Dots, Ghost } from '@/components/studio/primitives';
import { keys, sendAnswers, useBrief, useMessages, useProject, useRetryInterview } from '@/lib/studio/api';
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

/** A website read from an address is explored; an app, or a website described in words, is interviewed below. */
export default function InterviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-8">{[0, 1, 2].map((i) => <div key={i} className="space-y-2"><Ghost className="h-3 w-16" /><Ghost className="h-7 w-full max-w-xl" /></div>)}</div>;
  if (project.kind !== 'SITE') return <AppInterview slug={slug} />;
  return project.source ? <SiteExplore slug={slug} /> : <AppInterview slug={slug} />;
}


/** The person's description: long ones fold after a few lines. */
function Description({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 600 || text.split('\n').length > 8;
  return (
    <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
      <div className="studio-eyebrow pt-1">You</div>
      <div className="min-w-0">
        <p className={cn('max-w-[68ch] text-[1rem] leading-relaxed whitespace-pre-line text-foreground', long && !all && 'line-clamp-[8]')}>{text}</p>
        {long && <button type="button" onClick={() => setAll((v) => !v)} className="mt-1.5 text-meta text-muted-foreground underline underline-offset-4 hover:text-foreground">{all ? 'Show less' : 'Show all'}</button>}
      </div>
    </div>
  );
}

/** Studio's side of the interview: the eyebrow column and its content. */
function StudioSays({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.25rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_1fr]">
      <div className="studio-eyebrow pt-1.5 text-primary">Studio</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A form that was answered: each question with what the person picked or wrote. */
function AnsweredForm({ form, answers }: { form: Extract<MessageForm, { kind: 'questions' }>; answers?: Extract<MessageForm, { kind: 'answers' }> }) {
  return (
    <StudioSays>
      <p className="studio-display mb-4 text-[1.1875rem] leading-[1.45] text-foreground/80 text-pretty">{form.recap || form.intro}</p>
      {form.batch > 1 && <div className="studio-eyebrow mb-2">Round {form.batch}</div>}
      <dl className="divide-y divide-border rounded-lg border border-border">
        {form.questions.map((q) => {
          const a = answers?.answers.find((x) => x.id === q.id);
          const picked = [...(a?.selected ?? []), ...(a?.other ? [a.other] : [])];
          return (
            <div key={q.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
              <dt className="text-meta leading-snug text-muted-foreground"><span className="studio-eyebrow mr-2 text-primary">{q.header}</span>{q.question}</dt>
              <dd className={cn('text-[0.9375rem] leading-snug', picked.length ? 'text-foreground' : 'text-faint')}>{answers ? (picked.length ? picked.join(' · ') : 'Studio decides') : '—'}</dd>
            </div>
          );
        })}
      </dl>
      {answers?.note && <p className="mt-3 text-meta text-muted-foreground"><span className="text-foreground">Also:</span> {answers.note}</p>}
    </StudioSays>
  );
}

/**
 * Studio at work, live: its read-back typing in, a quiet feed of what it is noting, and each question as it is
 * written — the way a consultant thinks aloud before handing over their questions.
 */
/** How much of the brief is written, as a ring that fills while Studio writes it. */
function CoverageRing({ value }: { value: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-muted-foreground" aria-label={`The brief is ${value}% written`}>
      <svg viewBox="0 0 24 24" className="size-5 -rotate-90" aria-hidden>
        <circle cx="12" cy="12" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="2.5" />
        <circle cx="12" cy="12" r={r} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`} style={{ transition: 'stroke-dasharray 700ms var(--ease-quiet)' }} />
      </svg>
      <span className="studio-num text-foreground">{value}%</span>
    </span>
  );
}

function LiveRun({ live, title, coverage }: { live: LiveInterview; title: string; coverage: number }) {
  const typing = !live.ended && !live.questions.length;
  return (
    <StudioSays>
      <div className="space-y-5" aria-live="polite">
        {live.say ? (
          <p className="studio-display text-[1.375rem] leading-[1.4] text-pretty whitespace-pre-line sm:text-[1.5rem]">
            {live.say}
            {typing && <span className="ml-0.5 inline-block h-[1.05em] w-px translate-y-[0.15em] bg-foreground motion-safe:animate-pulse" aria-hidden />}
          </p>
        ) : (
          <p className="flex items-center gap-2.5 text-meta text-muted-foreground" role="status"><Dots className="text-primary" /> {title}</p>
        )}
        {live.noted.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="studio-eyebrow flex items-center gap-2">{live.questions.length ? 'Noted' : <><Dots className="text-primary" /> Writing the brief</>}</span>
              <CoverageRing value={coverage} />
            </div>
            <ul className="space-y-1.5">
              {live.noted.map((n, i) => (
                <li key={`${i}-${n}`} className="studio-rise flex gap-2 text-[0.875rem] leading-snug text-muted-foreground">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-primary/70" aria-hidden /><span className="min-w-0">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {live.questions.length > 0 && (
          <div>
            <div className="studio-eyebrow mb-2 flex items-center gap-2 text-primary"><Dots className="text-primary" /> Preparing your questions</div>
            <ArrivingQuestions questions={live.questions} />
          </div>
        )}
        {!live.say && !live.noted.length && <div className="space-y-2.5" aria-hidden><Ghost className="h-6 w-full max-w-lg" /><Ghost className="h-6 w-2/3 max-w-sm" /></div>}
      </div>
    </StudioSays>
  );
}

/**
 * An app's interview: Studio reads the description, says what it understood and writes the brief, then — as many
 * rounds as it judges the app needs — shows one form of the questions only the person can answer, records the
 * answers, and opens the brief when nothing important is left to guess. All of it streams live. Older projects that
 * were interviewed one question at a time show that transcript and can be wrapped up into a finished brief.
 */
function AppInterview({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const { data: project } = useProject(slug);
  // the Brief opens beside the chat, never instead of it (`?brief=open` opens it straight away)
  const params = useSearchParams();
  const [briefOpen, setBriefOpen] = useState(() => params.get('brief') === 'open');
  const state = project?.interview ?? null;
  // from the click on Send until the project says Studio is working, the page already follows the run
  const [sent, setSent] = useState(false);
  const working = state === 'reading' || state === 'working' || sent;
  const { data: messages, isLoading } = useMessages(slug, working);
  const { data: briefView } = useBrief(slug);
  const retry = useRetryInterview(slug);
  const isSite = project?.kind === 'SITE';
  const [flashing, setFlashing] = useState<Set<string>>(new Set());
  const endRef = useRef<HTMLDivElement>(null);
  // the brief opens by itself only when this visit saw Studio finish it (never on coming back to a finished interview)
  const sawWork = useRef(false);

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: keys.messages(slug) }),
    qc.invalidateQueries({ queryKey: keys.brief(slug) }),
    qc.invalidateQueries({ queryKey: keys.project(slug) }),
  ]);
  const live = useInterviewStream(slug, working, () => { void refresh().then(() => setSent(false)); });

  // the brief as the run is writing it: the saved one with the run's changes on top
  const brief = useMemo(() => {
    const base = (briefView?.data ?? null) as Brief | SiteBrief | null;
    if (!base || !live.patches.length) return base;
    let b = base;
    for (const p of live.patches) {
      try { b = isSite ? applySitePatch(b as SiteBrief, p) : applyPatch(b as Brief, p); } catch { /* a change the saved brief already has */ }
    }
    return b;
  }, [briefView?.data, live.patches, isSite]);
  const cov = useMemo(() => (brief ? (isSite ? siteCoverage(brief as SiteBrief) : coverage(brief as Brief)) : null), [brief, isSite]);
  const readonly = project && !['DRAFTING', 'READY'].includes(project.status) && project.status !== 'FAILED';

  useEffect(() => { if (working) sawWork.current = true; }, [working]);

  // the outline lights up each part as the run writes it
  const flashed = useRef(0);
  useEffect(() => {
    const fresh = live.patches.slice(flashed.current);
    flashed.current = live.patches.length;
    for (const d of new Set(fresh.map((p) => (isSite ? siteDimensionOfPath(p.path) : dimensionOfPath(p.path))))) {
      setFlashing((s) => new Set(s).add(d));
      setTimeout(() => setFlashing((s) => { const n = new Set(s); n.delete(d); return n; }), 1300);
    }
  }, [live.patches, isSite]);
  useEffect(() => { if (!working) flashed.current = 0; }, [working]);

  // when a background run ends, fetch what it wrote
  const wasThinking = useRef(false);
  useEffect(() => {
    if (wasThinking.current && !project?.thinking) void refresh().then(() => setSent(false));
    wasThinking.current = !!project?.thinking;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is stable enough: it only names this slug
  }, [project?.thinking]);


  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages?.length, state, live.questions.length]);

  const submit = async (body: AnswersBody) => {
    if (sent) return;
    sawWork.current = true;
    setSent(true);
    try {
      const p = await sendAnswers(slug, body);
      clearAnswersDraft(body.questionsId);
      qc.setQueryData(keys.project(slug), p);
      void qc.invalidateQueries({ queryKey: keys.messages(slug) });
    } catch (err) {
      setSent(false);
      toast.error((err as Error).message || 'Studio couldn’t take those answers. Try again.');
    }
  };

  if (isLoading || !brief || !cov || !project) {
    return <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]"><div className="space-y-8">{[0, 1, 2].map((i) => <div key={i} className="space-y-2"><Ghost className="h-3 w-16" /><Ghost className="h-7 w-full max-w-xl" /></div>)}</div><Ghost className="hidden h-96 lg:block" /></div>;
  }

  const shown = messages ?? [];
  const firstPerson = shown.findIndex((m) => m.role === 'PERSON');
  const opening = firstPerson >= 0 ? shown[firstPerson].text : project.oneLiner ?? '';
  const answersFor = (id: string) => shown.map((m) => m.form).find((f): f is Extract<MessageForm, { kind: 'answers' }> => f?.kind === 'answers' && f.questionsId === id);
  const outline = isSite
    ? <SiteBriefOutline slug={slug} brief={brief as SiteBrief} cov={cov as ReturnType<typeof siteCoverage>} flashing={flashing as Set<never>} live={working} />
    : <BriefOutline slug={slug} brief={brief as Brief} cov={cov as ReturnType<typeof coverage>} flashing={flashing as Set<never>} legacy={state === 'legacy'} onOpen={() => setBriefOpen(true)} />;
  const latest = shown[shown.length - 1];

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

        <ol className="space-y-9">
          {opening && <li><Description text={opening} /></li>}
          {shown.map((m, i) => {
            if (i === firstPerson) return null;
            const f = m.form;
            if (!f) return <li key={m.id} className={cn(m.role === 'STUDIO' && 'border-t border-border pt-9')}><Exchange m={m} latest={false} /></li>;
            if (f.kind === 'answers') return null; // shown with its questions
            if (f.kind === 'questions') {
              const answered = answersFor(m.id);
              const open = !answered && m.id === latest?.id && state === 'asking' && !readonly && !sent;
              return (
                <li key={m.id} className="border-t border-border pt-9">
                  {open
                    ? <StudioSays><QuestionForm id={m.id} intro={f.intro} recap={f.recap} round={f.batch} questions={f.questions} busy={sent} onSubmit={submit} /></StudioSays>
                    : <AnsweredForm form={f} answers={answered} />}
                </li>
              );
            }
            if (!isSite) {
              return (
                <li key={m.id} className="border-t border-border pt-9">
                  <StudioSays><BuildCard slug={slug} decided={f.decided} onOpenBrief={() => setBriefOpen(true)} /></StudioSays>
                </li>
              );
            }
            return (
              <li key={m.id} className="border-t border-border pt-9">
                <StudioSays>
                  <div className="studio-eyebrow mb-1.5">The brief is written</div>
                  {f.summary && <p className="studio-display text-[1.375rem] leading-[1.35] text-pretty">{f.summary}</p>}
                  {f.decided.length > 0 && (
                    <div className="mt-4">
                      <div className="studio-eyebrow mb-2">Decided for you</div>
                      <ul className="space-y-1.5 text-[0.9375rem] leading-snug text-muted-foreground">
                        {f.decided.map((d) => <li key={d} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />{d}</li>)}
                      </ul>
                    </div>
                  )}
                  <Link href={`/p/${slug}/brief`} className="mt-5 inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4">{briefView?.approvedAt ? 'See the brief' : 'Review and approve the brief'} <ArrowRight className="size-3.5" /></Link>
                </StudioSays>
              </li>
            );
          })}
          {working && (
            <li className="studio-rise border-t border-border pt-9">
              <LiveRun
                live={live}
                coverage={cov.total}
                title={state === 'working' || sent ? 'Reading your answers…' : shown.some((m) => m.role === 'STUDIO') ? 'Reading the interview so far…' : 'Reading your description…'}
              />
            </li>
          )}
          {!working && state === 'stalled' && !readonly && (
            <li className="border-t border-border pt-9">
              <StudioSays>
                <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3.5">
                  <p className="text-[0.9375rem] text-foreground">Studio couldn’t finish writing the brief.</p>
                  {project.interviewError && <p className="mt-1 text-meta text-muted-foreground">{project.interviewError}</p>}
                  <button type="button" disabled={retry.isPending} onClick={() => { sawWork.current = true; retry.mutate(undefined, { onError: (e) => toast.error(e.message) }); }} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">
                    {retry.isPending ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <RotateCcw className="size-3.5" />} Try again
                  </button>
                </div>
              </StudioSays>
            </li>
          )}
          {!working && state === 'legacy' && !readonly && (
            <li className="border-t border-border pt-9">
              <StudioSays>
                <div className="rounded-lg border border-border bg-card px-4 py-3.5">
                  <p className="text-[0.9375rem] text-foreground">This interview used the older one-question-at-a-time format.</p>
                  <p className="mt-1 text-meta text-muted-foreground">Studio can read everything so far, fill in the rest with sensible defaults and finish the brief — asking at most one short form if something only you can decide is still open.</p>
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <button type="button" disabled={retry.isPending} onClick={() => { sawWork.current = true; retry.mutate(undefined, { onError: (e) => toast.error(e.message) }); }} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">
                      {retry.isPending && <Loader2 className="size-3.5 motion-safe:animate-spin" />} Wrap up the brief
                    </button>
                    {project.briefReady && <Link href={`/p/${slug}/brief`} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Or review it as it is</Link>}
                  </div>
                </div>
              </StudioSays>
            </li>
          )}
        </ol>

        {isSite && !readonly && !working && state !== 'stalled' && <SiteInterviewExtras slug={slug} brief={brief as SiteBrief} disabled={sent} className="mt-10" />}

        {readonly && (
          <div className="mt-12 border-t border-border pt-6 text-[0.9375rem] text-muted-foreground">
            {['SPECCING', 'SPEC_READY', 'SPEC_FAILED'].includes(project.status)
              ? <>The brief is approved and its spec is being reviewed. To change the data or the workflows, ask on the <Link href={`/p/${slug}/spec`} className="text-foreground underline underline-offset-4">Spec</Link> page; to change the brief itself, edit it on the <Link href={`/p/${slug}/brief`} className="text-foreground underline underline-offset-4">Brief</Link> page.</>
              : <>The brief behind this build is frozen. To change the app, use <Link href={`/p/${slug}/preview`} className="text-foreground underline underline-offset-4">Preview → Ask for a change</Link>, which starts a new brief version.</>}
          </div>
        )}
        <div ref={endRef} />
      </section>
      <aside className="hidden lg:block">
        <div className="sticky top-24">{outline}</div>
      </aside>
      {!isSite && <BriefSheet slug={slug} open={briefOpen} onOpenChange={setBriefOpen} locked={lockOf(project, 'brief')} />}
    </div>
  );
}

