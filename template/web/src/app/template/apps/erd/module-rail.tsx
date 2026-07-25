'use client';

import * as React from 'react';
import { Boxes, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { ErdModule } from '@/lib/mock/erd/schema';

export function ModuleRail({
  modules,
  counts,
  active,
  total,
  onSelect,
}: {
  modules: ErdModule[];
  counts: Record<string, number>;
  active: string; // moduleId or 'all'
  total: number;
  onSelect: (id: string) => void;
}) {
  const [q, setQ] = React.useState('');
  const filtered = modules.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-card">
      <div className="border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter modules…" className="h-8 pl-8 text-sm" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        <button
          type="button"
          onClick={() => onSelect('all')}
          className={cn(
            'mb-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary',
            active === 'all' ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <Boxes className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="flex-1">All modules</span>
          <span className="font-mono text-[11px] text-faint">{total}</span>
        </button>

        <ul className="flex flex-col gap-0.5">
          {filtered.map((m) => {
            const on = active === m.id;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onSelect(m.id)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary',
                    on ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: m.color }} />
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className="font-mono text-[11px] text-faint">{counts[m.id] ?? 0}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
