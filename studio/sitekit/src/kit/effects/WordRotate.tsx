'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useEntered, useReducedMotion } from '../internal/motion';

export interface WordRotateProps {
  /** The first is what shows with no JavaScript and with reduced motion. */
  words: string[];
  /** Seconds on each word. */
  every?: number;
  className?: string;
}

/**
 * One word in a sentence that changes while it is on screen: "for weddings", "for birthdays". Its box holds the widest word, so
 * nothing beside it moves. A screen reader hears them all, once.
 */
export function WordRotate({ words, every = 2.4, className }: WordRotateProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState(0);
  const inView = useEntered(ref, { once: false, amount: 0.5 });
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!inView || reduced || words.length < 2) return;
    const timer = setInterval(() => setAt((n) => (n + 1) % words.length), every * 1000);
    return () => clearInterval(timer);
  }, [inView, reduced, words.length, every]);

  return (
    <span ref={ref} className={cn('inline-grid text-left', className)}>
      <span className="sr-only">{words.join(', ')}</span>
      {words.map((word, i) => (
        <span key={word} aria-hidden="true" data-on={i === at ? '' : undefined} className="kit-word col-start-1 row-start-1 whitespace-nowrap">
          {word}
        </span>
      ))}
    </span>
  );
}
