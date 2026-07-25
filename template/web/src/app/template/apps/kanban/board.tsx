'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AddCardInput, Board, MoveCardInput } from '@/lib/mock/kanban/schema';
import { KanbanColumn } from './column';

const KEY = ['kanban'] as const;

async function fetchBoard(): Promise<Board> {
  const res = await fetch('/api/mock/kanban');
  if (!res.ok) throw new Error('Failed to load board');
  return res.json();
}

/** Apply a move to a board immutably — shared by the optimistic update and reads. */
function applyMove(board: Board, { cardId, toColumnId, toIndex }: MoveCardInput): Board {
  const moving = board.cards.find((c) => c.id === cardId);
  if (!moving) return board;
  const without = board.cards.filter((c) => c.id !== cardId);
  const target = without.filter((c) => c.columnId === toColumnId);
  const others = without.filter((c) => c.columnId !== toColumnId);
  const clamped = Math.min(Math.max(toIndex, 0), target.length);
  target.splice(clamped, 0, { ...moving, columnId: toColumnId });
  return { ...board, cards: [...others, ...target] };
}

export function KanbanBoard() {
  const queryClient = useQueryClient();
  const { data: board, isLoading } = useQuery({ queryKey: KEY, queryFn: fetchBoard });

  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dropColumn, setDropColumn] = React.useState<string | null>(null);

  const move = useMutation({
    mutationFn: async (input: MoveCardInput): Promise<Board> => {
      const res = await fetch('/api/mock/kanban', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const prev = queryClient.getQueryData<Board>(KEY);
      if (prev) queryClient.setQueryData<Board>(KEY, applyMove(prev, input));
      return { prev };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(KEY, ctx.prev);
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  const add = useMutation({
    mutationFn: async (input: AddCardInput): Promise<Board> => {
      const res = await fetch('/api/mock/kanban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  if (isLoading || !board) {
    return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Loading board…</div>;
  }

  const columns = [...board.columns].sort((a, b) => a.order - b.order);

  const handleDrop = (toColumnId: string) => (toIndex: number) => {
    setDropColumn(null);
    const cardId = draggingId;
    setDraggingId(null);
    if (!cardId) return;
    move.mutate({ cardId, toColumnId, toIndex });
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {columns.map((column) => (
        <KanbanColumn
          key={column.id}
          column={column}
          cards={board.cards.filter((c) => c.columnId === column.id)}
          draggingId={draggingId}
          isDropTarget={dropColumn === column.id}
          onCardDragStart={(cardId) => (e) => {
            setDraggingId(cardId);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', cardId);
          }}
          onColumnDragOver={(e) => {
            e.preventDefault();
            if (dropColumn !== column.id) setDropColumn(column.id);
          }}
          onColumnDragLeave={() => setDropColumn((c) => (c === column.id ? null : c))}
          onDrop={handleDrop(column.id)}
          onAddCard={(title) => add.mutate({ columnId: column.id, title })}
        />
      ))}
    </div>
  );
}
