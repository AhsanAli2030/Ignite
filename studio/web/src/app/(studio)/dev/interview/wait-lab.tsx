'use client';

/**
 * The interview's wait, with every character (mock mode only; page.tsx): a prototype of the v3 interview panel's wait (the mockup is
 * studio/design/screens/interview-v3.html). A rail with one large question and its answers, a small map of pieces, and a strip that picks the character
 * and how long Studio takes. Pick an answer: it goes to the character, which plays with it while Studio thinks (thread/play.ts) and throws a spark at each
 * piece Studio writes. The turn here is scripted, with the shape and the times of a real one; nothing is sent anywhere.
 */
import { useEffect, useRef, useState } from 'react';
import { Ask, AskThink, Made, Trail } from '@/components/kiln/ask';
import { Composer } from '@/components/kiln/composer';
import { Seg, SegItem } from '@/components/kiln/seg';
import { catchAt, fling } from '@/components/studio/thread/fling';
import { createPlay, midOf, throwSpark, type Play } from '@/components/studio/thread/play';
import { cinderNow, useCinder } from '@/hooks/use-cinder';
import { CHARACTER_KEY, CHOOSABLE, chooseCharacter, readCharacter, useCharacter, type Character } from '@/lib/studio/character';
import { BODY_KEY } from '@/lib/studio/palette';
import '@/components/studio/frame/frame.css';
import '@/components/studio/thread/play.css';
import '@/components/studio/thread/play-bisque.css';
import '@/components/studio/thread/fling.css';
import './wait-lab.css';

const HOME = '.wl-composer .k-composer';
type PieceId = 'book' | 'appts' | 'myday' | 'patients';
type Made = { k: string; t: string; at: PieceId };
type Ask = { q: [string, string, string]; about: PieceId; opts: { t: string; d?: string; think: [string, string]; note: string; made: Made[] }[] };
const ASKS: Ask[] = [
  { q: ['When a patient ', 'misses an appointment', ', what should happen?'], about: 'appts', opts: [
    { t: 'Ask them to rebook', d: 'They get open times that week', think: ['A missed slot can go to someone else that week', 'A text is less work for the front desk than a call'], note: 'They get open times that week', made: [{ k: 'Rule', t: 'Missed → rebook text', at: 'appts' }, { k: 'Message', t: 'Text to the patient', at: 'book' }] },
    { t: 'Charge a £20 fee', d: 'Added to their next invoice', think: ['The fee needs somewhere to land: the next invoice', 'The front desk should be able to waive it'], note: '£20 goes on their next invoice', made: [{ k: 'Rule', t: 'Missed → £20 fee', at: 'appts' }, { k: 'Screen', t: 'Patients · fee owed', at: 'patients' }] },
    { t: 'Flag them after two', think: ['One miss is forgiven, two is a pattern', 'The flag belongs where bookings are made'], note: 'The front desk sees the flag', made: [{ k: 'Rule', t: 'Missed twice → flag', at: 'appts' }, { k: 'Screen', t: 'Patients · flag', at: 'patients' }] },
  ] },
  { q: ['What should a physio ', 'see first', ' each morning?'], about: 'myday', opts: [
    { t: 'Today’s patients, in order', d: 'With notes from their last visit', think: ['A physio’s morning is the list of who is coming', 'Notes from the last visit belong beside each name'], note: 'Physios start on My day', made: [{ k: 'Screen', t: 'My day · today’s list', at: 'myday' }, { k: 'Rule', t: 'Last visit’s notes shown', at: 'patients' }] },
    { t: 'Their week', think: ['A week view shows the gaps as well as the bookings', 'Saturday clinics need a sixth column'], note: 'Physios start on their week', made: [{ k: 'Screen', t: 'My day · the week', at: 'myday' }, { k: 'Rule', t: 'Monday to Saturday', at: 'appts' }] },
    { t: 'Notes still to write', think: ['Unwritten notes are what a physio forgets', 'They go to the top until they are done'], note: 'Unwritten notes come first', made: [{ k: 'Screen', t: 'My day · notes to write', at: 'myday' }, { k: 'Rule', t: 'A visit needs a note', at: 'appts' }] },
  ] },
];
const PIECES: { id: PieceId; title: string; sub: string }[] = [
  { id: 'book', title: 'Book online', sub: 'picks a time' }, { id: 'appts', title: 'Appointments', sub: 'moves bookings' },
  { id: 'myday', title: 'My day', sub: 'sees patients' }, { id: 'patients', title: 'Patients', sub: 'keeps records' },
];
const PAST = ['Patients, appointments, clinics, invoices', 'Booked, checked in, seen', 'A physio booked twice', 'Up to 24 hours before', 'Today, by clinic', 'Clinical but warm'];
const WAITS = [['Quick', .4], ['Real wait', 1], ['Long wait', 3]] as const;
const NAMES: Record<Character, string> = { gather: 'Gather', bisque: 'Bisque', flare: 'Flare', cinder: 'Cinder' };
/**
 * Cinder, for the lab only: it is not a choice anywhere else (it shows where the older switch or no 3D says so). The lab sets the older switch, as
 * another tab would, and tells the page as another tab's change is told (lib/studio/character.ts `onCharacter`), so the page gives way to Cinder at once.
 */
const chooseCinder = () => {
  try { localStorage.removeItem(CHARACTER_KEY); localStorage.setItem(BODY_KEY, 'cinder'); } catch { return; }
  dispatchEvent(new StorageEvent('storage', { key: BODY_KEY }));
};

type Chip = { a: string; hot?: boolean; n?: number };
type Row = Made & { cool: boolean };

export function WaitLab() {
  useCinder(HOME);
  const who = useCharacter();
  const [turn, setTurn] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [task, setTask] = useState<string | null>(null);   // null: a question is open
  const [rows, setRows] = useState<Row[]>([]);
  const [chips, setChips] = useState<Chip[]>(() => PAST.map((a) => ({ a })));
  const [states, setStates] = useState<Record<PieceId, 'raw' | 'firing' | 'fired'>>({ book: 'fired', appts: 'fired', myday: 'raw', patients: 'fired' });
  const [speed, setSpeed] = useState(1);
  const [draft, setDraft] = useState('');
  const speedNow = useRef(speed), gen = useRef(0), busy = useRef(false), play = useRef<Play | null>(null);
  useEffect(() => { speedNow.current = speed; }, [speed]);
  useEffect(() => {
    const p = play.current = createPlay({
      cinder: cinderNow, who: readCharacter,
      rail: () => document.querySelector('.wl .s-thread'), floor: () => document.querySelector(HOME),
      chips: () => [...document.querySelectorAll('.wl .k-trail__chip:not([data-hot])')],
    });
    const turns = gen;   // the lab's own counter, not a node: a turn still running when the page leaves is ended
    return () => { ++turns.current; p.dispose(); };
  }, []);

  const ask = ASKS[turn % ASKS.length];
  const piece = (id: PieceId) => document.querySelector(`.wl [data-lab="${id}"]`);

  /** One scripted turn, with the shape and the times of a real one: thoughts, the pieces written, the note, the next question. */
  const answer = async (i: number, from: HTMLElement | null) => {
    if (busy.current) return;
    busy.current = true;
    const g = ++gen.current, out = ask.opts[i], p = play.current!, T = (ms: number) => new Promise((r) => setTimeout(r, ms * speedNow.current)), on = () => g === gen.current;
    setPicked(i);
    setChips((c) => [...c, { a: out.t, hot: true }]);
    p.start(piece(ask.about));
    // the answer goes to the character (a pick by key throws nothing: frequent actions do not animate); it has caught it once its nod is over, and only then leaves
    const caught = new Promise<void>((res) => {
      const give = () => { p.add(); void (cinderNow()?.react('nod') ?? Promise.resolve(true)).then(() => res()); };
      const c = cinderNow();
      if (from && c) fling(readCharacter(), { kind: 'catch', from: midOf(from), to: catchAt(c), landed: give }); else give();
    });
    cinderNow()?.mood('working');
    await T(560); if (!on()) return;
    setRows([]); setTask('Reading your answer');
    await Promise.all([caught, new Promise((r) => requestAnimationFrame(() => r(null)))]); if (!on()) return;
    const slot = document.querySelector('.wl .k-made');
    if (slot) p.shelf(slot);   // it leaves the composer for the stage (after the catch: a nod asked for mid-trip takes the trip's place)
    await T(1500); if (!on()) return; setTask(out.think[0]); p.add();   // a thought: one more spark in the air
    await T(1900); if (!on()) return; setTask(out.think[1]); p.add();
    for (const m of out.made) {
      await T(1500); if (!on()) return;
      setTask(`Writing the ${m.k.toLowerCase()}`);
      setRows((r) => [...r, { ...m, cool: false }]);
      setTimeout(() => setRows((r) => r.map((x) => (x.t === m.t ? { ...x, cool: true } : x))), 1900);
      const el = piece(m.at);
      if (!el) continue;
      cinderNow()?.attend(el, 1500);
      throwSpark(p.take(), () => (el.isConnected ? midOf(el) : null), () => {   // it throws what it was playing with
        setStates((s) => ({ ...s, [m.at]: 'firing' }));
        setTimeout(() => setStates((s) => ({ ...s, [m.at]: 'fired' })), 1700);
      }, readCharacter(), el);
    }
    await T(1300); if (!on()) return; cinderNow()?.say(out.note);
    await T(900); if (!on()) return; setTask('Choosing the next question'); p.home();
    await T(1700); if (!on()) return;
    if (!p.end(true)) void cinderNow()?.react('nod');
    setChips((c) => c.map((x, k) => (k === c.length - 1 ? { a: x.a, n: out.made.length } : x)));   // read and written down: it cools, and keeps how many pieces it became
    setPicked(null); setTask(null); setTurn((n) => n + 1);
    cinderNow()?.mood('listening');
    busy.current = false;
  };

  // 1–3 pick an answer, but never while the person is typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || task !== null || !/^[1-3]$/.test(e.key) || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;
      e.preventDefault(); void answer(+e.key - 1, null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <div className="k-root wl">
      <header className="wl-bar">
        <span>Character
          <Seg label="Character" size="sm">
            {CHOOSABLE.map((c) => <SegItem key={c} pressed={who === c} onClick={() => chooseCharacter(c)}>{NAMES[c]}</SegItem>)}
            <SegItem pressed={who === 'cinder'} onClick={chooseCinder}>{NAMES.cinder}</SegItem>
          </Seg>
        </span>
        <span>Studio takes
          <Seg label="Wait" size="sm">{WAITS.map(([name, s]) => <SegItem key={name} pressed={speed === s} onClick={() => setSpeed(s)}>{name}</SegItem>)}</Seg>
        </span>
        <span>Pick an answer. Move the pointer through the sparks to bat them, or pick the character up.</span>
      </header>
      <div className="s-body">
        <section className="s-convo" aria-label="Conversation">
          <div className="s-thread">
            <Trail first="Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online." items={chips.map((c) => ({ q: '', a: c.a, hot: c.hot, n: c.n }))} />
            <div className="s-iv3-stage" aria-live="polite">
              {task === null ? (
                <>
                  <Ask lead={[]} question={ask.q.join('')} focus={ask.q[1]}>
                  <div className="s-iv3-opts" data-locked={picked !== null ? '' : undefined}>
                    {ask.opts.map((o, i) => (
                      <button key={o.t} type="button" className="s-iv3-opt" data-picked={picked === i ? '' : undefined} onClick={(e) => void answer(i, e.detail ? e.currentTarget : null)}>
                        <span className="s-iv3-opt__k">{i + 1}</span>
                        <span>{o.t}{o.d && <span className="s-iv3-opt__d">{o.d}</span>}</span>
                      </button>
                    ))}
                  </div>
                  </Ask>
                </>
              ) : (
                <>
                  <AskThink task={task} />
                  <Made rows={rows.map((r) => ({ key: r.t, name: r.t, kind: r.k, cool: r.cool }))} />
                </>
              )}
            </div>
          </div>
          <div className="s-composer wl-composer" data-cinder-scope>
            <Composer mode="change" value={draft} onChange={setDraft} placeholder={task === null ? 'Or answer in your own words' : 'Add more. Studio reads it next'} onStop={() => {}} onSend={() => setDraft('')} />
          </div>
        </section>
        <section className="s-panel" aria-label="Map">
          <div className="wl-panel">
            <section className="k-stageframe k-stageframe--ground wl-stage" aria-label="Map">
              <h2>Harbour Clinics</h2>
              <div className="k-stageframe__canvas wl-canvas">
                {PIECES.map((p) => (
                  <div key={p.id} className="k-stagepiece k-stagepiece--compact" data-state={states[p.id]} data-lab={p.id} role="group" aria-label={p.title} data-cinder-perch>
                    <span className="k-stagepiece__glow" aria-hidden="true" />
                    <div className="k-stagepiece__head">
                      <h4 className="k-stagepiece__title"><span className="k-stagepiece__s">{p.title}</span><span className="k-stagepiece__t">{p.id}</span></h4>
                      <span className="k-stagepiece__meta">
                        <span className="k-stagepiece__m k-stagepiece__m--raw">Asked next</span>
                        <span className="k-stagepiece__m k-stagepiece__m--firing" aria-hidden="true">Writing</span>
                        <span className="k-stagepiece__m k-stagepiece__m--fired" aria-hidden="true"><span className="k-stagepiece__s">{p.sub}</span><span className="k-stagepiece__t">{p.sub}</span><span className="k-stagepiece__c">Written</span></span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
