'use client';

import type { Pointing } from './use-pointing';

/** What a finger cannot see while it aims (there is no pointer to carry a crosshair or a lit piece): what to do, and the way out. Drawn only where the pointer is coarse or the screen is a phone's (pointing.css). */
export function PointingHint({ pointing }: { pointing: Pointing }) {
  return (
    <div className="s-point-hint" data-open={pointing.aiming ? '' : undefined} inert={!pointing.aiming}>
      <span>Tap what you mean</span>
      <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={pointing.stop}><span className="k-btn__label">Cancel</span></button>
    </div>
  );
}
