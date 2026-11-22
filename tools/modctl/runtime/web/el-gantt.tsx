'use client';

/**
 * gantt: records with a start and an end, as bars on a time axis, with the links between them.
 *
 * Three layouts with their own shape:
 *   table    a grid of columns (name, dates, whatever is given) beside the bars, one row per record, grouped;
 *   lanes    one row per group (a person, a room), bars packed so none overlap, the name inside the bar;
 *   roadmap  bands per group, slim pill bars named beside them, milestones as diamonds, months and quarters.
 *
 * Arrows go from what a record waits on to the record; one that starts before what it waits on ends is marked late.
 * The critical path (the longest chain of waiting) can be lit. Who may change the dates drags a bar to move it, or its
 * ends to change them; the keyboard nudges a focused bar a day at a time. The window loads what overlaps it, so a long
 * piece of work that began earlier is still drawn.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Route } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { addDays, dayDate, daysBetween, formatDay, initials, part, tintOf, TONE, toDay, today, type Day, type ElBase } from './el-kit';
import { enumLabel } from './format';
import { entity as entitySpec, hasAny, SPEC } from './spec';
import { t } from './text';
import { locale, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface GanttProps extends ElBase {
  source: ViewQuery;
  start: string;
  end?: string;
  title?: (row: ViewRow) => React.ReactNode;
  /** the field rows are grouped by (table, roadmap) or that names a lane (lanes) */
  group?: string;
  progress?: (row: ViewRow) => unknown;
  milestone?: (row: ViewRow) => unknown;
  /** the links: an entity whose two relations say which record waits on which */
  links?: { entity: string; from: string; to: string };
  /** an enum field that colours the bars (default: the workflow's state) */
  color?: string;
  columns?: { label: string; value: (row: ViewRow) => React.ReactNode }[];
  to?: (row: ViewRow) => string | undefined;
  editable?: boolean;
  zoom?: 'day' | 'week' | 'month' | 'quarter';
  live?: number;
}

const EL = 'gantt';
const SCALE: Record<string, { px: number; days: number; back: number }> = {
  day: { px: 36, days: 28, back: 5 },
  week: { px: 16, days: 98, back: 21 },
  month: { px: 5, days: 300, back: 60 },
  quarter: { px: 2, days: 400, back: 90 },
};
const ROW = { table: 40, lanes: 34, roadmap: 30 } as const;

interface Bar {
  row: ViewRow;
  id: string;
  start: Day;
  end: Day;
  group: string;
  groupLabel: string;
  milestone: boolean;
  pct?: number;
  tone: string;
  y: number;
  lane: number;
}

export function ElGantt(props: GanttProps) {
  const { v, variant = 'table', studio, parts, className, source, start, end, title, group, progress, milestone, links, color, columns, to, editable = true, zoom: zoomProp, live } = props;
  const qc = useQueryClient();
  const router = useRouter();
  const e = entitySpec(source.entity);
  const [zoom, setZoom] = React.useState<keyof typeof SCALE>(zoomProp ?? (variant === 'roadmap' ? 'month' : 'week'));
  const sc = SCALE[zoom];
  const [anchor, setAnchor] = React.useState<Day>(() => addDays(today(), -sc.back));
  React.useEffect(() => setAnchor(addDays(today(), -SCALE[zoom].back)), [zoom]);
  const from = anchor;
  const days = sc.days;
  const px = sc.px;
  const width = days * px;
  const [critical, setCritical] = React.useState(false);
  const [say, setSay] = React.useState('');
  const [hover, setHover] = React.useState<string | null>(null);
  const scroller = React.useRef<HTMLDivElement>(null);

  const list = useViewList({ ...source, range: { from: `${from}T00:00:00Z`, days, by: start, end }, limit: 500, live });
  const rows = list.rows;
  const ids = rows.map((r) => r.id as string).slice(0, 200);
  const linkE = links ? entitySpec(links.entity) : undefined;
  const fromFk = linkE?.fields[links!.from]?.fk ?? `${links?.from}Id`;
  const toFk = linkE?.fields[links!.to]?.fk ?? `${links?.to}Id`;
  const linkRows = useViewList(links && ids.length ? { entity: links.entity, query: { [fromFk]: ids }, limit: 500, live } : null).rows;

  // what is being dragged: the bar, which part, and how many days so far
  const [held, setHeld] = React.useState<{ id: string; mode: 'move' | 'start' | 'end'; dx: number; x0: number } | null>(null);
  const [pending, setPending] = React.useState<Record<string, { start: Day; end: Day }>>({});
  const canEdit = editable && hasAny(v.roles, e.access.update) && !e.fields[start]?.system && (!end || !e.fields[end]?.system);

  const wfName = e.workflow;
  const toneOf = (r: ViewRow): string => {
    if (color) {
      const vals = e.fields[color]?.values ?? [];
      const l = enumLabel(source.entity, color, String(r[color] ?? ''));
      if (l.tone) return l.tone;
      const i = vals.indexOf(String(r[color]));
      return i < 0 ? 'primary' : ['neutral', 'primary', 'warning', 'danger', 'success'][Math.min(4, Math.round((i / Math.max(1, vals.length - 1)) * 3))];
    }
    if (wfName && r.state) {
      const own = SPEC.labels.states[wfName]?.[String(r.state)];
      if (own?.tone) return own.tone;
      if (SPEC.workflows[wfName]?.final.includes(String(r.state))) return 'success';
      return SPEC.workflows[wfName]?.initial === r.state ? 'neutral' : 'primary';
    }
    return 'primary';
  };
  const groupOf = (r: ViewRow): [string, string] => {
    if (!group) return ['', ''];
    const f = e.fields[group];
    if (f?.type === 'relation') return [String(r[f.fk!] ?? ''), String((r[group] as ViewRow | undefined)?._label ?? t('el.gantt.none'))];
    if (f?.type === 'enum') return [String(r[group] ?? ''), r[group] ? enumLabel(source.entity, group, String(r[group])).text : t('el.gantt.none')];
    return [String(r[group] ?? ''), String(r[group] ?? '') || t('el.gantt.none')];
  };

  // bars, laid out: by group then start; in lanes, packed into as few rows as fit
  const { bars, groups, height } = React.useMemo(() => {
    const raw = rows
      .map((r) => {
        const p = pending[r.id];
        const s = p?.start ?? toDay(r[start]);
        const en = p?.end ?? (end ? (toDay(r[end]) ?? s) : s);
        if (!s) return null;
        const [g, gl] = groupOf(r);
        const isMilestone = !!milestone?.(r) || (!!en && s === en && variant === 'roadmap');
        return { row: r, id: r.id as string, start: s, end: en && en >= s ? en : s, group: g, groupLabel: gl, milestone: isMilestone, pct: progress ? Math.max(0, Math.min(100, Number(progress(r) ?? 0))) : undefined, tone: toneOf(r), y: 0, lane: 0 } as Bar;
      })
      .filter((b): b is Bar => !!b)
      .sort((a, b) => a.groupLabel.localeCompare(b.groupLabel) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    const order: { key: string; label: string; y: number; h: number }[] = [];
    let y = 0;
    const rowH = ROW[variant as keyof typeof ROW] ?? 36;
    if (variant === 'lanes') {
      const byGroup = new Map<string, Bar[]>();
      for (const b of raw) byGroup.set(b.group, [...(byGroup.get(b.group) ?? []), b]);
      for (const [key, list] of byGroup) {
        const ends: Day[] = [];
        for (const b of list) {
          let lane = ends.findIndex((x) => x < b.start);
          if (lane < 0) lane = ends.length;
          ends[lane] = b.end;
          b.lane = lane;
          b.y = y + lane * rowH;
        }
        const h = Math.max(1, ends.length) * rowH + 8;
        order.push({ key, label: list[0].groupLabel, y, h });
        y += h;
      }
    } else {
      let last: string | null = null;
      for (const b of raw) {
        if (group && b.group !== last) {
          order.push({ key: b.group, label: b.groupLabel, y, h: 28 });
          y += 28;
          last = b.group;
        }
        b.y = y;
        y += rowH;
      }
    }
    return { bars: raw, groups: order, height: y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, pending, variant, group, start, end]);

  const byId = React.useMemo(() => new Map(bars.map((b) => [b.id, b])), [bars]);
  const deps = React.useMemo(
    () =>
      linkRows
        .map((l) => ({ id: l.id as string, waits: String(l[fromFk] ?? ''), on: String(l[toFk] ?? '') }))
        .filter((l) => byId.has(l.waits) && byId.has(l.on)),
    [linkRows, byId, fromFk, toFk],
  );

  // the longest chain of waiting, by days of work: lit when asked
  const path = React.useMemo(() => {
    if (!critical || !deps.length) return new Set<string>();
    const blockers = new Map<string, string[]>();
    for (const d of deps) blockers.set(d.waits, [...(blockers.get(d.waits) ?? []), d.on]);
    const best = new Map<string, { len: number; prev?: string }>();
    const visit = (id: string, seen = new Set<string>()): number => {
      const have = best.get(id);
      if (have) return have.len;
      if (seen.has(id)) return 0;
      seen.add(id);
      const b = byId.get(id)!;
      let top = 0;
      let prev: string | undefined;
      for (const p of blockers.get(id) ?? []) {
        const l = visit(p, seen);
        if (l > top) {
          top = l;
          prev = p;
        }
      }
      const len = top + daysBetween(b.start, b.end) + 1;
      best.set(id, { len, prev });
      return len;
    };
    let tip: string | undefined;
    let longest = 0;
    for (const b of bars) {
      const l = visit(b.id);
      if (l > longest) {
        longest = l;
        tip = b.id;
      }
    }
    const out = new Set<string>();
    for (let id = tip; id; id = best.get(id)?.prev) out.add(id);
    return out;
  }, [critical, deps, bars, byId]);

  const xOf = (d: Day) => daysBetween(from, d) * px;
  const todayX = xOf(today());

  // days and months along the top
  const ticks = React.useMemo(() => {
    const out: { x: number; label: string; major: boolean }[] = [];
    for (let i = 0; i <= days; i++) {
      const d = addDays(from, i);
      const date = dayDate(d);
      const first = date.getUTCDate() === 1;
      const monday = date.getUTCDay() === 1;
      if (zoom === 'day') out.push({ x: i * px, label: String(date.getUTCDate()), major: first });
      else if (zoom === 'week' && monday) out.push({ x: i * px, label: formatDay(d, { day: 'numeric', month: 'short' }), major: first });
      else if ((zoom === 'month' || zoom === 'quarter') && first) out.push({ x: i * px, label: date.toLocaleDateString(locale(), { month: zoom === 'quarter' ? 'short' : 'long', timeZone: 'UTC' }), major: date.getUTCMonth() % 3 === 0 });
    }
    return out;
  }, [from, days, px, zoom]);
  const months = React.useMemo(() => {
    const out: { x: number; w: number; label: string }[] = [];
    let i = 0;
    while (i < days) {
      const d = dayDate(addDays(from, i));
      const next = new Date(Date.UTC(d.getUTCFullYear(), zoom === 'quarter' || zoom === 'month' ? 12 : d.getUTCMonth() + 1, 1));
      const span = Math.min(days - i, Math.round((next.getTime() - d.getTime()) / 86_400_000));
      out.push({ x: i * px, w: span * px, label: zoom === 'quarter' || zoom === 'month' ? String(d.getUTCFullYear()) : d.toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
      i += Math.max(1, span);
    }
    return out;
  }, [from, days, px, zoom]);

  const save = async (b: Bar, s: Day, en: Day) => {
    setPending((p) => ({ ...p, [b.id]: { start: s, end: en } }));
    const asField = (field: string | undefined, d: Day, old: unknown) => {
      if (!field) return undefined;
      if (e.fields[field]?.type === 'datetime') {
        const o = old ? new Date(String(old)) : null;
        const at = dayDate(d);
        if (o) at.setUTCHours(o.getUTCHours(), o.getUTCMinutes());
        return at.toISOString();
      }
      return d;
    };
    try {
      await api.update(source.entity, b.id, { [start]: asField(start, s, b.row[start]), ...(end ? { [end]: asField(end, en, b.row[end]) } : {}) });
      setSay(t('el.gantt.moved', { name: String(b.row._label ?? ''), from: formatDay(s), to: formatDay(en) }));
    } catch (err) {
      toast.error(errorMessage(err));
      setSay(errorMessage(err));
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      setPending((p) => {
        const x = { ...p };
        delete x[b.id];
        return x;
      });
    }
  };

  React.useEffect(() => {
    if (!held) return;
    const move = (ev: PointerEvent) => setHeld((h) => (h ? { ...h, dx: Math.round((ev.clientX - h.x0) / px) } : h));
    const up = () => {
      setHeld((h) => {
        if (h && h.dx !== 0) {
          const b = byId.get(h.id);
          if (b) {
            const s = h.mode === 'end' ? b.start : addDays(b.start, h.dx);
            let en = h.mode === 'start' ? b.end : addDays(b.end, h.dx);
            if (en < s) en = s;
            void save(b, h.mode === 'start' && s > b.end ? b.end : s, en);
          }
        }
        return null;
      });
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && setHeld(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held?.id, held?.mode, px, byId]);

  const shown = (b: Bar) => {
    if (!held || held.id !== b.id) return { s: b.start, e: b.end };
    const s = held.mode === 'end' ? b.start : addDays(b.start, held.dx);
    const en = held.mode === 'start' ? b.end : addDays(b.end, held.dx);
    return { s: s > en ? en : s, e: en < s ? s : en };
  };

  const onBarKey = (b: Bar, ev: React.KeyboardEvent) => {
    const href = to?.(b.row);
    if (ev.key === 'Enter' && href) return router.push(href);
    if (!canEdit || !(ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') || !ev.altKey) return;
    ev.preventDefault();
    const step = ev.key === 'ArrowRight' ? 1 : -1;
    if (ev.shiftKey) {
      const en = addDays(b.end, step);
      if (en >= b.start) void save(b, b.start, en);
    } else void save(b, addDays(b.start, step), addDays(b.end, step));
  };

  const rowH = ROW[variant as keyof typeof ROW] ?? 36;
  const barH = variant === 'roadmap' ? 14 : variant === 'lanes' ? 24 : 22;
  // a table always has columns beside its names: the ones given, or the dates and how far along
  const cols = variant === 'table' ? (columns?.length ? columns : [{ label: t('el.gantt.starts'), value: (r: ViewRow) => formatDay(toDay(r[start])) }, ...(end ? [{ label: t('el.gantt.ends'), value: (r: ViewRow) => formatDay(toDay(r[end])) }] : []), ...(progress ? [{ label: t('el.gantt.progress'), value: (r: ViewRow) => `${Math.round(Number(progress(r) ?? 0))}%` }] : [])]) : [];
  const pane = variant === 'table' ? 180 + cols.length * 104 : variant === 'lanes' ? 180 : 220;

  const barNode = (b: Bar) => {
    const { s, e: en } = shown(b);
    const x = xOf(s);
    const w = Math.max(px, (daysBetween(s, en) + 1) * px);
    const tone = TONE[b.tone] ?? TONE.primary;
    const lit = critical && path.has(b.id);
    const dim = critical && path.size > 0 && !lit;
    const late = deps.some((d) => d.waits === b.id && byId.get(d.on)!.end >= b.start);
    const top = b.y + (rowH - barH) / 2;
    const name = String(b.row._label ?? '');
    const label = `${name}, ${formatDay(b.start)} – ${formatDay(b.end)}${b.pct !== undefined ? `, ${t('el.gantt.done', { n: b.pct })}` : ''}${late ? `, ${t('el.gantt.late')}` : ''}`;
    if (b.milestone) {
      return (
        <button key={b.id} type="button" aria-label={label} onKeyDown={(ev) => onBarKey(b, ev)} onClick={() => to?.(b.row) && router.push(to(b.row)!)} onMouseEnter={() => setHover(b.id)} onMouseLeave={() => setHover(null)} {...part(EL, 'milestone', parts, 'absolute flex items-center gap-2 outline-none focus-visible:[&>span:first-child]:ring-2 focus-visible:[&>span:first-child]:ring-ring', lit ? 'critical' : undefined)} style={{ left: x - 7 + px / 2, top: b.y + rowH / 2 - 7 }}>
          <span className={cn('block size-3.5 rotate-45 rounded-[2px] ring-offset-2 ring-offset-background', tone.fill, dim && 'opacity-30')} />
          <span className="whitespace-nowrap text-xs font-medium text-foreground">{name}</span>
        </button>
      );
    }
    const inside = variant === 'lanes' || (variant === 'table' && w > 120);
    return (
      <div
        key={b.id}
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-roledescription={canEdit ? t('el.gantt.bar') : undefined}
        onKeyDown={(ev) => onBarKey(b, ev)}
        onPointerDown={(ev) => {
          if (!canEdit || ev.button !== 0) return;
          const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
          const mode = ev.clientX - r.left < 7 ? 'start' : r.right - ev.clientX < 7 ? 'end' : 'move';
          ev.preventDefault();
          setHeld({ id: b.id, mode, dx: 0, x0: ev.clientX });
        }}
        onDoubleClick={() => to?.(b.row) && router.push(to(b.row)!)}
        onMouseEnter={() => setHover(b.id)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(b.id)}
        onBlur={() => setHover(null)}
        {...part(
          EL,
          'bar',
          parts,
          cn(
            'group absolute flex select-none items-center overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
            variant === 'roadmap' ? 'rounded-full' : 'rounded-md',
            canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
            tone.fill,
            dim && 'opacity-30',
            lit && 'ring-2 ring-foreground ring-offset-1 ring-offset-background',
            late && !lit && 'ring-2 ring-danger',
            pending[b.id] && 'animate-pulse motion-reduce:animate-none',
          ),
          held?.id === b.id ? 'held' : lit ? 'critical' : late ? 'late' : undefined,
        )}
        style={{ left: x, width: w, top, height: barH }}
      >
        {b.pct !== undefined && b.pct < 100 && <span {...part(EL, 'rest', parts, 'absolute inset-y-0 right-0 bg-background/45')} style={{ width: `${100 - b.pct}%` }} aria-hidden />}
        {inside && (
          // a bar that began before the window keeps its name in view
          <span className="relative flex min-w-0 pr-1" style={{ paddingLeft: Math.max(4, -x + 4) }}>
            <span title={name} {...part(EL, 'barName', parts, 'truncate rounded-sm bg-background/90 px-1.5 text-[11px] font-semibold leading-4 text-foreground')}>{name}</span>
          </span>
        )}
        {canEdit && (
          <>
            <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-foreground/0 group-hover:bg-foreground/15" aria-hidden />
            <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-foreground/0 group-hover:bg-foreground/15" aria-hidden />
          </>
        )}
      </div>
    );
  };

  const outsideLabels = variant === 'roadmap'
    ? bars.filter((b) => !b.milestone).map((b) => {
        const { s, e: en } = shown(b);
        return (
          <span key={`l-${b.id}`} {...part(EL, 'barLabel', parts, 'pointer-events-none absolute whitespace-nowrap text-xs font-medium text-foreground')} style={{ left: xOf(en) + px + 6, top: b.y + rowH / 2 - 8 }}>
            {String(b.row._label ?? '')}
            {b.pct !== undefined && <span className="ml-1.5 font-normal text-muted-foreground">{b.pct}%</span>}
          </span>
        );
      })
    : variant === 'table'
      ? bars.filter((b) => !b.milestone && (daysBetween(b.start, b.end) + 1) * px <= 120).map((b) => (
          <span key={`l-${b.id}`} className="pointer-events-none absolute whitespace-nowrap text-xs text-muted-foreground" style={{ left: xOf(shown(b).e) + px + 6, top: b.y + rowH / 2 - 8 }}>
            {String(b.row._label ?? '')}
          </span>
        ))
      : null;

  const arrows = deps.map((d) => {
    const a = byId.get(d.on)!;
    const b = byId.get(d.waits)!;
    const sa = shown(a);
    const sb = shown(b);
    const x1 = xOf(sa.e) + px;
    const y1 = a.y + rowH / 2;
    const x2 = xOf(sb.s);
    const y2 = b.y + rowH / 2;
    const late = sa.e >= sb.s;
    const lit = critical && path.has(a.id) && path.has(b.id);
    const near = hover === a.id || hover === b.id;
    // packed lanes put linked bars far apart: there the links show for the bar in hand, or on the critical path
    if (variant === 'lanes' && !near && !lit) return null;
    const mid = Math.max(x1 + 10, Math.min(x2 - 10, x1 + 14));
    const dpath = x2 - x1 >= 20 ? `M${x1},${y1} H${mid} V${y2} H${x2 - 2}` : `M${x1},${y1} h10 V${(y1 + y2) / 2} H${x2 - 12} V${y2} H${x2 - 2}`;
    return (
      <path
        key={d.id}
        d={dpath}
        {...part(EL, 'link', parts, cn('fill-none', late ? 'stroke-danger' : lit ? 'stroke-foreground' : near ? 'stroke-primary' : 'stroke-muted-foreground/60'), late ? 'late' : lit ? 'critical' : undefined)}
        strokeWidth={lit || near || late ? 1.75 : 1.25}
        markerEnd={`url(#${late ? 'gantt-arrow-late' : 'gantt-arrow'})`}
      />
    );
  });

  const head = (
    <div {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
      <div className="inline-flex items-center rounded-lg border border-border">
        <button type="button" onClick={() => setAnchor((a) => addDays(a, -Math.round(days / 3)))} className="rounded-l-lg p-1.5 hover:bg-muted" aria-label={t('el.gantt.earlier')}>
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={() => setAnchor(addDays(today(), -sc.back))} className="border-x border-border px-3 py-1 text-sm font-medium hover:bg-muted">
          {t('el.gantt.today')}
        </button>
        <button type="button" onClick={() => setAnchor((a) => addDays(a, Math.round(days / 3)))} className="rounded-r-lg p-1.5 hover:bg-muted" aria-label={t('el.gantt.later')}>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <span className="text-sm font-medium text-foreground">
        {formatDay(from, { month: 'short', day: 'numeric', year: 'numeric' })} – {formatDay(addDays(from, days), { month: 'short', day: 'numeric', year: 'numeric' })}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {links && (
          <button type="button" aria-pressed={critical} onClick={() => setCritical((c) => !c)} {...part(EL, 'critical', parts, cn('inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-medium', critical ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border hover:bg-muted'))}>
            <Route className="size-4" aria-hidden />
            {t('el.gantt.critical')}
          </button>
        )}
        <div role="radiogroup" aria-label={t('el.gantt.zoom')} {...part(EL, 'zoom', parts, 'inline-flex rounded-lg bg-muted p-0.5 text-sm')}>
          {(['day', 'week', 'month', 'quarter'] as const).map((z) => (
            <button key={z} type="button" role="radio" aria-checked={zoom === z} onClick={() => setZoom(z)} className={cn('rounded-md px-2.5 py-1 font-medium', zoom === z ? 'bg-background font-semibold text-foreground shadow-sm' : 'text-foreground hover:bg-background/60')}>
              {z === 'day' ? t('el.gantt.day') : z === 'week' ? t('el.gantt.week') : z === 'month' ? t('el.gantt.month') : t('el.gantt.quarter')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const side = (
    <div {...part(EL, 'side', parts, 'sticky left-0 z-20 shrink-0 border-r border-border bg-card')} style={{ width: pane }}>
      <div className="sticky top-0 z-10 flex h-14 items-end border-b border-border bg-card px-3 pb-2 text-xs font-semibold text-muted-foreground">
        {variant === 'table' ? (
          <div className="grid w-full gap-2" style={{ gridTemplateColumns: `1fr ${cols.map(() => '96px').join(' ')}` }}>
            <span>{e.label}</span>
            {cols.map((c) => (
              <span key={c.label} className="truncate">
                {c.label}
              </span>
            ))}
          </div>
        ) : (
          <span>{group ? (e.fields[group]?.label ?? '') : e.plural}</span>
        )}
      </div>
      <div className="relative" style={{ height }}>
        {variant !== 'lanes' &&
          groups.map((g) => (
            <div key={`g-${g.key}`} {...part(EL, 'group', parts, 'absolute inset-x-0 flex items-center gap-2 bg-muted/60 px-3 text-xs font-semibold text-foreground')} style={{ top: g.y, height: g.h }}>
              {g.label}
            </div>
          ))}
        {variant === 'lanes'
          ? groups.map((g) => (
              <div key={`g-${g.key}`} {...part(EL, 'lane', parts, 'absolute inset-x-0 flex items-start gap-2 border-b border-border px-3 pt-2')} style={{ top: g.y, height: g.h }}>
                <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-foreground', tintOf(g.label))}>{initials(g.label)}</span>
                <span title={g.label} className="truncate text-sm font-medium text-foreground">{g.label}</span>
              </div>
            ))
          : bars.map((b) => {
              const href = to?.(b.row);
              const name = title ? title(b.row) : String(b.row._label ?? '');
              return (
                <div key={`r-${b.id}`} {...part(EL, 'row', parts, cn('absolute inset-x-0 grid items-center gap-2 border-b border-border/60 px-3 text-sm', hover === b.id && 'bg-muted/50'))} style={{ top: b.y, height: rowH, gridTemplateColumns: variant === 'table' ? `1fr ${cols.map(() => '96px').join(' ')}` : '1fr' }} onMouseEnter={() => setHover(b.id)} onMouseLeave={() => setHover(null)}>
                  <span className={cn('flex min-w-0 items-center gap-2', variant === 'roadmap' && 'text-xs')}>
                    <span className={cn('size-2 shrink-0 rounded-full', (TONE[b.tone] ?? TONE.primary).fill, b.milestone && 'rotate-45 rounded-[1px]')} aria-hidden />
                    {href ? (
                      <Link href={href} title={typeof name === 'string' ? name : undefined} className="truncate font-medium text-foreground hover:underline">
                        {name}
                      </Link>
                    ) : (
                      <span title={typeof name === 'string' ? name : undefined} className="truncate font-medium text-foreground">{name}</span>
                    )}
                  </span>
                  {variant === 'table' &&
                    cols.map((c) => (
                      <span key={c.label} title={typeof c.value(b.row) === 'string' ? String(c.value(b.row)) : undefined} className="truncate text-xs text-foreground">
                        {c.value(b.row)}
                      </span>
                    ))}
                </div>
              );
            })}
      </div>
    </div>
  );

  const weekends = zoom === 'day' || zoom === 'week';
  const chart = (
    <div className="relative" style={{ width }}>
      <div className="sticky top-0 z-10 h-14 border-b border-border bg-card">
        {months.map((m) => (
          <span key={m.x} className="absolute top-1.5 truncate border-l border-border px-2 text-xs font-semibold text-foreground" style={{ left: m.x, width: m.w }}>
            {m.label}
          </span>
        ))}
        {ticks.map((k) => (
          <span key={k.x} {...part(EL, 'tick', parts, cn('absolute bottom-1.5 px-1 text-[11px] tabular-nums', k.major ? 'font-semibold text-foreground' : 'text-muted-foreground'))} style={{ left: k.x }}>
            {k.label}
          </span>
        ))}
      </div>
      <div className="relative" style={{ height: Math.max(height, 120) }}>
        {/* the days behind the bars: weekends shaded, months ruled */}
        <svg className="pointer-events-none absolute inset-0" width={width} height={Math.max(height, 120)} aria-hidden>
          {weekends &&
            Array.from({ length: days }, (_, i) => {
              const dow = dayDate(addDays(from, i)).getUTCDay();
              return dow === 0 || dow === 6 ? <rect key={i} x={i * px} y={0} width={px} height="100%" className="fill-muted/60" /> : null;
            })}
          {ticks.map((k) => (
            <line key={k.x} x1={k.x} x2={k.x} y1={0} y2="100%" className={k.major ? 'stroke-border' : 'stroke-border/40'} />
          ))}
          {variant !== 'lanes' && groups.map((g) => <rect key={g.key} x={0} y={g.y} width={width} height={g.h} className="fill-muted/40" />)}
          {variant === 'lanes' && groups.map((g) => <line key={g.key} x1={0} x2={width} y1={g.y + g.h} y2={g.y + g.h} className="stroke-border" />)}
        </svg>
        {todayX >= 0 && todayX <= width && (
          <div {...part(EL, 'today', parts, 'pointer-events-none absolute inset-y-0 z-[5] w-px bg-danger')} style={{ left: todayX + px / 2 }}>
            <span className="absolute -top-px left-1/2 -translate-x-1/2 rounded-b bg-danger px-1 text-[9px] font-semibold text-white">{t('el.gantt.now')}</span>
          </div>
        )}
        <svg className="pointer-events-none absolute inset-0 z-[6] overflow-visible" width={width} height={Math.max(height, 120)} aria-hidden>
          <defs>
            <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground" />
            </marker>
            <marker id="gantt-arrow-late" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className="fill-danger" />
            </marker>
          </defs>
          {arrows}
        </svg>
        <div className="absolute inset-0 z-[7]">
          {variant === 'roadmap' &&
            groups.map((g) => {
              // each group's span, rolled up from its records: a bracket on its band
              const mine = bars.filter((b) => b.group === g.key);
              if (!mine.length) return null;
              const s0 = mine.reduce((m, b) => (shown(b).s < m ? shown(b).s : m), shown(mine[0]).s);
              const e0 = mine.reduce((m, b) => (shown(b).e > m ? shown(b).e : m), shown(mine[0]).e);
              const x = xOf(s0);
              const w = Math.max(px, (daysBetween(s0, e0) + 1) * px);
              const done = mine.filter((b) => b.pct !== undefined).length ? Math.round(mine.reduce((t, b) => t + (b.pct ?? 0), 0) / mine.length) : undefined;
              return (
                <div key={`s-${g.key}`} {...part(EL, 'summary', parts, 'pointer-events-none absolute flex items-center')} style={{ left: x, width: w, top: g.y + g.h / 2 - 5, height: 10 }} aria-hidden>
                  <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-sm bg-foreground/70" />
                  <span className="absolute left-0 top-0 h-full w-1.5 rounded-sm bg-foreground/70" />
                  <span className="absolute right-0 top-0 h-full w-1.5 rounded-sm bg-foreground/70" />
                  {done !== undefined && <span className="absolute left-full ml-2 whitespace-nowrap text-[11px] font-semibold text-foreground">{t('el.gantt.done', { n: done })}</span>}
                </div>
              );
            })}
          {bars.map(barNode)}
          {outsideLabels}
        </div>
      </div>
    </div>
  );

  return (
    <div {...part(EL, 'root', parts, cn('@container flex flex-col gap-3', className), list.loading ? 'loading' : held ? 'dragging' : undefined)} data-studio={studio} data-variant={variant}>
      {head}
      <div ref={scroller} {...part(EL, 'frame', parts, 'relative max-h-[70vh] overflow-auto rounded-xl border border-border bg-card')}>
        {list.loading ? (
          <div className="h-64 animate-pulse bg-muted motion-reduce:animate-none" />
        ) : bars.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">{t('el.gantt.empty')}</p>
        ) : (
          <div className="flex min-w-max">
            {side}
            {chart}
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
      {canEdit && <p className="text-xs text-muted-foreground">{t('el.gantt.hint')}</p>}
    </div>
  );
}

