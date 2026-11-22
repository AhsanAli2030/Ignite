'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { cn } from '@/kit';

const SIZES = {
  page: 'text-[clamp(3.5rem,19vw,20rem)] leading-[0.85]',
  poster: 'text-[clamp(3rem,15vw,15rem)] leading-[0.85]',
  bill: 'text-[clamp(2.25rem,9vw,8rem)] leading-[0.9]',
};

/**
 * A giant poster word that rises as it scrolls in: it stands up from
 * its baseline and is full height by the time it reaches the middle of the screen.
 * `\n` in `text` forces a line break.
 */
export function PosterLine({
  text,
  as = 'h2',
  size = 'poster',
  className,
}: {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p';
  size?: 'page' | 'poster' | 'bill';
  className?: string;
}) {
  const Tag = as;
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] });
  const scaleY = useTransform(scrollYProgress, [0, 1], [0.55, 1]);

  return (
    <Tag
      className={cn(
        'mx-auto w-full max-w-none whitespace-pre-line text-center font-heading font-normal uppercase tracking-tight [overflow-wrap:anywhere]',
        SIZES[size],
        className,
      )}
    >
      <motion.span
        ref={ref}
        className="block"
        style={mounted && !reduced ? { scaleY, transformOrigin: '50% 100%' } : undefined}
      >
        {text}
      </motion.span>
    </Tag>
  );
}
