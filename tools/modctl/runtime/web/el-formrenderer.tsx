'use client';

/**
 * Kit element `formRenderer`: someone fills in a form that was built with `formBuilder` (a record's `form` field) and the
 * answers are kept as a new row of another entity (`create`: its json `answers` field, and its `link` to the form's
 * record). Three modes: `form` checks what must be answered, sends, and thanks; `quiz` sends, then shows the score (the
 * server's, when the row it returns carries `score`; otherwise worked out on the device from each question's answer and
 * points, and labelled a preview) and which answers were right, never the answers before sending; `poll` is one choice
 * question whose results show as bars with counts and percentages, kept fresh every few seconds, the person's own vote
 * marked. Looks: `stacked` (every question in one column), `steps` (one question a screen with a progress bar, Back and
 * Next, Enter moves on), `cards` (each question in its own card on a soft background, big result bars).
 *
 * `FormRendererView` is the same form without the API: the builder's preview uses it.
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, CircleCheckIcon, CircleXIcon, Loader2Icon, RotateCcwIcon, StarIcon, TrophyIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { formatDay, part, type ElBase } from './el-kit';
import { pollEvery } from './live';
import { useRemembered } from './remember';
import { SPEC } from './spec';
import { t, tn } from './text';
import { locale, useViewList, type ViewRow } from './view-hooks';

// ── the form's shape (zf.form on the server) ─────────────────────────────────────────────────────────────────────

export const QUESTION_KINDS = ['text', 'longText', 'choice', 'choices', 'number', 'date', 'yesNo', 'rating'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export type AnswerValue = string | string[] | number | boolean;
export interface Question {
  id: string;
  label: string;
  kind: QuestionKind;
  choices?: string[];
  required?: boolean;
  answer?: AnswerValue;
  points?: number;
  help?: string;
}
export interface BuiltForm {
  title?: string;
  questions: Question[];
}
export type Answers = Record<string, unknown>;
export type RendererLook = 'stacked' | 'steps' | 'cards';
export type RendererMode = 'form' | 'quiz' | 'poll';

/** How many stars a rating question has. */
export const RATING_MAX = 5;
/** The kinds that offer choices. */
export const CHOICE_KINDS: readonly QuestionKind[] = ['choice', 'choices'];

/** A form field's value as a form (a JSON string, an object, or nothing): null when it isn't one. */
export function asForm(v: unknown): BuiltForm | null {
  let x = v;
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      return null;
    }
  }
  if (!x || typeof x !== 'object' || !Array.isArray((x as { questions?: unknown }).questions)) return null;
  const raw = x as { title?: unknown; questions: unknown[] };
  const questions = raw.questions
    .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object' && typeof (q as Record<string, unknown>).id === 'string' && (QUESTION_KINDS as readonly string[]).includes(String((q as Record<string, unknown>).kind)))
    .map((q) => ({
      ...(q as unknown as Question),
      label: typeof q.label === 'string' ? q.label : '',
      choices: Array.isArray(q.choices) ? q.choices.map(String) : undefined,
    }));
  return { title: typeof raw.title === 'string' ? raw.title : undefined, questions };
}

/** A JSON value kept as text or as itself. */
function parsed(v: unknown): Record<string, unknown> {
  if (typeof v === 'string') {
    try {
      const x = JSON.parse(v);
      return x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

const truthy = (v: unknown) => v === true || v === 'true' || v === 'yes' || v === 1;

/** Is this a value for the question (not left empty)? */
export function answered(q: Question, v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (q.kind === 'choices') return Array.isArray(v) && v.length > 0;
  if (q.kind === 'number' || q.kind === 'rating') return typeof v === 'number' && Number.isFinite(v) && (q.kind === 'number' || v > 0);
  if (q.kind === 'yesNo') return typeof v === 'boolean';
  return String(v).trim() !== '';
}

/** Does the question carry a right answer (a quiz)? */
export function hasAnswer(q: Question): boolean {
  const a = q.answer;
  return a !== undefined && a !== null && a !== '' && !(Array.isArray(a) && !a.length);
}

/** Is `v` the question's right answer? */
export function isRight(q: Question, v: unknown): boolean {
  const a = q.answer;
  if (!hasAnswer(q) || !answered(q, v)) return false;
  switch (q.kind) {
    case 'choices': {
      const want = (Array.isArray(a) ? a : [a]).map(String).sort();
      const got = (v as string[]).map(String).sort();
      return want.length === got.length && want.every((x, i) => x === got[i]);
    }
    case 'number':
    case 'rating':
      return Number(a) === Number(v);
    case 'yesNo':
      return truthy(a) === v;
    case 'text':
    case 'longText': {
      const norm = (s: unknown) => String(s).trim().toLocaleLowerCase(locale()).replace(/\s+/g, ' ');
      return (Array.isArray(a) ? a : [a]).some((x) => norm(x) === norm(v));
    }
    default:
      return String(a) === String(v);
  }
}

/** A quiz's marks worked out here: points per question with an answer (1 when none is set). */
export function grade(form: BuiltForm, values: Answers): { score: number; max: number; known: boolean; right: Record<string, boolean> } {
  let score = 0;
  let max = 0;
  const right: Record<string, boolean> = {};
  const marked = form.questions.filter(hasAnswer);
  for (const q of marked) {
    const p = q.points ?? 1;
    max += p;
    right[q.id] = isRight(q, values[q.id]);
    if (right[q.id]) score += p;
  }
  // the right answers were kept from this device (the server strips them): the points still say what it is out of
  if (!marked.length) max = form.questions.reduce((n, q) => n + (q.points ?? 0), 0);
  return { score, max, known: marked.length > 0, right };
}

/** A value in words (a review, a summary). */
export function answerText(q: Question, v: unknown): string {
  if (!answered(q, v) && !(q.kind === 'yesNo' && (v === true || v === false || typeof v === 'string'))) return t('el.formRenderer.noAnswer');
  if (q.kind === 'choices') return new Intl.ListFormat(locale(), { type: 'conjunction' }).format((Array.isArray(v) ? v : [v]).map(String));
  if (q.kind === 'yesNo') return truthy(v) ? t('el.formRenderer.yes') : t('el.formRenderer.no');
  if (q.kind === 'rating') return t('el.formRenderer.ratingOf', { n: Number(v), max: RATING_MAX });
  if (q.kind === 'date') return formatDay(String(v), { day: 'numeric', month: 'long', year: 'numeric' });
  if (q.kind === 'number') return Number(v).toLocaleString(locale());
  return String(v);
}

const pct = (n: number) => new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 0 }).format(n);

// ── one question ────────────────────────────────────────────────────────────────────────────────────────────────

interface FieldProps {
  q: Question;
  n: number;
  value: unknown;
  onChange: (v: unknown) => void;
  base: string;
  el: string;
  parts?: Record<string, string>;
  error?: string;
  disabled?: boolean;
  /** the steps look: a large question */
  large?: boolean;
  /** the number goes in its own column (the cards look) */
  numbered?: 'inline' | 'badge' | 'none';
  /** a quiz shows each question's points */
  points?: boolean;
  /** after a quiz: was it right, and what was */
  review?: { right?: boolean; correct?: string };
  headingRef?: React.Ref<HTMLElement>;
}

const CHOICE_ROW =
  'flex min-h-[var(--ds-row,3rem)] cursor-pointer items-center gap-3 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition hover:bg-muted/60 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 motion-reduce:transition-none';
const INPUT =
  'w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger motion-reduce:transition-none';

export function QuestionField({ q, n, value, onChange, base, el, parts, error, disabled, large, numbered = 'inline', points, review, headingRef }: FieldProps) {
  const id = `${base}-${q.id}`;
  const helpId = q.help ? `${id}-help` : undefined;
  const errId = error ? `${id}-error` : undefined;
  const described = [helpId, errId].filter(Boolean).join(' ') || undefined;
  const group = q.kind === 'choice' || q.kind === 'choices' || q.kind === 'yesNo' || q.kind === 'rating';
  const [hover, setHover] = React.useState(0);
  const state = review ? (review.right === undefined ? undefined : review.right ? 'right' : 'wrong') : error ? 'error' : answered(q, value) ? 'answered' : undefined;

  const heading = (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {numbered === 'inline' ? (
        <span aria-hidden className="tabular-nums text-muted-foreground">
          {t('el.formRenderer.number', { n })}
        </span>
      ) : null}
      <span {...part(el, 'label', parts, cn('font-medium text-foreground break-words [overflow-wrap:anywhere]', large ? 'text-xl sm:text-2xl ds-display' : 'text-base'))}>{q.label || t('el.formRenderer.untitled')}</span>
      {q.required ? <span {...part(el, 'required', parts, 'rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground')}>{t('el.formRenderer.required')}</span> : null}
      {points ? <span className="text-xs tabular-nums text-muted-foreground">{tn('el.formRenderer.points', q.points ?? 1)}</span> : null}
    </span>
  );
  const help = q.help ? (
    <p id={helpId} {...part(el, 'help', parts, 'text-sm text-muted-foreground')}>
      {q.help}
    </p>
  ) : null;

  let control: React.ReactNode;
  const choices = q.kind === 'yesNo' ? [t('el.formRenderer.yes'), t('el.formRenderer.no')] : (q.choices ?? []);
  if (q.kind === 'choice' || q.kind === 'yesNo') {
    control = (
      <div {...part(el, 'control', parts, cn('grid gap-2', q.kind === 'yesNo' && 'grid-cols-2 sm:max-w-sm'))}>
        {choices.map((c, i) => {
          const val: string | boolean = q.kind === 'yesNo' ? i === 0 : c;
          return (
            <label key={`${c}-${i}`} {...part(el, 'choice', parts, CHOICE_ROW)}>
              <input type="radio" name={id} checked={value === val} disabled={disabled} onChange={() => onChange(val)} aria-describedby={described} className="size-4 shrink-0 accent-primary" />
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{c}</span>
            </label>
          );
        })}
      </div>
    );
  } else if (q.kind === 'choices') {
    const list = Array.isArray(value) ? (value as string[]) : [];
    control = (
      <div {...part(el, 'control', parts, 'grid gap-2')}>
        {choices.map((c, i) => (
          <label key={`${c}-${i}`} {...part(el, 'choice', parts, CHOICE_ROW)}>
            <input
              type="checkbox"
              checked={list.includes(c)}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked ? choices.filter((x) => x === c || list.includes(x)) : list.filter((x) => x !== c))}
              aria-describedby={described}
              className="size-4 shrink-0 rounded accent-primary"
            />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{c}</span>
          </label>
        ))}
      </div>
    );
  } else if (q.kind === 'rating') {
    const cur = typeof value === 'number' ? value : 0;
    control = (
      <div {...part(el, 'control', parts, 'flex flex-wrap items-center gap-1')} onMouseLeave={() => setHover(0)}>
        {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((s) => {
          const lit = (hover || cur) >= s;
          return (
            <label key={s} onMouseEnter={() => setHover(s)} {...part(el, 'choice', parts, 'relative inline-flex size-11 cursor-pointer items-center justify-center rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed')}>
              <input type="radio" name={id} checked={cur === s} disabled={disabled} onChange={() => onChange(s)} aria-describedby={described} className="peer sr-only" />
              <span className="sr-only">{tn('el.formRenderer.stars', s)}</span>
              <StarIcon aria-hidden className={cn('size-7 transition motion-reduce:transition-none', lit ? 'fill-primary text-primary' : 'text-muted-foreground/50')} />
            </label>
          );
        })}
        {cur ? <span className="ms-2 text-sm tabular-nums text-muted-foreground">{t('el.formRenderer.ratingOf', { n: cur, max: RATING_MAX })}</span> : null}
      </div>
    );
  } else if (q.kind === 'longText') {
    control = (
      <textarea
        id={id}
        rows={large ? 6 : 4}
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-required={q.required || undefined}
        aria-invalid={!!error || undefined}
        aria-describedby={described}
        placeholder={t('el.formRenderer.placeholder')}
        {...part(el, 'control', parts, cn(INPUT, 'min-h-24 resize-y py-2'))}
      />
    );
  } else {
    const type = q.kind === 'number' ? 'number' : q.kind === 'date' ? 'date' : 'text';
    control = (
      <input
        id={id}
        type={type}
        inputMode={q.kind === 'number' ? 'decimal' : undefined}
        value={value === undefined || value === null ? '' : String(value)}
        disabled={disabled}
        onChange={(e) => onChange(q.kind === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value)}
        aria-required={q.required || undefined}
        aria-invalid={!!error || undefined}
        aria-describedby={described}
        placeholder={q.kind === 'text' ? t('el.formRenderer.placeholder') : undefined}
        {...part(el, 'control', parts, cn(INPUT, large ? 'h-12 text-base' : 'h-10', q.kind !== 'text' && 'sm:max-w-xs'))}
      />
    );
  }

  const tail = (
    <>
      {error ? (
        <p id={errId} {...part(el, 'error', parts, 'flex items-center gap-1.5 text-sm font-medium text-danger')}>
          <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      {review && review.right !== undefined ? (
        <p {...part(el, 'review', parts, cn('flex flex-wrap items-center gap-1.5 text-sm font-medium', review.right ? 'text-success' : 'text-danger'))}>
          {review.right ? <CircleCheckIcon aria-hidden className="size-4" /> : <CircleXIcon aria-hidden className="size-4" />}
          {review.right ? t('el.formRenderer.right') : t('el.formRenderer.wrong')}
          {!review.right && review.correct ? <span className="font-normal text-foreground">{t('el.formRenderer.correctAnswer', { answer: review.correct })}</span> : null}
        </p>
      ) : null}
    </>
  );

  const body = group ? (
    <fieldset className="grid min-w-0 gap-3" aria-describedby={described} aria-invalid={!!error || undefined} aria-required={q.required || undefined}>
      <legend ref={headingRef as React.Ref<HTMLLegendElement>} tabIndex={-1} className="mb-1 outline-none">
        {heading}
      </legend>
      {help}
      {control}
      {tail}
    </fieldset>
  ) : (
    <div className="grid min-w-0 gap-3">
      <label ref={headingRef as React.Ref<HTMLLabelElement>} tabIndex={-1} htmlFor={id} className="outline-none">
        {heading}
      </label>
      {help}
      {control}
      {tail}
    </div>
  );

  return (
    <div data-q={q.id} {...part(el, 'question', parts, cn('min-w-0', numbered === 'badge' && 'grid grid-cols-[auto_minmax(0,1fr)] gap-4'), state)}>
      {numbered === 'badge' ? (
        <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold tabular-nums text-primary">
          {n}
        </span>
      ) : null}
      {body}
    </div>
  );
}

// ── poll results ────────────────────────────────────────────────────────────────────────────────────────────────

export interface PollState {
  /** the results are shown (before voting too, when `results: always`) */
  show: boolean;
  /** voting is over: only the results */
  closed: boolean;
  /** votes per option (its value as text) */
  counts: Record<string, number>;
  /** how many answered */
  total: number;
  loading: boolean;
  /** what this person chose (as text) */
  mine?: string[];
}

function pollOptions(q: Question): { value: string; label: string }[] {
  if (q.kind === 'yesNo')
    return [
      { value: 'true', label: t('el.formRenderer.yes') },
      { value: 'false', label: t('el.formRenderer.no') },
    ];
  return (q.choices ?? []).map((c) => ({ value: c, label: c }));
}

function PollBars({ q, poll, big, el, parts }: { q: Question; poll: PollState; big: boolean; el: string; parts?: Record<string, string> }) {
  const options = pollOptions(q);
  const sum = options.reduce((n, o) => n + (poll.counts[o.value] ?? 0), 0);
  const of = Math.max(poll.total, sum, 1);
  const top = Math.max(0, ...options.map((o) => poll.counts[o.value] ?? 0));
  return (
    <section aria-label={t('el.formRenderer.results')} aria-busy={poll.loading} {...part(el, 'results', parts, 'grid gap-3')}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground ds-label">{t('el.formRenderer.results')}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">{tn('el.formRenderer.votes', poll.total || sum)}</span>
      </div>
      {poll.loading && !sum ? (
        <div className="grid gap-2" aria-hidden>
          {options.map((o) => (
            <div key={o.value} className={cn('animate-pulse rounded-lg bg-muted motion-reduce:animate-none', big ? 'h-12' : 'h-7')} />
          ))}
        </div>
      ) : (
        <ul role="list" className={cn('grid', big ? 'gap-3' : 'gap-2.5')}>
          {options.map((o) => {
            const n = poll.counts[o.value] ?? 0;
            const share = n / of;
            const mine = poll.mine?.includes(o.value);
            const lead = n > 0 && n === top;
            const words = `${t('el.formRenderer.pollOption', { option: o.label, votes: tn('el.formRenderer.votes', n), percent: pct(share) })}${mine ? `, ${t('el.formRenderer.yourVote')}` : ''}`;
            return big ? (
              <li key={o.value} aria-label={words} {...part(el, 'bar', parts, 'relative overflow-hidden rounded-xl border border-border bg-background', mine ? 'mine' : lead ? 'lead' : undefined)}>
                <span aria-hidden className={cn('absolute inset-y-0 start-0 transition-[width] duration-500 motion-reduce:transition-none', lead ? 'bg-primary/25' : 'bg-muted')} style={{ width: `${share * 100}%` }} />
                <span aria-hidden className="relative flex min-h-12 items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1 font-medium text-foreground break-words [overflow-wrap:anywhere]">{o.label}</span>
                  {mine ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                      <CheckIcon className="size-3" />
                      {t('el.formRenderer.yourVote')}
                    </span>
                  ) : null}
                  <span className="text-lg font-semibold tabular-nums text-foreground">{pct(share)}</span>
                </span>
              </li>
            ) : (
              <li key={o.value} aria-label={words} {...part(el, 'bar', parts, 'grid gap-1', mine ? 'mine' : lead ? 'lead' : undefined)}>
                <span aria-hidden className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 text-foreground break-words [overflow-wrap:anywhere]">
                    {o.label}
                    {mine ? <CheckIcon className="ms-1.5 inline size-3.5 text-primary" /> : null}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{tn('el.formRenderer.votes', n)}</span>
                  <span className="w-10 text-end font-semibold tabular-nums text-foreground">{pct(share)}</span>
                </span>
                <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                  <span className={cn('block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none', mine || lead ? 'bg-primary' : 'bg-foreground/40')} style={{ width: `${share * 100}%` }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!poll.loading && !sum ? <p className="text-sm text-muted-foreground">{t('el.formRenderer.noVotes')}</p> : null}
    </section>
  );
}

// ── the form, without the API ───────────────────────────────────────────────────────────────────────────────────

export interface FormRendererViewProps {
  form: BuiltForm;
  variant?: RendererLook;
  mode?: RendererMode;
  /** its parts' `data-el` (the builder's preview names its own) */
  el?: string;
  parts?: Record<string, string>;
  className?: string;
  /** shown but not filled in */
  disabled?: boolean;
  /** the builder's preview: nothing is sent */
  preview?: boolean;
  submitLabel?: string;
  thanks?: string;
  /** after sending, a button fills it in again */
  again?: boolean;
  /** keeps the answers; resolves to the row the server made */
  onSubmit?: (answers: Answers) => Promise<ViewRow | void | null>;
  /** the row's field the server fills with the quiz's score */
  scoreField?: string;
  /** a poll's results */
  poll?: PollState;
  /** a line over the form (why it can't be sent) */
  notice?: string;
  /** called once the answers are in */
  onDone?: (answers: Answers, row: ViewRow | null) => void;
}

export function FormRendererView({ form, variant = 'stacked', mode = 'form', el = 'formRenderer', parts, className, disabled, preview, submitLabel, thanks, again, onSubmit, scoreField, poll, notice, onDone }: FormRendererViewProps) {
  const base = React.useId();
  const pollQ = mode === 'poll' ? form.questions.find((q) => q.kind === 'choice' || q.kind === 'yesNo' || q.kind === 'choices') : undefined;
  const shown = mode === 'poll' ? (pollQ ? [pollQ] : []) : form.questions;
  const [values, setValues] = React.useState<Answers>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [step, setStep] = React.useState(0);
  const [phase, setPhase] = React.useState<'fill' | 'sending' | 'done'>('fill');
  const [result, setResult] = React.useState<ViewRow | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const [say, setSay] = React.useState('');
  const rootRef = React.useRef<HTMLFormElement>(null);
  const headingRef = React.useRef<HTMLElement>(null);
  const doneRef = React.useRef<HTMLDivElement>(null);
  const moved = React.useRef(false);
  const at = Math.min(step, Math.max(0, shown.length - 1));
  const steps = variant === 'steps' && mode !== 'poll';
  // a poll is one question: the steps look draws it like the stacked one
  const shell: RendererLook = variant === 'steps' && !steps ? 'stacked' : variant;
  const big = variant === 'cards';
  const busy = phase === 'sending';
  const off = disabled || busy;

  React.useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    headingRef.current?.focus();
  }, [at]);
  React.useEffect(() => {
    if (phase === 'done') doneRef.current?.focus();
  }, [phase]);

  const set = (id: string, v: unknown) => {
    setValues((x) => ({ ...x, [id]: v }));
    setErrors((x) => {
      if (!x[id]) return x;
      const next = { ...x };
      delete next[id];
      return next;
    });
  };
  const problemOf = (q: Question): string | undefined => {
    const v = values[q.id];
    if (q.kind === 'number' && v !== undefined && !(typeof v === 'number' && Number.isFinite(v))) return t('el.formRenderer.numberBad');
    if ((q.required || mode === 'poll') && !answered(q, v)) return t('el.formRenderer.needed');
    return undefined;
  };
  const focusQuestion = (id: string) => {
    const box = rootRef.current?.querySelector<HTMLElement>(`[data-q="${CSS.escape(id)}"]`);
    box?.querySelector<HTMLElement>('input, textarea')?.focus();
  };
  const clean = (): Answers => {
    const out: Answers = {};
    for (const q of shown) {
      const v = values[q.id];
      if (!answered(q, v)) continue;
      out[q.id] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  };
  const next = () => {
    const q = shown[at];
    const why = q ? problemOf(q) : undefined;
    if (why && q) {
      setErrors((x) => ({ ...x, [q.id]: why }));
      setSay(why);
      focusQuestion(q.id);
      return;
    }
    moved.current = true;
    setStep(at + 1);
    setSay(t('el.formRenderer.stepOf', { n: at + 2, total: shown.length }));
  };
  const back = () => {
    moved.current = true;
    setStep(Math.max(0, at - 1));
    setSay(t('el.formRenderer.stepOf', { n: at, total: shown.length }));
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (off || phase === 'done') return;
    if (steps && at < shown.length - 1) return next();
    const found: Record<string, string> = {};
    for (const q of shown) {
      const why = problemOf(q);
      if (why) found[q.id] = why;
    }
    const wrong = Object.keys(found);
    if (wrong.length) {
      setErrors(found);
      setSay(tn('el.formRenderer.missing', wrong.length));
      if (steps) {
        moved.current = false;
        setStep(shown.findIndex((q) => q.id === wrong[0]));
      }
      requestAnimationFrame(() => focusQuestion(wrong[0]));
      return;
    }
    const answers = clean();
    setFailure(null);
    setPhase('sending');
    try {
      const row = preview || !onSubmit ? null : ((await onSubmit(answers)) ?? null);
      setResult(row);
      setPhase('done');
      setSay(mode === 'quiz' ? t('el.formRenderer.scoreHeading') : mode === 'poll' ? t('el.formRenderer.voted') : (thanks ?? t('el.formRenderer.thanks')));
      onDone?.(answers, row);
    } catch (err) {
      const why = errorMessage(err, t('el.formRenderer.failed'));
      setFailure(why);
      setSay(why);
      setPhase('fill');
    }
  };
  const reset = () => {
    setValues({});
    setErrors({});
    setStep(0);
    setResult(null);
    setFailure(null);
    setPhase('fill');
  };

  /** Enter moves on in the steps look (and never sends a long form by accident in the others). */
  const onKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'BUTTON' || target.tagName === 'A') return;
    const area = target.tagName === 'TEXTAREA';
    if (area && !(e.metaKey || e.ctrlKey)) return;
    if (target.tagName !== 'INPUT' && !area) return;
    e.preventDefault();
    if (steps || shown.length === 1) return void submit();
    // the next question, or the button that sends
    const boxes = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-q]') ?? [])];
    const i = boxes.findIndex((b) => b.contains(target));
    const after = boxes[i + 1]?.querySelector<HTMLElement>('input, textarea');
    if (after) after.focus();
    else rootRef.current?.querySelector<HTMLElement>('[data-part="submit"]')?.focus();
  };

  const title = form.title ? <h2 {...part(el, 'title', parts, cn('font-semibold text-foreground ds-display', big ? 'text-2xl' : 'text-xl'))}>{form.title}</h2> : null;
  const live = (
    <p className="sr-only" aria-live="polite">
      {say}
    </p>
  );
  const root = (state: string | undefined, cls: string, kids: React.ReactNode) => (
    <form ref={rootRef} noValidate onSubmit={submit} onKeyDown={onKeyDown} aria-label={form.title || t('el.formRenderer.label')} aria-busy={busy} data-variant={variant} {...part(el, 'root', parts, cn(cls, className), state)}>
      {kids}
      {live}
    </form>
  );
  const frame = shell === 'cards' ? 'grid gap-4 rounded-3xl bg-muted/50 p-3 sm:p-6' : shell === 'steps' ? 'flex min-h-80 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground' : 'grid gap-5 rounded-2xl border border-border bg-card p-[var(--ds-pad,1.25rem)] text-card-foreground sm:p-6';

  if (!shown.length) {
    return root(
      'empty',
      frame,
      <div className={cn('grid gap-2', shell === 'steps' && 'p-6')}>
        {title}
        <p {...part(el, 'empty', parts, 'flex items-center gap-2 text-sm text-muted-foreground')}>
          <CircleAlertIcon aria-hidden className="size-4" />
          {mode === 'poll' ? t('el.formRenderer.noPoll') : t('el.formRenderer.empty')}
        </p>
      </div>,
    );
  }

  const noticeLine = notice ? (
    <p role="note" {...part(el, 'notice', parts, 'flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning')}>
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {notice}
    </p>
  ) : null;
  const previewLine = preview ? <p {...part(el, 'notice', parts, 'rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground')}>{t('el.formRenderer.previewNote')}</p> : null;
  const failLine = failure ? (
    <p role="alert" {...part(el, 'status', parts, 'flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger')}>
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        {failure} {t('el.formRenderer.retryHint')}
      </span>
    </p>
  ) : null;
  const button = (kind: 'submit' | 'next', wide: boolean) => (
    <button
      type="submit"
      disabled={off}
      {...part(
        el,
        kind === 'next' ? 'next' : 'submit',
        parts,
        cn('ds-shape inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none transition hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 motion-reduce:transition-none', wide && 'w-full'),
      )}
    >
      {busy ? <Loader2Icon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : null}
      {busy ? t('el.formRenderer.sending') : kind === 'next' ? t('el.formRenderer.next') : (submitLabel ?? (mode === 'poll' ? t('el.formRenderer.vote') : preview ? t('el.formRenderer.check') : t('el.formRenderer.submit')))}
      {kind === 'next' && !busy ? <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" /> : null}
    </button>
  );

  // ── after sending ──
  const pollShow = mode === 'poll' && pollQ && poll && (poll.show || poll.closed || phase === 'done');
  const votedAlready = mode === 'poll' && !!poll?.mine?.length;
  if (phase === 'done' || (mode === 'poll' && (poll?.closed || votedAlready))) {
    let done: React.ReactNode;
    if (mode === 'poll' && pollQ) {
      const mineNow = phase === 'done' ? [values[pollQ.id]].flat().map(String) : poll?.mine;
      done = (
        <div className="grid gap-4">
          <p {...part(el, 'label', parts, cn('font-medium text-foreground', big ? 'text-xl' : 'text-base'))}>{pollQ.label}</p>
          {poll ? <PollBars q={pollQ} poll={{ ...poll, mine: mineNow }} big={big} el={el} parts={parts} /> : null}
          {poll?.closed ? <p className="text-sm text-muted-foreground">{t('el.formRenderer.closed')}</p> : null}
          {preview ? null : <p className="sr-only">{t('el.formRenderer.liveNote')}</p>}
        </div>
      );
    } else if (mode === 'quiz') {
      const g = grade(form, values);
      const raw = scoreField ? result?.[scoreField] : undefined;
      const server = raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : undefined;
      const score = server ?? g.score;
      const local = server === undefined;
      done = (
        <div className="grid gap-5">
          <div {...part(el, 'score', parts, cn('flex flex-wrap items-center gap-4 rounded-2xl p-4', big ? 'bg-card shadow-sm' : 'bg-muted/60'), local ? 'preview' : 'final')}>
            <span aria-hidden className="inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <TrophyIcon className="size-6" />
            </span>
            <div className="grid min-w-0 flex-1 gap-1">
              <h3 className="text-sm font-medium text-muted-foreground ds-label">{t('el.formRenderer.scoreHeading')}</h3>
              <p className="text-2xl font-semibold tabular-nums text-foreground ds-display">{g.max ? t('el.formRenderer.score', { score, total: g.max }) : t('el.formRenderer.scoreOnly', { score })}</p>
              {local && g.known ? <p className="text-xs text-muted-foreground">{t('el.formRenderer.localScore')}</p> : null}
            </div>
            {g.max ? <span className="text-3xl font-semibold tabular-nums text-foreground">{pct(Math.min(1, score / g.max))}</span> : null}
          </div>
          {g.known ? (
            <ol role="list" className={cn('grid', big ? 'gap-3' : 'divide-y divide-border')}>
              {form.questions.map((q, i) => {
                const marked = hasAnswer(q);
                const right = marked ? g.right[q.id] : undefined;
                return (
                  <li key={q.id} {...part(el, 'review', parts, cn('grid gap-1.5', big ? 'rounded-xl border border-border bg-card p-4' : 'py-3'), right === undefined ? undefined : right ? 'right' : 'wrong')}>
                    <span className="flex items-start gap-2">
                      {right === undefined ? null : right ? <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleXIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />}
                      <span className="min-w-0 flex-1 font-medium text-foreground break-words [overflow-wrap:anywhere]">
                        <span className="sr-only">{right === undefined ? '' : right ? `${t('el.formRenderer.right')}: ` : `${t('el.formRenderer.wrong')}: `}</span>
                        {t('el.formRenderer.number', { n: i + 1 })} {q.label}
                      </span>
                      {marked ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('el.formRenderer.earned', { got: right ? (q.points ?? 1) : 0, max: q.points ?? 1 })}</span> : null}
                    </span>
                    <span className="ps-6 text-sm text-muted-foreground">{t('el.formRenderer.yourAnswer', { answer: answerText(q, values[q.id]) })}</span>
                    {marked && !right ? <span className="ps-6 text-sm text-foreground">{t('el.formRenderer.correctAnswer', { answer: answerText(q, q.answer) })}</span> : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </div>
      );
    } else {
      done = (
        <div {...part(el, 'thanks', parts, cn('grid justify-items-center gap-3 py-6 text-center', big && 'rounded-2xl bg-card p-8 shadow-sm'))}>
          <span aria-hidden className="inline-flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
            <CircleCheckIcon className="size-6" />
          </span>
          <h3 className="text-lg font-semibold text-foreground">{thanks ?? t('el.formRenderer.thanks')}</h3>
          <p className="max-w-prose text-sm text-muted-foreground">{preview ? t('el.formRenderer.previewDone') : t('el.formRenderer.thanksBody')}</p>
        </div>
      );
    }
    return root(
      mode === 'poll' && phase !== 'done' ? (poll?.closed ? 'closed' : 'voted') : 'done',
      frame,
      <div ref={doneRef} tabIndex={-1} className={cn('grid gap-4 outline-none', shell === 'steps' && 'p-5 sm:p-8')}>
        {title}
        {done}
        {(again || preview) && phase === 'done' && mode !== 'poll' ? (
          <div className="flex justify-center">
            <button type="button" onClick={reset} {...part(el, 'back', parts, 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
              <RotateCcwIcon aria-hidden className="size-4" />
              {preview ? t('el.formRenderer.startOver') : t('el.formRenderer.again')}
            </button>
          </div>
        ) : null}
      </div>,
    );
  }

  const field = (q: Question, i: number, extra: Partial<FieldProps> = {}) => (
    <QuestionField key={q.id} q={q} n={i + 1} value={values[q.id]} onChange={(v) => set(q.id, v)} base={base} el={el} parts={parts} error={errors[q.id]} disabled={off} points={mode === 'quiz' && (hasAnswer(q) || q.points !== undefined)} {...extra} />
  );

  // ── one question a screen ──
  if (steps) {
    const q = shown[at];
    const last = at === shown.length - 1;
    const done = shown.filter((x) => answered(x, values[x.id])).length;
    return root(
      busy ? 'sending' : 'step',
      frame,
      <>
        <div className="grid gap-3 border-b border-border px-5 pb-4 pt-5 sm:px-8">
          {title}
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">{t('el.formRenderer.stepOf', { n: at + 1, total: shown.length })}</span>
            <span className="tabular-nums">{tn('el.formRenderer.answeredCount', done)}</span>
          </div>
          <div
            role="progressbar"
            aria-label={t('el.formRenderer.progress')}
            aria-valuemin={0}
            aria-valuemax={shown.length}
            aria-valuenow={at + 1}
            aria-valuetext={t('el.formRenderer.stepOf', { n: at + 1, total: shown.length })}
            {...part(el, 'progress', parts, 'h-1.5 overflow-hidden rounded-full bg-muted')}
          >
            <span className="block h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((at + 1) / shown.length) * 100}%` }} />
          </div>
        </div>
        <div className="grid flex-1 content-start gap-4 px-5 py-6 sm:px-8 sm:py-8">
          {noticeLine}
          {previewLine}
          {field(q, at, { large: true, numbered: 'none', headingRef })}
          {failLine}
          <p className="text-xs text-muted-foreground">{q.kind === 'longText' ? t('el.formRenderer.keysLong') : t('el.formRenderer.keys')}</p>
        </div>
        <div {...part(el, 'footer', parts, 'flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-5 py-3 sm:px-8')}>
          <button
            type="button"
            onClick={back}
            disabled={at === 0 || busy}
            {...part(el, 'back', parts, 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:invisible')}
          >
            <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
            {t('el.formRenderer.back')}
          </button>
          {button(last ? 'submit' : 'next', false)}
        </div>
      </>,
    );
  }

  // ── every question at once ──
  const pollAbove = pollShow && pollQ && poll ? <PollBars q={pollQ} poll={poll} big={big} el={el} parts={parts} /> : null;
  if (variant === 'cards') {
    return root(
      busy ? 'sending' : 'fill',
      frame,
      <>
        {title ? <div className="px-2 pt-2">{title}</div> : null}
        {noticeLine}
        {previewLine}
        {pollAbove ? <div className="rounded-2xl bg-card p-5 shadow-sm">{pollAbove}</div> : null}
        {/* cards side by side on a wide screen; a long answer or a poll takes the whole row */}
        <ol role="list" className="grid gap-4 md:grid-cols-2">
          {shown.map((q, i) => (
            <li key={q.id} className={cn('rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6', (q.kind === 'longText' || mode === 'poll' || shown.length === 1) && 'md:col-span-2')}>
              {field(q, i, { numbered: shown.length > 1 ? 'badge' : 'none', large: mode === 'poll' })}
            </li>
          ))}
        </ol>
        {failLine}
        <div {...part(el, 'footer', parts, 'grid')}>{button('submit', true)}</div>
      </>,
    );
  }
  return root(
    busy ? 'sending' : 'fill',
    frame,
    <>
      {title}
      {noticeLine}
      {previewLine}
      {pollAbove}
      <ol role="list" className="grid divide-y divide-border">
        {shown.map((q, i) => (
          <li key={q.id} className="py-5 first:pt-0 last:pb-0">
            {field(q, i, { numbered: shown.length > 1 ? 'inline' : 'none' })}
          </li>
        ))}
      </ol>
      {failLine}
      <div {...part(el, 'footer', parts, 'flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4')}>{button('submit', false)}</div>
    </>,
  );
}

// ── the element ─────────────────────────────────────────────────────────────────────────────────────────────────

export function ElFormRenderer({
  v,
  form,
  create,
  answers = 'answers',
  link,
  record,
  score,
  choice,
  mode = 'form',
  results = 'afterVote',
  submit: submitLabel,
  thanks,
  again,
  variant = 'stacked',
  studio,
  parts,
  className,
}: ElBase & {
  form?: unknown;
  create?: string;
  answers?: string;
  link?: string;
  record?: ViewRow | null;
  score?: string;
  choice?: string;
  mode?: RendererMode;
  results?: 'always' | 'afterVote' | 'closed';
  submit?: string;
  thanks?: string;
  again?: boolean;
}) {
  const qc = useQueryClient();
  const built = React.useMemo(() => asForm(form ?? record?.form), [form, record?.form]);
  const spec = create ? SPEC.entities[create] : undefined;
  const linkField = link ? spec?.fields[link] : undefined;
  const fk = linkField ? (linkField.fk ?? `${link}Id`) : undefined;
  const why = !create
    ? t('el.formRenderer.whyNoCreate')
    : !spec
      ? t('el.formRenderer.whyEntity', { name: create })
      : !spec.fields[answers]
        ? t('el.formRenderer.whyField', { entity: spec.label, name: answers })
        : link && !linkField
          ? t('el.formRenderer.whyField', { entity: spec.label, name: link })
          : score && !spec.fields[score]
            ? t('el.formRenderer.whyField', { entity: spec.label, name: score })
            : null;

  // the person's own vote, remembered so a poll shows them their results when they come back
  const [remembered, remember] = useRemembered(`poll:${create ?? ''}:${String(record?.id ?? '')}`, !!v.user);
  const [justVoted, setJustVoted] = React.useState<string[] | null>(null);
  const mine = justVoted ?? (Array.isArray(remembered) ? remembered.map(String) : undefined);
  const pollQ = mode === 'poll' ? built?.questions.find((q) => q.kind === 'choice' || q.kind === 'yesNo' || q.kind === 'choices') : undefined;
  const showResults = mode === 'poll' && (results === 'always' || results === 'closed' || !!mine?.length);
  const wantCounts = showResults && !!spec && !why && (!link || !!record?.id);
  const agg = useQuery({
    queryKey: ['view-agg', create ?? '', String(record?.id ?? ''), choice ?? ''],
    queryFn: () => api.aggregate(create!, { by: choice, ...(fk && record?.id ? { [fk]: record.id } : {}) }),
    enabled: wantCounts && !!choice,
    refetchInterval: pollEvery(5),
    retry: false,
  });
  const rows = useViewList(wantCounts && !choice ? { entity: create!, ...(link && record ? { where: { [link]: record } } : {}), limit: 500, live: 5 } : null);
  const counts = React.useMemo(() => {
    const out: Record<string, number> = {};
    let total = 0;
    if (choice && agg.data) {
      for (const g of agg.data.groups) {
        if (g.key === null || g.key === undefined) continue;
        out[String(g.key)] = (out[String(g.key)] ?? 0) + g.count;
        total += g.count;
      }
    } else if (pollQ) {
      for (const r of rows.rows) {
        const a = parsed(r[answers])[pollQ.id];
        if (a === undefined || a === null || a === '') continue;
        total += 1;
        for (const x of [a].flat()) out[String(x)] = (out[String(x)] ?? 0) + 1;
      }
    }
    return { out, total };
  }, [choice, agg.data, rows.rows, pollQ, answers]);

  if (!built) {
    if (v.loading || form === undefined)
      return (
        <div aria-busy data-variant={variant} {...part('formRenderer', 'root', parts, cn('grid gap-4 rounded-2xl border border-border bg-card p-6', className), 'loading')} data-studio={studio}>
          <span className="sr-only">{t('el.formRenderer.loading')}</span>
          <div aria-hidden className="h-6 w-1/2 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          {[0, 1, 2].map((i) => (
            <div key={i} aria-hidden className="h-16 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          ))}
        </div>
      );
    return <FormRendererView form={{ questions: [] }} variant={variant as RendererLook} mode={mode} parts={parts} className={className} />;
  }

  const onSubmit = async (data: Answers) => {
    if (why || !create) throw new Error(why ?? t('el.formRenderer.failed'));
    const row = await api.create(create, { [answers]: data, ...(fk && record?.id ? { [fk]: record.id } : {}) });
    await qc.invalidateQueries({ queryKey: ['view', create] });
    await qc.invalidateQueries({ queryKey: ['view-agg', create] });
    return row as ViewRow;
  };
  const onDone = (data: Answers) => {
    if (mode !== 'poll' || !pollQ) return;
    const picked = [data[pollQ.id]].flat().map(String);
    setJustVoted(picked);
    void remember(picked);
  };
  const poll: PollState | undefined =
    mode === 'poll'
      ? { show: showResults, closed: results === 'closed', counts: counts.out, total: counts.total, loading: choice ? agg.isLoading : rows.loading, mine }
      : undefined;

  return (
    <FormRendererView
      form={built}
      variant={(['stacked', 'steps', 'cards'] as string[]).includes(variant ?? '') ? (variant as RendererLook) : 'stacked'}
      mode={mode}
      parts={parts}
      className={className}
      disabled={!!why}
      notice={why ? t('el.formRenderer.notSetUp', { why }) : undefined}
      submitLabel={submitLabel}
      thanks={thanks}
      again={again}
      scoreField={score}
      poll={poll}
      onSubmit={onSubmit}
      onDone={onDone}
    />
  );
}
