'use client';

import { Star } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import type { Email } from '@/lib/mock/email/schema';

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export function MessageList({
  emails,
  selectedId,
  onSelect,
  onToggleStar,
}: {
  emails: Email[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleStar: (id: string, starred: boolean) => void;
}) {
  return (
    <div className="flex h-full flex-col border-r border-border">
      <ScrollArea className="flex-1">
        {emails.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">No messages here.</p>
        ) : (
          <ul>
            {emails.map((e) => {
              const selected = e.id === selectedId;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(e.id)}
                    className={cn(
                      'flex w-full gap-3 border-b border-border px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                      selected ? 'bg-primary-soft' : 'hover:bg-accent',
                      !e.read && 'bg-card-raised/40'
                    )}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card-raised text-[11px] font-semibold text-muted-foreground">
                      {initials(e.from.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={cn('truncate text-sm', !e.read ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                          {e.from.name}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-faint">{e.time}</span>
                      </div>
                      <p className={cn('truncate text-sm', !e.read ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                        {e.subject}
                      </p>
                      <p className="truncate text-xs text-faint">{e.snippet}</p>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={e.starred ? 'Unstar' : 'Star'}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onToggleStar(e.id, !e.starred);
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          ev.stopPropagation();
                          onToggleStar(e.id, !e.starred);
                        }
                      }}
                      className="mt-0.5 shrink-0 cursor-pointer rounded p-0.5 text-faint outline-none hover:text-amber-500 focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Star className={cn('h-4 w-4', e.starred && 'fill-amber-400 text-amber-400')} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}
