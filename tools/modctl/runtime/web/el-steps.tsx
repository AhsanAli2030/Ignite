'use client';

/** Kit element `steps`: where a visitor is in a wizard — numbered, dots, a progress bar or a vertical list. */
import * as React from 'react';
import { CheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { numOf, part, type ElBase } from './el-kit';
import { useRemembered } from './remember';
import { t } from './text';

interface WizardLike {
  step: number;
  /** where the current step is among the steps taken (a wizard with branches); `step` otherwise */
  position?: number;
  count: number;
  steps: { id: string; title: string; index: number; state: 'done' | 'current' | 'todo' }[];
  back(): void;
}

interface ChecklistItem {
  label: string;
  /** done when this is true (or a count above 0, a non-empty text) */
  done?: unknown;
  /** where to go to do it */
  to?: string;
  hint?: string;
}

const isDone = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === 'number' ? v > 0 : !!v);

/** `checklist`: what is left to set up (onboarding, a lesson): each item done from the data, a link to do it, put away when all are done. */
function Checklist({ v, id, title, items, studio, parts, className }: ElBase & { id?: string; title?: string; items: ChecklistItem[] }) {
  const [put, remember] = useRemembered(`checklist:${id ?? 'steps'}`, !!v.user);
  const done = items.filter((x) => isDone(x.done)).length;
  const all = done === items.length && items.length > 0;
  if (put === 'away' && all) return null;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  return (
    <section aria-label={title ?? t('el.steps.checklist')} data-variant="checklist" {...part('steps', 'root', parts, cn('grid gap-4 rounded-2xl border border-border bg-card p-5', className))} data-studio={studio}>
      <div className="grid gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{title ?? t('el.steps.checklist')}</h2>
          <span className="text-xs tabular-nums text-muted-foreground">{t('el.steps.doneOf', { done: String(done), count: String(items.length) })}</span>
        </div>
        <div role="progressbar" aria-label={title ?? t('el.steps.checklist')} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done} {...part('steps', 'bar', parts, 'h-1.5 overflow-hidden rounded-full bg-muted')}>
          <span className="block h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="grid gap-1">
        {items.map((x, i) => {
          const ok = isDone(x.done);
          const body = (
            <>
              <span aria-hidden {...part('steps', 'marker', parts, cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border', ok ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong'))}>
                {ok ? <CheckIcon className="size-3" /> : null}
              </span>
              <span className="grid min-w-0 gap-0.5">
                <span {...part('steps', 'label', parts, cn('text-sm', ok ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'font-medium text-foreground'))}>
                  {x.label}
                  <span className="sr-only">{ok ? ` (${t('el.steps.isDone')})` : ''}</span>
                </span>
                {x.hint && !ok && <span className="text-xs text-muted-foreground">{x.hint}</span>}
              </span>
            </>
          );
          return (
            <li key={`${x.label}-${i}`} {...part('steps', 'step', parts, '', ok ? 'done' : 'todo')}>
              {x.to && !ok ? (
                <Link href={x.to} className="flex items-start gap-3 rounded-lg px-2 py-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                  {body}
                </Link>
              ) : (
                <div className="flex items-start gap-3 px-2 py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {all && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-primary-soft px-3 py-2 text-sm">
          <span className="font-medium text-foreground">{t('el.steps.allDone')}</span>
          <button type="button" onClick={() => void remember('away')} className="h-8 rounded-md px-2 text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.steps.putAway')}
          </button>
        </div>
      )}
    </section>
  );
}

export function ElSteps({
  v,
  wizard,
  items,
  current,
  clickable,
  variant = 'numbered',
  id,
  title,
  studio,
  parts,
  className,
}: ElBase & { wizard?: WizardLike; items?: ChecklistItem[]; current?: unknown; clickable?: boolean; id?: string; title?: string }) {
  if (variant === 'checklist') return <Checklist v={v} id={id} title={title} items={items ?? []} studio={studio} parts={parts} className={className} />;
  return <StepsTrack wizard={wizard} items={items} current={current} clickable={clickable} variant={variant} studio={studio} parts={parts} className={className} />;
}

function StepsTrack({
  wizard,
  items,
  current,
  clickable,
  variant = 'numbered',
  studio,
  parts,
  className,
}: { wizard?: WizardLike; items?: { label: string }[]; current?: unknown; clickable?: boolean; variant?: string; studio?: string; parts?: Record<string, string>; className?: string }) {
  const at = wizard ? (wizard.position ?? wizard.step) : Math.max(1, numOf(current, 1));
  const steps = wizard
    ? wizard.steps.map((s) => ({ key: s.id, label: s.title, state: s.state }))
    : (items ?? []).map((s, i) => ({ key: String(i), label: s.label, state: (i + 1 < at ? 'done' : i + 1 === at ? 'current' : 'todo') as 'done' | 'current' | 'todo' }));
  const count = steps.length;
  const progress = t('el.steps.progress', { step: String(at), count: String(count) });
  // going back to a done step: step back one at a time (the wizard keeps its values)
  const goTo = (target: number) => {
    if (!wizard || !clickable) return;
    for (let i = wizard.position ?? wizard.step; i > target; i--) wizard.back();
  };
  if (variant === 'bar') {
    const label = steps[at - 1]?.label;
    return (
      <div data-variant={variant} {...part('steps', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span {...part('steps', 'label', parts, 'font-medium text-foreground')}>{label}</span>
          <span className="text-muted-foreground tabular-nums">{progress}</span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={at}
          aria-label={label ?? progress}
          aria-valuetext={`${progress}: ${label ?? ''}`}
          {...part('steps', 'bar', parts, 'h-1.5 overflow-hidden rounded-full bg-muted')}
        >
          <span className="block h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${(at / Math.max(count, 1)) * 100}%` }} />
        </div>
      </div>
    );
  }
  if (variant === 'dots') {
    return (
      <ol aria-label={progress} data-variant={variant} {...part('steps', 'root', parts, cn('flex items-center gap-2', className))} data-studio={studio}>
        {steps.map((s) => (
          <li key={s.key} aria-current={s.state === 'current' ? 'step' : undefined} {...part('steps', 'step', parts, '', s.state)}>
            <span className="sr-only">{s.label}</span>
            <span
              aria-hidden
              {...part(
                'steps',
                'marker',
                parts,
                cn('block h-2 rounded-full transition-all duration-300', s.state === 'current' ? 'w-6 bg-primary' : s.state === 'done' ? 'w-2 bg-primary/60' : 'w-2 bg-border-strong'),
              )}
            />
          </li>
        ))}
      </ol>
    );
  }
  const vertical = variant === 'vertical';
  return (
    <ol aria-label={progress} data-variant={variant} {...part('steps', 'root', parts, cn(vertical ? 'grid gap-0' : 'flex items-center gap-2 sm:gap-3', className))} data-studio={studio}>
      {steps.map((s, i) => {
        const done = s.state === 'done';
        const cur = s.state === 'current';
        const canGo = !!wizard && clickable && done;
        const marker = (
          <span
            aria-hidden
            {...part(
              'steps',
              'marker',
              parts,
              cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors',
                done ? 'border-primary bg-primary text-primary-foreground' : cur ? 'border-primary text-primary ring-4 ring-primary/15' : 'border-border text-muted-foreground',
              ),
            )}
          >
            {done ? <CheckIcon className="size-4" /> : i + 1}
          </span>
        );
        const label = (
          <span {...part('steps', 'label', parts, cn('text-sm', cur ? 'font-semibold text-foreground' : done ? 'text-foreground' : 'text-muted-foreground', !vertical && 'hidden sm:inline'))}>
            {s.label}
          </span>
        );
        return (
          <li key={s.key} aria-current={cur ? 'step' : undefined} {...part('steps', 'step', parts, cn(vertical ? 'relative flex gap-3 pb-6 last:pb-0' : 'flex items-center gap-2 sm:gap-3'), s.state)}>
            {canGo ? (
              <button type="button" onClick={() => goTo(i + 1)} className="flex items-center gap-2 rounded-full ds-shape outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-3">
                {marker}
                {label}
              </button>
            ) : (
              <span className="flex items-center gap-2 sm:gap-3">
                {marker}
                {label}
              </span>
            )}
            {i < steps.length - 1 ? (
              <span
                aria-hidden
                {...part(
                  'steps',
                  'connector',
                  parts,
                  cn(vertical ? 'absolute start-4 top-9 -bottom-1 w-px -translate-x-1/2' : 'h-px w-6 sm:w-10', done ? 'bg-primary' : 'bg-border'),
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
