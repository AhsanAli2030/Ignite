'use client';

/**
 * A page's parts as the canvas (./nodes.tsx `PageNode`) and the Pages Studio's board (./page-card.tsx `PageCard`) both draw them: props only, no React
 * Flow and no stage store. A page's state as a pill, its picture from the running app (else what was drawn of it), what a mapped section holds and what
 * a page not mapped yet is by its kind, drawn as wireframes, and the badge of the agent on it.
 */
import { useState, type ReactNode } from 'react';
import type { PageMapSection } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { credentials, srcUrl } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import type { CardState } from './pages';

/** A page's state, in words: quiet while it is planned, made or ready (its spinner says it is at work), in Kiln's tones only when it needs the person. */
export const TONE: Record<CardState['tone'], string> = {
  quiet: 'bg-muted text-muted-foreground',
  work: 'bg-muted text-[var(--text)]',
  warn: 'bg-warning-soft text-[var(--warning)]',
  bad: 'bg-danger-soft text-danger',
  ok: 'bg-muted text-[var(--text-secondary)]',
};

export function Bar({ w = 'flex-1', strong }: { w?: string; strong?: boolean }) {
  return <span className={cn('block h-1 rounded-full', w, strong ? 'bg-muted-foreground/45' : 'bg-muted-foreground/20')} />;
}

/** What a mapped section holds, drawn in a line or three: a table, a form's fields, a record's facts, its buttons. */
export function SectionWire({ s, kind, accent }: { s: PageMapSection; kind: string; accent?: string }) {
  const fields = s.shows?.fields ?? [];
  const cols = Math.max(2, Math.min(4, fields.length || 3));
  const table = !!s.shows && (kind === 'list' || fields.length > 3) && kind !== 'form';
  const form = !!s.shows && kind === 'form';
  return (
    <div className="rounded-[4px] border border-border bg-background/50 px-1.5 py-1.5" title={s.intent}>
      <span className="block truncate text-[10px] font-medium text-muted-foreground">{s.title}</span>
      <div className="mt-1.5 space-y-1">
        {table && [0, 1, 2].map((r) => <div key={r} className="flex gap-1">{Array.from({ length: cols }, (_, c) => <Bar key={c} strong={r === 0} />)}</div>)}
        {form && [0, 1].map((r) => <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>)}
        {!!s.shows && !table && !form && [0, 1].map((r) => <div key={r} className="flex gap-1.5"><Bar w="w-1/4" strong /><Bar w="w-1/2" /></div>)}
        {!s.shows && <><Bar w="w-4/5" /><Bar w="w-3/5" /></>}
        {!!s.actions?.length && <div className="flex gap-1 pt-0.5">{s.actions.slice(0, 3).map((a) => <span key={a} className="block h-2 w-8 rounded-full bg-foreground/60" style={accent ? { background: accent } : undefined} />)}</div>}
      </div>
    </div>
  );
}

/** A page not mapped yet, drawn as its kind: a list's rows, a record's facts, a form's fields, a home's blocks. */
export function KindWire({ kind }: { kind: string }) {
  if (kind === 'list') return <div className="space-y-1.5">{[0, 1, 2, 3].map((r) => <div key={r} className="flex gap-1">{[0, 1, 2].map((c) => <Bar key={c} strong={r === 0} />)}</div>)}</div>;
  if (kind === 'form' || kind === 'settings' || kind === 'auth') return <div className="space-y-1.5">{[0, 1, 2].map((r) => <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>)}</div>;
  if (kind === 'record') return <div className="space-y-1.5"><Bar w="w-2/5" strong />{[0, 1, 2].map((r) => <div key={r} className="flex gap-1.5"><Bar w="w-1/4" /><Bar w="w-1/2" /></div>)}</div>;
  return <div className="space-y-1.5"><span className="block h-6 rounded-[3px] bg-muted-foreground/10" /><div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((c) => <span key={c} className="block h-4 rounded-[3px] border border-border" />)}</div></div>;
}

/**
 * A page's picture from the running app; if it cannot be had (gone, or no API to ask), what was drawn of the page instead. `lazy`: fetched once it is near
 * the screen, decoded off the main thread; `onLoad`: it has arrived (the board's card fades it in then).
 */
export function Shot({ src, alt, className, children, lazy = false, onLoad }: { src: string; alt: string; className?: string; children: ReactNode; lazy?: boolean; onLoad?: () => void }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <>{children}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
    <img
      src={srcUrl(src)} crossOrigin={credentials(srcUrl(src))} alt={alt} className={className} onError={() => setFailed(src)} onLoad={onLoad}
      {...(lazy ? { loading: 'lazy' as const, decoding: 'async' as const } : {})}
    />
  );
}

/** The badge of the agent on a page: its mapper on the site map, its writer on the wall of pages (a Kiln icon, never a figure). */
export function AgentBadge({ icon, label }: { icon: string; label: string }) {
  return (
    <span className="world-pop absolute -top-4 right-3 flex items-center gap-1.5 rounded-full bg-card py-0.5 pr-2.5 pl-2 text-[12px] font-medium text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--line-strong),var(--shadow-sm)]">
      <Icon name={icon} size="sm" />{label}
    </span>
  );
}

export function StatePill({ state }: { state: CardState }) {
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium', TONE[state.tone])}>
      {state.spin && <span className="k-spinner size-2.5 border" aria-hidden />}{state.label}
    </span>
  );
}
