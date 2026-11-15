'use client';

/**
 * The one way a website gets a style: the person presses these cards. Cinematic (video), 3D Parallax (depth as you
 * scroll) and 3D WebGL (real 3D scenes): none, one, or several. Two or three make a Premium site, every chosen style on
 * one carefully paced site. Studio never chooses one by itself, and with none a site is planned and built exactly as
 * before.
 */
import { Box, Check, Clapperboard, Layers, Sparkles, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { PREMIUM_PITCH, STYLES, STYLE_IDS, isPremiumStyles, normaliseExperience, premiumLabel, type Style } from 'studio-shared';
import { usePatchSiteBrief } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const ICON: Record<Style, LucideIcon> = { cinematic: Clapperboard, depth: Layers, webgl: Box };

export function ExperienceChoice({ slug, value, disabled, className }: { slug: string; value: unknown; disabled?: boolean; className?: string }) {
  const patch = usePatchSiteBrief(slug);
  const busy = disabled || patch.isPending;
  const chosen = normaliseExperience(value);
  const premium = isPremiumStyles(chosen);
  const set = (next: Style[]) =>
    patch.mutate({ patches: [{ path: 'experience', value: next }] }, {
      onSuccess: () => toast.success(!next.length ? 'Back to a standard website' : isPremiumStyles(next) ? `This will be a Premium website: ${premiumLabel(next).replace(/^Premium · /, '')}` : `This will be a ${STYLES[next[0]].label} website`),
      onError: (e) => toast.error((e as Error).message || 'That didn’t save. Try again.'),
    });
  const toggle = (style: Style) => set(normaliseExperience(chosen.includes(style) ? chosen.filter((s) => s !== style) : [...chosen, style]));
  const SummaryIcon = premium ? Sparkles : chosen.length ? ICON[chosen[0]] : null;

  return (
    <div className={cn('rounded-lg px-4 py-3', chosen.length ? 'border border-primary/40 bg-primary/5' : 'border border-dashed border-border-strong', className)}>
      {chosen.length && SummaryIcon ? (
        <div className="mb-2.5 flex flex-wrap items-start justify-between gap-3">
          <p className="flex items-start gap-2.5 text-sm" aria-live="polite">
            <SummaryIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              <span className="text-foreground">{premium ? `${premiumLabel(chosen)} website.` : `${STYLES[chosen[0]].label} website.`}</span>{' '}
              <span className="text-muted-foreground">{premium ? PREMIUM_PITCH : STYLES[chosen[0]].pitch}</span>
            </span>
          </p>
          <button type="button" disabled={busy} onClick={() => set([])} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta text-muted-foreground hover:text-foreground disabled:opacity-40">
            <X className="size-3.5" aria-hidden /> Clear
          </button>
        </div>
      ) : (
        <p className="mb-2.5 text-sm text-muted-foreground">Want a designer style? <span className="text-faint">Optional. Pick one, or two or three for a Premium site.</span></p>
      )}
      <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Website styles">
        {STYLE_IDS.map((style) => {
          const Icon = ICON[style];
          const on = chosen.includes(style);
          return (
            <button
              key={style}
              type="button"
              disabled={busy}
              aria-pressed={on}
              onClick={() => toggle(style)}
              title={STYLES[style].pitch}
              className={cn(
                'flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40',
                on ? 'border-primary bg-card' : 'border-border-strong bg-card hover:border-foreground/50 hover:bg-card-raised',
              )}
            >
              {on ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="min-w-0">
                <span className="block text-sm text-foreground">{STYLES[style].label}</span>
                {/* once chosen, the summary says what the site will be: the cards stay short */}
                {!chosen.length && <span className="block text-meta leading-snug text-muted-foreground">{STYLES[style].pitch}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
