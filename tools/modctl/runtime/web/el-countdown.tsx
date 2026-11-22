'use client';

/** Kit element `countdown`: the time left until a moment, live, turning to the warning tone as it nears. */
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { part, type ElBase } from './el-kit';
import { t, tn } from './text';

/** How far this device's clock is from the server's, once it is known. */
function useServerOffset(on: boolean): number {
  const res = useQuery({
    queryKey: ['server-time'],
    enabled: on,
    staleTime: 300_000,
    queryFn: async () => {
      const asked = Date.now();
      const { now } = await api.serverTime();
      return new Date(now).getTime() - (asked + Date.now()) / 2;
    },
  });
  return on ? (res.data ?? 0) : 0;
}

/** Ticks once a second while under an hour is left, else once a minute; pauses while the tab is hidden. */
function useTicking(target: number | undefined): number | undefined {
  const [now, setNow] = React.useState<number | undefined>(undefined);
  React.useEffect(() => {
    if (target === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const left = target - n;
      timer = setTimeout(tick, left > 0 && left < 3_600_000 ? 1000 : 30_000);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        tick();
      }
    };
    tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [target]);
  return now;
}

function parts3(ms: number): { d: number; h: number; m: number; s: number } {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(total / 86400), h: Math.floor((total % 86400) / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}

export function ElCountdown({
  to,
  prefix,
  doneText,
  warnBelow = 60,
  variant = 'text',
  studio,
  parts,
  className,
  serverTime = false,
}: ElBase & { to: unknown; prefix?: string; doneText?: string; warnBelow?: number; serverTime?: boolean }) {
  const offset = useServerOffset(serverTime);
  const target = to ? new Date(to as string).getTime() - offset : undefined;
  const now = useTicking(target);
  // nothing until the client knows the time (server and first client render agree)
  if (target === undefined || Number.isNaN(target) || now === undefined) return null;
  const left = target - now;
  const done = left <= 0;
  const warn = !done && left < warnBelow * 60_000;
  const { d, h, m, s } = parts3(left);
  let time: string;
  if (variant === 'seconds') time = `${d * 86400 + h * 3600 + m * 60 + s}s`;
  else if (variant === 'clock' && d === 0) time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  else if (d > 0) time = [tn('el.countdown.days', d), h ? tn('el.countdown.hours', h) : ''].filter(Boolean).join(' ');
  else if (h > 0) time = [tn('el.countdown.hours', h), m ? tn('el.countdown.minutes', m) : ''].filter(Boolean).join(' ');
  else if (m > 0) time = tn('el.countdown.minutes', m);
  else time = tn('el.countdown.seconds', s);
  const state = done ? 'done' : warn ? 'warning' : 'running';
  const look =
    variant === 'pill'
      ? cn('inline-flex items-center gap-1.5 rounded-full ds-shape px-2.5 py-1 text-xs font-medium', done ? 'bg-muted text-muted-foreground' : warn ? 'bg-warning-soft text-warning' : 'bg-primary-soft text-primary')
      : cn('inline-flex items-baseline gap-1 text-sm', done ? 'text-muted-foreground' : warn ? 'text-warning' : 'text-foreground');
  return (
    <span role="timer" aria-live="off" data-variant={variant} {...part('countdown', 'root', parts, cn(look, className), state)} data-studio={studio}>
      {done ? (
        <span {...part('countdown', 'time', parts)}>{doneText ?? t('el.countdown.done')}</span>
      ) : (
        <>
          {prefix ? <span {...part('countdown', 'prefix', parts, 'font-normal')}>{prefix}</span> : null}
          <span {...part('countdown', 'time', parts, cn('font-semibold tabular-nums', variant === 'clock' && 'font-mono'))}>{time}</span>
        </>
      )}
    </span>
  );
}
