'use client';

/** Small parts of the old brief editors that a website's brief page (site/brief.tsx) still uses. */
import type { ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A small labelled control. */
export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <span className="studio-eyebrow">{label}</span>
      {children}
      {hint && <span className="text-meta text-faint">{hint}</span>}
    </label>
  );
}

/** A repeatable row in an editor, with a remove control on the right. */
export function EditRow({ children, onRemove, label }: { children: ReactNode; onRemove: () => void; label: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div className="grid min-w-0 gap-3 sm:grid-flow-col sm:auto-cols-fr">{children}</div>
      <button type="button" onClick={onRemove} className="mb-1 grid size-8 place-items-center rounded-md text-faint hover:bg-danger-soft hover:text-danger" aria-label={`Remove ${label}`}>
        <X className="size-4" />
      </button>
    </div>
  );
}

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border-strong px-3 py-1.5 text-sm text-muted-foreground hover:border-foreground/50 hover:text-foreground">
      <Plus className="size-3.5" /> {children}
    </button>
  );
}

/** A hairline table that scrolls inside itself on narrow screens. */
export function Table({ head, children, className, cols }: { head: string[]; children: ReactNode; className?: string; cols?: string[] }) {
  return (
    <div className={cn('relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0', className)}>
      <table className={cn('w-full min-w-[34rem] border-collapse text-left text-[0.9375rem]', cols && 'table-fixed')}>
        {cols && <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>}
        <thead>
          <tr className="border-b border-border-strong">
            {head.map((h) => <th key={h} scope="col" className="studio-eyebrow py-2 pr-4 font-normal">{h}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

export const camel = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '').replace(/^[^a-z]+/, '') || 'item';
