/**
 * The page's one character: a single `KilnCinderLive` for the life of the page whose calls go to whichever body is current (Cinder
 * first, then the creature once it is ready). `swap` moves what the person has seen over to the next body without a trip: same
 * home, mood, place and follow, and the doze time a page set (each body keeps its own otherwise).
 */
type Follow = Parameters<KilnCinderLive['follow']>;
/** A body that can be told where to sit: the creature's `sit` takes an x to stay nearest to, Cinder's ignores it. */
type Body = KilnCinderLive & { sit(el: Element, nearX?: number): void };

export function makeCharacter(first: KilnCinderLive) {
  let cur = first;
  let held = false;   // `first` is the stand-in of a creature that is loading in another character's room: unseen, so it says nothing (Kiln's `say` looks only at its layer, and a line is a tag outside it)
  let dropped: KilnCinderLive['onDrop'];   // what is asked when it is let go: the next body is given it too
  let cleared: [Element, (x: number) => number | undefined] | null = null;   // the room over a part of a framed app, as the page told it: the next body is told too
  let followed: Follow | null = null;   // the last follow the page gave it: the next body keeps it up
  let dozed: number | undefined;   // the doze time a page set, if one did: the next body is given it too (else each body keeps its own: Kiln's Cinder's is not the creature's)
  const api: KilnCinderLive = {
    work: (el, o) => { followed = null; return cur.work(el, o); },
    home: () => { followed = null; return cur.home(); },
    sit: (el) => cur.sit(el),
    follow: (t, o) => { followed = t === null ? null : [t, o]; cur.follow(t, o); },
    mood: (m) => cur.mood(m),
    react: (k) => cur.react(k),
    attend: (el, ms) => cur.attend(el, ms),
    say: (text, o) => { if (!(held && cur === first)) cur.say(text, o); },
    hush: () => cur.hush(),
    state: () => cur.state(),
    get dozeAfter() { return cur.dozeAfter; },
    set dozeAfter(v) { dozed = v; cur.dozeAfter = v; },
    get homeSelector() { return cur.homeSelector; },
    set homeSelector(v) { cur.homeSelector = v; },
    get el() { return cur.el; },
    get point() { return cur.point?.bind(cur); },   // only the creature has a hand to point with
    get stands() { return cur.stands?.bind(cur); },
    get juggle() { return cur.juggle?.bind(cur); },   // only the creature has hands to juggle with
    get cue() { return cur.cue?.bind(cur); },   // the creature's alone, as are the four below
    get top() { return cur.top?.bind(cur); },
    get at() { return cur.at?.bind(cur); },
    get reach() { return cur.reach?.bind(cur); },
    get emote() { return cur.emote?.bind(cur); },
    get onDrop() { return dropped; },
    set onDrop(f) { dropped = f; cur.onDrop = f; },
    clearance: (el, give) => { cleared = give ? [el, give] : null; cur.clearance?.(el, give); },
  };
  function swap(next: Body) {
    if (next === cur) return;
    const s = cur.state();
    cur.hush(); cur.follow(null);
    next.homeSelector = cur.homeSelector; if (dozed !== undefined) next.dozeAfter = dozed; next.onDrop = dropped; if (cleared) next.clearance?.(...cleared); next.mood(s.mood);
    const at = s.work ?? s.perch;
    if (at?.isConnected) next.sit(at, s.x);   // on the clear spot nearest where it was
    if (s.work) void next.work(s.work, { mood: s.mood });
    if (followed) next.follow(...followed);
    // Cinder's own loop shows it again a frame after its layer is hidden while its perch is still on the page: its layer is faded out here,
    // in the 180 ms the creature takes to come in (Kiln's `.k-creature`), and a body that comes back starts from drawn
    cur.el.style.transition = 'opacity 180ms ease'; cur.el.style.opacity = '0';
    next.el.style.opacity = '';
    cur.el.hidden = true; next.el.hidden = false;
    cur = next;
  }
  return { api, swap, current: () => cur, hold: (v: boolean) => { held = v; } };
}
