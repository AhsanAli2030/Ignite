'use client';

/**
 * A website's interview film on the canvas (lib/studio/brief/site-film.ts, laid out by lib/studio/theater/site-film-world.ts; 2026-11-26,
 * docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md), drawn in the app film's language (./film-nodes.tsx: the same glass cards, the same
 * entrances, words of 20 px or more, every word whole):
 *   - `SiteIntroNode` (`intro`): the site's poster: its monogram and its step, its name at display size, the person's idea and what Studio understood, its chips
 *     (who it is for, its field, its kind) and the one thing a visitor should do, drawn as the site's main button. When the design made in the background has
 *     landed (`look`), the poster washes into the site's own colours and faces (no replay: a slow cross-fade of its ground, its ink, its button).
 *   - `SitePageNode` (`spage:<page>`): a small browser window: its address in the bar, its title, what it is for, its sections a numbered row each (they
 *     rise one after another as the card lands), the forms on it pinned at its foot.
 *   - `SiteVisitorsNode` (`visitors`): the main button and its goal, then how to reach the organisation, a row each with its icon.
 *   - `SiteFormNode` (`sform:<form>`): a form: its title, what it is for, its fields as chips, where its messages go, the page it is on.
 *   - `SiteFeelNode` (`feel`): how it sounds, how it moves, film, depth or live 3D and what each is for, the look in words; once the design has landed, its
 *     swatches, a type specimen in its faces and where it came from (a saved design and its score, or a new one); while it is being made, a line that says so.
 * Each piece reads its phase from the stage store (./store.ts), carries `data-key` and a `data-cinder-perch` with room over it for the character, and moves
 * only with the canvas's own `world-*` classes (app/globals.css), which reduced motion stills.
 */
import { memo, type CSSProperties, type ReactNode } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { familyOf } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { SITE_IMAGERY, SITE_MOTION, contactRows, lookFrom, sendsTo, siteChips, type SiteFilmLook } from '@/lib/studio/brief/site-film';
import { understood } from '@/lib/studio/brief/film';
import { HERO } from '@/lib/studio/theater/film-world';
import { SITE_BADGE, siteNameSize, type SiteFeelData, type SiteFormData, type SiteIntroData, type SitePageData, type SiteVisitorsData } from '@/lib/studio/theater/site-film-world';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import { cn } from '@/lib/utils';
import { Reveal } from './nodes';
import { phaseClass, usePhase } from './store';

const WRAP = '[overflow-wrap:anywhere]';
const CARD = 'world-glass';
const PANE = 'world-glass world-glass--inset';
const land = (on: boolean) => on && 'world-land';
const after = (on: boolean, ms: number): CSSProperties | undefined => (on ? { animationDelay: `${ms}ms` } : undefined);
const initialOf = (s: string) => (s.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '?').toUpperCase();
/**
 * A pane on the poster once the site's look has landed: the site's own surface and ink (Studio's glass is made for Studio's ground, and its words would
 * read faint on the site's), else none (the film's glass).
 */
const sitePane = (on: boolean): CSSProperties | undefined => (on ? { background: 'color-mix(in oklab, var(--site-surface) 88%, var(--site-canvas))', color: 'var(--site-ink)', borderColor: 'var(--site-rule)', boxShadow: 'none', backdropFilter: 'none' } : undefined);

/** A label over a part of a card: small, quiet, the same everywhere on the film. */
const LABEL = 'm-0 text-[18px] font-semibold uppercase leading-[26px] tracking-[0.08em] text-[var(--text-muted)]';

/**
 * The site's own colours and faces, once its design has landed: CSS variables a card washes into (`--site-*`), its faces' families (loaded once). Before it
 * has, Studio's own (the film's ember for the button).
 */
function lookVars(l: SiteFilmLook | null): CSSProperties | undefined {
  if (!l) return undefined;
  const p = l.palette;
  return {
    ['--site-canvas' as string]: p.canvas, ['--site-surface' as string]: p.surface, ['--site-ink' as string]: p.ink, ['--site-muted' as string]: p.muted,
    ['--site-accent' as string]: p.accent, ['--site-accent-ink' as string]: p.accentInk, ['--site-rule' as string]: p.rule,
    ['--site-heading' as string]: `'${familyOf(l.heading)}', var(--font-sans)`, ['--site-body' as string]: `'${familyOf(l.body)}', var(--font-sans)`,
  };
}
const WASH = 'transition-[background-color,color,border-color,font-family] duration-[1200ms] ease-out';
const radiusOf = (l: SiteFilmLook | null) => (!l ? 999 : l.buttons === 'pill' ? 999 : l.buttons === 'square' ? 6 : Math.max(10, l.radius + 4));

/** The site's main button, in the site's colours once its look has landed (else Studio's ember): the one thing a visitor should do. */
function MainButton({ label, look, enter, at = 0 }: { label: string; look: SiteFilmLook | null; enter: boolean; at?: number }) {
  return (
    <span
      className={cn('inline-flex max-w-full items-center gap-3 px-7 py-4 text-[24px] font-semibold leading-[32px] shadow-[var(--shadow-md)]', WRAP, WASH, enter && 'world-pop')}
      style={{
        borderRadius: radiusOf(look), ...after(enter, at),
        background: look ? 'var(--site-accent)' : 'var(--ember)', color: look ? 'var(--site-accent-ink)' : 'var(--on-ember, #fff)',
        fontFamily: look ? 'var(--site-body)' : undefined,
      }}
    >
      {label}<Icon name="arrow-right" size="lg" className="shrink-0" />
    </span>
  );
}

/* ---------- 1. the site ---------- */

const CHIP_ICON = { audience: 'users', industry: 'buildings', kind: 'globe' } as const;
const CHIP_SAID = { audience: 'For', industry: 'Field', kind: 'Kind' } as const;

export const SiteIntroNode = memo(function SiteIntroNode({ data }: NodeProps<Node<SiteIntroData, 'siteIntro'>>) {
  const ph = usePhase('intro');
  const line = usePhase('intro:line'), action = usePhase('intro:action');
  const { intro: i, look, narrow } = data;
  useSiteFonts([look?.heading, look?.body]);
  if (ph === 'hidden') return null;
  const size = siteNameSize(i.name, narrow), pad = narrow ? HERO.narrowPad : HERO.pad;
  const said = understood(i) && line !== 'hidden';
  const chips = siteChips(i);
  return (
    <div className="relative h-full w-full" style={lookVars(look)}>
      <div aria-hidden className={cn('pointer-events-none absolute -inset-x-6 -top-10 h-3/4 rounded-[64px] blur-3xl', phaseClass(ph, 'world-show'))}
        style={{ background: `radial-gradient(55% 60% at 28% 30%, color-mix(in oklab, ${look ? 'var(--site-accent)' : 'var(--ember)'} 18%, transparent), transparent 72%)` }} />
      <article
        data-key="intro" data-cinder-perch
        className={cn('relative flex w-full flex-col overflow-hidden rounded-[28px]', CARD, WASH, ph === 'enter' ? 'world-rise world-land' : ph === 'leave' && 'world-leave')}
        style={{ padding: pad, ...(look ? { background: 'color-mix(in oklab, var(--site-canvas) 92%, transparent)', color: 'var(--site-ink)' } : {}) }}
      >
        <Reveal k="intro:name" className="world-fade" base="flex items-center gap-4">
          <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-[20px] text-[32px] font-bold', WASH)}
            style={{ width: SITE_BADGE, height: SITE_BADGE, background: look ? 'var(--site-accent)' : 'var(--ember-soft)', color: look ? 'var(--site-accent-ink)' : 'var(--ember-text)', fontFamily: look ? 'var(--site-heading)' : undefined }}>
            {initialOf(i.name)}
          </span>
          <span className="text-[22px] font-semibold leading-[30px]" style={{ color: look ? 'var(--site-muted)' : 'var(--text-muted)' }}>Step 1 · Your site</span>
          {look && <span className={cn('ml-auto rounded-full px-4 py-1.5 text-[18px] font-semibold', PANE)} style={sitePane(true)}>In its own colours</span>}
        </Reveal>
        <Reveal k="intro:name" className="world-type" base="mt-6 w-fit max-w-full">
          <h2 className={cn('m-0 font-bold tracking-[-0.03em]', WRAP, WASH)} style={{ fontSize: size, lineHeight: `${size + 8}px`, color: look ? 'var(--site-ink)' : 'var(--text)', fontFamily: look ? 'var(--site-heading)' : undefined }}>
            {i.name}
          </h2>
        </Reveal>
        {(said || i.idea) && (
          <div className={cn('relative mt-7 min-w-0 overflow-hidden rounded-[20px] world-glass world-glass--said', WASH, line === 'enter' && 'world-fade-up world-land')} style={{ padding: '18px 24px 18px 30px', ...sitePane(!!look) }}>
            <span aria-hidden className="absolute inset-y-0 left-0 w-[6px]" style={{ background: look ? 'var(--site-accent)' : 'var(--ember)' }} />
            <p className="m-0 flex items-center gap-2 text-[20px] font-semibold leading-[28px]" style={{ color: look ? 'var(--site-accent)' : 'var(--ember-text)' }}>
              <Icon name={said ? 'seal-check' : 'chat-circle'} className="shrink-0" />{said ? 'What Studio understood' : 'Your idea'}
            </p>
            <p className={cn('m-0 mt-2 text-[28px] font-medium leading-[40px]', WRAP)} style={{ color: look ? 'var(--site-ink)' : 'var(--text)', ...(look ? { fontFamily: 'var(--site-body)' } : {}) }}>{said ? i.line : i.idea}</p>
            {said && i.idea && <p className={cn('m-0 mt-3 text-[20px] leading-[28px]', WRAP)} style={{ color: look ? 'var(--site-muted)' : 'var(--text-muted)' }}>“{i.idea.length > 160 ? `${i.idea.slice(0, 157).trimEnd()}…` : i.idea}”</p>}
          </div>
        )}
        {chips.length > 0 && (
          <ul className={cn('m-0 mt-7 grid list-none gap-6 pl-0', narrow ? 'grid-cols-1' : '')} style={narrow ? undefined : { gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }}>
            {chips.map((c) => <SiteChip key={c.i} k={`intro:chip:${c.i}`} icon={CHIP_ICON[c.field]} label={CHIP_SAID[c.field]} text={c.text} washed={!!look} />)}
          </ul>
        )}
        {i.action && action !== 'hidden' && (
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <MainButton label={i.action} look={look} enter={action === 'enter'} />
            <span className="text-[20px] leading-[28px]" style={{ color: look ? 'var(--site-muted)' : 'var(--text-muted)' }}>The one thing to do</span>
          </div>
        )}
      </article>
    </div>
  );
});

function SiteChip({ k, icon, label, text, washed }: { k: string; icon: string; label: string; text: string; washed: boolean }) {
  const ph = usePhase(k);
  if (ph === 'hidden') return <li className="flex min-w-0" />;
  return (
    <li className="flex min-w-0">
      <div className={cn('flex w-full min-w-0', ph === 'enter' && 'world-pop')}>
        <span className={cn('flex w-full min-w-0 flex-col rounded-[18px] p-5', PANE, WASH, land(ph === 'enter'))} style={sitePane(washed)}>
          <span className="world-well grid size-11 shrink-0 place-items-center rounded-full" style={{ color: washed ? 'var(--site-accent)' : 'var(--text-secondary)', ...(washed ? { background: 'color-mix(in oklab, var(--site-accent) 12%, transparent)' } : {}) }}><Icon name={icon} size="lg" /></span>
          <span className="mt-3.5 text-[16px] font-semibold uppercase leading-[22px] tracking-[0.08em]" style={{ color: washed ? 'var(--site-muted)' : 'var(--text-muted)' }}>{label}</span>
          <span className={cn('mt-1.5 min-w-0 text-[22px] leading-[30px]', WRAP)} style={{ color: washed ? 'var(--site-ink)' : 'var(--text)' }}>{text}</span>
        </span>
      </div>
    </li>
  );
}

/* ---------- 2. a page ---------- */

export const SitePageNode = memo(function SitePageNode({ data }: NodeProps<Node<SitePageData, 'sitePage'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  const { page: p, n, look } = data, enter = ph === 'enter';
  const shown = p.sections.slice(0, 8), more = p.sections.length - shown.length;
  return (
    <article
      data-key={data.key} data-cinder-perch
      className={cn('relative flex h-full w-full flex-col overflow-hidden rounded-[22px]', CARD, enter ? 'world-rise world-land' : ph === 'change' && 'world-land', ph === 'leave' && 'world-leave')}
      style={lookVars(look)}
    >
      {/* the window's bar: its three dots and its address */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--line)] px-4" style={look ? { background: 'color-mix(in oklab, var(--site-surface) 70%, transparent)' } : undefined}>
        <span aria-hidden className="flex gap-1.5">{[0, 1, 2].map((d) => <span key={d} className="size-2.5 rounded-full bg-[var(--line-strong)]" />)}</span>
        <span className="ml-2 min-w-0 truncate rounded-full bg-[var(--surface-sunken,var(--surface))] px-3 py-0.5 font-mono text-[16px] leading-[24px] text-[var(--text-muted)]">{p.path}</span>
        {p.home && <span className="ml-auto text-[16px] font-semibold text-[var(--ember-text)]">Home</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-6 pb-6 pt-6">
        <p className="m-0 flex items-baseline gap-2">
          <span className="text-[18px] font-semibold text-[var(--text-muted)] tabular-nums">{n}</span>
          <span className={cn('min-w-0 text-[28px] font-bold leading-[34px] text-[var(--text)]', WRAP, WASH)} style={look ? { fontFamily: 'var(--site-heading)' } : undefined}>{p.title}</span>
        </p>
        {p.purpose && <p className={cn('m-0 mt-3 text-[20px] leading-[28px] text-[var(--text-secondary)]', WRAP)}>{p.purpose}</p>}
        {shown.length > 0 && (
          <ol className="m-0 mt-4 flex list-none flex-col gap-3 pl-0">
            {shown.map((s, i) => (
              <li key={`${i}:${s}`} className={cn('flex min-w-0 items-start gap-3 rounded-[12px] px-3 py-1.5', PANE, enter && 'world-fade-up')} style={after(enter, 300 + i * 140)}>
                <span aria-hidden className={cn('mt-[9px] h-[10px] w-[22px] shrink-0 rounded-full', WASH)} style={{ background: look ? 'var(--site-accent)' : 'color-mix(in oklab, var(--ember) 55%, var(--line))' }} />
                <span className={cn('min-w-0 text-[20px] leading-[28px] text-[var(--text)]', WRAP)}>{s}</span>
              </li>
            ))}
            {more > 0 && <li className="text-[18px] leading-[26px] text-[var(--text-muted)]">+{more} more</li>}
          </ol>
        )}
        {p.forms.length > 0 && (
          <ul className="m-0 mt-auto flex list-none flex-col gap-2 pl-0 pt-4">
            {p.forms.map((f) => (
              <li key={f} className={cn('flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-[18px] font-semibold leading-[26px]', PANE, enter && 'world-pop')} style={after(enter, 300 + shown.length * 140)}>
                <Icon name="note-pencil" className="shrink-0 text-[var(--ember-text)]" /><span className={cn('min-w-0', WRAP)}>Form: {f}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
});

/* ---------- 3. what visitors do ---------- */

const CONTACT_ICON = { phone: 'phone', email: 'envelope-simple', address: 'map-pin', hours: 'clock', socials: 'share-network' } as const;

export const SiteVisitorsNode = memo(function SiteVisitorsNode({ data }: NodeProps<Node<SiteVisitorsData, 'siteVisitors'>>) {
  const ph = usePhase('visitors');
  if (ph === 'hidden') return null;
  const v = data.visitors, enter = ph === 'enter', rows = contactRows(v.contact);
  return (
    <article data-key="visitors" data-cinder-perch className={cn('relative flex h-full w-full flex-col overflow-hidden rounded-[26px] p-10', CARD, enter ? 'world-rise world-land' : ph === 'change' && 'world-land')}>
      <p className={LABEL}>The one thing to do</p>
      {v.action && (
        <div className="mt-4">
          <MainButton label={v.action} look={null} enter={enter} at={200} />
          {v.goal && <p className={cn('m-0 mt-4 text-[22px] leading-[32px] text-[var(--text-secondary)]', WRAP)}>{v.goal}</p>}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <p className={cn(LABEL, 'mt-7')}>How to reach you</p>
          <ul className="m-0 mt-3 flex list-none flex-col gap-3 pl-0">
            {rows.map((r, i) => (
              <li key={r.kind} className={cn('flex min-w-0 items-start gap-4', enter && 'world-fade-up')} style={after(enter, 400 + i * 140)}>
                <span className="world-well grid size-10 shrink-0 place-items-center rounded-full text-[var(--text-secondary)]"><Icon name={CONTACT_ICON[r.kind]} /></span>
                <span className={cn('min-w-0 pt-1 text-[22px] leading-[32px] text-[var(--text)]', WRAP)}>{r.text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
});

export const SiteFormNode = memo(function SiteFormNode({ data }: NodeProps<Node<SiteFormData, 'siteForm'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  const f = data.form, enter = ph === 'enter';
  return (
    <article data-key={data.key} data-cinder-perch className={cn('relative flex h-full w-full flex-col overflow-hidden rounded-[22px] p-8', CARD, enter ? 'world-rise world-land' : ph === 'change' && 'world-land')}>
      <p className="m-0 flex items-center gap-3">
        <span className="world-well grid size-10 shrink-0 place-items-center rounded-full text-[var(--ember-text)]"><Icon name="note-pencil" /></span>
        <span className={cn('min-w-0 text-[26px] font-bold leading-[34px] text-[var(--text)]', WRAP)}>{f.title}</span>
      </p>
      {f.purpose && <p className={cn('m-0 mt-2 text-[20px] leading-[28px] text-[var(--text-secondary)]', WRAP)}>{f.purpose}</p>}
      {f.fields.length > 0 && (
        <ul className="m-0 mt-4 flex list-none flex-wrap gap-2 pl-0">
          {f.fields.map((x, i) => <li key={`${i}:${x}`} className={cn('rounded-full px-4 py-1.5 text-[20px] leading-[28px] text-[var(--text)]', PANE, enter && 'world-pop')} style={after(enter, 250 + i * 90)}>{x}</li>)}
        </ul>
      )}
      <p className={cn('m-0 mt-4 flex items-start gap-2 text-[20px] leading-[28px] text-[var(--text-secondary)]', WRAP)}><Icon name="envelope-simple" className="mt-1 shrink-0" />{sendsTo(f)}</p>
      {f.where && <p className="m-0 mt-2 text-[20px] leading-[28px] text-[var(--text-muted)]">On the {f.where} page</p>}
    </article>
  );
});

/* ---------- 4. how it feels ---------- */

const PART_ICON = { cinematic: 'play-circle', depth: 'image-square', webgl: 'cube' } as const;

function Part({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <section className={cn('min-w-0', className)}><p className={LABEL}>{label}</p><div className="mt-2">{children}</div></section>;
}

export const SiteFeelNode = memo(function SiteFeelNode({ data }: NodeProps<Node<SiteFeelData, 'siteFeel'>>) {
  const ph = usePhase('feel'), looked = usePhase('feel:look');
  const f = data.feel, l = f.look;
  useSiteFonts([l?.heading, l?.body]);
  if (ph === 'hidden') return null;
  const enter = ph === 'enter', [motion, moves] = SITE_MOTION[f.motion];
  return (
    <article data-key="feel" data-cinder-perch className={cn('relative flex h-full w-full flex-col gap-6 overflow-hidden rounded-[26px] p-10', CARD, enter ? 'world-rise world-land' : ph === 'change' && 'world-land')}>
      {f.voice && <Part label="How it sounds"><p className={cn('m-0 text-[24px] leading-[34px] text-[var(--text)]', WRAP)}>{f.voice}</p></Part>}
      <Part label="How it moves"><p className={cn('m-0 text-[24px] leading-[34px] text-[var(--text)]', WRAP)}><span className="font-semibold">{motion}</span> · {moves}</p></Part>
      {f.kit.length > 0 ? (
        <Part label={f.decided ? 'Made with' : 'Studio suggests'}>
          <ul className="m-0 flex list-none flex-col gap-3 pl-0">
            {f.kit.map((k, i) => (
              <li key={k.part} className={cn('flex min-w-0 items-start gap-4 rounded-[16px] p-3', PANE, enter && 'world-pop')} style={after(enter, 300 + i * 160)}>
                <span className="world-well grid size-11 shrink-0 place-items-center rounded-full text-[var(--ember-text)]"><Icon name={PART_ICON[k.part]} size="lg" /></span>
                <span className="min-w-0"><span className="block text-[22px] font-semibold leading-[30px] text-[var(--text)]">{k.label}</span><span className={cn('block text-[20px] leading-[28px] text-[var(--text-secondary)]', WRAP)}>{k.does}</span></span>
              </li>
            ))}
          </ul>
        </Part>
      ) : f.plain ? <Part label="Made with"><p className="m-0 text-[22px] leading-[32px] text-[var(--text)]">A plain, fast site: no film, depth or 3D</p></Part> : null}
      {f.direction && (
        <Part label={f.fromPerson ? 'The look, in your words' : 'The look'}>
          <p className={cn('m-0 text-[22px] leading-[32px] text-[var(--text)]', WRAP)}>{f.direction.startsWith('Studio designs') ? 'An original look, designed for this site' : f.direction}</p>
          {f.imagery && <p className="m-0 mt-1 text-[20px] leading-[28px] text-[var(--text-muted)]">{SITE_IMAGERY[f.imagery] ?? f.imagery}</p>}
        </Part>
      )}
      {l ? (
        looked !== 'hidden' && (
          <section className={cn('min-w-0 rounded-[20px] p-6', PANE, looked === 'enter' && 'world-fade-up world-land')} style={lookVars(l)}>
            <p className={LABEL}>The design</p>
            <ul className="m-0 mt-3 flex list-none gap-3 pl-0" aria-label="Its colours">
              {(['canvas', 'surface', 'ink', 'accent', 'muted'] as const).map((k, i) => (
                <li key={k} className={cn('h-20 flex-1 rounded-[14px] ring-1 ring-[var(--line)]', looked === 'enter' && 'world-pop')} style={{ background: l.palette[k], ...after(looked === 'enter', 200 + i * 120) }} />
              ))}
            </ul>
            <div className="mt-4 flex min-w-0 items-end gap-5">
              <span className="text-[72px] font-bold leading-[80px]" style={{ fontFamily: 'var(--site-heading)', color: 'var(--text)' }}>Aa</span>
              <span className="min-w-0 pb-2">
                <span className="block text-[22px] font-semibold leading-[30px] text-[var(--text)]" style={{ fontFamily: 'var(--site-heading)' }}>{familyOf(l.heading)}</span>
                <span className="block text-[20px] leading-[28px] text-[var(--text-secondary)]" style={{ fontFamily: 'var(--site-body)' }}>{familyOf(l.body)} for the words</span>
              </span>
            </div>
            <p className={cn('m-0 mt-4 flex items-start gap-2 text-[20px] leading-[28px] text-[var(--text-secondary)]', WRAP)}><Icon name={l.source === 'saved' ? 'check' : 'palette'} className="mt-1 shrink-0" />{lookFrom(l)}</p>
          </section>
        )
      ) : f.designing ? (
        <p className="m-0 flex items-center gap-3 text-[22px] leading-[32px] text-[var(--text-secondary)]"><span className="k-spinner k-spinner--heat" aria-hidden />Studio is designing the look</p>
      ) : null}
    </article>
  );
});

export const siteFilmNodeTypes = { siteIntro: SiteIntroNode, sitePage: SitePageNode, siteVisitors: SiteVisitorsNode, siteForm: SiteFormNode, siteFeel: SiteFeelNode };
