import { describe, expect, test } from 'bun:test';
import type { EmoteDef } from './body';
import { ladder, picker } from './emote';

/**
 * Left alone (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.8, §11.5, §11.6): the picker never repeats itself, and the ladder
 * keeps the product's clock and the two clocks of §11.6 (explicit activity restarts it; a pointer move is presence, never activity).
 */

/** A seeded random (mulberry32): the same picks on every run. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Seven emotes: six of weight 1 (one of them the pointer-aware one) and one of weight .5. */
const SET: EmoteDef[] = [
  { id: 'a', weight: 1, dur: 3 }, { id: 'b', weight: 1, dur: 3.4 }, { id: 'c', weight: 1, dur: 2.6 }, { id: 'd', weight: 1, dur: 4 },
  { id: 'wave', weight: 1, dur: 2.6, pointer: true }, { id: 'f', weight: 1, dur: 3.6 }, { id: 'half', weight: .5, dur: 3 },
];

describe('picker', () => {
  test('over 2000 picks: never twice running, never one of the last 3, every one, and by weight', () => {
    const p = picker(SET, seeded(7)), ids: string[] = [], count = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      const e = p.next(30, false);
      if (!e) throw new Error(`no pick at ${i}`);
      expect(ids.slice(-3)).not.toContain(e.id);   // (so also never the one just before it)
      expect([e.t, Math.abs(e.dir), e.kind]).toEqual([0, 1, -1]);   // (no kind: the body's ways pick one)
      expect(e.size).toBeGreaterThanOrEqual(.82); expect(e.size).toBeLessThanOrEqual(1.18);
      expect(e.speed).toBeGreaterThanOrEqual(.86); expect(e.speed).toBeLessThanOrEqual(1.14);
      ids.push(e.id); count.set(e.id, (count.get(e.id) ?? 0) + 1);
    }
    for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    expect([...count.keys()].sort()).toEqual(SET.map((d) => d.id).sort());
    expect(count.get('a')!).toBeGreaterThanOrEqual(2 * count.get('half')!);
  });

  test('a pointer near and moving: the pointer-aware emote wins, but never twice running', () => {
    const p = picker(SET, seeded(3));
    expect(p.next(30, true)?.id).toBe('wave');
    const again = p.next(30, true);
    expect(again).not.toBeNull();
    expect(again!.id).not.toBe('wave');
  });

  test('one that needs a perch or a bar is left out where the page has none, and may come where it has one (contract-bisque §9)', () => {
    const defs: EmoteDef[] = [...SET, { id: 'tidy', weight: 1, dur: 3, needs: 'perch' }, { id: 'nudge', weight: 1, dur: 3, needs: 'bar' }];
    const none = picker(defs, seeded(9)), some = picker(defs, seeded(9)), unsaid = picker(defs, seeded(9));
    const seen = { tidy: 0, nudge: 0 };
    for (let i = 0; i < 400; i++) {
      const n = none.next(30, false, { perch: false, bar: false })?.id;
      expect(n).not.toBe('tidy'); expect(n).not.toBe('nudge');
      const s = some.next(30, false, { perch: true, bar: false })?.id;   // (Home: a perch and no bar near)
      expect(s).not.toBe('nudge');
      if (s === 'tidy') seen.tidy++;
      const b = unsaid.next(30, false, { bar: true })?.id;   // (a bar near; the perch not said: the page has it)
      if (b === 'nudge') seen.nudge++;
    }
    expect(seen.tidy).toBeGreaterThan(20);
    expect(seen.nudge).toBeGreaterThan(20);
  });

  test('one that would not end before drowsy is left out', () => {
    const p = picker(SET, seeded(5));
    expect(p.next(2.5, false)).toBeNull();
    expect(['c', 'wave']).toContain(p.next(2.8, false)?.id);
  });
});

describe('ladder at dozeAfter = 120000', () => {
  const at120 = () => ladder(() => 120_000, { rnd: seeded(11) });

  test('calm until 20 s, emotes from 20 s, drowsy at 90 s, asleep at 120 s', () => {
    const l = at120();
    let r = l.step(19.9);
    expect([r.rest, r.emoteDue]).toEqual(['awake', false]);
    r = l.step(.1);
    expect([r.rest, r.emoteDue]).toEqual(['awake', true]);
    expect(r.room).toBeCloseTo(90 - 20 - .3, 6);
    r = l.step(69.9);
    expect(r.rest).toBe('awake');
    r = l.step(.1);
    expect([r.rest, r.emoteDue, r.restT]).toEqual(['drowsy', false, 0]);
    r = l.step(29.9);
    expect([r.rest, r.restT]).toEqual(['drowsy', 29.9]);
    expect(l.step(.1).rest).toBe('asleep');
  });

  test('the next emote is due 12 to 25 s after the last one started', () => {
    for (let seed = 1; seed < 40; seed++) {
      const l = ladder(() => 120_000, { rnd: seeded(seed) });
      expect(l.step(20).emoteDue).toBe(true);
      l.played(3.4);
      let t = 0;
      while (!l.step(.05).emoteDue) t += .05;
      expect(t).toBeGreaterThanOrEqual(12 - .06);
      expect(t).toBeLessThanOrEqual(25);
    }
  });

  test('an emote playing at 90 s holds drowsy back until it ends', () => {
    const l = at120();
    l.step(89);
    expect(l.step(2, true, true).rest).toBe('awake');
    expect(l.step(.02).rest).toBe('drowsy');
  });

  test('held (it is working, speaking, carried): the clock does not run', () => {
    const l = at120();
    l.step(50, false);
    expect(l.t).toBe(0);
    expect(l.step(19.9).emoteDue).toBe(false);
  });

  test('wake() from asleep: waking, then awake', () => {
    const l = at120();
    expect(l.step(120).rest).toBe('asleep');
    expect(l.wake()).toBe(true);   // (it says it woke one)
    expect(l.t).toBe(0);
    expect(l.step(1 / 60).rest).toBe('waking');
    expect(l.wake()).toBe(false);   // a wake under way plays out
    expect(l.step(5).rest).toBe('awake');
  });

  test('a pointer move while asleep wakes it to the emote phase: the idle clock is set to 20 s', () => {
    const l = at120();
    l.step(130);
    expect(l.pointer()).toBe(true);
    expect(l.t).toBe(20);
    expect(l.step(1 / 60).rest).toBe('waking');
  });

  test('a stream of pointer moves holds the clock at no more than 60 s for 10 minutes: never drowsy', () => {
    const l = at120();
    let most = 0;
    for (let i = 0; i < 6000; i++) {
      expect(l.pointer()).toBe(false);
      most = Math.max(most, l.t);
      expect(l.step(.1).rest).toBe('awake');
    }
    expect(most).toBeLessThanOrEqual(60);
    expect(most).toBeGreaterThan(59);
  });

  test('explicit activity at 100 s returns the clock to 0', () => {
    const l = at120();
    expect(l.step(100).rest).toBe('drowsy');
    l.wake();
    expect(l.t).toBe(0);
    expect(l.step(1 / 60).rest).toBe('waking');
    expect(l.step(5).rest).toBe('awake');
    expect(l.step(16.8).emoteDue).toBe(false);   // (the clock held while it woke, 1.9 s, and ran after: 19.9 s now)
    expect(l.step(.1).emoteDue).toBe(true);
  });

  test('asked to sleep (Studio sets the asleep mood): asleep at once, and the next activity wakes it in its own way', () => {
    const l = at120();
    expect(l.step(.1, true, false, true).rest).toBe('asleep');
    l.wake();
    expect(l.step(.1).rest).toBe('waking');
  });
});

describe('ladder, scaled', () => {
  test('at dozeAfter = 3000 (the playground\'s) the thresholds are 0.5, 2.25 and 3 s', () => {
    const l = ladder(() => 3000, { rnd: seeded(2) });
    expect(l.step(.49).emoteDue).toBe(false);
    expect(l.step(.01).emoteDue).toBe(true);
    expect(l.step(1.74).rest).toBe('awake');
    expect(l.step(.01).rest).toBe('drowsy');
    expect(l.step(.74).rest).toBe('drowsy');
    expect(l.step(.01).rest).toBe('asleep');
    l.pointer();
    expect(l.t).toBeCloseTo(.5, 9);
  });
});
