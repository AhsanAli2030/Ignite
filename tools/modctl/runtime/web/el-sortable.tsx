'use client';

/**
 * Kit element `sortableList`: records in a hand-made order that people change by dragging (a mouse, a long press on a
 * phone) or with the keyboard. The order is the entity's own when it keeps one (`ui.rank`: a move sends the row's new
 * neighbours, `api.move`), or an int field (`order`: the rows whose number changes are renumbered with `api.update`).
 * An entity with neither shows its rows in place, with nothing to move. Moves show at once and go back, with the
 * server's reason, when they are refused.
 *
 * Looks: `handles` (one bordered list, a grip and the place number at the start of each row), `cards` (cards set apart,
 * the one held lifts with a shadow), `compact` (a dense numbered list for long lists, with move up / down buttons that
 * show on focus and hover).
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, GripVerticalIcon, ListOrderedIcon } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { useDrag, type Spot } from './drag';
import { initials, part, tintOf, type ElBase } from './el-kit';
import { recordLabel } from './format';
import { asFile, fileHref } from './kinds';
import { entity as entitySpec, hasAny } from './spec';
import { t, tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export type SortableLook = 'handles' | 'cards' | 'compact';

const EL = 'sortableList';

export function ElSortableList({
  v,
  source,
  title,
  text,
  avatar,
  image,
  to,
  order,
  handle = false,
  label,
  empty,
  readOnly = false,
  limit = 200,
  variant = 'handles',
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> & {
  source: ViewQuery;
  title?: (r: ViewRow) => string;
  text?: (r: ViewRow) => string;
  avatar?: (r: ViewRow) => unknown;
  image?: (r: ViewRow) => unknown;
  to?: (r: ViewRow) => string;
  order?: string;
  handle?: boolean;
  label?: string;
  empty?: string;
  readOnly?: boolean;
  limit?: number;
  variant?: SortableLook | string;
}) {
  const look: SortableLook = variant === 'cards' || variant === 'compact' ? variant : 'handles';
  const qc = useQueryClient();
  const e = entitySpec(source.entity);
  const rank = e.rank;
  const by = rank ?? order;
  const list = useViewList({ ...source, limit: source.limit ?? limit, sort: by ? `${by}:asc` : source.sort });
  // the order shown while a move is on its way (ids), then the server's again
  const [local, setLocal] = React.useState<string[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [say, setSay] = React.useState('');
  const rootRef = React.useRef<HTMLDivElement>(null);
  const hintId = React.useId();
  const labelId = React.useId();

  const mayMove = !readOnly && !!by && !!v.user && hasAny(v.roles, e.access.update);
  const byId = React.useMemo(() => new Map(list.rows.map((r) => [String(r.id), r])), [list.rows]);
  const rows: ViewRow[] = React.useMemo(() => {
    if (!local) return list.rows;
    const out = local.map((id) => byId.get(id)).filter((r): r is ViewRow => !!r);
    // rows that arrived since the move began go at the end
    for (const r of list.rows) if (!local.includes(String(r.id))) out.push(r);
    return out;
  }, [local, list.rows, byId]);
  const nameOf = (r: ViewRow | undefined) => (r ? title?.(r) || recordLabel(r, e.labelFields) || String(r.id) : '');

  /** Save a new order: the moved row's neighbours (rank) or the renumbered rows (an order field). */
  const commit = async (id: string, index: number) => {
    const before = rows.map((r) => String(r.id));
    const from = before.indexOf(id);
    if (from < 0 || from === index) return;
    const next = before.filter((x) => x !== id);
    next.splice(index, 0, id);
    setLocal(next);
    setSaving(true);
    const item = nameOf(byId.get(id));
    const said = t('el.sortableList.moved', { item, position: index + 1, total: next.length });
    setSay(said);
    try {
      if (rank) {
        const after = next[index - 1];
        const beforeId = next[index + 1];
        await api.move(source.entity, id, after ? { after } : beforeId ? { before: beforeId } : {});
      } else if (order) {
        // keep the numbers the rows already use (a page of a longer list keeps its place), renumbering only when they repeat
        const old = before.map((x) => byId.get(x)?.[order]);
        const nums = old.every((n) => typeof n === 'number' || (typeof n === 'string' && n !== '' && !Number.isNaN(Number(n)))) ? old.map(Number).sort((a, b) => a - b) : [];
        const usable = nums.length === next.length && new Set(nums).size === nums.length;
        const changes = next.map((x, i) => ({ id: x, to: usable ? nums[i] : i + 1 })).filter((c) => Number(byId.get(c.id)?.[order]) !== c.to);
        await Promise.all(changes.map((c) => api.update(source.entity, c.id, { [order]: c.to })));
      }
    } catch (err) {
      const why = errorMessage(err);
      toast.error(why);
      setSay(t('el.sortableList.refused', { item, reason: why }));
      setLocal(null);
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      setLocal(null);
      setSaving(false);
    }
  };

  const ids = rows.map((r) => String(r.id));
  const dnd = useDrag({
    root: rootRef,
    cols: ['list'],
    locate: (id) => {
      const i = ids.indexOf(id);
      return i < 0 ? undefined : { col: 'list', index: i };
    },
    count: () => Math.max(0, ids.length - 1),
    onDrop: (id: string, _from: Spot, to: Spot) => void commit(id, to.index),
    announce: (what, d) => {
      const item = nameOf(byId.get(d.id));
      const at = (d.over ?? d.from).index + 1;
      if (what === 'lifted') setSay(t('el.sortableList.lifted', { item, position: at, total: ids.length }));
      else if (what === 'moved') setSay(t('el.sortableList.over', { item, position: at, total: ids.length }));
      else if (what === 'dropped') setSay(t('el.sortableList.dropped', { item }));
      else setSay(t('el.sortableList.cancelled', { item }));
    },
    disabled: !mayMove || saving,
  });

  // while held, the list shows the row where it would land
  const shown: ViewRow[] = React.useMemo(() => {
    const d = dnd.drag;
    if (!d?.over) return rows;
    const held = rows.find((r) => String(r.id) === d.id);
    if (!held) return rows;
    const rest = rows.filter((r) => String(r.id) !== d.id);
    rest.splice(Math.min(d.over.index, rest.length), 0, held);
    return rest;
  }, [rows, dnd.drag]);

  // a row moved with the keyboard keeps the focus
  const refocus = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    const id = refocus.current ?? (dnd.drag?.mode === 'keyboard' ? dnd.drag.id : null);
    if (!id) return;
    refocus.current = null;
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(id)}"]`);
    if (el && document.activeElement !== el) el.focus();
  });

  const onKey = (id: string, ev: React.KeyboardEvent<HTMLElement>) => {
    if (ev.target !== ev.currentTarget) return;
    // Enter lifts as Space does (and puts down)
    const key = ev.key === 'Enter' && !dnd.drag ? ' ' : ev.key;
    const proxy = key === ev.key ? ev : ({ ...ev, key, preventDefault: () => ev.preventDefault() } as React.KeyboardEvent<HTMLElement>);
    if (dnd.keyDown(id, proxy)) {
      refocus.current = id;
      return;
    }
    if (!dnd.drag && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Home' || ev.key === 'End')) {
      // moving between rows without holding one
      const i = ids.indexOf(id);
      const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? ids.length - 1 : i + (ev.key === 'ArrowDown' ? 1 : -1);
      const target = ids[j];
      if (target === undefined) return;
      ev.preventDefault();
      rootRef.current?.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(target)}"]`)?.focus();
    }
  };
  const step = (id: string, dir: -1 | 1) => {
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    refocus.current = id;
    void commit(id, j);
  };

  const heading = label ?? e.plural;
  const loading = list.loading && !list.rows.length;

  const picture = (r: ViewRow, big: boolean) => {
    const pic = image?.(r) ?? avatar?.(r);
    const href = fileHref(asFile(pic), big ? 160 : 96);
    const round = !image && !!avatar;
    if (href)
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={href} alt="" {...part(EL, 'image', parts, cn('shrink-0 border border-border bg-muted object-cover', big ? 'size-14 rounded-lg' : 'size-9', round ? 'rounded-full' : !big && 'rounded-md'))} />;
    if (!avatar) return null;
    const name = nameOf(r);
    return (
      <span aria-hidden {...part(EL, 'image', parts, cn('inline-flex shrink-0 items-center justify-center rounded-full text-xs font-semibold text-foreground', big ? 'size-12' : 'size-9', tintOf(name)))}>
        {initials(name)}
      </span>
    );
  };

  const words = (r: ViewRow, dense: boolean) => {
    const href = to?.(r);
    const name = nameOf(r);
    const line = text?.(r);
    return (
      <span className="grid min-w-0 flex-1 gap-0.5">
        {href ? (
          <Link href={href} data-no-drag {...part(EL, 'title', parts, cn('min-w-0 truncate font-medium text-foreground outline-none hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring', dense ? 'text-sm' : 'text-sm sm:text-base'))}>
            {name}
          </Link>
        ) : (
          <span {...part(EL, 'title', parts, cn('min-w-0 truncate font-medium text-foreground', dense ? 'text-sm' : 'text-sm sm:text-base'))}>{name}</span>
        )}
        {line && !dense ? <span {...part(EL, 'text', parts, 'min-w-0 truncate text-sm text-muted-foreground')}>{line}</span> : null}
      </span>
    );
  };

  const grip = (
    <span aria-hidden data-handle {...part(EL, 'handle', parts, cn('inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground', mayMove ? 'cursor-grab hover:bg-muted hover:text-foreground active:cursor-grabbing' : 'opacity-40', look === 'compact' ? 'h-7 w-5' : 'h-9 w-7'))}>
      <GripVerticalIcon className="size-4" />
    </span>
  );

  const item = (r: ViewRow, i: number) => {
    const id = String(r.id);
    const held = dnd.drag?.id === id;
    const state = held ? (dnd.drag?.mode === 'keyboard' ? 'lifted' : 'dragging') : undefined;
    const name = nameOf(r);
    const common = {
      'data-drag-id': id,
      tabIndex: mayMove ? 0 : undefined,
      'aria-roledescription': mayMove ? t('el.sortableList.role') : undefined,
      'aria-describedby': mayMove ? hintId : undefined,
      'aria-label': t('el.sortableList.position', { item: name, position: i + 1, total: shown.length }),
      onPointerDown: (ev: React.PointerEvent<HTMLElement>) => {
        if (!mayMove) return;
        if (handle && !(ev.target as HTMLElement).closest('[data-handle]')) return;
        dnd.pointerDown(id, ev);
      },
      onKeyDown: (ev: React.KeyboardEvent<HTMLElement>) => onKey(id, ev),
      style: mayMove && !handle ? { touchAction: 'pan-y' as const } : undefined,
    };
    const focus = 'outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-[box-shadow,transform,background-color]';
    if (look === 'cards') {
      return (
        <li
          key={id}
          {...common}
          {...part(EL, 'item', parts, cn('flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm sm:gap-4 sm:p-4', focus, mayMove && !handle && 'cursor-grab active:cursor-grabbing', held && 'z-10 shadow-xl ring-2 ring-ring motion-safe:-translate-y-0.5 motion-safe:scale-[1.01]'), state)}
        >
          {mayMove ? grip : null}
          {picture(r, true)}
          {words(r, false)}
          <span aria-hidden {...part(EL, 'number', parts, 'shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-muted-foreground')}>
            {i + 1}
          </span>
        </li>
      );
    }
    if (look === 'compact') {
      return (
        <li
          key={id}
          {...common}
          {...part(EL, 'item', parts, cn('group flex min-h-9 items-center gap-2 px-2 py-1', focus, 'focus-visible:ring-inset', held ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'hover:bg-muted/60'), state)}
        >
          <span aria-hidden {...part(EL, 'number', parts, cn('w-7 shrink-0 text-end text-xs tabular-nums', held ? '' : 'text-muted-foreground'))}>
            {i + 1}
          </span>
          {mayMove && handle ? grip : null}
          {picture(r, false)}
          {words(r, true)}
          {mayMove ? (
            <span data-no-drag {...part(EL, 'actions', parts, 'flex shrink-0 gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100')}>
              <button type="button" tabIndex={-1} disabled={i === 0 || saving} onClick={() => step(id, -1)} aria-label={t('el.sortableList.up', { item: name })} {...part(EL, 'up', parts, 'inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30')}>
                <ArrowUpIcon aria-hidden className="size-3.5" />
              </button>
              <button type="button" tabIndex={-1} disabled={i === shown.length - 1 || saving} onClick={() => step(id, 1)} aria-label={t('el.sortableList.down', { item: name })} {...part(EL, 'down', parts, 'inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30')}>
                <ArrowDownIcon aria-hidden className="size-3.5" />
              </button>
            </span>
          ) : null}
        </li>
      );
    }
    return (
      <li
        key={id}
        {...common}
        {...part(EL, 'item', parts, cn('flex min-h-[var(--ds-row,3.5rem)] items-center gap-3 bg-card px-2 py-2 sm:px-3', focus, 'focus-visible:ring-inset', mayMove && !handle && 'cursor-grab active:cursor-grabbing', held && 'bg-muted'), state)}
      >
        {mayMove ? grip : null}
        <span aria-hidden {...part(EL, 'number', parts, 'inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold tabular-nums text-muted-foreground')}>
          {i + 1}
        </span>
        {picture(r, false)}
        {words(r, false)}
        {to ? <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /> : null}
      </li>
    );
  };

  const listCls =
    look === 'cards'
      ? 'grid gap-3'
      : look === 'compact'
        ? // a long list kept short: numbered rows in columns, read like text
          'grid gap-x-4 gap-y-0.5 rounded-lg border border-border bg-card p-1.5 text-card-foreground sm:grid-cols-2 lg:grid-cols-3'
        : 'divide-y divide-border overflow-hidden rounded-xl border border-border';

  return (
    <div ref={rootRef} data-variant={look} aria-busy={saving || loading} {...part(EL, 'root', parts, cn('grid min-w-0 gap-2', look === 'cards' && 'rounded-2xl bg-muted/40 p-3 sm:p-4', className))} data-studio={studio}>
      <div {...part(EL, 'header', parts, 'flex flex-wrap items-center justify-between gap-2')}>
        <h3 id={labelId} {...part(EL, 'heading', parts, 'text-sm font-semibold text-foreground')}>
          {heading}
        </h3>
        {rows.length ? (
          <span {...part(EL, 'count', parts, 'text-xs text-muted-foreground')}>{saving ? t('el.sortableList.saving') : mayMove ? t('el.sortableList.dragHint') : tn('el.sortableList.count', rows.length)}</span>
        ) : null}
      </div>
      <p id={hintId} className="sr-only">
        {t('el.sortableList.keys')}
      </p>
      {list.error && !list.rows.length ? (
        <p role="alert" {...part(EL, 'error', parts, 'rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger')}>
          {errorMessage(list.error, t('el.sortableList.failed'))}
        </p>
      ) : loading ? (
        <ul aria-hidden {...part(EL, 'loading', parts, cn(listCls, 'animate-pulse motion-reduce:animate-none'))}>
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className={cn('flex items-center gap-3 p-3', look === 'cards' && 'rounded-xl border border-border bg-card')}>
              <span className="size-7 rounded-full bg-muted" />
              <span className="h-3 w-1/2 rounded bg-muted" />
            </li>
          ))}
        </ul>
      ) : !rows.length ? (
        <p {...part(EL, 'empty', parts, 'flex items-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground')}>
          <ListOrderedIcon aria-hidden className="size-4" />
          {empty ?? t('el.sortableList.empty')}
        </p>
      ) : (
        <ol aria-labelledby={labelId} data-drop="" data-drop-col="list" data-drop-axis={look === 'compact' ? 'grid' : 'y'} {...part(EL, 'list', parts, listCls)}>
          {shown.map((r, i) => item(r, i))}
        </ol>
      )}
      {!by && rows.length ? <p {...part(EL, 'note', parts, 'text-xs text-muted-foreground')}>{t('el.sortableList.fixed')}</p> : null}
      <p className="sr-only" aria-live="assertive">
        {say}
      </p>
    </div>
  );
}
