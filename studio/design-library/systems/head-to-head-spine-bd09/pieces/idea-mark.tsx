'use client';

import { useRef } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@/kit';

const RAYS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
const BARS = [126, 134, 142, 150, 158];

function ClassicDetail({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={58} fill="none" stroke="currentColor" strokeWidth={8} />
      <circle cx={cx} cy={cy} r={50} fill="none" stroke="currentColor" strokeWidth={1.5} />
      {RAYS.map((a) => (
        <line
          key={a}
          x1={cx}
          y1={cy}
          x2={cx + Math.cos(a) * 50}
          y2={cy + Math.sin(a) * 50}
          stroke="currentColor"
          strokeWidth={1}
        />
      ))}
      <circle cx={cx} cy={cy} r={9} fill="currentColor" />
    </g>
  );
}

function ModernDetail({ cx, cy, disc }: { cx: number; cy: number; disc?: boolean }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={55} fill="none" stroke="currentColor" strokeWidth={14} />
      {[0, 1, 2].map((i) => {
        const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(a) * 48}
            y2={cy + Math.sin(a) * 48}
            stroke="currentColor"
            strokeWidth={6}
          />
        );
      })}
      {disc ? <circle cx={cx} cy={cy} r={30} fill="none" stroke="currentColor" strokeWidth={3} /> : null}
      <circle cx={cx} cy={cy} r={9} fill="currentColor" />
    </g>
  );
}

function ClassicFigure() {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <ClassicDetail cx={110} cy={198} />
      <path d="M38 198 A72 72 0 0 1 170 158" strokeWidth={4} />
      <path d="M380 157 A71 71 0 0 1 497 158" strokeWidth={4} />
      <path d="M385 82 L438 198" strokeWidth={6} />
      <path d="M385 92 L210 100 L110 198" strokeWidth={4} />
      <path d="M388 112 L320 222 L198 222 L110 198" strokeWidth={4} />
      <path d="M210 100 L205 222" strokeWidth={4} />
      <path d="M225 96 Q235 60 300 60 Q365 60 378 90 Q330 108 225 96 Z" fill="currentColor" strokeWidth={2} />
      <path d="M120 92 Q150 82 222 88 L220 100 Q170 106 130 104 Z" fill="currentColor" strokeWidth={2} />
      <circle cx={285} cy={192} r={30} strokeWidth={5} />
      <rect x={258} y={120} width={54} height={46} strokeWidth={3} />
      {BARS.map((y) => (
        <line key={y} x1={252} y1={y} x2={318} y2={y} strokeWidth={2.5} />
      ))}
      <path d="M262 150 Q236 234 180 236 L56 226" strokeWidth={5} />
      <circle cx={405} cy={72} r={16} strokeWidth={4} />
      <path d="M385 82 L372 50 L346 44" strokeWidth={4} />
    </g>
  );
}

function ModernFigure() {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <ModernDetail cx={890} cy={198} />
      <path d="M505 165 A66 66 0 0 1 612 155" strokeWidth={5} />
      <path d="M618 80 L562 198" strokeWidth={10} />
      <path d="M622 92 L760 135 L760 178" strokeWidth={12} />
      <path d="M760 176 L890 198" strokeWidth={9} />
      <path d="M745 122 L880 88" strokeWidth={5} />
      <path d="M630 78 L680 58 L750 68 L772 104 L660 112 Z" fill="currentColor" strokeWidth={2} />
      <path d="M768 86 L872 74 L884 90 L778 108 Z" fill="currentColor" strokeWidth={2} />
      <path d="M660 130 L745 130 L760 205 L680 216 Z" fill="currentColor" fillOpacity={0.22} strokeWidth={5} />
      <path d="M672 146 L742 146 M676 164 L748 164 M680 182 L752 182" strokeWidth={2.5} />
      <path d="M700 218 L800 228 L872 192" strokeWidth={7} />
      <path d="M600 88 L612 54 L642 62 L632 98 Z" fill="currentColor" strokeWidth={2} />
      <path d="M636 62 L662 42" strokeWidth={5} />
    </g>
  );
}

export function IdeaMark({
  title,
  classicLabel,
  modernLabel,
  caption,
  detail = 'full',
  backing = 'bg-canvas',
  className,
}: {
  /** What the drawing shows, read by screen readers. */
  title: string;
  /** Tracked label under the left figure: "CLASSIC" or an item's name. */
  classicLabel?: string;
  /** Tracked label under the right figure: "MODERN" or an item's name. */
  modernLabel?: string;
  /** The line saying the drawing is illustrative. Give it wherever `detail` is "full". */
  caption?: string;
  /** "full" draws both figures; "mark" only a small detail. */
  detail?: 'full' | 'mark';
  /** The band's own background, so the caption interrupts the spine. */
  backing?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const reduce = useReducedMotion();
  const markOnly = detail === 'mark';
  const travel = markOnly ? 60 : 180;
  const settled = inView || reduce;
  const transition = reduce
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 70, damping: 15, mass: 1.1 };

  return (
    <div ref={ref} className={cn('w-full', className)}>
      <svg
        viewBox={markOnly ? '370 130 260 136' : '0 0 1000 272'}
        role="img"
        aria-label={title}
        className="block h-auto w-full"
      >
        <motion.g initial={{ x: -travel }} animate={{ x: settled ? 0 : -travel }} transition={transition}>
          {markOnly ? <ClassicDetail cx={438} cy={198} /> : <ClassicFigure />}
          {markOnly ? null : <ClassicDetail cx={438} cy={198} />}
        </motion.g>
        <motion.g
          className="text-mark"
          initial={{ x: travel }}
          animate={{ x: settled ? 0 : travel }}
          transition={transition}
        >
          {markOnly ? <ModernDetail cx={562} cy={198} disc /> : <ModernFigure />}
          {markOnly ? null : <ModernDetail cx={562} cy={198} disc />}
        </motion.g>
      </svg>
      {classicLabel || modernLabel ? (
        <div className="mt-4 grid grid-cols-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
          <span className="break-words pr-4 text-right">{classicLabel}</span>
          <span className="break-words pl-4 text-left">{modernLabel}</span>
        </div>
      ) : null}
      {caption ? (
        <p className="mt-3 text-center text-sm text-muted">
          <span className={cn('px-4', backing)}>{caption}</span>
        </p>
      ) : null}
    </div>
  );
}
