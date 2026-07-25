/**
 * Calendar mock route handler (mock seam). Seeds the current month from
 * day-of-month fixtures on first load, then serves an in-memory event list.
 * Resets on server restart. Promotion = a real NestJS module replaces this.
 */

import { NextResponse } from 'next/server';

import { seedEvents } from '@/lib/mock/calendar/data';
import { addEventSchema, type CalEvent } from '@/lib/mock/calendar/schema';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function buildSeed(): CalEvent[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return seedEvents.map((e, i) => ({
    id: `e${i}`,
    title: e.title,
    date: `${y}-${pad(m)}-${pad(e.day)}`,
    category: e.category,
    time: e.time,
  }));
}

let events: CalEvent[] = buildSeed();

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(events);
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = addEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const event: CalEvent = { id: `e${events.length}-${Math.round(performance.now())}`, ...parsed.data };
  events = [...events, event];
  return NextResponse.json(events);
}
