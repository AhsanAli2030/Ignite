'use client';

/**
 * The characters, to meet and to choose (docs/superpowers/specs/2026-11-18-studio-characters-design.md §1, §2, §4, §5). The two that are
 * drawn in 3D stand on one clear canvas that lies over the page (lineup.ts); where 3D cannot be drawn, Cinder stands alone as Kiln draws it. Over each place is a real
 * button: the pointer, a finger, the keyboard and a screen reader all reach a character through it. Moving to one brings it forward and says
 * who it is; a click or Space pokes it; it can be picked up and put down; Enter, or the button under the words, makes it the person's own.
 */
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { CreatureName } from '@/creature/body';
import { CHOOSABLE, chooseCharacter, isChoosable, useCharacter, type Character } from '@/lib/studio/character';
import { toast } from '@/components/kiln/toast';
import { CAST, METERS, METER_MAX } from './cast';
import type { Lineup } from './lineup';
import './characters.css';

const DRAWN: CreatureName[] = ['gather', 'bisque'];
const is3d = (c: Character): c is CreatureName => c !== 'cinder';
/** How far a press moves before it is a carry, px. */
const CARRY_AT = 6;
const mountCinder = (el: HTMLElement | null) => { if (el) window.Kiln?.cinder.mount(el); };

export function CharactersView() {
  const mine = useCharacter();
  const { resolvedTheme } = useTheme();
  // the one brought forward: the person's own until they move to another. Where `mine` is Cinder (the older switch) it is no place on the line: Gather is brought forward and nothing is marked in use
  const [moved, setShown] = useState<Character>(isChoosable(mine) ? mine : CHOOSABLE[0]);
  const [drawn, setDrawn] = useState<'loading' | 'yes' | 'no'>('loading');   // can the 3D characters be drawn here
  const [cinderMood, setCinderMood] = useState<'idle' | 'listening' | 'done'>('idle');
  const [flat, setFlat] = useState(6);
  const line = useRef<HTMLDivElement>(null), lineup = useRef<Lineup | null>(null);
  const places = useRef(new Map<Character, HTMLButtonElement>());
  const press = useRef<{ name: CreatureName; x: number; y: number; carried: boolean } | null>(null);
  const cast: readonly Character[] = drawn === 'no' ? ['cinder'] : CHOOSABLE;   // Cinder is not offered: it is the one place where no 3D can be drawn
  const shown: Character = drawn === 'no' ? 'cinder' : moved;   // where no 3D can be drawn, Cinder is the one to show
  /** In use: the person's own, and where no 3D can be drawn Cinder, which is what the page shows then and is not a choice to make. */
  const inUse = (c: Character) => (drawn === 'no' ? c === 'cinder' : c === mine);

  /** The canvas covers the window; each character stands in the middle of its button, on a line a little above its name (told in the window's own px). */
  const layout = useCallback(() => {
    const l = lineup.current;
    if (!l) return;
    const slots: Partial<Record<CreatureName, { x: number; y: number }>> = {};
    let tall = 150;
    for (const name of DRAWN) {
      const el = places.current.get(name), b = el?.getBoundingClientRect(), label = el?.querySelector('.s-chars__name')?.getBoundingClientRect();
      if (!b || !label) continue;
      slots[name] = { x: b.left + b.width / 2, y: label.top - 16 };
      tall = Math.min(150, Math.max(56, b.width * .55));
    }
    l.layout(innerWidth, innerHeight, tall, slots);
    setFlat(Math.min(6, Math.max(2, Math.round(tall * .7 / 18.6))));   // Cinder, drawn flat by Kiln in whole steps, about as large as the others
  }, []);

  // the 3D characters: loaded apart (three.js comes with them), and given up for Cinder alone where they cannot be drawn
  useEffect(() => {
    let off = false, made: Lineup | null = null;
    import('./lineup').then(({ createLineup }) => {
      if (off) return;
      try { made = createLineup(DRAWN, { lost: () => { lineup.current = null; setDrawn('no'); } }); } catch { setDrawn('no'); return; }
      made.canvas.className = 's-chars__canvas'; made.canvas.setAttribute('aria-hidden', 'true');
      (made.canvas as HTMLCanvasElement & { lineup?: Lineup }).lineup = made;   // what each character is doing, for a test to ask (the canvas says nothing else of it)
      document.body.append(made.canvas);   // over the whole window, and not inside anything that could cut it or move it
      lineup.current = made;
      setDrawn('yes');
    }, () => { if (!off) setDrawn('no'); });
    return () => { off = true; made?.dispose(); lineup.current = null; };
  }, []);
  useLayoutEffect(() => {
    if (drawn !== 'yes' || !line.current) return;
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(line.current);
    addEventListener('scroll', layout, { passive: true }); addEventListener('resize', layout);
    return () => { ro.disconnect(); removeEventListener('scroll', layout); removeEventListener('resize', layout); };
  }, [drawn, layout]);
  useEffect(() => { lineup.current?.setLight(resolvedTheme === 'light'); }, [resolvedTheme, drawn]);
  useEffect(() => { lineup.current?.front(is3d(shown) ? shown : null); }, [shown, drawn]);

  // the pointer, wherever it is on the page: they watch it, and the one in a hand follows it
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current, l = lineup.current;
      if (!l) return;
      if (p && !p.carried && Math.hypot(e.clientX - p.x, e.clientY - p.y) > CARRY_AT) { p.carried = true; l.grab(p.name, p.x, p.y); }
      l.pointer({ x: e.clientX, y: e.clientY });
    };
    const up = () => { const p = press.current; press.current = null; if (p?.carried) lineup.current?.drop(); };
    const gone = () => lineup.current?.pointer(null);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    document.documentElement.addEventListener('pointerleave', gone);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.documentElement.removeEventListener('pointerleave', gone); };
  }, []);

  /** The pointer is on `c`'s place (asked on every move, not only as it comes in: one that was let go here, over another's place, is on it without having come in). Not a finger's, and not while one is in the hand: carried past another, it is still the one being shown. */
  const on = useRef<Character | null>(null);
  const over = (c: Character, kind: string) => {
    if (kind === 'touch' || press.current || on.current === c) return;
    on.current = c;
    setShown(c);
    if (is3d(c)) lineup.current?.hover(c); else setCinderMood('listening');
  };
  const poke = (c: Character) => {
    if (is3d(c)) lineup.current?.poke(c);
    else { setCinderMood('done'); setTimeout(() => setCinderMood('idle'), 1400); }
  };
  const use = (c: Character) => {
    if (inUse(c) || !isChoosable(c)) return;
    if (!chooseCharacter(c)) { toast.error('This browser would not keep the choice.'); return; }
    if (is3d(c)) lineup.current?.cheer(c); else { setCinderMood('done'); setTimeout(() => setCinderMood('idle'), 1400); }
  };
  const onKey = (c: Character) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = cast.indexOf(c);
    const to = e.key === 'ArrowRight' ? cast[(i + 1) % cast.length] : e.key === 'ArrowLeft' ? cast[(i + cast.length - 1) % cast.length] : e.key === 'Home' ? cast[0] : e.key === 'End' ? cast[cast.length - 1] : null;
    if (to) { e.preventDefault(); setShown(to); places.current.get(to)?.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); use(c); }
    else if (e.key === ' ') { e.preventDefault(); poke(c); }
  };
  const onDown = (c: Character) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!is3d(c) || e.button !== 0) return;
    press.current = { name: c, x: e.clientX, y: e.clientY, carried: false };
  };
  /** A click that was not the end of a carry is a poke (a carry's own click is the browser's, and is not one). */
  const carriedJust = useRef(false);
  const onUp = () => { carriedJust.current = !!press.current?.carried; };
  const onClick = (c: Character) => () => { setShown(c); if (carriedJust.current) { carriedJust.current = false; return; } poke(c); };

  const who = CAST[shown];
  return (
    <div className="s-chars" data-k-fade>
      <header className="s-chars__head">
        <h1 className="s-chars__title">Your character</h1>
        <p className="s-chars__sub">Each one does the same work. Poke them, pick one up, throw it, and keep the one you like.</p>
      </header>
      <div ref={line} className="s-chars__line" data-drawn={drawn} role="group" aria-label="Characters">
        {/* its name, very large, behind where they stand: the page says who is being shown before a word is read */}
        <span key={shown} className="s-chars__back" aria-hidden="true">{who.name}</span>
        {cast.map((c) => (
          <button
            key={c}
            ref={(el) => { if (el) places.current.set(c, el); else places.current.delete(c); }}
            type="button"
            className="s-chars__place"
            data-character={c}
            data-shown={c === shown ? '' : undefined}
            data-mine={inUse(c) ? '' : undefined}
            tabIndex={c === shown ? 0 : -1}
            aria-label={`${CAST[c].name}, ${CAST[c].made.toLowerCase()}${inUse(c) ? ', in use' : ''}`}
            aria-current={inUse(c) ? 'true' : undefined}
            onFocus={() => setShown(c)}
            onPointerEnter={(e) => over(c, e.pointerType)}
            onPointerMove={(e) => over(c, e.pointerType)}
            onPointerLeave={() => { if (on.current === c) on.current = null; if (is3d(c)) lineup.current?.hover(null); else setCinderMood((m) => (m === 'listening' ? 'idle' : m)); }}
            onPointerDown={onDown(c)}
            onPointerUp={onUp}
            onClick={onClick(c)}
            onKeyDown={onKey(c)}
          >
            {c === 'cinder' && <span className="s-chars__flat"><span key={flat} ref={mountCinder} className="k-cinder" data-cinder="portrait" data-scale={flat} data-mood={cinderMood} /></span>}
            <span className="s-chars__name">{CAST[c].name}</span>
            <span className="s-chars__made">{CAST[c].made}</span>
          </button>
        ))}
      </div>
      <section className="s-chars__who" aria-live="polite" aria-atomic="true">
        <div className="s-chars__words">
          <h2 className="s-chars__whoname">{who.name}<span className="s-chars__whomade">{who.made}</span></h2>
          <p className="s-chars__wholine">{who.line}</p>
          {inUse(shown)
            ? <p className="s-chars__inuse">In use</p>
            : <button type="button" className="k-btn k-btn--primary s-chars__use" onClick={() => use(shown)}><span className="k-btn__label">Use {who.name}</span></button>}
        </div>
        {/* its manner, measured: the same four for each, so one can be told from another at a glance */}
        <dl className="s-chars__meters">
          {METERS.map((m, i) => (
            <div key={m} className="s-chars__meter">
              <dt>{m}</dt>
              <dd aria-label={`${who.meters[i]} of ${METER_MAX}`}>{Array.from({ length: METER_MAX }, (_, k) => <i key={k} data-on={k < who.meters[i] ? '' : undefined} style={{ transitionDelay: `${k * 24}ms` }} />)}</dd>
            </div>
          ))}
        </dl>
      </section>
      {drawn === 'no' && <p className="s-chars__only" role="status">Gather and Bisque are drawn in 3D, which this browser can’t do here. Cinder works everywhere.</p>}
    </div>
  );
}
