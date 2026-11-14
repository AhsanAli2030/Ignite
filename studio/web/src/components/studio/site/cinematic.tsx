'use client';

/**
 * The one way a website becomes cinematic (background video, layered parallax, scroll-played video): the person presses
 * this. Studio never turns it on by itself, and with it off a site is planned and built exactly as before.
 */
import { Clapperboard, X } from 'lucide-react';
import { toast } from 'sonner';
import { usePatchSiteBrief } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

export function CinematicChoice({ slug, on, disabled, className }: { slug: string; on: boolean; disabled?: boolean; className?: string }) {
  const patch = usePatchSiteBrief(slug);
  const set = (value: boolean) =>
    patch.mutate({ patches: [{ path: 'cinematic', value }] }, {
      onSuccess: () => toast.success(value ? 'This will be a cinematic website' : 'Back to a standard website'),
      onError: (e) => toast.error((e as Error).message || 'That didn’t save. Try again.'),
    });
  const busy = disabled || patch.isPending;

  if (on) {
    return (
      <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-3', className)}>
        <p className="flex items-center gap-2.5 text-sm">
          <Clapperboard className="size-4 shrink-0 text-primary" aria-hidden />
          <span><span className="text-foreground">Cinematic website.</span> <span className="text-muted-foreground">It opens on video or layered depth, with a scroll-played moment.</span></span>
        </p>
        <button type="button" disabled={busy} onClick={() => set(false)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta text-muted-foreground hover:text-foreground disabled:opacity-40">
          <X className="size-3.5" aria-hidden /> Undo
        </button>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border-strong px-4 py-3', className)}>
      <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Clapperboard className="size-4 shrink-0" aria-hidden />
        <span>Want a <span className="text-foreground">cinematic website</span>? Background video, layered parallax and video that plays as you scroll.</span>
      </p>
      <button type="button" disabled={busy} onClick={() => set(true)} className="rounded-md border border-border-strong bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:border-foreground/50 hover:bg-card-raised disabled:opacity-40">
        Make it cinematic
      </button>
    </div>
  );
}
