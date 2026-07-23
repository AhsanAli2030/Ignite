'use client';

/**
 * Self-contained display + schedule helpers for the Gantt (ported from the
 * Workplace Central projects module). Kind identity is icon-led + neutral;
 * colour comes from the theme-aware --chart-* palette so bars flip with
 * light/dark and track the active preset.
 */

import type { CSSProperties } from 'react';
import { Box, Bug, FileText, Layers, SquareCheck, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkItem, WorkItemKind } from '@/lib/mock/gantt/schema';

export const KIND_META: Record<WorkItemKind, { label: string; icon: LucideIcon }> = {
  EPIC: { label: 'Epic', icon: Layers },
  FEATURE: { label: 'Feature', icon: Box },
  STORY: { label: 'Story', icon: FileText },
  TASK: { label: 'Task', icon: SquareCheck },
  BUG: { label: 'Bug', icon: Bug },
};

const KIND_ICON_TONE: Record<WorkItemKind, string> = {
  EPIC: 'text-foreground',
  FEATURE: 'text-foreground/80',
  STORY: 'text-muted-foreground',
  TASK: 'text-muted-foreground',
  BUG: 'text-muted-foreground',
};

export function KindIcon({ kind, className }: { kind: WorkItemKind; className?: string }) {
  const Icon = KIND_META[kind].icon;
  return <Icon className={cn('h-3.5 w-3.5 shrink-0', KIND_ICON_TONE[kind], className)} />;
}

/** A theme-aware chart hue per kind — colours the Gantt bar. */
export const KIND_ACCENT: Record<WorkItemKind, string> = {
  EPIC: '--chart-4',
  FEATURE: '--chart-1',
  STORY: '--chart-2',
  TASK: '--chart-3',
  BUG: '--chart-5',
};

/** Tinted band fill + border from an accent var (sprint roll-up / ghost bars). */
export function bandStyle(varName: string, strong = false): CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, var(${varName}) ${strong ? 42 : 30}%, transparent)`,
    borderColor: `color-mix(in srgb, var(${varName}) ${strong ? 70 : 52}%, transparent)`,
  };
}

/** Bolder, saturated fill for scheduled task bars. */
export function ganttBar(varName: string): CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, var(${varName}) 48%, transparent)`,
    borderColor: `color-mix(in srgb, var(${varName}) 72%, transparent)`,
  };
}

/** Aggregate completion (estimate−remaining) and the distinct people on a sprint. */
export function sprintProgress(items: WorkItem[]): { pct: number; people: string[]; count: number } {
  const est = items.reduce((s, i) => s + (i.estimateMinutes ?? 0), 0);
  const rem = items.reduce((s, i) => s + (i.remainingMinutes ?? 0), 0);
  const pct = est > 0 ? (est - rem) / est : items.length > 0 && items.every((i) => i.state === 'DONE') ? 1 : 0;
  const people = new Map<string, string>();
  items.forEach((i) => i.assignee && people.set(i.assignee.id, i.assignee.name));
  return { pct: Math.max(0, Math.min(1, pct)), people: [...people.values()], count: items.length };
}

/** Overlapping initials avatars for the people on a sprint. */
export function Facepile({ names, max = 3 }: { names: string[]; max?: number }) {
  if (names.length === 0) return null;
  return (
    <div className="flex items-center">
      {names.slice(0, max).map((n, i) => (
        <span
          key={n}
          style={{ marginLeft: i === 0 ? 0 : -6, zIndex: max - i }}
          title={n}
          className="flex h-5 w-5 items-center justify-center rounded-full border border-card bg-secondary text-[8px] font-semibold text-foreground"
        >
          {n.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
        </span>
      ))}
      {names.length > max && <span className="ml-1 text-[10px] text-muted-foreground">+{names.length - max}</span>}
    </div>
  );
}
