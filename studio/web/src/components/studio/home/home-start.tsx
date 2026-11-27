'use client';

/**
 * Kiln HomeStart (components/HomeStart): where a person starts something new from Home. A compact composer: App or Website,
 * the interview's depth (Technical only; Simple asks for Standard), Start (↵; ⇧↵ adds a line). Start creates the project and
 * opens it; if that fails the words stay in the composer. On a first visit it carries Studio's first question and three
 * starter ideas, each drawn as what it would become (home-tiles.js): choosing one fills the composer, it does not start.
 *
 * The page's live Cinder waits on this composer (the building tile's heat tells the work): it nods at an idea and gets to work on Start.
 * A starter idea is carried or clicked onto the composer and types itself in (any key skips to the end); App | Website follows the idea until the person has touched the switch.
 *
 * Home no longer reads the words as they are typed (2026-11-25): there is no first read, no piece beside the composer and no marks in it (first-read.ts,
 * piece.tsx and marks.tsx are not used), and Start sends no hint. On Start the composer lifts, a light running along its top edge while the project is made
 * (forming.css: Start was heard, the character is not the only sign), and once the project is made it glides into the project's conversation as the
 * workspace eases in (frame/enter.ts).
 */
import { useRouter } from 'next/navigation';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useCinder } from '@/hooks/use-cinder';
import { useKeptWords } from '@/lib/use-kept-words';
import { createProjectKey, useCreateProject } from '@/lib/studio/api';
import type { Project } from '@/lib/mock/studio/schemas';
import { useDetail } from '@/lib/studio/detail';
import { actionFailed } from '@/lib/studio/failure';
import { enterProject } from '@/components/studio/frame/enter';
import { AboutChip, useAskAbout } from './ask-about';
import { useIdeaHand } from './idea-hand';
import { fitKilnPage, useResize } from './measure';
import './forming.css';
import { reducedMotion } from '@/lib/reduced-motion';

type Kind = 'APP' | 'SITE';
type Depth = 'quick' | 'standard' | 'thorough';
const DEPTHS: [Depth, string, string][] = [['quick', 'Quick', 'About 5 questions'], ['standard', 'Standard', 'About 10 questions'], ['thorough', 'Thorough', '15 to 20 questions']];
const HOME = '.k-hstart .k-composer';
const composer = () => document.querySelector(HOME);
/** A starter idea writes itself a word at a time, at the pace every line Studio writes comes in: the film's `--film-word` (app/globals.css; kiln/msg.tsx `WORD_MS`). */
const wordMs = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--film-word')) || 32;
/** The idea's words as they come in: each with the space after it. */
const wordsOf = (s: string) => s.match(/\S+\s*/g) ?? [];

/* ---------------- the starter ideas: one app, one app for a phone, one site ---------------- */
const DAYS = ['Mon 9', 'Tue 10', 'Wed 11', 'Thu 12', 'Fri 13'];
const VISITS: [number, number, number, string][] = [[1, 1, 2, 'Lena Brandt'], [1, 4, 1, 'Tom Okafor'], [2, 2, 1, 'Amina Yusuf'], [2, 5, 2, 'Mei Kobayashi'], [3, 1, 1, 'Jamie Hart'], [3, 3, 2, 'Rafael Pires'],
  [4, 2, 2, 'Sara Nilsson'], [4, 6, 1, 'Owen Price'], [5, 1, 1, 'Ana Costa'], [5, 4, 2, 'Lena Brandt']];
const Clinic = () => (
  <>
    <div className="m-nav"><b>Harbour Clinics</b>{['Today', 'Appointments', 'Patients', 'Invoices'].map((l) => <span key={l} className={l === 'Appointments' ? 'on' : undefined}>{l}</span>)}<i>PS</i></div>
    <div className="m-cal">
      <div className="m-calhead"><b>This week</b><span>Harbour Quay · Dr Hale</span></div>
      <div className="m-calgrid">
        {DAYS.map((d, i) => <h6 key={d} style={{ gridColumn: i + 2 }}>{d}</h6>)}
        {['09:00', '10:00', '11:00', '12:00', '13:00', '14:00'].map((t, i) => <time key={t} style={{ gridRow: i + 2 }}>{t}</time>)}
        {VISITS.map(([d, t, span, who], i) => <p key={i} style={{ gridColumn: d + 1, gridRow: `${t + 1} / span ${span}` }}><b>{who}</b><span>{span > 1 ? 'Assessment' : 'Follow-up'}</span></p>)}
      </div>
    </div>
  </>
);
const Inspect = () => (
  <div className="m-phone"><div className="m-screen">
    <div className="m-bar"><span>9:41</span><i /></div>
    <div className="m-title"><b>Quayside Block B</b><span>Level 3 · 14 of 22 checked</span></div>
    <div className="m-photos"><i /><i /><i /></div>
    <p className="ok"><s /><span>Fire doors close</span></p><p className="ok"><s /><span>Handrails fixed</span></p>
    <p className="stop"><s /><span>Scaffold tie missing</span><em>Stop work</em></p><p><s /><span>Lift shaft guarded</span></p>
    <u>Submit inspection</u>
  </div></div>
);
const Bakery = () => (
  <>
    <div className="m-nav"><b>Field Street Bakery</b><span>Menu</span><span>Order</span><span>Visit</span></div>
    <div className="m-hero"><div className="m-loaf"><i /><i /><i /></div><div className="m-copy"><b>Bread from 7am</b><span>Order by 6pm, collect tomorrow</span><u>Order for collection</u></div></div>
    <div className="m-menu"><p><span>Country sourdough</span><b>£4.80</b></p><p><span>Seeded rye</span><b>£4.20</b></p><p><span>Cardamom bun</span><b>£3.10</b></p></div>
  </>
);
const IDEAS: { key: string; name: string; kind: Kind; idea: string; look: string; draw: () => React.ReactNode }[] = [
  {
    key: 'clinic', name: 'Clinic bookings', kind: 'APP', look: 'harbour', draw: Clinic,
    idea: 'A booking tool for six physiotherapy clinics: the front desk books, physios see their day, and the operations manager sees every clinic',
  },
  {
    key: 'inspect', name: 'Site inspections', kind: 'APP', look: 'fn', draw: Inspect,
    idea: 'Site inspections from a phone, with photos, defects and sign-off by the site manager',
  },
  {
    key: 'bakery', name: 'Bakery website', kind: 'SITE', look: 'bake', draw: Bakery,
    idea: 'A website for a neighbourhood bakery: the menu, opening hours and orders for collection',
  },
];

/** An idea: it leans, presses in and is carried (idea-hand.ts); clicked, dropped on the composer, or chosen from the keyboard, it is `onPick`ed. */
function Idea({ idea, i, onPick }: { idea: (typeof IDEAS)[number]; i: number; onPick: () => void }) {
  const ref = useRef<HTMLSpanElement>(null), tile = useRef<HTMLButtonElement>(null);
  useResize(ref, fitKilnPage);
  useIdeaHand(tile, { target: composer, drop: onPick });
  return (
    <button ref={tile} type="button" className="k-ptile k-ptile--sm s-fr-idea" data-idea={idea.idea} data-kind={idea.kind.toLowerCase()} data-enter="" style={{ '--k-i': i } as CSSProperties} onClick={onPick}>
      <span className="k-ptile__frame s-fr-idea__frame">
        <span ref={ref} className="k-ptile__mini" aria-hidden="true">
          <span className={`k-ptile__page k-ptile__page--drawn s-home-m s-home-m--${idea.look}`} style={{ '--k-dw': '720px' } as CSSProperties}><idea.draw /></span>
        </span>
      </span>
      <span className="k-ptile__foot"><span className="k-ptile__title"><span className="k-ptile__name" data-trunc>{idea.name}</span></span></span>
    </button>
  );
}

/* ---------------- the composer ---------------- */
/** Resolves when the page is no longer Home (the navigation has landed), or after `ms`: the start is held on Home until then. */
const leftHome = (ms = 15_000) => new Promise<void>((done) => {
  const t0 = Date.now(), poll = () => (window.location.pathname !== '/' || Date.now() - t0 > ms ? done() : void setTimeout(poll, 50));
  poll();
});

export function HomeStart({ first, className }: { first?: boolean; className?: string }) {
  const router = useRouter();
  const [detail] = useDetail();
  const { text, set: setText } = useKeptWords('new');   // kept as it is typed: a session that ends while it is sent brings it back after signing in
  const [kind, setKind] = useState<Kind>('APP');
  const touched = useRef(false);   // the person has used App | Website: it no longer follows the idea that was picked
  const [depth, setDepth] = useState<Depth>('standard');
  const cinder = useCinder(HOME);
  const about = useAskAbout();   // a tile dropped on Gather addresses the composer to its project: the words are then a question about it, not a new idea
  const { set: address } = about;
  const choose = (k: Kind) => { touched.current = true; setKind(k); };
  // what is done with the project once it is made. It is the mutation's own last step, so the start stays under way (here, and in a Home opened again) until the page has left
  const arrive = async (p: Project) => {
    const open = () => router.push(`/p/${p.slug}`);
    // where the person is when it answers decides: on Home, the project opens (the composer glides into its conversation, and Home is held until it has); anywhere else they are not taken away from it, and a toast says it was started and offers to open it
    // (the kept words go with the project, in every Home that is open: on Home once Home is left, so a project page that is slow to come leaves them in the lifted composer meanwhile, never an empty one)
    if (window.location.pathname === '/') {
      await enterProject(open, composer());
      await leftHome();
      if (window.location.pathname !== '/') setText('');
      else composer()?.removeAttribute('data-lift');   // (it never opened: the words stay, to start again)
    } else { setText(''); toast({ text: `Started ${p.name}`, onAct: open }); }
  };
  const { mutateAsync: create } = useCreateProject(arrive);
  // a start is on its way: asked of the mutation cache, so it is true on a Home opened again while the first goes on, and the second Enter in the same tick sees it too
  const qc = useQueryClient();
  const starting = useIsMutating({ mutationKey: createProjectKey }) > 0;
  const input = useRef<HTMLTextAreaElement>(null);
  const empty = !text.trim();
  // Cinder's mood is true to the start: working while one is on its way (no spinner: the character is how it shows), Home's resting mood otherwise
  useEffect(() => { cinder?.mood(starting ? 'working' : 'idle'); }, [starting, cinder]);
  useEffect(() => () => address(null), [address]);   // Home is left: the composer is not still addressed to a project when it is next seen
  // a start that ends while the person is on another page (not a project, whose own mood is set by its page, and not Home, which is the effect above) leaves no working Cinder behind
  const rest = () => {
    const at = window.location.pathname;
    if (cinder && at !== '/' && !at.startsWith('/p/') && cinder.state().mood === 'working') cinder.mood('idle');
  };

  const start = () => {
    const line = text.trim();
    if (!line || qc.isMutating({ mutationKey: createProjectKey })) return;
    if (about.project) { setText(''); about.send(line); return; }   // a question about a project: it opens with the words waiting in its own composer
    if (line.length < 8) { toast({ text: 'Say a little more about what you want to make.', kind: 'error' }); return; }
    // on the promise, not per call: the callbacks of `mutate` are dropped when this page is left while the start is on its way
    composer()?.setAttribute('data-lift', '');   // it lifts at once; it glides into the project once the project is made (frame/enter.ts)
    create({ line, kind, depth: detail === 'technical' ? depth : 'standard' }).then(
      rest,
      (e) => { rest(); composer()?.removeAttribute('data-lift'); toast({ text: actionFailed(e, 'Studio couldn’t start the project.'), kind: 'error' }); },
    );
  };
  // an idea writing itself: where it has got to, and how to stop it (any key, or a touch of the box, takes it to the end)
  const writing = useRef<{ skip: () => void; stop: () => void } | null>(null);
  useEffect(() => () => writing.current?.stop(), []);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (writing.current) {
      if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); writing.current.skip(); }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); start(); }
  };
  const pick = useCallback((idea: (typeof IDEAS)[number]) => {
    if (starting) return;
    writing.current?.stop();
    const el = input.current, full = idea.idea;
    if (!touched.current) setKind(idea.kind);   // the switch follows the idea until the person has used it
    if (el) el.focus();
    if (cinder) void cinder.react('nod');
    const end = () => { writing.current = null; setText(full); if (el) { el.setSelectionRange(full.length, full.length); el.scrollTop = el.scrollHeight; } };
    if (reducedMotion()) { end(); return; }
    setText('');
    const words = wordsOf(full), every = wordMs();
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const n = Math.min(words.length, Math.floor((performance.now() - t0) / every) + 1);
      if (n >= words.length) { end(); return; }
      setText(words.slice(0, n).join(''));
      if (el) el.scrollTop = el.scrollHeight;
      raf = requestAnimationFrame(step);
    };
    writing.current = { skip: () => { cancelAnimationFrame(raf); end(); }, stop: () => { cancelAnimationFrame(raf); writing.current = null; } };
    raf = requestAnimationFrame(step);
  }, [starting, cinder, setText]);
  const pickIdea = (idea: (typeof IDEAS)[number]) => () => pick(idea);

  const main = (
    <div className={!first && className ? `k-hstart s-home-block ${className}` : 'k-hstart s-home-block'}>
      {/* the question, and beside it the room the character stands in: on a first visit the page's own heading, after that the head of what starts something new */}
      {first ? <h1 className="k-hstart__ask s-home-ask">What do you want to make?</h1> : <h2 className="k-hstart__ask s-home-ask">What do you want to make next?</h2>}
      <div className="k-composer s-home-composer" data-cinder-perch="right" data-own-cursor="">
        <AboutChip />
        <div className="s-fr-field">
          <textarea
            ref={input}
            className="k-composer__input s-fr-input"
            rows={1}
            placeholder={about.project ? `Ask about ${about.project.name}…` : 'Who is it for, and what should it do?'}
            aria-label="Describe what to build"
            autoFocus
            readOnly={starting}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            onPointerDown={() => writing.current?.skip()}
          />
        </div>
        <div className="k-composer__bar">
          {/* (a question about a project starts nothing: what kind of thing to make, and how long an interview, are not asked) */}
          {!about.project && (
            <>
              <Seg label="Kind" size="sm">
                <SegItem data-kind="app" pressed={kind === 'APP'} onClick={() => choose('APP')}>App</SegItem>
                <SegItem data-kind="site" pressed={kind === 'SITE'} onClick={() => choose('SITE')}>Website</SegItem>
              </Seg>
              <Seg label="Interview" size="sm" className="k-hstart__depth">
                {DEPTHS.map(([k, label, note]) => <SegItem key={k} pressed={depth === k} onClick={() => setDepth(k)} {...tip(note)}>{label}</SegItem>)}
              </Seg>
            </>
          )}
          <span className="k-sendslot">
            <button type="button" className="k-send" aria-label={about.project ? 'Send' : 'Start'} {...tip(about.project ? 'Send' : 'Start', '↵')} disabled={empty || starting} onClick={start}><Icon name="arrow-up" /></button>
          </span>
        </div>
      </div>
      {first && (
        <ul className="k-hstart__ideas" aria-label="Starter ideas">
          {IDEAS.map((idea, i) => <li key={idea.key}><Idea idea={idea} i={i} onPick={pickIdea(idea)} /></li>)}
        </ul>
      )}
    </div>
  );
  // the first visit: the question, the composer and the ideas, in the middle of the page (home.css)
  return first ? <div className={className ? `s-fr-first ${className}` : 's-fr-first'}>{main}</div> : main;
}
