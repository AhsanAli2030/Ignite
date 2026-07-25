'use client';

import { CalendarClock } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Card as KanbanCardModel, Label } from '@/lib/mock/kanban/schema';

const labelStyles: Record<Label, string> = {
  bug: 'bg-danger-soft text-danger',
  feature: 'bg-primary-soft text-primary',
  design: 'bg-success-soft text-success',
  chore: 'bg-muted text-muted-foreground',
  urgent: 'bg-danger text-white',
  research: 'bg-card-raised text-faint border border-border',
};

function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function KanbanCard({
  card,
  onDragStart,
  dragging,
}: {
  card: KanbanCardModel;
  onDragStart: (e: React.DragEvent) => void;
  dragging: boolean;
}) {
  return (
    <Card
      draggable
      onDragStart={onDragStart}
      className={cn(
        'cursor-grab gap-2.5 rounded-lg border-border bg-card p-3 shadow-[var(--shadow-sm)] transition-shadow active:cursor-grabbing hover:shadow-[var(--shadow-lift)]',
        dragging && 'opacity-40'
      )}
    >
      {card.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {card.labels.map((label) => (
            <Badge key={label} className={cn('rounded px-1.5 py-0 text-[10px] font-medium capitalize', labelStyles[label])}>
              {label}
            </Badge>
          ))}
        </div>
      )}
      <p className="text-sm leading-snug text-foreground">{card.title}</p>
      <div className="flex items-center justify-between">
        <Avatar className="h-6 w-6">
          <AvatarFallback className="bg-primary-soft text-[10px] font-semibold text-primary">
            {initials(card.assignee.name)}
          </AvatarFallback>
        </Avatar>
        {card.due && (
          <span className="flex items-center gap-1 font-mono text-[11px] text-faint">
            <CalendarClock className="h-3 w-3" />
            {card.due}
          </span>
        )}
      </div>
    </Card>
  );
}
