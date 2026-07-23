'use client';

/**
 * Advanced single-project Gantt (ported from Workplace Central). A data table
 * (name · % · assignee · start · end · days) beside a bar chart whose labels sit
 * to the right of each bar; smooth curved dependency arrows (dependsOn); item
 * bars drag to move / edge-resize to schedule (unscheduled items are ghost bars
 * that inherit their sprint window); sprint group rows carry a draggable roll-up
 * bar. Weekday-letter header at day zoom, today line, weekend shading, px/day zoom.
 */
import { useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, eachWeekOfInterval, format, parseISO } from 'date-fns';
import { ChevronDown, ChevronRight, Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';
import { KIND_ORDER, type Sprint, type WorkItem, type WorkItemKind } from '@/lib/mock/gantt/schema';
import { bandStyle, Facepile, ganttBar, KIND_ACCENT, KindIcon, sprintProgress } from './gantt-support';

const LEFT_W = 452;
const GRID = 'grid grid-cols-[minmax(0,1fr)_40px_30px_62px_62px_34px] items-center gap-2';
const HEAD_H = 52;
const GROUP_H = 40;
const ROW_H = 38;
const BAR_H = 22;

type Win = { start: Date; end: Date; ghost: boolean };
type Drag = { type: 'item' | 'sprint'; id: string; mode: 'move' | 'l' | 'r'; startX: number; delta: number };
type Row =
  | { type: 'sprint'; sprint: Sprint; items: WorkItem[]; key: string }
  | { type: 'backlog'; items: WorkItem[]; key: string }
  | { type: 'item'; item: WorkItem; key: string };

const isoOf = (d: Date) => format(d, 'yyyy-MM-dd');
const kindRank = (k: WorkItemKind) => KIND_ORDER.indexOf(k);
const donePct = (i: WorkItem) => (i.estimateMinutes && i.remainingMinutes != null ? (i.estimateMinutes - i.remainingMinutes) / i.estimateMinutes : i.state === 'DONE' ? 1 : 0);

function Initials({ name }: { name: string }) {
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-[9px] font-semibold text-foreground" title={name}>
      {name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
    </span>
  );
}

export function AdvancedGantt({
  sprints,
  workItems,
  today,
  accent,
  pxPerDay,
  canEdit,
  onEditItem,
  onRescheduleSprint,
  onScheduleItem,
}: {
  sprints: Sprint[];
  workItems: WorkItem[];
  today: string;
  accent: string;
  pxPerDay: number;
  canEdit: boolean;
  onEditItem: (w: WorkItem) => void;
  onRescheduleSprint: (s: Sprint, startsOn: string, endsOn: string) => void;
  onScheduleItem: (w: WorkItem, startsOn: string, endsOn: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const toggle = (id: string) =>
    setCollapsed((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // ── static layout (independent of drag state — memoized so drag steps and
  // unrelated re-renders don't rebuild rows/axis for hundreds of items) ──
  const layout = useMemo(() => {
    const todayD = parseISO(today);
    const ordered = [...sprints].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    const sprintById = new Map(ordered.map((s) => [s.id, s]));
    const live = workItems.filter((i) => i.state !== 'REMOVED');
    const byId = new Map(live.map((i) => [i.id, i]));

    // axis
    const stamps: number[] = [];
    ordered.forEach((s) => stamps.push(parseISO(s.startsOn).getTime(), parseISO(s.endsOn).getTime()));
    live.forEach((i) => {
      if (i.startsOn) stamps.push(parseISO(i.startsOn).getTime());
      if (i.endsOn) stamps.push(parseISO(i.endsOn).getTime());
    });
    if (stamps.length === 0) stamps.push(todayD.getTime());
    const min = addDays(new Date(Math.min(...stamps)), -3);
    const max = addDays(new Date(Math.max(...stamps)), 4);
    const spanDays = Math.max(1, differenceInCalendarDays(max, min));
    const width = spanDays * pxPerDay;

    // rows
    const rows: Row[] = [];
    for (const s of ordered) {
      const its = live
        .filter((i) => i.sprintId === s.id)
        .sort((a, b) => (a.startsOn ?? '￿').localeCompare(b.startsOn ?? '￿') || kindRank(a.kind) - kindRank(b.kind) || a.title.localeCompare(b.title));
      rows.push({ type: 'sprint', sprint: s, items: its, key: s.id });
      if (!collapsed.has(s.id)) its.forEach((it) => rows.push({ type: 'item', item: it, key: it.id }));
    }
    const backlog = live.filter((i) => !i.sprintId);
    if (backlog.length) {
      rows.push({ type: 'backlog', items: backlog, key: '__backlog' });
      if (!collapsed.has('__backlog')) backlog.forEach((it) => rows.push({ type: 'item', item: it, key: it.id }));
    }

    const heights = rows.map((r) => (r.type === 'item' ? ROW_H : GROUP_H));
    const tops: number[] = [];
    let acc = 0;
    for (const h of heights) {
      tops.push(acc);
      acc += h;
    }
    const totalH = acc;

    // header tiers
    const weeks = eachWeekOfInterval({ start: min, end: max }, { weekStartsOn: 1 });
    const months = eachMonthOfInterval({ start: min, end: max });
    const days = pxPerDay >= 16 ? eachDayOfInterval({ start: min, end: max }) : [];

    return { todayD, ordered, sprintById, live, byId, min, max, spanDays, width, rows, heights, tops, totalH, weeks, months, days };
  }, [sprints, workItems, collapsed, pxPerDay, today]);
  const { todayD, sprintById, byId, min, max, spanDays, width, rows, heights, tops, totalH, weeks, months, days } = layout;
  const xOf = (d: Date) => differenceInCalendarDays(d, min) * pxPerDay;

  const baseWindow = (i: WorkItem): Win => {
    if (i.startsOn && i.endsOn) return { start: parseISO(i.startsOn), end: parseISO(i.endsOn), ghost: false };
    const sp = i.sprintId ? sprintById.get(i.sprintId) : undefined;
    if (sp) return { start: parseISO(sp.startsOn), end: parseISO(sp.endsOn), ghost: true };
    return { start: todayD, end: addDays(todayD, 3), ghost: true };
  };
  const applyDrag = (w: Win, active: boolean): Win => {
    if (!active || !drag || drag.delta === 0) return w;
    let { start, end } = w;
    if (drag.mode === 'move') {
      start = addDays(start, drag.delta);
      end = addDays(end, drag.delta);
    } else if (drag.mode === 'l') {
      start = addDays(start, drag.delta);
      if (start > end) start = end;
    } else {
      end = addDays(end, drag.delta);
      if (end < start) end = start;
    }
    return { start, end, ghost: w.ghost };
  };

  const box = new Map<string, { x: number; w: number; y: number; win: Win }>();
  rows.forEach((r, i) => {
    if (r.type !== 'item') return;
    const win = applyDrag(baseWindow(r.item), drag?.type === 'item' && drag.id === r.item.id);
    const x = xOf(win.start);
    const w = Math.max(pxPerDay, (differenceInCalendarDays(win.end, win.start) + 1) * pxPerDay);
    box.set(r.item.id, { x, w, y: tops[i] + (ROW_H - BAR_H) / 2, win });
  });

  // ── drag ──
  const startDrag = (e: React.PointerEvent, type: 'item' | 'sprint', id: string, onClick: () => void) => {
    if (!canEdit) {
      onClick();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const off = e.clientX - rect.left;
    const mode: Drag['mode'] = off < 8 ? 'l' : off > rect.width - 8 ? 'r' : 'move';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ type, id, mode, startX: e.clientX, delta: 0 });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const delta = Math.round((e.clientX - drag.startX) / pxPerDay);
    if (delta !== drag.delta) setDrag({ ...drag, delta });
  };
  const endItem = (it: WorkItem) => {
    if (!drag) return;
    const moved = drag.delta !== 0;
    const win = applyDrag(baseWindow(it), true);
    setDrag(null);
    if (!moved) onEditItem(it);
    else onScheduleItem(it, isoOf(win.start), isoOf(win.end));
  };
  const endSprint = (s: Sprint) => {
    if (!drag) return;
    const moved = drag.delta !== 0;
    const win = applyDrag({ start: parseISO(s.startsOn), end: parseISO(s.endsOn), ghost: false }, true);
    setDrag(null);
    if (moved && (isoOf(win.start) !== s.startsOn || isoOf(win.end) !== s.endsOn)) onRescheduleSprint(s, isoOf(win.start), isoOf(win.end));
  };

  const dayMode = pxPerDay >= 16;
  const showWeekends = pxPerDay >= 11;

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex">
        {/* ── table ── */}
        <div className="shrink-0 border-r" style={{ width: LEFT_W }}>
          <div className={cn(GRID, 'border-b bg-muted/40 px-3 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground')} style={{ height: HEAD_H }}>
            <span>Item</span>
            <span className="text-right">%</span>
            <span />
            <span>Start</span>
            <span>End</span>
            <span className="text-right">Days</span>
          </div>
          {rows.map((r) => {
            if (r.type !== 'item') {
              const isBacklog = r.type === 'backlog';
              const st = sprintProgress(r.items);
              const open = !collapsed.has(isBacklog ? '__backlog' : r.sprint.id);
              return (
                <div key={r.key} className="flex items-center gap-1.5 border-b bg-muted/25 px-2" style={{ height: GROUP_H }}>
                  <button onClick={() => toggle(isBacklog ? '__backlog' : r.sprint.id)} disabled={r.items.length === 0} className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30">
                    {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  {isBacklog ? (
                    <>
                      <Inbox className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="flex-1 truncate text-[13px] font-semibold text-foreground">Backlog</span>
                      <span className="text-[11px] text-muted-foreground">{r.items.length}</span>
                    </>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-foreground">{r.sprint.name}</div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {format(parseISO(r.sprint.startsOn), 'MMM d')} – {format(parseISO(r.sprint.endsOn), 'MMM d')}
                        </div>
                      </div>
                      {r.items.length > 0 && (
                        <>
                          <Facepile names={st.people} max={2} />
                          <span className="w-9 text-right text-[11px] font-semibold tabular-nums text-foreground">{Math.round(st.pct * 100)}%</span>
                        </>
                      )}
                    </>
                  )}
                </div>
              );
            }
            const it = r.item;
            const win = box.get(it.id)!.win;
            const dayCount = differenceInCalendarDays(win.end, win.start) + 1;
            return (
              <button key={r.key} onClick={() => onEditItem(it)} className={cn(GRID, 'w-full border-b px-3 text-left hover:bg-muted/40')} style={{ height: ROW_H }}>
                <span className="flex min-w-0 items-center gap-1.5 pl-3">
                  <KindIcon kind={it.kind} />
                  <span className="truncate text-[12.5px] text-foreground">{it.title}</span>
                </span>
                <span className="text-right text-[11px] tabular-nums text-muted-foreground">{Math.round(donePct(it) * 100)}%</span>
                <span className="flex justify-center">{it.assignee ? <Initials name={it.assignee.name} /> : <span className="text-muted-foreground/40">—</span>}</span>
                <span className={cn('text-[11px] tabular-nums', win.ghost ? 'text-muted-foreground/60 italic' : 'text-muted-foreground')}>{format(win.start, 'MMM d')}</span>
                <span className={cn('text-[11px] tabular-nums', win.ghost ? 'text-muted-foreground/60 italic' : 'text-muted-foreground')}>{format(win.end, 'MMM d')}</span>
                <span className="text-right text-[11px] tabular-nums text-muted-foreground">{dayCount}</span>
              </button>
            );
          })}
        </div>

        {/* ── chart ── */}
        <div className="flex-1 overflow-x-auto">
          <div style={{ width }} className="relative">
            {/* header */}
            <div className="sticky top-0 z-30 bg-muted/40" style={{ height: HEAD_H }}>
              <div className="relative border-b" style={{ height: HEAD_H / 2 }}>
                {(dayMode ? weeks : months).map((t) => (
                  <span key={t.toISOString()} className="absolute top-1.5 whitespace-nowrap border-l border-border/40 pl-1.5 text-[10px] font-semibold text-muted-foreground" style={{ left: xOf(t), height: HEAD_H / 2 }}>
                    {format(t, dayMode ? 'MMM d' : 'MMMM')}
                  </span>
                ))}
              </div>
              <div className="relative" style={{ height: HEAD_H / 2 }}>
                {dayMode
                  ? days.map((d) => {
                      const wknd = d.getDay() === 0 || d.getDay() === 6;
                      return (
                        <span key={d.toISOString()} className={cn('absolute top-1.5 text-center text-[9px] font-medium uppercase', wknd ? 'text-muted-foreground/40' : 'text-muted-foreground')} style={{ left: xOf(d), width: pxPerDay }}>
                          {format(d, 'EEEEE')}
                        </span>
                      );
                    })
                  : weeks.map((t) => (
                      <span key={t.toISOString()} className="absolute top-1.5 whitespace-nowrap pl-1 text-[9px] tabular-nums text-muted-foreground" style={{ left: xOf(t) }}>
                        {format(t, 'd')}
                      </span>
                    ))}
              </div>
            </div>

            {/* body */}
            <div className="relative" style={{ height: totalH }} onPointerMove={moveDrag}>
              {/* weekend shading */}
              {showWeekends &&
                Array.from({ length: spanDays }).map((_, i) => {
                  const d = addDays(min, i);
                  if (d.getDay() !== 0 && d.getDay() !== 6) return null;
                  return <div key={i} className="absolute inset-y-0 bg-muted/25" style={{ left: i * pxPerDay, width: pxPerDay }} />;
                })}
              {/* week gridlines */}
              {weeks.map((t) => (
                <div key={t.toISOString()} className="absolute inset-y-0 w-px bg-border/40" style={{ left: xOf(t) }} />
              ))}
              {/* row separators */}
              {rows.map((r, i) => (
                <div key={r.key} className={cn('absolute inset-x-0 border-b', r.type !== 'item' && 'bg-muted/15')} style={{ top: tops[i], height: heights[i] }} />
              ))}
              {/* today */}
              {todayD >= min && todayD <= max && (
                <div className="absolute inset-y-0 z-30 w-px bg-foreground/50" style={{ left: xOf(todayD) }}>
                  <span className="absolute left-0 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-foreground/70" />
                </div>
              )}

              {/* dependency arrows (smooth) */}
              <svg className="pointer-events-none absolute inset-0 z-10 overflow-visible" width={width} height={totalH}>
                <defs>
                  <marker id="gantt-arrow" markerWidth="9" markerHeight="9" refX="6.4" refY="4.5" orient="auto">
                    <path d="M1,1.5 L7,4.5 L1,7.5 Z" className="fill-foreground/45" />
                  </marker>
                </defs>
                {rows.map((r) => {
                  if (r.type !== 'item') return null;
                  const to = box.get(r.item.id);
                  if (!to) return null;
                  return (r.item.dependsOn ?? []).map((depId) => {
                    const from = box.get(depId);
                    if (!from || !byId.has(depId)) return null;
                    const x1 = from.x + from.w;
                    const y1 = from.y + BAR_H / 2;
                    const x2 = to.x - 3;
                    const y2 = to.y + BAR_H / 2;
                    // smooth S with a shared vertical control line → horizontal tangents at both ends
                    const midX = Math.max(x1 + 16, x2 - 16);
                    return (
                      <path
                        key={`${depId}-${r.item.id}`}
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        className="stroke-foreground/30"
                        strokeWidth={1.6}
                        markerEnd="url(#gantt-arrow)"
                      />
                    );
                  });
                })}
              </svg>

              {/* bars */}
              {rows.map((r, i) => {
                if (r.type === 'sprint') {
                  const w = applyDrag({ start: parseISO(r.sprint.startsOn), end: parseISO(r.sprint.endsOn), ghost: false }, drag?.type === 'sprint' && drag.id === r.sprint.id);
                  const left = xOf(w.start);
                  const bw = Math.max(pxPerDay, (differenceInCalendarDays(w.end, w.start) + 1) * pxPerDay);
                  const st = sprintProgress(r.items);
                  const dragging = drag?.type === 'sprint' && drag.id === r.sprint.id;
                  return (
                    <div
                      key={r.key}
                      onPointerDown={(e) => startDrag(e, 'sprint', r.sprint.id, () => {})}
                      onPointerMove={moveDrag}
                      onPointerUp={() => endSprint(r.sprint)}
                      title={`${r.sprint.name} · ${format(w.start, 'MMM d')} – ${format(w.end, 'MMM d')}`}
                      style={{ left, width: bw, top: tops[i] + GROUP_H / 2 - 5, ...bandStyle(accent, true) }}
                      className={cn('absolute z-10 flex h-2.5 items-center rounded-full border', canEdit && 'cursor-grab active:cursor-grabbing', dragging && 'z-40 ring-1 ring-foreground/30')}
                    >
                      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.round(st.pct * 100)}%`, backgroundColor: `color-mix(in srgb, var(${accent}) 78%, transparent)` }} />
                    </div>
                  );
                }
                if (r.type !== 'item') return null;
                const b = box.get(r.item.id)!;
                const it = r.item;
                const kacc = KIND_ACCENT[it.kind]; // colour the bar by kind (epic/feature/story/task)
                const dragging = drag?.type === 'item' && drag.id === it.id;
                const done = donePct(it);
                return (
                  <div key={r.key} className="absolute" style={{ left: 0, right: 0, top: b.y, height: BAR_H }}>
                    <div
                      onPointerDown={(e) => startDrag(e, 'item', it.id, () => onEditItem(it))}
                      onPointerMove={moveDrag}
                      onPointerUp={() => endItem(it)}
                      title={`${it.title} · ${format(b.win.start, 'MMM d')} – ${format(b.win.end, 'MMM d')}${b.win.ghost ? ' (unscheduled)' : ''}`}
                      style={{ left: b.x, width: b.w, ...(b.win.ghost ? bandStyle(kacc, false) : ganttBar(kacc)) }}
                      className={cn(
                        'group absolute inset-y-0 flex items-center gap-1 overflow-hidden rounded-md border pl-1',
                        canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                        b.win.ghost && 'border-dashed opacity-70',
                        dragging ? 'z-40 shadow-md ring-1 ring-foreground/25' : 'z-20',
                      )}
                    >
                      <div className="absolute inset-y-0 left-0" style={{ width: `${Math.round(done * 100)}%`, backgroundColor: `color-mix(in srgb, var(${kacc}) 82%, transparent)` }} />
                      {it.assignee && (
                        <span className="relative z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-card text-[8px] font-semibold" title={it.assignee.name}>
                          {it.assignee.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                        </span>
                      )}
                    </div>
                    {/* label to the right of the bar */}
                    <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] text-foreground" style={{ left: b.x + b.w + 8 }}>
                      {it.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
