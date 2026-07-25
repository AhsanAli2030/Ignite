'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { PencilLine, ZoomIn, ZoomOut } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { GanttState, RescheduleInput, Sprint, WorkItem, WorkItemState } from '@/lib/mock/gantt/schema';
import { AdvancedGantt } from './advanced-gantt';
import { KIND_META, KindIcon } from './gantt-support';

const KEY = ['gantt'] as const;
const TODAY = '2026-07-23';
const ACCENT = '--primary';
const MIN_PX = 9;
const MAX_PX = 34;

const stateTone: Record<WorkItemState, string> = {
  NEW: 'bg-muted text-muted-foreground',
  ACTIVE: 'bg-info-soft text-info',
  DONE: 'bg-success-soft text-success',
  REMOVED: 'bg-danger-soft text-danger',
};

async function fetchGantt(): Promise<GanttState> {
  const res = await fetch('/api/mock/gantt');
  if (!res.ok) throw new Error('Failed to load project');
  return res.json();
}

function pct(i: WorkItem): number {
  if (i.estimateMinutes && i.remainingMinutes != null) return Math.round(((i.estimateMinutes - i.remainingMinutes) / i.estimateMinutes) * 100);
  return i.state === 'DONE' ? 100 : 0;
}

export function GanttView() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: fetchGantt });

  const [pxPerDay, setPxPerDay] = React.useState(22);
  const [canEdit, setCanEdit] = React.useState(true);
  const [detail, setDetail] = React.useState<WorkItem | null>(null);

  const reschedule = useMutation({
    mutationFn: async (input: RescheduleInput): Promise<GanttState> => {
      const res = await fetch('/api/mock/gantt', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const prev = queryClient.getQueryData<GanttState>(KEY);
      if (prev) {
        queryClient.setQueryData<GanttState>(KEY, {
          sprints: input.target === 'sprint' ? prev.sprints.map((s) => (s.id === input.id ? { ...s, startsOn: input.startsOn, endsOn: input.endsOn } : s)) : prev.sprints,
          workItems: input.target === 'item' ? prev.workItems.map((w) => (w.id === input.id ? { ...w, startsOn: input.startsOn, endsOn: input.endsOn } : w)) : prev.workItems,
        });
      }
      return { prev };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(KEY, ctx.prev);
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  if (isLoading || !data) {
    return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Loading project…</div>;
  }

  const onRescheduleSprint = (s: Sprint, startsOn: string, endsOn: string) => reschedule.mutate({ target: 'sprint', id: s.id, startsOn, endsOn });
  const onScheduleItem = (w: WorkItem, startsOn: string, endsOn: string) => reschedule.mutate({ target: 'item', id: w.id, startsOn, endsOn });

  return (
    <div className="space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Switch id="gantt-edit" checked={canEdit} onCheckedChange={setCanEdit} />
          <Label htmlFor="gantt-edit" className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <PencilLine className="h-3.5 w-3.5" />
            Edit schedule
          </Label>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Zoom out" onClick={() => setPxPerDay((v) => Math.max(MIN_PX, v - 4))} disabled={pxPerDay <= MIN_PX}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="w-16 text-center font-mono text-[11px] text-faint">{pxPerDay}px/day</span>
          <Button variant="outline" size="icon" aria-label="Zoom in" onClick={() => setPxPerDay((v) => Math.min(MAX_PX, v + 4))} disabled={pxPerDay >= MAX_PX}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <AdvancedGantt
        sprints={data.sprints}
        workItems={data.workItems}
        today={TODAY}
        accent={ACCENT}
        pxPerDay={pxPerDay}
        canEdit={canEdit}
        onEditItem={setDetail}
        onRescheduleSprint={onRescheduleSprint}
        onScheduleItem={onScheduleItem}
      />

      <p className="text-xs text-faint">
        {canEdit ? 'Drag a bar to move it, or drag its edges to resize. Dashed bars are unscheduled and inherit their sprint window.' : 'Enable “Edit schedule” to drag bars. Click a row to see its details.'}
      </p>

      {/* item detail */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-md">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <KindIcon kind={detail.kind} />
                  {detail.title}
                </DialogTitle>
                <DialogDescription>
                  {KIND_META[detail.kind].label} · {detail.assignee?.name ?? 'Unassigned'}
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Field label="Status">
                  <Badge className={cn('rounded px-1.5 py-0 text-[11px] capitalize', stateTone[detail.state])}>{detail.state.toLowerCase()}</Badge>
                </Field>
                <Field label="Complete">{pct(detail)}%</Field>
                <Field label="Start">{detail.startsOn ? format(parseISO(detail.startsOn), 'MMM d, yyyy') : <span className="italic text-faint">Unscheduled</span>}</Field>
                <Field label="End">{detail.endsOn ? format(parseISO(detail.endsOn), 'MMM d, yyyy') : <span className="italic text-faint">Unscheduled</span>}</Field>
                <Field label="Estimate">{detail.estimateMinutes != null ? `${Math.round(detail.estimateMinutes / 60)}h` : '—'}</Field>
                <Field label="Remaining">{detail.remainingMinutes != null ? `${Math.round(detail.remainingMinutes / 60)}h` : '—'}</Field>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card-raised/40 px-3 py-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <div className="mt-1 font-medium text-foreground">{children}</div>
    </div>
  );
}
