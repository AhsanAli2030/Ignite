/**
 * The live window's pages (views/live-window.tsx): which pages of the running app it can show now, as whom, and which one it shows next.
 *
 * A page is live once it is ready and in the running app as it was written, from when the app answers: the build says which pages the app has after
 * each round that writes them (`build.inapp`: not the "This page is being written." stub), so a page opens here the moment it is in, while the others
 * are still written (its route compiles under the window's cover). A run from before that event is live page by page as the photographer pictures it
 * (`build.shot`: that version is in the app and compiled). `ready` alone is not enough: the page may still be the stub in the app. Once the run has
 * passed, every ready page with an address is live too (the app was generated whole and checked), so the person can pin any of them; the window only
 * *follows* the ones that came live during the run.
 *
 * Pure but for `LiveFollow`: the window's follow policy as a small store with its own timers (React reads it with useSyncExternalStore). Following,
 * it shows the newest live page it has not shown, each for `DWELL_MS`, preferring pages the account signed in in the frame can open (so the frame does
 * not switch accounts at every page; a page left waiting `FAIR_MS` goes first); it waits `HANDS_OFF_MS` after the person moved around in the frame
 * themselves; a page that doesn't get drawn in time is passed over (`skip`: the window keeps the page it has on screen); a page pinned (the board's tile pressed) is shown until the person follows the build again.
 */
import type { DemoLogin, ScreensPlan } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { rolesIn } from './roles';
import { atOf, visibleCount } from './timeline';
import type { JobEvents } from './types';

/** How long the window keeps a page on screen before it moves to a newer one (ms). */
export const DWELL_MS = 7000;
/** After the person moved around inside the frame, following waits this long (the App view's own pause). */
export const HANDS_OFF_MS = 10_000;
/** A live page of another account waits at most this long behind the pages of the account on screen. */
export const FAIR_MS = 30_000;

/** A picture of a page taken in the running app: where (`path`, the real address: a record's own id), as whom (`as`: the demo person's email, '' signed out, absent on older runs), which version (`v`: its picture's address). */
export type LiveShot = { page: string; path: string | null; as?: string; v: string; at: number };

/**
 * A page the window can show: its address in the running app, whom it was pictured as, the roles that may open it (its own, else its area's), its kind
 * (`auth`: the sign-in and sign-up pages, shown signed out), the version shown (`v`), when it became live (`at`, ms since epoch; a page made live by the run's
 * end comes after every pictured one, in the plan's order) and whether the window follows it (`follow`: pictured during the run).
 */
export type LivePage = { id: string; title: string; path: string; as?: string; roles: string[]; kind?: string; v: string; at: number; follow: boolean };

/** Whom a page is opened as: whoever is signed in now (`any`), this demo person (`in`), or nobody (`out`: a sign-in page). */
export type Need = { kind: 'any' } | { kind: 'in'; login: DemoLogin } | { kind: 'out' };

/** The run's pictures up to `abs` (ms since epoch), every build of the run, in the order they were taken. */
export function shotsOf(builds: readonly JobEvents[], abs: number): LiveShot[] {
  const out: LiveShot[] = [];
  for (const b of builds) {
    const n = visibleCount(b.events, abs);
    for (let i = 0; i < n; i++) {
      const e = b.events[i];
      if (e.type === 'build.shot') out.push({ page: e.page, path: e.path ?? null, as: e.as, v: e.url, at: atOf(e) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * The running app as the newest build that had started by `abs` told it (`build.app`: its address, and its demo people on newer runs); null until it
 * answers. A build started again (Carry on, Try again) stops the app first: its own `build.app` says when it answers again.
 */
export function appOf(builds: readonly JobEvents[], abs: number): { webUrl: string; logins?: DemoLogin[]; at: number } | null {
  let last: JobEvents | undefined;
  for (const b of builds) if (b.events.length && atOf(b.events[0]) <= abs) last = b;
  if (!last) return null;
  for (let i = visibleCount(last.events, abs) - 1; i >= 0; i--) {
    const e = last.events[i];
    if (e.type === 'build.app') return { webUrl: e.webUrl, logins: e.logins, at: atOf(e) };
  }
  return null;
}

/**
 * The pages the running app has, as the newest build that had started by `abs` told it (its last `build.inapp`), each with when the version it has now
 * came in (ms since epoch: a page written again comes in anew, `fresh`; one listed again unchanged keeps its time). Null before the build told any.
 */
export function inAppOf(builds: readonly JobEvents[], abs: number): ReadonlyMap<string, number> | null {
  let last: JobEvents | undefined;
  for (const b of builds) if (b.events.length && atOf(b.events[0]) <= abs) last = b;
  if (!last) return null;
  let out: Map<string, number> | null = null;
  const n = visibleCount(last.events, abs);
  for (let i = 0; i < n; i++) {
    const e = last.events[i];
    if (e.type !== 'build.inapp') continue;
    const fresh = new Set(e.fresh ?? []), at = atOf(e), next = new Map<string, number>();
    for (const id of e.pages) next.set(id, !fresh.has(id) && out?.has(id) ? out.get(id)! : at);
    out = next;
  }
  return out;
}

/** Why the app can't be started yet, as the newest build said it (its "The app can't be started yet: …" note), until the app answers. */
const BLOCKED = 'The app can’t be started yet: ';
export function blockedOf(builds: readonly JobEvents[], abs: number): string | null {
  let last: JobEvents | undefined;
  for (const b of builds) if (b.events.length && atOf(b.events[0]) <= abs) last = b;
  if (!last) return null;
  for (let i = visibleCount(last.events, abs) - 1; i >= 0; i--) {
    const e = last.events[i];
    if (e.type === 'build.app') return null;
    if (e.type === 'note' && (e.text.startsWith(BLOCKED) || e.text.startsWith(BLOCKED.replace('’', "'")))) return e.text.slice(BLOCKED.length).split('. The pages go on')[0];
  }
  return null;
}

/** The roles that may open a page: its own, else its area's access (an owner reference names its role; `public` and the like are none). */
function rolesOf(p: BuildPage, plan: ScreensPlan | null): string[] {
  const planned = plan?.pages.find((x) => x.id === p.id);
  const own = rolesIn(p.roles ?? planned?.roles);
  const roles = own.length ? own : rolesIn(plan?.surfaces[p.surface ?? planned?.surface ?? '']?.access);
  return roles.map((r) => r.replace(/^@/, ''));
}

/**
 * The pages the window can show now, oldest first: once the app answers (`appAt`, ms since epoch), each ready page the app has (`inApp`, inAppOf), from
 * when it came in or the app answered; each ready page with a picture (at its picture's address: a record's real id); and once the run has passed (`ended`)
 * every other ready page with an address (a record page needs a real id: the pattern alone is no address). A version is when the app got it (a page written
 * again opens anew, and its picture arriving later doesn't open it twice), else, on a run that never says what the app has, its picture's address.
 */
export function livePages(
  shots: readonly LiveShot[], pages: readonly BuildPage[],
  o: { ended: boolean; plan: ScreensPlan | null; inApp?: ReadonlyMap<string, number> | null; appAt?: number | null },
): LivePage[] {
  const last = new Map<string, LiveShot>();
  for (const s of shots) last.set(s.page, s);   // (the newest picture of each page)
  const out: LivePage[] = [];
  pages.forEach((p, i) => {
    if (p.state && p.state !== 'ready') return;   // (older builds have no states: every page they show is built)
    const s = last.get(p.id);
    const since = o.appAt != null ? o.inApp?.get(p.id) : undefined;
    if (!s && since === undefined && !o.ended) return;
    const planned = o.plan?.pages.find((x) => x.id === p.id);
    const path = s?.path ?? p.shotPath ?? p.path ?? planned?.path ?? null;
    if (!path || !path.startsWith('/') || path.includes('[')) return;
    const at = since !== undefined ? Math.max(since, o.appAt!) : s ? s.at : Number.MAX_SAFE_INTEGER - pages.length + i;
    out.push({
      id: p.id, title: p.title, path, as: s?.as, roles: rolesOf(p, o.plan), kind: planned?.kind, v: since !== undefined ? `app:${since}` : s?.v ?? `end:${p.id}`,
      at, follow: since !== undefined || !!s,
    });
  });
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Whom a page opens as, with `who` signed in in the frame now ('' nobody, null not known yet): a sign-in page signed out; a page the person on screen may
 * open, as them; else as the demo person it was pictured as, else the first one whose role may open it; a page anyone may open (a public one, or one
 * whose roles are not known), as whoever is there.
 */
export function needOf(p: LivePage, who: string | null, logins: readonly DemoLogin[]): Need {
  if (p.kind === 'auth') return { kind: 'out' };
  const fits = (l: DemoLogin | undefined) => !!l?.role && p.roles.includes(l.role);
  const now = who ? logins.find((l) => l.email === who) : undefined;
  const pictured = p.as ? logins.find((l) => l.email === p.as) : undefined;
  if (p.roles.length) {
    if (fits(now)) return { kind: 'any' };
    const l = (fits(pictured) ? pictured : undefined) ?? logins.find(fits) ?? pictured;
    return l ? { kind: 'in', login: l } : { kind: 'any' };
  }
  // no roles known: a page pictured signed out is anyone's; one pictured signed in opens as that person unless they are on screen
  if (pictured && who !== pictured.email) return { kind: 'in', login: pictured };
  return { kind: 'any' };
}

/** Whether a page opens without changing who is signed in in the frame. */
export const sameAccount = (p: LivePage, who: string | null, logins: readonly DemoLogin[]) => {
  const n = needOf(p, who, logins);
  return n.kind === 'any' || (n.kind === 'in' && n.login.email === who) || (n.kind === 'out' && who === '');
};

/**
 * The page following shows next: of the followed pages not shown in this version (and not the one on screen), one that has waited `FAIR_MS` (the longest
 * first), else the newest the account on screen can open, else the newest. Null: nothing new.
 */
export function pickNext(live: readonly LivePage[], o: { seen: ReadonlyMap<string, string>; current: string | null; who: string | null; logins: readonly DemoLogin[]; waited: ReadonlyMap<string, number>; now: number }): LivePage | null {
  const fresh = live.filter((p) => p.follow && p.id !== o.current && o.seen.get(p.id) !== p.v);
  if (!fresh.length) return null;
  const since = (p: LivePage) => o.waited.get(p.id) ?? o.now;
  const long = fresh.filter((p) => o.now - since(p) >= FAIR_MS);
  if (long.length) return long.reduce((a, b) => (since(b) < since(a) ? b : a));
  const newest = (xs: LivePage[]) => xs.reduce((a, b) => (b.at >= a.at ? b : a));
  const same = fresh.filter((p) => sameAccount(p, o.who, o.logins));
  return newest(same.length ? same : fresh);
}

/** The page to rest on when nothing was followed (a run with no pictures, opened at its end): the first the account on screen can open that is no sign-in page, else the first that is none, else the first. */
export function homeOf(live: readonly LivePage[], who: string | null, logins: readonly DemoLogin[]): LivePage | null {
  const plain = live.filter((p) => p.kind !== 'auth');
  return plain.find((p) => sameAccount(p, who, logins)) ?? plain[0] ?? live[0] ?? null;
}

/**
 * What the window shows, as the follow policy decided: the page (`showing`), the one the person pinned, whether it is still opening (`opening`: not on
 * screen yet), whether following waits for the person (`paused`), and whether the build is over and the window rests (`rest`: it moves and signs in only
 * when the person asks).
 */
export type FollowSnap = { showing: string | null; pinned: string | null; opening: boolean; paused: boolean; rest: boolean };

/** The page a window at rest opens when it has shown none: the app's front door (`/`), else the first it can show as it is (homeOf). */
export const frontDoor = (live: readonly LivePage[], who: string | null, logins: readonly DemoLogin[]): LivePage | null =>
  live.find((p) => p.path === '/') ?? homeOf(live, who, logins);

/**
 * The follow policy as a store: `set` gives it the live pages and the demo people (another `run` starts afresh); the window tells it who is signed in in
 * the frame (`setWho`), that the person moved around in it (`touch`), and that the page it was asked for is on screen (`shown`); the board pins a page
 * (`pin`, null: follow the build again). It decides when something changes and when a page's time is up (its own timer).
 */
export class LiveFollow {
  private live: readonly LivePage[] = [];
  private logins: readonly DemoLogin[] = [];
  private run = '';
  private who: string | null = null;
  private pinned: string | null = null;
  private cur: string | null = null;
  /** When the page on screen came on screen (ms); 0 while it is opening. */
  private revealed = 0;
  /** When the person last moved around in the frame (ms). */
  private touched = 0;
  /** The build has passed: nothing is followed any more (the person's own tab keeps who they signed in as). */
  private ended = false;
  /** The version of each page shown so far, and when each followed page became live (ms: a page left waiting goes first in the end). */
  private seen = new Map<string, string>();
  private waited = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private subs = new Set<() => void>();
  private snap: FollowSnap = { showing: null, pinned: null, opening: false, paused: false, rest: false };

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.snap;

  set(live: readonly LivePage[], logins: readonly DemoLogin[], run: string, ended = false) {
    this.ended = ended;
    if (run !== this.run) {
      this.run = run;
      this.seen.clear(); this.waited.clear();
      this.cur = null; this.revealed = 0; this.pinned = null;
    }
    this.live = live;
    this.logins = logins;
    const now = Date.now();
    for (const p of live) if (p.follow && !this.waited.has(p.id)) this.waited.set(p.id, now);
    this.decide();
  }

  /** The board pins a page (it is shown, live or not: the window says it is being made until it is); null follows the build again. */
  pin = (id: string | null) => {
    if (id === this.pinned) return;
    this.pinned = id;
    if (id && id !== this.cur) { this.cur = id; this.revealed = 0; }
    if (!id) this.touched = 0;   // (Follow the build again: now, not in 10 s)
    this.decide();
  };

  setWho = (who: string | null) => { if (who !== this.who) { this.who = who; this.decide(); } };
  touch = () => { this.touched = Date.now(); this.decide(); };
  shown = (id: string) => { if (this.cur === id && !this.revealed) { this.revealed = Date.now(); this.decide(); } };
  /** The page following is on its way to wasn't drawn in time: the next one is tried instead, if there is one (else it stays on its way). A pinned page is waited for. */
  skip = (id: string) => {
    if (this.pinned || this.cur !== id || this.revealed) return;
    if (this.ended) { this.revealed = Date.now(); this.decide(); return; }   // (at rest nothing else is tried: the window shows what it has)
    const p = pickNext(this.live, { seen: this.seen, current: id, who: this.who, logins: this.logins, waited: this.waited, now: Date.now() });
    if (p) { this.go(p); this.decide(); }
  };

  dispose() { if (this.timer) clearTimeout(this.timer); this.timer = null; this.subs.clear(); }

  private go(p: LivePage) {
    this.cur = p.id;
    this.revealed = 0;
    this.seen.set(p.id, p.v);
  }

  private decide() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const now = Date.now();
    let wake = Number.POSITIVE_INFINITY;   // when to look again
    const paused = !!this.touched && now < this.touched + HANDS_OFF_MS;
    if (paused) wake = this.touched + HANDS_OFF_MS;
    if (this.pinned) {
      const p = this.live.find((x) => x.id === this.pinned);
      if (p) this.seen.set(p.id, p.v);
    } else if (this.ended) {
      // the app is ready: the window rests. A window that has shown nothing yet opens the front door, once; one that was following stays where it
      // is (the page on its way counts as arrived), and the window itself goes to the front door (live-window.tsx)
      if (!this.cur) { const p = frontDoor(this.live, this.who, this.logins); if (p) this.go(p); }
      else if (!this.revealed && this.snap.showing === this.cur && !this.snap.rest) this.revealed = now;
    } else {
      const here = this.cur ? this.live.find((x) => x.id === this.cur) : undefined;
      const next = () => pickNext(this.live, { seen: this.seen, current: this.cur, who: this.who, logins: this.logins, waited: this.waited, now });
      if (!this.cur) {
        const p = next() ?? homeOf(this.live, this.who, this.logins);
        if (p) this.go(p);
      } else if (this.revealed && !paused) {
        // the page on screen had its time (or is no longer live: it is being written again), and the person is not looking around
        const due = this.revealed + DWELL_MS;
        if (here && now < due) wake = Math.min(wake, due);
        else { const p = next(); if (p) this.go(p); }
      }
    }
    const rest = this.ended && !this.pinned;
    const snap: FollowSnap = { showing: this.pinned ?? this.cur, pinned: this.pinned, opening: !!(this.pinned ?? this.cur) && !this.revealed, paused: paused && !rest, rest };
    const s = this.snap;
    if (s.showing !== snap.showing || s.pinned !== snap.pinned || s.opening !== snap.opening || s.paused !== snap.paused || s.rest !== snap.rest) {
      this.snap = snap;
      this.subs.forEach((f) => f());
    }
    if (Number.isFinite(wake)) this.timer = setTimeout(() => { this.timer = null; this.decide(); }, Math.max(50, wake - now + 20));
  }
}
