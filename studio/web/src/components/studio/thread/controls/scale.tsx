'use client';

/** The controls that are a dial: a line with stops, least to most (`scale`), and a number in a range (`number`). The send button says the answer in words. */
import { useRef, useState } from 'react';
import { answerText, type AskControl } from 'studio-shared';
import { AnswerSend, pressed } from '@/components/kiln/answer';
import { Dial, type DialHandle } from '@/components/kiln/dial';
import { lower, useKeys, usePreview, type Ctl } from './shared';

export function Scale({ line, control, locked, enter, answer, preview }: Ctl) {
  const n = line.options.length;
  const [stop, setStop] = useState(() => Math.max(0, line.at.indexOf(control.kind === 'scale' ? control.at : 0)));
  const [swap, setSwap] = useState(false);   // the read-out changes with a fade, unless a key moved the thumb
  const dial = useRef<DialHandle>(null);
  usePreview(preview, locked, [stop]);
  const send = (from: HTMLElement | null) => answer({ text: answerText(control, line.options, { option: stop }) ?? line.options[stop], pick: { option: stop }, from });
  useKeys(locked ? null : (e) => {
    const k = +e.key;
    if (k >= 1 && k <= n) { dial.current?.set(k - 1, false); return true; }
    if (e.key === 'Enter') { send(null); return true; }
  });
  return (
    <>
      <Dial
        ref={dial} label={line.text} valueText={line.options[stop]} count={n} at={stop} locked={locked} enter={enter}
        ticks={line.options.map((_, k) => k / (n - 1))} marks={line.options.map((text, k) => ({ f: k / (n - 1), text, stop: k }))}
        onChange={(k, byKey) => { setStop(k); setSwap(!byKey); }}
        read={<div className="k-dial__read" data-stop="" data-swap={swap ? '' : undefined}><span key={stop} className="k-dial__t">{line.options[stop]}</span>{line.details[stop] && <span key={`d${stop}`} className="k-dial__d">{line.details[stop]}</span>}</div>}
      />
      <AnswerSend text={`Choose ${lower(line.options[stop])}`} locked={locked} enter={enter} onPress={(e) => send(pressed(e))} />
    </>
  );
}

/** Rounds away the noise of `min + k * step` (0.1 + 0.2). */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

export function Count({ line, control, locked, enter, answer }: Ctl) {
  const { min, max, step, value, unit, marks = [] } = control as Extract<AskControl, { kind: 'number' }>;
  const count = Math.round((max - min) / step) + 1;
  const idx = (v: number) => Math.max(0, Math.min(count - 1, Math.round((v - min) / step)));
  const val = (k: number) => tidy(min + k * step), frac = (v: number) => (v - min) / (max - min);
  const [stop, setStop] = useState(() => idx(value));
  const [typed, setTyped] = useState<string | null>(null);   // what was typed in the read-out; null: it shows the stop
  const dial = useRef<DialHandle>(null);
  const n = typed !== null && typed.trim() !== '' && Number.isFinite(Number(typed)) ? tidy(Number(typed)) : val(stop);   // a number between the stops is kept as typed
  const text = answerText(control, [], { value: n }) ?? '';
  const send = (from: HTMLElement | null) => answer({ text, pick: n >= min && n <= max ? { value: n } : null, from });   // out of range: the words only, nothing is applied
  useKeys(locked ? null : (e) => { if (e.key === 'Enter') { send(null); return true; } });
  const type = (raw: string) => {
    const t = raw.replace(/[^\d.-]/g, '').slice(0, 9), v = Number(t);
    if (t.trim() !== '' && Number.isFinite(v)) dial.current?.set(idx(v), true);   // the thumb comes to it (its change clears what was typed, so the words go in after)
    setTyped(t);
  };
  return (
    <>
      <Dial
        ref={dial} label={line.text} valueText={`${n} ${unit}`} count={count} at={stop} locked={locked} enter={enter} steps
        ticks={marks.map((m) => frac(m.at))} marks={marks.map((m) => ({ f: frac(m.at), text: m.label, stop: idx(m.at) }))}
        onChange={(k) => { setStop(k); setTyped(null); }}
        read={(
          <div className="k-dial__read">
            <input
              className="k-dial__n" inputMode={Number.isInteger(step) && min >= 0 ? 'numeric' : 'decimal'} aria-label={line.text} disabled={locked} value={typed ?? String(val(stop))} style={{ width: `${Math.max(1, (typed ?? String(val(stop))).length)}ch` }}
              onFocus={(e) => e.currentTarget.select()} onChange={(e) => type(e.target.value)} onBlur={() => { if (typed?.trim() === '') setTyped(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(null); } }}
            />
            <span className="k-dial__u">{unit}</span>
          </div>
        )}
      />
      <AnswerSend text={text} locked={locked} enter={enter} onPress={(e) => send(pressed(e))} />
    </>
  );
}
