'use client';

/**
 * Kit elements `status` and `emptyState`. A status is a workflow state in the app's words (staff's, or the
 * customer's) with its tone and icon from frontend.labels.states — a pill, a dot or plain text. An empty state is the
 * "nothing here yet" of a list: an icon, a heading, a line and a way forward.
 */
import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { part, type ElBase, type IconComp } from './el-kit';
import { stateLabel, TONE_CLASS } from './format';
import type { Tone } from './types';

const DOT: Record<string, string> = {
  neutral: 'bg-foreground/60',
  muted: 'bg-muted-foreground',
  primary: 'bg-primary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
};

const SIZE: Record<string, string> = { sm: 'text-xs', md: 'text-sm', lg: 'text-base' };

export function ElStatus({
  value,
  workflow,
  audience = 'staff',
  size = 'sm',
  variant = 'pill',
  studio,
  parts,
  className,
}: ElBase & { value: unknown; workflow?: string; audience?: 'staff' | 'customer'; size?: string }) {
  if (value === null || value === undefined || value === '') return null;
  const l = stateLabel(workflow, String(value), audience);
  const tone: Tone = l.tone ?? 'neutral';
  const Icon = l.icon ? ICONS[l.icon] : undefined;
  const text = SIZE[size] ?? SIZE.sm;
  if (variant === 'text') {
    return <span {...part('status', 'root', parts, cn('font-medium', text, className), tone)} data-studio={studio}>{l.text}</span>;
  }
  if (variant === 'dot') {
    return (
      <span {...part('status', 'root', parts, cn('inline-flex items-center gap-2 font-medium text-foreground', text, className), tone)} data-studio={studio}>
        <span aria-hidden {...part('status', 'dot', parts, cn('size-2 shrink-0 rounded-full', DOT[tone] ?? DOT.neutral))} />
        <span {...part('status', 'text', parts)}>{l.text}</span>
      </span>
    );
  }
  return (
    <span
      {...part(
        'status',
        'root',
        parts,
        cn('ds-pill inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-medium', TONE_CLASS[tone] ?? TONE_CLASS.neutral, text, className),
        tone,
      )}
      data-studio={studio}
    >
      {Icon ? (
        <span {...part('status', 'icon', parts)}>
          <Icon aria-hidden className="size-3.5" />
        </span>
      ) : null}
      <span {...part('status', 'text', parts)}>{l.text}</span>
    </span>
  );
}

export function ElEmptyState({
  title,
  text,
  icon: Icon,
  action,
  variant = 'dashed',
  studio,
  parts,
  className,
}: ElBase & { title: string; text?: string; icon?: IconComp; action?: { label: string; to: string } }) {
  return (
    <div
      role="status"
      {...part(
        'emptyState',
        'root',
        parts,
        cn(
          'grid justify-items-center gap-2 px-6 py-12 text-center',
          variant === 'dashed' && 'rounded-2xl border border-dashed border-border',
          variant === 'card' && 'rounded-2xl border border-border bg-card shadow-xs',
          className,
        ),
      )}
      data-studio={studio}
    >
      {Icon ? (
        <span {...part('emptyState', 'icon', parts, 'mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground')}>
          <Icon aria-hidden className="size-6" />
        </span>
      ) : null}
      <p {...part('emptyState', 'title', parts, 'text-lg font-semibold text-foreground')}>{title}</p>
      {text ? <p {...part('emptyState', 'text', parts, 'max-w-sm text-pretty text-sm text-muted-foreground')}>{text}</p> : null}
      {action ? (
        <Link
          href={action.to}
          data-slot="button"
          {...part(
            'emptyState',
            'action',
            parts,
            'ds-shape mt-4 inline-flex h-11 items-center rounded-lg border border-foreground px-5 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
