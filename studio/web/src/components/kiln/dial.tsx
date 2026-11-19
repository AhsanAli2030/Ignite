'use client';

/**
 * Kiln's dial (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): one track with a 28px thumb and marks under it that are buttons; for a number also − and +.
 * The thumb follows the pointer 1:1 keeping where it was grabbed, is thrown with the release speed and lands on the stop its momentum reaches (`Kiln.motion.snap`);
 * a press on the track springs it there; the arrow keys, Home, End, PageUp and PageDown step with no animation. The stop is the page's: `at` draws what is shown, and
 * `onChange` tells it when the thumb is over another stop (`byKey`: it moved without animation). To move the thumb from outside, `set` on the ref (`glide`: spring there).
 * The read-out above the track is the page's too (`read`): a stop's words, or a typeable number.
 */
import { useImperativeHandle, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Icon } from './icon';
import { rise } from './answer';

export type DialHandle = { set(stop: number, glide: boolean): void; get(): number };
export type DialMark = { f: number; text: string; stop: number };

const PAD = 14;   // the thumb's radius: the track runs from the middle of the thumb at one end to the middle at the other
const along = (f: number) => `calc((100% - ${2 * PAD}px) * ${f})`;
const at = (f: number) => ({ left: `calc(${PAD}px + ${along(f)})` });

/** How wide each mark's label may be before it is cut, so no two run together: a mark between others takes the smaller gap; one at an end has the track's end as well. */
function widths(marks: DialMark[]) {
  const f = marks.map((m) => m.f).sort((a, b) => a - b);
  return marks.map((m) => {
    const k = f.indexOf(m.f), gap = Math.min(f[k + 1] === undefined ? 1 : f[k + 1] - m.f, k === 0 ? 1 : m.f - f[k - 1]);
    const edge = m.f <= 0 || m.f >= 1;
    return edge ? `calc(${along(gap * 0.65)} + ${PAD}px)` : along(gap * 1.3);   // a little over the gap: two labels are rarely both full width
  });
}

export function Dial({ ref, label, valueText, count, at: stop, ticks, marks, steps, locked, enter, read, onChange }: {
  ref?: Ref<DialHandle>;
  /** What the slider is for: the question. */
  label: string;
  /** The stop's value in words, for assistive technology. */
  valueText: string;
  /** How many stops there are (at least 2). */
  count: number;
  /** The stop the thumb is over. */
  at: number;
  /** Where the track has a dot, as a fraction of its length. */
  ticks: number[];
  marks: DialMark[];
  /** − and + beside the track. */
  steps?: boolean;
  locked?: boolean;
  enter?: boolean;
  read: ReactNode;
  onChange: (stop: number, byKey: boolean) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const api = useRef<DialHandle | null>(null);
  const latest = useRef({ onChange, locked });
  useLayoutEffect(() => { latest.current = { onChange, locked }; });
  const first = useRef(stop);   // where the thumb starts: after that it is moved by its own motion, never by a render
  useImperativeHandle(ref, () => ({ set: (k, glide) => api.current?.set(k, glide), get: () => api.current?.get() ?? first.current }), []);

  useLayoutEffect(() => {
    const el = track.current, M = window.Kiln?.motion;
    if (!el || !M) return;
    const thumb = el.querySelector<HTMLElement>('.k-dial__thumb')!, fill = el.querySelector<HTMLElement>('.k-dial__fill')!;
    const n = count, sp = M.spring({ value: 0, response: 0.3, damping: 1 }), tr = M.tracker();
    let i = first.current, run: (() => void) | null = null, grab = 0, held = false;
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const W = () => el.clientWidth, px = (k: number) => PAD + (k / (n - 1)) * (W() - 2 * PAD);
    const draw = () => { thumb.style.transform = `translateX(${sp.value.toFixed(1)}px)`; fill.style.transform = `scaleX(${(sp.value / W()).toFixed(4)})`; };
    const near = (x: number) => Math.max(0, Math.min(n - 1, Math.round(((x - PAD) / (W() - 2 * PAD)) * (n - 1))));
    const tell = (k: number, byKey: boolean) => { if (k !== i) { i = k; latest.current.onChange(k, byKey); } };
    const halt = () => { run?.(); run = null; };
    const go = () => { halt(); run = M.run((dt) => { const on = sp.step(dt); draw(); if (!on) run = null; return on; }); };
    const set = (k: number, glide: boolean) => {
      k = Math.max(0, Math.min(n - 1, k)); tell(k, !glide);
      if (glide && !reduced()) { sp.to(px(k), { damping: 1, response: 0.3 }); go(); } else { halt(); sp.set(px(k)); draw(); }
    };
    api.current = { set, get: () => i };

    const down = (e: PointerEvent) => {
      if (e.button || latest.current.locked) return;
      el.setPointerCapture(e.pointerId); held = true; el.setAttribute('data-held', '');
      halt();
      const x = e.clientX - el.getBoundingClientRect().left;
      grab = Math.abs(x - sp.value) <= 16 ? x - sp.value : 0;   // on the thumb: it keeps the offset; on the track: it comes to the pointer
      if (!grab) { if (reduced()) sp.set(M.band(x, PAD, W() - PAD, W())); else { sp.to(M.band(x, PAD, W() - PAD, W()), { response: 0.18, damping: 1 }); go(); } }
      tr.reset(); tr.push(e.timeStamp, e.clientX, 0); tell(near(x - grab), false);
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      const x = e.clientX - el.getBoundingClientRect().left - grab;
      tr.push(e.timeStamp, e.clientX, 0);
      if (run) sp.to(M.band(x, PAD, W() - PAD, W())); else { sp.set(M.band(x, PAD, W() - PAD, W())); draw(); }
      tell(near(x), false);
    };
    const up = (e: PointerEvent) => {
      if (!held) return;
      held = false; el.removeAttribute('data-held');
      const v = tr.velocity(e.timeStamp)[0], stops = Array.from({ length: n }, (_, k) => px(k));
      const to = M.snap(sp.target, v, stops); tell(stops.indexOf(to), false);   // from where the pointer put it: a quick tap on the track has not been sprung there yet
      if (reduced()) { halt(); sp.set(to); draw(); return; }
      sp.velocity = v; sp.to(to, { damping: Math.abs(v) > 400 ? 0.8 : 1, response: 0.32 }); go();
    };
    const key = (e: KeyboardEvent) => {
      if (latest.current.locked) return;
      const page = Math.max(1, Math.round(n / 10));
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'PageUp' ? page : e.key === 'PageDown' ? -page : e.key === 'Home' ? -n : e.key === 'End' ? n : 0;
      if (d) { e.preventDefault(); set(i + d, false); }
    };
    const ro = new ResizeObserver(() => { if (!held) { sp.set(px(i)); draw(); } });
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('keydown', key);
    ro.observe(el); sp.set(px(i)); draw();
    return () => {
      halt(); ro.disconnect(); api.current = null;
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('keydown', key);
    };
  }, [count]);

  const nudge = (d: number, e: MouseEvent<HTMLButtonElement>) => api.current?.set(api.current.get() + d, !!e.detail);
  return (
    <div className="k-dial" data-locked={locked ? '' : undefined} {...rise(enter, 2)}>
      {read}
      <div className="k-dial__slide" data-steps={steps ? '' : undefined}>
        {steps && <button type="button" className="k-dial__step" aria-label="Less" disabled={locked || stop <= 0} onClick={(e) => nudge(-1, e)}><Icon name="minus" /></button>}
        <div ref={track} className="k-dial__track" role="slider" tabIndex={locked ? -1 : 0} aria-label={label} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={stop} aria-valuetext={valueText} aria-disabled={locked || undefined}>
          <span className="k-dial__fill" />
          {ticks.map((f, j) => <i key={j} className="k-dial__tick" style={at(f)} />)}
          <span className="k-dial__thumb" />
        </div>
        {steps && <button type="button" className="k-dial__step" aria-label="More" disabled={locked || stop >= count - 1} onClick={(e) => nudge(1, e)}><Icon name="plus" /></button>}
      </div>
      <div className="k-dial__marks">
        {marks.map((m, j) => (
          <button
            key={m.stop + m.text} type="button" className="k-dial__mark" tabIndex={-1} disabled={locked} data-on={m.stop === stop ? '' : undefined}
            data-edge={m.f <= 0 ? 'start' : m.f >= 1 ? 'end' : undefined} style={{ ...(m.f > 0 && m.f < 1 ? at(m.f) : {}), maxWidth: widths(marks)[j] }} onClick={(e) => api.current?.set(m.stop, !!e.detail)}
          >{m.text}</button>
        ))}
      </div>
    </div>
  );
}
