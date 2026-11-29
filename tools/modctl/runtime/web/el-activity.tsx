'use client';

/**
 * Kit element `activityLog` (P3): everything that happened to a record, newest first: each change with what it changed
 * (field by field, before → after, only the fields the reader may see), each workflow move with its note, and each
 * comment (when the entity has them). Who did it and when; a change the app made by itself says so. `feed` is a
 * timeline on a spine; `table` is rows of when, who, what; `compact` is one line each, for a side panel.
 */
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, GitCommitHorizontal, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, audit, comments as commentsApi, type AuditEntry } from './api';
import { initials, part, type ElBase } from './el-kit';
import { stateLabel, enumLabel, formatDate, formatDateTime, formatMoney, timeAgo } from './format';
import { useLive } from './live';
import { entity as entitySpec, SPEC } from './spec';
import { t } from './text';

interface Item {
  id: string;
  at: string;
  who: string;
  kind: 'create' | 'update' | 'delete' | 'move' | 'comment';
  changes?: [string, unknown, unknown][];
  move?: { from: string | null; to: string; action: string; workflow: string; note?: string | null };
  text?: string;
}

/** A value as the field shows it (a choice by its words, money as money, a date as a date). */
function shown(entity: string, field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const f = entitySpec(entity).fields[field];
  if (f?.type === 'enum' && typeof v === 'string') return enumLabel(entity, field, v).text;
  if (f?.type === 'money' && typeof v === 'number') return formatMoney(v);
  if (f?.type === 'boolean') return v ? t('common.yes') : t('common.no');
  if ((f?.type === 'date' || f?.type === 'datetime') && typeof v === 'string') return f.type === 'date' ? formatDate(v) : formatDateTime(v);
  if (f?.type === 'text' && typeof v === 'string') return v.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '—';
  if (typeof v === 'object') return Array.isArray(v) ? v.map(String).join(', ') : JSON.stringify(v).slice(0, 80);
  return String(v);
}

export interface ActivityLogProps extends ElBase {
  entity: string;
  record?: { id?: unknown } | string | null;
  title?: string;
  /** leave the comments out (when the page shows them already) */
  comments?: boolean;
}

export function ElActivityLog({ variant = 'feed', studio, parts, className, entity, record: row, title, comments = true }: ActivityLogProps) {
  const id = typeof row === 'string' ? row : row?.id ? String(row.id) : undefined;
  const spec = entitySpec(entity);
  const changes = useQuery({ queryKey: ['activity', 'audit', entity, id], queryFn: () => audit.of(entity, id!), enabled: !!id && !!spec.auditLog, retry: false });
  const moves = useQuery({ queryKey: ['activity', 'history', entity, id], queryFn: () => api.history(entity, id!), enabled: !!id && !!spec.workflow, retry: false });
  const talk = useQuery({ queryKey: ['comments', entity, id], queryFn: () => commentsApi.thread(entity, id!), enabled: !!id && !!spec.comments && comments, retry: false });
  useLive(id ? `entity:${entity}` : null, () => {
    void changes.refetch();
    void moves.refetch();
  });
  if (!id) return null;
  const items: Item[] = [];
  for (const e of (changes.data ?? []) as AuditEntry[]) {
    const ch = Object.entries(e.changes ?? {})
      .filter(([k]) => !['updatedAt', 'updatedById', 'searchText', 'treePath', 'treeDepth', 'state'].includes(k))
      .map(([k, [a, b]]) => [k, a, b] as [string, unknown, unknown]);
    if (e.action === 'update' && !ch.length) continue;
    items.push({ id: `a-${e.id}`, at: e.at, who: e.actorName, kind: e.action, changes: ch });
  }
  for (const h of (moves.data ?? []) as { id: string; createdAt: string; actorName: string; from: string | null; to: string; action: string; workflow: string; note?: string | null }[]) {
    if (h.from === null) continue;
    items.push({ id: `m-${h.id}`, at: h.createdAt, who: h.actorName, kind: 'move', move: h });
  }
  for (const c of talk.data?.data ?? []) {
    if (c.removed) continue;
    items.push({ id: `c-${c.id}`, at: c.createdAt, who: c.author, kind: 'comment', text: c.body.replace(/@\[([^\]]+)\]\(user:[a-z0-9]+\)/gi, '@$1') });
  }
  items.sort((a, b) => b.at.localeCompare(a.at));
  const loading = changes.isLoading || moves.isLoading;
  // a state with no label of its own reads as words ("Review"), never its code ("REVIEW"), as the status chip shows it
  const stateText = (wf: string, s: string | null) => (s ? (SPEC.labels.states?.[wf]?.[s]?.text ?? stateLabel(wf, s).text) : '—');
  const fieldLabel = (k: string) => spec.fields[k]?.label ?? k;
  const what = (i: Item) => {
    if (i.kind === 'create') return t('el.activity.created', { thing: spec.label.toLowerCase() });
    if (i.kind === 'delete') return t('el.activity.deleted', { thing: spec.label.toLowerCase() });
    if (i.kind === 'move') return t('el.activity.moved', { from: stateText(i.move!.workflow, i.move!.from), to: stateText(i.move!.workflow, i.move!.to) });
    if (i.kind === 'comment') return t('el.activity.commented');
    return t('el.activity.changed', { fields: i.changes!.map(([k]) => fieldLabel(k).toLowerCase()).join(', ') });
  };
  const ICON = { create: Plus, update: Pencil, delete: Trash2, move: GitCommitHorizontal, comment: MessageSquare } as const;
  const detail = (i: Item) =>
    i.kind === 'update' && i.changes?.length ? (
      <ul {...part('activityLog', 'changes', parts, 'mt-1.5 grid gap-1')}>
        {i.changes.map(([k, a, b]) => (
          <li key={k} className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground">{fieldLabel(k)}</span>
            <span className="rounded bg-danger-soft/60 px-1.5 py-0.5 text-muted-foreground line-through decoration-danger/50">{shown(entity, k, a)}</span>
            <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label={t('el.activity.to')} />
            <span className="rounded bg-success-soft/70 px-1.5 py-0.5 text-foreground">{shown(entity, k, b)}</span>
          </li>
        ))}
      </ul>
    ) : i.kind === 'move' && i.move?.note ? (
      <p className="mt-1 text-xs italic text-muted-foreground">“{i.move.note}”</p>
    ) : i.kind === 'comment' ? (
      <p className="mt-1 line-clamp-3 text-sm text-foreground">{i.text}</p>
    ) : null;

  const head = (
    <h3 {...part('activityLog', 'title', parts, 'text-base font-semibold')}>{title ?? t('el.activity.title')}</h3>
  );
  if (loading) return <div {...part('activityLog', 'root', parts, cn('h-24 animate-pulse rounded-xl bg-muted', className))} data-studio={studio} aria-busy />;
  if (!items.length) {
    return (
      <section {...part('activityLog', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
        {head}
        <p className="text-sm text-muted-foreground">{t('el.activity.empty')}</p>
      </section>
    );
  }
  if (variant === 'table') {
    return (
      <section {...part('activityLog', 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
        {head}
        <div className="overflow-x-auto rounded-xl border border-border">
          <table {...part('activityLog', 'table', parts, 'w-full text-sm')}>
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">{t('el.activity.when')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('el.activity.who')}</th>
                <th scope="col" className="px-3 py-2 font-medium">{t('el.activity.what')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((i) => (
                <tr key={i.id} {...part('activityLog', 'entry', parts, 'align-top')} data-kind={i.kind}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                    <time dateTime={i.at}>{formatDateTime(i.at)}</time>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{i.who}</td>
                  <td className="px-3 py-2">
                    {what(i)}
                    {detail(i)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }
  const compact = variant === 'compact';
  return (
    <section {...part('activityLog', 'root', parts, cn('grid gap-3', className))} data-studio={studio}>
      {head}
      <ol {...part('activityLog', 'list', parts, cn('relative grid', compact ? 'gap-2' : 'gap-4 before:absolute before:inset-y-1 before:start-[15px] before:w-px before:bg-border'))}>
        {items.map((i) => {
          const I = ICON[i.kind];
          return (
            <li key={i.id} {...part('activityLog', 'entry', parts, cn('relative flex gap-3', compact && 'items-baseline gap-2'))} data-kind={i.kind}>
              {compact ? (
                <I className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-muted-foreground" aria-hidden />
              ) : (
                <span aria-hidden className={cn('relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card', i.kind === 'move' ? 'text-primary' : i.kind === 'delete' ? 'text-danger' : 'text-muted-foreground')}>
                  {i.kind === 'comment' ? <span className="text-[10px] font-semibold">{initials(i.who)}</span> : <I className="h-4 w-4" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm', compact && 'text-xs')}>
                  <span className="font-medium">{i.who}</span> <span className="text-muted-foreground">{what(i)}</span>
                  <time dateTime={i.at} title={formatDateTime(i.at)} className="ms-2 text-xs text-muted-foreground">
                    {timeAgo(i.at)}
                  </time>
                </p>
                {!compact && detail(i)}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
