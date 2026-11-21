'use client';

import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { DIMENSIONS, stageOf, type Brief, type Coverage, type DimensionKey } from 'studio-shared';
import { cn } from '@/lib/utils';
import { Eyebrow, Meter } from '../primitives';

/** One line that says what the Brief holds for a dimension, in the person's own nouns. */
export function summarise(b: Brief, d: DimensionKey): string {
  const names = (xs: { label?: string; title?: string; name?: string }[], n = 4) => {
    const ls = xs.map((x) => x.label ?? x.title ?? x.name ?? '').filter(Boolean);
    return ls.length ? ls.slice(0, n).join(' · ') + (ls.length > n ? ` +${ls.length - n}` : '') : '';
  };
  switch (d) {
    case 'purpose': return b.app.audience || b.app.oneLiner;
    case 'roles': {
      // who, and how each gets in once that is decided
      const how = { self: 'signs up', invite: 'invited', created: 'own account' } as Record<string, string>;
      const signUp = b.access?.signUp ?? [];
      if (b.access?.signIn === 'none') return `${names(b.roles)} (no sign-in)`;
      if (!signUp.length) return names(b.roles);
      return b.roles.slice(0, 4).map((r) => { const s = signUp.find((x) => x.role === r.key); return s ? `${r.label} (${how[s.how]})` : r.label; }).join(' · ') + (b.roles.length > 4 ? ` +${b.roles.length - 4}` : '');
    }
    case 'records': return names(b.records);
    case 'lifecycles': return b.lifecycles.map((l) => `${b.records.find((r) => r.key === l.record)?.label ?? l.record} (${l.states.length})`).join(' · ');
    case 'rules': return b.rules.length ? `${b.rules.length} rule${b.rules.length === 1 ? '' : 's'} — “${b.rules[0].text}”` : '';
    case 'screens': return names(b.screens, 3);
    case 'components': return b.components.map((c) => c.ask).slice(0, 2).join(' · ');
    case 'notifications': return b.notifications.length ? b.notifications.map((n) => n.when).slice(0, 2).join(' · ') : (b.notNeeded ?? []).includes('notifications') ? 'Not needed' : '';
    case 'reports': return b.reports.length ? names(b.reports, 3) : (b.notNeeded ?? []).includes('reports') ? 'Not needed' : '';
    case 'design': return b.design.direction;
    case 'demo': return names(b.demo.personas, 3);
  }
}

export const dimensionOfPath = (path: string): DimensionKey => {
  const head = path.split('.')[0];
  return head === 'app' ? 'purpose' : (head as DimensionKey);
};

/** `legacy`: an older one-question-at-a-time interview, which still steers by its next most useful topic. */
/** `onOpen`: the full Brief opens beside the page (the interview's panel) instead of on its own page. */
export function BriefOutline({ slug, brief, cov, flashing, compact = false, legacy = false, onOpen }: { slug: string; brief: Brief; cov: Coverage; flashing: Set<DimensionKey>; compact?: boolean; legacy?: boolean; onOpen?: () => void }) {
  return (
    <div className={cn('flex flex-col', compact ? 'gap-5' : 'gap-6')}>
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <Eyebrow>The brief so far</Eyebrow>
          <span className="studio-num text-sm">{cov.total}<span className="text-faint">%</span></span>
        </div>
        <Meter value={cov.total} tone={cov.total >= 85 ? 'ok' : 'ink'} label="Brief coverage" />
        {legacy && stageOf(brief, cov).focus && cov.total < 96 && (
          <p className="text-meta text-muted-foreground">Next most useful: <span className="text-foreground">{DIMENSIONS.find((d) => d.key === stageOf(brief, cov).focus)?.label}</span></p>
        )}
      </div>
      <ol className="divide-y divide-border border-y border-border">
        {DIMENSIONS.map((d, i) => {
          const pct = cov.byDimension[d.key];
          const text = summarise(brief, d.key);
          return (
            <li key={d.key} className={cn('grid grid-cols-[1.75rem_1fr_auto] items-start gap-x-2 rounded-[2px] py-2.5', flashing.has(d.key) && 'studio-flash')}>
              <span className="studio-num pt-px text-[0.6875rem] text-faint">{String(i + 1).padStart(2, '0')}</span>
              <div className="min-w-0">
                <div className={cn('text-sm', pct === 0 ? 'text-muted-foreground' : 'text-foreground')}>{d.label}</div>
                {text ? <div className="mt-0.5 line-clamp-2 text-meta text-muted-foreground">{text}</div> : <div className="mt-0.5 text-meta text-faint">Not yet discussed</div>}
              </div>
              <span className="pt-0.5" aria-label={`${pct}% covered`}>
                {pct >= 100 ? <Check className="size-3.5 text-success" /> : (
                  <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
                    <circle cx="8" cy="8" r="6" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
                    {pct > 0 && <circle cx="8" cy="8" r="6" fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeDasharray={`${(pct / 100) * 37.7} 37.7`} transform="rotate(-90 8 8)" strokeLinecap="round" />}
                  </svg>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {onOpen ? (
        <button type="button" onClick={onOpen} className="group inline-flex items-center gap-1.5 self-start text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
          Open the full brief <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      ) : (
        <Link href={`/p/${slug}/brief`} className="group inline-flex items-center gap-1.5 self-start text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
          Open the full brief <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}
