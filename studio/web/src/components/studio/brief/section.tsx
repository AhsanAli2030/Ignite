'use client';

/**
 * One numbered section of the Brief document. It reads as prose and tables; "Edit" swaps the
 * view for a small form over a draft copy of the whole Brief, and Save sends that whole Brief.
 */
import { useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Brief } from 'studio-shared';
import { cn } from '@/lib/utils';
import { SectionHead } from '../primitives';

export function Section({
  n, id, title, brief, editable, onSave, view, edit, empty, aside,
}: {
  n: number;
  id: string;
  title: string;
  brief: Brief;
  editable: boolean;
  onSave: (next: Brief) => Promise<void>;
  view: ReactNode;
  edit: (draft: Brief, set: (fn: (d: Brief) => void) => void) => ReactNode;
  empty?: boolean;
  aside?: ReactNode;
}) {
  const [draft, setDraft] = useState<Brief | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = draft !== null;

  const set = (fn: (d: Brief) => void) =>
    setDraft((d) => {
      const next = structuredClone(d ?? brief);
      fn(next);
      return next;
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await onSave(draft);
      setDraft(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That change couldn’t be saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28">
      <SectionHead
        n={n}
        title={title}
        aside={
          <div className="flex items-center gap-4">
            {aside}
            {editable && !editing && (
              <button type="button" onClick={() => setDraft(structuredClone(brief))} className="text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
                Edit<span className="sr-only"> {title}</span>
              </button>
            )}
          </div>
        }
      />
      <span id={`${id}-h`} className="sr-only">{title}</span>
      <div className="pt-5">
        {editing ? (
          <div className="studio-rise space-y-5">
            {edit(draft, set)}
            <div className="flex items-center gap-3 border-t border-border pt-4">
              <button type="button" onClick={save} disabled={saving} className="inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button type="button" onClick={() => setDraft(null)} disabled={saving} className="h-9 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                Cancel
              </button>
            </div>
          </div>
        ) : empty ? (
          <p className="text-[0.9375rem] text-faint">Not discussed yet.{editable ? ' Edit to add it, or answer the interview.' : ''}</p>
        ) : (
          view
        )}
      </div>
    </section>
  );
}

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

export const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
