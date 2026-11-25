'use client';

/**
 * The theater's clock, in ms since the Approve. Live, it is the server's now (the page's clock corrected by `skew`).
 * A replay keeps its own time, which runs at 1×, 2× or 4× through the run with its idle stretches shortened (`map`);
 * a simulation (`sim`) runs the same way with nothing shortened, so the live code path can be watched again. It ticks
 * as often as `hzOf(t)` asks (fast while something is performed, slow while live, not at all once the run is over)
 * and holds still while the tab is hidden.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Compressed } from './timeline';

export type ClockMode = 'live' | 'replay' | 'sim';
export type Speed = 1 | 2 | 4;
export type Clock = {
  /** Real ms since the Approve: what had happened by now. */
  t: number;
  /** The replay's own ms (live: the same as `t`). */
  v: number;
  playing: boolean;
  speed: Speed;
  play(): void;
  pause(): void;
  seek(v: number): void;
  setSpeed(s: Speed): void;
};

type Replay = { v: number; playing: boolean; speed: Speed };

export function useTheaterClock({ mode, t0, skew, hzOf, map, startAt = 0, speed = 1 }: { mode: ClockMode; t0: number; skew: number; hzOf: (t: number) => number; map: Compressed; startAt?: number; speed?: Speed }): Clock {
  const [now, setNow] = useState(() => Date.now());
  const [replay, setReplay] = useState<Replay>({ v: startAt, playing: true, speed });
  const rate = useRef(hzOf);
  const state = useRef({ mode, t0, skew, map, replay });
  useEffect(() => {
    rate.current = hzOf;
    state.current = { mode, t0, skew, map, replay };
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = Date.now();
    const hzNow = () => {
      const s = state.current;
      return rate.current(s.mode === 'live' ? Date.now() - s.skew - s.t0 : s.map.toReal(s.replay.v));
    };
    const tick = () => {
      const n = Date.now();
      const dt = n - last;
      last = n;
      const s = state.current;
      const hz = hzNow();
      // over: nothing moves (a replay played again, or a run continued, sets it going again)
      if (!document.hidden && (hz > 0 || s.mode !== 'live')) {
        if (s.mode === 'live') setNow(n);
        // (a replay starts once its run is on the page, `t0` known: never part-way through for the seconds its events took to load)
        else if (s.t0 > 0) setReplay((r) => (r.playing && r.v < s.map.end ? { ...r, v: Math.min(s.map.end, r.v + dt * r.speed) } : r));
      }
      timer = setTimeout(tick, hz > 0 ? Math.round(1000 / hz) : 1000);
    };
    timer = setTimeout(tick, Math.round(1000 / Math.max(1, hzNow())));
    return () => { if (timer) clearTimeout(timer); };
  }, []);

  const play = useCallback(() => setReplay((r) => ({ ...r, playing: true, v: r.v >= map.end ? 0 : r.v })), [map]);
  const pause = useCallback(() => setReplay((r) => ({ ...r, playing: false })), []);
  const seek = useCallback((v: number) => setReplay((r) => ({ ...r, v: Math.max(0, v) })), []);
  const setSpeed = useCallback((speed: Speed) => setReplay((r) => ({ ...r, speed })), []);

  if (mode === 'live') {
    const t = Math.max(0, now - skew - t0);
    return { t, v: t, playing: true, speed: 1, play, pause, seek, setSpeed };
  }
  return { t: Math.max(0, map.toReal(replay.v)), v: replay.v, playing: replay.playing && replay.v < map.end, speed: replay.speed, play, pause, seek, setSpeed };
}
