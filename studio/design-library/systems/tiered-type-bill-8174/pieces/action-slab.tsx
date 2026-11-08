'use client';

import { motion, useReducedMotion } from 'motion/react';
import { LinkButton, cn } from '@/kit';

type ActionSlabProps = {
  href: string;
  label: string;
  className?: string;
};

export function ActionSlab({ href, label, className }: ActionSlabProps) {
  const still = useReducedMotion();

  return (
    <motion.div
      className={cn('w-full origin-left md:w-fit', className)}
      animate={still ? undefined : { scale: [1, 1.035, 1, 1] }}
      transition={still ? undefined : { duration: 1.4, times: [0, 0.1, 0.24, 1], ease: 'easeOut', repeat: Infinity }}
    >
      <LinkButton
        href={href}
        size="lg"
        className="w-full justify-start rounded-none font-heading text-2xl font-normal uppercase md:w-auto md:text-4xl"
      >
        {label}
      </LinkButton>
    </motion.div>
  );
}
