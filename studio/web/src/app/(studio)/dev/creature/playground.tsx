'use client';

/**
 * The live creature's playground (mock mode only; page.tsx): a small Harbour Clinics workspace made of real Kiln parts (a conversation
 * with the real composer, a panel of map pieces, a card and an error card, long enough to scroll, with a region that folds and a
 * conversation whose width moves) and a control strip that drives every call of the creature. `window.creature` is the creature, for poking
 * at it from the console, and `window.dressed(name)` makes a character's body as the page wears it (`creature.creature(dressed('bisque'))`). Studio's own pages get the creature through `useCinder`; this page calls `live()` itself, to drive it.
 *
 * This page does not use Cinder, except as what the creature falls back to: when it cannot be drawn (no WebGL, its code did not load, its
 * context lost twice) the page says so and Cinder takes its place (`only: 'cinder'` keeps the creature off, as a product page's option would).
 */
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Composer } from '@/components/kiln/composer';
import { ErrorCard } from '@/components/kiln/error-card';
import { Seg, SegItem } from '@/components/kiln/seg';
import { StudioLine, YouMsg } from '@/components/kiln/msg';
import { useCinder } from '@/hooks/use-cinder';
import { live, type CreatureLive, type CreatureName, type CreatureUnavailable, type CueKind, type EmoteDef, type Rest } from '@/creature';
import { plainBody } from './plain-body';
import '@/components/studio/frame/frame.css';
import './playground.css';

const HOME = '.lab-composer .k-composer';
const ASK = 'When a patient misses an appointment, what should happen?';
const BODIES: (CreatureName | 'plain')[] = ['gather', 'bisque', 'flare', 'plain'];
const MOODS: CinderMood[] = ['idle', 'listening', 'working', 'done', 'help', 'asleep'];
const REACTS = ['nod', 'delight', 'startle', 'done'] as const;
/** The page's cues (creature/body.ts `Cues`), each with the number it is sent with here: a side, a strength, seconds. */
const CUES: [CueKind, number][] = [['blink', 1], ['open', 0], ['shut', 0], ['wind', 1], ['recoil', 1], ['joy', .6], ['wide', .35], ['dip', 30], ['twitch', 1]];
const RESTS: Rest[] = ['awake', 'drowsy', 'asleep', 'waking'];
/** A character's body as the page's creature wears it: in its own heat and manner (components/studio/characters/body-of.ts, which brings three.js with it, so it is loaded when asked for). */
const dressed = (name: CreatureName) => async () => (await import('@/components/studio/characters/body-of')).bodyOf(name)();
const TARGETS = [
  { id: 'piece-1', name: 'Piece 1', sel: '[data-lab="piece-1"]' },
  { id: 'piece-2', name: 'Piece 2', sel: '[data-lab="piece-2"]' },
  { id: 'piece-3', name: 'Piece 3', sel: '[data-lab="piece-3"]' },
  { id: 'card', name: 'Card', sel: '[data-lab="card"]' },
  { id: 'error', name: 'Error', sel: '[data-lab="error"]' },
];
const RAW = "check failed: tsc --noEmit\nsrc/pages/patients.tsx(42,18): error TS2339: Property 'room' does not exist on type 'Appointment'.\n1 error · build 7 · 14.2s";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A map piece, as the plan screen draws one. */
function Piece({ id, title, tech, state, made }: { id: string; title: string; tech: string; state: string; made: string }) {
  return (
    <div className="k-stagepiece k-stagepiece--compact" data-state={state} data-lab={id} role="group" aria-label={title} data-cinder-perch>
      <span className="k-stagepiece__glow" aria-hidden="true" />
      <div className="k-stagepiece__head">
        <h4 className="k-stagepiece__title"><span className="k-stagepiece__s">{title}</span><span className="k-stagepiece__t">{tech}</span></h4>
        <span className="k-stagepiece__meta">
          <span className="k-stagepiece__m k-stagepiece__m--raw">Planned</span>
          <span className="k-stagepiece__m k-stagepiece__m--firing" aria-hidden="true">Making</span>
          <span className="k-stagepiece__m k-stagepiece__m--fired" aria-hidden="true"><span className="k-stagepiece__s">{made}</span><span className="k-stagepiece__t">{made}</span><span className="k-stagepiece__c">Made</span></span>
        </span>
      </div>
    </div>
  );
}

/** What a page does when the creature cannot be drawn: Cinder is there instead. */
function CinderFallback() {
  useCinder(HOME, { only: 'cinder' });
  return null;
}

const Btn = ({ label, run, on = true }: { label: string; run: () => void; on?: boolean }) => (
  <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-disabled={!on || undefined} onClick={() => on && run()}><span className="k-btn__label">{label}</span></button>
);
/**
 * Left alone sooner, so the ladder can be watched (creature/emote.ts: its times are fractions of `dozeAfter`): 3 s ("Doze soon": drowsy at 2.25 s, asleep
 * at 3 s, no room for an emote), or 30 s (about the prototype's "Left alone" tour: emotes from 5 s, 3 to 6 s apart, drowsy at 22.5 s, asleep at 30 s).
 * The idle clock starts at home; a pointer move holds it at half of `dozeAfter`, so keep the pointer still to see it fall asleep.
 */
const leftAlone = (c: CreatureLive, ms: number) => { c.dozeAfter = ms; c.mood('idle'); void c.home(); };

let pendingDestroy: ReturnType<typeof setTimeout> | undefined;

export function Playground() {
  const [api, setApi] = useState<CreatureLive | null>(null);
  const [fail, setFail] = useState<CreatureUnavailable | Error | null>(null);
  const [body, setBody] = useState<CreatureName | 'plain'>('gather');
  const [target, setTarget] = useState('piece-1');
  const [following, setFollowing] = useState(false);
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const [folded, setFolded] = useState(false);
  const [width, setWidth] = useState(420);
  const [readout, setReadout] = useState('');
  const [spoke, setSpoke] = useState('');
  const [states, setStates] = useState(['raw', 'raw', 'raw']);
  const [emotes, setEmotes] = useState<readonly EmoteDef[]>([]);
  const [held, setHeld] = useState<Rest | null>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const plan = useRef(0);

  useEffect(() => {
    clearTimeout(pendingDestroy);
    let off = false;
    const p = live({ home: HOME, creature: dressed('gather') });
    p.then((c) => {
      if (off) return;
      c.onUnavailable = (e) => { setApi(null); setFail(e); };   // lost twice: it has left the page, and Cinder comes
      setApi(c); setEmotes(c.emotes()); Object.assign(window, { creature: c, dressed });
    }, (e: Error) => { if (!off) setFail(e); });
    return () => {   // a real leave frees it; React's dev double-run of this effect does not
      off = true;
      pendingDestroy = setTimeout(() => void p.then((c) => c.destroy(), () => {}), 50);
    };
  }, []);

  useEffect(() => {
    if (!api) return;
    const id = setInterval(() => {
      const s = api.state();
      setReadout(`${s.mode} · ${s.mood} · ${s.pose} · look ${s.look.join(',')} · ${s.rest} · ${s.shown ? 'shown' : 'hidden'}${s.busy ? ' · busy' : ''}`);
    }, 120);
    return () => clearInterval(id);
  }, [api]);

  const pick = useCallback(() => document.querySelector(TARGETS.find((t) => t.id === target)!.sel), [target]);
  const piece = (i: number, state: string) => setStates((s) => s.map((v, j) => (j === i ? state : v)));

  /** Plan: the three pieces fire in turn and the creature follows whichever is being made. */
  const runPlan = async () => {
    if (!api) return;
    const run = ++plan.current;
    setFollowing(true); setStates(['raw', 'raw', 'raw']);
    api.follow('[data-lab][data-state="firing"]');
    for (let i = 0; i < 3 && run === plan.current; i++) { piece(i, 'firing'); await sleep(2600); if (run !== plan.current) return; piece(i, 'fired'); }
    if (run !== plan.current) return;
    api.follow(null); api.mood('idle'); setFollowing(false);
    await api.react('delight'); await sleep(500); await api.home();
  };
  const stopPlan = () => { plan.current++; setFollowing(false); api?.follow(null); api?.mood('idle'); void api?.home(); };

  const ready = !!api;

  return (
    <div className="s-app lab">
      {fail && <CinderFallback />}
      <header className="lab-bar" aria-label="Creature controls">
        <div className="lab-bar__group"><span className="lab-bar__label">Body</span>
          <Seg label="Body" size="sm">{BODIES.map((b) => <SegItem key={b} pressed={body === b} onClick={() => { setBody(b); void api?.creature(b === 'plain' ? plainBody : dressed(b)).then(() => setEmotes(api.emotes())); }}>{b[0].toUpperCase() + b.slice(1)}</SegItem>)}</Seg>
        </div>
        <div className="lab-bar__group"><span className="lab-bar__label">Mood</span>{MOODS.map((m) => <Btn key={m} label={m} on={ready} run={() => api?.mood(m)} />)}</div>
        <div className="lab-bar__group"><span className="lab-bar__label">React</span>{REACTS.map((r) => <Btn key={r} label={r} on={ready} run={() => void api?.react(r)} />)}</div>
        <div className="lab-bar__group"><span className="lab-bar__label">Cue</span>{CUES.map(([k, v]) => <Btn key={k} label={k} on={ready} run={() => api?.cue(k, v)} />)}</div>
        <div className="lab-bar__group"><span className="lab-bar__label">Emote</span>
          {emotes.length ? emotes.map((e) => <Btn key={e.id} label={e.id} on={ready} run={() => api?.emote(e.id)} />) : <span className="lab-bar__label">none yet</span>}
        </div>
        <div className="lab-bar__group"><span className="lab-bar__label">Left alone</span>
          <Seg label="Hold it" size="sm">{RESTS.map((r) => <SegItem key={r} pressed={held === r} onClick={() => { const next = held === r ? null : r; setHeld(next); api?.rest(next); }}>{r}</SegItem>)}</Seg>
        </div>
        <div className="lab-bar__group"><span className="lab-bar__label">Work on</span>
          <Seg label="Piece" size="sm">{TARGETS.map((t) => <SegItem key={t.id} pressed={target === t.id} onClick={() => setTarget(t.id)}>{t.name}</SegItem>)}</Seg>
          <Btn label="Work" on={ready} run={() => { const el = pick(); if (el) void api?.work(el); }} />
          <Btn label="Attend" on={ready} run={() => { const el = pick(); if (el) api?.attend(el, 3600); }} />
          <Btn label={following ? 'Stop following' : 'Follow the plan'} on={ready} run={() => (following ? stopPlan() : void runPlan())} />
          <Btn label="Home" on={ready} run={() => { stopPlan(); void api?.home(); }} />
        </div>
        <div className="lab-bar__group"><span className="lab-bar__label">Words</span>
          <Btn label="Say a line" on={ready} run={() => api?.say('New screen')} />
          <Btn label="Say, asked" on={ready} run={() => api?.say('62% covered, about 4 to go', { asked: true })} />
          <Btn label="Speak a question" on={ready} run={() => { setSpoke('speaking'); void api?.speak(ASK).then((ok) => setSpoke(ok ? 'spoke it' : 'cut off')); }} />
          <Btn label="Quiet" on={ready} run={() => api?.quiet()} />
          <Btn label="Hush" on={ready} run={() => api?.hush()} />
          <span data-spoke>{spoke}</span>
        </div>
        <div className="lab-bar__group"><span className="lab-bar__label">Page</span>
          <Btn label={folded ? 'Unfold notes' : 'Fold notes'} run={() => setFolded((f) => !f)} />
          <label className="lab-bar__group">Width<input type="range" min={300} max={640} value={width} onChange={(e) => setWidth(+e.target.value)} aria-label="Conversation width" /></label>
          <Btn label={resolvedTheme === 'light' ? 'Dark' : 'Light'} run={() => setTheme(resolvedTheme === 'light' ? 'dark' : 'light')} />
          <Btn label="Doze soon" on={ready} run={() => api && leftAlone(api, 3000)} />
          <Btn label="Alone, 30 s" on={ready} run={() => api && leftAlone(api, 30_000)} />
          <Btn label="Lose 3D" on={ready} run={() => {
            const cv = api?.el.querySelector('canvas'), gl = cv?.getContext('webgl2') ?? cv?.getContext('webgl'), ext = gl?.getExtension('WEBGL_lose_context');
            ext?.loseContext(); setTimeout(() => ext?.restoreContext(), 700);   // the driver gives it back; lost a second time, the page falls back to Cinder
          }} />
        </div>
        <output className="lab-bar__state" data-readout>{api ? `${body} · ${readout}` : fail ? 'no creature' : 'loading'}</output>
        {fail && <p className="lab-bar__fail" role="status" data-fail={'reason' in fail ? fail.reason : 'error'}>The creature could not be drawn here ({'reason' in fail ? fail.reason : fail.message}). Cinder takes its place.</p>}
      </header>

      <div className="s-body" style={{ '--lab-chat': `${width}px` } as React.CSSProperties}>
        <section className="s-convo" aria-label="Conversation" data-pane>
          <div className="s-thread">
            <YouMsg text="Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online." />
            <StudioLine text="I set the look to clinical but warm. Two more questions, then I can plan." />
            <StudioLine text={ASK} />
            {sent.map((m, i) => <YouMsg key={i} text={m} />)}
          </div>
          <div className="s-composer lab-composer" data-cinder-scope>
            <Composer
              mode="change" value={draft} onChange={setDraft} placeholder="Or answer in your own words" onStop={() => {}}
              onSend={(text) => { setSent((s) => [...s, text]); setDraft(''); void api?.react('nod'); }}
            />
          </div>
        </section>
        <section className="s-panel" aria-label="Panel">
          <div className="lab-panel" data-pane>
            <section>
              <h2>Brief</h2>
              <p>Bookings, check-in and billing for a group of six physiotherapy clinics. Front desk, physios, an operations manager and patients booking online.</p>
            </section>
            <section className="lab-perch" data-lab="card" data-cinder-perch>
              <ul className="k-recordcards">
                <li><article className="k-recordcard"><button type="button" className="k-recordcard__head"><span className="k-recordcard__name">Patients</span><span className="k-recordcard__key">patients</span></button><p className="k-recordcard__sub"><span><span className="k-num">7</span> details</span></p></article></li>
                <li><article className="k-recordcard"><button type="button" className="k-recordcard__head"><span className="k-recordcard__name">Appointments</span><span className="k-recordcard__key">appointments</span></button><p className="k-recordcard__sub"><span><span className="k-num">10</span> details</span></p></article></li>
              </ul>
            </section>
            <section className="k-stageframe k-stageframe--ground lab-stage" aria-label="Plan">
              <h3>Plan</h3>
              <div className="k-stageframe__canvas lab-canvas">
                <Piece id="piece-1" title="Patients" tech="patients" state={states[0]} made="12 examples" />
                <Piece id="piece-2" title="Appointments" tech="appointments" state={states[1]} made="40 examples" />
                <Piece id="piece-3" title="Clinics" tech="clinics" state={states[2]} made="6 examples" />
              </div>
            </section>
            <section>
              <h2>Notes</h2>
              <div className="lab-fold" data-folded={folded ? '' : undefined}>
                <div>
                  <p>Each clinic keeps its own opening hours and its own list of physios. Appointments are never double booked for a physio.</p>
                  <p>Patients get a reminder the day before. A missed appointment is flagged after two in a row. The front desk sees the flag when the patient next books.</p>
                  <p>Invoices are made at check-out. A late cancellation adds a fee to the next invoice.</p>
                </div>
              </div>
            </section>
            <section className="lab-perch" data-lab="error" data-cinder-perch>
              <ErrorCard
                title="The Patients page" sentence="I couldn’t finish the Patients page: appointments don’t keep a room yet." details={RAW} mark={false} glyph tries={1}
                onFix={() => {}} onRetry={() => {}}
              />
            </section>
            <section>
              <h2>Screens</h2>
              <p>Today, for the front desk: every booking at their clinic. My day, for a physio: their own appointments. Book online, for a patient: open times this week.</p>
              <p>The look is clinical but warm: a pale canvas, a deep green ink, and one teal accent for what the person can press.</p>
              <p>Opening hours differ by clinic, and a physio may work at more than one. Both are still open questions.</p>
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
