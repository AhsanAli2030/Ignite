'use client';

import type { Pointing } from './use-pointing';

/** What a finger cannot see while it aims (there is no pointer to carry the pointing arrow or a lit piece): what to do, and the way out. Drawn only where the pointer is coarse or the screen is a phone's (pointing.css). */
export function PointingHint({ pointing }: { pointing: Pointing }) {
  const open = pointing.aiming && !pointing.draft;   // while a note is written its sheet is where the pill would be
  return (
    <div className="s-point-hint" data-open={open ? '' : undefined} inert={!open}>
      <span>Tap what you mean, or hold and drag a box</span>
      <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={pointing.stop}><span className="k-btn__label">{pointing.notes.length ? 'Done' : 'Cancel'}</span></button>
    </div>
  );
}
