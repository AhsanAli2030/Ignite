'use client';

/**
 * The controls that are a dial: a line with stops, least to most (`scale`), and a number in a range (`number`). The send button says the answer in words; a form
 * that sends the control (`take`) has its own buttons, and takes what the dial shows instead.
 */
import { useRef, useState } from 'react';
import { answerText, type AskControl } from 'studio-shared';
import { AnswerSend, pressed } from '@/components/kiln/answer';
import { Dial, type DialHandle } from '@/components/kiln/dial';
import type { Sent } from './index';
import { leaveAs, leftAs, lower, useKeys, usePreview, useTake, type Ctl } from './shared';

export function Scale({ line, control, locked, enter, answer, preview, root, answered, take }: Ctl) {
  const n = line.options.length;
  const [stop, setStop] = useState(() => leftAs<number>(line.id) ?? Math.max(0, line.at.indexOf(control.kind === 'scale' ? control.at : 0)));
  const [swap, setSwap] = useState(false);   // the read-out changes with a fade, unless a key moved the thumb
  const dial = useRef<DialHandle>(null);
  usePreview(preview, locked, answered, [stop]);
  // the stop, as the answer: a thumb that is being dragged when it goes ends where it is, so the read-out stays what was sent, and it is left to come back there
  const asAnswer = (): Sent => { dial.current?.drop(); leaveAs(line.id, stop); return { text: answerText(control, line.options, { option: stop }) ?? line.options[stop], pick: { option: stop }, from: null }; };
  const send = (from: HTMLElement | null) => answer({ ...asAnswer(), from });
  useTake(take, locked ? null : asAnswer);
  useKeys(root, locked ? null : (e) => {
    const k = +e.key;
    if (k >= 1 && k <= n) { dial.current?.set(k - 1, false); return true; }
    if (e.key === 'Enter') { send(null); return true; }
  });
  const detail = line.details[stop];
  return (
    <>
      <Dial
        ref={dial} label={line.text} valueText={detail ? `${line.options[stop]}. ${detail}` : line.options[stop]} count={n} at={stop} locked={locked} enter={enter}
        ticks={line.options.map((_, k) => k / (n - 1))} marks={line.options.map((text, k) => ({ f: k / (n - 1), text, stop: k }))}
        onChange={(k, byKey) => { setStop(k); setSwap(!byKey); }}
        read={(
          // every stop's read-out is laid in the same place, hidden, so the read-out is as tall as the tallest and the track under it never moves
          <div className="k-dial__read" data-stop="" data-swap={swap ? '' : undefined}>
            <div className="k-dial__stop"><span key={stop} className="k-dial__t">{line.options[stop]}</span>{detail && <span key={`d${stop}`} className="k-dial__d">{detail}</span>}</div>
            {line.options.map((text, k) => <div key={k} className="k-dial__stop" aria-hidden="true"><span className="k-dial__t">{text}</span>{line.details[k] && <span className="k-dial__d">{line.details[k]}</span>}</div>)}
          </div>
        )}
      />
      {!take && <AnswerSend text={`Choose ${lower(line.options[stop])}`} locked={locked} enter={enter} onPress={(e) => send(pressed(e))} />}
    </>
  );
}

/** Rounds away the noise of `min + k * step` (0.1 + 0.2). */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;
/** Whether what is typed is a number: not empty, not a lone "-" or ".". */
const readable = (t: string) => t !== '' && Number.isFinite(Number(t));

export function Count({ line, control, locked, enter, answer, root, take }: Ctl) {
  const { min, max, step, value, unit, marks = [] } = control as Extract<AskControl, { kind: 'number' }>;
  const count = Math.round((max - min) / step) + 1;
  const idx = (v: number) => Math.max(0, Math.min(count - 1, Math.round((v - min) / step)));
  const val = (k: number) => tidy(min + k * step), frac = (v: number) => (v - min) / (max - min);
  const was = leftAs<{ stop: number; typed: string | null }>(line.id);
  const [stop, setStop] = useState(() => was?.stop ?? idx(value));
  const [typed, setTyped] = useState<string | null>(() => was?.typed ?? null);   // what was typed in the read-out; null: it shows the stop
  const dial = useRef<DialHandle>(null);
  const shown = typed ?? String(val(stop));
  const bad = typed !== null && !readable(typed);   // empty, or not a number: there is nothing to send
  const n = typed !== null && !bad ? tidy(Number(typed)) : val(stop);   // a number between the stops, or outside them, is kept as typed
  const text = answerText(control, [], { value: n }) ?? '';
  // the number, as the answer (none while it is not one: nothing to send): a thumb being dragged ends where it is, and it is left to come back as it was, at its stop or as typed
  const asAnswer = (): Sent | null => {
    if (bad) return null;
    dial.current?.drop();
    leaveAs(line.id, { stop, typed });
    return { text, pick: n >= min && n <= max ? { value: n } : null, from: null };   // out of range: the words only, nothing is applied
  };
  const send = (from: HTMLElement | null) => { const s = asAnswer(); if (s) answer({ ...s, from }); };
  useTake(take, locked ? null : asAnswer);
  useKeys(root, locked ? null : (e) => { if (e.key === 'Enter') { send(null); return true; } });
  /** What the field may hold: digits; a leading minus only when the range goes below 0; a point only when a step is not whole. A paste is cut down to that. */
  const clean = (raw: string) => {
    const neg = min < 0 && raw.trim().startsWith('-');
    let t = raw.replace(Number.isInteger(step) ? /[^\d]/g : /[^\d.]/g, '');
    const dot = t.indexOf('.');
    if (dot >= 0) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, '');
    t = t.replace(/^0+(?=\d)/, '').replace(/^\./, '0.');
    return ((neg ? '-' : '') + t).slice(0, 9);
  };
  const type = (raw: string) => {
    const t = clean(raw);
    if (readable(t)) dial.current?.set(idx(Number(t)), false);   // the thumb is there at once (its change clears what was typed, so the words go in after)
    setTyped(t);
  };
  // the widest the field gets while the thumb is dragged: the read-out reserves it, so a unit that wraps under it never moves the track
  const widest = Array.from({ length: count }, (_, k) => String(val(k))).reduce((a, b) => (b.length > a.length ? b : a), '');
  return (
    <>
      <Dial
        ref={dial} label={line.text} valueText={`${n} ${unit}`} count={count} at={stop} locked={locked} enter={enter} steps
        ticks={marks.map((m) => frac(m.at))} marks={marks.map((m) => ({ f: frac(m.at), text: m.label, stop: idx(m.at) }))}
        onChange={(k) => { setStop(k); setTyped(null); }}
        read={(
          <div className="k-dial__read">
            <div className="k-dial__row">
              <input
                className="k-dial__n" inputMode={Number.isInteger(step) && min >= 0 ? 'numeric' : 'decimal'} aria-label={`${line.text} (${unit})`} aria-invalid={bad || undefined}
                disabled={locked} value={shown} style={{ width: `${Math.max(1, shown.length)}ch` }}
                onFocus={(e) => e.currentTarget.select()} onChange={(e) => type(e.target.value)}
                onBlur={() => { if (typed === null) return; if (bad) setTyped(null); else if (shown !== String(n)) setTyped(String(n)); }}   // empty or not a number: the stop's value comes back
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(null); } }}
              />
              <span className="k-dial__u">{unit}</span>
            </div>
            <div className="k-dial__row" aria-hidden="true"><span className="k-dial__n">{widest}</span><span className="k-dial__u">{unit}</span></div>
          </div>
        )}
      />
      {!take && <AnswerSend text={bad ? 'Type a number' : text} blocked={bad} locked={locked} enter={enter} onPress={(e) => send(pressed(e))} />}
    </>
  );
}
