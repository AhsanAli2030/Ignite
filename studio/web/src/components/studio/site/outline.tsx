'use client';

/** The live site Brief beside the interview: eight dimensions, each with a line in the person's own words. */
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { SITE_APPROVE_AT, SITE_DIMENSIONS, partsLabel, siteStageOf, stylesOf, type SiteBrief, type SiteCoverage, type SiteDimensionKey } from 'studio-shared';
import { cn } from '@/lib/utils';
import { Eyebrow, Meter } from '../primitives';

export function siteSummarise(b: SiteBrief, d: SiteDimensionKey): string {
  const names = (xs: string[], n = 4) => (xs.length ? xs.slice(0, n).join(' · ') + (xs.length > n ? ` +${xs.length - n}` : '') : '');
  switch (d) {
    case 'purpose': return b.site.primaryAction.label ? `Main action: ${b.site.primaryAction.label}` : b.site.oneLiner;
    case 'audience': return b.site.audience;
    case 'pages': return names(b.pages.map((p) => p.title));
    case 'content': {
      const c = b.content;
      return names([c.offerings.length ? `${c.offerings.length} offerings` : '', c.people.length ? `${c.people.length} people` : '', c.proof.length ? `${c.proof.length} proof` : '', c.faqs.length ? `${c.faqs.length} FAQs` : '', c.story ? 'story' : ''].filter(Boolean));
    }
    case 'contact': return names([b.contact.email, ...b.contact.forms.map((f) => `${f.title} form`)].filter(Boolean), 3);
    case 'look': return [b.assets.some((a) => a.kind === 'logo') ? 'Logo' : '', b.assets.filter((a) => a.kind === 'photo').length ? `${b.assets.filter((a) => a.kind === 'photo').length} photos` : '', b.design.direction].filter(Boolean).join(' · ');
    case 'motion': return [partsLabel(stylesOf(b)), b.motion.ideas.length ? `${b.motion.level} — ${b.motion.ideas[0]}` : ''].filter(Boolean).join(' · ');
    case 'voice': return b.voice.tone;
  }
}

export const siteDimensionOfPath = (path: string): SiteDimensionKey => {
  const head = path.split('.')[0];
  return head === 'site' ? (path.startsWith('site.audience') ? 'audience' : 'purpose')
    : head === 'context' ? 'audience'
    : head === 'design' || head === 'assets' ? 'look'
    : head === 'experience' || head === 'kit' ? 'motion'
    : head === 'seo' ? 'purpose'
    : (['pages', 'content', 'contact', 'motion', 'voice'].includes(head) ? head : 'purpose') as SiteDimensionKey;
};

/** `emptyWord`: what a part with nothing in it says; `live`: Studio is still filling it in, so the brief can't be opened yet. */
/** `onOpen`: opens the Brief beside the interview (the side panel) instead of going to the Brief tab. */
export function SiteBriefOutline({ slug, brief, cov, flashing, emptyWord = 'Not yet discussed', live, onOpen }: { slug: string; brief: SiteBrief; cov: SiteCoverage; flashing: Set<SiteDimensionKey>; emptyWord?: string; live?: boolean; onOpen?: () => void }) {
  const focus = live ? null : siteStageOf(brief, cov).focus;
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-3">
        <div className="flex items-baseline justify-between"><Eyebrow>The brief so far</Eyebrow><span className="studio-num text-sm">{cov.total}<span className="text-faint">%</span></span></div>
        <Meter value={cov.total} tone={cov.total >= SITE_APPROVE_AT ? 'ok' : 'ink'} label="Brief coverage" />
        {focus && cov.total < 96 && <p className="text-meta text-muted-foreground">Next most useful: <span className="text-foreground">{SITE_DIMENSIONS.find((d) => d.key === focus)?.label}</span></p>}
      </div>
      <ol className="divide-y divide-border border-y border-border">
        {SITE_DIMENSIONS.map((d, i) => {
          const pct = cov.byDimension[d.key];
          const text = siteSummarise(brief, d.key);
          return (
            <li key={d.key} className={cn('grid grid-cols-[1.75rem_1fr_auto] items-start gap-x-2 rounded-[2px] py-2.5', flashing.has(d.key) && 'studio-flash')}>
              <span className="studio-num pt-px text-[0.6875rem] text-faint">{String(i + 1).padStart(2, '0')}</span>
              <div className="min-w-0">
                <div className={cn('text-sm', pct === 0 ? 'text-muted-foreground' : 'text-foreground')}>{d.label}</div>
                {text ? <div className={cn('mt-0.5 line-clamp-2 text-meta text-muted-foreground', d.key !== 'contact' && 'first-letter:uppercase')}>{text}</div> : <div className="mt-0.5 text-meta text-faint">{emptyWord}</div>}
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
      {!live && (onOpen ? (
          <button type="button" onClick={onOpen} className="group inline-flex items-center gap-1.5 self-start text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
            Open the full brief <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        ) : (
          <Link href={`/p/${slug}/brief`} className="group inline-flex items-center gap-1.5 self-start text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
          Open the full brief <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
        ))}
    </div>
  );
}
