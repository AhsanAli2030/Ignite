'use client';

/**
 * The Brief view's canvas: the one canvas (theater/canvas.tsx), playing an app's interview as it happens: the interview's film
 * (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5). What it draws is `stageOf` the Brief (lib/studio/brief/stage.ts): the app, its
 * people, then the modules for the app, each a card with its workflows inside. What it plays is `actsOf` the change since it last played, in the film's order:
 * the first write as one act, scene after scene with the camera on each (the app's name, then its line streaming in, its chips, its story; the people's cards
 * one after another; each module's card coming in folded, then opening, its workflows drawn state by state inside it with a token walking them), a later
 * change a scene at a time, the camera flown to it. It plays as the Brief changes, while Studio writes too:
 * a Brief that is only its idea (a new project) plays its app at once (`from`), and so does each change to the app alone (`introOnly`: its line as Studio
 * understood it, a chip, its story, each as its patch lands); a later scene plays once its patch has landed (patches come in a burst: it holds still a
 * moment first), after what plays before it. While Studio reads (`reading`), the app's card says so under the person's idea, and the camera stays calm: it
 * goes only where the change playing is, staying on the last one between plays, and a change to the app's scene once the film has moved on is drawn there in
 * place (`useDirector`). At rest the camera stays where the film left it (its last scene: no flight back to the whole; a workflow it drew close up widens to
 * its module's whole card, `wide`); a load shows the end state and plays nothing. The scene the camera is on glows softly behind it (`data-there`). The world is laid out wide in every pane but a phone's (its scenes one under another, 600 wide: `narrow`): the camera flies along it.
 *
 * At its foot: the film's scenes as a row of buttons (App, Roles, Modules: one not written yet is there, locked, and says so; the scene playing has
 * the live dot), and Overview (the whole, small on purpose; scrolled sideways where they do not all fit): a press flies there, until the next change plays. Then
 * Skip while the film plays (every piece drawn at once, the camera where it is), else Play the film again (from nothing, as a new project's: the canvas stays
 * drawn, its pieces hidden until their time, the camera cutting to the app rather than flying across nothing, and the button pressed is Skip, with the
 * keyboard's focus still on it). The canvas fades into its ground under the foot and at its sides (brief-film.css). Beside the canvas, a line for assistive
 * technology that says the scene playing (on the page whatever is drawn). The person's own pan or zoom holds the camera where they put it until they press a
 * scene: a change then plays where it is.
 * The character goes with the camera (`onShow`, components/studio/theater/show.ts): as an act begins, to the piece its first cue is on; at each cue, its spark is
 * thrown at that piece (or at what changed in it, once that is drawn) and it stands there, saying the cue's words (the view says them: `onShow(key, spark,
 * words)`); null once the canvas is at rest again.
 * Reduced motion: the same acts as end states, the camera cutting, each cue with its cut.
 *
 * Over the canvas: an answer's preview (`ghost`) is drawn with what is real (`previewOf`), its pieces dashed, nothing playing and
 * the camera still; the open questions' notes sit on their pieces (a pin, its words once the camera is close enough); the pieces
 * the brief lights, and those a spark has landed on, are marked by key (`light`, `heat`: a style rule per key, so a piece drawn
 * again keeps its mark; none on the film's backdrops, the app's scene and a part's lane). The pointer on a piece or a note says so (`onLight`), a press on a
 * piece too (`onPress`).
 *
 * Over one edge of it, the Brief view may draw its brief (`over`: the drawer, ./brief-drawer.tsx). While a frame worth reading is left beside it the camera
 * frames there (the Canvas's `clear`), and what sits on the canvas keeps clear of it: `--s-brief-over` is the width it covers at the right edge,
 * `--s-brief-over-left` at the left (the sides swapped), so a thing at the foot stays within `calc(12px + var(--s-brief-over, 0px))` of that edge.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useViewport } from '@xyflow/react';
import { useParams } from 'next/navigation';
import type { AskedQuestion, Brief, SiteBrief } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { accentFor } from '@/components/studio/theater/brand-mark';
import { Canvas, type CameraAim } from '@/components/studio/theater/canvas';
import { standOf } from '@/components/studio/theater/show';
import type { Project } from '@/lib/mock/studio/schemas';
import { keys } from '@/lib/studio/api';
import type { Detail } from '@/lib/studio/detail';
import { FILM_SCENES, type FilmScene } from '@/lib/studio/brief/film';
import { actsOf, blank, calm, filmIn, filmless, ideaOnly, introOnly, notesOf, reshapes, sectionsOf, still, type Act, type Cue, type Mark, type Note, type Stage, type previewOf } from '@/lib/studio/brief/stage';
import type { RegionKey } from '@/lib/studio/theater/types';
import { isSiteScene, type SiteScene } from '@/lib/studio/theater/site-film-world';
import { siteActsOf, siteBlank, siteCanvasPieces, siteFilmless, siteIdeaOnly, siteIntroOnly } from '@/lib/studio/brief/site-stage';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import type { World } from '@/lib/studio/theater/world';
import './brief-film.css';

export type BriefCanvasApi = {
  /** The canvas's own element (null while there is nothing to draw). */
  root: () => HTMLElement | null;
  /** The piece drawn for a key, when it is drawn. */
  piece: (key: string) => HTMLElement | null;
  /** The pieces the brief lights (none: dark). */
  light: (keys: string[]) => void;
  /** A piece takes its heat edge (a spark landed on it), or cools. */
  heat: (key: string, on: boolean) => void;
  /** The film again, from nothing (the foot's Play the film again). */
  replay: () => void;
  /** Whether the film is playing now (an act under way): the view leaves the character to it until it is over. */
  playing: () => boolean;
};

type Props = {
  /** What the canvas draws of the Brief as it is (`stageOf`). */
  stage: Stage;
  /** An answer being pointed at, drawn over it (`previewOf`), when it changes anything the canvas draws. */
  preview: ReturnType<typeof previewOf>;
  /** The Brief the notes are read from: the preview's while there is one. */
  brief: Brief | SiteBrief;   // a website's, with a website's stage (`stage.site`)
  open: AskedQuestion | null;
  detail: Detail;
  onLight: (key: string | null) => void;
  onPress: (key: string) => void;
  /** Shown while the Brief draws nothing yet. */
  empty: ReactNode;
  /**
   * Where the character goes with the camera, the piece it shows a change on as it lands, and what it says there (`useDirector`: a cue's words); null once the
   * canvas is at rest again. While the person holds the camera it only shows what lands where they look.
   */
  onShow?: (key: string | null, spark: boolean, words?: string) => void;
  /**
   * What the view draws over one edge of the canvas (the Brief drawer while it is open): how wide, at which edge. The camera frames beside it while `ROOM` is
   * left there, else it simply covers part of the canvas; what sits on the canvas keeps clear of it either way.
   */
  over?: { px: number; side: 'left' | 'right' };
  /** A phone's world (its scenes one under another, 600 wide): the viewport's (760 px or less), unless given (the lab's pane). */
  narrow?: boolean;
  /** Hold still: the person's setting (or `?motion=reduce`), unless given. */
  reduced?: boolean;
  /** Studio is reading the person's words now: the app's card says so under their idea until its own line lands (`data-reading`, theater/film-nodes.tsx). */
  reading?: boolean;
};

/** The canvas keeps its foot clear for the scenes' buttons. */
const INSETS = { top: 32, right: 32, bottom: 64, left: 32 };
/** A phone's: the scenes have the pane's width. */
const PHONE_INSETS = { top: 16, right: 16, bottom: 64, left: 16 };
/**
 * How far the film's modules are framed (canvas.tsx `cardsFloor`; the Build view's camera keeps `CARDS_FLOOR`): far enough that the modules' region is whole in a
 * phone's pane (600 wide and its padding in about 340 px) and in a 1100 px window's: an overview, its names still read; a workflow is framed close on its own.
 */
const CARDS_WHOLE = 0.5;
/** The least frame worth keeping beside what is drawn over the canvas (the map pane's old minimum): with less, the camera frames the whole canvas and the drawer covers part of it. */
const ROOM = 320;
/** Whether a canvas `w` wide keeps a frame worth reading beside what covers `cover` px of it. */
const roomBeside = (w: number, cover: number) => w - Math.min(cover, w) - INSETS.left - INSETS.right >= ROOM;
/** A turn's writes land in a burst: the change plays once the Brief has been still this long (a change to the app alone at once: `introOnly`). */
const SETTLE_MS = 450;
/*
 * A website's stage (`stage.site`: its interview film, lib/studio/brief/site-stage.ts) plays its own acts; an app's the film's (lib/studio/brief/stage.ts). The
 * director and the canvas ask these, whichever the stage is.
 */
const actsFor = (prev: Stage, next: Stage, look: { was: string | null; now: string | null }) => (next.site ? siteActsOf(prev, next) : actsOf(prev, next, look));
const introOnlyFor = (prev: Stage, next: Stage) => (next.site ? siteIntroOnly(prev.site ?? next.site, next.site) : introOnly(prev, next));
const filmlessFor = (s: Stage) => (s.site ? siteFilmless(s) : filmless(s));
const blankFor = (s: Stage) => (s.site ? siteBlank(s.site) : blank(s));
const ideaOnlyFor = (s: Stage) => (s.site ? siteIdeaOnly(s.site) : ideaOnly(s));
/** How long the director waits before it plays the change from `prev` to `next`. */
const settleFor = (prev: Stage, next: Stage) => (introOnlyFor(prev, next) ? 0 : SETTLE_MS);
/** How long an act waits for its world to be laid out at most (the camera's longest flight, and the layout). */
const LAND_MS = 3500;
const tokensOf = (s: Stage) => (s.site ? s.site.feel.look?.key ?? null : s.brief?.look ? JSON.stringify(s.brief.look.tokens) : null);
/** The key a node of the world is known by (canvas.tsx `keyOf`). */
const keyOf = (n: World['nodes'][number]) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);

/** A phone's viewport (frame.css: the conversation and the panel are tabs there). */
const PHONE = '(max-width: 760px)';
const onPhone = (cb: () => void) => { const mq = matchMedia(PHONE); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); };
const usePhone = () => useSyncExternalStore(onPhone, () => matchMedia(PHONE).matches, () => false);

/** The keys of an act's own section of the canvas, for the region its camera aims at (the film's scenes and the workflows, the data model, the site map, the look, the demo data). */
const SECTION: Partial<Record<RegionKey, RegExp>> = {
  sitepages: /^spage:/, visitors: /^(visitors|sform:)/, feel: /^feel/,
  intro: /^intro/, roles: /^role:/, workflows: /^(module|state|move|flow|flows|lane):/, data: /^(table|base)/, pages: /^(page|area):/, look: /^look/, demo: /^(counts|demo|person)/,
};
/** The kinds of piece the character shows a change on, the first first. */
const SHOWN = ['intro', 'module:', 'role:', 'state:', 'table:', 'page:', 'move:', 'flow:', 'lane:', 'area:', 'look', 'counts', 'person:', 'spage:', 'visitors', 'sform:', 'feel'];
/** What the character shows of an act with no cues: the first piece that arrived, changed or left in the act's own section (`keys`: the canvas's, as it landed), else the piece it aims at. */
function showOf(aim: CameraAim, keys: string[]): string | null {
  const region = regionOf(aim), re = region && region !== 'storyboard' ? SECTION[region] : undefined, own = re ? keys.filter((k) => re.test(k)) : [];
  const first = SHOWN.map((p) => own.find((k) => k.startsWith(p))).find(Boolean);
  return first ?? (aim !== 'fit' && 'key' in aim ? aim.key : aim !== 'fit' && aim.focus && aim.region === 'data' ? `table:${aim.focus}` : null);
}
/** The piece a cue shows its change on: what landed in its piece (a workflow's new state, a move that changed) once that is drawn, else the piece itself. */
function cueOn(c: Cue, act: Act, keys: string[]): string {
  const drawn = (k: string) => !(k in act.reveal) || act.reveal[k] <= c.at;
  const own = keys.filter((k) => k !== c.key && standOf(k) === c.key && drawn(k));
  return SHOWN.map((p) => own.find((k) => k.startsWith(p))).find(Boolean) ?? c.key;
}

/** What a director is told besides its target. */
export type DirectorOpts = {
  /** The canvas's clock (the Build view's is the theater's); waits are in real time. */
  now?: () => number;
  /** The character with the camera (see `useDirector`), with what it says there: a cue's words. */
  onShow?: (key: string | null, spark: boolean, words?: string) => void;
  /** Where the first play starts from instead of the target as it is (`filmless`: a Brief that is only its idea plays its app at once, from nothing). */
  from?: Stage;
  /**
   * Studio is writing now (a run streaming: more changes are coming). Between plays the camera stays on the last change (no rest), and a change to the app's
   * scene once the film has moved on from it is drawn in place (`calm`); a moment after Studio is done (`WORK_TAIL`, its last writes still landing) the
   * camera rests where the film left it.
   */
  working?: boolean;
  /**
   * At rest a workflow framed close widens to its module's whole card, when the act that drew it went to that card (the Brief view's film: its last workflow
   * close up leaves the card cut by the pane's edge). Without it the camera rests on exactly what the play left it on.
   */
  wide?: boolean;
};
/** A piece framed close inside a module's card: a workflow, its states and moves, the card's quick actions. */
const CLOSE = /^(flow|state|move|flows):/;
/** The module's card (`lane:<key>`) a piece framed close is in: the card of its quick actions, else the card the film puts its workflow in (none: not known). */
function laneOf(key: string, s: Stage): string | null {
  const [kind, id = ''] = key.split(':');
  if (kind === 'flows') return id && id !== 'other' ? `lane:${id}` : null;
  const m = filmIn(s)?.flows[id]?.module;
  return m ? `lane:${m}` : null;
}
/** Studio counts as still writing this long after its run ends: the run's last writes land (and play) after it says it is done. */
const WORK_TAIL = 2500;
/** True while `on`, and `ms` after it ends. */
function useTail(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(on);
  if (on && !late) setLate(true);
  useEffect(() => {
    if (on || !late) return;
    const t = setTimeout(() => setLate(false), ms);
    return () => clearTimeout(t);
  }, [on, late, ms]);
  return on || late;
}

/**
 * Plays each change of `target` as acts (lib/studio/brief/stage.ts `actsOf`), one after another, and says what the canvas is given meanwhile (the Brief view's,
 * and the Build view's for a change to the plan's workflows and tables). `onShow` moves the character with the camera (components/studio/theater/show.ts): as an
 * act begins, the piece it goes to (`spark` false: it goes over as the camera brings it into view; null: none, it leaves the piece it was on); as the act plays,
 * at each of its cues, the piece the cue is on with the cue's words (`spark`: its spark is thrown at it, then it stands there; an act with no cues: the piece
 * that changed, as its world lands); null once the canvas is at rest again. Not held while Studio works: each change plays as it lands. `scene`: the film's scene
 * playing. At rest the camera stays where the play left it (`rest`: its last aim). `replay` plays the target again from nothing, `skip` ends what plays with
 * every piece drawn. `now`: the canvas's clock (the Build view's is the theater's); waits are in real time.
 *
 * The camera is calm: it goes only where the change being played is (`calm`). While Studio writes (`working`) it stays on the last change between plays,
 * and a change to the app's scene once the film has moved on from it (a line rewritten, a chip, as the modules are written) is drawn there in place, the
 * camera not sent back to Step 1 and on again: it goes back only for a change to the app alone with nothing else playing and Studio done. Acts one after
 * another on the same piece are one.
 */
export function useDirector(target: Stage, detail: Detail, reduced: boolean, paused: boolean, opts: DirectorOpts = {}) {
  const working = useTail(!!opts.working, WORK_TAIL);
  const [shown, setShown] = useState(() => opts.from ?? target);
  const [aim, setAim] = useState<CameraAim>('fit');
  // where the camera rests once a play is over: where the play left it (what the canvas frames at rest when the whole world is too small to read)
  const [rest, setRest] = useState<CameraAim | undefined>(undefined);
  const [reveal, setReveal] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState(false);
  const [scene, setScene] = useState<FilmScene | SiteScene | null>(null);
  const [again, setAgain] = useState(0);
  const played = useRef(opts.from ?? target);
  const playedLook = useRef(tokensOf(target));
  const latest = useRef({ target, detail, reduced, paused, opts, working });
  latest.current = { target, detail, reduced, paused, opts, working };
  const busy = useRef(false);
  const landed = useRef<((at: number, keys: string[]) => void) | null>(null);
  const run = useRef(0);   // a newer run (or leaving) ends what an older one waits on
  const shownRef = useRef(shown);
  const aimed = useRef<CameraAim | null>(null);   // where the play sent the camera last
  const eager = useRef(!!opts.from);   // the first play starts at once: an idea-only Brief's app plays as Studio reads

  // the module's card the act playing last sent the camera to (`lane:<key>`, its whole card): a workflow of it framed close rests on the card
  const card = useRef<string | null>(null);
  // every wait a play has under way (a cue, an aim, an act's length, the world it waits for, the next play): all let go with the director
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = (ms: number, f: () => void) => { const id = setTimeout(() => { timers.current.delete(id); f(); }, ms); timers.current.add(id); };
  const wait = (ms: number) => new Promise<void>((done) => later(ms, done));

  const give = (s: Stage) => { shownRef.current = s; setShown(s); };
  // (an act's closing 'fit' never takes the camera off the change it is on: the whole world's frame starts at Step 1, and a flight there and back read as
  // the camera wandering. The camera goes only where a change is; at rest it stays where the film left it, `toRest`)
  const point = (a: CameraAim) => {
    if (a === 'fit' && aimed.current) return;
    aimed.current = a;
    if (a !== 'fit') card.current = 'key' in a && /^(lane|module):/.test(a.key) ? `lane:${a.key.slice(a.key.indexOf(':') + 1)}` : 'key' in a && CLOSE.test(a.key) ? card.current : null;
    setAim(a);
  };
  /**
   * At rest: the camera stays where the play left it (`rest`, what `fit` frames then), in the same scene. A workflow framed close (its card cut by the pane's
   * edge, the people who work in it and its quick actions out of sight) widens to its module's whole card: the card the act went to, else the one the film
   * puts that workflow in (an answer that added a workflow to a card drawn before goes to the workflow alone). The canvas frames it from its head.
   */
  const toRest = () => {
    const a = aimed.current;
    const wide = latest.current.opts.wide && !!a && a !== 'fit' && 'key' in a && CLOSE.test(a.key) ? card.current ?? laneOf(a.key, shownRef.current) : null;
    if (a) setRest(wide ? { key: wide } : a);
    setAim('fit');
  };
  const play = useCallback(async () => {
    const { target: next, reduced: still_, paused: p } = latest.current;
    if (busy.current || p || next === played.current) return;
    eager.current = false;
    const prev = played.current;
    const look = tokensOf(next);
    // (the camera has moved on from the app's scene: a change to it is drawn in place, `calm`)
    const away = !!aimed.current && regionOf(aimed.current) !== 'intro';
    const acts = calm(actsFor(prev, next, { was: playedLook.current, now: look }), { away, working: latest.current.working });
    played.current = next;
    if (look) playedLook.current = look;
    if (!acts.length) { give(next); setPlaying(false); return; }   // (a replay with nothing to play is over)
    busy.current = true;
    setPlaying(true);
    const id = ++run.current;
    const now = () => latest.current.opts.now?.() ?? performance.now();
    const show = (k: string | null, spark: boolean, words?: string) => latest.current.opts.onShow?.(k, spark, words);
    for (const act of still_ ? still(acts) : acts) {
      card.current = null;   // (a card is the one its own act goes to: a later act about one workflow keeps to that workflow)
      // what the act times is hidden until its world is on the canvas, then drawn in on its own clock
      setReveal(Object.fromEntries(Object.keys(act.reveal).map((k) => [k, Number.POSITIVE_INFINITY])));
      const reshaped = reshapes(shownRef.current, act.stage, latest.current.detail);
      const land = reshaped ? new Promise<[number, string[]]>((done) => { landed.current = (at, keys) => done([at, keys]); later(LAND_MS, () => done([now(), []])); }) : Promise.resolve<[number, string[]]>([now(), []]);
      point(act.aim);
      give(act.stage);
      // as it begins: the scene it plays, and the piece the character goes over to as the camera brings it in
      const lead = act.cues?.find((c) => !c.aim);
      setScene(lead?.scene ?? sceneOf(act.aim));
      show(lead?.key ?? showOf(act.aim, []), false);
      const [at, keys] = await land;
      if (run.current !== id) return;   // (a play ended by a newer one, or by Skip: what waits for the world now is the newer's)
      landed.current = null;
      const real = performance.now();
      setReveal(Object.fromEntries(Object.entries(act.reveal).map(([k, t]) => [k, at + t])));
      // the camera is there and the change is playing: the character shows it, cue by cue with their words (an act with none: what changed in its section)
      if (act.cues?.length) {
        for (const c of act.cues) {
          later(Math.max(0, real + c.at - performance.now()), () => {
            if (run.current !== id) return;
            if (c.scene) setScene(c.scene);
            show(cueOn(c, act, keys), true, c.say);
          });
        }
      } else show(showOf(act.aim, keys), true);
      for (const [t, a] of act.aims) later(Math.max(0, real + t - performance.now()), () => { if (run.current === id) point(a); });
      await wait(Math.max(0, real + act.ms - performance.now()));
      if (run.current !== id) return;
    }
    // the character leaves the piece it was on. While Studio still writes the camera stays on the last change (the next change flies on from there); once
    // it is done the camera rests where the play left it (no flight back to the whole: the effect below)
    setScene(null);
    show(null, false);
    busy.current = false;
    setPlaying(false);
    if (!latest.current.working) toRest();
    // the Brief changed again while this played: that is played next
    if (latest.current.target !== played.current) later(settleFor(played.current, latest.current.target), () => void play());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `later` and `wait` only keep their timers in a ref
  }, []);

  // a turn's writes land in a burst: play once the Brief has held still a moment (and not while an answer is being previewed); the first of an idea-only Brief,
  // and a change to the app alone, at once
  useEffect(() => {
    if (busy.current || paused) return;
    const t = setTimeout(() => void play(), eager.current ? 0 : settleFor(played.current, target));
    return () => clearTimeout(t);
  }, [target, paused, play]);
  useEffect(() => () => { ++run.current; }, []);
  useEffect(() => {
    const waits = timers.current;
    return () => { for (const id of waits) clearTimeout(id); waits.clear(); };
  }, []);
  // Studio done and the film idle: the camera rests where the film left it
  useEffect(() => { if (!working && !busy.current) toRest(); }, [working]);
  /** The target as it is now was seen already (an answer's preview that was picked, a run the Build view opens): it is what the canvas has, with nothing to play. Says whether there was a change. */
  const adopt = useCallback((): boolean => {
    const { target: next } = latest.current;
    if (busy.current || next === played.current) return false;
    const acts = actsFor(played.current, next, { was: playedLook.current, now: tokensOf(next) });
    if (acts.length) setRest(acts[0].aim);   // (at rest the canvas frames where it changed, as after a change it played)
    played.current = next;
    const look = tokensOf(next);
    if (look) playedLook.current = look;
    give(next);
    return acts.length > 0;
  }, []);
  /** What plays (or a replay waiting for its first act) ends at once: every piece drawn, the camera where it is (at rest there), the character off the piece it was on. */
  const skip = useCallback(() => {
    if (!busy.current && latest.current.target === played.current) return;
    ++run.current;
    busy.current = false;
    landed.current = null;
    const next = latest.current.target;
    played.current = next;
    const look = tokensOf(next);
    if (look) playedLook.current = look;
    give(next);
    setReveal({});
    if (aimed.current) setRest(aimed.current);
    setAim('fit');
    setScene(null);
    setPlaying(false);
    latest.current.opts.onShow?.(null, false);
  }, []);
  /**
   * The film again, from nothing: the target is played whole, as a new project's is. It is playing from now (`playing`): the canvas stays drawn while its first
   * act is staged (BriefCanvas: the foot, and its button, now Skip, stay where they are), and given the film with nothing of it for a render, so the act waits
   * for the world to be laid out again, the camera on the app first, every piece hidden until its time.
   */
  const replay = useCallback(() => {
    ++run.current;
    busy.current = false;
    landed.current = null;
    aimed.current = null;
    card.current = null;
    const from = filmlessFor(latest.current.target);
    played.current = from;
    give(from);
    setReveal({});
    setRest(undefined);
    setAim('fit');
    setScene(null);
    setPlaying(true);
    latest.current.opts.onShow?.(null, false);
    setAgain((n) => n + 1);
  }, []);
  // (played once the render that let the last film go is on the page)
  useEffect(() => { if (again) void play(); }, [again, play]);

  return {
    shown, aim, rest, reveal, playing, scene, adopt, skip, replay, active: () => busy.current,
    /** A world is on the canvas: the act waiting for it (if one is) starts. Says whether one was. */
    onApply: (at: number, keys: string[]) => { const f = landed.current; f?.(at, keys); return !!f; },
  };
}

/** Where the camera is aimed, in a word (`fit`, `region:data`, `flow:appointmentFlow`, `data:Appointment`): the checks read it (`data-aim`, on the Build view's canvas too). */
export const aimWords =(a: CameraAim) => (a === 'fit' ? 'fit' : 'key' in a ? a.key : a.focus ? `${a.region}:${a.focus}` : `region:${a.region}`);
/** The regions as the buttons at the canvas's foot name them: the film's scenes, then what the Build view's world has besides. */
const REGIONS: [RegionKey, string][] = [['intro', 'App'], ['roles', 'Roles'], ['workflows', 'Modules'], ['data', 'Data model'], ['pages', 'Site map'], ['look', 'Look'], ['demo', 'Demo data']];
/** A website's film's scenes, as the foot names them. */
const SITE_REGIONS: [RegionKey, string][] = [['intro', 'Site'], ['sitepages', 'Pages'], ['visitors', 'Visitors'], ['feel', 'Feel']];
const isFilm = (k: string): k is FilmScene | SiteScene => (FILM_SCENES as readonly string[]).includes(k) || isSiteScene(k);
/** The region an aim is in (the whole world: `storyboard`). */
function regionOf(a: CameraAim): RegionKey | 'storyboard' | null {
  if (a === 'fit') return null;
  if (!('key' in a)) return a.region;
  const kind = a.key.split(':')[0];
  // (a website's film: its page cards, what visitors do and its forms, how it feels)
  if (kind === 'spage') return 'sitepages';
  if (kind === 'visitors' || kind === 'sform') return 'visitors';
  if (kind === 'feel') return 'feel';
  return kind === 'intro' ? 'intro' : kind === 'role' ? 'roles'
    : kind === 'module' || kind === 'flow' || kind === 'state' || kind === 'move' || kind === 'flows' || kind === 'lane' ? 'workflows' : kind === 'table' || kind === 'rel' || kind === 'base' ? 'data'
    : kind === 'page' || kind === 'area' ? 'pages' : kind === 'look' ? 'look' : kind === 'counts' || kind === 'demo' || kind === 'person' ? 'demo' : null;
}
/** The film's scene an aim is on (none for the rest of the world). */
const sceneOf = (a: CameraAim): FilmScene | SiteScene | null => { const r = regionOf(a); return r && isFilm(r) ? r : null; };
/** The piece an element is part of (a note: the piece it is about). */
const pointedAt = (t: Element) => t.closest<HTMLElement>('[data-note]')?.dataset.of ?? t.closest('[data-key]')?.getAttribute('data-key') ?? null;

/** A key as a CSS attribute selector. */
const sel = (k: string) => `[data-key="${CSS.escape(k)}"]`;
/** A length on screen, whatever the camera's zoom (`--cv-z`, written by the notes' layer). */
const px = (n: number) => `calc(${n}px / var(--cv-z, 1))`;
/**
 * What each mark looks like: on a piece, and on a line (its stroke); the same on screen at any zoom. Lit and hot (a sentence pointing at it, a spark landed
 * on it) are steps of the neutral surface under the piece, never a coloured edge; an answer's preview is drawn dashed in muted ink, what it would take away
 * dashed and faint.
 */
const LOOK: Record<'lit' | 'hot' | Mark, [string, string]> = {
  lit: ['background-color: var(--surface-hover); --station-bg: var(--surface-hover);', `stroke-width: ${px(4.5)};`],
  hot: ['background-color: color-mix(in oklab, var(--text) 8%, var(--card)); --station-bg: color-mix(in oklab, var(--text) 8%, var(--card));', `stroke-width: ${px(4.5)};`],
  ghost: [`outline: ${px(1.5)} dashed var(--text-muted); outline-offset: ${px(3)}; opacity: 0.72;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.72;`],
  gone: [`outline: ${px(1.5)} dashed var(--line-strong); outline-offset: ${px(3)}; opacity: 0.38;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.38;`],
};
/** A workflow's card lit or hot keeps its ground (its stations' names are set on it): its hairline steps and it lifts a little. */
const CARD = 'border-color: var(--line-strong); box-shadow: var(--shadow-md);';
/**
 * The film's backdrops, the app's scene and a part's lane, are never lit or hot: the pointer anywhere on them (or a change to the app's words) would step
 * their whole ground, as it would a region's (theater/inspect.tsx `mark` keeps them clear the same way). Their sentences are still lit in the brief.
 */
const backdrop = (k: string) => k === 'intro' || k.startsWith('lane:');
function marksCss(marks: [string, keyof typeof LOOK][]): string {
  return marks.filter(([k, m]) => !(backdrop(k) && (m === 'lit' || m === 'hot')))
    .map(([k, m]) => `.s-brief-canvas ${sel(k)}:not(g){${k.startsWith('flow:') && (m === 'lit' || m === 'hot') ? CARD : LOOK[m][0]}--mark:${m}}.s-brief-canvas g${sel(k)}>path[data-line]{${LOOK[m][1]}}.s-brief-canvas g${sel(k)}{--mark:${m}}`).join('\n');
}

/** The open questions' notes on their pieces: a pin far off, its words close up; the one being asked brighter. Several on one piece are one note that counts them. */
function Notes({ world, brief, open, box, onNear }: { world: World; brief: Brief | SiteBrief; open: AskedQuestion | null; box: React.RefObject<HTMLDivElement | null>; onNear: (near: boolean) => void }) {
  const { zoom } = useViewport();
  // the marks keep their size on screen too (`px`)
  useEffect(() => { box.current?.style.setProperty('--cv-z', String(zoom || 1)); }, [zoom, box]);
  const near = zoom >= 0.5;
  useEffect(() => { onNear(near); }, [near, onNear]);
  const at = useMemo(() => new Map(world.nodes.map((n) => [keyOf(n), n])), [world]);
  const groups = useMemo(() => {
    const by = new Map<string, Note[]>();
    // (an app's open questions only: a website's film has no notes)
    if ('app' in brief) for (const n of notesOf(brief, open, (k) => at.has(k))) by.set(n.key, [...(by.get(n.key) ?? []), n]);
    return [...by.values()];
  }, [brief, open, at]);
  return (
    <>
      {groups.map((ns) => {
        const [n] = ns, node = at.get(n.key)!, asking = ns.some((x) => x.asking);
        const text = ns.map((x) => x.text).join(' · ');
        // far off a pin on the piece's top right corner, close up its words on the top edge at the right
        const x = node.position.x + node.width - (near ? 20 : 0), y = node.position.y;
        return (
          <div
            key={n.id} className="s-cv-note" role="note" tabIndex={0} aria-label={text} data-tip={text} data-note={n.id} data-notes={ns.map((q) => q.id).join(' ')}
            data-of={n.key} data-asking={asking ? '' : undefined} data-near={near ? '' : undefined}
            style={{ transform: `translate(${x}px, ${y}px) scale(${1 / zoom}) translate(${near ? -100 : -50}%, -50%)` }}
          >
            <span className="s-cv-note__q" aria-hidden />
            <span className={near ? 's-cv-note__t' : 'k-sr'}>{n.label}</span>
            {ns.length > 1 && <span className="s-cv-note__n k-num" aria-hidden>{ns.length}</span>}
          </div>
        );
      })}
    </>
  );
}

export const BriefCanvas = forwardRef<BriefCanvasApi, Props>(function BriefCanvas({ stage: real, preview, brief, open, detail, onLight, onPress, empty, onShow, over, narrow: narrowAs, reduced: stillAs, reading }, ref) {
  const asked = useReducedMotion(), phone = usePhone();
  const reduced = stillAs ?? asked, narrow = narrowAs ?? phone;
  // a preview holds the canvas still, and so does the first world laid out after it (it is the real one coming back). A preview that ends because its answer
  // was picked leaves the Brief with what it showed: its pieces are real now, and nothing is played again; the world makes room for them where they belong
  const [after, setAfter] = useState(false);
  const was = useRef(!!preview);
  // a film played again from nothing has nothing drawn to fly over: the camera cuts to its first scene (no long flight across an empty canvas before the film
  // starts) until the first act's world is on the canvas, and at most `LAND_MS`
  const [cut, setCut] = useState(false);
  useEffect(() => {
    if (!cut) return;
    const t = setTimeout(() => setCut(false), LAND_MS);
    return () => clearTimeout(t);
  }, [cut]);
  const held = useRef(false);   // the person holds the camera (`taken`, below): the character does not go where it does not fly
  // a Brief that is only its idea (a new project): its app plays at once, from a canvas with nothing on it
  const [from] = useState(() => (ideaOnlyFor(real) ? filmlessFor(real) : undefined));
  const director = useDirector(real, detail, reduced, !!preview, { onShow: (k, spark, words) => { if (spark || !k || !held.current) onShow?.(k, spark, words); }, from, working: reading, wide: true });
  const { shown, aim, rest, reveal, playing, scene, adopt, onApply } = director;
  useEffect(() => {
    const ended = was.current && !preview;
    was.current = !!preview;
    if (!ended || adopt()) return;
    setAfter(true);
    const t = setTimeout(() => setAfter(false), 1500);   // a world that is laid out the same is not laid out again
    return () => clearTimeout(t);
  }, [preview]);
  const box = useRef<HTMLDivElement>(null);
  // the canvas is drawn while the stage draws anything (or a preview does), and through the render a replay starts from nothing in (it is playing then): the
  // world, the foot and the button pressed stay where they are
  const bare = blankFor(shown), shape = !bare || !!preview || playing;
  // (a phone's world: its scenes one under another)
  const input = useMemo(() => ({ ...(preview?.stage ?? shown), narrow }), [preview, shown, narrow]);
  // what is drawn over an edge (the Brief drawer): how much of the canvas it covers, and, while a frame worth reading is left beside it, the frame the camera
  // keeps to. The canvas is measured only while something is over it, and a measure is kept only when it changes one of those two: a pane resized under the
  // drawer (a drag, the window) draws nothing here again, and one with nothing over it is not measured at all
  const px = over?.px ?? 0;
  const [seen, setSeen] = useState<{ px: number; w: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !px) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      setSeen((s) => (s && s.px === px && Math.min(px, s.w) === Math.min(px, w) && roomBeside(s.w, px) === roomBeside(w, px) ? s : { px, w }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [px, shape]);   // (the canvas's element is drawn exactly while there is a shape)
  // (a new width is framed with the last measure until the canvas is measured under it, a frame later: it rarely tells another story)
  const w = px && seen ? seen.w : 0, cover = Math.min(px, w), room = cover > 0 && roomBeside(w, cover), edge = over?.side ?? 'right';
  const clear = useMemo(() => (room ? { ...INSETS, [edge]: cover + INSETS[edge] } : undefined), [room, cover, edge]);
  // a region the person picked at the foot: the camera's until the director moves it on
  const [picked, setPicked] = useState<CameraAim | null>(null);
  const aimKey = aimWords(aim);
  useEffect(() => { setPicked(null); }, [aimKey]);
  const camera = picked ?? aim;
  // the person moved the camera themselves: it stays there until they press a region (a change plays where it is, and the camera stays)
  const [taken, setTaken] = useState(false);
  held.current = taken;
  // the buttons at the foot: each of the film's scenes the stage draws, there before it is written (locked until then); the rest of the world's once drawn.
  // (A replay's first render has nothing of the film yet: its scenes are the Brief's, never locked for a frame)
  const told = playing && bare ? real : input;
  const foot = useMemo(() => {
    if (told.site) {
      // a website's film: its four scenes, each locked until it is written
      const x = siteCanvasPieces(told.site), keys = [...x.keys()];
      const has: Partial<Record<RegionKey, boolean>> = { intro: x.has('intro') && !!told.site.intro.name, sitepages: keys.some((k) => k.startsWith('spage:')), visitors: x.has('visitors') || keys.some((k) => k.startsWith('sform:')), feel: x.has('feel') };
      return SITE_REGIONS.map(([k, label]) => ({ k, label, written: !!has[k] }));
    }
    const x = sectionsOf(told);
    const has: Partial<Record<RegionKey, boolean>> = {
      intro: !!x.intro, roles: x.roles.size > 0, workflows: x.modules.size > 0 || x.flows.size > 0 || x.lists.size > 0, data: x.tables.size > 0, pages: x.pages.size > 0,
      look: !!told.regions?.includes('look'), demo: !!told.regions?.includes('demo'),
    };
    return REGIONS.filter(([k]) => (isFilm(k) ? !told.regions || told.regions.includes(k) : has[k])).map(([k, label]) => ({ k, label, written: !!has[k] }));
  }, [told]);
  // pressed: the scene the camera is on; at rest, the one it rests on (else the first written, which the canvas frames)
  const there = regionOf(camera === 'fit' ? rest ?? { region: foot.find((f) => f.written)?.k ?? (input.site ? 'intro' : 'workflows') } : camera);
  // the canvas's own accent (the Build view's look scene washing it into the app's) only where it draws a look made for the Brief; the film's app wears the
  // app's colours on its own card (theater/film-nodes.tsx: `--app-*` once its look is made, the project's accent before, `--app-seed`)
  const live = useMemo(() => ({ accent: (!input.regions || input.regions.includes('look')) && !!input.brief?.look }), [input]);
  // the project's accent (its tile's on Home: picked from its slug), for the app's card before its look is made
  const slug = useParams<{ slug?: string }>()?.slug;
  const qc = useQueryClient();
  const seed = (slug ? qc.getQueryData<Project>(keys.project(slug))?.accent : undefined) ?? accentFor(slug || real.name);
  const [lit, setLit] = useState<string[]>([]);
  const [hot, setHot] = useState<string[]>([]);
  // (the handle is made once: what it reads of the director, it reads as it is when asked)
  const dir = useRef(director);
  useLayoutEffect(() => { dir.current = director; });
  useImperativeHandle(ref, () => ({
    root: () => box.current?.querySelector<HTMLElement>('.theater') ?? null,
    piece: (k) => box.current?.querySelector<HTMLElement>(`${sel(k)}:not(g)`) ?? null,
    light: (keys) => setLit((was) => (was.join(' ') === keys.join(' ') ? was : keys)),
    heat: (k, on) => setHot((was) => (on ? (was.includes(k) ? was : [...was, k]) : was.filter((x) => x !== k))),
    replay: () => { setTaken(false); setPicked(null); setCut(true); dir.current.replay(); },
    playing: () => dir.current.active(),
  }), []);

  // the pointer on a piece (or a note) says which; off the canvas, none
  const pointed = useRef<string | null>(null);
  const point = (k: string | null) => { if (k !== pointed.current) { pointed.current = k; onLight(k); } };
  const css = useMemo(() => marksCss([
    ...Object.entries(preview?.marks ?? {}) as [string, Mark][],
    ...lit.map((k): [string, 'lit'] => [k, 'lit']),
    ...hot.map((k): [string, 'hot'] => [k, 'hot']),
  ]), [preview, lit, hot]);
  const [near, setNear] = useState(false);
  const overlay = useCallback((w: World) => <Notes world={w} brief={brief} open={open} box={box} onNear={setNear} />, [brief, open]);
  // far off, the canvas is a miniature: the character does not stand on its pieces (its body would cover their words). Their perch comes back close up
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const PERCH = 'data-cinder-perch', FAR = 'data-cinder-perch-far';
    if (near) { for (const p of el.querySelectorAll(`[${FAR}]`)) { p.setAttribute(PERCH, p.getAttribute(FAR) ?? ''); p.removeAttribute(FAR); } return; }
    const strip = () => { for (const p of el.querySelectorAll(`[${PERCH}]`)) { p.setAttribute(FAR, p.getAttribute(PERCH) ?? ''); p.removeAttribute(PERCH); } };
    strip();
    const mo = new MutationObserver(strip);
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: [PERCH] });
    return () => mo.disconnect();
  }, [near, shape]);

  // the film's button: Skip while the film plays (or is about to: a replay starting), else Play the film again once more than the app is written. One element
  // whichever it says, so the keyboard's focus stays on it as it turns into the other; when it goes while it has the focus (Skip, or the end, of a film that is
  // only its app: there is no Play the film again for that) the focus goes to the scene the camera is on, never to the page
  const film = playing ? 'skip' : foot.some((f) => f.written && f.k !== 'intro') ? 'again' : null;
  const filmBtn = useRef<HTMLButtonElement>(null), feet = useRef<HTMLDivElement>(null), filmFocus = useRef(false);
  useLayoutEffect(() => {
    if (!filmFocus.current || filmBtn.current) return;
    filmFocus.current = false;
    const a = document.activeElement;
    if (!a || a === document.body) feet.current?.querySelector<HTMLElement>('.k-seg__item[aria-pressed="true"]')?.focus({ preventScroll: true });
  });

  // what plays, said (polite): kept on the page whatever is drawn (the ground before a new project's first act too), so each scene is told as it begins
  const playingWords = scene ? [...REGIONS, ...SITE_REGIONS].find(([k]) => k === scene)?.[1] : null;
  const said = <p className="k-sr" aria-live="polite">{playingWords ? `Playing: ${playingWords}` : ''}</p>;
  if (!shape) return <>{empty}{said}</>;
  return (
    <>
      <div
        // (`data-there`: the film's scene the camera is on, its glow lit behind it: app/globals.css `.world-aura`)
        ref={box} className="s-brief-canvas" data-aim={aimKey} data-scene={scene ?? undefined} data-there={there && isFilm(there) ? there : undefined} data-reading={reading ? '' : undefined}
        style={{ ['--app-seed' as string]: seed, ...(cover ? { [edge === 'left' ? '--s-brief-over-left' : '--s-brief-over']: `${cover}px` } : {}) } as CSSProperties}
        onPointerOver={(e) => point(pointedAt(e.target as Element))}
        onPointerLeave={() => point(null)}
        onFocus={(e) => point(pointedAt(e.target as Element))}
        onBlur={() => point(null)}
      >
        <style>{css}</style>
        <Canvas
          input={input} detail={detail} reveal={reveal} camera={camera} rest={rest} keep follow={!taken} onTakeOver={() => setTaken(true)} insets={narrow ? PHONE_INSETS : INSETS} live={live} reduced={reduced} still={!!preview || after} cut={cut}
          // (a module's card, and the modules whole, framed down to `CARDS_WHOLE`: in a narrow pane its right column, the people and the quick actions, stays in view)
          cardsFloor={CARDS_WHOLE}
          clear={clear}
          // the real world back: held a frame or two longer, so its camera cuts to it rather than flying
          // (and a film played again from nothing: once its first act has its world, the camera flies again)
          onApply={(at, keys) => { if (after && !preview) requestAnimationFrame(() => requestAnimationFrame(() => setAfter(false))); if (onApply(at, keys) && cut) requestAnimationFrame(() => setCut(false)); }} overlay={overlay} onPress={(k) => onPress(k)}
        />
        {/* the foot (brief-film.css): the scenes, then Skip while the film plays or Play the film again at rest */}
        <div ref={feet} className="s-brief-canvas__foot">
          <Seg label="Show on the canvas" size="sm" className="s-brief-canvas__regions">
            {foot.map(({ k, label, written }) => (
              <SegItem key={k} pressed={there === k} live={scene === k} locked={written ? null : 'Not written yet'} onClick={() => { setPicked({ region: k }); setTaken(false); }}>{label}</SegItem>
            ))}
            <SegItem pressed={there === 'storyboard'} onClick={() => { setPicked({ region: 'storyboard' }); setTaken(false); }}>Overview</SegItem>
          </Seg>
          {film && (
            <button
              ref={filmBtn} type="button" className="k-btn k-btn--secondary k-btn--sm s-brief-canvas__film" aria-label={film === 'again' ? 'Play the film again' : undefined}
              // (taken out of the page with the focus, a button may say it lost it: the focus is still its to give)
              onFocus={() => { filmFocus.current = true; }} onBlur={(e) => { if (e.currentTarget.isConnected) filmFocus.current = false; }}
              onClick={film === 'skip' ? () => director.skip() : () => { setTaken(false); setPicked(null); setCut(true); director.replay(); }}
            >
              <span className="k-btn__label">
                {film === 'skip' ? <><Icon name="arrow-right" size="sm" />Skip</> : <><Icon name="arrow-counter-clockwise" size="sm" /><span className="s-brief-canvas__film-words">Play the film again</span></>}
              </span>
            </button>
          )}
        </div>
      </div>
      {said}
    </>
  );
});
