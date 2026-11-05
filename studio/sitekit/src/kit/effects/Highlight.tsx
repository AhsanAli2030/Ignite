import type { ReactNode } from 'react';
import { cn } from '../cn';

export interface HighlightProps {
  className?: string;
  children: ReactNode;
}

/**
 * A few words marked as if with a highlighter, in the accent. The stroke sweeps across as they scroll into view, where the
 * browser can tie an animation to scrolling; everywhere else it is simply there. Needs no JavaScript.
 */
export function Highlight({ className, children }: HighlightProps) {
  return <mark className={cn('kit-highlight', className)}>{children}</mark>;
}
