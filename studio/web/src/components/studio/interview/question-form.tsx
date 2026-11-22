'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';
import type { AnswersBody, InterviewQuestion } from 'studio-shared';
import { Kbd } from '@/components/studio/primitives';
import { cn } from '@/lib/utils';

type Answer = { selected: string[]; other: string };
type Draft = { answers: Record<string, Answer>; note: string };

const empty: Answer = { selected: [], other: '' };
const draftKey = (id: string) => `studio:answers:${id}`;

function loadDraft(id: string): Draft {
  try {
    const raw = window.localStorage.getItem(draftKey(id));
    if (raw) return JSON.parse(raw) as Draft;
  } catch { /* storage blocked or a bad draft: start clean */ }
  return { answers: {}, note: '' };
}

const answered = (a?: Answer) => !!a && (a.selected.length > 0 || a.other.trim().length > 0);

/** A textarea that grows with what is typed. */
function Grow({ value, onChange, placeholder, label, disabled, onFocus, className }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; disabled?: boolean; onFocus?: () => void; className?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={value}
      disabled={disabled}
      onFocus={onFocus}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      data-gramm="false"
      className={cn('block w-full resize-none bg-transparent text-[0.9375rem] leading-relaxed placeholder:text-faint focus:outline-none disabled:opacity-60', className)}
    />
  );
}

/**
 * One round of the App interview, as tabs: a tab per question (its header, ticked once answered) and a last Review
 * tab. One question shows at a time — its options (one, or several when it says so) and "Other" in your own words;
 * choosing one moves on to the next. Review lists every answer (a blank one is Studio's to decide), takes anything
 * else they want to say, and sends them all at once. The answers are kept as a draft in this browser until sent.
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

/** A fact the person types (a website's email, its address): one box, checked as they type, Enter moves on. */
function TypedAnswer({ q, value, disabled, onChange, onDone }: { q: InterviewQuestion; value: string; disabled: boolean; onChange: (v: string) => void; onDone: () => void }) {
  const kind = q.input!.kind;
  const bad = kind === 'email' && value.trim() && !EMAIL.test(value.trim());
  const prefilled = !!q.input!.value && value.trim() === q.input!.value;
  return (
    <div className="space-y-2">
      <input
        type={kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : 'text'}
        autoComplete={kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : 'street-address'}
        aria-labelledby={`q-${q.id}`}
        aria-invalid={bad || undefined}
        value={value}
        disabled={disabled}
        placeholder={q.input!.placeholder ?? ''}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onDone(); } }}
        className={cn('h-11 w-full rounded-md border bg-background px-3.5 text-[0.9375rem] text-foreground outline-none transition-colors placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring', bad ? 'border-destructive' : 'border-border-strong')}
      />
      <p className={cn('text-meta', bad ? 'text-destructive' : 'text-muted-foreground')}>
        {bad ? 'That doesn’t look like an email address yet.' : prefilled ? 'Your account’s email: change it if messages should go somewhere else.' : kind === 'email' ? 'Leave it empty and messages go to your account’s email.' : 'Leave it empty and the site goes without it.'}
      </p>
    </div>
  );
}

export function QuestionForm({ id, intro, recap, round, questions, busy, onSubmit }: {
  id: string;
  intro: string;
  /** Studio's read-back of what it understood (or what the last answers settled), above the questions. */
  recap?: string;
  round?: number;
  questions: InterviewQuestion[];
  busy: boolean;
  onSubmit: (body: AnswersBody) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ answers: {}, note: '' });
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState(0);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const review = questions.length;

  useEffect(() => {
    // a typed fact Studio can prefill (a website's email: the account's own) starts filled in
    const d = loadDraft(id);
    for (const x of questions) if (x.input?.value && !d.answers[x.id]) d.answers[x.id] = { selected: [], other: x.input.value };
    setDraft(d);
    setLoaded(true);
    setTab(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new form (id) resets it; its questions come with it
  }, [id]);
  useEffect(() => {
    if (!loaded) return;
    try { window.localStorage.setItem(draftKey(id), JSON.stringify(draft)); } catch { /* fine without a draft */ }
  }, [draft, id, loaded]);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); }, []);

  const answerOf = (q: InterviewQuestion) => draft.answers[q.id] ?? empty;
  const set = (q: InterviewQuestion, a: Answer) => setDraft((d) => ({ ...d, answers: { ...d.answers, [q.id]: a } }));
  const done = useMemo(() => questions.filter((q) => answered(draft.answers[q.id])).length, [questions, draft]);
  const go = (n: number) => {
    if (advance.current) clearTimeout(advance.current);
    setTab(Math.max(0, Math.min(review, n)));
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  };

  const pick = (q: InterviewQuestion, label: string, n: number) => {
    const a = answerOf(q);
    if (q.multiSelect) {
      set(q, { ...a, selected: a.selected.includes(label) ? a.selected.filter((x) => x !== label) : [...a.selected, label] });
      return;
    }
    // one choice: picking an option replaces "Other" and moves on; picking it again clears it
    const on = a.selected[0] !== label;
    set(q, { selected: on ? [label] : [], other: '' });
    if (on) {
      if (advance.current) clearTimeout(advance.current);
      advance.current = setTimeout(() => go(n + 1), 320);
    }
  };
  const typeOther = (q: InterviewQuestion, text: string) => {
    const a = answerOf(q);
    set(q, { selected: q.multiSelect ? a.selected : text.trim() ? [] : a.selected, other: text });
  };

  const submit = () => {
    if (busy) return;
    onSubmit({
      questionsId: id,
      answers: questions.map((q) => ({ id: q.id, selected: answerOf(q).selected, other: answerOf(q).other.trim() })),
      note: draft.note.trim(),
    });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); return; }
    const typing = (e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT';
    if (typing) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(tab + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(tab - 1); }
    else if (/^[1-4]$/.test(e.key) && tab < review) {
      const q = questions[tab];
      const o = q.options[Number(e.key) - 1];
      if (o) { e.preventDefault(); pick(q, o.label, tab); }
    }
  };

  const q = tab < review ? questions[tab] : null;
  const a = q ? answerOf(q) : empty;
  const otherOn = a.other.trim().length > 0;

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={onKey} className="studio-rise space-y-5" aria-busy={busy}>
      <div className="space-y-3">
        {recap ? <p className="studio-display text-[1.375rem] leading-[1.4] text-pretty sm:text-[1.5rem]">{recap}</p> : null}
        <p className={cn(recap ? 'studio-eyebrow pt-2 text-primary' : 'studio-display text-[1.5rem] leading-[1.3] text-pretty sm:text-[1.75rem]')}>
          {recap ? `${round && round > 1 ? `Round ${round} · ` : ''}${questions.length === 1 ? 'One question' : `${questions.length} questions`} only you can answer` : intro}
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card">
        <div role="tablist" aria-label="Questions" className="flex gap-1 overflow-x-auto border-b border-border p-1.5 [scrollbar-width:none]">
          {questions.map((x, n) => {
            const ok = answered(draft.answers[x.id]);
            return (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={tab === n}
                aria-controls="question-panel"
                onClick={() => go(n)}
                className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-meta transition-colors', tab === n ? 'bg-card-raised text-foreground shadow-[var(--shadow-sm)]' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
              >
                <span className={cn('studio-num grid size-4 place-items-center rounded-full text-[0.625rem]', ok ? 'bg-primary text-primary-foreground' : 'border border-border-strong')}>
                  {ok ? <Check className="size-2.5" aria-hidden /> : n + 1}
                </span>
                {x.header}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={tab === review}
            aria-controls="question-panel"
            onClick={() => go(review)}
            className={cn('ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-meta transition-colors', tab === review ? 'bg-card-raised text-foreground shadow-[var(--shadow-sm)]' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            Review <span className="studio-num text-faint">{done}/{questions.length}</span>
          </button>
        </div>

        <div id="question-panel" role="tabpanel" ref={panel} tabIndex={-1} className="p-4 focus:outline-none sm:p-5">
          {q ? (
            <div key={q.id} className="studio-rise">
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="studio-eyebrow text-primary">{q.header}</span>
                <span className="studio-num text-[0.6875rem] text-faint">{tab + 1} of {questions.length}{q.multiSelect ? ' · choose any' : ''}</span>
              </div>
              <p id={`q-${q.id}`} className="mb-4 text-[1.125rem] leading-snug text-foreground text-pretty">{q.question}</p>
              {q.input ? (
                <TypedAnswer q={q} value={a.other} disabled={busy} onChange={(v) => set(q, { selected: [], other: v })} onDone={() => go(tab + 1)} />
              ) : (
              <div role={q.multiSelect ? 'group' : 'radiogroup'} aria-labelledby={`q-${q.id}`} className="grid gap-2">
                {q.options.map((o, i) => {
                  const on = a.selected.includes(o.label);
                  return (
                    <button
                      key={o.label}
                      type="button"
                      role={q.multiSelect ? 'checkbox' : 'radio'}
                      aria-checked={on}
                      disabled={busy}
                      onClick={() => pick(q, o.label, tab)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-md border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none',
                        on ? 'border-foreground/70 bg-card-raised' : 'border-border hover:border-border-strong',
                      )}
                    >
                      <span className={cn('mt-[0.2rem] grid size-3.5 shrink-0 place-items-center border', q.multiSelect ? 'rounded-[3px]' : 'rounded-full', on ? 'border-primary' : 'border-border-strong')} aria-hidden>
                        {on && (q.multiSelect ? <Check className="size-2.5 text-primary" /> : <span className="size-1.5 rounded-full bg-primary" />)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-[0.9375rem] text-foreground">
                          {o.label}
                          {q.recommended === o.label && <span className="studio-eyebrow rounded border border-border px-1.5 py-px text-[0.625rem]">Recommended</span>}
                        </span>
                        {o.description && <span className="mt-0.5 block text-meta leading-snug text-muted-foreground">{o.description}</span>}
                      </span>
                      <span className="studio-num hidden shrink-0 pt-0.5 text-[0.6875rem] text-faint sm:block" aria-hidden>{i + 1}</span>
                    </button>
                  );
                })}
                <div className={cn('flex items-start gap-3 rounded-md border px-3.5 py-2.5 transition-colors focus-within:border-foreground/50', otherOn ? 'border-foreground/70 bg-card-raised' : 'border-border')}>
                  <span className={cn('mt-[0.35rem] grid size-3.5 shrink-0 place-items-center border', q.multiSelect ? 'rounded-[3px]' : 'rounded-full', otherOn ? 'border-primary' : 'border-border-strong')} aria-hidden>
                    {otherOn && (q.multiSelect ? <Check className="size-2.5 text-primary" /> : <span className="size-1.5 rounded-full bg-primary" />)}
                  </span>
                  <Grow label={`${q.header}: your own answer`} value={a.other} disabled={busy} onChange={(v) => typeOther(q, v)} placeholder="Other — say it in your own words" />
                </div>
              </div>
              )}
            </div>
          ) : (
            <div className="studio-rise space-y-4">
              <div className="studio-eyebrow">Your answers</div>
              <ol className="divide-y divide-border rounded-md border border-border">
                {questions.map((x, n) => {
                  const ans = answerOf(x);
                  const picked = [...ans.selected, ...(ans.other.trim() ? [ans.other.trim()] : [])];
                  return (
                    <li key={x.id}>
                      <button type="button" onClick={() => go(n)} className="grid w-full gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 sm:grid-cols-[10rem_1fr] sm:gap-4">
                        <span className="studio-eyebrow pt-0.5 text-primary">{n + 1} · {x.header}</span>
                        <span className={cn('text-[0.9375rem] leading-snug', picked.length ? 'text-foreground' : 'text-faint')}>{picked.length ? picked.join(' · ') : x.input ? 'Left out' : 'Studio decides'}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="rounded-md border border-border px-3.5 py-2.5">
                <Grow label="Anything else Studio should know" value={draft.note} disabled={busy} onChange={(note) => setDraft((d) => ({ ...d, note }))} placeholder="Anything else Studio should know? (optional)" />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
          <p className="text-meta text-muted-foreground">
            {q ? <>Leave it blank and Studio decides<span className="hidden sm:inline"> · <Kbd>←</Kbd> <Kbd>→</Kbd> to move</span></> : <><span className="studio-num text-foreground">{done}</span> of {questions.length} answered</>}
          </p>
          <div className="flex items-center gap-2">
            {tab > 0 && <button type="button" onClick={() => go(tab - 1)} className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><ArrowLeft className="size-3.5" /> Back</button>}
            {q ? (
              <button type="button" onClick={() => go(tab + 1)} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm text-foreground hover:bg-muted">
                {tab + 1 === review ? 'Review' : 'Next'} <ArrowRight className="size-3.5" />
              </button>
            ) : (
              <button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-50">
                {busy ? <><Loader2 className="size-3.5 motion-safe:animate-spin" /> Sending</> : <>Send answers <ArrowRight className="size-3.5" /></>}
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * The questions as they are being written, before the round is ready: their headers fill in as tabs, with the
 * newest question beneath — the same shape the round opens in, so nothing jumps.
 */
export function ArrivingQuestions({ questions }: { questions: InterviewQuestion[] }) {
  const last = questions[questions.length - 1];
  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex gap-1 overflow-x-auto border-b border-border p-1.5 [scrollbar-width:none]" aria-hidden>
        {questions.map((x, n) => (
          <span key={`${n}-${x.id}`} className={cn('studio-rise inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-meta', n === questions.length - 1 ? 'bg-card-raised text-foreground' : 'text-muted-foreground')}>
            <span className="studio-num grid size-4 place-items-center rounded-full border border-border-strong text-[0.625rem]">{n + 1}</span>
            {x.header}
          </span>
        ))}
      </div>
      {last && (
        <div key={last.id} className="studio-rise p-4 sm:p-5">
          <span className="studio-eyebrow text-primary">{last.header}</span>
          <p className="mt-1 text-[1.125rem] leading-snug text-foreground text-pretty">{last.question}</p>
          <p className="mt-2 text-meta text-muted-foreground">{last.options.map((o) => o.label).join(' · ')}</p>
        </div>
      )}
    </div>
  );
}

/** Forgets a form's draft once its answers are in. */
export function clearAnswersDraft(id: string) {
  try { window.localStorage.removeItem(draftKey(id)); } catch { /* nothing to clear */ }
}
