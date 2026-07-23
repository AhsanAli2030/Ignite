'use client';

import { FileText, Inbox, PenSquare, Send, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { MailView } from '@/lib/mock/email/schema';

const folders: { id: MailView; label: string; icon: typeof Inbox }[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileText },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function FolderRail({
  view,
  counts,
  onSelect,
  onCompose,
}: {
  view: MailView;
  counts: Record<MailView, number>;
  onSelect: (view: MailView) => void;
  onCompose: () => void;
}) {
  return (
    <div className="flex h-full flex-col border-r border-border p-3">
      <Button className="mb-3 w-full justify-start gap-2" onClick={onCompose}>
        <PenSquare className="h-4 w-4" />
        Compose
      </Button>
      <nav className="flex flex-col gap-0.5">
        {folders.map((f) => {
          const active = f.id === view;
          const count = counts[f.id] ?? 0;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onSelect(f.id)}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary',
                active ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <f.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="flex-1 text-left">{f.label}</span>
              {count > 0 && (
                <span className={cn('font-mono text-[11px]', active ? 'text-primary' : 'text-faint')}>{count}</span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
