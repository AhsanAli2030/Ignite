'use client';

import { useEffect, useState } from 'react';
import { site } from '@/site/config';
import { cn } from './cn';
import { useReducedMotion } from './internal/motion';

type Unit = 'days' | 'hours' | 'minutes' | 'seconds';

export interface CountdownProps {
  /** The moment, as ISO 8601: `2027-06-12T18:00:00+01:00`. It has to be a date the brief gives. */
  to: string;
  /** Said once the moment has passed. The date stays if there are no words for it. */
  ended?: string;
  /** The words for each unit, when the site isn't in English. */
  labels?: Partial<Record<Unit, string>>;
  className?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Days, hours, minutes and seconds to a date. The server sends the date itself, so with no JavaScript it still says when, and
 * nothing differs on hydration. With reduced motion the seconds aren't shown and it changes once a minute.
 */
export function Countdown({ to, ended, labels, className }: CountdownProps) {
  const target = Date.parse(to);
  const reduced = useReducedMotion();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (Number.isNaN(target)) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, reduced ? 60_000 : 1000);
    return () => clearInterval(timer);
  }, [target, reduced]);

  const date = Number.isNaN(target) ? to : new Intl.DateTimeFormat(site.locale, { dateStyle: 'long', timeZone: 'UTC' }).format(target);
  const box = cn('block min-h-[4.5rem]', className);

  if (now === null || now >= target) {
    return <time dateTime={to} className={cn(box, 'font-heading text-title')}>{now !== null && ended ? ended : date}</time>;
  }

  const left = target - now;
  const parts: { unit: Unit; value: number; shown: string }[] = [
    { unit: 'days', value: Math.floor(left / 86_400_000), shown: String(Math.floor(left / 86_400_000)) },
    { unit: 'hours', value: Math.floor(left / 3_600_000) % 24, shown: pad(Math.floor(left / 3_600_000) % 24) },
    { unit: 'minutes', value: Math.floor(left / 60_000) % 60, shown: pad(Math.floor(left / 60_000) % 60) },
    ...(reduced ? [] : [{ unit: 'seconds' as const, value: Math.floor(left / 1000) % 60, shown: pad(Math.floor(left / 1000) % 60) }]),
  ];
  const word = (unit: Unit, n: number) => labels?.[unit] ?? (n === 1 ? unit.slice(0, -1) : unit);

  return (
    <time dateTime={to} role="timer" aria-live="off" aria-label={date} className={cn(box, 'flex flex-wrap gap-x-8 gap-y-3')}>
      {parts.map((p) => (
        <span key={p.unit} className="flex flex-col">
          <span className="font-heading text-title tabular-nums">{p.shown}</span>
          <span className="text-sm">{word(p.unit, p.value)}</span>
        </span>
      ))}
    </time>
  );
}
