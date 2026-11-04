/**
 * STUDIO's small typographic parts. Everything is built from type, hairlines and one accent:
 * no gradients, no glows, no bubbles.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('studio-eyebrow', className)}>{children}</div>;
}

export function Display({ children, as: Tag = 'h1', size = 'md', className }: { children: ReactNode; as?: 'h1' | 'h2' | 'h3' | 'p'; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'lg' ? 'text-[2.5rem] leading-[1.08] sm:text-display-lg' : size === 'md' ? 'text-[2rem] leading-[1.12] sm:text-display' : 'text-[1.5rem] leading-[1.2] sm:text-display-sm';
  return <Tag className={cn('studio-display text-foreground text-balance', s, className)}>{children}</Tag>;
}

type Tone = 'muted' | 'info' | 'accent' | 'ok' | 'bad' | 'warn' | 'faint';
const TONE: Record<Tone, string> = {
  muted: 'bg-muted-foreground',
  info: 'bg-info',
  accent: 'bg-primary',
  ok: 'bg-success',
  bad: 'bg-danger',
  warn: 'bg-warning',
  faint: 'bg-faint',
};

const STATUS: Record<string, { label: string; tone: Tone; live?: boolean }> = {
  EXPLORING: { label: 'Exploring the site', tone: 'accent', live: true },
  EXPLORE_FAILED: { label: 'Exploring stopped', tone: 'bad' },
  DRAFTING: { label: 'Drafting', tone: 'muted' },
  READY: { label: 'Approved', tone: 'info' },
  SPECCING: { label: 'Writing the spec', tone: 'accent', live: true },
  SPEC_READY: { label: 'Spec ready', tone: 'info' },
  SPEC_FAILED: { label: 'Spec needs attention', tone: 'bad' },
  BUILDING: { label: 'Building', tone: 'accent', live: true },
  LIVE: { label: 'Live', tone: 'ok' },
  STOPPED: { label: 'Stopped', tone: 'faint' },
  FAILED: { label: 'Needs attention', tone: 'bad' },
  ARCHIVED: { label: 'Archived', tone: 'faint' },
  QUEUED: { label: 'Queued', tone: 'muted' },
  RUNNING: { label: 'Running', tone: 'accent', live: true },
  PASSED: { label: 'Passed', tone: 'ok' },
  CANCELLED: { label: 'Cancelled', tone: 'faint' },
};

/** A dot and a word. The dot breathes (opacity only) while something is running. */
export function StatusMark({ status, className, label }: { status: string; className?: string; label?: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'muted' as Tone };
  return (
    <span className={cn('inline-flex items-center gap-2 text-meta text-muted-foreground', className)}>
      <span className="relative flex size-1.5">
        {s.live && <span className={cn('absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping', TONE[s.tone])} />}
        <span className={cn('relative size-1.5 rounded-full', TONE[s.tone])} />
      </span>
      {label ?? s.label}
    </span>
  );
}

/** A hairline meter. `value` 0–100. */
export function Meter({ value, tone = 'ink', className, label }: { value: number; tone?: 'ink' | 'accent' | 'ok' | 'bad'; className?: string; label?: string }) {
  const bar = tone === 'accent' ? 'bg-primary' : tone === 'ok' ? 'bg-success' : tone === 'bad' ? 'bg-danger' : 'bg-foreground';
  return (
    <div className={cn('h-[3px] w-full overflow-hidden rounded-full bg-border', className)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} aria-label={label}>
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-quiet', bar)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** A numbered section heading: "03 — Records", with an optional aside on the right. */
export function SectionHead({ n, title, aside, id, className }: { n?: number; title: string; aside?: ReactNode; id?: string; className?: string }) {
  return (
    <div id={id} className={cn('flex items-baseline justify-between gap-4 border-t border-border pt-4', className)}>
      <h2 className="flex items-baseline gap-3">
        {n !== undefined && <span className="studio-num text-meta text-faint">{String(n).padStart(2, '0')}</span>}
        <span className="studio-display text-[1.375rem] leading-tight">{title}</span>
      </h2>
      {aside && <div className="min-w-0 text-right text-meta text-muted-foreground">{aside}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="studio-num rounded-[4px] border border-border-strong bg-card px-1.5 py-px text-[0.6875rem] text-muted-foreground">{children}</kbd>;
}

/** An empty state that reads like a sentence, not a placeholder. */
export function EmptyNote({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto flex max-w-md flex-col items-start gap-3 py-16', className)}>
      <p className="studio-display text-[1.5rem] leading-snug">{title}</p>
      {children && <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">{children}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

/** Three dots taking turns: Studio is working on something. */
export function Dots({ className }: { className?: string }) {
  return (
    <span className={cn('studio-dots inline-flex items-center gap-[3px]', className)} aria-hidden>
      <span className="size-1 rounded-full bg-current" />
      <span className="size-1 rounded-full bg-current" />
      <span className="size-1 rounded-full bg-current" />
    </span>
  );
}

/** A skeleton line in the paper's own tone. */
export function Ghost({ className }: { className?: string }) {
  return <div className={cn('rounded-[4px] bg-muted motion-safe:animate-pulse', className)} />;
}

const MIN = 60_000;
export function ago(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = Date.now() - new Date(iso).getTime();
  if (d < MIN) return 'just now';
  if (d < 60 * MIN) return `${Math.round(d / MIN)} min ago`;
  if (d < 24 * 60 * MIN) return `${Math.round(d / (60 * MIN))} h ago`;
  const days = Math.round(d / (24 * 60 * MIN));
  return days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function duration(fromIso: string | null, toIso: string | null): string {
  if (!fromIso) return '—';
  const s = Math.max(0, Math.round(((toIso ? new Date(toIso).getTime() : Date.now()) - new Date(fromIso).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export const money = (n: number) => `$${n.toFixed(2)}`;
