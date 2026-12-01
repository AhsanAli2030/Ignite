'use client';

/**
 * The live window (the Approve design §4, "The live window"): the REAL running app, in one framed iframe, at the page that most recently became live
 * (lib/studio/theater/live-pages.ts says which pages are, and which one comes next), signed in as a demo person who may open it. Never a screenshot,
 * never the "This page is being written." stub.
 *
 * `useLiveWindow(stage, project)` is the Pages Studio's (views/pages-studio.tsx): the running app's address (the newest build's `build.app`, else the
 * project's preview), the live pages, the page shown and the one pinned (`pin`: a tile pressed; null follows the build again), and the demo people.
 * `LiveWindow` draws it: a glass browser frame whose bar has the page and its address, who is signed in (and a switch to anyone else, in place, through
 * the app's own sign-in: bridge v4), Follow the build, Desktop or Phone, and Open in a new tab; its body the app at 1280×800 (a phone 390×844), scaled to
 * fit.
 *
 * It never shows a page being drawn: it has two frames, one on screen and one behind it. The next page opens in the one behind (signed in as whoever may
 * open it, or only moved there) while the page on screen stays as it is, and the two change places once the app says the page is drawn (`painted`); then
 * "Now showing …", and it stays its while. A page that isn't drawn in time is passed over. An app built before it said `painted` counts as drawn when
 * it gets there, or after 12 s. Switching who is signed in by hand happens on screen, under a frosted cover. Before the app answers it says the app starts with the first page; while it starts, a skeleton; an app that stopped
 * answering is asleep (Wake it) or restarting. After the person moves around in the frame themselves, following waits 10 s (the App view's pause).
 * The password goes only to the app's own origin, by postMessage (workspace/bridge.ts): never into an address, never into a log.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { Brief, DemoLogin } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Menu, MenuItem, MenuSep } from '@/components/kiln/menu';
import { Seg, SegItem } from '@/components/kiln/seg';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useChange } from '@/components/studio/thread/change';
import { useAnswering, useBridge } from '@/components/studio/workspace/bridge';
import type { Project } from '@/lib/mock/studio/schemas';
import { buildsSeen } from '@/lib/studio/theater/fold';
import { LiveFollow, appOf, blockedOf, inAppOf, livePages, needOf, shotsOf, type LivePage, type Need } from '@/lib/studio/theater/live-pages';
import { roleBook, roleVars, toneOf, type RoleBook } from '@/lib/studio/theater/roles';
import { cn } from '@/lib/utils';
import type { BuildStage } from './build-canvas';
import './live-window.css';

/* ---------- the state: what the window shows ---------- */

/** What the window can tell the follow policy (live-pages.ts `LiveFollow`): who is signed in in the frame, that the person moved around in it, that the page it was sent to is on screen. */
export type LiveLink = { setWho: (who: string | null) => void; touch: () => void; shown: (pageId: string) => void; skip: (pageId: string) => void };

/** What the window's frame says to the panels beside it (views/demo-logins.tsx): who is signed in there ('' nobody, null not known yet), and whether it can sign someone in from here now (the app answers in it, and was built with the link that can). */
export type FrameSnap = { who: string | null; can: boolean };

/**
 * The window's frame, for the panels beside it: what it says (FrameSnap; React reads it with useFrame) and `viewAs`, which signs the frame in as a demo person, in
 * place, through the app's own sign-in, as the window's account menu does. Made once by useLiveWindow; the window keeps it told, and answers `viewAs` while it is there.
 */
export class FrameLink {
  private snap: FrameSnap = { who: null, can: false };
  private subs = new Set<() => void>();
  /** The window's own account switch, while a window is there. */
  private asker: ((login: DemoLogin) => void) | null = null;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.snap;
  set(s: FrameSnap) {
    if (s.who === this.snap.who && s.can === this.snap.can) return;
    this.snap = s;
    this.subs.forEach((f) => f());
  }
  /** The window answers View here with its own account switch, until the function this returns is called (it is gone). */
  answer(f: (login: DemoLogin) => void): () => void {
    this.asker = f;
    return () => {
      if (this.asker !== f) return;
      this.asker = null;
      this.set({ who: null, can: false });
    };
  }
  /** Signs the window's frame in as this person, in place; false when no window can (it isn't there, or its app can't be signed in from here). */
  viewAs = (login: DemoLogin): boolean => {
    if (!this.asker || !this.snap.can) return false;
    this.asker(login);
    return true;
  };
}

/** What the live window's frame says now (who is signed in there, whether it can sign someone in). */
export const useFrame = (link: FrameLink): FrameSnap => useSyncExternalStore(link.subscribe, link.snapshot, link.snapshot);

export type LiveWindowState = {
  /** The running app, from the newest build's build.app (else project.preview.webUrl); null until it answers. */
  webUrl: string | null;
  /** Page ids live now: a build.shot was taken AND the page is still ready (never 'ready' alone: it may be a stub or a cold compile); once the run passed, every ready page. */
  live: ReadonlySet<string>;
  /** The page id the window shows (or is opening). */
  showing: string | null;
  /** The page the person pinned; null = following the build. */
  pinned: string | null;
  pin: (pageId: string | null) => void;
  /** build.app.logins → project.preview.logins → spec.seed.demo → the Brief's demo rows (demo.seed.logins) ({ label: "Name · Role label", email, password, role }). */
  logins: readonly DemoLogin[];
  /** The window's frame, for the panels beside it: who is signed in there (useFrame), and View here. */
  frame: FrameLink;
  /** View here: the window signs in as this demo person, in place (the account menu's own switch); false when it can't now. */
  viewAs: (login: DemoLogin) => boolean;
  /* the window's own (C2 passes the state through) */
  /** The live pages, oldest first: where each opens, whom it was pictured as. */
  pages: readonly LivePage[];
  /** The page shown is still on its way (the cover is up). */
  opening: boolean;
  /** Following waits: the person is moving around in the frame. */
  paused: boolean;
  /** The build has passed and no page is pinned: the window rests (it moves and signs in only when the person asks). */
  rest: boolean;
  link: LiveLink;
  /** A page of the build (or of the plan) by id: what a pinned page that is not live yet is called. */
  pageOf: (id: string) => { title: string; path?: string; state?: string } | null;
  /** How the run stands at the theater's moment (null before its events are on the page), and whether it is a replay. */
  over: 'running' | 'ready' | 'stopped' | 'failed' | null;
  replay: boolean;
  /** Why the app can't be started yet, as the build said it (the generator refused the app as a whole), until it answers; else null. */
  blocked: string | null;
  /** The app's name, for the window's words. */
  name: string;
  /** The project's roles in colour order (the avatars' colours). */
  roles: RoleBook;
};

const words = (role: string) => role.toLowerCase().replace(/_+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** The run's Spec's demo people (spec.seed.demo), as the logins are said: "Name · Role label", one per role. */
function demoLogins(demo: { email: string; password: string; role: string; firstName: string; lastName: string }[], book: RoleBook): DemoLogin[] {
  const out: DemoLogin[] = [];
  for (const d of demo) {
    if (!d.email || !d.password || out.some((l) => l.role === d.role)) continue;
    const name = [d.firstName, d.lastName].filter(Boolean).join(' ') || d.email;
    out.push({ label: `${name} · ${toneOf(book, d.role)?.label ?? words(d.role)}`, email: d.email, password: d.password, role: d.role });
  }
  return out;
}

/** The same app at the project's own address (the host Studio is opened by): an older run's `build.app` said localhost. */
function sameApp(url: string, preview: string | null | undefined): string {
  if (!preview) return url;
  try { return new URL(url).port === new URL(preview).port ? preview : url; } catch { return url; }
}

const NO_PAGES: never[] = [];

export function useLiveWindow(stage: BuildStage, project: Project): LiveWindowState {
  const th = stage.th;
  const builds = th?.ev.builds;
  const cut = th ? th.ev.t0 + th.t : 0;
  const count = builds ? buildsSeen(builds, cut) : 0;
  // (worked out again only when an event comes into view: the clock moves many times a second)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `count` (the events in view) is what changes them, not the clock
  const shots = useMemo(() => (builds ? shotsOf(builds, cut) : NO_PAGES), [builds, count]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  const app = useMemo(() => (builds ? appOf(builds, cut) : null), [builds, count]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  const blocked = useMemo(() => (builds ? blockedOf(builds, cut) : null), [builds, count]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  const inApp = useMemo(() => (builds ? inAppOf(builds, cut) : null), [builds, count]);
  const over = th ? th.end.kind : null;
  const plan = th?.spec.screens ?? null;
  const pages = th?.build?.pages;
  // (a ready page is live as soon as the app answering has it, before its picture)
  const appAt = app?.at ?? null;
  const live = useMemo(() => livePages(shots, pages ?? NO_PAGES, { ended: over === 'ready', plan, inApp, appAt }), [shots, pages, over, plan, inApp, appAt]);
  const brief: Brief | null = stage.brief ?? th?.brief ?? null;
  const book = useMemo(() => roleBook(brief), [brief]);
  const demo = th?.spec.seed?.demo;
  // (the Brief's own demo rows, made when the interview finished: the people are known from Approve, before the Spec has loaded them)
  const briefDemo = brief?.demo.seed?.logins;
  const preview = project.preview, previewLogins = preview?.logins;
  const logins = useMemo<readonly DemoLogin[]>(
    () => (app?.logins?.length ? app.logins : previewLogins?.length ? previewLogins : demo?.length ? demoLogins(demo, book) : briefDemo?.length ? demoLogins(briefDemo, book) : NO_PAGES),
    [app, previewLogins, demo, briefDemo, book],
  );
  // the app answers from its build.app on; a finished run told before that event existed, and a project read before its run, have the preview's
  const webUrl = app ? sameApp(app.webUrl, preview?.webUrl)
    : !th ? (project.status === 'LIVE' ? preview?.webUrl ?? null : null)
    : over === 'ready' && th.mode === 'live' ? preview?.webUrl ?? null
    : null;
  const run = th ? `${th.mode}:${th.run.spec.id}` : '';
  const replay = !!th && th.mode !== 'live';

  const [follow] = useState(() => new LiveFollow());
  const [frame] = useState(() => new FrameLink());
  useEffect(() => () => follow.dispose(), [follow]);
  useEffect(() => { follow.set(live, logins, run, over === 'ready'); }, [follow, live, logins, run, over]);
  const snap = useSyncExternalStore(follow.subscribe, follow.snapshot, follow.snapshot);
  const ids = useMemo(() => new Set(live.map((p) => p.id)), [live]);
  const link = useMemo<LiveLink>(() => ({ setWho: follow.setWho, touch: follow.touch, shown: follow.shown, skip: follow.skip }), [follow]);
  const pageOf = useCallback((id: string) => {
    const p = pages?.find((x) => x.id === id), planned = plan?.pages.find((x) => x.id === id);
    return p || planned ? { title: p?.title ?? planned!.title, path: p?.shotPath ?? p?.path ?? planned?.path, state: p?.state } : null;
  }, [pages, plan]);
  return useMemo(() => ({
    webUrl, live: ids, showing: snap.showing, pinned: snap.pinned, pin: follow.pin, logins, frame, viewAs: frame.viewAs,
    pages: live, opening: snap.opening, paused: snap.paused, rest: snap.rest, link, pageOf, over, replay, blocked, name: project.name, roles: book,
  }), [webUrl, ids, snap, follow, logins, frame, live, link, pageOf, over, replay, blocked, project.name, book]);   // (the same object while the window's state is: the theater's clock moves many times a second)
}

/* ---------- the window ---------- */

const DEVICES = { desktop: { w: 1280, h: 800, label: 'Desktop', icon: 'monitor' }, phone: { w: 390, h: 844, label: 'Phone', icon: 'device-mobile' } } as const;
type Device = keyof typeof DEVICES;
/** How long a page of an app that never says `painted` is waited for before it is shown as it is (ms). */
const OPEN_MS = 12_000;
/** How long a page may take to be drawn before following tries another (ms): the page on screen stays meanwhile. */
const PAINT_MS = 45_000;
/** What the app answers to a sign-in asked for while it is making one (studio-bridge.tsx): it is no refusal of this person. */
const BUSY = 'Still signing in';
/** How long a sign-in from the account menu may take before its cover gives up (the bridge's own wait). */
const SWITCH_MS = 15_000;
/** How often the window asks whether the app still answers (ms); more often while it does not. */
const PROBE_MS = 15_000;
const PROBE_DOWN_MS = 5000;
/** An app that has not answered Studio's hello this long after its frame loaded was built before the link: it is moved by reloading the frame. */
const STARTING_MS = 3500;
/** The room round the device in the window's body (px). */
const PAD = 20;

type Slot = 0 | 1;
type FrameSrc = { base: string; path: string; n: number; k: number };
/** The same page (path, no query or hash, no trailing slash). */
const same = (a: string | null | undefined, b: string | null | undefined) => {
  const k = (x: string) => (x.split(/[?#]/)[0].replace(/(.)\/$/, '$1') || '/');
  return !!a && !!b && k(a) === k(b);
};
const nameOf = (l: DemoLogin) => l.label.split(' · ')[0] || l.email;
const roleOf = (l: DemoLogin) => l.label.split(' · ').slice(1).join(' · ') || (l.role ? words(l.role) : '');
const initialOf = (l: DemoLogin) => (nameOf(l).trim()[0] ?? '?').toUpperCase();
const hostOf = (url: string) => { try { return new URL(url).host; } catch { return url; } };

/** Whether the frame is signed in as the page needs: anyone, this person (or a sign-in that could not be done), nobody; an app that cannot be signed in from here is as it is. */
const whoFits = (need: Need | null, who: string | null, can: boolean, failed: ReadonlySet<string>) =>
  !need || need.kind === 'any' || !can || (need.kind === 'in' ? who === need.login.email || failed.has(need.login.email) : who === '');

/** A role's colours, for an avatar: the project's own, else the ember's. */
const toneVars = (book: RoleBook, role?: string): CSSProperties | undefined => {
  const t = role ? toneOf(book, role) : null;
  if (!t) return undefined;
  const v = roleVars(t);
  return { '--lw-role': v.line, '--lw-role-chip': v.chip, '--lw-role-ink': v.ink } as CSSProperties;
};

/** What the window shows, for what is said over it (the Pages Studio's "Your app, live" only while the app answers there). */
export type WindowShows = 'none' | 'starting' | 'asleep' | 'live';

/** (drawn again only when what it shows changes, never on the theater's every tick) */
export const LiveWindow = memo(function LiveWindow({ live, project, className, ready: pagesReady = 0, onShows }: {
  live: LiveWindowState; project: Project; className?: string;
  /** How many pages are ready: before the app answers, the window says it is starting rather than that it waits for the first page. */
  ready?: number;
  /** Told what the window shows, as it changes. */
  onShows?: (s: WindowShows) => void;
}) {
  const ch = useChange();
  const base = live.webUrl ?? '';
  // two frames, one over the other: the one on screen (`front`) and the one the next page opens in, behind it
  const first = useBridge(base), second = useBridge(base);
  const bridges = [first, second] as const;
  const [front, setFront] = useState<Slot>(0);
  const bridge = bridges[front];
  const [device, setDevice] = useState<Device>('desktop');
  const d = DEVICES[device];
  const canSign = bridge.version >= 4;
  const [visible, setVisible] = useState<string>('');   // the frame on screen has shown a page of this app (later pages open behind it)
  const shown = visible === base;

  /* ---- is the app there? asked now and then: a small file of the app, never a page (the dev server would render it) ---- */
  const [probe, setProbe] = useState(0);
  const up = useAnswering(base ? `${base}/favicon.ico` : '', `${probe}|${ch.woke}`, true);
  useEffect(() => {
    if (!base) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') setProbe((n) => n + 1); }, up === false ? PROBE_DOWN_MS : PROBE_MS);
    return () => clearInterval(t);
  }, [base, up]);
  // it answered once (a window that stops answering after that is asleep or restarting, not starting); it came back: the frames load afresh
  const [answered, setAnswered] = useState<{ base: string; down: boolean; n: number }>({ base: '', down: false, n: 0 });
  if (up === true && (answered.base !== base || answered.down)) setAnswered({ base, down: false, n: answered.n + (answered.down ? 1 : 0) });
  if (up === false && answered.base === base && !answered.down) setAnswered({ ...answered, down: true });
  const everUp = answered.base === base;

  /* ---- where the window is going ---- */
  const target = live.showing ? live.pages.find((p) => p.id === live.showing) ?? null : null;   // a live page (a pinned page that is not live yet: none)
  const meta = live.showing ? live.pageOf(live.showing) : null;
  const key = target ? `${target.id}@${target.v}` : '';
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());   // the people the app would not sign in (a 2FA account, a changed password)
  // at rest the window changes nobody's sign-in by itself (the person's own tab shares the app's cookies): a page opens as whoever is there
  const needFor = (p: LivePage, w: string | null): Need => (live.rest ? { kind: 'any' } : needOf(p, w, live.logins));
  const needIn = (b: (typeof bridges)[number]) => (target ? needFor(target, b.ready ? b.who : null) : null);
  // the frame the page is to open in: the one behind, once there is a page on screen to keep there
  const drive: Slot = shown ? (front === 0 ? 1 : 0) : front;
  const driven = bridges[drive];
  const need = needIn(driven);
  // there: at the page, signed in as it needs, and (an app that says so) drawn
  const arrivedIn = (b: (typeof bridges)[number]) =>
    !!target && b.ready && same(b.path, target.path) && (!b.paints || same(b.painted, target.path)) && whoFits(needFor(target, b.who), b.who, b.version >= 4, failed);

  // what each frame was loaded with (`k`: a new number loads it anew). Both share the app's cookies, so a sign-in in one leaves the other holding the
  // person before it (`epoch`): it is loaded anew before it is used again
  const [srcs, setSrcs] = useState<readonly [FrameSrc | null, FrameSrc | null]>([null, null]);
  const [epochs, setEpochs] = useState<{ now: number; of: readonly [number, number] }>({ now: 0, of: [0, 0] });
  const loadNo = useRef(0);
  const forgetFirst = first.forget, forgetSecond = second.forget;
  const load = useCallback((slot: Slot, path: string, gen: number) => {
    (slot === 0 ? forgetFirst : forgetSecond)();
    setEpochs((e) => ({ now: e.now, of: slot === 0 ? [e.now, e.of[1]] : [e.of[0], e.now] }));
    const next: FrameSrc = { base, path, n: gen, k: ++loadNo.current };
    setSrcs((s) => (slot === 0 ? [next, s[1]] : [s[0], next]));
  }, [base, forgetFirst, forgetSecond]);
  const signedAnew = useCallback((slot: Slot) => { setEpochs((e) => ({ now: e.now + 1, of: slot === 0 ? [e.now + 1, e.of[1]] : [e.of[0], e.now + 1] })); }, []);
  const src = srcs[front];

  // an app that never answers the hello (built before the link): moved by loading the frame at the page
  const [silent, setSilent] = useState(false);
  const silentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstFrame = first.setFrame, secondFrame = second.setFrame;
  const els = useRef<[HTMLIFrameElement | null, HTMLIFrameElement | null]>([null, null]);
  const setFirst = useCallback((el: HTMLIFrameElement | null) => { els.current[0] = el; firstFrame(el); }, [firstFrame]);
  const setSecond = useCallback((el: HTMLIFrameElement | null) => { els.current[1] = el; secondFrame(el); }, [secondFrame]);
  const now = useRef<[boolean, boolean]>([false, false]);
  useLayoutEffect(() => { now.current = [first.ready, second.ready]; });
  const onLoad = (slot: Slot) => {
    bridges[slot].onLoad();
    if (slot !== drive) return;
    if (silentTimer.current) clearTimeout(silentTimer.current);
    silentTimer.current = setTimeout(() => setSilent(!now.current[slot]), STARTING_MS);
  };
  const loadedFirst = () => onLoad(0), loadedSecond = () => onLoad(1);
  useEffect(() => () => { if (silentTimer.current) clearTimeout(silentTimer.current); }, []);

  /* ---- going there: signed in as whoever may open it, or only moved; the page on screen stays until this one is drawn ---- */
  const doing = useRef<{ key: string; step: string } | null>(null);
  // a frame that loads anew (the dev server reloads the page in it whenever the app's code changes: every round of a build) has dropped a move it was
  // asked for and had not made yet, so the move is asked for again (measured 2026-11-26: the window said one page for a minute while it showed another)
  const [loads, setLoads] = useState(0);
  const listenFirst = first.listen, listenSecond = second.listen;
  useEffect(() => {
    const again = (m: { type: string }) => { if (m.type === 'ready') { doing.current = null; setLoads((n) => n + 1); } };
    const stops = [listenFirst(again), listenSecond(again)];
    return () => stops.forEach((stop) => stop());
  }, [listenFirst, listenSecond]);
  const asked = useRef<string | null>(null);   // the page Studio asked for last: a move it did not ask for is the person's own
  const { link, logins, opening, rest } = live;
  const { ready, who: whoNow, path: pathNow, signIn, signOut, navigate } = driven;
  const driveSrc = srcs[drive], gen = answered.n;
  const onScreenThere = arrivedIn(bridge);
  const holdOnScreen = bridge.post;
  const usable = !!driveSrc && driveSrc.base === base && driveSrc.n === gen && epochs.of[drive] === epochs.now;
  // the page behind is drawn: the two frames change places
  if (shown && opening && up !== false && !onScreenThere && usable && arrivedIn(driven)) setFront(drive);
  useEffect(() => {
    if (!target || up === false) return;
    // the first page of all, or the frames after the app came back: the frame on screen is loaded where the window goes (never at "/", which may still be the stub)
    if (base && !shown && (!driveSrc || driveSrc.base !== base || driveSrc.n !== gen)) { const t = setTimeout(() => load(drive, target.path, gen)); return () => clearTimeout(t); }
    if (!opening) return;
    if (onScreenThere) { asked.current = target.path; link.shown(target.id); return; }
    // the frame behind: loaded when it has no page of this app yet, or one from before the person signed in changed
    if (shown && !usable) {
      doing.current = null;
      asked.current = target.path;
      const t = setTimeout(() => load(drive, target.path, gen));
      return () => clearTimeout(t);
    }
    if (!ready) {
      // (an app that never answers: the frame is loaded at the page)
      if (silent && driveSrc && !same(driveSrc.path, target.path)) { asked.current = target.path; const t = setTimeout(() => load(drive, target.path, gen)); return () => clearTimeout(t); }
      return;
    }
    const n = rest ? ({ kind: 'any' } as Need) : needOf(target, whoNow, logins);
    const can = driven.version >= 4;
    const step = n.kind === 'in' && can && whoNow !== n.login.email && !failed.has(n.login.email) ? `in:${n.login.email}`
      : n.kind === 'out' && can && whoNow ? 'out'
      : !same(pathNow, target.path) ? `go:${target.path}`
      : null;
    const at = `${key}#${drive}`;
    if (!step || (doing.current?.key === at && doing.current.step === step)) return;   // (only who is signed in is to change, and it is changing; or asked already)
    doing.current = { key: at, step };
    asked.current = target.path;
    // the frames share the app's cookies and storage: the page on screen stays as it is while the one behind changes who is signed in
    if (shown && !step.startsWith('go:')) holdOnScreen({ type: 'hold' });
    if (n.kind === 'in' && step.startsWith('in:')) {
      const email = n.login.email;
      queueMicrotask(() => signedAnew(drive));
      void signIn(email, n.login.password, target.path).then((a) => { if (!a.ok && a.error !== BUSY) { setFailed((s) => new Set(s).add(email)); doing.current = null; } });
    } else if (step === 'out') {
      queueMicrotask(() => signedAnew(drive));
      void signOut(target.path).then((a) => { if (!a.ok && a.error !== BUSY) { setFailed((s) => new Set(s).add('')); doing.current = null; } });
    } else navigate(target.path);
  }, [target, key, opening, up, onScreenThere, usable, link, ready, whoNow, pathNow, signIn, signOut, navigate, logins, failed, silent, driveSrc, driven.version, base, gen, loads, shown, drive, load, signedAnew, holdOnScreen, rest]);

  // the app came back while the window rests on a page: the frame on screen loads where it was
  const resting = shown && !opening && up !== false && !!src && src.base === base && src.n !== gen;
  const restingAt = bridge.path ?? target?.path ?? src?.path ?? '/';
  useEffect(() => {
    if (!resting) return;
    const t = setTimeout(() => load(front, restingAt, gen));
    return () => clearTimeout(t);
  }, [resting, restingAt, front, gen, load]);

  // how long a page is waited for. An app that says when it is drawn: following tries another after PAINT_MS, the page on screen staying. One that doesn't:
  // shown as it is after OPEN_MS (a page that redirects, an app that never says where it is)
  // (timed from when that page, in that version, began opening: not again each time the live pages are worked out, as they are at every event of a build)
  const waiting = !!live.showing && live.opening && up !== false;
  const showingId = live.showing, aimed = !!target, says = driven.paints;
  const giveUp = useRef(() => {});
  useLayoutEffect(() => {
    giveUp.current = () => {
      if (!showingId) return;
      if (driven.paints && !rest) { link.skip(showingId); return; }   // (at rest: shown as it is, e.g. the front door sending a signed-in person on)
      if (drive !== front && driven.ready) setFront(drive);
      link.shown(showingId);
    };
  });
  useEffect(() => {
    if (!showingId || !waiting || !aimed) return;
    const t = setInterval(() => giveUp.current(), says ? PAINT_MS : OPEN_MS);   // (again while it stays on its way: another page may have come in since)
    return () => clearInterval(t);
  }, [showingId, key, waiting, aimed, says]);

  /* ---- the build has passed: the window goes to the app's front door, once, and stays (a replay, a pinned page and an app that is asleep are left as they are) ---- */
  const restedFor = useRef<string | null>(null);
  const canRest = rest && !live.replay && shown && !opening && up !== false && bridge.ready;
  const goHome = bridge.navigate;
  useEffect(() => {
    if (!rest) { restedFor.current = null; return; }
    if (!canRest || restedFor.current === base) return;
    restedFor.current = base;
    if (bridge.path && !same(bridge.path, '/')) { asked.current = '/'; goHome('/'); }
  }, [rest, canRest, base, goHome]);   // eslint-disable-line react-hooks/exhaustive-deps -- once per rest, wherever the frame is then

  /* ---- the person moving around in the frame: following waits (a click into it takes the window's focus; a move Studio did not ask for) ---- */
  const landing = useRef(true);
  const onScreenWas = useRef<Slot>(front);
  useEffect(() => {
    const swapped = onScreenWas.current !== front;   // (the frames changed places: that is the window's own move)
    onScreenWas.current = front;
    if (!bridge.path) return;
    if (swapped || landing.current || (asked.current && same(bridge.path, asked.current))) asked.current = null;
    else if (!opening) link.touch();
    landing.current = false;
  }, [bridge.path, front]);   // eslint-disable-line react-hooks/exhaustive-deps -- a move is a change of the path alone
  const overFrame = useRef(false);
  useEffect(() => {
    const onBlur = () => setTimeout(() => { if (overFrame.current && els.current.includes(document.activeElement as HTMLIFrameElement)) link.touch(); });
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [link]);
  useEffect(() => { link.setWho(bridge.ready ? bridge.who : null); }, [link, bridge.ready, bridge.who]);

  /* ---- the account menu: anyone else, in place ---- */
  const [switching, setSwitching] = useState<{ email: string; label: string; n: number } | null>(null);
  const switches = useRef(0);
  const switchTo = (l: DemoLogin | null, dest?: string) => {
    link.touch();
    const to = dest ?? bridge.path ?? target?.path ?? undefined, n = ++switches.current;
    setSwitching({ email: l?.email ?? '', label: l ? l.label : 'Signed out', n });
    setTimeout(() => setSwitching((s) => (s?.n === n ? null : s)), SWITCH_MS);
    signedAnew(front);
    const p = l ? bridge.signIn(l.email, l.password, to) : bridge.signOut(to);
    void p.then((a) => {
      if (a.ok) return;
      toast.error(l ? `Couldn’t sign in as ${nameOf(l)}: ${a.error ?? 'it did not work'}.` : `Couldn’t sign out: ${a.error ?? 'it did not work'}.`);
      setSwitching((s) => (s?.n === n ? null : s));
    });
  };
  const switchingNow = !!switching && !(bridge.ready && bridge.who === switching.email);

  /* ---- the device, scaled to fit the window's body ---- */
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const body = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = box ? Math.max(0.1, Math.min((box.w - PAD * 2) / d.w, (box.h - PAD * 2) / d.h, 1)) : 0;

  /* ---- what the window says ---- */
  const who = bridge.ready ? bridge.who : null;
  const me = who ? live.logins.find((l) => l.email === who) ?? null : null;
  const at = bridge.ready && bridge.path ? bridge.path : target?.path ?? src?.path ?? '/';
  const here = live.pages.find((p) => same(p.path, at)) ?? (target && same(target.path, at) ? target : null);
  if (base && target && !live.opening && up !== false && visible !== base) setVisible(base);
  const title = (shown ? here?.title ?? 'This page' : meta?.title) ?? live.name;
  const pinned = live.pinned ? live.pageOf(live.pinned) : null;
  const state: WindowShows = !base ? 'none'
    : up === false && (everUp || live.over !== 'running') ? 'asleep'
    : !shown ? 'starting'
    : 'live';
  const told = useRef(onShows);
  useLayoutEffect(() => { told.current = onShows; });
  useEffect(() => { told.current?.(state); }, [state]);

  /* ---- the panels beside the window (demo-logins.tsx): who is signed in here, and View here, which signs the frame in as that person ---- */
  const { frame } = live;
  const canHere = canSign && bridge.ready && state === 'live';
  useEffect(() => { frame.set({ who: bridge.ready ? bridge.who : null, can: canHere }); }, [frame, bridge.ready, bridge.who, canHere]);
  // (they land on the page on screen when they may open it, else on the newest live page they may, else where the frame is: the app takes them on)
  const viewHere = (l: DemoLogin) => {
    const may = (p: LivePage) => p.kind !== 'auth' && (!p.roles.length || (!!l.role && p.roles.includes(l.role)));
    const onScreen = bridge.path ? live.pages.find((p) => same(p.path, bridge.path)) : undefined;
    const dest = onScreen && may(onScreen) ? onScreen.path : [...live.pages].reverse().find(may)?.path;
    switchTo(l, dest);
  };
  const viewRef = useRef(viewHere);
  useLayoutEffect(() => { viewRef.current = viewHere; });
  useEffect(() => frame.answer((l) => viewRef.current(l)), [frame]);
  const coverWords = !live.showing ? null
    : !target ? { title: `Getting ${meta?.title ?? 'the page'} ready…`, line: meta?.state === 'failed' ? 'It didn’t finish: it opens here once it is fixed' : 'It opens here as soon as it is written and checked' }
    : live.opening ? { title: `Opening ${target.title}${need?.kind === 'in' && canSign ? ` as ${roleOf(need.login) || nameOf(need.login)}` : need?.kind === 'out' && canSign && who ? ', signed out' : ''}…`, line: need?.kind === 'in' && canSign && who !== need.login.email ? `Signing in as ${nameOf(need.login)}` : 'Opening it in the running app' }
    : null;
  // (over the page on screen only for what happens on it: a sign-in by hand, a pinned page not made yet. A page on its way opens behind it)
  const cover = switchingNow ? { title: switching!.email ? `Signing in as ${switching!.label}…` : 'Signing out…', line: 'Through the app’s own sign-in' } : target ? null : coverWords;
  const restarting = state === 'asleep' && live.over === 'running' && !live.replay;
  const canWake = !!project.preview && !restarting;

  return (
    <section className={cn('s-lw', className)} data-state={state} data-device={device} data-cover={cover && state === 'live' ? '' : undefined} aria-label={`${live.name}, running live`}>
      <header className="s-lw__bar">
        <div className="s-lw__where" aria-live="polite">
          <span className="s-lw__title" data-trunc>{state === 'none' ? live.name : title}</span>
          <span className="s-lw__address" {...tip(base ? `${base}${at}` : null)}>
            <Icon name={base ? 'lock-simple' : 'globe'} size="sm" className="s-lw__addr-i" />
            {base ? <><span className="s-lw__host">{hostOf(base)}</span><span className="s-lw__path">{at}</span></> : <span className="s-lw__host">Not running yet</span>}
          </span>
        </div>
        <div className="s-lw__tools">
          {base && state !== 'none' && live.logins.length > 0 && (
            <Menu
              label="Sign in as"
              end
              className="s-lw__acct"
              menuClassName="s-lw__acct-menu"
              trigger={(t) => (
                <button type="button" className="s-lw__chip" {...t} disabled={!bridge.ready} aria-label={me ? `Signed in as ${me.label}. Sign in as someone else` : who === '' ? 'Signed out. Sign in as a demo person' : 'Sign in as'}>
                  {me ? <span className="s-lw__av" style={toneVars(live.roles, me.role)} aria-hidden="true">{initialOf(me)}</span> : <Icon name="user-circle" size="sm" className="s-lw__chip-i" />}
                  <span className="s-lw__chip-words" data-trunc>
                    {me ? <><span className="s-lw__chip-k">Signed in as </span><b>{nameOf(me)}</b>{roleOf(me) && <span className="s-lw__chip-role"> · {roleOf(me)}</span>}</>
                      : who === '' ? 'Signed out' : who ? <><span className="s-lw__chip-k">Signed in as </span><b>{who}</b></> : 'Sign in as…'}
                  </span>
                  <Icon name="caret-down" size="sm" className="s-lw__chip-i s-lw__chip-caret" />
                </button>
              )}
            >
              {live.logins.map((l) => (
                <MenuItem
                  key={l.email} label={l.label} end={l.email} mono radio checked={l.email === who}
                  disabled={!canSign ? (bridge.version === 3 ? 'This app was built before Studio could sign in here. Build it again to switch accounts.' : 'The app hasn’t answered yet') : null}
                  onSelect={() => { if (l.email !== who) switchTo(l); }}
                />
              ))}
              <MenuSep />
              <MenuItem label="Sign out" icon="sign-out" disabled={!canSign ? 'Not from here: this app was built before Studio could sign in' : who === '' ? 'Nobody is signed in' : null} onSelect={() => switchTo(null)} />
            </Menu>
          )}
          {/* (at rest there is nothing to follow: the switch shows only a pinned page, and lets it go) */}
          {!live.rest && <button
            type="button" className="s-lw__follow" data-on={live.pinned ? undefined : ''} data-paused={!live.pinned && live.paused ? '' : undefined}
            onClick={() => live.pin(live.pinned ? null : live.showing)} disabled={!live.pinned && !live.showing}
            {...tip(live.pinned ? 'Show each page as soon as it is ready' : 'Stay on this page')}
          >
            {live.pinned ? (
              <><Icon name="push-pin" size="sm" className="s-lw__follow-i" /><span className="s-lw__follow-words" data-trunc>Pinned: <b>{pinned?.title ?? 'this page'}</b></span><span className="s-lw__follow-again">Follow again</span></>
            ) : (
              <><span className="s-lw__dot" aria-hidden="true" /><span className="s-lw__follow-words" data-trunc>{live.paused ? 'Following · paused' : 'Following the build'}</span><span className="s-lw__follow-short">{live.paused ? 'Paused' : 'Following'}</span></>
            )}
          </button>}
          <Seg label="Device" size="sm" className="s-lw__size">
            {(Object.keys(DEVICES) as Device[]).map((k) => (
              <SegItem key={k} pressed={device === k} aria-label={DEVICES[k].label} {...tip(DEVICES[k].label)} onClick={() => setDevice(k)}><Icon name={DEVICES[k].icon} size="sm" /></SegItem>
            ))}
          </Seg>
          <button type="button" className="k-iconbtn k-iconbtn--sm s-lw__open" aria-label="Open in a new tab" disabled={!base} {...tip('Open in a new tab')} onClick={() => window.open(`${base}${at}`, '_blank', 'noopener')}>
            <Icon name="arrow-square-out" size="sm" />
          </button>
        </div>
      </header>

      <div className="s-lw__body" ref={body}>
        <div className="s-lw__device" style={{ width: Math.round(d.w * scale), height: Math.round(d.h * scale) } as CSSProperties} data-shown={shown ? '' : undefined}>
          {base && up !== false && ([0, 1] as const).map((slot) => {
            const s = srcs[slot];
            if (!s || s.base !== base) return null;
            const behind = slot !== front;
            return (
              <iframe
                key={`${slot}|${s.k}`}
                ref={slot === 0 ? setFirst : setSecond} onLoad={slot === 0 ? loadedFirst : loadedSecond} src={`${base}${s.path}`}
                title={behind ? `${live.name}, the next page, opening` : `${live.name}, the ${title} page, running live`}
                data-behind={behind ? '' : undefined} aria-hidden={behind || undefined} tabIndex={behind ? -1 : undefined} inert={behind}
                style={{ width: d.w, height: d.h, transform: `scale(${scale})` }}
                onPointerEnter={() => { overFrame.current = true; }} onPointerLeave={() => { overFrame.current = false; }}
              />
            );
          })}
          {state === 'starting' && <Skeleton name={live.name} first={!target && !!base && up !== false} words={coverWords} />}
          {state === 'live' && cover && (
            <div className="s-lw__cover" role="status">
              <span className="k-spinner k-spinner--heat s-lw__spin" aria-hidden="true" />
              <b>{cover.title}</b>
              <span>{cover.line}</span>
            </div>
          )}
          {/* (said only once the frame is there: a page whose first visit outlasts the cover is still on its way, and says so; nothing while the
              person moves around in the frame themselves) */}
          {state === 'live' && !cover && target && !live.paused && (
            live.opening || (bridge.ready && !same(bridge.path, target.path))
              ? <div key={`${key}:on-its-way`} className="s-lw__toast" data-wait="" role="status"><span className="k-spinner k-spinner--heat s-lw__toast-spin" aria-hidden="true" />Opening <b>{target.title}</b></div>
              : <div key={key} className="s-lw__toast" role="status"><Icon name="eye" size="sm" className="s-lw__toast-i" />Now showing <b>{target.title}</b></div>
          )}
          {state === 'asleep' && (
            <div className="s-lw__sleep" role="status">
              <span className="s-lw__sleep-moon" aria-hidden="true"><Icon name={restarting ? 'arrows-clockwise' : 'moon'} /></span>
              <b>{restarting ? `${live.name} is restarting` : canWake ? 'The app is asleep' : 'The app stopped with the build'}</b>
              <span>{restarting ? 'It comes back here in a moment' : canWake ? 'It sleeps after 30 minutes unused' : 'It starts again when the build carries on'}</span>
              {canWake && (
                <button type="button" className="k-btn k-btn--secondary k-btn--sm s-lw__wake" aria-busy={ch.waking || undefined} onClick={() => ch.wake()}>
                  <span className="k-btn__label"><Icon name="power" size="sm" />Wake it</span><span className="k-spinner" />
                </button>
              )}
            </div>
          )}
        </div>
        {state === 'none' && <Waiting name={live.name} over={live.over} replay={live.replay} ready={pagesReady} blocked={live.blocked} />}
      </div>
    </section>
  );
});

/**
 * Before the app runs: a calm sketch of a window, the pages to come. Once pages are ready (the app is not answering yet: it starts after them) it says the app
 * is starting, not that it waits for the first page.
 */
function Waiting({ name, over, replay, ready, blocked }: { name: string; over: LiveWindowState['over']; replay: boolean; ready: number; blocked: string | null }) {
  const stopped = !replay && (over === 'stopped' || over === 'failed');
  const pages = `${ready} ${ready === 1 ? 'page is' : 'pages are'}`;
  return (
    <div className="s-lw__none" role="status">
      <div className="s-lw__sketch" aria-hidden="true">
        <span className="s-lw__sketch-bar"><i /><i /><i /></span>
        <span className="s-lw__sketch-body"><i /><i /><i /><i /></span>
      </div>
      <b>{stopped ? `${name} didn’t start` : ready > 0 ? `${name} is starting` : 'The app starts as soon as the first page is written'}</b>
      <span>{blocked ? `It can’t start yet: ${blocked}` : stopped ? 'The build stopped before the app was running' : ready > 0 ? `${pages} ready: each opens here, live, as soon as the app answers` : 'Then each page opens here, live, the moment it is ready'}</span>
    </div>
  );
}

/** The app starting: a page drawn in grey while it compiles, and what it waits for. */
function Skeleton({ name, first, words }: { name: string; first: boolean; words: { title: string; line: string } | null }) {
  return (
    <div className="s-lw__skel" role="status">
      <div className="s-lw__skel-page" aria-hidden="true">
        <span className="s-lw__skel-nav"><i /><i /><i /><i /></span>
        <span className="s-lw__skel-head"><i /><i /></span>
        <span className="s-lw__skel-cards"><i /><i /><i /></span>
        <span className="s-lw__skel-rows"><i /><i /><i /><i /><i /></span>
      </div>
      <div className="s-lw__skel-words">
        <span className="k-spinner k-spinner--heat s-lw__spin" aria-hidden="true" />
        <b>{words?.title ?? `Starting ${name}…`}</b>
        <span>{words?.line ?? (first ? 'Getting the first page ready' : 'Compiling its pages')}</span>
      </div>
    </div>
  );
}
