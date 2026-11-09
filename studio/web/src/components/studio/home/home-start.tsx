'use client';

/**
 * Kiln HomeStart (components/HomeStart): where a person starts something new from Home. A compact composer: App or Website,
 * the interview's depth (Technical only; Simple asks for Standard), Start (↵; ⇧↵ adds a line). Start creates the project and
 * opens it; if that fails the words stay in the composer. On a first visit it carries Studio's first question and three
 * starter ideas, each drawn as what it would become (home-tiles.js): choosing one fills the composer, it does not start.
 *
 * The page's live Cinder waits on this composer (the building tile's heat tells the work): it listens while someone types,
 * nods at an idea and gets to work on Start.
 */
import { useRouter } from 'next/navigation';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useCinder } from '@/hooks/use-cinder';
import { useKeptWords } from '@/lib/use-kept-words';
import { createProjectKey, useCreateProject } from '@/lib/studio/api';
import { useDetail } from '@/lib/studio/detail';
import { actionFailed } from '@/lib/studio/failure';
import { fitKilnPage, useResize } from './measure';

type Kind = 'APP' | 'SITE';
type Depth = 'quick' | 'standard' | 'thorough';
const DEPTHS: [Depth, string, string][] = [['quick', 'Quick', 'About 5 questions'], ['standard', 'Standard', 'About 10 questions'], ['thorough', 'Thorough', '15 to 20 questions']];
const HOME = '.k-hstart .k-composer';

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
  { key: 'clinic', name: 'Clinic bookings', kind: 'APP', look: 'harbour', draw: Clinic, idea: 'A booking tool for six physiotherapy clinics: the front desk books, physios see their day, and the operations manager sees every clinic' },
  { key: 'inspect', name: 'Site inspections', kind: 'APP', look: 'fn', draw: Inspect, idea: 'Site inspections from a phone, with photos, defects and sign-off by the site manager' },
  { key: 'bakery', name: 'Bakery website', kind: 'SITE', look: 'bake', draw: Bakery, idea: 'A website for a neighbourhood bakery: the menu, opening hours and orders for collection' },
];

function Idea({ idea, i, onPick }: { idea: (typeof IDEAS)[number]; i: number; onPick: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, fitKilnPage);
  return (
    <button type="button" className="k-ptile k-ptile--sm" data-idea={idea.idea} data-kind={idea.kind.toLowerCase()} data-enter="" style={{ '--k-i': i } as CSSProperties} onClick={onPick}>
      <span className="k-ptile__frame">
        <span ref={ref} className="k-ptile__mini" aria-hidden="true">
          <span className={`k-ptile__page s-home-m s-home-m--${idea.look}`} style={{ '--k-dw': '720px' } as CSSProperties}><idea.draw /></span>
        </span>
      </span>
      <span className="k-ptile__foot"><span className="k-ptile__title"><span className="k-ptile__name" data-trunc>{idea.name}</span></span></span>
    </button>
  );
}

/* ---------------- the composer ---------------- */
export function HomeStart({ first }: { first?: boolean }) {
  const router = useRouter();
  const { mutateAsync: create } = useCreateProject();
  const [detail] = useDetail();
  const { text, set: setText } = useKeptWords('new');   // kept as it is typed: a session that ends while it is sent brings it back after signing in
  const [kind, setKind] = useState<Kind>('APP');
  const [depth, setDepth] = useState<Depth>('standard');
  // a start is on its way: asked of the mutation cache, so it is true on a Home opened again while the first goes on, and the second Enter in the same tick sees it too
  const qc = useQueryClient();
  const starting = useIsMutating({ mutationKey: createProjectKey }) > 0;
  const input = useRef<HTMLTextAreaElement>(null);
  const cinder = useCinder(HOME);
  const empty = !text.trim();
  // Cinder works while a start is on its way (as it did before the person left Home and came back), and rests again if it did not go
  const was = useRef(false);
  useEffect(() => {
    if (starting) cinder?.mood('working');
    else if (was.current) cinder?.mood('idle');
    was.current = starting;
  }, [starting, cinder]);

  const start = () => {
    const line = text.trim();
    if (!line || qc.isMutating({ mutationKey: createProjectKey })) return;
    if (line.length < 8) { toast({ text: 'Say a little more about what you want to make.', kind: 'error' }); return; }
    // on the promise, not per call: the callbacks of `mutate` are dropped when this page is left while the start is on its way
    create({ line, kind, depth: detail === 'technical' ? depth : 'standard' }).then(
      (p) => {
        setText('');
        // where the person is when it answers decides: on Home, the project opens; anywhere else they are not taken away from it, and a toast says it is started and offers to open it
        const open = () => router.push(`/p/${p.slug}`);
        if (window.location.pathname === '/') open();
        else toast({ text: `Started ${p.name}`, onAct: open });
      },
      (e) => toast({ text: actionFailed(e, 'Studio couldn’t start the project.'), kind: 'error' }),
    );
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); start(); }
  };
  const pick = (idea: (typeof IDEAS)[number]) => {
    if (starting) return;
    setText(idea.idea);
    setKind(idea.kind);
    const el = input.current;
    if (el) { el.focus(); requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }
    if (cinder) void cinder.react('nod');
  };

  return (
    <div className="k-hstart">
      {first && <h1 className="k-hstart__ask">What do you want to make?</h1>}
      <div className="k-composer">
        <textarea
          ref={input}
          className="k-composer__input"
          rows={1}
          placeholder={first ? 'Who is it for, and what should it do?' : 'Start something new: who is it for, and what should it do?'}
          aria-label="Describe what to build"
          autoFocus
          readOnly={starting}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <div className="k-composer__bar">
          <Seg label="Kind" size="sm">
            <SegItem data-kind="app" pressed={kind === 'APP'} onClick={() => setKind('APP')}>App</SegItem>
            <SegItem data-kind="site" pressed={kind === 'SITE'} onClick={() => setKind('SITE')}>Website</SegItem>
          </Seg>
          <Seg label="Interview" size="sm" className="k-hstart__depth">
            {DEPTHS.map(([k, label, about]) => <SegItem key={k} pressed={depth === k} onClick={() => setDepth(k)} {...tip(about)}>{label}</SegItem>)}
          </Seg>
          <span className="k-sendslot">
            <button type="button" className="k-send" aria-label="Start" {...tip('Start', '↵')} disabled={empty || starting} onClick={start}><Icon name="arrow-up" /></button>
          </span>
        </div>
      </div>
      {first && (
        <ul className="k-hstart__ideas" aria-label="Starter ideas">
          {IDEAS.map((idea, i) => <li key={idea.key}><Idea idea={idea} i={i} onPick={() => pick(idea)} /></li>)}
        </ul>
      )}
    </div>
  );
}
