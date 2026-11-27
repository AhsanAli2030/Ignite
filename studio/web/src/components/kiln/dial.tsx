'use client';

/**
 * Kiln's dial (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): one track with a 28px thumb and marks under it that are buttons; for a number also − and +.
 * The thumb follows the pointer 1:1 keeping where it was grabbed, is thrown with the release speed and lands on the stop its momentum reaches (`Kiln.motion.snap`);
 * a press on the track springs it there; the arrow keys, Home, End, PageUp and PageDown step with no animation. One pointer drives it: the one that pressed, until it
 * lifts (a second finger is ignored); a cancelled press (the system took the touch) puts the thumb back on the stop it had. The stop is the page's: `at` draws what is
 * shown, and `onChange` tells it when the thumb is over another stop (`byKey`: it moved without animation). To move the thumb from outside, `set` on the ref (`glide`:
 * spring there); `drop` when the answer has gone, which ends a drag where the thumb is and takes nothing more until `locked` is false again.
 * The read-out above the track is the page's too (`read`): a stop's words, or a typeable number.
 */
import { useImperativeHandle, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Icon } from './icon';
import { rise } from './answer';
import { reducedMotion } from '@/lib/reduced-motion';

export type DialHandle = { set(stop: number, glide: boolean): void; get(): number; drop(): void };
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

type Api = DialHandle & { thaw(): void };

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
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const latest = useRef({ onChange, locked });
  useLayoutEffect(() => { latest.current = { onChange, locked }; });
  const first = useRef(stop);   // where the thumb starts: after that it is moved by its own motion, never by a render
  useImperativeHandle(ref, () => ({ set: (k, glide) => api.current?.set(k, glide), get: () => api.current?.get() ?? first.current, drop: () => api.current?.drop() }), []);

  useLayoutEffect(() => {
    const el = track.current, M = window.Kiln?.motion;
    if (!el || !M) return;
    const thumb = el.querySelector<HTMLElement>('.k-dial__thumb')!, fill = el.querySelector<HTMLElement>('.k-dial__fill')!;
    const n = count, sp = M.spring({ value: 0, response: 0.3, damping: 1 }), tr = M.tracker();
    let i = first.current, run: (() => void) | null = null, grab = 0, held = false, pid = -1, began = i, frozen = false;
    const reduced = () => reducedMotion();
    const W = () => el.clientWidth, px = (k: number) => PAD + (k / (n - 1)) * (W() - 2 * PAD);
    const draw = () => { thumb.style.transform = `translateX(${sp.value.toFixed(1)}px)`; fill.style.transform = `scaleX(${(sp.value / W()).toFixed(4)})`; };
    const near = (x: number) => Math.max(0, Math.min(n - 1, Math.round(((x - PAD) / (W() - 2 * PAD)) * (n - 1))));
    // a change by key leaves nothing to animate, not the marks' colour either (`data-quick`); the next change by a pointer takes it off
    const tell = (k: number, byKey: boolean) => { box.current?.toggleAttribute('data-quick', byKey); if (k !== i) { i = k; latest.current.onChange(k, byKey); } };
    const halt = () => { run?.(); run = null; };
    const go = () => { halt(); run = M.run((dt) => { const on = sp.step(dt); draw(); if (!on) run = null; return on; }); };
    /** To a stop, from where the thumb is drawn, at rest: not thrown. */
    const settle = (k: number) => {
      if (reduced()) { halt(); sp.set(px(k)); draw(); return; }
      sp.velocity = 0; sp.to(px(k), { damping: 1, response: 0.3 }); go();
    };
    const set = (k: number, glide: boolean) => {
      k = Math.max(0, Math.min(n - 1, k)); tell(k, !glide);
      if (glide && !reduced()) { sp.to(px(k), { damping: 1, response: 0.3 }); go(); } else { halt(); sp.set(px(k)); draw(); }
    };
    /** The press is over: this pointer is let go and the thumb is no longer held. */
    const end = () => {
      if (pid >= 0 && el.hasPointerCapture(pid)) el.releasePointerCapture(pid);
      held = false; pid = -1; el.removeAttribute('data-held');
    };
    /** The answer has gone: a drag in progress ends where the thumb is (the stop the page was last told), and nothing is taken until `thaw`. */
    const drop = () => { frozen = true; if (held) { end(); settle(i); } };
    /** The press was taken away (the system cancelled the touch, or the pointer's capture was lost): back to the stop it had at press, nothing thrown, nothing kept. */
    const cancel = () => { if (!held) return; end(); tell(began, false); settle(began); };
    api.current = { set: (k, glide) => { if (!frozen) set(k, glide); }, get: () => i, drop, thaw: () => { frozen = false; } };

    const down = (e: PointerEvent) => {
      if (e.button || held || frozen || latest.current.locked) return;   // one pointer drives the thumb: a second is not a second grab
      el.setPointerCapture(e.pointerId); held = true; pid = e.pointerId; began = i; el.setAttribute('data-held', ''); box.current?.removeAttribute('data-quick');
      halt();
      const x = e.clientX - el.getBoundingClientRect().left, onThumb = Math.abs(x - sp.value) <= 16;
      grab = onThumb ? x - sp.value : 0;   // on the thumb: it keeps the offset; on the track: it comes to the pointer
      if (onThumb) sp.set(sp.value);   // caught where it is drawn: it is not still bound for where it was going
      else if (reduced()) { sp.set(M.band(x, PAD, W() - PAD, W())); draw(); }
      else { sp.to(M.band(x, PAD, W() - PAD, W()), { response: 0.18, damping: 1 }); go(); }
      tr.reset(); tr.push(e.timeStamp, e.clientX, 0); tell(near(x - grab), false);
    };
    const move = (e: PointerEvent) => {
      if (!held || e.pointerId !== pid) return;
      if (latest.current.locked) { drop(); return; }
      const x = e.clientX - el.getBoundingClientRect().left - grab;
      tr.push(e.timeStamp, e.clientX, 0);
      if (run) sp.to(M.band(x, PAD, W() - PAD, W())); else { sp.set(M.band(x, PAD, W() - PAD, W())); draw(); }
      tell(near(x), false);
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== pid) return;
      if (latest.current.locked) { drop(); return; }
      end();
      const v = tr.velocity(e.timeStamp)[0], stops = Array.from({ length: n }, (_, k) => px(k));
      const to = M.snap(sp.target, v, stops); tell(stops.indexOf(to), false);   // from where the pointer put it: a quick tap on the track has not been sprung there yet
      if (reduced()) { halt(); sp.set(to); draw(); return; }
      sp.velocity = v; sp.to(to, { damping: Math.abs(v) > 400 ? 0.8 : 1, response: 0.32 }); go();
    };
    const lost = (e: PointerEvent) => { if (e.pointerId === pid) cancel(); };
    const key = (e: KeyboardEvent) => {
      if (latest.current.locked || frozen) return;
      const page = Math.max(1, Math.round(n / 10));
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'PageUp' ? page : e.key === 'PageDown' ? -page : e.key === 'Home' ? -n : e.key === 'End' ? n : 0;
      if (d) { e.preventDefault(); set(i + d, false); }
    };
    const ro = new ResizeObserver(() => { if (!held) { sp.set(px(i)); draw(); } });
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', lost); el.addEventListener('lostpointercapture', lost); el.addEventListener('keydown', key);
    ro.observe(el); sp.set(px(i)); draw();
    return () => {
      halt(); ro.disconnect(); api.current = null;
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', lost); el.removeEventListener('lostpointercapture', lost); el.removeEventListener('keydown', key);
    };
  }, [count]);
  // the answer is being read: a drag in progress ends, and the dial takes nothing until it is unlocked (a failed turn)
  useLayoutEffect(() => { if (locked) api.current?.drop(); else api.current?.thaw(); }, [locked]);

  const nudge = (d: number, e: MouseEvent<HTMLButtonElement>) => {
    if (d < 0 ? stop <= 0 : stop >= count - 1) return;   // at an end: the button stays focusable, and a press does nothing
    api.current?.set(api.current.get() + d, !!e.detail);
  };
  return (
    <div ref={box} className="k-dial" data-locked={locked ? '' : undefined} {...rise(enter, 2)}>
      {read}
      <div className="k-dial__slide" data-steps={steps ? '' : undefined}>
        {steps && <button type="button" className="k-dial__step" aria-label="Less" disabled={locked} aria-disabled={stop <= 0 || undefined} onClick={(e) => nudge(-1, e)}><Icon name="minus" /></button>}
        <div ref={track} className="k-dial__track" role="slider" tabIndex={locked ? -1 : 0} aria-label={label} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={stop} aria-valuetext={valueText} aria-disabled={locked || undefined}>
          <span className="k-dial__fill" />
          {ticks.map((f, j) => <i key={j} className="k-dial__tick" style={at(f)} />)}
          <span className="k-dial__thumb" />
        </div>
        {steps && <button type="button" className="k-dial__step" aria-label="More" disabled={locked} aria-disabled={stop >= count - 1 || undefined} onClick={(e) => nudge(1, e)}><Icon name="plus" /></button>}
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
