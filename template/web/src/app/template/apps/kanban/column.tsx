'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Card as KanbanCardModel, Column } from '@/lib/mock/kanban/schema';
import { KanbanCard } from './card';

export function KanbanColumn({
  column,
  cards,
  draggingId,
  isDropTarget,
  onCardDragStart,
  onColumnDragOver,
  onColumnDragLeave,
  onDrop,
  onAddCard,
}: {
  column: Column;
  cards: KanbanCardModel[];
  draggingId: string | null;
  isDropTarget: boolean;
  onCardDragStart: (cardId: string) => (e: React.DragEvent) => void;
  onColumnDragOver: (e: React.DragEvent) => void;
  onColumnDragLeave: () => void;
  onDrop: (toIndex: number) => void;
  onAddCard: (title: string) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const [title, setTitle] = React.useState('');

  const submit = () => {
    const trimmed = title.trim();
    if (trimmed) onAddCard(trimmed);
    setTitle('');
    setAdding(false);
  };

  return (
    <div
      onDragOver={onColumnDragOver}
      onDragLeave={onColumnDragLeave}
      onDrop={() => onDrop(cards.length)}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-xl border border-border bg-card-raised/40 transition-colors',
        isDropTarget && 'border-primary/60 bg-primary-soft'
      )}
    >
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{column.title}</h3>
          <Badge className="rounded bg-muted px-1.5 py-0 text-[11px] font-medium text-muted-foreground">
            {cards.length}
          </Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 px-3 pb-2">
        {cards.map((card) => (
          <KanbanCard
            key={card.id}
            card={card}
            dragging={draggingId === card.id}
            onDragStart={onCardDragStart(card.id)}
          />
        ))}
      </div>

      <div className="px-3 pb-3 pt-1">
        {adding ? (
          <div className="flex flex-col gap-2">
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
                if (e.key === 'Escape') {
                  setTitle('');
                  setAdding(false);
                }
              }}
              placeholder="Card title…"
              className="h-8 text-sm"
            />
            <div className="flex gap-2">
              <Button size="sm" className="h-7" onClick={submit}>
                Add
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => {
                  setTitle('');
                  setAdding(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAdding(true)}
            className="w-full justify-start gap-1.5 text-muted-foreground hover:bg-primary-soft hover:text-foreground"
          >
            <Plus className="h-4 w-4" />
            Add card
          </Button>
        )}
      </div>
    </div>
  );
}
