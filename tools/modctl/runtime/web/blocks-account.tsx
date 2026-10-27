'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { api } from './api';
import type { BlockProps } from './blocks-data';
import { formatDateTime, interpolate, recordLabel, stateLabel, TONE_CHIP } from './format';
import { entity as entityOf, pathFor, recordEntity, SPEC } from './spec';
import { Avatar, Icon, Panel, Spinner } from './ui';
import { t } from './text';

/** Greeting header: cover band, initials avatar, heading/text and live counts of the visitor's own rows. */
export function WelcomeBlock({ block, ctx }: BlockProps) {
  const user = useAuthStore((s) => s.user);
  const rec = block.record ? ctx.records[block.record] : undefined;
  const e = block.record ? recordEntity(ctx, block.record) : undefined;
  const name = (rec && e ? recordLabel(rec, e.labelFields) : '') || user?.fullName || user?.email || '';
  const heading = interpolate(block.heading, { page: ctx.records, params: ctx.params, query: ctx.query });
  const stats = (block.stats as { label: string; icon?: string; entity: string; filter?: { state?: string[] }; link?: string }[] | undefined) ?? [];
  const counts = useQueries({
    queries: stats.map((s) => ({
      queryKey: ['list', s.entity, 'welcome-count', s.filter?.state],
      queryFn: () => api.list(s.entity, { ...(s.filter?.state?.length ? { state: s.filter.state.join(',') } : {}), limit: 1 }),
    })),
  });
  return (
    <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="relative h-24 overflow-hidden bg-gradient-to-r from-primary via-primary/85 to-primary/60 sm:h-28">
        <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/15 blur-2xl" aria-hidden />
        <div className="absolute bottom-0 left-1/3 h-24 w-24 rounded-full bg-white/10 blur-xl" aria-hidden />
      </div>
      {/* Positioned, so the avatar overlapping the band paints above it; the text starts below the band. */}
      <div className="relative px-6 pb-6 sm:px-8">
        <div className="flex items-start gap-4">
          {/* An opaque disc behind the avatar's soft tint, so the band doesn't show through. */}
          <span className="-mt-10 shrink-0 rounded-full bg-card ring-4 ring-card">
            <Avatar name={name || '?'} size="xl" />
          </span>
          <div className="min-w-0 pt-3">
            <h1 className="ds-display text-xl font-semibold leading-tight tracking-tight sm:text-2xl">{heading}</h1>
            {block.text && <p className="mt-0.5 text-sm text-muted-foreground">{interpolate(block.text, { page: ctx.records })}</p>}
          </div>
        </div>
        {stats.length > 0 && (
          <dl className={cn('mt-6 grid gap-3', stats.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
            {stats.map((s, i) => {
              const n = counts[i]?.data?.total;
              const inner = (
                <>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Icon name={s.icon ?? SPEC.labels.entities[s.entity]?.icon} fallback={undefined} className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <dd className="text-xl font-semibold tabular-nums">{n === undefined ? '–' : n}</dd>
                    <dt className="truncate text-[13px] text-muted-foreground">{s.label}</dt>
                  </span>
                  {s.link && <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />}
                </>
              );
              const cls = 'group flex items-center gap-3 rounded-2xl border border-border/70 bg-background/60 p-4';
              return s.link ? (
                <Link key={s.label} href={pathFor(s.link)} className={cn(cls, 'transition-colors hover:border-primary/30 hover:bg-primary-soft/30')}>
                  {inner}
                </Link>
              ) : (
                <div key={s.label} className={cls}>
                  {inner}
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </section>
  );
}

type Step = { state: string; status: 'done' | 'current' | 'todo' | 'skipped' | 'flag'; at?: string };

/**
 * Tracker for one record's workflow: the manifest's happy `path` as steps, each with the time it was
 * first reached (from history). A state off the path (cancelled, returned, …) is a flagged last step.
 */
export function ProgressBlock({ block, ctx }: BlockProps) {
  const e = recordEntity(ctx, block.record);
  const row = ctx.records[block.record];
  const wf = SPEC.workflows[block.workflow];
  const hist = useQuery({ queryKey: ['history', e?.name, row?.id], queryFn: () => api.history(e!.name, row.id), enabled: !!e && !!row });
  if (!e || !row || !wf) return null;
  const path: string[] = block.path;
  const reached = new Map<string, string>();
  for (const ev of hist.data ?? []) if (!reached.has(ev.to)) reached.set(ev.to, ev.createdAt);
  const current: string = row.state;
  const offPath = !path.includes(current);
  const lastIdx = offPath ? Math.max(-1, ...path.map((s, i) => (reached.has(s) ? i : -1))) : path.indexOf(current);
  const isFinal = wf.final.includes(current);
  const closed = offPath && isFinal; // ended off the path (cancelled, expired, …): what's left never happens
  const steps: Step[] = path.map((s, i) => ({
    state: s,
    status: i < lastIdx || (i === lastIdx && (offPath || isFinal)) ? 'done' : i === lastIdx ? 'current' : closed ? 'skipped' : 'todo',
    at: reached.get(s),
  }));
  if (offPath) steps.push({ state: current, status: 'flag', at: reached.get(current) });
  const audience = ctx.audience;
  return (
    <Panel title={block.title ?? t('progress.title', { entity: entityOf(e.name).label })} description={block.description}>
      {hist.isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : (
        <ol className="grid gap-5 md:flex md:items-start md:gap-0">
          {steps.map((s, i) => {
            const l = stateLabel(wf.name, s.state, audience);
            const last = i === steps.length - 1;
            return (
              <li key={s.state} className="relative flex gap-3 md:flex-1 md:flex-col md:items-center md:gap-2 md:text-center">
                {!last && (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute left-[17px] top-9 h-[calc(100%-12px)] w-0.5 md:left-[calc(50%+22px)] md:top-[17px] md:h-0.5 md:w-[calc(100%-44px)]',
                      s.status === 'done' && !['todo', 'skipped'].includes(steps[i + 1].status) ? 'bg-primary' : 'bg-border',
                    )}
                  />
                )}
                <span
                  className={cn(
                    'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-card',
                    s.status === 'done' && 'bg-primary text-primary-foreground',
                    s.status === 'current' && 'bg-primary-soft text-primary ring-primary/20',
                    s.status === 'todo' && 'border border-border bg-card text-muted-foreground',
                    s.status === 'skipped' && 'border border-dashed border-border bg-card text-muted-foreground/50',
                    s.status === 'flag' && TONE_CHIP[l.tone],
                  )}
                >
                  {s.status === 'done' ? <Check className="h-4 w-4" /> : <Icon name={l.icon} fallback={undefined} className="h-4 w-4" />}
                  {s.status === 'current' && <span className="absolute inset-0 animate-ping rounded-full bg-primary/20 motion-reduce:animate-none" aria-hidden />}
                </span>
                <span className="min-w-0 md:px-2">
                  <span className={cn('block text-sm font-medium', s.status === 'todo' && 'text-muted-foreground', s.status === 'skipped' && 'text-muted-foreground/60')}>
                    {l.text}
                  </span>
                  <span className="block text-xs text-muted-foreground">{s.at ? formatDateTime(s.at) : s.status === 'current' ? t('progress.current') : s.status === 'todo' ? t('progress.pending') : ''}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
