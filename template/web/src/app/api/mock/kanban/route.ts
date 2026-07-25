/**
 * Kanban mock route handler (mock seam). In-memory board that survives across
 * requests within a server process; resets on restart. Promotion = a real
 * NestJS module replaces this file; the UI keeps calling /api/mock/kanban.
 */

import { NextResponse } from 'next/server';

import { seedBoard } from '@/lib/mock/kanban/data';
import { addCardSchema, moveCardSchema, type Board, type Card } from '@/lib/mock/kanban/schema';

let board: Board = structuredClone(seedBoard);

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(board);
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = addCardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { columnId, title } = parsed.data;
  const card: Card = {
    id: `c${Math.round(performance.now())}${board.cards.length}`,
    title,
    columnId,
    labels: [],
    assignee: { name: 'Alex Morgan' },
  };
  board = { ...board, cards: [...board.cards, card] };
  return NextResponse.json(board);
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  const parsed = moveCardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { cardId, toColumnId, toIndex } = parsed.data;
  const moving = board.cards.find((c) => c.id === cardId);
  if (!moving) {
    return NextResponse.json({ error: 'card not found' }, { status: 404 });
  }

  // Remove the card, then re-insert it at toIndex among the target column's cards.
  const without = board.cards.filter((c) => c.id !== cardId);
  const target = without.filter((c) => c.columnId === toColumnId);
  const others = without.filter((c) => c.columnId !== toColumnId);
  const updated: Card = { ...moving, columnId: toColumnId };
  const clampedIndex = Math.min(Math.max(toIndex, 0), target.length);
  target.splice(clampedIndex, 0, updated);
  board = { ...board, cards: [...others, ...target] };
  return NextResponse.json(board);
}
