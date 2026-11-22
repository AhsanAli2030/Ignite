'use client';

/**
 * board: records as cards in columns, one per workflow state (or per value of an enum field), moved by dragging, by the
 * keyboard, or from a card's "Move to…" menu.
 *
 * A move between columns runs the transition that goes there: allowed, it is done at once (a note or an input asked for
 * first when the transition needs one); refused, the card goes back and says why. Within a column the order is the
 * entity's own (`ui.rank`), kept by the server. Columns load their cards by themselves with "show more", their counts
 * from one summary, and the board follows changes made elsewhere (the live channel, or polling).
 *
 * Four layouts with their own shape:
 *   columns    side by side, cards stacked, the board scrolls sideways;
 *   lanes      one row per column, its cards running across;
 *   swimlanes  a grid: columns across, lanes (an owner, a priority…) down, a card moves in both directions;
 *   list       one section per column, folded open or shut, cards as compact rows.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowRightLeft, CalendarClock, ChevronDown, MoreHorizontal, Plus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { fromTransition } from './actions';
import { api, errorMessage } from './api';
import { useDrag, type Spot } from './drag';
import { formatDay, initials, part, tintOf, TONE, toDay, today, type ElBase } from './el-kit';
import { enumLabel, stateLabel } from './format';
import { ActionDialog } from './forms';
import { pollEvery } from './live';
import { entity as entitySpec, hasAny, SPEC, workflowOf } from './spec';
import { t, tn } from './text';
import type { TransitionSpec } from './types';
import type { ViewQuery, ViewRow } from './view-hooks';

export interface BoardProps extends ElBase {
  source: ViewQuery;
  /** an enum field whose values are the columns (default: the workflow's states) */
  by?: string;
  columns?: string[];
  /** the field that groups cards into lanes (swimlanes) */
  lanes?: string;
  title?: (row: ViewRow) => React.ReactNode;
  subtitle?: (row: ViewRow) => React.ReactNode;
  meta?: (row: ViewRow) => React.ReactNode;
  /** a person's name on the card (shown as initials) */
  person?: (row: ViewRow) => unknown;
  /** a date the card is due (late ones are marked) */
  due?: (row: ViewRow) => unknown;
  /** 0–100 */
  progress?: (row: ViewRow) => unknown;
  /** an enum field shown as a tag (a priority) */
  tag?: string;
  to?: (row: ViewRow) => string | undefined;
  wip?: Record<string, number>;
  limit?: number;
  live?: number;
  add?: string;
  density?: 'comfortable' | 'compact';
}

interface Col {
  key: string;
  label: string;
  tone: string;
}

const EL = 'board';
const STEP = 30;

export function ElBoard(props: BoardProps) {
  const { v, variant = 'columns', studio, parts, className, source, by, columns, lanes, title, subtitle, meta, person, due, progress, tag, to, wip = {}, limit = STEP, live, add, density } = props;
  const qc = useQueryClient();
  const router = useRouter();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const hintId = React.useId();
  const e = entitySpec(source.entity);
  const wf = by ? undefined : workflowOf(source.entity);
  const rank = e.rank;
  const field = by ?? 'state';
  const compact = density === 'compact' || variant === 'list';

  // the columns: the workflow's states, or the enum's values, in their own order (or the spec's)
  // an app that gives its states no colours still gets a reading: where work starts, is under way, and is finished
  const all: Col[] = by
    ? (e.fields[by]?.values ?? []).map((x, i, list) => {
        const l = enumLabel(source.entity, by, x);
        return { key: x, label: l.text, tone: l.tone ?? rankTone(i, list.length) };
      })
    : (wf?.states ?? []).map((s, i) => {
        const l = stateLabel(wf?.name, s, v.audience);
        const own = wf && SPEC.labels.states[wf.name]?.[s];
        return { key: s, label: l.text, tone: own ? (l.tone ?? 'neutral') : wf!.final.includes(s) ? 'success' : i === 0 ? 'neutral' : 'primary' };
      });
  const cols = columns?.length ? columns.map((k) => all.find((c) => c.key === k)).filter((c): c is Col => !!c) : all;
  const [shown, setShown] = React.useState<Record<string, number>>({});
  const [folded, setFolded] = React.useState<Record<string, boolean>>({});

  const base = (col: string): Record<string, unknown> => {
    const out: Record<string, unknown> = { limit: shown[col] ?? limit, sort: rank ? `${rank}:asc` : undefined };
    for (const [k, val] of Object.entries(source.where ?? {})) {
      const f = e.fields[k];
      out[f?.type === 'relation' ? f.fk! : k] = Array.isArray(val) ? val.join(',') : typeof val === 'object' && val ? String((val as ViewRow).id) : val;
    }
    if (by) out[by] = col;
    else out.state = col;
    for (const [k, val] of Object.entries(source.query ?? {})) if (val !== undefined && val !== null && val !== '') out[k] = Array.isArray(val) ? val.join(',') : val;
    return out;
  };
  const results = useQueries({
    queries: cols.map((c) => {
      const params = base(c.key);
      return {
        queryKey: ['view', source.entity, 'api', params],
        queryFn: () => api.list(source.entity, params),
        refetchInterval: pollEvery(live),
        enabled: !!v.user,
      };
    }),
  });
  const summary = useQuery({
    queryKey: ['view-stat', source.entity, 'board', JSON.stringify(source.where ?? {}), JSON.stringify(source.query ?? {})],
    queryFn: () => {
      const p = { ...base('') };
      delete p.state;
      if (by) delete p[by];
      delete p.limit;
      delete p.sort;
      return api.summary(source.entity, p);
    },
    refetchInterval: pollEvery(live),
    enabled: !!v.user,
  });
  const loading = results.some((r) => r.isLoading);

  // what the board shows: the server's rows with any move still on its way laid over them
  const [moving, setMoving] = React.useState<Record<string, { to: Spot; row: ViewRow }>>({});
  const laneOf = React.useCallback(
    (r: ViewRow): string => {
      if (!lanes) return '';
      const f = e.fields[lanes];
      if (f?.type === 'relation') return String(r[f.fk!] ?? '');
      return r[lanes] == null ? '' : String(r[lanes]);
    },
    [lanes, e],
  );
  const placed = React.useMemo(() => {
    const out = new Map<string, ViewRow[]>();
    for (const [i, c] of cols.entries()) out.set(c.key, ((results[i]?.data?.data ?? []) as ViewRow[]).filter((r) => !moving[r.id]));
    for (const [id, m] of Object.entries(moving)) {
      const list = out.get(m.to.col);
      if (!list) continue;
      const inLane = lanes ? list.filter((r) => laneOf(r) === (m.to.lane ?? '')) : list;
      const anchor = inLane[m.to.index];
      const at = anchor ? list.indexOf(anchor) : lanes && inLane.length ? list.indexOf(inLane[inLane.length - 1]) + 1 : list.length;
      list.splice(at, 0, { ...m.row, id, [field]: m.to.col, ...(lanes ? laneValue(m.to.lane) : {}) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.map((r) => r.dataUpdatedAt).join(','), moving, cols.map((c) => c.key).join(','), lanes]);

  function laneValue(lane: string | undefined): Record<string, unknown> {
    if (!lanes) return {};
    const f = e.fields[lanes];
    return f?.type === 'relation' ? { [f.fk!]: lane || null } : { [lanes]: lane || null };
  }

  const laneKeys = React.useMemo(() => {
    if (!lanes) return [] as { key: string; label: string }[];
    const f = e.fields[lanes];
    if (f?.values) return [...f.values.map((x) => ({ key: x, label: enumLabel(source.entity, lanes, x).text })), { key: '', label: t('el.board.noLane') }];
    const seen = new Map<string, string>();
    for (const list of placed.values())
      for (const r of list) {
        const k = laneOf(r);
        if (!seen.has(k)) seen.set(k, k ? (f?.type === 'relation' ? String((r[lanes] as ViewRow | undefined)?._label ?? k) : k) : t('el.board.noLane'));
      }
    return [...seen.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[1].localeCompare(b[1]))).map(([key, label]) => ({ key, label }));
  }, [lanes, placed, e, source.entity, laneOf]);

  const rowsIn = (col: string, lane?: string) => {
    const list = placed.get(col) ?? [];
    return lanes && lane !== undefined ? list.filter((r) => laneOf(r) === lane) : list;
  };
  const rowById = (id: string) => {
    for (const list of placed.values()) {
      const r = list.find((x) => x.id === id);
      if (r) return r;
    }
    return undefined;
  };

  // which columns a card may go to, and why not: the workflow says who may move what where; the server's dry run says what blocks it now
  const roles = v.roles;
  const mayEdit = hasAny(roles, e.access.update);
  const transitionsTo = (row: ViewRow, col: string): TransitionSpec[] => (wf ? wf.transitions.filter((x) => x.http && x.from.includes(String(row.state)) && x.to === col && hasAny(roles, x.roles)) : []);
  const [dry, setDry] = React.useState<{ id: string; blocked: Record<string, string> } | null>(null);
  const reasonFor = (row: ViewRow, col: string): string | null => {
    if (String(row[field]) === col) return null;
    if (by) return mayEdit ? null : t('el.board.notAllowed');
    const options = transitionsTo(row, col);
    if (!options.length) return t('el.board.noWay', { from: cols.find((c) => c.key === row.state)?.label ?? String(row.state), to: cols.find((c) => c.key === col)?.label ?? col });
    if (dry && dry.id === row.id && options.every((x) => dry.blocked[x.action])) return dry.blocked[options[0].action];
    return null;
  };

  const [chooser, setChooser] = React.useState<{ row: ViewRow; from: Spot; to: Spot; options: TransitionSpec[] } | null>(null);
  const [dialog, setDialog] = React.useState<{ row: ViewRow; from: Spot; to: Spot; transition: TransitionSpec } | null>(null);
  const [say, setSay] = React.useState('');

  const neighbours = (to: Spot, id: string) => {
    const list = rowsIn(to.col, lanes ? (to.lane ?? '') : undefined).filter((r) => r.id !== id);
    return { after: list[to.index - 1]?.id as string | undefined, before: list[to.index]?.id as string | undefined };
  };

  const commit = async (row: ViewRow, from: Spot, to: Spot, transition?: { action: string; note?: string | null; input?: Record<string, unknown> }) => {
    const n = neighbours(to, row.id);
    setMoving((m) => ({ ...m, [row.id]: { to, row } }));
    try {
      const set: Record<string, unknown> = {};
      if (by && to.col !== from.col) set[by] = to.col;
      if (lanes && (to.lane ?? '') !== (from.lane ?? '')) Object.assign(set, laneValue(to.lane));
      if (rank) await api.move(source.entity, row.id, { ...n, ...(transition ? { transition } : {}), ...(Object.keys(set).length ? { set } : {}) });
      else {
        // no hand-kept order: the API has no move route for this entity, so the column change is the transition (or the
        // field set) itself, through the routes it does have
        if (transition) await api.transition(source.entity, row.id, transition.action, { note: transition.note, input: transition.input });
        if (Object.keys(set).length) await api.update(source.entity, row.id, set);
      }
      const c = cols.find((x) => x.key === to.col);
      setSay(t('el.board.moved', { card: String(row._label ?? row.id), column: c?.label ?? to.col }));
      const limitOf = wip[to.col];
      if (limitOf && to.col !== from.col && rowsIn(to.col).length + 1 > limitOf) toast.warning(t('el.board.overLimit', { column: c?.label ?? to.col, n: limitOf }));
    } catch (err) {
      const why = errorMessage(err);
      toast.error(why);
      setSay(why);
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      await qc.invalidateQueries({ queryKey: ['view-stat', source.entity] });
      setMoving((m) => {
        const x = { ...m };
        delete x[row.id];
        return x;
      });
    }
  };

  const drop = (id: string, from: Spot, to: Spot) => {
    const row = rowById(id);
    if (!row) return;
    setDry(null);
    if (to.col === from.col && (to.lane ?? '') === (from.lane ?? '') && to.index === from.index) return;
    if (to.col !== from.col && !by) {
      const options = transitionsTo(row, to.col);
      const why = reasonFor(row, to.col);
      if (!options.length || why) {
        toast.error(why ?? t('el.board.notAllowed'));
        setSay(why ?? t('el.board.notAllowed'));
        return;
      }
      if (options.length > 1) return setChooser({ row, from, to, options });
      return go(row, from, to, options[0]);
    }
    if (to.col !== from.col && by && !mayEdit) return void toast.error(t('el.board.notAllowed'));
    if (!rank && to.col === from.col && (to.lane ?? '') === (from.lane ?? '')) return;
    void commit(row, from, to);
  };
  const go = (row: ViewRow, from: Spot, to: Spot, x: TransitionSpec) => {
    if (x.input.length || x.note === 'required' || x.confirm || x.danger) setDialog({ row, from, to, transition: x });
    else void commit(row, from, to, { action: x.action });
  };

  const locate = (id: string): Spot | undefined => {
    for (const c of cols) {
      const list = placed.get(c.key) ?? [];
      const r = list.find((x) => x.id === id);
      if (!r) continue;
      const lane = lanes ? laneOf(r) : undefined;
      const same = lanes ? list.filter((x) => laneOf(x) === lane) : list;
      return { col: c.key, lane, index: same.indexOf(r) };
    }
    return undefined;
  };
  const dnd = useDrag({
    root: rootRef,
    cols: cols.map((c) => c.key),
    lanes: lanes ? laneKeys.map((l) => l.key) : undefined,
    locate,
    count: (col, lane) => rowsIn(col, lanes ? (lane ?? '') : undefined).filter((r) => r.id !== dnd.drag?.id).length,
    onDrop: drop,
    announce: (what, d) => {
      const row = rowById(d.id);
      const name = String(row?._label ?? '');
      const at = d.over ?? d.from;
      const col = cols.find((c) => c.key === at.col)?.label ?? at.col;
      const lane = lanes && at.lane !== undefined ? laneKeys.find((l) => l.key === at.lane)?.label : undefined;
      if (what === 'lifted') setSay(t('el.board.lifted', { card: name }));
      else if (what === 'cancelled') setSay(t('el.board.cancelled', { card: name }));
      else if (what === 'dropped') setSay(t('el.board.dropped', { card: name }));
      else {
        const why = row ? reasonFor(row, at.col) : null;
        setSay(`${t('el.board.over', { column: lane ? `${col}, ${lane}` : col, position: at.index + 1 })}${why ? `. ${why}` : ''}`);
      }
    },
    disabled: !v.user,
  });

  // the server's own view of what blocks this card now (a guard on progress, a missing date): fetched as it is picked up
  React.useEffect(() => {
    const id = dnd.drag?.id;
    if (!id || by || dry?.id === id) return;
    let on = true;
    api
      .available(source.entity, id)
      .then((list) => on && setDry({ id, blocked: Object.fromEntries(list.filter((a) => a.kind === 'transition' && !a.enabled).map((a) => [a.name, a.reason ?? t('el.board.notAllowed')])) }))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [dnd.drag?.id, by, source.entity, dry?.id]);

  const dragRow = dnd.drag ? rowById(dnd.drag.id) : undefined;
  const over = dnd.drag?.over;

  const card = (r: ViewRow, i: number, col: string) => {
    const href = to?.(r);
    const tagValue = tag ? (r[tag] as string | undefined) : undefined;
    const tagLabel = tagValue ? withTone(enumLabel(source.entity, tag!, tagValue), e.fields[tag!]?.values ?? [], tagValue) : undefined;
    const dueDay = toDay(due?.(r));
    const late = dueDay && dueDay < today() && !wf?.final.includes(String(r.state));
    const pct = progress ? Math.max(0, Math.min(100, Number(progress(r) ?? 0))) : undefined;
    const who = person ? String(person(r) ?? '') : '';
    const lifted = dnd.drag?.id === r.id;
    const pending = !!moving[r.id];
    const targets = cols.filter((c) => c.key !== col && (by ? mayEdit : transitionsTo(r, c.key).length > 0));
    return (
      <div
        key={r.id}
        data-drag-id={r.id}
        role="option"
        aria-selected={lifted}
        tabIndex={0}
        aria-roledescription={t('el.board.card')}
        aria-describedby={hintId}
        aria-label={`${String(r._label ?? '')}${tagLabel ? `, ${tagLabel.text}` : ''}${dueDay ? `, ${t('el.board.due', { date: formatDay(dueDay) })}` : ''}`}
        onPointerDown={(ev) => dnd.pointerDown(r.id, ev)}
        onKeyDown={(ev) => {
          if (dnd.keyDown(r.id, ev)) return;
          if (ev.key === 'Enter' && href) router.push(href);
        }}
        {...part(
          EL,
          'card',
          parts,
          cn(
            'group relative flex cursor-grab touch-pan-y select-none flex-col gap-2 rounded-lg border border-border bg-card text-card-foreground shadow-xs outline-none transition-[box-shadow,transform] hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing',
            compact ? 'px-3 py-2' : 'p-3',
            variant === 'lanes' && 'w-64 shrink-0',
            lifted && dnd.drag?.mode === 'keyboard' && 'ring-2 ring-primary shadow-lg',
          ),
          pending ? 'moving' : lifted ? 'lifted' : late ? 'late' : undefined,
        )}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {href ? (
              <Link href={href} tabIndex={-1} draggable={false} {...part(EL, 'title', parts, 'line-clamp-2 text-sm font-medium leading-snug text-foreground hover:underline')}>
                {title ? title(r) : String(r._label ?? '')}
              </Link>
            ) : (
              <p {...part(EL, 'title', parts, 'line-clamp-2 text-sm font-medium leading-snug text-foreground')}>{title ? title(r) : String(r._label ?? '')}</p>
            )}
            {subtitle && !compact && <p {...part(EL, 'subtitle', parts, 'mt-0.5 line-clamp-1 text-xs text-muted-foreground')}>{subtitle(r)}</p>}
          </div>
          {targets.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" data-no-drag tabIndex={-1} {...part(EL, 'menu', parts, 'rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100')} aria-label={t('el.board.moveTo')}>
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="flex items-center gap-1.5 text-xs">
                  <ArrowRightLeft className="size-3.5" aria-hidden />
                  {t('el.board.moveTo')}
                </DropdownMenuLabel>
                {targets.map((c) => (
                  <DropdownMenuItem key={c.key} onSelect={() => drop(r.id, locate(r.id)!, { col: c.key, lane: lanes ? laneOf(r) : undefined, index: rowsIn(c.key, lanes ? laneOf(r) : undefined).length })}>
                    <span className={cn('size-2 rounded-full', TONE[c.tone]?.fill ?? 'bg-muted-foreground')} aria-hidden />
                    {c.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {pct !== undefined && !compact && (
          <div {...part(EL, 'progress', parts, 'h-1 overflow-hidden rounded-full bg-muted')} role="img" aria-label={t('el.board.progress', { n: pct })}>
            <div className={cn('h-full rounded-full', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
          </div>
        )}
        {(tagLabel || dueDay || who || meta) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {tagLabel && (
              // the words in the text colour, the meaning in a coloured dot: readable on every look's card
              <span {...part(EL, 'tag', parts, 'inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground')}>
                <span className={cn('size-1.5 rounded-full', TONE[tagLabel.tone]?.fill ?? 'bg-muted-foreground')} aria-hidden />
                {tagLabel.text}
              </span>
            )}
            {dueDay && (
              <span {...part(EL, 'due', parts, cn('inline-flex items-center gap-1', late && 'font-medium text-danger'))}>
                <CalendarClock className="size-3" aria-hidden />
                {formatDay(dueDay)}
              </span>
            )}
            {meta && <span className="truncate" title={typeof meta(r) === 'string' ? String(meta(r)) : undefined}>{meta(r)}</span>}
            {who && (
              <span {...part(EL, 'person', parts, cn('ml-auto flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-foreground', tintOf(who)))} title={who}>
                {initials(who)}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  const marker = <div {...part(EL, 'drop', parts, cn('rounded-lg border-2 border-dashed border-primary/60 bg-primary-soft/50', variant === 'lanes' ? 'w-1.5 shrink-0 self-stretch' : 'h-10'))} aria-hidden />;
  const cards = (col: string, lane?: string) => {
    const list = rowsIn(col, lane).filter((r) => !(dnd.drag?.mode === 'pointer' && r.id === dnd.drag.id && over && (over.col !== col || (over.lane ?? '') !== (lane ?? ''))));
    const here = over && over.col === col && (lane === undefined || (over.lane ?? '') === lane) && dnd.drag;
    const nodes: React.ReactNode[] = [];
    const visible = list.filter((r) => !(here && r.id === dnd.drag!.id && dnd.drag!.mode === 'pointer'));
    visible.forEach((r, i) => {
      if (here && over!.index === i) nodes.push(<React.Fragment key="drop">{marker}</React.Fragment>);
      nodes.push(card(r, i, col));
    });
    if (here && over!.index >= visible.length) nodes.push(<React.Fragment key="drop">{marker}</React.Fragment>);
    return nodes;
  };

  const blockedFor = (col: string) => (dragRow ? reasonFor(dragRow, col) : null);
  const colHead = (c: Col, i: number) => {
    const n = (summary.data?.by?.[field]?.[c.key] ?? (results[i]?.data?.total as number | undefined) ?? 0) as number;
    const cap = wip[c.key];
    return (
      <div {...part(EL, 'columnHeader', parts, 'flex items-center gap-2 px-1 py-1.5')}>
        <span className={cn('size-2 shrink-0 rounded-full', TONE[c.tone]?.fill ?? 'bg-muted-foreground')} aria-hidden />
        <span title={c.label} {...part(EL, 'columnTitle', parts, 'truncate text-sm font-semibold text-foreground')}>{c.label}</span>
        <span {...part(EL, 'count', parts, cn('ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums', cap && n > cap ? 'bg-warning-soft font-semibold text-foreground' : 'bg-muted text-foreground'), cap && n > cap ? 'over' : undefined)} title={cap ? t('el.board.limit', { n: cap }) : undefined}>
          {cap ? `${n}/${cap}` : n}
        </span>
      </div>
    );
  };
  const more = (c: Col, i: number) => {
    const total = (results[i]?.data?.total as number | undefined) ?? 0;
    const have = (results[i]?.data?.data?.length as number | undefined) ?? 0;
    if (have >= total) return null;
    return (
      <button type="button" onClick={() => setShown((s) => ({ ...s, [c.key]: (s[c.key] ?? limit) + STEP }))} {...part(EL, 'more', parts, 'w-full rounded-md py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground')}>
        {tn('el.board.more', total - have)}
      </button>
    );
  };
  const dropZone = (c: Col, lane: string | undefined, cls: string, axis: 'x' | 'y', children: React.ReactNode) => {
    const why = blockedFor(c.key);
    const isOver = over?.col === c.key && (lane === undefined || (over.lane ?? '') === lane);
    return (
      <div
        data-drop=""
        data-drop-col={c.key}
        data-drop-lane={lane}
        data-drop-axis={axis}
        role="listbox"
        aria-label={lane !== undefined ? `${c.label}, ${laneKeys.find((l) => l.key === lane)?.label ?? ''}` : c.label}
        {...part(EL, 'cards', parts, cn(cls, dnd.drag && why && 'opacity-50', dnd.drag && !why && isOver && 'bg-primary-soft/40'), dnd.drag ? (why ? 'blocked' : isOver ? 'over' : 'open') : undefined)}
        title={dnd.drag && why ? why : undefined}
      >
        {children}
      </div>
    );
  };

  let body: React.ReactNode;
  if (variant === 'lanes') {
    body = (
      <div className="flex flex-col gap-3">
        {cols.map((c, i) => (
          <section key={c.key} {...part(EL, 'column', parts, 'grid gap-3 rounded-xl border border-border bg-card/60 p-3 @3xl:grid-cols-[11rem_1fr]')} aria-label={c.label}>
            <div className="flex flex-col gap-1">
              {colHead(c, i)}
              {more(c, i)}
            </div>
            {dropZone(c, undefined, 'flex min-h-24 items-stretch gap-3 overflow-x-auto pb-1', 'x', <>{cards(c.key)}{!rowsIn(c.key).length && !dnd.drag && <p className="self-center px-2 text-xs text-muted-foreground">{t('el.board.empty')}</p>}</>)}
          </section>
        ))}
      </div>
    );
  } else if (variant === 'swimlanes') {
    body = (
      <div data-board-scroll className="overflow-x-auto pb-2">
        <div className="grid min-w-max gap-px overflow-hidden rounded-xl border border-border bg-border" style={{ gridTemplateColumns: `10rem repeat(${cols.length}, minmax(15rem, 1fr))` }}>
          <div className="sticky left-0 z-10 bg-muted" />
          {cols.map((c, i) => (
            <div key={c.key} {...part(EL, 'column', parts, 'bg-muted px-2 py-1')}>
              {colHead(c, i)}
            </div>
          ))}
          {laneKeys.map((l) => (
            <React.Fragment key={l.key || 'none'}>
              <div {...part(EL, 'lane', parts, 'sticky left-0 z-10 flex items-start gap-2 bg-card px-3 py-3')}>
                {lanes && e.fields[lanes]?.type !== 'enum' && l.key && <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold', tintOf(l.label))}>{initials(l.label)}</span>}
                <span className="text-sm font-medium text-foreground">{l.label}</span>
              </div>
              {cols.map((c) => (
                <React.Fragment key={c.key}>{dropZone(c, l.key, 'flex min-h-20 flex-col gap-2 bg-background p-2', 'y', cards(c.key, l.key))}</React.Fragment>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  } else if (variant === 'list') {
    body = (
      <div className="flex flex-col gap-2">
        {cols.map((c, i) => {
          const shut = folded[c.key];
          return (
            <section key={c.key} {...part(EL, 'column', parts, 'overflow-hidden rounded-xl border border-border')}>
              <button type="button" aria-expanded={!shut} onClick={() => setFolded((f) => ({ ...f, [c.key]: !shut }))} className="flex w-full items-center gap-2 bg-muted/60 px-3 py-1 text-left hover:bg-muted">
                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', shut && '-rotate-90')} aria-hidden />
                <span className="min-w-0 flex-1">{colHead(c, i)}</span>
              </button>
              {!shut && (
                <div className="p-2">
                  {dropZone(c, undefined, 'flex min-h-10 flex-col gap-1.5', 'y', <>{cards(c.key)}{!rowsIn(c.key).length && !dnd.drag && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('el.board.empty')}</p>}</>)}
                  {more(c, i)}
                </div>
              )}
            </section>
          );
        })}
      </div>
    );
  } else {
    body = (
      <div data-board-scroll className="flex snap-x gap-3 overflow-x-auto pb-3">
        {cols.map((c, i) => (
          <section key={c.key} {...part(EL, 'column', parts, 'flex w-72 shrink-0 snap-start flex-col gap-2 rounded-xl bg-muted/60 p-2')} aria-label={c.label}>
            {colHead(c, i)}
            {dropZone(c, undefined, 'flex min-h-24 flex-1 flex-col gap-2 rounded-lg p-0.5', 'y', <>{cards(c.key)}{!rowsIn(c.key).length && !dnd.drag && <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">{t('el.board.empty')}</p>}</>)}
            {more(c, i)}
          </section>
        ))}
      </div>
    );
  }

  return (
    <div ref={rootRef} {...part(EL, 'root', parts, cn('@container relative flex flex-col gap-3', className), loading ? 'loading' : dnd.drag ? 'dragging' : undefined)} data-studio={studio} data-variant={variant}>
      {add && (
        <div className="flex justify-end">
          <Link href={add} {...part(EL, 'add', parts, 'inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90')}>
            <Plus className="size-4" aria-hidden />
            {t('el.board.add', { thing: e.label.toLowerCase() })}
          </Link>
        </div>
      )}
      <p id={hintId} className="sr-only">
        {t('el.board.keys')}
      </p>
      {loading ? (
        <div className="flex gap-3">
          {cols.slice(0, 4).map((c) => (
            <div key={c.key} className="h-56 w-72 shrink-0 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
          ))}
        </div>
      ) : (
        body
      )}
      <p className="sr-only" aria-live="assertive">
        {say}
      </p>
      {chooser && (
        <ChooseTransition
          options={chooser.options}
          onPick={(x) => {
            const c = chooser;
            setChooser(null);
            go(c.row, c.from, c.to, x);
          }}
          onCancel={() => setChooser(null)}
        />
      )}
      {dialog && (
        <ActionDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={dialog.transition.label}
          description={dialog.transition.confirm}
          danger={dialog.transition.danger}
          controls={fromTransition(source.entity, dialog.transition).controls}
          note={fromTransition(source.entity, dialog.transition).note}
          record={dialog.row}
          submitLabel={dialog.transition.label}
          onSubmit={async (values, note) => {
            const d = dialog;
            setDialog(null);
            await commit(d.row, d.from, d.to, { action: d.transition.action, note, input: values });
          }}
        />
      )}
    </div>
  );
}

/** A value's colour by where it sits in its list, when the app gives none: low, then rising, then the most pressing. */
function rankTone(i: number, n: number): string {
  if (n < 3) return i === 0 ? 'neutral' : 'primary';
  const r = i / (n - 1);
  return r === 0 ? 'neutral' : r >= 1 ? 'danger' : r >= 0.5 ? 'warning' : 'primary';
}

function withTone(l: { text: string; tone?: string }, values: string[], value: string): { text: string; tone: string } {
  return { text: l.text, tone: l.tone ?? rankTone(values.indexOf(value), values.length) };
}

function ChooseTransition({ options, onPick, onCancel }: { options: TransitionSpec[]; onPick: (x: TransitionSpec) => void; onCancel: () => void }) {
  const first = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => first.current?.focus(), []);
  return (
    <div role="dialog" aria-label={t('el.board.which')} className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 p-4" onKeyDown={(e) => e.key === 'Escape' && onCancel()} onClick={onCancel}>
      <div className="w-full max-w-xs rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-lg" onClick={(e) => e.stopPropagation()}>
        <p className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{t('el.board.which')}</p>
        {options.map((x, i) => (
          <button key={x.action} ref={i === 0 ? first : undefined} type="button" onClick={() => onPick(x)} className="flex w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
            {x.label}
          </button>
        ))}
      </div>
    </div>
  );
}

