'use client';

/**
 * The Build stage's two places, one crossfading into the other (2026-11-27 motion design §3.6): an app's canvas (its database, demo data and look) and its
 * Pages Studio (pages-studio.tsx `AppStage`), a website's design and its board (site-stage.tsx `SiteStage`). One crossfade for both: the place coming in
 * settles from a little further (transform and opacity only, never a blur), the one leaving widens away (the canvas giving way to the pages) or steps back
 * (the studio giving way to the canvas); under reduced motion a fade. Timed by lib/studio/theater/pace.ts; drawn by pages-studio.css (`.s-stage`).
 */
import { useEffect, useState, type HTMLAttributes, type ReactNode } from 'react';
import { CROSS_MS, CROSS_STILL_MS } from '@/lib/studio/theater/pace';
import { cn } from '@/lib/utils';

/** The stage's places: the canvas (an app's canvas, a website's design) and the studio (the board of pages). */
export type Place = 'canvas' | 'studio';

/**
 * The place shown and the one leaving while the crossfade plays. `want`: where the stage should be; null while there is nothing to show yet (the first place
 * is taken as it comes, never crossfaded in: a finished build opened is the board at once).
 */
export function useStageSwap(want: Place | null, reduced: boolean): { shown: Place | null; leaving: Place | null } {
  const [shown, setShown] = useState<Place | null>(want);
  const [leaving, setLeaving] = useState<Place | null>(null);
  if (want !== null && shown === null) setShown(want);
  else if (want !== null && want !== shown) { setLeaving(shown); setShown(want); }
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), reduced ? CROSS_STILL_MS : CROSS_MS);
    return () => clearTimeout(t);
  }, [leaving, shown, reduced]);
  return { shown, leaving };
}

type Props = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  shown: Place | null;
  leaving: Place | null;
  reduced: boolean;
  /** Each place as drawn; `settled`: it is the one shown and the crossfade into it is over. */
  canvas: (settled: boolean) => ReactNode;
  studio: (settled: boolean) => ReactNode;
};

/** The stage: the place shown, and while the crossfade plays the one leaving, each a layer of its own (`data-move`: in, or out). */
export function StageSwap({ shown, leaving, reduced, canvas, studio, className, ...rest }: Props) {
  const layer = (p: Place) => (shown === p || leaving === p) && (
    <div
      key={p} className="s-stage__layer" data-layer={p} data-move={shown === p ? (leaving ? 'in' : undefined) : 'out'} inert={shown !== p || undefined}
    >
      {(p === 'canvas' ? canvas : studio)(shown === p && !leaving)}
    </div>
  );
  return (
    <div className={cn('s-stage', className)} data-showing={shown ?? undefined} data-motion={reduced ? 'reduce' : undefined} {...rest}>
      {layer('canvas')}
      {layer('studio')}
    </div>
  );
}
