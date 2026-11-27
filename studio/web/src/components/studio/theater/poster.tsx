'use client';

/**
 * The poster: every project's first scene, an app's (./film-nodes.tsx `IntroNode`) and a website's (./site-film-nodes.tsx `SiteIntroNode`) alike, only its
 * words different (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.4). In this order: the band, its step ("Step 1 of 3 · Your app")
 * coming in with the card → the mark popping on its tile and the name typed in beside it (`intro:name`) → "Your idea", the person's words streaming in
 * (`intro:idea`) → "What Studio understood", Studio's line written in fresh ink (`intro:line`; while Studio writes it, two skeleton lines under a slow sheen,
 * and a heat line scanning the card's top edge) → the facts as tiles, one after another (`intro:chip:<i>`: an app's For · Field · Size, a website's Who it's
 * for · Trade · Kind of site) → the closing part (`intro:story`, an app's: Today, then With <name>; `intro:action`, a website's: its main action drawn as its
 * button). The project's own look washes into the band once it is made (`look`, worn from `intro:brand`): its colours cross-fade over `--film-wash`
 * (views/brief-film.css `.s-poster`: registered colours, so a gradient fades too), its faces swap under a short fade once they are loaded (`useFaces`), and
 * nothing of the poster plays again. Studio speaks in its own glass and ember (the body); the project wears its own look (the band, the mark, its button).
 *
 * Every size is theater/film-world.ts's (`posterH` sizes the card by the same numbers); every part reads its phase from the stage store (./store.ts) and moves
 * only with the canvas's `world-*` classes (app/globals.css), which reduced motion stills. Drawn text is never remounted: a name written again types in again
 * on the same element, a face swapping blurs in on it.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { STORY } from '@/lib/studio/brief/film';
import { PACE } from '@/lib/studio/brief/stage';
import {
  ACTION, BAND, BODY, DESIGNING_SAID, FACT_TILE, HERO, IDEA, IDEA_SAID, SAID_PANEL, ideaSize, introPad, nameColumn, nameLine, nameSize, quoted, type PosterParts,
} from '@/lib/studio/theater/film-world';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { cn } from '@/lib/utils';
import { phaseOf, usePhase, useStage } from './store';

const WRAP = '[overflow-wrap:anywhere]';
/** An entrance's delay: only while the piece arrives (a settled piece has no animation to wait for). */
const after = (on: boolean, ms: number): CSSProperties | undefined => (on ? { animationDelay: `${ms}ms` } : undefined);

/* ---------- words coming in ---------- */

/** True while `on`, and `ms` after it ends: what began as a piece arrived plays to its end, however long it is (an arrival counts 1.4 s, ./store.ts). */
export function useLasting(on: boolean, ms: number): boolean {
  const [live, setLive] = useState(on);
  if (on && !live) setLive(true);
  useEffect(() => {
    if (!live || on) return;
    const t = setTimeout(() => setLive(false), ms);
    return () => clearTimeout(t);
  }, [live, on, ms]);
  return live;
}
/** True for `ms` once `value` is not what it was (never as it is first drawn): a name written again types in again, a line written again streams in again. */
export function useChanged(value: string, ms: number): boolean {
  const [was, setWas] = useState(value);
  const [on, setOn] = useState(false);
  if (was !== value) { setWas(value); setOn(true); }
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [on, value, ms]);
  return on;
}

/**
 * Words written in fresh ink (`on`: as they arrive, from `from` ms): each rises a little as it fades in, warm, and cools to its ink, a word after another at
 * the film's pace (`--pace-word`, `PACE.word`), to the last however long the line, while the reveal still times their piece (`k`: Skip draws them whole at
 * once); written again (`again`), the words stream in again. Whole and still otherwise. The spaces stand between the words, so the line wraps as text does.
 */
export function Words({ text, on, k, from = 0, again = false }: { text: string; on: boolean; k?: string; from?: number; again?: boolean }) {
  const parts = text.split(/(\s+)/), n = parts.filter((w) => w.trim()).length, ms = from + n * PACE.word + 600;
  const timed = useStage((s) => !k || k in s.reveal);
  const arriving = useLasting(on, ms) && timed, changed = useChanged(text, ms);
  if (!arriving && !(again && changed)) return <>{text}</>;
  let i = 0;
  return <>{parts.map((w, x) => (w.trim() ? <span key={`${x}:${w}`} className="world-word" style={{ animationDelay: `calc(${from}ms + var(--pace-word) * ${i++})` }}>{w}</span> : w))}</>;
}

/* ---------- the project's faces ---------- */

/** A face of `family` at `weight` is loaded (the page's fonts, as read now). */
function faceLoaded(family: string, weight: number): boolean {
  if (typeof document === 'undefined' || !document.fonts) return true;
  let yes = false;
  document.fonts.forEach((f) => {
    const w = f.weight.split(/\s+/).map(Number);
    if (f.status === 'loaded' && f.family.replace(/^["']|["']$/g, '') === family && (w.length > 1 ? w[0] <= weight && weight <= w[1] : w[0] === weight)) yes = true;
  });
  return yes;
}
/**
 * Whether the project's faces are there to draw with (`faces`: each family and the weight the poster draws it at): their stylesheet read and each face
 * loaded, else `wait` ms gone (a face that never comes). Until then the poster keeps Studio's face, so the name turns into its own face once, under a short
 * blur, not a moment after its look has washed in.
 */
export function useFaces(faces: [string | undefined, number][], wait = 4000): boolean {
  const key = faces.flatMap(([f, w]) => (f ? [`${f}@${w}`] : [])).join('|');
  const all = () => key.split('|').filter(Boolean).every((k) => { const at = k.lastIndexOf('@'); return faceLoaded(k.slice(0, at), Number(k.slice(at + 1))); });
  const [ready, setReady] = useState(() => (!key || all() ? key : ''));
  useEffect(() => {
    if (!key || ready === key) return;
    let on = true;
    const done = () => { if (on) setReady(key); };
    const give = setTimeout(done, wait);
    // (asked for at their weights as soon as their stylesheet names them: until then `load` finds nothing to load)
    const tick = setInterval(() => {
      if (all()) { done(); return; }
      for (const k of key.split('|')) { const at = k.lastIndexOf('@'); void document.fonts?.load(`${k.slice(at + 1)} 40px "${k.slice(0, at)}"`).catch(() => undefined); }
    }, 150);
    return () => { on = false; clearTimeout(give); clearInterval(tick); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `faces` (`all` reads it)
  }, [key, ready, wait]);
  return !key || ready === key;
}

/* ---------- the poster ---------- */

/** A fact as its tile shows it: its place (`intro:chip:<i>` keeps its number), its icon, its label (sentence case), its words. */
export type PosterFact = { i: number; icon: string; label: string; text: string };
/**
 * The project's own look, once it is made: what tells one look from another (`key`), its colours as the poster's custom properties (`vars`: a website's, set
 * on the poster; an app's are the canvas's `--app-*`, mapped in CSS), its two faces' families, its buttons' corner (a website's: px).
 */
export type PosterLook = { key: string; vars?: CSSProperties; faces: [string | undefined, string | undefined]; radius?: number };

/**
 * The poster (see the file's head). `kind`: whose (its CSS maps the look's colours by it); `step`: its band; `parts`: its words, as theater/film-world.ts sizes
 * them; `facts`: its tiles; `mark`: the mark on its tile at a size (the look's once it is worn: `worn`); `width`: the card's.
 */
export function Poster({ kind, step, parts: p, facts, mark, look, narrow, width }: {
  kind: 'app' | 'site'; step: string; parts: PosterParts; facts: PosterFact[]; mark: (size: number, worn: boolean) => ReactNode; look: PosterLook | null; narrow: boolean; width: number;
}) {
  const ph = usePhase('intro');
  const named = usePhase('intro:name');
  const branding = usePhase('intro:brand');
  const idea = usePhase('intro:idea');
  const line = usePhase('intro:line');
  const closingKey = kind === 'app' ? 'intro:story' : 'intro:action';
  const closing = usePhase(closingKey);
  const reduced = useStage((s) => s.reduced);
  // (the facts' row once one of them has come in)
  const tiles = useStage((s) => facts.some((f) => phaseOf(s, `intro:chip:${f.i}`) !== 'hidden'));
  // the look: worn once its brand has come in (a look that lands while the poster is drawn: at once, the band washing in place; a replay: after the name)
  const worn = !!look && branding !== 'hidden';
  const [head, body] = look?.faces ?? [undefined, undefined];
  useSiteFonts(worn ? [head, body] : []);
  const faced = useFaces(worn ? [[head, 700], [body, 400]] : []);
  // (the name turns into the look's face under a short blur as the face comes; the mark pops as the look's mark replaces the monogram)
  const swapping = useChanged(`${worn && faced}`, 900) && worn && faced && !reduced;
  const marked = useChanged(worn && look ? look.key : '', 900) && worn && !reduced;
  const renamed = useChanged(p.name, 900);
  // (the skeleton of what Studio understood rises in once the idea has streamed: its entrance kept to its end, however long the idea)
  const ideaWords = p.idea.split(/\s+/).filter(Boolean).length, skelAt = 300 + ideaWords * PACE.word + 300;
  const skelIn = useLasting(idea === 'enter', skelAt + 700);
  if (ph === 'hidden') return null;
  const enter = ph === 'enter', nameIn = named === 'enter';
  const pad = introPad(narrow), size = nameSize(p.name, p.look, nameColumn(width, narrow), narrow), markSize = narrow ? BAND.narrowMark : BAND.mark;
  const said = p.said && line !== 'hidden', saying = line === 'enter';
  const quoting = !!p.idea && idea !== 'hidden';
  const story = p.closing?.kind === 'story' ? p.closing : null, action = p.closing?.kind === 'action' ? p.closing : null;
  const closed = !!p.closing && closing !== 'hidden', telling = closing === 'enter';
  const two = !!story?.today && !!story.goals;
  const body_ = quoting || said || (!p.idea && !!p.line && line !== 'hidden') || tiles || closed;
  return (
    // (the poster's colours, brief-film.css `.s-poster`: the project's accent before its look, the look's once it is worn; its glow behind it in the same)
    <div className="s-poster relative h-full w-full" data-kind={kind} data-look={worn ? '' : undefined} data-face={worn && faced ? '' : undefined} style={worn ? look?.vars : undefined}>
      <div aria-hidden className={cn('s-poster__glow pointer-events-none absolute -inset-x-16 -top-24 h-[85%]', enter && 'world-show')} />
      {/* (as tall as its words: its box, theater/film-world.ts's estimate of them, errs toward room to spare; the character stands on its top edge) */}
      <article
        data-key="intro" data-cinder-perch
        className={cn('s-poster__card relative flex w-full flex-col overflow-hidden rounded-[28px] world-glass', enter ? 'world-rise world-land' : ph === 'leave' && 'world-leave', !p.said && 'world-writing')}
      >
        <header className="s-poster__band" style={{ padding: `${BAND.padTop}px ${pad}px ${BAND.padBottom}px` }}>
          <span aria-hidden className="s-poster__ground" />
          <span aria-hidden className="s-poster__paint" />
          <p className={cn('s-poster__step m-0 flex w-fit items-center gap-3 font-semibold', enter && 'world-fade')} style={{ fontSize: BAND.kicker[0], lineHeight: `${BAND.kicker[1]}px`, ...after(enter, 120) }}>
            <span aria-hidden className="s-poster__tick h-[3px] w-8 shrink-0 rounded-full" />{step}
          </p>
          {named !== 'hidden' && (
            <div className={cn('flex', narrow ? 'flex-col items-start' : 'items-center')} style={{ gap: narrow ? BAND.narrowGap : BAND.gap, marginTop: BAND.kickerGap, minHeight: narrow ? undefined : markSize }}>
              <span className={cn('shrink-0', (nameIn || marked) && 'world-pop')}>{mark(markSize, worn)}</span>
              <div className="min-w-0 flex-1">
                <h2
                  className={cn('s-poster__name m-0 w-fit max-w-full font-bold tracking-[-0.03em]', WRAP, (nameIn || renamed) && 'world-type', swapping && 'world-face-in')}
                  style={{ fontSize: size, lineHeight: `${nameLine(size)}px`, ...after(nameIn, 80) }}
                >
                  {p.name}
                </h2>
                {p.designing && (
                  // Studio making the look now: a soft line that says so (its colours and faces wash in when it lands)
                  <p className={cn('s-poster__designing m-0 flex items-center gap-2.5 font-medium', nameIn && 'world-fade')} style={{ marginTop: BAND.designingGap, fontSize: BAND.designing[0], lineHeight: `${BAND.designing[1]}px`, ...after(nameIn, 600) }}>
                    <span aria-hidden className="s-poster__dot size-2.5 shrink-0 rounded-full" />
                    <span className="s-poster__sheen">{DESIGNING_SAID}</span>
                  </p>
                )}
              </div>
            </div>
          )}
          {named !== 'hidden' && (
            // the look's palette as a thin rule along the band's foot (the project's accent and Studio's ink before it), wiping in after the name
            <span aria-hidden className="s-poster__swatches">
              {[1, 2, 3, 4, 5, 6].map((i) => <span key={i} className={cn('s-poster__swatch', nameIn && 'world-rule')} style={after(nameIn, 420 + (i - 1) * PACE.chip)} />)}
            </span>
          )}
        </header>
        {body_ && (
          <div className="s-poster__body flex min-w-0 flex-col" style={{ padding: `${BODY.padTop}px ${pad}px ${BODY.padBottom}px`, gap: BODY.gap }}>
            {quoting && <Idea idea={p.idea} said={said} enter={idea === 'enter'} shrinking={said && saying} />}
            {/* what Studio understood: two skeleton lines while Studio writes it (brief-film.css: only while the canvas reads), then its words in fresh ink */}
            {p.idea && (said || quoting) && (
              <div
                className={cn('s-poster__said relative min-w-0 overflow-hidden rounded-[20px] world-glass world-glass--said', saying && 'world-said-in world-land', !said && skelIn && 'world-fade-up')}
                data-skel={said ? undefined : ''}
                style={{ padding: `${SAID_PANEL.padY}px ${SAID_PANEL.padX}px ${SAID_PANEL.padY}px ${SAID_PANEL.padX + SAID_PANEL.rule}px`, ...(!said ? after(skelIn, skelAt) : undefined) }}
              >
                <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--ember)]" style={{ width: SAID_PANEL.rule }} />
                <p className={cn('m-0 flex items-center gap-2 font-semibold text-[var(--ember-text)]', saying && 'world-fade')} style={{ fontSize: IDEA.saidLabel[0], lineHeight: `${IDEA.saidLabel[1]}px`, ...after(saying, 300) }}>
                  <Icon name="seal-check" className="shrink-0" />{IDEA_SAID.understood}
                </p>
                {said ? (
                  <p className={cn('m-0 mt-2 font-medium text-[var(--text)]', WRAP)} style={{ fontSize: HERO.line[0], lineHeight: `${HERO.line[1]}px` }}>
                    <Words text={p.line} on={saying} k="intro:line" from={800} again />
                  </p>
                ) : (
                  <span aria-hidden className="mt-2 block">
                    {Array.from({ length: SAID_PANEL.skel }, (_, i) => <span key={i} className="world-skel" style={{ height: HERO.line[1], width: i === SAID_PANEL.skel - 1 ? '58%' : '94%' }} />)}
                  </span>
                )}
              </div>
            )}
            {!p.idea && p.line && line !== 'hidden' && (
              <p className={cn('m-0 text-[var(--text-secondary)]', WRAP)} style={{ fontSize: HERO.line[0], lineHeight: `${HERO.line[1]}px` }}>
                <Words text={p.line} on={saying} k="intro:line" again />
              </p>
            )}
            {tiles && (
              // the facts as tiles side by side, each popping in (a phone's one under another): an icon in a round well, its label, its words whole
              <ul className={cn('m-0 grid list-none pl-0', narrow && 'grid-cols-1')} style={{ gap: FACT_TILE.gap, ...(narrow ? {} : { gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }) }}>
                {facts.map((f) => <FactTile key={f.i} fact={f} />)}
              </ul>
            )}
            {closed && story && (
              <div className={cn('grid gap-4', narrow || !two ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] items-stretch')}>
                {story.today && <StoryHalf title={STORY.today} text={story.today} goals={false} className={cn(telling && 'world-fade-up')} />}
                {two && (
                  <span aria-hidden className={cn('grid place-items-center', telling && 'world-pop')} style={after(telling, 260)}>
                    <span className="world-well grid size-10 place-items-center rounded-full text-[var(--text-secondary)]"><Icon name={narrow ? 'arrow-down' : 'arrow-right'} size="lg" /></span>
                  </span>
                )}
                {story.goals && <StoryHalf title={STORY.goals(story.name)} text={story.goals} goals className={cn(telling && 'world-fade-up')} style={after(telling, 420)} />}
              </div>
            )}
            {closed && action && (
              // the one thing a visitor should do, drawn as the site's own button (its colours, its face and its corners once its look is worn)
              <div className={cn('flex min-w-0', narrow ? 'flex-col items-start gap-3' : 'items-center')} style={narrow ? undefined : { gap: ACTION.gap }}>
                <span
                  className={cn('s-poster__action inline-flex max-w-full shrink-0 items-center gap-3 px-7 text-[24px] font-semibold leading-[32px]', WRAP, telling && 'world-pop')}
                  style={{ minHeight: ACTION.h, borderRadius: worn && look?.radius !== undefined ? look.radius : 999 }}
                >
                  {action.label}<Icon name="arrow-right" size="lg" className="shrink-0" />
                </span>
                {action.goal && (
                  <span className={cn('min-w-0 text-[var(--text-secondary)]', WRAP, telling && 'world-fade')} style={{ fontSize: ACTION.caption[0], lineHeight: `${ACTION.caption[1]}px`, ...after(telling, 260) }}>{action.goal}</span>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    </div>
  );
}

/**
 * The person's own words (`intro:idea`), quoted with Studio's ember rule at their left: "Your idea" over them, their words streaming in. Once Studio's line
 * lands (`said`) the quote settles into a small one (`world-idea-shrink`, as that line arrives: `shrinking`; a scale from the size it was quoted at, no font
 * size animated) over what Studio understood.
 */
function Idea({ idea, said, enter, shrinking }: { idea: string; said: boolean; enter: boolean; shrinking: boolean }) {
  const [px, lh] = ideaSize(idea);
  const [lpx, llh] = said ? IDEA.smallLabel : IDEA.label, [qpx, qlh] = said ? IDEA.small : [px, lh];
  return (
    <figure className={cn('m-0 min-w-0', WRAP)} style={{ borderLeft: `${IDEA.rule}px solid color-mix(in oklab, var(--ember) 55%, var(--line))`, paddingLeft: IDEA.indent }}>
      <figcaption className={cn('font-semibold text-[var(--text-muted)]', enter && 'world-fade')} style={{ fontSize: lpx, lineHeight: `${llh}px` }}>{IDEA_SAID.idea}</figcaption>
      <blockquote
        className={cn('m-0', said ? 'mt-1 text-[var(--text-muted)]' : 'mt-2 text-[var(--text)]', shrinking && 'world-idea-shrink')}
        style={{ fontSize: qpx, lineHeight: `${qlh}px`, ['--idea-scale' as string]: String(px / IDEA.small[0]) }}
      >
        <Words text={quoted(idea)} on={enter} k="intro:idea" from={300} />
      </blockquote>
    </figure>
  );
}

/** A fact as a tile (`intro:chip:<i>`), a pane of glass on the card that pops in and blooms as it lands: an icon in a round well tinted in the project's accent beside its label, its words whole under them. */
function FactTile({ fact: f }: { fact: PosterFact }) {
  const ph = usePhase(`intro:chip:${f.i}`);
  if (ph === 'hidden') return <li className="flex min-w-0" />;
  return (
    <li className="flex min-w-0">
      <div className={cn('flex w-full min-w-0', ph === 'enter' && 'world-pop')}>
        <span className={cn('flex w-full min-w-0 flex-col rounded-[18px] world-glass world-glass--inset', ph === 'enter' && 'world-land')} style={{ padding: FACT_TILE.pad }}>
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="s-tint grid shrink-0 place-items-center rounded-full" style={{ width: FACT_TILE.icon, height: FACT_TILE.icon }}><Icon name={f.icon} /></span>
            <span className="font-semibold text-[var(--text-muted)]" style={{ fontSize: FACT_TILE.label[0], lineHeight: `${FACT_TILE.label[1]}px` }}>{f.label}</span>
          </span>
          <span className={cn('min-w-0 text-[22px] leading-[30px] text-[var(--text)]', WRAP)} style={{ marginTop: FACT_TILE.textTop }}>{f.text}</span>
        </span>
      </div>
    </li>
  );
}

/** A half of an app's story: how the work is done today (quiet), or with the app (in Studio's ember). */
function StoryHalf({ title, text, goals, className, style }: { title: string; text: string; goals: boolean; className?: string; style?: CSSProperties }) {
  return (
    <section className={cn('min-w-0 rounded-[20px] world-glass world-glass--inset', goals && 'world-glass--ember', className)} style={{ padding: HERO.story, ...style }}>
      <h3 className={cn('m-0 text-[20px] font-semibold leading-[28px]', goals ? 'text-[var(--ember-text)]' : 'text-[var(--text-muted)]', WRAP)}>{title}</h3>
      <p className={cn('m-0 mt-2 text-[22px] leading-[32px] text-[var(--text)]', WRAP)}>{text}</p>
    </section>
  );
}
