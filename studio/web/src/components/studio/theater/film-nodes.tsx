'use client';

/**
 * The interview's film on the canvas (lib/studio/brief/film.ts, laid out by lib/studio/theater/film-world.ts), drawn in Kiln: the app (`IntroNode`: a poster,
 * its brand band in the app's own colours and faces over Studio's understanding of it, the app at a glance, its facts and its design idea), a kind of person
 * (`RoleNode`: a profile card, its head washed in the role's colour, their demo person's initials, then how they get in, where they start, the modules they
 * work in and what they can do, their counts in its foot), and a module for the app (`ModuleNode`, its card's head: its number, its name, its line, the
 * people who work in it; `LaneNode`, its card's body under it, which opens once the head has been read, its workflows and its quick actions inside). Nothing
 * is cut short with "…": every word wraps whole, and each card is as tall as its words (theater/film-world.ts sizes them by the same numbers).
 *
 * Read from far: the scenes' words are 20 px or more, so a scene framed whole at the camera's scene floor (theater/canvas.tsx `SCENE_FLOOR`, 0.55) still
 * reads; names are Kiln's sans at its heaviest, the app's own name in its heading face once its look is made. Every card is the same glass, the Home piece's
 * plate (home/glass.ts, forming.css) in CSS: a 20 to 28 px radius, a translucent layered surface over a blur of what is behind it, a soft gradient fill, a
 * light along its top edge, a hairline of light round it and a deep soft shadow; what sits on a card (its facts, Studio's line) is a thinner pane of the same
 * glass. A card that lands blooms warm inside, as a part landing on the plate does, and cools (`world-land`, app/globals.css `.world-glass`). Studio speaks
 * in its own colours (its ember for "What Studio understood"); the app wears its own (2026-11-26, Ahsan: every app's film looks like the app): its band, its
 * mark, its counts and its facts' wells in its look's colours (theater/canvas.tsx `--app-*`), before the look is made in Studio's ink and the project's
 * accent (`--app-seed`); the people in the roles' colours (lib/studio/theater/roles.ts: the same colour a role has everywhere). Each piece reads its phase
 * from the stage store, as ./nodes.tsx's do, and moves only with the canvas's own `world-*` classes (app/globals.css), which reduced motion stills: a piece
 * the reveal does not time is simply there. Every piece carries `data-key` (its key) and a `data-cinder-perch` with room over it for the character: the
 * app's card's top edge, a person's card's top edge, a module's head. The marks a piece takes (lit, hot, a preview's) are written on that element: the app's
 * colours are on grounds inside it.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { manifestRole } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import {
  BADGE_WORDS, ROLE_FACTS, ROLE_STATS, STORY, glanceOf, hasStory, introChips, keyWords, moreOf, morePages, roleFacts, roleKind, roleStat, understood,
  type FilmBadge, type FilmBrand, type FilmGets, type FilmIntro, type FilmPageKind, type RoleFact,
} from '@/lib/studio/brief/film';
import { PACE } from '@/lib/studio/brief/stage';
import {
  BAND, BODY, CHIP_SAID, DESIGN, DESIGNING_SAID, DESIGN_SAID, FACT_TILE, GLANCE, GLANCE_SAID, HEADINGS, HERO, IDEA, IDEA_SAID, MODULE_HEAD, NOT_YET, ROLE_CARD, SAID_PANEL,
  ideaSize, introPad, nameColumn, nameLine, nameSize, personaWords, quoted, techWords,
} from '@/lib/studio/theater/film-world';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type { IntroData, LaneData, ModuleData, RoleData } from '@/lib/studio/theater/world';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { cn } from '@/lib/utils';
import { BrandMark, Drawing, facesOf, monogramOf } from './brand-mark';
import { Count, DrawBox, Reveal } from './nodes';
import { phaseClass, phaseOf, usePhase, useStage } from './store';

/** A role named anywhere (a Brief key, a Spec name, `@owner`) as one name. */
const roleId = (r: string) => manifestRole(r.replace(/^@/, ''));
/** An entrance's delay: only while the piece arrives (a settled piece has no animation to wait for). */
const after = (on: boolean, ms: number): CSSProperties | undefined => (on ? { animationDelay: `${ms}ms` } : undefined);
/**
 * An entrance's delay in a row of them: `ms`, then the film's stagger (`PACE`, as the canvas's CSS variables: `--pace-chip` between chips, `--pace-fact`
 * between a person's facts) times its place in the row.
 */
const staggered = (on: boolean, ms: number, i: number, step: '--pace-chip' | '--pace-fact' = '--pace-chip'): CSSProperties | undefined =>
  (on ? { animationDelay: `calc(${ms}ms + var(${step}) * ${i})` } : undefined);
/** Words that wrap where they must, a word too long for its line broken anywhere: nothing on a film card is cut short (theater/film-world.ts sizes the cards for them). */
const WRAP = '[overflow-wrap:anywhere]';
/** Every film card's ground: the film's glass (app/globals.css `.world-glass`: its fill, its hairline of light, its top light, its shadow, the blur behind it). */
const CARD = 'world-glass';
/** A pane of glass on a card (a fact, a part of the story, Studio's line): thinner, no blur of its own (the card's is behind it). */
const PANE = 'world-glass world-glass--inset';
/** A piece that lands blooms warm inside its glass, then cools (`world-land`). */
const land = (on: boolean) => on && 'world-land';
/** A small label in capitals over its words (a fact tile's, the glance's, the design idea's). */
const CAPS = 'm-0 text-[16px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]';

/**
 * Roles' names as chips, in their colours (grey for a role the Brief does not name yet), wrapping onto more rows, every name whole. Arriving (`enter`),
 * they pop in one after another from `at` ms.
 */
function RoleChips({ roles, className, enter = false, at = 0, end }: { roles: string[]; className?: string; enter?: boolean; at?: number; end?: boolean }) {
  const book = useStage((s) => s.roles);
  return (
    <ul className={cn('m-0 flex list-none flex-wrap gap-2 pl-0', end && 'justify-end', className)}>
      {roles.map((r, i) => {
        const tone = toneOf(book, r), v = tone ? roleVars(tone) : null;
        return (
          <li
            key={r}
            className={cn('flex min-h-[34px] max-w-full items-center rounded-[17px] px-3.5 py-[3px] text-[20px] font-medium leading-[28px]', WRAP, enter && 'world-pop')}
            style={{ ...(v ? { background: v.chip, color: v.ink } : { background: 'var(--muted)', color: 'var(--muted-foreground)' }), ...staggered(enter, at, i) }}
          >
            {tone?.label ?? keyWords(r.replace(/^@/, ''))}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- the app ---------- */

const CHIP_ICON: Record<'audience' | 'industry' | 'scale', string> = { audience: 'users', industry: 'buildings', scale: 'scales' };
/** True while `on`, and `ms` after it ends: what began as a piece arrived plays to its end, however long it is (an arrival counts 1.4 s, store.ts). */
function useLasting(on: boolean, ms: number): boolean {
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
function useChanged(value: string, ms: number): boolean {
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
 * Words that come in one by one (`on`: as they arrive, from `from` ms), each rising a little as it fades in, a word after another at the film's pace
 * (`--pace-word`, `PACE.word`), to the last however long the line, while the reveal still times their piece (`k`: Skip draws them whole at once); written
 * again (`again`), the words that changed stream in again. Whole and still otherwise.
 */
function Words({ text, on, k, from = 0, again = false }: { text: string; on: boolean; k?: string; from?: number; again?: boolean }) {
  const parts = text.split(/(\s+)/), n = parts.filter((w) => w.trim()).length, ms = from + n * PACE.word + 600;
  const timed = useStage((s) => !k || k in s.reveal);
  const arriving = useLasting(on, ms) && timed, changed = useChanged(text, ms);
  if (!arriving && !(again && changed)) return <>{text}</>;
  let i = 0;
  return <>{parts.map((w, k) => (w.trim() ? <span key={`${k}:${w}`} className="world-word" style={{ animationDelay: `calc(${from}ms + var(--pace-word) * ${i++})` }}>{w}</span> : w))}</>;
}

/**
 * The person's own words for the app (`intro:idea`), quoted under its name with Studio's ember rule at their left. Until Studio has a line of its own they are
 * the card's line: "Your idea" over them, their words streaming in, and while Studio reads (the canvas's `data-reading`, app/globals.css) a soft line that says
 * so. Once Studio's line lands (`said`) the quote shrinks to a small one (`world-idea-shrink`, as that line arrives: `shrinking`) and "What Studio understood"
 * comes under it, Studio's line streaming in after (`IntroNode`).
 */
function Idea({ idea, said, enter, shrinking }: { idea: string; said: boolean; enter: boolean; shrinking: boolean }) {
  const [px, lh] = ideaSize(idea), words = quoted(idea), n = idea.split(/\s+/).filter(Boolean).length;
  const [lpx, llh] = said ? IDEA.smallLabel : IDEA.label, [qpx, qlh] = said ? IDEA.small : [px, lh];
  return (
    <figure
      className={cn('m-0 min-w-0', WRAP)}
      style={{ borderLeft: `${IDEA.rule}px solid color-mix(in oklab, var(--ember) 55%, var(--line))`, paddingLeft: IDEA.indent, ['--idea-from' as string]: `${px}px`, ['--idea-from-lh' as string]: `${lh}px` }}
    >
      <figcaption className={cn('font-semibold text-[var(--text-muted)]', enter && 'world-fade')} style={{ fontSize: lpx, lineHeight: `${llh}px` }}>{IDEA_SAID.idea}</figcaption>
      <blockquote
        className={cn('m-0', said ? 'mt-1 text-[var(--text-muted)]' : 'mt-2 text-[var(--text)]', shrinking && 'world-idea-shrink')}
        style={{ fontSize: qpx, lineHeight: `${qlh}px` }}
      >
        <Words text={words} on={enter} k="intro:idea" from={300} />
      </blockquote>
      {!said && (
        <p className="s-intro-reading m-0 mt-3 items-center gap-2.5 text-[20px] font-medium" style={{ height: IDEA.reading, ...after(enter, 300 + n * PACE.word + 400) }}>
          <span aria-hidden className="s-intro-reading__dot size-2.5 shrink-0 rounded-full bg-[var(--ember)]" />
          <span className="s-intro-reading__words">{IDEA_SAID.reading}</span>
        </p>
      )}
    </figure>
  );
}

/** A part of the app's story: how the work is done today (quiet), or with the app (in Studio's ember). */
function Story({ title, text, goals, className, style }: { title: string; text: string; goals: boolean; className?: string; style?: CSSProperties }) {
  return (
    <section
      className={cn('min-w-0 rounded-[20px]', PANE, goals && 'world-glass--ember', className)}
      style={{ padding: HERO.story, ...style }}
    >
      <h3 className={cn('m-0 text-[20px] font-semibold leading-[28px]', goals ? 'text-[var(--ember-text)]' : 'text-[var(--text-muted)]', WRAP)}>{title}</h3>
      <p className={cn('m-0 mt-2 text-[22px] leading-[32px] text-[var(--text)]', WRAP)}>{text}</p>
    </section>
  );
}

/**
 * A fact of the app as a tile (`intro:chip:<i>`), a pane of glass on its card that pops in and blooms as it lands: an icon in a round well tinted in the app's
 * accent (brief-film.css `.s-tint`) beside its label, its words whole under them.
 */
function FactTile({ chip: c }: { chip: ReturnType<typeof introChips>[number] }) {
  const ph = usePhase(`intro:chip:${c.i}`);
  if (ph === 'hidden') return <li className="flex min-w-0" />;
  return (
    <li className="flex min-w-0">
      <div className={cn('flex w-full min-w-0', ph === 'enter' && 'world-pop')}>
        <span className={cn('flex w-full min-w-0 flex-col rounded-[18px]', PANE, land(ph === 'enter'))} style={{ padding: FACT_TILE.pad }}>
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="s-tint grid shrink-0 place-items-center rounded-full" style={{ width: FACT_TILE.icon, height: FACT_TILE.icon }}>
              <Icon name={CHIP_ICON[c.field]} />
            </span>
            <span className={cn(CAPS, 'leading-[22px]')}>{CHIP_SAID[c.field]}</span>
          </span>
          <span className={cn('min-w-0 text-[22px] leading-[30px] text-[var(--text)]', WRAP)} style={{ marginTop: FACT_TILE.textTop }}>{c.text}</span>
        </span>
      </div>
    </li>
  );
}

/**
 * The app's palette as a thin rule along its band's foot (brief-film.css `.s-swatches`): its primary, its accent, its ink, its muted ink, its muted ground,
 * its border; before its look, Studio's ink with the project's accent. Arriving (`enter`: the brand coming in, or the look landing), each wipes in after the
 * last, from `at` ms.
 */
function Swatches({ enter, at }: { enter: boolean; at: number }) {
  return (
    <span aria-hidden className="s-swatches">
      {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={cn('s-swatches__s', enter && 'world-rule')} style={after(enter, at + i * 90)} />)}
    </span>
  );
}

/**
 * The app at a glance (`intro:stats`): its label over a row of its counts so far between hairlines (brief-film.css `.s-glance`), each popping in after the
 * last and counting up as it comes; one that grows later counts again.
 */
function Glance({ intro, narrow, enter }: { intro: FilmIntro; narrow: boolean; enter: boolean }) {
  const cells = glanceOf(intro);
  // (a phone's two a row, a hairline between the two)
  return (
    <section aria-label={GLANCE_SAID} className={cn('s-glance min-w-0', enter && 'world-fade-up')}>
      <p aria-hidden className={CAPS} style={{ lineHeight: `${GLANCE.label[1]}px` }}>{GLANCE_SAID}</p>
      <ul
        className={cn('s-glance__row m-0 list-none pl-0', narrow ? 'grid grid-cols-2' : 'flex flex-wrap')}
        style={{ marginTop: GLANCE.labelGap, padding: `${GLANCE.padY}px 0`, rowGap: GLANCE.rowGap, ['--g' as string]: `${GLANCE.gap}px` }}
      >
        {cells.map((c, i) => <GlanceCell key={c.key} n={c.n} label={c.label} rule={narrow ? i % 2 === 1 : i > 0} enter={enter} i={i} />)}
      </ul>
    </section>
  );
}
function GlanceCell({ n, label, rule, enter, i }: { n: number; label: string; rule: boolean; enter: boolean; i: number }) {
  // a count that grows once drawn (a module or a page more) pops and counts again
  const grew = useChanged(String(n), 900);
  return (
    <li className={cn('s-glance__cell relative flex min-w-0 items-baseline', (enter || grew) && 'world-pop')} data-rule={rule || undefined} style={{ height: GLANCE.row, gap: GLANCE.nGap, ...staggered(enter, 220, i) }}>
      <span className="s-glance__n font-bold tracking-[-0.02em]" style={{ fontSize: GLANCE.n, lineHeight: `${GLANCE.row}px` }}><Count n={n} run={enter || grew} /></span>
      <span className="whitespace-nowrap text-[var(--text-secondary)]" style={{ fontSize: GLANCE.words }}>{label}</span>
    </li>
  );
}

/**
 * The look's design idea (`intro:design`), a pane in the app's own colours at the card's foot, as its band is at its head: another of its drawings on a
 * tile, "Design idea", the idea in its body face.
 */
function DesignLine({ brand, enter, at }: { brand: FilmBrand; enter: boolean; at: number }) {
  const mark = brand.second ?? brand.mark;
  return (
    <section title={brand.idea} className={cn('s-design flex min-w-0 items-center rounded-[20px]', enter && 'world-fade-up')} style={{ padding: DESIGN.pad, gap: DESIGN.gap, ...after(enter, at) }}>
      <span aria-hidden className="s-design__tile grid shrink-0 place-items-center rounded-[16px]" style={{ width: DESIGN.mark, height: DESIGN.mark }}>
        {mark ? <Drawing mark={mark} style={{ width: '74%', height: '74%' }} /> : <Icon name="paint-brush" size="lg" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="s-design__label m-0 text-[16px] font-semibold uppercase tracking-[0.08em]" style={{ lineHeight: `${DESIGN.label[1]}px` }}>{DESIGN_SAID}</p>
        <p className={cn('s-design__idea m-0 mt-1 font-medium', WRAP)} style={{ fontSize: DESIGN.words[0], lineHeight: `${DESIGN.words[1]}px` }}>{brand.concept}</p>
      </div>
    </section>
  );
}

/** What says a brand is another (a look made again with another tagline, mark or icon washes in again). */
const brandSig = (b: FilmBrand | null) => (b ? JSON.stringify([b.tagline, b.icon, b.mark?.viewBox ?? '', b.mark?.shapes.length ?? 0]) : '');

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
 * Whether the app's faces are there to draw with (`faces`: each family and the weight the card draws it at): their stylesheet read and each face loaded,
 * else `wait` ms gone (a face that never comes). Until then the card keeps Studio's face, so the app's name turns into its own face once, under a blur, not a
 * moment after its look has washed in.
 */
function useFaces(faces: [string | undefined, number][], wait = 4000): boolean {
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

/**
 * The app, the film's first scene, as a poster. Its brand band (brief-film.css `.s-intro-band`): its step, its mark on a tile beside its name at display size
 * (typed in, `intro:name`; typed again when the name changes) and its tagline, a thin rule of its swatches along its foot. Before the app's look is made the
 * band is Studio's ink with the project's accent (its monogram on the accent); once it is (`intro:brand`, played in a replay: the mark pops on its tile, the
 * tagline rises, the swatches wipe in), it wears the app's colours and faces; a look that lands while the card is drawn washes the band into them in place
 * (`landing`: its ground sweeps across, the name comes back in the app's face, the mark, the tagline, the swatches and the design idea come in after), no
 * part of the film played again. Under the band, in Studio's glass and voice: the person's own words for it (`intro:idea`, `Idea`: their words streaming in,
 * and while Studio reads them a line that says so), then, once Studio has a line of its own, what it understood (`intro:line`: the idea shrinks to a small
 * quote over it, its label, then its words streaming in; with no idea, its line alone, as it streams), the app at a glance (`intro:stats`: its modules,
 * kinds of people, workflows and pages so far, growing as the Brief does), its facts as tiles (`intro:chip:<i>`, popping one after another, "For", "Field",
 * "Size"), its design idea (`intro:design`, in the app's colours), its story (`intro:story`). Every word whole: the card is as tall as they need
 * (theater/film-world.ts). The character's perch is the card's top edge, as a person's card's is.
 */
export const IntroNode = memo(function IntroNode({ data, width = 0 }: NodeProps<Node<IntroData, 'intro'>>) {
  const ph = usePhase('intro');
  const named = usePhase('intro:name');
  const branding = usePhase('intro:brand');
  const idea = usePhase('intro:idea');
  const line = usePhase('intro:line');
  const stats = usePhase('intro:stats');
  const designing = usePhase('intro:design');
  const story = usePhase('intro:story');
  const renamed = useChanged(data.intro.name, 900);
  const look = useStage((s) => s.design);
  const reduced = useStage((s) => s.reduced);
  // (the facts' tiles once one of them has come in)
  const tiles = useStage((s) => introChips(data.intro).some((c) => phaseOf(s, `intro:chip:${c.i}`) !== 'hidden'));
  const brand = data.intro.brand;
  // the look just landed (or another replaced it) while the card is drawn: the band washes into the app's colours in place
  const landing = useChanged(brandSig(brand), 2400) && !!brand && !reduced;
  // (the app's faces at the weights the card draws them in; worn once they are there, `faced`: the name turns into its face under a blur as it does)
  const [head, body] = facesOf(look);
  useSiteFonts(brand ? [head, body] : []);
  const faced = useFaces(brand ? [[head, 700], [body, 400]] : []);
  const face = `${brand ? 'app' : 'studio'}${faced ? ':face' : ''}`, swapping = useChanged(face, 900) && faced && !reduced;
  if (ph === 'hidden') return null;
  const { intro, narrow } = data;
  const pad = introPad(narrow), size = nameSize(intro, nameColumn(width, narrow), narrow), markSize = narrow ? BAND.narrowMark : BAND.mark;
  const chips = introChips(intro), two = !!intro.today && !!intro.goals, telling = story === 'enter';
  // Studio's own line, under the person's idea (shown once it has come in: until then the idea is quoted alone)
  const said = understood(intro) && line !== 'hidden', saying = line === 'enter';
  // the brand: drawn once it has come in (a replay brings it in after the name), arriving or washing in
  // (as the look lands the band's ground sweeps across while what is on it turns into the app's at once: the name blurs into its face, the mark pops, the
  // tagline and the swatches follow; in a replay they come in after the name)
  const branded = !!brand && branding !== 'hidden', brandIn = branding === 'enter' || landing, brandAt = landing ? 100 : 150;
  const glance = glanceOf(intro).length > 0 && stats !== 'hidden', design = !!brand?.concept && designing !== 'hidden';
  const body_ = (!!intro.idea && idea !== 'hidden') || said || (!intro.idea && !!intro.line && line !== 'hidden') || glance || tiles || design || (hasStory(intro) && story !== 'hidden');
  return (
    // (the card's tint, brief-film.css `.s-intro`: the app's primary once its look is made, the project's accent before; its glow behind it in the same)
    <div className="s-intro relative h-full w-full" data-branded={brand ? '' : undefined} data-face={brand && faced ? '' : undefined}>
      <div
        aria-hidden
        className={cn('s-intro-glow pointer-events-none absolute -inset-x-6 -top-10 h-3/4 rounded-[64px] blur-3xl', phaseClass(ph, 'world-show'))}
      />
      {/* (as tall as its words: its box, theater/film-world.ts's estimate of them, errs toward room to spare) */}
      {/* (a change to its words plays in them: no step of the whole card's surface) */}
      {/* (the character's perch is the card itself: it stands on the card's top edge, over none of its words) */}
      <article
        data-key="intro" data-cinder-perch
        className={cn('relative flex w-full flex-col overflow-hidden rounded-[28px]', CARD, ph === 'enter' ? 'world-rise world-land' : ph === 'leave' && 'world-leave')}
      >
        <header className={cn('s-intro-band', landing && 's-intro-band--landing')} data-branded={brand ? '' : undefined} style={{ padding: `${BAND.padTop}px ${pad}px ${BAND.padBottom}px` }}>
          <span aria-hidden className="s-intro-band__ground" />
          {brand && <span aria-hidden className={cn('s-intro-band__paint', landing && 'world-wash')} />}
          <Reveal k="intro:name" className="world-fade" base="s-intro-band__kicker font-semibold" style={{ fontSize: BAND.kicker[0], lineHeight: `${BAND.kicker[1]}px` }}>
            {HEADINGS.intro.eyebrow}
          </Reveal>
          <div className={cn('flex', narrow ? 'flex-col items-start' : 'items-center')} style={{ gap: narrow ? BAND.narrowGap : BAND.gap, marginTop: BAND.kickerGap, minHeight: named === 'hidden' ? 0 : narrow ? undefined : markSize }}>
            {named !== 'hidden' && (
              // the mark: the monogram with the name before the look; the look's own once its brand has come in (an empty tile of its card until then)
              <span className={cn('shrink-0', named === 'enter' && 'world-pop')}>
                {brand && !branded ? <span aria-hidden className="s-mark s-mark--drawing block" style={{ width: markSize, height: markSize, borderRadius: Math.round(markSize * 0.26) }} />
                  : <BrandMark key={brandSig(branded ? brand : null)} brand={branded ? brand : null} name={intro.name} size={markSize} className={cn(brandIn && 'world-pop')} />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <Reveal k="intro:name" className="world-type" base="w-fit max-w-full">
                <h2
                  key={face}
                  className={cn('s-intro-name m-0 font-bold tracking-[-0.03em]', WRAP, renamed && 'world-type', swapping && 'world-brand-in')}
                  style={{ fontSize: size, lineHeight: `${nameLine(size)}px` }}
                >
                  {intro.name}
                </h2>
              </Reveal>
              {branded && brand.tagline && (
                <p className={cn('s-intro-tagline m-0', WRAP, brandIn && 'world-fade-up')} style={{ marginTop: BAND.taglineGap, fontSize: BAND.tagline[0], lineHeight: `${BAND.tagline[1]}px`, ...after(brandIn, brandAt + 250) }}>
                  {brand.tagline}
                </p>
              )}
              {!brand && intro.designing && named !== 'hidden' && (
                // Studio making the look now: in the tagline's place, a soft line that says so (its colours and faces wash in when it lands)
                <p className={cn('s-intro-designing m-0 flex items-center gap-2.5 font-medium', named === 'enter' && 'world-fade')} style={{ marginTop: BAND.taglineGap, fontSize: BAND.designing[0], lineHeight: `${BAND.designing[1]}px`, ...after(named === 'enter', 600) }}>
                  <span aria-hidden className="s-intro-reading__dot size-2.5 shrink-0 rounded-full bg-[var(--intro-accent)]" />
                  <span className="s-intro-reading__words">{DESIGNING_SAID}</span>
                </p>
              )}
            </div>
          </div>
          {named !== 'hidden' && (!brand || branded) && <Swatches enter={brandIn || (!brand && named === 'enter')} at={brand ? brandAt + 300 : 500} />}
        </header>
        {body_ && (
          <div className="s-intro-body flex min-w-0 flex-col" style={{ padding: `${BODY.padTop}px ${pad}px ${BODY.padBottom}px`, gap: BODY.gap }}>
            {intro.idea && idea !== 'hidden' && <Idea idea={intro.idea} said={said} enter={idea === 'enter'} shrinking={said && saying} />}
            {intro.idea && said && (
              // Studio's line, the card's centre: a soft ember panel with a rule at its left, its label with a spark, its words streaming in
              <div
                className={cn('relative min-w-0 overflow-hidden rounded-[20px] world-glass world-glass--said', saying && 'world-fade-up world-land')}
                style={{ padding: `${SAID_PANEL.padY}px ${SAID_PANEL.padX}px ${SAID_PANEL.padY}px ${SAID_PANEL.padX + SAID_PANEL.rule}px` }}
              >
                <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--ember)]" style={{ width: SAID_PANEL.rule }} />
                <p className={cn('m-0 flex items-center gap-2 font-semibold text-[var(--ember-text)]', saying && 'world-fade')} style={{ fontSize: IDEA.saidLabel[0], lineHeight: `${IDEA.saidLabel[1]}px`, ...after(saying, 450) }}>
                  <Icon name="seal-check" className="shrink-0" />{IDEA_SAID.understood}
                </p>
                <p className={cn('m-0 mt-2 font-medium text-[var(--text)]', WRAP)} style={{ fontSize: HERO.line[0], lineHeight: `${HERO.line[1]}px` }}>
                  <Words text={intro.line} on={saying} k="intro:line" from={800} again />
                </p>
              </div>
            )}
            {!intro.idea && intro.line && line !== 'hidden' && (
              <p className={cn('m-0 text-[var(--text-secondary)]', WRAP)} style={{ fontSize: HERO.line[0], lineHeight: `${HERO.line[1]}px` }}>
                <Words text={intro.line} on={saying} k="intro:line" again />
              </p>
            )}
            {glance && <Glance intro={intro} narrow={narrow} enter={stats === 'enter'} />}
            {tiles && (
              // the facts as tiles side by side, each popping in (a phone's one under another): an icon in a round well, its label, its words whole
              <ul className={cn('m-0 grid list-none pl-0', narrow ? 'grid-cols-1' : '')} style={{ gap: FACT_TILE.gap, ...(narrow ? {} : { gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }) }}>
                {chips.map((c) => <FactTile key={c.i} chip={c} />)}
              </ul>
            )}
            {design && brand && <DesignLine brand={brand} enter={designing === 'enter' || landing} at={landing ? 700 : 0} />}
            {hasStory(intro) && (
              <Reveal k="intro:story" base={cn('grid gap-4', narrow || !two ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] items-stretch')}>
                {intro.today && <Story title={STORY.today} text={intro.today} goals={false} className={cn(telling && 'world-fade-up')} />}
                {two && (
                  <span aria-hidden className={cn('grid place-items-center', telling && 'world-pop')} style={after(telling, 260)}>
                    <span className="world-well grid size-10 place-items-center rounded-full text-[var(--text-secondary)]">
                      <Icon name={narrow ? 'arrow-down' : 'arrow-right'} size="lg" />
                    </span>
                  </span>
                )}
                {intro.goals && <Story title={STORY.goals(intro.name)} text={intro.goals} goals className={cn(telling && 'world-fade-up')} style={after(telling, 420)} />}
              </Reveal>
            )}
          </div>
        )}
      </article>
    </div>
  );
});

/* ---------- a kind of person ---------- */

/** A person's facts rise from this long after their card (one `--pace-fact` after another). */
const FACTS_FROM = 560;
const GETS: Record<FilmGets, string> = { self: 'user-plus', invite: 'envelope-simple', created: 'key', none: 'lock-simple-open' };
const FACT_ICON: Record<RoleFact['kind'], string> = { gets: 'key', starts: 'house', works: 'squares-four', can: 'list-checks' };
/** The page a person starts on by its kind. */
const PAGE_ICON: Record<FilmPageKind, string> = { dashboard: 'squares-four', list: 'list-bullets', record: 'file-text', board: 'kanban', calendar: 'calendar-blank', form: 'note-pencil', public: 'globe' };
const BADGE_ICON: Record<FilmBadge, string> = { twoStep: 'shield-check', email: 'envelope-simple' };

/**
 * The rows of people's cards as drawn: each card's parts (its head, its sentence, each of its facts) measured as their words fall, so every card of a row
 * has them at the row's tallest and none has a gap (theater/film-world.ts's estimate of them, `slots`, until they are measured). Kept by row, by card.
 */
const drawnRows = new Map<string, Map<string, number[]>>();
const heard = new Set<() => void>();
const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
function report(row: string, card: string, parts: number[] | null) {
  const r = drawnRows.get(row) ?? new Map<string, number[]>(), was = r.get(card);
  if (parts ? was?.join() === parts.join() : !was) return;
  if (parts) r.set(card, parts); else r.delete(card);
  drawnRows.set(row, r);
  heard.forEach((f) => f());
}
/** A row's parts at their tallest, as one string ('' before any of its cards is drawn). */
const rowSnapshot = (row: string) => () => {
  const all = [...(drawnRows.get(row)?.values() ?? [])];
  return all.length ? all[0].map((_, i) => Math.max(...all.map((p) => p[i] ?? 0))).join(',') : '';
};

/** A row of a person's card: a small label with its icon over its words (or its chips), rising in turn as the card arrives (`at`: its place); `h` the row's height in its row of cards. */
function Fact({ icon, label, h, at, enter, part, children }: { icon: string; label: string; h: number; at: number; enter: boolean; part: number; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', enter && 'world-fade-up')} style={{ minHeight: h, ...staggered(enter, FACTS_FROM, at, '--pace-fact') }}>
      <div data-part={part}>
        <dt className="flex items-center gap-2 text-[20px] font-semibold text-[var(--text-muted)]" style={{ lineHeight: `${ROLE_CARD.factLabel}px` }}>
          <Icon name={icon} className="shrink-0" />{label}
        </dt>
        <dd className={cn('m-0 mt-1.5 text-[22px] text-[var(--text)]', WRAP)} style={{ lineHeight: `${ROLE_CARD.factText[1]}px` }}>{children}</dd>
      </div>
    </div>
  );
}
/** Chips that pop in after their fact, one after another (`i`: the fact's place in the card). */
const chipIn = (enter: boolean, i: number, k: number): CSSProperties | undefined =>
  (enter ? { animationDelay: `calc(${FACTS_FROM + 80}ms + var(--pace-fact) * ${i} + var(--pace-chip) * ${k})` } : undefined);
/** A chip of a person's card (brief-film.css `.s-role-chip`): what they can do, a module they work in, what their sign-in asks; `more` the rest counted. */
const CHIP = 'flex max-w-full items-center rounded-[10px] text-[20px] leading-[28px]';

/** A fact's words or chips. */
function FactBody({ f, i, enter }: { f: RoleFact; i: number; enter: boolean }) {
  if (f.kind === 'can') {
    return (
      <ul className="m-0 flex list-none flex-wrap gap-2 pl-0">
        {f.items.map((x, k) => <li key={x} className={cn(CHIP, 's-role-chip min-h-8 px-3 py-0.5', WRAP, enter && 'world-pop')} style={chipIn(enter, i, k)}>{x}</li>)}
        {f.more > 0 && <li className={cn(CHIP, 's-role-chip s-role-chip--more min-h-8 px-3 py-0.5', enter && 'world-pop')} style={chipIn(enter, i, f.items.length)}>{moreOf(f.more)}</li>}
      </ul>
    );
  }
  if (f.kind === 'works') {
    return (
      <ul className="m-0 flex list-none flex-wrap gap-2 pl-0">
        {f.items.map((x, k) => {
          const [n, ...name] = x.split(' ');
          return (
            <li key={x} className={cn(CHIP, 's-role-chip s-role-chip--work min-h-[34px] gap-2 py-[3px] pl-1 pr-2.5', WRAP, enter && 'world-pop')} style={chipIn(enter, i, k)}>
              <span className="s-role-chip__n k-num grid h-[26px] min-w-7 shrink-0 place-items-center rounded-[7px] px-1 text-[15px] font-semibold">{n}</span>{name.join(' ')}
            </li>
          );
        })}
      </ul>
    );
  }
  if (f.kind === 'starts') return <>{f.text}{f.more > 0 && <span className="text-[var(--text-muted)]">{` · ${morePages(f.more)}`}</span>}</>;
  return (
    <>
      {f.text}
      {f.items.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 pl-0" style={{ marginTop: ROLE_CARD.badgesTop }}>
          {f.items.map((x, k) => {
            const badge = (Object.keys(BADGE_WORDS) as FilmBadge[]).find((b) => BADGE_WORDS[b] === x);
            return (
              <li key={x} className={cn('s-role-badge flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-2 pr-2.5 text-[20px] font-medium leading-[28px]', WRAP, enter && 'world-pop')} style={chipIn(enter, i, k)}>
                {badge && <Icon name={BADGE_ICON[badge]} className="shrink-0" />}{x}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/**
 * A kind of person (`role:<key>`): a profile card that pops in. Its head, washed in the role's colour (brief-film.css `.s-role__head`): an avatar in that
 * colour with their demo person's initials (else the role's), their name typing in, their kind as a pill (Team or Customer) and "e.g. <their demo person>"
 * (in Technical: their key and how they get in). Its body: who they are in one sentence (380 ms), then how they get in (and what their sign-in asks
 * besides), the page they start on (and how many more pages they use), the modules they work in (numbered as Step 3 numbers the modules' cards) and what
 * they can do (up to four chips, the rest counted), one after another (from 560 ms, `--pace-fact` apart). Its foot: how many pages they use, things they
 * do and reports they read. Every card of a row has its parts at its row's heights (measured as drawn: `drawnRows`), so the rows read across and none has
 * a gap; a fact the others have that this one has not decided says so. A card not come in yet is drawn unseen (no key, no perch), so its row knows its
 * heights before it arrives. Lit while the thread's chip for the role is pointed at.
 */
export const RoleNode = memo(function RoleNode({ data }: NodeProps<Node<RoleData, 'role'>>) {
  const r = data.role, slots = data.slots, C = ROLE_CARD;
  const ph = usePhase(data.key);
  const technical = useStage((s) => s.detail === 'technical');
  const tone = useStage((s) => toneOf(s.roles, r.key));
  // (a role named outside the canvas, the thread's role chips: canvas.tsx `studio:role-focus`)
  const lit = useStage((s) => s.peek?.machine === '*' && roleId(s.peek.role) === roleId(r.key));
  // its parts as drawn, and its row's at their tallest
  const box = useRef<HTMLElement>(null);
  const row = useSyncExternalStore(listen, rowSnapshot(data.row), () => '');
  useLayoutEffect(() => {
    const el = box.current, n = 2 + slots.facts.length;
    if (el) report(data.row, data.key, Array.from({ length: n }, (_, i) => el.querySelector<HTMLElement>(`[data-part="${i}"]`)?.offsetHeight ?? 0));
  });
  useEffect(() => () => report(data.row, data.key, null), [data.row, data.key]);
  const tall = row ? row.split(',').map(Number) : null;
  const at = (i: number, est: number) => tall?.[i] ?? est;
  const hidden = ph === 'hidden', enter = ph === 'enter', v = tone ? roleVars(tone) : null;
  const facts = new Map(roleFacts(r).map((f) => [f.kind, f]));
  const who = technical ? techWords(r) : personaWords(r);
  const foot = FACTS_FROM + slots.facts.length * PACE.fact + 160;
  return (
    <article
      ref={box} {...(hidden ? { 'aria-hidden': true } : { 'data-key': data.key, 'data-cinder-perch': '', 'aria-label': `${r.label}: ${roleKind(r)}` })} data-lit={lit || undefined}
      // (as tall as its parts, each its row's tallest as drawn: the cards of a row are as tall as one another, their foot right under their facts; the box
      // the world gave it, an estimate that errs large, keeps room under it)
      className={cn('s-role flex w-full flex-col overflow-hidden rounded-[22px] transition-[background-color] duration-[var(--dur-base)]', CARD, hidden ? 'invisible' : phaseClass(ph, 'world-pop'), land(enter))}
      style={v ? ({ '--role': v.line, '--role-chip': v.chip, '--role-ink': v.ink } as CSSProperties) : undefined}
    >
      <header className="s-role__head shrink-0" style={{ padding: `${C.headTop}px ${C.pad}px ${C.headBottom}px`, minHeight: at(0, slots.head) + C.headTop + C.headBottom }}>
        <div data-part={0} className="flex items-start" style={{ gap: C.gap }}>
          <span aria-hidden className={cn('s-role__avatar grid shrink-0 place-items-center rounded-full text-[22px] font-bold tracking-[0.02em]', enter && 'world-pop')} style={{ width: C.avatar, height: C.avatar }}>
            {r.persona ? monogramOf(r.persona.name) : (r.label.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '?').toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className={cn('m-0 font-bold tracking-[-0.015em] text-[var(--text)]', WRAP, (enter || ph === 'change') && 'world-type')} style={{ fontSize: C.label[0], lineHeight: `${C.label[1]}px`, ...after(enter, 160) }}>{r.label}</h3>
            <div className="flex flex-wrap items-center gap-x-2.5" style={{ marginTop: C.rowGap, rowGap: C.rowGap }}>
              <span className={cn('s-role__kind inline-flex shrink-0 items-center rounded-full px-3 font-semibold leading-none', r.staff && 's-role__kind--team', enter && 'world-fade')} style={{ height: C.pill, fontSize: C.pillPx, ...after(enter, 300) }}>
                {roleKind(r)}
              </span>
              {who && <span className={cn('min-w-0 text-[var(--text-secondary)]', technical && 'font-mono text-[18px]', WRAP, enter && 'world-fade')} style={{ ...(technical ? { lineHeight: `${C.persona[1]}px` } : { fontSize: C.persona[0], lineHeight: `${C.persona[1]}px` }), ...after(enter, 360) }}>{who}</span>}
            </div>
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-col" style={{ padding: `0 ${C.pad}px ${C.bodyBottom}px` }}>
        {slots.desc > 0 && (
          <div className={cn(enter && 'world-fade-up')} style={{ paddingTop: C.descTop, minHeight: tall ? tall[1] + C.descTop : slots.desc, ...after(enter, 380) }}>
            <p data-part={1} className={cn('m-0 text-[var(--text-secondary)]', WRAP)} style={{ fontSize: C.desc[0], lineHeight: `${C.desc[1]}px` }}>{r.description}</p>
          </div>
        )}
        {slots.facts.length > 0 && (
          <dl className="m-0 flex flex-col border-t border-[color:var(--line)]" style={{ marginTop: C.factsTop, paddingTop: C.factsTop, gap: C.factGap }}>
            {slots.facts.map(([kind, h], i) => {
              const f = facts.get(kind);
              const icon = kind === 'gets' && r.gets ? GETS[r.gets] : kind === 'starts' && r.landsOnKind ? PAGE_ICON[r.landsOnKind] : FACT_ICON[kind];
              return (
                <Fact key={kind} icon={icon} label={ROLE_FACTS[kind]} h={at(2 + i, h)} at={i} enter={enter} part={2 + i}>
                  {f ? <FactBody f={f} i={i} enter={enter} /> : <span className="text-[var(--text-subtle)]">{NOT_YET}</span>}
                </Fact>
              );
            })}
          </dl>
        )}
      </div>
      {slots.foot.length > 0 && (
        // what they have, counted: the pages they use, the things they do, the reports they read
        <footer className={cn('s-role__foot grid shrink-0', enter && 'world-fade-up')} style={{ gridTemplateColumns: `repeat(${slots.foot.length}, minmax(0, 1fr))`, padding: `${C.footTop}px ${C.pad}px ${C.footBottom}px`, ...after(enter, foot) }}>
          {slots.foot.map((k) => {
            const n = roleStat(r, k), [, one, many] = ROLE_STATS.find(([x]) => x === k)!;
            return (
              <p key={k} className="s-role__stat m-0 min-w-0">
                <span className="s-role__n block font-bold tracking-[-0.01em]" style={{ fontSize: C.statN[0], lineHeight: `${C.statN[1]}px` }}><Count n={n} run={enter} /></span>
                <span className="mt-0.5 block text-[var(--text-muted)]" style={{ fontSize: C.statWords[0], lineHeight: `${C.statWords[1]}px` }}>{n === 1 ? one : many}</span>
              </p>
            );
          })}
        </footer>
      )}
    </article>
  );
});

/* ---------- a module for the app ---------- */

/**
 * A module's card's head (`module:<key>`): its number, its name typing in (and again when it changes), what it is (fades up at 380 ms), and the people who
 * work in it (pop in from 520 ms, `--pace-chip` apart), every word whole (the head is as tall as they need: theater/film-world.ts `laneHeadH`, by the same widths). While its
 * card's body (`lane:<key>`) is not drawn yet the head is the card, folded: its own hairline strokes on round it; once the body is there it is the card's top.
 * Folded while Studio writes, a thin light runs along its foot (`s-mod-wait`, views/brief-film.css): its workflows are on their way. The character's perch.
 */
export const ModuleNode = memo(function ModuleNode({ data, width = 0, height = 0 }: NodeProps<Node<ModuleData, 'module'>>) {
  const ph = usePhase(data.key);
  const body = usePhase(data.lane);
  if (ph === 'hidden') return null;
  const m = data.module, enter = ph === 'enter', folded = body === 'hidden', narrow = data.narrow;
  const side = m.roles.length && !narrow ? Math.round((width - 2 * MODULE_HEAD.padX) * MODULE_HEAD.side) : 0;
  const people = m.roles.length > 0 && (
    <div className={cn('shrink-0', !narrow && 'text-right')} style={side ? { width: side } : undefined}>
      <p className={cn('m-0 text-[20px] font-semibold leading-[26px] text-[var(--text-muted)]', enter && 'world-fade')} style={after(enter, 420)}>{MODULE_HEAD.label}</p>
      <RoleChips roles={m.roles} className="mt-2.5" end={!narrow} enter={enter} at={520} />
    </div>
  );
  return (
    <div className="relative h-full w-full">
      <header
        data-key={data.key} data-cinder-perch aria-label={m.summary ? `${m.label}: ${m.summary}` : m.label}
        className={cn(
          'flex h-full w-full flex-col overflow-hidden rounded-[24px] transition-[background-color] duration-[var(--dur-base)]',
          folded ? CARD : 'border border-transparent',
          enter && folded ? 'world-rise world-land' : phaseClass(ph, ''),
        )}
        style={{ padding: `${MODULE_HEAD.padTop}px ${MODULE_HEAD.padX}px ${MODULE_HEAD.padBottom}px` }}
      >
        <div className="flex items-start" style={{ gap: MODULE_HEAD.gap }}>
          <span
            className="k-num world-well grid shrink-0 place-items-center rounded-2xl text-[22px] font-semibold text-[var(--text-muted)]"
            style={{ width: MODULE_HEAD.badge, height: MODULE_HEAD.badge }}
          >
            {String(data.n).padStart(2, '0')}
          </span>
          <div className="min-w-0 flex-1">
            <h3 key={m.label} className={cn('m-0 text-[36px] font-bold leading-[44px] tracking-[-0.02em] text-[var(--text)]', WRAP, (enter || ph === 'change') && 'world-type')} style={after(enter, 120)}>{m.label}</h3>
            {m.summary && <p className={cn('m-0 mt-2 text-[22px] leading-[32px] text-[var(--text-secondary)]', WRAP, enter && 'world-fade-up')} style={after(enter, 380)}>{m.summary}</p>}
          </div>
          {!narrow && people && <div className="ml-8">{people}</div>}
        </div>
        {narrow && people && <div className="mt-5">{people}</div>}
        {/* folded while Studio writes: a thin light along its foot says its workflows are on their way (views/brief-film.css: only on a canvas that reads) */}
        {folded && <span aria-hidden className="s-mod-wait" />}
      </header>
      {enter && folded && <DrawBox w={width} h={height} r={24} />}
    </div>
  );
});

/**
 * A module's card's body (`lane:<key>`): the card's ground under its head (`head` tall, drawn by `ModuleNode` over it) and a quieter well under a hairline
 * where its workflows and its quick actions sit. It opens from its head down as it arrives (`world-unfold`), the head read first. A backdrop takes no mark
 * when the pointer is on it (theater/inspect.tsx), as a region does not.
 */
export const LaneNode = memo(function LaneNode({ data }: NodeProps<Node<LaneData, 'lane'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <section
      data-key={data.key} aria-label={data.label}
      className={cn('flex h-full w-full flex-col overflow-hidden rounded-[24px]', CARD, phaseClass(ph, 'world-unfold'), land(ph === 'enter'))}
      style={{ ['--fold' as string]: `${data.head}px` }}
    >
      <div className="shrink-0" style={{ height: data.head }} />
      {data.h > data.head + 1 && <div className="world-glass-well flex-1" />}
    </section>
  );
});

/** The film's pieces, beside ./nodes.tsx `nodeTypes` (canvas.tsx draws both). */
export const filmNodeTypes = { intro: IntroNode, module: ModuleNode, role: RoleNode, lane: LaneNode };
