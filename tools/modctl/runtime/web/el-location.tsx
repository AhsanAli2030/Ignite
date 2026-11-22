'use client';

/**
 * Kit element `locationReporter`: while it is on the page, a provider's device says where it is, every few seconds. It
 * keeps saying so while standing still, because someone who has gone quiet stops being offered work. It holds the screen
 * awake where the browser allows it, says plainly when location is off, and can stand in a demo location instead.
 */
import * as React from 'react';
import { CrosshairIcon, MapPinOffIcon, NavigationIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { part, type ElBase } from './el-kit';
import { t } from './text';

type Status = 'asking' | 'live' | 'denied' | 'unavailable' | 'demo';
type Fix = { lat: number; lng: number; heading?: number };

const degrees = (r: number) => (r * 180) / Math.PI;
const radians = (d: number) => (d * Math.PI) / 180;

function bearing(a: Fix, b: Fix): number {
  const y = Math.sin(radians(b.lng - a.lng)) * Math.cos(radians(b.lat));
  const x = Math.cos(radians(a.lat)) * Math.sin(radians(b.lat)) - Math.sin(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.cos(radians(b.lng - a.lng));
  return Math.round((degrees(Math.atan2(y, x)) + 360) % 360);
}

export function ElLocationReporter({
  every = 5,
  demoLat,
  demoLng,
  variant = 'chip',
  studio,
  parts,
  className,
}: ElBase & { every?: number; demoLat?: number; demoLng?: number }) {
  const [status, setStatus] = React.useState<Status>('asking');
  const fix = React.useRef<Fix | null>(null);
  const hasDemo = demoLat !== undefined && demoLng !== undefined;

  const start = React.useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      return () => undefined;
    }
    setStatus('asking');
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const next: Fix = { lat: p.coords.latitude, lng: p.coords.longitude };
        const last = fix.current;
        if (p.coords.heading !== null && !Number.isNaN(p.coords.heading)) next.heading = Math.round(p.coords.heading);
        else if (last && (Math.abs(last.lat - next.lat) > 0.00004 || Math.abs(last.lng - next.lng) > 0.00004)) next.heading = bearing(last, next);
        else next.heading = last?.heading;
        fix.current = next;
        setStatus('live');
      },
      (e) => setStatus(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => start(), [start, attempt]);

  // said on a timer, not on each movement: standing still still counts as being there
  React.useEffect(() => {
    const say = () => {
      if (fix.current && document.visibilityState === 'visible') void api.dispatchPosition(fix.current).catch(() => undefined);
    };
    say();
    const timer = setInterval(say, Math.max(2, every) * 1000);
    return () => clearInterval(timer);
  }, [every, status]);

  // a phone that locks stops reporting, so hold the screen on while this is showing
  React.useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const hold = async () => {
      try {
        const got = await (navigator as unknown as { wakeLock?: { request: (k: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen');
        if (gone) void got?.release();
        else lock = got ?? null;
      } catch {
        /* a browser that won't: the reporter still works while the screen is on */
      }
    };
    void hold();
    const back = () => {
      if (document.visibilityState === 'visible') void hold();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const useDemo = () => {
    fix.current = { lat: demoLat!, lng: demoLng!, heading: 90 };
    setStatus('demo');
    void api.dispatchPosition(fix.current).catch(() => undefined);
  };

  const off = status === 'denied' || status === 'unavailable';
  const Icon = off ? MapPinOffIcon : status === 'asking' ? CrosshairIcon : NavigationIcon;
  const words = { asking: t('el.location.asking'), live: t('el.location.live'), denied: t('el.location.denied'), unavailable: t('el.location.unavailable'), demo: t('el.location.demo') }[status];
  return (
    <div
      role="status"
      {...part(
        'locationReporter',
        'root',
        parts,
        cn(
          'inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-full ds-shape px-3 py-1.5 text-sm',
          off ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success',
          variant === 'panel' && 'flex rounded-2xl p-4',
          className,
        ),
        status,
      )} data-studio={studio}
    >
      <span className="inline-flex items-center gap-1.5">
        <Icon aria-hidden className={cn('size-4', status === 'live' && 'motion-safe:animate-pulse')} />
        <span {...part('locationReporter', 'text', parts)}>{words}</span>
      </span>
      {off ? (
        <span className="inline-flex items-center gap-2">
          <button type="button" onClick={() => setAttempt((n) => n + 1)} {...part('locationReporter', 'retry', parts, 'font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            {t('el.location.retry')}
          </button>
          {hasDemo ? (
            <button type="button" onClick={useDemo} {...part('locationReporter', 'demo', parts, 'font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
              {t('el.location.useDemo')}
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
