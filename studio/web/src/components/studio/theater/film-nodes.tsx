'use client';

/**
 * The interview's film on the canvas (lib/studio/brief/film.ts, laid out by lib/studio/theater/film-world.ts), drawn in Kiln: the app (`IntroNode`: the
 * poster every project's first scene is, ./poster.tsx, an app's words on it), a kind of person (`RoleNode`: an avatar of the role's initials in its colour,
 * its name, its badge, its line, then how they get in, where they start and what they can do), and a module for the app (`ModuleNode`, its card's head: its
 * number, its name, its line, the people who work in it; `LaneNode`, its card's body under it, which opens once the head has been read, its workflows and its
 * quick actions inside). Nothing is cut short with "…": every word wraps whole, and each card is as tall as its words (theater/film-world.ts sizes them by the
 * same numbers).
 *
 * Read from far: the scenes' words are 20 px or more, so a scene framed whole at the camera's scene floor (theater/canvas.tsx `SCENE_FLOOR`, 0.55) still
 * reads. Every card is the same glass (app/globals.css `.world-glass`): a near-solid layered surface, a light along its top edge, a hairline of light round it
 * and a deep soft shadow; what sits on a card is a thinner pane of the same glass. A card that lands blooms warm inside and cools (`world-land`). The people
 * wear the roles' colours (lib/studio/theater/roles.ts: the same colour, and the same initials, a role has in the chat's head). Each piece reads its phase
 * from the stage store, as ./nodes.tsx's do, and moves only with the canvas's own `world-*` classes (app/globals.css), which reduced motion stills: a piece
 * the reveal does not time is simply there; drawn text is never remounted (a name written again types in again on the same element). Every piece carries
 * `data-key` (its key) and a `data-cinder-perch` with room over it for the character: the poster's top edge, a person's card's top edge, a module's head.
 */
import { memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { manifestRole } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { ROLE_FACTS, introChips, keyWords, roleFacts, roleKind, type FilmBrand, type FilmGets, type FilmPageKind, type RoleFact } from '@/lib/studio/brief/film';
import { CHIP_SAID, HEADINGS, MODULE_HEAD, NOT_YET, ROLE_CARD, appPoster, factWords, techWords } from '@/lib/studio/theater/film-world';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type { IntroData, LaneData, ModuleData, RoleData } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { BrandMark, facesOf, monogramOf } from './brand-mark';
import { DrawBox } from './nodes';
import { Poster, type PosterFact } from './poster';
import { phaseClass, usePhase, useStage } from './store';

/** A role named anywhere (a Brief key, a Spec name, `@owner`) as one name. */
const roleId = (r: string) => manifestRole(r.replace(/^@/, ''));
/** An entrance's delay: only while the piece arrives (a settled piece has no animation to wait for). */
const after = (on: boolean, ms: number): CSSProperties | undefined => (on ? { animationDelay: `${ms}ms` } : undefined);
/**
 * An entrance's delay in a row of them: `ms`, then the film's stagger (`PACE`, as the canvas's CSS variables: `--pace-chip` between chips, `--pace-fact`
 * between a person's rows) times its place in the row.
 */
const staggered = (on: boolean, ms: number, i: number, step: '--pace-chip' | '--pace-fact' = '--pace-chip'): CSSProperties | undefined =>
  (on ? { animationDelay: `calc(${ms}ms + var(${step}) * ${i})` } : undefined);
/** Words that wrap where they must, a word too long for its line broken anywhere: nothing on a film card is cut short (theater/film-world.ts sizes the cards for them). */
const WRAP = '[overflow-wrap:anywhere]';
/** Every film card's ground: the film's glass (app/globals.css `.world-glass`). */
const CARD = 'world-glass';
/** A piece that lands blooms warm inside its glass, then cools (`world-land`). */
const land = (on: boolean) => on && 'world-land';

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
/** What says a brand is another (a look made again with another tagline, mark or icon washes in again). */
const brandSig = (b: FilmBrand | null) => (b ? JSON.stringify([b.tagline, b.icon, b.mark?.viewBox ?? '', b.mark?.shapes.length ?? 0]) : '');

/**
 * The app, the film's first scene: the poster (./poster.tsx), an app’s words on it: "Step 1 of 3 · Your app", its mark (its monogram on the project's accent,
 * the look's own mark once its brand is worn: theater/brand-mark.tsx), its name, the person's idea, what Studio understood, its facts (For · Field · Size), its
 * story (Today, then With <name>). Its look is the canvas's `--app-*` (theater/canvas.tsx), worn from `intro:brand`: the band washes into it in place.
 */
export const IntroNode = memo(function IntroNode({ data, width = 0 }: NodeProps<Node<IntroData, 'intro'>>) {
  const design = useStage((s) => s.design);
  const { intro, narrow } = data, brand = intro.brand;
  const facts: PosterFact[] = introChips(intro).map((c) => ({ i: c.i, icon: CHIP_ICON[c.field], label: CHIP_SAID[c.field], text: c.text }));
  return (
    <Poster
      kind="app" step={HEADINGS.intro.eyebrow} parts={appPoster(intro)} facts={facts} narrow={narrow} width={width}
      look={brand ? { key: brandSig(brand), faces: facesOf(design) } : null}
      mark={(size, worn) => <BrandMark brand={worn ? brand : null} name={intro.name} size={size} />}
    />
  );
});

/* ---------- a kind of person ---------- */

/** A person's rows rise from this long after their card (one `--pace-fact` after another). */
const FACTS_FROM = 420;
const GETS: Record<FilmGets, string> = { self: 'user-plus', invite: 'envelope-simple', created: 'key', none: 'lock-simple-open' };
const FACT_ICON: Record<RoleFact['kind'], string> = { gets: 'key', starts: 'house', works: 'squares-four', can: 'list-checks' };
/** The page a person starts on by its kind. */
const PAGE_ICON: Record<FilmPageKind, string> = { dashboard: 'squares-four', list: 'list-bullets', record: 'file-text', board: 'kanban', calendar: 'calendar-blank', form: 'note-pencil', public: 'globe' };

/**
 * The rows of people's cards as drawn: each card's parts (its head, its line, each of its rows) measured as their words fall, so every card of a row has them
 * at the row's tallest and none has a gap (theater/film-world.ts's estimate of them, `slots`, until they are measured). Kept by row, by card.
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

/**
 * A kind of person (`role:<key>`), the same look as the chat's chip for the role: a card that pops in, a thin edge of the role's colour along its top. Its
 * head: an avatar of the role's initials in that colour, its name (30 px, typing in), its badge ("On the team" or "From outside"; in Technical its key and
 * how they get in beside it). Its line, then three aligned rows, each a small label with its icon over its words, one after another (from 420 ms,
 * `--pace-fact` apart): how they get in (and what their sign-in asks besides), the page they start on (and how many more pages they use), what they can do
 * (at most four things, the rest counted). Every card of a row has its parts at its row's heights (measured as drawn: `drawnRows`, so the cards' rows read
 * across with no jump); a row the others have that this one has not decided says so. A card not come in yet is drawn unseen (no key, no perch), so its row
 * knows its heights before it arrives. Lit while the chat's chip for the role is pointed at.
 */
export const RoleNode = memo(function RoleNode({ data }: NodeProps<Node<RoleData, 'role'>>) {
  const r = data.role, slots = data.slots, C = ROLE_CARD;
  const ph = usePhase(data.key);
  const technical = useStage((s) => s.detail === 'technical');
  const tone = useStage((s) => toneOf(s.roles, r.key));
  // (a role named outside the canvas, the chat's role chips: canvas.tsx `studio:role-focus`)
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
      // (as tall as its parts, each its row's tallest as drawn: the cards of a row are as tall as one another; the box the world gave it, an estimate that
      // errs large, keeps room under it)
      className={cn('s-role flex w-full flex-col overflow-hidden rounded-[22px] transition-[background-color] duration-[var(--dur-base)]', CARD, hidden ? 'invisible' : phaseClass(ph, 'world-pop'), land(enter))}
      style={v ? ({ '--role': v.line, '--role-chip': v.chip, '--role-ink': v.ink } as CSSProperties) : undefined}
    >
      <header className="s-role__head shrink-0" style={{ padding: `${C.headTop}px ${C.pad}px 0`, minHeight: at(0, slots.head) + C.headTop }}>
        <div data-part={0} className="flex items-start" style={{ gap: C.gap }}>
          <span aria-hidden className={cn('s-role__avatar grid shrink-0 place-items-center rounded-full text-[20px] font-bold tracking-[0.01em]', enter && 'world-pop')} style={{ width: C.avatar, height: C.avatar }}>
            {monogramOf(r.label)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className={cn('m-0 font-bold tracking-[-0.015em] text-[var(--text)]', WRAP, (enter || ph === 'change') && 'world-type')} style={{ fontSize: C.label[0], lineHeight: `${C.label[1]}px`, ...after(enter, 120) }}>{r.label}</h3>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5" style={{ marginTop: C.badgeTop }}>
              <span className={cn('s-role__kind inline-flex shrink-0 items-center rounded-full px-3 font-semibold leading-none', r.staff && 's-role__kind--team', enter && 'world-fade')} style={{ height: C.badge, fontSize: C.badgePx, ...after(enter, 280) }}>
                {roleKind(r)}
              </span>
              {technical && <span className={cn('min-w-0 font-mono text-[var(--text-secondary)]', WRAP)} style={{ fontSize: C.keyPx, lineHeight: '24px' }}>{techWords(r)}</span>}
            </div>
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-col" style={{ padding: `0 ${C.pad}px ${C.bodyBottom}px` }}>
        {slots.desc > 0 && (
          <div className={cn(enter && 'world-fade-up')} style={{ paddingTop: C.descTop, minHeight: tall ? tall[1] + C.descTop : slots.desc, ...after(enter, 340) }}>
            <p data-part={1} className={cn('m-0 text-[var(--text-secondary)]', WRAP)} style={{ fontSize: C.desc[0], lineHeight: `${C.desc[1]}px` }}>{r.description}</p>
          </div>
        )}
        {slots.facts.length > 0 && (
          <dl className="m-0 flex flex-col border-t border-[color:var(--line)]" style={{ marginTop: C.factsTop, paddingTop: C.factsTop, gap: C.factGap }}>
            {slots.facts.map(([kind, h], i) => {
              const f = facts.get(kind);
              const icon = kind === 'gets' && r.gets ? GETS[r.gets] : kind === 'starts' && r.landsOnKind ? PAGE_ICON[r.landsOnKind] : FACT_ICON[kind];
              return (
                <div key={kind} className={cn('min-w-0', enter && 'world-fade-up')} style={{ minHeight: at(2 + i, h), ...staggered(enter, FACTS_FROM, i, '--pace-fact') }}>
                  <div data-part={2 + i}>
                    <dt className="flex items-center gap-2 font-semibold text-[var(--text-muted)]" style={{ fontSize: C.factLabel[0], lineHeight: `${C.factLabel[1]}px` }}>
                      <Icon name={icon} className="shrink-0" />{ROLE_FACTS[kind]}
                    </dt>
                    <dd className={cn('m-0', WRAP, f ? 'text-[var(--text)]' : 'text-[var(--text-subtle)]')} style={{ marginTop: C.factTextTop, fontSize: C.factText[0], lineHeight: `${C.factText[1]}px` }}>
                      {f ? factWords(f) : NOT_YET}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </article>
  );
});

/* ---------- a module for the app ---------- */

/**
 * A module's card's head (`module:<key>`): its number, its name typing in (and again when it changes), what it is (fades up at 380 ms), and the people who
 * work in it (pop in from 520 ms, `--pace-chip` apart), every word whole (the head is as tall as they need: theater/film-world.ts `laneHeadH`, by the same widths). While its
 * card's body (`lane:<key>`) is not drawn yet the head is the card, folded: its own hairline strokes on round it; once the body is there it is the card's top.
 * Folded while Studio writes, a heat line scans along its top edge (`world-writing`, app/globals.css: only on a canvas that reads): its workflows are being
 * written. The character's perch.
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
          folded ? cn(CARD, 'world-writing') : 'border border-transparent',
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
            <h3 className={cn('m-0 text-[36px] font-bold leading-[44px] tracking-[-0.02em] text-[var(--text)]', WRAP, (enter || ph === 'change') && 'world-type')} style={after(enter, 120)}>{m.label}</h3>
            {m.summary && <p className={cn('m-0 mt-2 text-[22px] leading-[32px] text-[var(--text-secondary)]', WRAP, enter && 'world-fade-up')} style={after(enter, 380)}>{m.summary}</p>}
          </div>
          {!narrow && people && <div className="ml-8">{people}</div>}
        </div>
        {narrow && people && <div className="mt-5">{people}</div>}
      </header>
      {enter && folded && <DrawBox w={width} h={height} r={24} />}
    </div>
  );
});

/**
 * A module's card's body (`lane:<key>`): the card's ground under its head (`head` tall, drawn by `ModuleNode` over it) and a quieter well under a hairline
 * where its workflows and its quick actions sit. It opens from its head down as it arrives (`world-unfold`), the head read first; grown later (a workflow
 * written into it), its new room is uncovered from the old foot down with a clip (`--film-move`, in and out, as the cards under it move), never by
 * animating its height. A backdrop takes no mark when the pointer is on it (theater/inspect.tsx), as a region does not.
 */
export const LaneNode = memo(function LaneNode({ data }: NodeProps<Node<LaneData, 'lane'>>) {
  const ph = usePhase(data.key);
  const reduced = useStage((s) => s.reduced);
  const el = useRef<HTMLElement>(null), was = useRef(data.h);
  useLayoutEffect(() => {
    const before = was.current, node = el.current;
    was.current = data.h;
    if (!node || reduced || data.h <= before + 1 || ph === 'enter') return;
    node.animate({ clipPath: [`inset(0 0 ${Math.round(data.h - before)}px 0 round 24px)`, 'inset(0 0 0 0 round 24px)'] }, { duration: 640, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new height grows it
  }, [data.h]);
  if (ph === 'hidden') return null;
  return (
    <section
      ref={el} data-key={data.key} aria-label={data.label}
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
