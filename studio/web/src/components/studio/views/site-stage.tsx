'use client';

/**
 * A website's build film, on the Build view's stage (the app's is build-canvas.tsx and pages-studio.tsx; this is its website, on the same clock and parts).
 * Four scenes in order, each on its real moment (lib/studio/theater/site-director.ts): Design, Site map, Pages, Launch.
 *
 *   Design    played whole (about 7 s): where the design came from (a saved design and its score, a new one, or "no saved design fits, so Studio designed
 *             a new one"), the palette dropping in swatch by swatch, a type specimen in the site's own faces, a sample page washed in its colours, and the
 *             kit's parts (Film, Depth, Live 3D). After it the stage wears the site's accent.
 *   Site map  the navigation draws, in the site's colours, and a card pops in per page (each Drafted, then Planned).
 *   Pages     the wall of pages (2026-12-03, no live window beside it): a strip over the whole width (the ring and how many pages are ready, what is
 *             happening now in one line, the design, the agents at work, the controls), then a large card per page (theater/page-card.tsx `wide`: the
 *             running page itself, the code of each section typing in its place, a rail of its sections under it) and one for the header and footer, two
 *             to a row, the crew over them (characters/crew-layer.tsx: page writers, layouts, section writers, fixers, bursting out of the person's
 *             character, who watches from the strip). A press on a live card expands it in place (site-page-focus.tsx). Every page ready: a wave.
 *   Launch    types, the production build, every page visited, every form sent (lib/studio/theater/site-director.ts `launchSteps`). A build that stopped or failed has its card at
 *             the top of the board (site-build-end.tsx).
 * Controls as the app's, in the strip (under the design scene: its foot): Skip, Watch the build (`?watch=<plan job>`: a replay with its long waits shortened,
 * 1×/2×/4×) and Done watching; no Follow or Overview (the wall shows every page at once). Stop is the head's. Reduced motion: fades only.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { familyOf, type DesignTokens } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Steps } from '@/components/kiln/steps';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { CrewLayer, crewAnchor } from '@/components/studio/characters/crew-layer';
import { Controls } from '@/components/studio/theater/hud';
import { PageCard, type PageCardTile } from '@/components/studio/theater/page-card';
import { followWork, workOver } from '@/components/studio/workspace/follow-work';
import type { CinderApi } from '@/hooks/use-cinder';
import type { Project } from '@/lib/mock/studio/schemas';
import { useWakePreview } from '@/lib/studio/api';
import type { Detail } from '@/lib/studio/detail';
import { useSiteFonts } from '@/lib/studio/site-fonts';
import type { CrewMember } from '@/lib/studio/theater/crew';
import { roleBook } from '@/lib/studio/theater/roles';
import { launchSteps, type SiteScene } from '@/lib/studio/theater/site-director';
import { lookTokens, siteCrewExit, type DesignOrigin } from '@/lib/studio/theater/site-run';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import type { SiteFilm } from '@/lib/studio/theater/use-site-film';
import { SiteBuildEnd } from './site-build-end';
import { SitePageFocus } from './site-page-focus';
import { StageSwap, useStageSwap } from './stage-swap';
import { CrossText } from './cross-text';
import { Bar, JUST_MS, Ring, Waiting, useBusyInView, useGlided, useJustReady, useRooms } from './pages-studio';
import './pages-studio.css';
import './site-stage.css';

/** The person's character winds up as the burst starts, and lets go this long after (ms): as the crew flies out to the pages. */
const DELIGHT_AFTER = 450;

/* ---------- the design scene ---------- */

const KIT: Record<string, { label: string; icon: string; line: string }> = {
  cinematic: { label: 'Film', icon: 'play-circle', line: 'Graded footage plays in the pages' },
  depth: { label: 'Depth', icon: 'squares-four', line: 'Photos in layers, moving as you scroll' },
  webgl: { label: 'Live 3D', icon: 'cube', line: 'A real 3D scene in the page' },
};
const SWATCHES = [['canvas', 'Canvas'], ['surface', 'Surface'], ['ink', 'Ink'], ['muted', 'Muted'], ['accent', 'Accent'], ['accentInk', 'On accent'], ['rule', 'Rule']] as const;
const face = (key: string) => `"${familyOf(key)}", ui-sans-serif, system-ui`;

/** Where the design came from, in a line, and a sentence of how. */
function originWords(d: DesignOrigin | null, name: string): { eyebrow: string; title: string; line: string } {
  if (!d) return { eyebrow: 'The design', title: 'Designing the look', line: 'Colours, type and the feel of every page' };
  if (d.from === 'library') return { eyebrow: 'A saved design', title: `“${d.name}”`, line: `${d.score ? `It rated ${d.score} out of 10 for ${name}, then ` : 'It was '}made ${name}’s own: its colours, its words, its pictures.` };
  if (d.fallback) return { eyebrow: 'A new design', title: d.name, line: 'Settings allow saved looks only, but no saved design fits this site, so Studio designed a new one.' };
  return { eyebrow: 'A new design', title: d.name, line: `Studio designed this for ${name}, clear of the sites it made before.` };
}

/** The design, played whole: `k` is the scene's own clock (0 → 1), each part comes in at its moment. */
function DesignScene({ film, k, still }: { film: SiteFilm; k: number; still: boolean }) {
  const { frame, state, brief, name } = film;
  const look = state.look;
  const o = originWords(frame.design, name);
  const c = look?.palette.light;
  const at = (x: number) => still || k >= x;
  const kit = brief?.experience ?? [];
  useSiteFonts([look?.type.heading, look?.type.body]);
  return (
    <section className="s-ss-design" data-wait={look ? undefined : ''} aria-label="The design">
      <header className="s-ss-design__head">
        <span className="s-ss-eyebrow">
          {look ? <Icon name={frame.design?.from === 'library' ? 'swatches' : 'palette'} size="sm" /> : <span className="k-spinner k-spinner--heat s-ss-spin" aria-hidden="true" />}
          {o.eyebrow}
        </span>
        <CrossText as="h2" className="s-ss-design__title world-fade-up" text={o.title} style={look ? { fontFamily: face(look.type.heading) } : undefined} />
        <p className="s-ss-design__line">{o.line}</p>
        {look && frame.design?.idea && at(0.04) && <p className="s-ss-design__idea world-fade">{frame.design.idea}</p>}
      </header>
      {look && c ? (
        <div className="s-ss-design__grid">
          <div className="s-ss-col">
            {at(0.12) && (
              <section className="world-glass s-ss-card world-fade-up" aria-label="Palette">
                <h3 className="s-ss-card__h"><Icon name="swatches" size="sm" />Palette</h3>
                <ul className="s-ss-swatches">
                  {SWATCHES.map(([key, label], i) => at(0.14 + i * 0.07) && (
                    <li key={key} className="s-ss-swatch world-pop">
                      <span className="s-ss-swatch__chip" style={{ background: c[key] }} />
                      <span className="s-ss-swatch__name">{label}</span>
                      <span className="s-ss-swatch__hex k-num">{c[key]}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {at(0.46) && (
              <section className="world-glass s-ss-card world-fade-up" aria-label="Type">
                <h3 className="s-ss-card__h"><Icon name="text-aa" size="sm" />Type</h3>
                <div className="s-ss-type">
                  <span className="s-ss-type__aa" style={{ fontFamily: face(look.type.heading) }}>Aa</span>
                  <span className="s-ss-type__who"><b>{familyOf(look.type.heading)}</b><small>for headings</small></span>
                </div>
                <p className="s-ss-type__body" style={{ fontFamily: face(look.type.body) }}>{familyOf(look.type.body)} for the words people read in {name}.</p>
              </section>
            )}
          </div>
          <div className="s-ss-col">
            {at(0.5) && (
              <div className="s-ss-sample world-fade-up" aria-hidden="true" style={{ background: c.canvas, color: c.ink, borderColor: c.rule, borderRadius: Math.min(20, look.shape.radius + 6) }}>
                <div className="s-ss-sample__nav" style={{ borderColor: c.rule }}>
                  <b style={{ fontFamily: face(look.type.heading) }}>{name}</b>
                  <span style={{ color: c.muted }}>Work</span><span style={{ color: c.muted }}>About</span>
                  <i style={{ background: c.accent, color: c.accentInk, borderRadius: look.shape.buttons === 'square' ? 2 : look.shape.buttons === 'pill' ? 99 : 8 }}>Contact</i>
                </div>
                <div className="s-ss-sample__hero world-wash" style={{ background: c.surface }}>
                  <p style={{ fontFamily: face(look.type.heading) }}>{brief?.site.oneLiner || name}</p>
                  <span style={{ background: c.accent, color: c.accentInk, borderRadius: look.shape.buttons === 'square' ? 2 : look.shape.buttons === 'pill' ? 99 : 8 }}>{brief?.site.primaryAction.label || 'Get in touch'}</span>
                </div>
                <div className="s-ss-sample__rows">{[0, 1, 2].map((i) => <span key={i} style={{ background: c.surface, borderColor: c.rule }} />)}</div>
              </div>
            )}
            {at(0.72) && (
              <section className="world-glass s-ss-card world-fade-up" aria-label="The parts of the kit">
                <h3 className="s-ss-card__h"><Icon name="cube" size="sm" />How it moves</h3>
                <ul className="s-ss-kit">
                  {kit.length ? kit.map((x) => (
                    <li key={x} className="s-ss-kit__part"><Icon name={KIT[x]?.icon ?? 'cube'} /><span><b>{KIT[x]?.label ?? x}</b><small>{KIT[x]?.line}</small></span></li>
                  )) : <li className="s-ss-kit__part"><Icon name="swatches" /><span><b>{look.motion.personality[0].toUpperCase() + look.motion.personality.slice(1)} reveals</b><small>No film, depth or live 3D: the ordinary moves</small></span></li>}
                </ul>
                {brief?.kit.why && <p className="s-ss-kit__why">{brief.kit.why}</p>}
              </section>
            )}
          </div>
        </div>
      ) : (
        <div className="s-ss-design__wait" aria-hidden="true"><i /><i /><i /></div>
      )}
    </section>
  );
}

/* ---------- the board ---------- */

const SIZE = 46, SIZE_PHONE = 40;
const writerWords = (by: string | null) => { const n = by ? /^w(\d+)$/.exec(by)?.[1] : null; return n ? `Writer ${n}` : 'A writer'; };

type Tone = 'ok' | 'work' | 'warn' | 'bad' | 'quiet' | 'live';
type FeedItem = { id: string; key: string; text: string; tone: Tone };

/** A card's change in words, or null for one not worth saying. */
function changeWords(x: PageCardTile, live: boolean): { text: string; tone: Tone } | null {
  const t = x.chrome ? 'the header and footer' : x.title;
  const T = t.charAt(0).toUpperCase() + t.slice(1);
  if (live) return { text: `${x.title} is live`, tone: 'live' };
  switch (x.phase) {
    case 'mapping': return { text: x.pill === 'Layout' ? `Laying out ${t}` : `The words of ${t} are coming in`, tone: 'work' };
    case 'mapped': return { text: x.pill === 'Laid out' ? `${T} laid out` : `${T}: words in`, tone: 'quiet' };
    case 'writing': return { text: x.chrome ? `Building ${t}` : `${writerWords(x.by)} started ${t}`, tone: 'work' };
    case 'checking': return { text: `Finishing ${t}`, tone: 'work' };
    case 'fixing': return { text: `Fixing ${t}`, tone: 'warn' };
    case 'ready': return { text: `${T} ${x.chrome ? 'are' : 'is'} ready`, tone: 'ok' };
    case 'failed': return { text: `${T} needs work`, tone: 'bad' };
    default: return null;
  }
}

/** The newest changes on the board, newest first, in words (many of one kind at once: one line). From the first look on; again from nothing when the run starts over. */
function useSiteFeed(tiles: PageCardTile[], live: ReadonlySet<string>, epoch: string, t: number): FeedItem[] {
  const partsSig = (x: PageCardTile) => x.parts?.map((p) => `${p.id}=${p.state}`).join(',') ?? '';
  const sig = tiles.map((x) => `${x.id}:${x.phase}:${x.pill}:${live.has(x.id) ? 1 : 0}:${partsSig(x)}`).join('|');
  const [seen, setSeen] = useState<{ sig: string; epoch: string; t: number; was: Map<string, string>; parts: Map<string, string> } | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  if (seen?.sig !== sig || seen.epoch !== epoch) {
    const now = new Map(tiles.map((x) => [x.id, `${x.phase}:${x.pill}:${live.has(x.id) ? 1 : 0}`]));
    const parts = new Map(tiles.flatMap((x) => (x.parts ?? []).map((p) => [`${x.id}#${p.id}`, p.state] as const)));
    const fresh = !seen || seen.epoch !== epoch || t < seen.t - 1000;
    setSeen({ sig, epoch, t, was: now, parts });
    if (fresh) { if (feed.length) setFeed([]); }
    else {
      const groups = new Map<string, { x: PageCardTile; live: boolean }[]>();
      // a section written (its row ticked): "Home · Opening written"; several at once, one line
      const written = tiles.flatMap((x) => (x.parts ?? []).filter((p) => p.state === 'ready' && seen.parts.get(`${x.id}#${p.id}`) !== 'ready' && seen.parts.has(`${x.id}#${p.id}`)).map((p) => ({ x, p })));
      const sectionItems: FeedItem[] = written.length > 2
        ? [{ id: `parts:${t}`, key: 'parts', text: `${written.length} sections written`, tone: 'ok' }]
        : written.map(({ x, p }) => ({ id: `${x.id}#${p.id}:${t}`, key: `${x.key}#${p.id}`, text: `${x.chrome ? p.title : `${x.title} · ${p.title}`} written`, tone: 'ok' as Tone }));
      for (const x of tiles) {
        const after = now.get(x.id)!, before = seen.was.get(x.id);
        if (before === after) continue;
        const isLive = live.has(x.id) && !before?.endsWith(':1');
        const k = isLive ? 'live' : `${x.phase}:${x.pill}`;
        groups.set(k, [...(groups.get(k) ?? []), { x, live: isLive }]);
      }
      const items: FeedItem[] = [];
      for (const [k, g] of groups) {
        if (g.length > 2) {
          const first = g[0], n = g.length;
          const said = changeWords(first.x, first.live);
          const text = first.live ? `${n} pages live` : first.x.phase === 'ready' ? `${n} pages ready` : first.x.phase === 'writing' ? `${n} pages being built` : first.x.phase === 'mapping' || first.x.phase === 'mapped' ? `${n} pages: ${first.x.pill.toLowerCase()}` : `${first.x.pill} ${n} pages`;
          if (said) items.push({ id: `${k}:${t}`, key: k, text, tone: said.tone });
        } else for (const c of g) { const said = changeWords(c.x, c.live); if (said) items.push({ id: `${c.x.id}:${k}:${t}`, key: c.x.key, ...said }); }
      }
      items.push(...sectionItems);
      if (items.length) setFeed([...items.reverse(), ...feed].slice(0, 4));
    }
  }
  return feed;
}

/** What the strip says of the board: how many pages are ready (its title), a line of where the rest are, and the ring's value. */
function boardWords(film: SiteFilm): { title: string; line: string; ring: number; done: boolean } {
  const { board, frame, schedule: sc, t } = film;
  const total = board.total, ready = board.ready, c = board.counts, secs = board.sections;
  const early = sc.pagesAt === null || t < sc.pagesAt;
  const title = !total ? 'Planning the site map' : early ? `${total} page${total === 1 ? '' : 's'} in the site map` : ready === total ? `All ${total} pages ready` : `${ready} of ${total} pages ready`;
  // (the sections move every few seconds: the page count alone can sit still for a minute)
  // (while a page has no sections yet, "13 of 13 sections" would read as all done: the page still being planned is said instead)
  const written = early || ready >= total ? '' : board.unplanned ? `${board.unplanned} page${board.unplanned === 1 ? '' : 's'} still being planned` : secs.total ? `${secs.ready} of ${secs.total} sections` : '';
  const line = !total ? 'The pages come first, then the words and layout of each'
    : early ? (board.revealing ? 'Laying out the site map' : 'The writers are getting to work')
    : ready === total ? (film.state.checkAt === null ? 'Every page written' : frame.scene === 'launch' && frame.end !== 'ready' ? 'Written and checked: the final checks are running' : 'Written, checked and running')
    : [written, c.building ? `${c.building} being made` : '', c.fixing ? `${c.fixing} being fixed` : '', c.toGo ? `${c.toGo} to go` : ''].filter(Boolean).join(' · ');
  const ring = total ? (secs.total && !early ? (ready === total ? 1 : secs.ready / secs.total) : ready / total) : 0;
  return { title, line, ring, done: !!total && ready === total };
}

/**
 * The design in a glance, in the strip (a design made before Approve: the person saw it on the Brief, so it is not played again): its colours and its face;
 * where it came from and its faces in its tooltip.
 */
function DesignDots({ film }: { film: SiteFilm }) {
  const look = film.state.look, d = film.frame.design;
  if (!look) return null;
  const c = look.palette.light;
  const origin = d ? (d.from === 'library' ? `“${d.name}”, made ${film.name}’s own` : d.name) : look.summary;
  const words = `The design · ${origin} · ${familyOf(look.type.heading)} and ${familyOf(look.type.body)}`;
  return (
    <span className="s-ss-dots world-fade" role="img" aria-label={words} {...tip(words)}>
      <span className="s-ss-strip__chips" aria-hidden="true">{[c.canvas, c.surface, c.ink, c.accent].map((x, i) => <i key={i} style={{ background: x }} />)}</span>
      <span className="s-ss-strip__aa" aria-hidden="true" style={{ fontFamily: face(look.type.heading) }}>Aa</span>
    </span>
  );
}

/**
 * The strip over the wall: one glass bar with all the board says. The ring and how many pages are ready (a bar of where every page is under it); what is
 * happening now in one line (the newest change, each crossfading in over the last; Now, Live or Ended before it); the design; how many agents are at
 * work; and the film's controls (Skip, the replay's, Watch the build). The person's character watches the pages from its top edge.
 */
function Strip({ film, crew, now, controls, perch }: {
  film: SiteFilm; crew: readonly CrewMember[]; now: { label: string; text: string; tone: Tone; id: string }; controls: ReactNode; perch: Ref<HTMLDivElement>;
}) {
  const { board, frame } = film;
  const w = boardWords(film);
  const c = board.counts;
  const agents = frame.crewOut ? film.work.n : 0;
  return (
    <div ref={perch} className="s-ps-summary s-ss-bar" data-key="site-map" data-cinder-perch="center" data-done={w.done || undefined}>
      <Ring value={w.ring} size={44} stroke={4} tone={w.done ? 'ok' : 'work'} />
      <span className="s-ps-summary__words">
        <span key={w.title.replace(/\d+/g, '#')} className="s-ps-summary__title">{w.title}</span>
        <span className="s-ps-summary__line">{w.line}</span>
        <Bar parts={board.total ? [['ready', c.ready], ['work', c.building], ['fix', c.fixing], ['todo', c.toGo]] : []} />
      </span>
      <span className="s-ss-tick" aria-live="polite">
        <span className="s-ps-now__label" data-tone={now.tone}>{now.label}</span>
        <span key={now.id} className="s-ss-tick__text" data-tone={now.tone}><i aria-hidden="true" />{now.text}</span>
      </span>
      <span className="s-ss-bar__end">
        {film.schedule.warm && <DesignDots film={film} />}
        <span className="s-ps-summary__crew s-ss-agents" data-none={agents ? undefined : ''}>
          <span className="s-ps-summary__heads" aria-hidden="true">{crew.slice(0, 5).map((m) => <i key={m.id} data-kind={m.kind} />)}</span>
          <span><b className="k-num">{agents}</b> {agents === 1 ? 'agent' : 'agents'}</span>
        </span>
        {controls}
      </span>
    </div>
  );
}

/** One page's place on the wall: its card (large), the room over it while one of the crew stands on it, the light of its turning ready. */
function Cell({ tile, design, i, live, why, tech, wait, just, room, reduced, onPress, liveBase, replay }: {
  tile: PageCardTile; design: DesignTokens | null; i: number; live: boolean; why: string | null; tech: boolean; wait: boolean; just: boolean; room: boolean; reduced: boolean;
  onPress: (t: PageCardTile, live: boolean) => void; liveBase: string | null; replay: boolean;
}) {
  const book = useMemo(() => roleBook(null, []), []);
  return (
    <li className="s-ps-cell" data-wait={wait || undefined} data-room={room || undefined} style={{ '--w': Math.min(i, 12) } as CSSProperties}>
      <div className="s-ps-cell__card" data-just={just || undefined}>
        <PageCard
          tile={tile} design={design} picture={tile.phase === 'ready' ? tile.shot : null} i={i} live={live} showing={false} pinned={false} why={why} tech={tech} book={book} flash={false}
          reduced={reduced} onPress={onPress} liveBase={liveBase} replay={replay} wide
        />
      </div>
    </li>
  );
}

/* ---------- the stage ---------- */

type StageProps = {
  film: SiteFilm | null; project: Project; detail: Detail; cinder: CinderApi | null;
  /** The scene the person picked in the head (null: the film's own); Design or any other (the board). */
  picked: SiteScene | null; setPicked: (s: SiteScene | null) => void;
};

export function SiteStage({ film, project, detail, cinder, picked }: StageProps) {
  const reduced = useReducedMotion();
  // a replay draws its pages on the site as it runs now: one asleep is woken as the replay starts (once a replay), else its cards have no page to draw on
  const { mutate: wake } = useWakePreview(project.slug);
  const asleep = !!film && film.mode !== 'live' && project.preview?.awake === false;
  const woke = useRef<string | null>(null);
  const replayId = film && film.mode !== 'live' ? film.run.spec.id : null;
  useEffect(() => {
    if (!asleep || !replayId || woke.current === replayId) return;
    woke.current = replayId;
    wake();
  }, [asleep, replayId, wake]);
  const router = useRouter(), q = useSearchParams();
  const setParams = useCallback((next: Record<string, string | null>) => {
    const p = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null) p.delete(k); else p.set(k, v); }
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [q, router]);
  const look = film?.state.look ?? null;
  useSiteFonts([look?.type.heading, look?.type.body]);
  const tokens = useMemo(() => lookTokens(look), [look]);
  useGoogleFonts([tokens?.fonts.headingFamily, tokens?.fonts.bodyFamily]);

  const scene = picked ?? film?.frame.scene ?? 'design';
  // what the stage shows (stage-swap.tsx, as an app's): first what the film is at (a finished build opened is the board at once, never the design fading
  // into it), then crossfading; the design is the stage's canvas, the board its studio
  const { shown, leaving } = useStageSwap(film ? (scene === 'design' ? 'canvas' : 'studio') : null, reduced);
  const onDone = () => setParams({ watch: null, sim: null, from: null, speed: null });

  // (before the film's events are on the page: the stage's ground alone; only a wait that goes on is said, fading in after a moment, so Approve never shows
  // words between the Brief and the design arriving: build-view.css `.s-wait`)
  if (!film || shown === null) {
    return (
      <div className="s-site" data-motion={reduced ? 'reduce' : undefined} aria-busy="true">
        <div className="s-site__wait s-wait" role="status"><span className="k-spinner k-spinner--heat" aria-hidden="true" />Opening the build</div>
      </div>
    );
  }
  const { frame } = film;
  const designK = picked === 'design' || frame.scene !== 'design' ? 1 : frame.designK;
  const replay = film.mode !== 'live';
  const ended = frame.end !== 'running';
  // the wall shows every page at all times: nothing to follow back to, no overview to open (Skip, the replay's controls and Watch the build stay)
  const controls = (
    <Controls
      follow onFollow={() => {}}
      canSkip={frame.canSkip && !replay} onSkip={film.skip}
      replay={replay} clock={film.clock}
      onWatch={ended && !replay ? () => setParams({ watch: film.run.spec.id, from: null, speed: null }) : undefined} onDone={onDone}
      className="s-ss-ctl"
    />
  );
  return (
    <div className="s-site theater" data-accent={frame.accent ? 'app' : undefined} data-motion={reduced ? 'reduce' : undefined} style={look ? ({ '--app-primary': look.palette.light.accent } as CSSProperties) : undefined}>
      <StageSwap
        className="s-site__stage" shown={shown} leaving={leaving} reduced={reduced}
        canvas={() => <DesignScene film={film} k={designK} still={reduced || picked === 'design' || frame.scene !== 'design'} />}
        studio={(settled) => <Board film={film} detail={detail} cinder={cinder} settled={settled} controls={controls} />}
      />
      {/* (the design scene's controls; the wall has its own in its strip) */}
      {shown === 'canvas' && <footer className="s-site__foot">{controls}</footer>}
    </div>
  );
}

/* ---------- the wall: the strip, the pages, the crew ---------- */

function Board({ film, detail, cinder, settled, controls }: {
  film: SiteFilm; detail: Detail; cinder: CinderApi | null; settled: boolean; controls: ReactNode;
}) {
  const { state, board: b, frame, crew, schedule: sc, t } = film;
  const tech = detail === 'technical';
  const reduced = film.reduced;
  const boardEl = useRef<HTMLDivElement>(null);
  const perch = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const stageBox = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPhone(el.clientWidth <= 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size = phone ? SIZE_PHONE : SIZE;
  const standing = useMemo(() => new Set(crew.map((m) => m.on)), [crew]);
  const rooms = useRooms(boardEl, standing, film.reduced);
  // a stopped or failed build's card comes in at the top of the board, the cards gliding down to make its room
  const endIn = useGlided(boardEl, frame.end !== 'running' && frame.end !== 'ready', film.reduced);
  const ended = frame.end !== 'running';
  const epoch = `${film.run.spec.id}:${film.mode}`;
  const tiles = b.tiles;
  const all = useMemo(() => (b.chrome ? [...tiles, b.chrome] : tiles), [tiles, b.chrome]);
  const just = useJustReady(tiles, epoch, t);
  const feed = useSiteFeed(b.revealing ? [] : all, b.live, epoch, t);
  const live = b.live;
  const design = useMemo(() => lookTokens(state.look), [state.look]);

  // a press on a card: a live one expands in place (site-page-focus.tsx); any other says why it can't, for a moment
  const [focus, setFocus] = useState<string | null>(null);
  const [why, setWhy] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => { if (!why) return; const x = window.setTimeout(() => setWhy(null), 2600); return () => clearTimeout(x); }, [why]);
  const onPress = useCallback((x: PageCardTile, isLive: boolean) => {
    if (isLive) { setFocus(x.id); return; }
    setWhy({ id: x.id, text: x.chrome ? 'Shared by every page of the site' : x.phase === 'ready' ? 'Ready · it opens here once the site answers' : x.phase === 'planned' || x.phase === 'drafted' ? 'Not written yet' : x.phase === 'failed' ? 'Needs work · see the conversation' : 'Being made' });
  }, []);
  const livePages = useMemo(() => tiles.filter((x) => live.has(x.id)), [tiles, live]);
  const cardOf = useCallback((x: PageCardTile) => boardEl.current?.querySelector<HTMLElement>(`.s-pc[data-key="${CSS.escape(x.key)}"]`) ?? null, []);
  const closeFocus = useCallback(() => setFocus(null), []);

  // the board keeps the busy cards in view: the crew's (nothing at work at the end: it goes back to its top); not while a page is expanded over it
  const busyKeys = useCallback(() => (focus ? [] : crew.map((m) => m.on)), [crew, focus]);
  useBusyInView(boardEl, busyKeys, Math.round(size * 1.9), reduced, ended);

  // the crew over the board; the burst: it flies out of the person's character (where it watches from the strip's top edge, else from that edge)
  const anchorOf = useCallback((m: CrewMember) => crewAnchor(() => boardEl.current)(m), []);
  const stateRef = useRef(state);
  useLayoutEffect(() => { stateRef.current = state; });
  const exitOf = useCallback((m: CrewMember) => siteCrewExit(m, stateRef.current), []);
  // (every agent that joins the crew after the burst flies out of it too: one character becoming the crew)
  const bursting = sc.burst && sc.burstAt !== null && t >= sc.burstAt && !reduced && !ended;
  const fromChar = useCallback(() => {
    for (const sel of ['.k-creature-layer:not([hidden]) .k-creature__hit', '.k-cinder-layer:not([hidden]) .k-cinder-live__hit']) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (r && r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) return { x: r.left + r.width / 2, y: r.top + r.height * .6 };
    }
    const r = perch.current?.getBoundingClientRect();
    return r && r.width ? { x: r.left + r.width / 2, y: r.top } : null;
  }, []);
  const clipTo = useCallback(() => stageBox.current?.getBoundingClientRect() ?? null, []);
  // a figure that lands on a card: the card gives a little under it (as the app's board does)
  const onLand = useCallback((m: CrewMember) => {
    const el = boardEl.current?.querySelector<HTMLElement>(`[data-crew-anchor="${CSS.escape(m.on)}"]`)?.closest<HTMLElement>('.s-ps-cell__card');
    if (!el || reduced) return;
    el.removeAttribute('data-landed'); void el.offsetWidth; el.setAttribute('data-landed', '');
  }, [reduced]);

  // the person's character: it charges up as the burst starts and lets go as the crew flies out (once, as the film reaches it); it watches the pages from
  // the strip's top edge while the site is made, and flares when a build that was watched passes
  const runId = film.run.spec.id;
  const burst = useRef<string | null>(null);
  const delight = useRef(0);
  useEffect(() => () => clearTimeout(delight.current), []);   // (its delight is not played on a stage that has gone)
  useEffect(() => {
    const key = `${runId}:${sc.burstAt}`;
    if (!cinder || !frame.bursting || reduced || !settled || burst.current === key) return;
    burst.current = key;
    cinder.cue?.('wind');
    delight.current = window.setTimeout(() => void cinder.react('delight'), DELIGHT_AFTER);
  }, [cinder, frame.bursting, reduced, settled, runId, sc.burstAt]);
  useEffect(() => {
    if (!cinder || ended || !settled) return;
    let tries = 0, timer = 0;
    const look = () => {
      const el = perch.current;
      if (!el || !el.getClientRects().length) { if (tries++ < 10) timer = window.setTimeout(look, 300); return; }
      void followWork(el, { run: runId, key: 'site-strip', say: 'Watching your pages' });
    };
    look();
    return () => clearTimeout(timer);
  }, [cinder, ended, settled, runId]);
  const finished = useRef<string | null>(null);
  useEffect(() => {
    if (!cinder || !ended || !settled || finished.current === `${runId}:${frame.end}`) return;
    finished.current = `${runId}:${frame.end}`;
    workOver(runId);
    cinder.mood('idle');
    if (frame.end === 'ready' && film.mode === 'live' && !reduced) void cinder.react('done');
  }, [cinder, ended, settled, runId, frame.end, film.mode, reduced]);

  // every page ready while it is watched (never a finished build opened): the cards lift in a wave in reading order
  const allReady = b.total > 0 && b.ready === b.total;
  const wasReady = useRef(allReady);
  const [wave, setWave] = useState(false);
  useEffect(() => { if (allReady && !wasReady.current && !reduced) setWave(true); wasReady.current = allReady; }, [allReady, reduced]);
  useEffect(() => { if (!wave) return; const x = window.setTimeout(() => setWave(false), 2400); return () => clearTimeout(x); }, [wave]);

  // (the launch's steps are the final checks: only a build that runs them shows them, never one that is ready with its last page)
  const launching = frame.scene === 'launch' && !ended && state.checkAt !== null;
  const who = film.frame.crewOut ? film.work.words : '';
  const line = frame.scene === 'sitemap' && !ended && !launching ? `Laying out the site map: ${tiles.length} pages` : frame.caption.line;
  const label = frame.end === 'ready' ? 'Live' : ended ? 'Ended' : 'Now';
  const gate = useMemo(() => launchSteps(state, state.checkAt !== null, state.end.kind), [state]);
  const tick = feed[0];
  const now = tick && !ended
    ? { label, text: tick.text, tone: tick.tone, id: tick.id }
    : { label, text: who || line, tone: (frame.end === 'ready' ? 'live' : ended ? 'quiet' : 'work') as Tone, id: `line:${who || line}` };

  return (
    <section ref={root} className="s-ps s-ss-wall" data-scene={frame.scene} data-phone={phone || undefined} data-ended={ended || undefined} data-tech={tech || undefined}
      data-focus={focus ? '' : undefined} data-wave={wave || undefined} data-motion={reduced ? 'reduce' : undefined} aria-label="The pages being made" style={{ '--ps-size': `${size}px` } as CSSProperties}>
      <div className="s-ps__board-col">
        {/* (the strip stays once the site is live: the board never jumps up) */}
        <div className="s-ps__lead">
          <Strip film={film} crew={crew} now={now} controls={controls} perch={perch} />
          {launching && <div className="s-ps-now s-ps__launch s-ss-launch"><Steps label="Launch" enter steps={gate} /></div>}
        </div>
        <div ref={stageBox} className="s-ps__stage">
          <div ref={boardEl} className="s-ps__board" tabIndex={-1} inert={focus ? true : undefined}>
            {endIn && <SiteBuildEnd film={film} className="s-ps__end" />}
            {tiles.length ? (
              <section className="s-ps-area s-ss-area" data-key="area:pages" aria-label={`Pages: ${b.ready} of ${b.total} ready`}>
                <ul className="s-ps-grid">
                  {tiles.map((x, i) => <Cell liveBase={film.liveBase} replay={film.mode !== 'live'} key={x.key} tile={x} design={design} i={b.revealing ? 0 : i} live={live.has(x.id)} why={why?.id === x.id ? why.text : null} tech={tech} wait={b.wait.has(x.key)} just={t - (just.get(x.id) ?? Number.NEGATIVE_INFINITY) < JUST_MS} room={rooms.has(x.key)} reduced={reduced} onPress={onPress} />)}
                  {b.chrome && <Cell liveBase={film.liveBase} replay={film.mode !== 'live'} key={b.chrome.key} tile={b.chrome} design={design} i={tiles.length} live={false} why={why?.id === b.chrome.id ? why.text : null} tech={tech} wait={b.wait.has(b.chrome.key)} just={false} room={rooms.has(b.chrome.key)} reduced={reduced} onPress={onPress} />}
                </ul>
              </section>
            ) : <Waiting />}
          </div>
          {focus && film.url && (
            <SitePageFocus
              pages={livePages} id={focus} onPick={setFocus} onClose={closeFocus} cardOf={cardOf}
              url={film.url} name={film.name} over={frame.end} replay={film.mode !== 'live'} reduced={reduced}
            />
          )}
        </div>
      </div>
      {/* (over the whole studio, so the crew can fly out of the person's character on the strip; drawn only over the board otherwise) */}
      <CrewLayer crew={crew} anchorOf={anchorOf} exitOf={exitOf} size={size} max={phone ? 3 : 6} from={bursting ? fromChar : null} clip={clipTo} onLand={onLand} className="s-ps__crew" />
    </section>
  );
}
