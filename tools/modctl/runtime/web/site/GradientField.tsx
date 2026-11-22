// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { cn } from './cn';

export interface GradientFieldProps {
  /** How strongly the colours show, 0 to 1. */
  intensity?: number;
  className?: string;
}

/**
 * A slow, soft drift of the accent and surface colours behind a section's content. Put it first inside a Section (or any
 * `relative isolate` parent). Still with reduced motion.
 */
export function GradientField({ intensity = 0.55, className }: GradientFieldProps) {
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)} style={{ opacity: intensity }}>
      <span className="kit-field-a" />
      <span className="kit-field-b" />
      <span className="kit-field-c" />
    </div>
  );
}
