'use client';

import { createElement, useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '../cn';
import { useEntered, type KitTag } from '../internal/motion';
import { useDepth } from './internal';

export interface Type3DProps {
  text: string;
  as?: KitTag;
  /** swing: words hinge up from their baseline; cascade: they fall into place from in front; cylinder: they turn in from the side; unblur: they come into focus out of depth. */
  mode?: 'swing' | 'cascade' | 'cylinder' | 'unblur';
  className?: string;
}

/**
 * A heading whose words swing up into place in depth, one after another, hinged at their baseline. The words are in the
 * server's HTML as they read; nothing moves without JavaScript or under reduced motion.
 */
export function Type3D({ text, as = 'h2', mode = 'swing', className }: Type3DProps) {
  const ref = useRef<HTMLElement>(null);
  const { on } = useDepth();
  const entered = useEntered(ref, { amount: 0.4 });
  // only words still below the fold wait to swing in: a heading already in view at load stays put
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!on || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setArmed(r.top > window.innerHeight * 0.8);
  }, [on]);
  const words = text.split(/\s+/).filter(Boolean);
  const state = !on || !armed ? 'flat' : entered ? 'in' : 'out';
  return createElement(
    as,
    { ref, className: cn('kit-type3d', className), 'data-state': state, 'data-mode': mode, 'aria-label': text, style: { perspective: '700px' } as CSSProperties },
    // the space between words outside each word's box: inside an inline-block it would be trimmed
    words.flatMap((w, i) => [
      <span key={i} aria-hidden="true" className="kit-type3d-word" style={{ '--i': i } as CSSProperties}>{w}</span>,
      i < words.length - 1 ? ' ' : null,
    ]),
  );
}
