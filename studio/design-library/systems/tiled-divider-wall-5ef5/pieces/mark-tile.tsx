'use client';

import { motion, useReducedMotion } from 'motion/react';
import { Section, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

const WAVE = [46, 92, 138, 70, 160, 112, 54, 124, 84, 148, 62, 100];
const TAPE = [18, 52, 86, 120, 154];
const DOTS: [number, number, number][] = [
  [26, 34, 9], [78, 22, 5], [132, 44, 13], [176, 26, 6], [48, 86, 6], [104, 96, 16],
  [164, 92, 8], [22, 140, 13], [76, 152, 7], [130, 148, 9], [178, 160, 12], [52, 184, 5],
];

function Art({ art }: { art: 'grooves' | 'wave' | 'tape' | 'dots' }) {
  if (art === 'grooves') return <IdeaMark className="h-full w-auto max-w-full" />;
  return (
    <svg viewBox="0 0 200 200" fill="currentColor" aria-hidden className="block h-full max-h-full w-auto max-w-full" preserveAspectRatio="xMinYMin meet">
      {art === 'wave' && WAVE.map((h, i) => <rect key={i} x={4 + i * 16.4} y={100 - h / 2} width="10" height={h} />)}
      {art === 'tape' && TAPE.map((y, i) => <rect key={y} x="0" y={y} width={200 - i * 26} height="22" />)}
      {art === 'dots' && DOTS.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
    </svg>
  );
}

/**
 * A square labelled tile with the mark half out of it. It bounces in as it
 * enters the view and the mark slides further out on hover. `label` is one of
 * the site's own words. Size and rotate through className.
 */
export function MarkTile({
  label,
  art = 'grooves',
  tone = 'accent',
  className,
}: {
  label: string;
  art?: 'grooves' | 'wave' | 'tape' | 'dots';
  tone?: 'surface' | 'ink' | 'accent';
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn('group w-full', className)}
      initial={{ y: 26, scale: 0.9 }}
      whileInView={{ y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 11, mass: 0.8 }}
    >
      <Section as="div" tone="canvas" pad="none" className="relative aspect-square overflow-hidden rounded-site">
        <div className="absolute left-[12%] top-[11%] w-[78%] text-ink transition-transform duration-300 group-hover:translate-x-1/4">
          <IdeaMark />
        </div>
        <Section
          as="div"
          tone={tone}
          pad="none"
          className="absolute inset-y-0 left-0 flex w-[70%] flex-col justify-between gap-2 rounded-site p-3 md:p-4"
        >
          <div className="min-h-0 flex-1">
            <Art art={art} />
          </div>
          <p className="break-words text-left text-xs font-medium uppercase tracking-[0.2em]">{label}</p>
        </Section>
      </Section>
    </motion.div>
  );
}
