'use client';

/** Kit element `steps`: where a visitor is in a wizard — numbered, dots, a progress bar or a vertical list. */
import * as React from 'react';
import { CheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { numOf, part, type ElBase } from './el-kit';
import { t } from './text';

interface WizardLike {
  step: number;
  count: number;
  steps: { id: string; title: string; index: number; state: 'done' | 'current' | 'todo' }[];
  back(): void;
}

export function ElSteps({
  wizard,
  items,
  current,
  clickable,
  variant = 'numbered',
  parts,
  className,
}: ElBase & { wizard?: WizardLike; items?: { label: string }[]; current?: unknown; clickable?: boolean }) {
  const at = wizard ? wizard.step : Math.max(1, numOf(current, 1));
  const steps = wizard
    ? wizard.steps.map((s) => ({ key: s.id, label: s.title, state: s.state }))
    : (items ?? []).map((s, i) => ({ key: String(i), label: s.label, state: (i + 1 < at ? 'done' : i + 1 === at ? 'current' : 'todo') as 'done' | 'current' | 'todo' }));
  const count = steps.length;
  const progress = t('el.steps.progress', { step: String(at), count: String(count) });
  // going back to a done step: step back one at a time (the wizard keeps its values)
  const goTo = (target: number) => {
    if (!wizard || !clickable) return;
    for (let i = wizard.step; i > target; i--) wizard.back();
  };
  if (variant === 'bar') {
    const label = steps[at - 1]?.label;
    return (
      <div data-variant={variant} {...part('steps', 'root', parts, cn('grid gap-2', className))}>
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
      <ol aria-label={progress} data-variant={variant} {...part('steps', 'root', parts, cn('flex items-center gap-2', className))}>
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
    <ol aria-label={progress} data-variant={variant} {...part('steps', 'root', parts, cn(vertical ? 'grid gap-0' : 'flex items-center gap-2 sm:gap-3', className))}>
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
