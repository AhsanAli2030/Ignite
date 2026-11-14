'use client';

/**
 * The one way a website gets a style: the person presses one of these cards. Cinematic (video), 3D Parallax (depth as
 * you scroll) or 3D WebGL (real 3D scenes), one at most. Studio never chooses one by itself, and with none a site is
 * planned and built exactly as before.
 */
import { Box, Clapperboard, Layers, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { STYLES, type Experience, type Style } from 'studio-shared';
import { usePatchSiteBrief } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const ICON: Record<Style, LucideIcon> = { cinematic: Clapperboard, depth: Layers, webgl: Box };
const ORDER: Style[] = ['cinematic', 'depth', 'webgl'];

export function ExperienceChoice({ slug, value, disabled, className }: { slug: string; value: Experience; disabled?: boolean; className?: string }) {
  const patch = usePatchSiteBrief(slug);
  const busy = disabled || patch.isPending;
  const set = (next: Experience) =>
    patch.mutate({ patches: [{ path: 'experience', value: next }] }, {
      onSuccess: () => toast.success(next === 'standard' ? 'Back to a standard website' : `This will be a ${STYLES[next].label} website`),
      onError: (e) => toast.error((e as Error).message || 'That didn’t save. Try again.'),
    });

  if (value !== 'standard') {
    const Icon = ICON[value];
    return (
      <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-3', className)}>
        <p className="flex items-center gap-2.5 text-sm">
          <Icon className="size-4 shrink-0 text-primary" aria-hidden />
          <span><span className="text-foreground">{STYLES[value].label} website.</span> <span className="text-muted-foreground">{STYLES[value].pitch}</span></span>
        </p>
        <button type="button" disabled={busy} onClick={() => set('standard')} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta text-muted-foreground hover:text-foreground disabled:opacity-40">
          <X className="size-3.5" aria-hidden /> Undo
        </button>
      </div>
    );
  }

  return (
    <div className={cn('rounded-lg border border-dashed border-border-strong px-4 py-3', className)}>
      <p className="mb-2.5 text-sm text-muted-foreground">Want a designer style? <span className="text-faint">Optional, and one at most.</span></p>
      <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Website style">
        {ORDER.map((style) => {
          const Icon = ICON[style];
          return (
            <button
              key={style}
              type="button"
              disabled={busy}
              onClick={() => set(style)}
              title={STYLES[style].pitch}
              className="flex items-start gap-2.5 rounded-md border border-border-strong bg-card px-3 py-2 text-left transition-colors hover:border-foreground/50 hover:bg-card-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm text-foreground">{STYLES[style].label}</span>
                <span className="block text-meta leading-snug text-muted-foreground">{STYLES[style].pitch}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
