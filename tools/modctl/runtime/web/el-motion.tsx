'use client';

/**
 * Kit elements that move, for public and customer areas: `splitText`, `marquee`, `countUp`, `imageReveal`, and what a view's
 * `motion` compiles to. All of them come from Studio's kit (./site) and show everything at once to someone who asked for less motion.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { formatMoney } from './format';
import { number, numOf, part, type ElBase } from './el-kit';
import { CountUp } from './site/CountUp';
import { ImageReveal } from './site/ImageReveal';
import { Marquee } from './site/Marquee';
import { SplitText } from './site/SplitText';

export { Reveal as ElReveal } from './site/Reveal';
export { Stagger as ElStagger, StaggerItem as ElStaggerItem } from './site/Stagger';

export function ElSplitText({ text, level = 'h2', by = 'word', studio, parts, className }: ElBase & { text: string; level?: 'h1' | 'h2' | 'h3' | 'p'; by?: 'word' | 'char' | 'line' }) {
  return <SplitText text={text} as={level} by={by} {...part('splitText', 'root', parts, className)} data-studio={studio} />;
}

export function ElMarquee({ speed, reverse, gap, children, studio, parts, className }: ElBase & { speed?: number; reverse?: boolean; gap?: number; children?: React.ReactNode }) {
  return (
    <div {...part('marquee', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <Marquee speed={speed} reverse={reverse} gap={gap} pauseOnHover>{children}</Marquee>
    </div>
  );
}

export function ElCountUp({ value, format, studio, parts, className }: ElBase & { value: unknown; format?: 'money' | 'number' | 'text' }) {
  const shown = format === 'money' ? formatMoney(numOf(value)) : format === 'number' ? number(numOf(value)) : String(value ?? '');
  return <span {...part('countUp', 'root', parts, cn('tabular-nums', className))} data-studio={studio}><CountUp value={shown} /></span>;
}

export function ElImageReveal({ src, alt, aspect, direction, priority, studio, parts, className }: ElBase & { src: string; alt?: string; aspect?: string; direction?: 'up' | 'down' | 'left' | 'right'; priority?: boolean }) {
  return (
    <div {...part('imageReveal', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <ImageReveal src={src} alt={alt ?? ''} aspect={aspect} direction={direction} priority={priority} />
    </div>
  );
}
