/**
 * The page's one character: a single `KilnCinderLive` for the life of the page whose calls go to whichever body is current (Cinder
 * first, then the creature once it is ready). `swap` moves what the person has seen over to the next body without a trip: same
 * home, doze time, mood, place and follow.
 */
type Follow = Parameters<KilnCinderLive['follow']>;

export function makeCharacter(first: KilnCinderLive) {
  let cur = first;
  let followed: Follow | null = null;   // the last follow the page gave it: the next body keeps it up
  const api: KilnCinderLive = {
    work: (el, o) => { followed = null; return cur.work(el, o); },
    home: () => { followed = null; return cur.home(); },
    sit: (el) => cur.sit(el),
    follow: (t, o) => { followed = t === null ? null : [t, o]; cur.follow(t, o); },
    mood: (m) => cur.mood(m),
    react: (k) => cur.react(k),
    attend: (el, ms) => cur.attend(el, ms),
    say: (text, o) => cur.say(text, o),
    hush: () => cur.hush(),
    state: () => cur.state(),
    get dozeAfter() { return cur.dozeAfter; },
    set dozeAfter(v) { cur.dozeAfter = v; },
    get homeSelector() { return cur.homeSelector; },
    set homeSelector(v) { cur.homeSelector = v; },
    get el() { return cur.el; },
  };
  function swap(next: KilnCinderLive) {
    if (next === cur) return;
    const s = cur.state();
    cur.hush(); cur.follow(null);
    next.homeSelector = cur.homeSelector; next.dozeAfter = cur.dozeAfter; next.mood(s.mood);
    const at = s.work ?? s.perch;
    if (at?.isConnected) next.sit(at);
    if (s.work) void next.work(s.work, { mood: s.mood });
    if (followed) next.follow(...followed);
    cur.el.hidden = true; next.el.hidden = false;
    cur = next;
  }
  return { api, swap, current: () => cur };
}
