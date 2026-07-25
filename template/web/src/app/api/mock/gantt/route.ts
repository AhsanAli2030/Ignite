/**
 * Gantt mock route handler (mock seam). In-memory project state; PATCH
 * reschedules a sprint roll-up or an individual item's window. Resets on
 * server restart. Promotion = a real NestJS module replaces this file.
 */

import { NextResponse } from 'next/server';

import { seedGantt } from '@/lib/mock/gantt/data';
import { rescheduleSchema, type GanttState } from '@/lib/mock/gantt/schema';

let state: GanttState = structuredClone(seedGantt);

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(state);
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = rescheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { target, id, startsOn, endsOn } = parsed.data;
  if (target === 'sprint') {
    state = {
      ...state,
      sprints: state.sprints.map((s) => (s.id === id ? { ...s, startsOn, endsOn } : s)),
    };
  } else {
    state = {
      ...state,
      workItems: state.workItems.map((w) => (w.id === id ? { ...w, startsOn, endsOn } : w)),
    };
  }
  return NextResponse.json(state);
}
