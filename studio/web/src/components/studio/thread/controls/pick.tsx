'use client';

/** The controls that are a list of answers: pick one (`choice`), yes or no (`confirm`), pick several (`multi`), and starters for your own words (`words`). */
import { useState } from 'react';
import { answerText, DECIDE, isDecide } from 'studio-shared';
import { AnswerSend, AskDecide, pressed, Starters, Tiles } from '@/components/kiln/answer';
import type { Sent } from './index';
import { leaveAs, leftAs, useKeys, usePreview, useTake, type Ctl } from './shared';

/** The most letters the send button of a pick-several says whole (about two lines of the rail): a longer answer is said as how many are ticked. */
const SEND_FITS = 56;

/** The answers and the "Decide for me" the page adds after them (`decide`: its index in `line.options`, -1 for none). */
const split = (options: string[]) => { const decide = options.findIndex(isDecide); return { decide, n: decide < 0 ? options.length : decide }; };

export function Pick({ line, control, locked, sent, enter, answer, preview, root, answered }: Ctl) {
  const { decide, n } = split(line.options);
  const [peek, setPeek] = useState<number | null>(null);
  const [quick, setQuick] = useState(false);   // the last answer was a key: nothing animates
  usePreview(preview, locked, answered, peek === null ? null : [peek]);
  const pick = (i: number, from: HTMLElement | null) => { setQuick(!from); answer({ text: answerText(control, line.options, { option: i }) ?? line.options[i], pick: { option: i }, from }); };
  const decideNow = (from: HTMLElement | null) => { setQuick(!from); answer({ text: DECIDE, pick: null, from }); };
  useKeys(root, locked ? null : (e) => {
    const k = +e.key;
    if (k >= 1 && k <= n) { pick(k - 1, null); return true; }
    if (decide >= 0 && k === n + 1) { decideNow(null); return true; }
  });
  return (
    <>
      <Tiles
        items={line.options.slice(0, n).map((label, i) => ({ label, detail: line.details[i] }))} label={line.text} cols={control.kind === 'confirm' ? 2 : undefined}
        picked={sent && 'option' in sent ? [sent.option] : []} locked={locked} quick={quick} enter={enter} onPeek={setPeek} onPress={(i, e) => pick(i, pressed(e))}
      />
      {decide >= 0 && <AskDecide label={line.options[decide]} hint={n + 1} picked={!!sent && 'option' in sent && sent.option === decide} locked={locked} enter={enter} onPress={(e) => decideNow(pressed(e))} />}
    </>
  );
}

export function Multi({ line, control, locked, sent, enter, answer, preview, root, answered, take }: Ctl) {
  const n = line.options.length;
  const proposed = control.kind === 'multi' ? control.on : [];
  const [on, setOn] = useState(() => leftAs<number[]>(line.id) ?? line.options.flatMap((_, i) => (proposed.includes(line.at[i]) ? [i] : [])));
  const [peek, setPeek] = useState<number | null>(null);
  const [quick, setQuick] = useState(false);   // the last thing was a key: nothing animates
  // what the answer would write: every option that is on, and the one under the pointer. A toggle takes the pointer's ghost back, so it shows or hides at once.
  usePreview(preview, locked, answered, [...on, ...(peek === null || on.includes(peek) ? [] : [peek])].sort((a, b) => a - b));
  const toggle = (i: number, byKey: boolean) => { setQuick(byKey); setPeek(null); setOn((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i])); };
  const picks = [...on].sort((a, b) => a - b), text = answerText(control, line.options, { options: picks }) ?? '';
  // what is ticked, as the answer: left to come back ticked when the question is drawn again, then sent (its button, ↵) or taken by the form it is in (`take`)
  const asAnswer = (): Sent => { leaveAs(line.id, picks); return { text, pick: { options: picks }, from: null }; };
  const send = (from: HTMLElement | null) => { setQuick(!from); answer({ ...asAnswer(), from }); };
  useTake(take, locked ? null : asAnswer);
  useKeys(root, locked ? null : (e) => {
    const k = +e.key;
    if (k >= 1 && k <= n) { toggle(k - 1, true); return true; }
    if (e.key === 'Enter') { send(null); return true; }
  });
  return (
    <>
      <Tiles
        multi items={line.options.map((label, i) => ({ label, detail: line.details[i] }))} label={line.text} on={on} picked={sent && 'options' in sent ? sent.options : []}
        locked={locked} quick={quick} enter={enter} onPeek={setPeek} onPress={(i, e) => toggle(i, !pressed(e))}
      />
      {/* the ticked tiles are the answer, in sight: the button says it again when that is a few words, and how many when it would be a paragraph. A form that sends
          the control has its own buttons, and none is drawn here */}
      {!take && <AnswerSend text={picks.length > 0 && text.length > SEND_FITS ? `Send these ${picks.length}` : text} name={text} locked={locked} enter={enter} onPress={(e) => send(pressed(e))} />}
    </>
  );
}

export function Words({ line, control, locked, sent, enter, answer }: Ctl) {
  const { decide, n } = split(line.options);
  const send = (i: number, from: HTMLElement | null) => answer({ text: answerText(control, line.options, { option: i }) ?? line.options[i], pick: { option: i }, from });
  return (
    <>
      {n > 0 && <Starters items={line.options.slice(0, n)} picked={sent && 'option' in sent ? sent.option : null} locked={locked} enter={enter} onPress={(i, e) => send(i, pressed(e))} />}
      {decide >= 0 && <AskDecide label={line.options[decide]} picked={!!sent && 'option' in sent && sent.option === decide} locked={locked} enter={enter} onPress={(e) => answer({ text: DECIDE, pick: null, from: pressed(e) })} />}
    </>
  );
}
