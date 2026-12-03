'use client';

/**
 * A page of the site map on the Pages Studio's board (views/pages-studio.tsx): a small browser window. Its bar says what it is (its title and address) and
 * where it is (a pill: Planned, Mapping, Writing, Checking, Fixing, Ready, Live); its 16:10 screen shows the best there is of the page; under it, what the
 * page is (its kind, the model it shows, who it is for) and a line of what it holds. The screen changes with the page, each change crossfading:
 *   - planned (or drafted): its kind as a wireframe and its one line;
 *   - mapped: its sections, drawn in one by one (what each shows, its buttons);
 *   - written: the writer's draft in the app's own colours and type, filling in (a replay has no drafts: its sections, pulsing);
 *   - checked: a scan passing over it; fixed: an amber edge and how many problems;
 *   - ready: the page as written at once (its sketch; a page with too little drawn of it, a recipe's, its kind in the app's colours under a light that
 *     says its picture is being taken), then its picture from the running app, faded in the moment it has arrived. Never the site map's grey wireframe. The area's header and footer is a
 * card too, drawn as the frame its pages share. Props only: the board says everything (its tile), the card draws it.
 */
import { memo, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { DesignTokens, PageMapSection, Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { roleVars, toneOf, type RoleBook } from '@/lib/studio/theater/roles';
import { KindWire, Shot } from './page-card-parts';
import { KIND, human } from './pages';
import { PageSketch, sketchVars } from './sketch';
import { SiteLiveCard, siteLiveWanted } from './site-live-card';
import { SitePageLive } from './site-page-live';
import './page-card.css';

/** Where a page is, as its card says it. `drafted`: in the planner's site map as it is written (not landed yet). */
export type CardPhase = 'drafted' | 'planned' | 'mapping' | 'mapped' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed' | 'stopped';

/** A section of a website's page as its row on the card: what it is ("Opening"), its heading, and where it is. */
/** `code`: the last lines of its file while its writer types it; `readyAt`: when it was written (ms since Approve). */
export type CardPart = { id: string; title: string; heading: string; state: 'planned' | 'queued' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed'; code?: string; readyAt?: number };

/** A page as the board has it at the film's clock: what its card draws. */
export type PageCardTile = {
  /** The page's id; an area's header and footer is `area:<surface>`. */
  id: string;
  /** What the crew stands on (`page:<id>`, `area:<surface>`), and the canvas's key for it. */
  key: string;
  title: string; path: string; kind: string;
  /** The model it shows (`Appointment`), and its one line from the plan. */
  entity: string | null; about: string;
  /** The roles it is for (their names in the Spec), and who that is in words. */
  roles: string[]; who: string;
  phase: CardPhase;
  /** Its pill's word ("Ready") and what follows it where there is room ("from the plan"); its words for a reader ("Today, Writing · Writer 1"); `data-state`. */
  pill: string; more: string | null; aria: string; state: string;
  /** How far it is written (0 to 1), or null while that is not known (a line that runs). Only while it is at work. */
  progress: number | null;
  /** Who made it, or is making it (`w3`, `recipe`, `fixer:1`, the fix model's word), how many problems a fixer mends. */
  by: string | null; errors: number;
  /** Its sections once mapped, and how many actions they offer. */
  sections: readonly PageMapSection[]; actions: number;
  /** What is drawn of it: the writer's draft while it is written (`drafting`), else what was written; null before it is written. */
  sketch: readonly Sketch[] | null; drafting: boolean;
  /** Its picture from the running app, once taken (the card shows it once the board says so: `picture`). */
  shot: string | null;
  /**
   * Written straight from the plan (no writer: what is drawn of it is all but empty), and one of the plan's routine pages (its inbox, its settings, a
   * console's plain lists, records and forms: built from the plan, whoever wrote it); the area's header and footer.
   */
  recipe: boolean; fromPlan: boolean; chrome: boolean;
  /** The area it is in, as the board names it ("Public site", "Front desk console"): what tells apart two pages of one name, or two areas' headers and footers. */
  area?: string;
  /** The line under the card, where the board has its own words for it (a website's: "3 of 8 sections"); else the card's. */
  foot?: string | null;
  /** A website's page while it is made: a row per section and where it is (the screen shows these until its picture comes). */
  parts?: readonly CardPart[];
  /** What changes its drawing (the card is drawn again only then). */
  sig: string;
};

/** A page's kind as an icon (Kiln's sprite); the area's header and footer is `layout`. */
export const KIND_ICON: Record<string, string> = {
  home: 'house', list: 'rows', record: 'identification-card', dashboard: 'squares-four', form: 'note-pencil', auth: 'key', content: 'file-text', inbox: 'bell',
  messages: 'chat-circle', settings: 'gear-six', layout: 'app-window',
};

/** Who is on a page, in words (Technical says it under the card): "Writer 3", "From the plan", "Fixer". */
export function laneWords(by: string | null): string | null {
  if (!by) return null;
  if (by === 'recipe') return 'From the plan';
  if (by === 'fallback') return 'Simplified';
  if (/^w\d+$/.test(by)) return `Writer ${by.slice(1)}`;
  if (/^r\d+$/.test(by)) return 'Fresh writer';
  if (/^fixer/.test(by) || /^[A-Z]/.test(by)) return 'Fixer';
  return by;
}

/** Enough of a sketch to draw: a recipe's is all but empty (its header), a page written from nothing has a few parts. */
const drawable = (s: readonly Sketch[] | null): s is readonly Sketch[] => !!s && (s.length > 1 || !!s[0]?.c?.length);

/** What the screen shows. `pending`: a ready page with too little drawn of it, waiting for its picture. */
type View = 'wire' | 'sections' | 'parts' | 'sketch' | 'shot' | 'chrome' | 'pending';

function viewOf(x: PageCardTile, picture: string | null): View {
  if (picture) return 'shot';
  // a website's page (or its header and footer) while it is made: its sections, each where it is; a page that is ready with no picture of it keeps them,
  // all done (a build with no checks takes none)
  if (x.parts?.length && x.phase !== 'drafted' && x.phase !== 'planned' && !(x.chrome && x.phase === 'ready')) return 'parts';
  if (x.chrome) return 'chrome';
  // (ready: what was written, else the page as built waiting for its picture; never what the site map drew of it)
  if (x.phase === 'ready') return drawable(x.sketch) ? 'sketch' : 'pending';
  if (x.phase === 'drafted') return 'wire';
  // (its writer's draft as it fills in, once there is enough of it to draw over its sections; what was written once it is checked, ready, fixed, stopped)
  if (!x.recipe && drawable(x.sketch) && (x.drafting || (x.phase !== 'writing' && x.phase !== 'planned' && x.phase !== 'mapping' && x.phase !== 'mapped'))) return 'sketch';
  return x.sections.length ? 'sections' : 'wire';
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** A model's name as a person reads it: "OwnerProfile" → "Owner Profile". */
const modelWords = (m: string) => m.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

/** The line under a card: what it holds, else where it comes from (or, a moment after a press, why it can't be shown). */
function footWords(x: PageCardTile): string {
  if (x.foot) return x.foot;
  if (x.chrome) return 'Shared by every page here';
  if (x.phase === 'fixing') return x.errors ? `${plural(x.errors, 'problem')} to fix` : 'Being fixed';
  if (x.phase === 'failed') return 'Needs work · see the conversation';
  if (x.sections.length) return `${plural(x.sections.length, 'section')}${x.actions ? ` · ${plural(x.actions, 'action')}` : ''}`;
  if (x.recipe || x.fromPlan) return 'Built from the plan';
  return x.about ? 'From its one line' : 'Planned';
}

/* ---------- the screen ---------- */

/** A page not mapped yet: its kind, drawn as a page (a bar along its top, then its rows, fields or blocks), and its one line. */
function Wire({ x }: { x: PageCardTile }) {
  return (
    <div className="s-pc-wire">
      <span className="s-pc-wire__nav" aria-hidden="true"><i /><i /><i /><i /></span>
      <div className="s-pc-wire__page" aria-hidden="true"><KindWire kind={x.kind} /></div>
      {x.about && <p className="s-pc-wire__about">{x.about}</p>}
    </div>
  );
}

/** What a section shows, in a few words: "Appointment · 5 fields". */
function sectionWords(s: PageMapSection): string {
  const n = s.shows?.fields?.length ?? 0;
  return [s.shows?.entity ? modelWords(s.shows.entity) : '', n ? plural(n, 'field') : ''].filter(Boolean).join(' · ');
}

/**
 * A mapped section in two lines (the canvas draws it larger: ./page-card-parts.tsx `SectionWire`): its title and its buttons in the app's colour, then
 * what it shows ("Appointment · 5 fields") and what it holds drawn small after it (a table's columns, a form's fields, a record's facts); a section that
 * shows no records says what it is for.
 */
function SectionRow({ s, kind, accent, k }: { s: PageMapSection; kind: string; accent?: string; k: number }) {
  const n = s.shows?.fields?.length ?? 0;
  const shape = !s.shows ? 'text' : kind === 'form' ? 'form' : kind === 'list' || n > 3 ? 'table' : 'facts';
  const words = sectionWords(s);
  return (
    <div className="s-pc-sec" data-shape={shape} style={{ '--k': k } as CSSProperties}>
      <span className="s-pc-sec__head">
        <b>{s.title}</b>
        {!!s.actions?.length && <span className="s-pc-sec__acts" aria-hidden="true">{s.actions.slice(0, 3).map((a, j) => <i key={`${a}:${j}`} style={accent ? { background: accent } : undefined} />)}</span>}
      </span>
      <span className="s-pc-sec__body">
        <small>{words || s.intent}</small>
        {words && (
          <span className="s-pc-sec__wire" aria-hidden="true">
            {shape === 'form' ? [0, 1].map((r) => <span key={r} className="s-pc-sec__field"><i data-strong="" /><em /></span>)
              : Array.from({ length: Math.max(2, Math.min(4, n)) }, (_, c) => <i key={c} data-strong={shape === 'facts' && c % 2 === 0 ? '' : undefined} />)}
          </span>
        )}
      </span>
    </div>
  );
}

/** At most this many sections are drawn (the rest are counted). */
const SECTIONS_SHOWN = 3;
/** A mapped page: its sections one under another, each drawn in after the one before. */
function Sections({ x, accent }: { x: PageCardTile; accent?: string }) {
  const more = x.sections.length - SECTIONS_SHOWN;
  return (
    <div className="s-pc-secs">
      {x.sections.slice(0, SECTIONS_SHOWN).map((s, k) => <SectionRow key={s.id ?? k} s={s} kind={x.kind} accent={accent} k={k} />)}
      {more > 0 && <span className="s-pc-secs__more" style={{ '--k': SECTIONS_SHOWN } as CSSProperties}>+{more} more</span>}
    </div>
  );
}

/** At most this many rows (a long page: its first rows that are done folded into one, its last that are not begun into "+n more"). */
const PARTS_SHOWN = 6;
const PART_WORD: Record<CardPart['state'], string> = { planned: 'Planned', queued: 'Queued', writing: 'Writing', checking: 'Checking', fixing: 'Fixing', ready: 'Done', failed: 'Needs work' };

/** Which rows a long page shows: from the first that is not done (one done row kept before it, the rest counted), as many as fit, the rest counted after. */
function partsWindow(parts: readonly CardPart[]): { done: number; rows: readonly CardPart[]; more: number } {
  if (parts.length <= PARTS_SHOWN) return { done: 0, rows: parts, more: 0 };
  const first = parts.findIndex((p) => p.state !== 'ready');
  const from = first <= 1 ? 0 : Math.min(first - 1, parts.length - (PARTS_SHOWN - 1));
  const room = PARTS_SHOWN - (from > 0 ? 1 : 0);
  const rows = parts.slice(from, from + room);
  return { done: from, rows, more: parts.length - from - rows.length };
}

/**
 * A website's page while it is made: a row per section, each saying where it is in a word as well as its mark (planned: a hollow ring; queued: a dashed
 * one; writing: lit, a sheen along its row; checking: breathing; fixing: amber; done: a tick that pops once), so a glance says how far the page is.
 */
function Parts({ x }: { x: PageCardTile }) {
  const { done, rows, more } = partsWindow(x.parts ?? []);
  return (
    <ol className="s-pc-parts" aria-label={`${x.title}: its sections`}>
      {done > 0 && <li className="s-pc-part" data-state="ready" data-fold=""><i aria-hidden="true" /><b>{done} done</b></li>}
      {rows.map((p) => (
        <li key={p.id} className="s-pc-part" data-state={p.state}>
          <i key={p.state === 'ready' ? 'tick' : 'mark'} aria-hidden="true" />
          <b>{p.title}</b>
          {p.heading && <small>{p.heading}</small>}
          <em>{PART_WORD[p.state]}</em>
        </li>
      ))}
      {more > 0 && <li className="s-pc-part" data-state="planned" data-fold=""><i aria-hidden="true" /><b>+{more} more</b></li>}
    </ol>
  );
}

/**
 * The area's header and footer: what every page of it shares, in the app's colours once it has them (theater/sketch.tsx `sketchVars`): a header with its
 * brand, its menu and a button, and a footer, round the place where each page goes. (Drawn as a header whatever shape the build gives it: a side menu, a
 * rail, tabs. The plan does not say.)
 */
function Chrome({ design }: { design: DesignTokens | null }) {
  return (
    <div className="s-pc-chrome" aria-hidden="true" style={sketchVars(design)}>
      <span className="s-pc-chrome__bar"><b /><i /><i /><i /><em /></span>
      <span className="s-pc-chrome__page">Every page of this area</span>
      <span className="s-pc-chrome__foot"><i /><i /><i /></span>
    </div>
  );
}

/**
 * A ready page with too little drawn of it (a recipe's sketch is all but its header): its kind as a page of the app, in the app's colours (its bar, its
 * button), not the site map's grey; while its picture is being taken (`snapping`), a light passes over it and it says so.
 */
function Pending({ x, design, snapping }: { x: PageCardTile; design: DesignTokens | null; snapping: boolean }) {
  return (
    <div className="s-pc-wait" style={sketchVars(design)} data-snapping={snapping || undefined}>
      <span className="s-pc-wait__bar" aria-hidden="true"><b /><i /><i /><i /><em /></span>
      <div className="s-pc-wait__page" aria-hidden="true"><KindWire kind={x.kind} /></div>
      {snapping && <span className="s-pc-wait__words">Taking its picture…</span>}
    </div>
  );
}

type Snap = { view: View; x: PageCardTile; picture: string | null; design: DesignTokens | null; snapping: boolean };

/** What the screen shows of a page, in one view; the picture over what was drawn of it (else its sections, else its kind), faded in once it has arrived. */
function Screen({ s, loaded, onLoaded }: { s: Snap; loaded: boolean; onLoaded: (src: string) => void }) {
  const { view, x, picture, design, snapping } = s;
  const accent = design?.colors.primary;
  if (view === 'chrome') return <Chrome design={design} />;
  if (view === 'wire') return <Wire x={x} />;
  if (view === 'sections') return <Sections x={x} accent={accent} />;
  if (view === 'parts') return <Parts x={x} />;
  if (view === 'sketch' && x.sketch) return <PageSketch sketch={x.sketch as Sketch[]} design={design} />;
  if (view === 'pending') return <Pending x={x} design={design} snapping={snapping} />;
  const ready = x.phase === 'ready';
  const drawn: ReactNode = (!x.recipe || ready) && drawable(x.sketch) ? <PageSketch sketch={x.sketch as Sketch[]} design={design} />
    : ready ? <Pending x={x} design={design} snapping={false} />
    : x.sections.length ? <Sections x={x} accent={accent} /> : <Wire x={x} />;
  if (!picture) return drawn;
  return (
    <div className="s-pc-shot" data-loaded={loaded || undefined}>
      <div className="s-pc-shot__under">{drawn}</div>
      <Shot src={picture} alt="" className="s-pc-shot__img" lazy onLoad={() => onLoaded(picture)}>{null}</Shot>
    </div>
  );
}

/** How long a change of the screen crossfades (ms). */
const FADE_MS = 460;

/**
 * The screen's views as they change: the one shown now, and the one it replaces while the new one fades in over it (none under reduced motion). The view
 * shown now is kept as it is drawn (its tile, its picture), so the one that leaves is the one that was there.
 */
function useViews(now: Snap, reduced: boolean): { cur: Snap; prev: Snap | null } {
  const [cur, setCur] = useState(now);
  const [prev, setPrev] = useState<Snap | null>(null);
  if (cur.view !== now.view) { setPrev(reduced ? null : cur); setCur(now); }
  else if (cur.x !== now.x || cur.picture !== now.picture || cur.design !== now.design || cur.snapping !== now.snapping) setCur(now);
  useEffect(() => {
    if (!prev) return;
    const id = window.setTimeout(() => setPrev(null), FADE_MS + 40);
    return () => clearTimeout(id);
  }, [prev]);
  return { cur: cur.view === now.view ? now : cur, prev };
}

/* ---------- a website's wide card: its sections as a rail ---------- */

const RAIL_WORK = new Set<CardPart['state']>(['writing', 'checking', 'fixing']);
const RAIL_VERB: Partial<Record<CardPart['state'], string>> = { writing: 'Writing', checking: 'Finishing', fixing: 'Fixing' };

/** What a wide card says under its page: how far the page is and the section at work ("4 of 8 sections · Writing Gallery"), else how many are written. */
function railWords(x: PageCardTile): string {
  const parts = x.parts ?? [];
  if (!parts.length || x.phase === 'failed' || x.phase === 'stopped') return footWords(x);
  const done = parts.filter((p) => p.state === 'ready').length;
  const at = parts.find((p) => RAIL_WORK.has(p.state));
  const n = `${done} of ${plural(parts.length, 'section')}`;
  return at ? `${n} · ${RAIL_VERB[at.state]} ${at.title}` : n;
}

/**
 * A wide card's sections as a rail: a segment per section, in its order on the page, each in its state's colour (planned: a track; queued: dashed; at work: its
 * heat running along it; done: filled, with a small overshoot as it lands). Its words say the same (never colour alone).
 */
function Rail({ x }: { x: PageCardTile }) {
  const parts = x.parts ?? [];
  if (!parts.length) return null;
  return (
    <span className="s-pc-rail" aria-hidden="true">
      {parts.map((p) => <i key={p.id} data-state={p.state} {...tip(`${p.title} · ${PART_WORD[p.state]}`)} />)}
    </span>
  );
}

/* ---------- the card ---------- */

export type PageCardProps = {
  tile: PageCardTile;
  /** The app's look (its colours and type) the sketches are drawn in; null before there is one. */
  design: DesignTokens | null;
  /** Its picture, once the board shows it (ready, and come Live on the board: one card after another): else null. */
  picture: string | null;
  /** Its place in the arrival's order (each card pops in a moment after the one before). */
  i: number;
  live: boolean; showing: boolean; pinned: boolean;
  /** Why it can't be shown, a moment after a press. */
  why: string | null;
  /** The running app's pictures are being taken now: a ready card still waiting for its own says so. */
  snapping?: boolean;
  /** Technical: who is on it, under it. */
  tech: boolean;
  book: RoleBook;
  /** Named in the thread a moment ago: ringed while it comes into view. */
  flash: boolean;
  reduced: boolean;
  onPress: (tile: PageCardTile, live: boolean) => void;
  /**
   * A website's running site (its address), while it answers: the card shows the real thing (its sections as they are typed, then live, then the page
   * live: ./site-live-card.tsx) instead of drawings and pictures. Null: the card draws as before.
   */
  liveBase?: string | null;
  /**
   * A website's wall of pages (views/site-stage.tsx): a large card, a press on a live one expanding it in place. Its bar is roomier, its screen 16:10 as a
   * desktop is, and under it a rail of its sections in place of the chips (a website's page has no model or roles to say).
   */
  wide?: boolean;
  /** A replay: the page is the finished site's, its sections not written yet at the replay's moment covered (./site-page-live.tsx). */
  replay?: boolean;
};

/** A role as a dot in its colour (grey for a role the project does not know). */
function RoleDot({ role, book }: { role: string; book: RoleBook }) {
  const tone = toneOf(book, role);
  return <i className="s-pc-dot" style={tone ? ({ '--c': roleVars(tone).line } as CSSProperties) : undefined} />;
}
/** A role as its initial in its colours (the people's avatars, small): what a narrow card shows in place of the names, never a bare dot. */
function RoleInitial({ role, book }: { role: string; book: RoleBook }) {
  const tone = toneOf(book, role), v = tone ? roleVars(tone) : null;
  const name = tone?.label ?? human(role.replace(/^@/, '').toLowerCase());
  return <i className="s-pc-ini" style={v ? ({ '--c': v.chip, '--ci': v.ink, '--cl': v.line } as CSSProperties) : undefined}>{(name.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '?').toUpperCase()}</i>;
}

/** A page on the board: a small browser window of it. A press on a live one shows it in the live window (again: the window follows the build). */
export const PageCard = memo(function PageCard({ tile: x, design, picture, i, live, showing, pinned, why, snapping = false, tech, book, flash, reduced, onPress, liveBase = null, wide = false, replay = false }: PageCardProps) {
  const { cur, prev } = useViews({ view: viewOf(x, picture), x, picture, design, snapping }, reduced);
  // a website's page while it is made and its site runs: the real thing (else drawn as before)
  // (a wide card shows its page from the moment the site answers: every page has its placeholder route from the start, so it is there to watch fill in)
  const siteView = siteLiveWanted(x, liveBase) || (wide && !!liveBase && !x.chrome && x.phase !== 'drafted');
  const [loaded, setLoaded] = useState<string | null>(null);
  const busy = x.phase === 'writing' || x.phase === 'checking' || x.phase === 'fixing';
  // what moves over the screen while it is at work: a sheen while it is written or fixed, a scan while it is checked, a sweep while it is mapped
  // (a website's rows carry their own sheen: the screen's would run over them all)
  const fx = reduced || siteView ? null : x.phase === 'checking' ? 'scan' : (x.phase === 'writing' || x.phase === 'fixing') && cur.view !== 'parts' ? 'sheen' : x.phase === 'mapping' && cur.view !== 'parts' ? 'sweep' : null;
  // (a wide card has no window beside it to be on: live is all it says)
  const pillPhase = live ? (showing && !wide ? 'showing' : 'live') : x.phase;
  const pill = live ? (showing && !wide ? 'On screen' : 'Live') : x.pill;
  const more = live ? null : x.more;
  // (Technical: who wrote it, or is at work on it; a page made straight from the plan says so already)
  const lane = tech && !x.chrome && !x.recipe ? laneWords(x.by) : null;
  const kind = x.chrome ? 'Layout' : KIND[x.kind] ?? x.kind;
  return (
    <article
      className="s-pc" data-key={x.key} data-crew-anchor={x.key} data-phase={x.phase} data-state={x.state} data-live={live || undefined} data-showing={showing || undefined}
      data-pinned={(pinned && !wide) || undefined} data-wide={wide || undefined} data-chrome={x.chrome || undefined} data-recipe={x.recipe || undefined} data-why={why ? '' : undefined} data-flash={flash || undefined}
      data-view={cur.view} data-pictured={(cur.view === 'shot' && loaded === picture) || undefined} data-site-live={(siteView && !!liveBase && !x.chrome) || undefined}
      role="button" tabIndex={0} aria-label={live ? `${x.aria}, live${wide ? ', press to expand' : showing ? ', on screen' : ''}` : x.aria} aria-pressed={live && !wide ? pinned : undefined}
      onClick={() => onPress(x, live)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPress(x, live); } }}
      style={{ '--i': Math.min(i, 14) } as CSSProperties}
      {...tip(live ? (wide ? null : pinned ? 'Shown in the window · press to follow the build again' : 'Show this page in the window') : null)}
    >
      <span className="s-pc__glow" aria-hidden="true" />
      {/* its bar: the window's dots, its title (as a tab says it) and where it is; under the title, its address (cut at its start where it is long: the end of
          an address is what tells the pages of an area apart) */}
      <header className="s-pc__bar">
        <span className="s-pc__dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="s-pc__title">{x.title}</span>
        <span className="s-pc__end">
          {pinned && !wide && <span className="s-pc__pin" aria-hidden="true"><Icon name="push-pin" size="sm" className="s-pc__pin-i" /></span>}
          <span key={`${pillPhase}:${pill}`} className="s-pc-pill" data-phase={pillPhase} aria-hidden="true">
            <i />{pill}{more && <span className="s-pc-pill__more">&nbsp;· {more}</span>}
          </span>
        </span>
        <span className="s-pc__path"><bdi dir="ltr">{x.path || '/'}</bdi></span>
      </header>
      <div className="s-pc__screen" data-fx={fx ?? undefined}>
        {/* (each view keyed by what it is: the one leaving keeps what it drew while the new one fades in over it) */}
        {siteView ? (
          <div className="s-pc__view">
            {/* a page while its site runs: the page itself, its sections in work as code in their place; the header and footer, and a page before its
                site runs, as the live card draws them */}
            {liveBase && !x.chrome
              ? <SitePageLive x={x} base={liveBase} accent={design?.colors.primary} replay={replay} reduced={reduced} under={<Screen s={cur} loaded={loaded === cur.picture} onLoaded={setLoaded} />} />
              : <SiteLiveCard x={x} base={liveBase} accent={design?.colors.primary} under={<Screen s={cur} loaded={loaded === cur.picture} onLoaded={setLoaded} />} />}
          </div>
        ) : (
          <>
            {prev && <div key={prev.view} className="s-pc__view" data-leaving="" aria-hidden="true"><Screen s={prev} loaded={loaded === prev.picture} onLoaded={setLoaded} /></div>}
            <div key={cur.view} className="s-pc__view" data-entering={prev ? '' : undefined}>
              <Screen s={cur} loaded={loaded === cur.picture} onLoaded={setLoaded} />
            </div>
          </>
        )}
        {fx && <span className="s-pc__fx" aria-hidden="true" />}
        {live && (wide
          ? <span className="s-pc__open" aria-hidden="true"><Icon name="arrows-out-simple" size="sm" className="s-pc__open-i" />Expand</span>
          : <span className="s-pc__open" aria-hidden="true">{pinned ? 'Pinned' : 'Open live'}<Icon name={pinned ? 'push-pin' : 'arrow-up-right'} size="sm" className="s-pc__open-i" /></span>)}
      </div>
      {wide ? (
        <div className="s-pc__info" data-rail="">
          <Rail x={x} />
          <span className="s-pc__foot">
            <span key={why ?? railWords(x)} className="s-pc__words">{why ?? railWords(x)}</span>
            {lane && <span className="s-pc__by">{lane}</span>}
          </span>
        </div>
      ) : (
      <div className="s-pc__info">
        <span className="s-pc__chips">
          <span className="s-pc-chip"><Icon name={KIND_ICON[x.chrome ? 'layout' : x.kind] ?? 'file'} size="sm" className="s-pc-chip__i" />{kind}</span>
          {x.entity && <span className="s-pc-chip" data-k="model"><Icon name="cube" size="sm" className="s-pc-chip__i" />{modelWords(x.entity)}</span>}
          {!x.chrome && (x.roles.length > 0 || x.who) && (
            <span className="s-pc-chip" data-k="who" {...tip(x.who || null)}>
              {x.roles.length > 0 ? <span className="s-pc-chip__dots">{x.roles.slice(0, 3).map((r) => <RoleDot key={r} role={r} book={book} />)}</span> : <Icon name="globe" size="sm" className="s-pc-chip__i" />}
              {x.roles.length > 0 && <span className="s-pc-chip__inis" aria-hidden="true">{x.roles.slice(0, 3).map((r) => <RoleInitial key={r} role={r} book={book} />)}</span>}
              <span className="s-pc-chip__words">{x.who || 'Everyone'}</span>
            </span>
          )}
        </span>
        <span className="s-pc__foot">
          <span key={why ?? 'foot'} className="s-pc__words">{why ?? footWords(x)}</span>
          {lane && <span className="s-pc__by">{lane}</span>}
        </span>
      </div>
      )}
      {busy && !wide && (
        <span className="s-pc__line" data-known={x.progress !== null || undefined} aria-hidden="true"><i style={x.progress !== null ? ({ '--p': x.progress } as CSSProperties) : undefined} /></span>
      )}
    </article>
  );
}, (a, b) => a.tile.sig === b.tile.sig && a.tile.key === b.tile.key && a.design === b.design && a.picture === b.picture && a.i === b.i && a.live === b.live && a.showing === b.showing
  && a.pinned === b.pinned && a.why === b.why && a.snapping === b.snapping && a.tech === b.tech && a.book === b.book && a.flash === b.flash && a.reduced === b.reduced && a.onPress === b.onPress
  && a.liveBase === b.liveBase && a.wide === b.wide && a.replay === b.replay);
