'use client';

import { useState } from 'react';
import { Braces, ChevronRight, FileText, Folder } from 'lucide-react';
import type { SpecNode } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';

/** Folders on the way to `path` start open, as does `modules`; the rest start closed. */
function initiallyOpen(nodes: SpecNode[], path: string): Set<string> {
  const open = new Set<string>();
  const walk = (ns: SpecNode[]) => {
    for (const n of ns) {
      if (n.kind !== 'dir') continue;
      if (n.name === 'modules' || path.startsWith(`${n.path}/`)) open.add(n.path);
      walk(n.children ?? []);
    }
  };
  walk(nodes);
  return open;
}

export function FileTree({ nodes, current, onSelect }: { nodes: SpecNode[]; current: string; onSelect: (path: string) => void }) {
  const [open, setOpen] = useState(() => initiallyOpen(nodes, current));
  const toggle = (p: string) => setOpen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });

  const render = (ns: SpecNode[], depth: number) => (
    <ul className="space-y-px">
      {ns.map((n) => {
        const pad = { paddingLeft: `${depth * 14 + 8}px` };
        if (n.kind === 'dir') {
          const isOpen = open.has(n.path);
          return (
            <li key={n.path}>
              <button
                type="button"
                onClick={() => toggle(n.path)}
                aria-expanded={isOpen}
                style={pad}
                className="flex w-full items-center gap-2 rounded-[4px] py-1.5 pr-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronRight className={cn('size-3 shrink-0 transition-transform duration-150', isOpen && 'rotate-90')} />
                <Folder className="size-3.5 shrink-0 text-faint" />
                <span className="truncate">{n.name}</span>
                <span className="studio-num ml-auto text-[0.6875rem] text-faint">{n.children?.length ?? 0}</span>
              </button>
              {isOpen && n.children && render(n.children, depth + 1)}
            </li>
          );
        }
        const active = n.path === current;
        const Icon = n.kind === 'json' ? Braces : FileText;
        return (
          <li key={n.path}>
            <button
              type="button"
              onClick={() => onSelect(n.path)}
              aria-current={active ? 'page' : undefined}
              style={{ paddingLeft: `${depth * 14 + 8 + 20}px` }}
              className={cn(
                'relative flex w-full items-center gap-2 rounded-[4px] py-1.5 pr-2 text-left text-sm transition-colors',
                active ? 'bg-card text-foreground shadow-[inset_2px_0_0_var(--primary)]' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className={cn('size-3.5 shrink-0', active ? 'text-primary' : 'text-faint')} />
              <span className="truncate">{n.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return <nav aria-label="Spec files">{render(nodes, 0)}</nav>;
}

/** Every file path in the tree, in display order. */
export function flatten(nodes: SpecNode[]): SpecNode[] {
  return nodes.flatMap((n) => (n.kind === 'dir' ? flatten(n.children ?? []) : [n]));
}
