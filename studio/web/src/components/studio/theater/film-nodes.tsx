'use client';

/**
 * The interview's film on the canvas (lib/studio/brief/film.ts, laid out by lib/studio/theater/film-world.ts), drawn in Kiln: the app (`IntroNode`: a hero
 * card, its monogram and its step, its name at display size, its one line streaming in word by word, its labelled chips, and its story, today then with the
 * app), a kind of person (`RoleNode`: an avatar in the role's colour, staff or a customer, one plain sentence, then how they get in, the page they open on
 * and what they can do), and a module for the app (`ModuleNode`, its card's head: its number, its name, its line, the people who work in it; `LaneNode`, its
 * card's body under it, which opens once the head has been read, its workflows and its quick actions inside). Nothing is cut short with "…": every word
 * wraps whole, and each card is as tall as its words (theater/film-world.ts sizes them by the same numbers).
 *
 * Read from far: the scenes' words are 20 px or more, so a scene framed whole at the camera's scene floor (theater/canvas.tsx `SCENE_FLOOR`, 0.55) still
 * reads; names are Kiln's sans at its heaviest. Every card is the same glass, the Home piece's plate (home/glass.ts, forming.css) in CSS: a 20 to 28 px
 * radius, a translucent layered surface over a blur of what is behind it, a soft gradient fill, a light along its top edge, a hairline of light round it and a
 * deep soft shadow; what sits on a card (its facts, its story, Studio's line) is a thinner pane of the same glass. A card that lands blooms warm inside, as a
 * part landing on the plate does, and cools (`world-land`, app/globals.css `.world-glass`). In Studio's own colours (its
 * ember for the step and the app's monogram), but for the roles' (lib/studio/theater/roles.ts: the same colour a role has everywhere). Each piece reads its
 * phase from the stage store, as ./nodes.tsx's do, and moves only with the canvas's own `world-*` classes (app/globals.css), which reduced motion stills: a
 * piece the reveal does not time is simply there. Every piece carries `data-key` (its key) and a `data-cinder-perch` with room over it for the character:
 * the app's card's top edge, a person's card's top edge, a module's head.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { manifestRole } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { ROLE_FACTS, STORY, hasStory, introChips, keyWords, roleFacts, roleKind, understood, type FilmGets, type RoleFact } from '@/lib/studio/brief/film';
import { PACE } from '@/lib/studio/brief/stage';
import { CHIP_SAID, FACT_TILE, HEADINGS, HERO, IDEA, IDEA_SAID, MODULE_HEAD, NOT_YET, ROLE_CARD, SAID_PANEL, ideaSize, nameSize, quoted } from '@/lib/studio/theater/film-world';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type { IntroData, LaneData, ModuleData, RoleData } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { DrawBox, Reveal } from './nodes';
import { phaseClass, usePhase, useStage } from './store';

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
/** A name's first letter (the app's monogram, a person's avatar). */
const initialOf = (s: string) => (s.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '?').toUpperCase();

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
      className={cn('m-0 mt-6 min-w-0', WRAP)}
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

/** A fact of the app as a tile (`intro:chip:<i>`), a pane of glass on its card that pops in and blooms as it lands: an icon in a round well, its label, its words whole. */
function FactTile({ chip: c }: { chip: ReturnType<typeof introChips>[number] }) {
  const ph = usePhase(`intro:chip:${c.i}`);
  if (ph === 'hidden') return <li className="flex min-w-0" />;
  return (
    <li className="flex min-w-0">
      <div className={cn('flex w-full min-w-0', ph === 'enter' && 'world-pop')}>
        <span className={cn('flex w-full min-w-0 flex-col rounded-[18px]', PANE, land(ph === 'enter'))} style={{ padding: FACT_TILE.pad }}>
          <span className="world-well grid shrink-0 place-items-center rounded-full text-[var(--text-secondary)]" style={{ width: FACT_TILE.icon, height: FACT_TILE.icon }}>
            <Icon name={CHIP_ICON[c.field]} size="lg" />
          </span>
          <span className="mt-3.5 text-[16px] font-semibold uppercase leading-[22px] tracking-[0.08em] text-[var(--text-muted)]">{CHIP_SAID[c.field]}</span>
          <span className={cn('mt-1.5 min-w-0 text-[22px] leading-[30px] text-[var(--text)]', WRAP)}>{c.text}</span>
        </span>
      </div>
    </li>
  );
}

/**
 * The app, the film's first scene, as it is made: a hero card, a soft glow of Studio's ember behind it. Its monogram and its step with its name, at display
 * size (typed in, `intro:name`; typed again when the name changes), then the person's own words for it (`intro:idea`, `Idea`: their words streaming in,
 * and while Studio reads them a line that says so), then, once Studio has a line of its own, what it understood (`intro:line`: the idea shrinks to a small
 * quote over it, its label, then its words streaming in; with no idea, its line alone, as it streams), its chips (`intro:chip:<i>`, pop one after another),
 * each with a small word for what it is ("For", "Field", "Size"), then its story (`intro:story`): today, then with the app, side by side with a soft arrow
 * between (a phone's one under another). Every word whole: the card is as tall as they need (theater/film-world.ts). The character's perch is the card's top
 * edge, as a person's card's is: it stands over the card, never on "Step 1 · Your app".
 */
export const IntroNode = memo(function IntroNode({ data }: NodeProps<Node<IntroData, 'intro'>>) {
  const ph = usePhase('intro');
  const idea = usePhase('intro:idea');
  const line = usePhase('intro:line');
  const story = usePhase('intro:story');
  const renamed = useChanged(data.intro.name, 900);
  if (ph === 'hidden') return null;
  const { intro, narrow } = data;
  const size = nameSize(intro.name, narrow), pad = narrow ? HERO.narrowPad : HERO.pad;
  const chips = introChips(intro), two = !!intro.today && !!intro.goals, telling = story === 'enter';
  // Studio's own line, under the person's idea (shown once it has come in: until then the idea is quoted alone)
  const said = understood(intro) && line !== 'hidden', saying = line === 'enter';
  return (
    <div className="relative h-full w-full">
      <div
        aria-hidden
        className={cn('pointer-events-none absolute -inset-x-6 -top-10 h-3/4 rounded-[64px] blur-3xl', phaseClass(ph, 'world-show'))}
        style={{ background: 'radial-gradient(55% 60% at 28% 30%, color-mix(in oklab, var(--ember) 16%, transparent), transparent 72%)' }}
      />
      {/* (as tall as its words: its box, theater/film-world.ts's estimate of them, errs toward room to spare) */}
      {/* (a change to its words plays in them: no step of the whole card's surface) */}
      {/* (the character's perch is the card itself: it stands on the card's top edge, over none of its words) */}
      <article data-key="intro" data-cinder-perch className={cn('relative flex w-full flex-col overflow-hidden rounded-[28px]', CARD, ph === 'enter' ? 'world-rise world-land' : ph === 'leave' && 'world-leave')} style={{ padding: pad }}>
        <Reveal k="intro:name" className="world-fade" base="flex items-center gap-4">
          <span
            aria-hidden
            className="grid shrink-0 place-items-center rounded-[20px] bg-[var(--ember-soft)] text-[32px] font-bold text-[var(--ember-text)] ring-1 ring-[color:color-mix(in_oklab,var(--ember)_45%,transparent)]"
            style={{ width: HERO.badge, height: HERO.badge }}
          >
            {initialOf(intro.name)}
          </span>
          <span className="text-[22px] font-semibold leading-[30px] text-[var(--text-muted)]">{HEADINGS.intro.eyebrow}</span>
        </Reveal>
        <Reveal k="intro:name" className="world-type" base="mt-6 w-fit max-w-full">
          <h2
            className={cn('m-0 font-bold tracking-[-0.03em] text-[var(--text)]', WRAP, renamed && 'world-type')}
            style={{ fontSize: size, lineHeight: `${size + 8}px` }}
          >
            {intro.name}
          </h2>
        </Reveal>
        {intro.idea && idea !== 'hidden' && <Idea idea={intro.idea} said={said} enter={idea === 'enter'} shrinking={said && saying} />}
        {intro.idea && said && (
          // Studio's line, the card's centre: a soft ember panel with a rule at its left, its label with a spark, its words streaming in
          <div
            className={cn('relative mt-6 min-w-0 overflow-hidden rounded-[20px] world-glass world-glass--said', saying && 'world-fade-up world-land')}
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
          <p className={cn('m-0 mt-4 text-[var(--text-secondary)]', WRAP)} style={{ fontSize: HERO.line[0], lineHeight: `${HERO.line[1]}px` }}>
            <Words text={intro.line} on={saying} k="intro:line" again />
          </p>
        )}
        {chips.length > 0 && (
          // the facts as tiles side by side, each popping in (a phone's one under another): an icon in a round well, its label, its words whole
          <ul className={cn('m-0 mt-7 grid list-none pl-0', narrow ? 'grid-cols-1' : '')} style={{ gap: FACT_TILE.gap, ...(narrow ? {} : { gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }) }}>
            {chips.map((c) => <FactTile key={c.i} chip={c} />)}
          </ul>
        )}
        {hasStory(intro) && (
          <Reveal k="intro:story" base={cn('mt-8 grid gap-4', narrow || !two ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] items-stretch')}>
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
      </article>
    </div>
  );
});

/* ---------- a kind of person ---------- */

/** A person's facts rise from this long after their card (one `--pace-fact` after another). */
const FACTS_FROM = 560;
const GETS: Record<FilmGets, string> = { self: 'user-plus', invite: 'envelope-simple', created: 'key', none: 'lock-simple-open' };
const FACT_ICON: Record<RoleFact['kind'], string> = { gets: 'key', opens: 'house', can: 'list-checks' };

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
        <dt className="flex items-center gap-2 text-[20px] font-semibold leading-[26px] text-[var(--text-muted)]">
          <Icon name={icon} className="shrink-0" />{label}
        </dt>
        <dd className={cn('m-0 mt-1.5 text-[22px] leading-[30px] text-[var(--text)]', WRAP)}>{children}</dd>
      </div>
    </div>
  );
}

/**
 * A kind of person (`role:<key>`): a card with its top edge in the role's colour that pops in; its avatar (the role's initial in its colour), its name
 * typing in and its kind (Staff or Customer), then who they are in one sentence (380 ms), then how they get in, the page they open on and what they can do
 * (up to four, as chips), one after another (from 560 ms, `--pace-fact` apart). Every card of a row has its parts at its row's heights (measured as drawn: `drawnRows`), so the
 * rows read across and none has a gap; a fact the others have that this one has not decided says so. A card not come in yet is drawn unseen (no key, no
 * perch), so its row knows its heights before it arrives. No demo person: the demo data is made in the background. Lit while the thread's chip for the role
 * is pointed at. Technical adds the role's key and how it gets in, in code, under its sentence.
 */
export const RoleNode = memo(function RoleNode({ data }: NodeProps<Node<RoleData, 'role'>>) {
  const r = data.role, slots = data.slots;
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
  return (
    <article
      ref={box} {...(hidden ? { 'aria-hidden': true } : { 'data-key': data.key, 'data-cinder-perch': '', 'aria-label': `${r.label}: ${roleKind(r)}` })} data-lit={lit || undefined}
      className={cn('flex w-full flex-col overflow-hidden rounded-[20px] transition-[background-color] duration-[var(--dur-base)]', CARD, hidden ? 'invisible' : phaseClass(ph, 'world-pop'), land(enter))}
      // (its top edge in the role's colour, over the glass's light)
      style={{ boxShadow: `inset 0 ${ROLE_CARD.edge}px 0 ${v?.line ?? 'var(--line-strong)'}, var(--glass-shadow)`, padding: `${ROLE_CARD.edge + ROLE_CARD.pad}px ${ROLE_CARD.pad}px ${ROLE_CARD.pad}px` }}
    >
      <header style={{ minHeight: at(0, slots.head) }}>
        <div data-part={0} className="flex items-start gap-4">
          <span
            aria-hidden className="grid shrink-0 place-items-center rounded-full text-[24px] font-bold"
            style={{ width: ROLE_CARD.avatar, height: ROLE_CARD.avatar, ...(v ? { background: v.chip, color: v.ink, boxShadow: `inset 0 0 0 2px ${v.line}` } : { background: 'var(--muted)', color: 'var(--muted-foreground)' }) }}
          >
            {initialOf(r.label)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className={cn('m-0 text-[28px] font-bold leading-[34px] tracking-[-0.015em] text-[var(--text)]', WRAP, (enter || ph === 'change') && 'world-type')} style={after(enter, 160)}>{r.label}</h3>
            <span
              className={cn('mt-1.5 inline-flex h-7 items-center rounded-full border px-2.5 text-[16px] font-semibold leading-none', r.staff ? 'border-[color:var(--line-strong)] text-[var(--text-secondary)]' : 'border-transparent bg-[var(--surface-active)] text-[var(--text-secondary)]', enter && 'world-fade')}
              style={after(enter, 300)}
            >
              {roleKind(r)}
            </span>
          </div>
        </div>
      </header>
      {slots.desc > 0 && (
        <div className={cn('pt-4', enter && 'world-fade-up')} style={{ minHeight: tall ? tall[1] + 16 : slots.desc, ...after(enter, 380) }}>
          <p data-part={1} className={cn('m-0 text-[22px] leading-[32px] text-[var(--text-secondary)]', WRAP)}>{r.description}</p>
        </div>
      )}
      {technical && <p className={cn('m-0 mt-1 font-mono text-[18px] leading-[26px] text-[var(--text-muted)]', WRAP)}>{r.key}{r.gets ? ` · ${r.gets}` : ''}</p>}
      {slots.facts.length > 0 && (
        <dl className="m-0 mt-5 flex flex-col border-t border-[color:var(--line)] pt-5" style={{ gap: ROLE_CARD.factGap }}>
          {slots.facts.map(([kind, h], i) => {
            const f = facts.get(kind);
            return (
              <Fact key={kind} icon={kind === 'gets' && r.gets ? GETS[r.gets] : FACT_ICON[kind]} label={ROLE_FACTS[kind]} h={at(2 + i, h)} at={i} enter={enter} part={2 + i}>
                {!f ? <span className="text-[var(--text-subtle)]">{NOT_YET}</span>
                  : kind === 'can' ? (
                    <ul className="m-0 flex list-none flex-wrap gap-2 pl-0">
                      {f.items.map((x, k) => (
                        <li
                          key={x} className={cn('flex min-h-8 max-w-full items-center rounded-lg px-3 py-0.5 text-[20px] leading-[28px]', PANE, WRAP, enter && 'world-pop')}
                          style={enter ? { animationDelay: `calc(${FACTS_FROM + 80}ms + var(--pace-fact) * ${i} + var(--pace-chip) * ${k})` } : undefined}
                        >
                          {x}
                        </li>
                      ))}
                    </ul>
                  ) : f.text}
              </Fact>
            );
          })}
        </dl>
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
