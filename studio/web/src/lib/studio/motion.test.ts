import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Kiln.motion (studio/design/kiln/tools/motion-runtime.js): the spring and projection helper Cinder and every moving element share.
 * The file is a plain script that mkbundle inlines into the Kiln IIFE, so it is read as text and run here the same way.
 */
const source = readFileSync(path.join(import.meta.dirname, '../../../../design/kiln/tools/motion-runtime.js'), 'utf8');
type Spring = { value: number; target: number; velocity: number; damping: number; response: number; to(t: number, o?: { damping?: number; response?: number }): Spring; set(v: number): Spring; push(v: number): Spring; step(dt: number): boolean; settled(eps?: number): boolean };
type Point = { x: Spring; y: Spring; to(x: number, y: number, o?: object): Point; set(x: number, y: number): Point; step(dt: number): boolean; settled(): boolean; velocity(): [number, number] };
const M = new Function(`${source}\nreturn Motion;`)() as {
  spring(o?: Partial<Pick<Spring, 'value' | 'target' | 'velocity' | 'damping' | 'response'>>): Spring;
  point(o?: object): Point;
  project(v: number, d?: number): number;
  snap(value: number, v: number, targets: number[], d?: number): number;
  rubberband(over: number, dimension: number, c?: number): number;
  band(value: number, lo: number, hi: number, dimension: number, c?: number): number;
  tracker(windowMs?: number): { push(t: number, x: number, y: number): void; velocity(now: number): [number, number]; reset(): void };
};

/** Runs a spring for `seconds` in `dt` slices; returns the value after each. */
const path_ = (s: Spring, seconds: number, dt = 1 / 60) => { const out: number[] = []; for (let t = 0; t < seconds - 1e-9; t += dt) { s.step(dt); out.push(s.value); } return out; };

describe('spring', () => {
  test('critically damped: reaches the target, never overshoots, and has covered most of the way after one response', () => {
    const s = M.spring({ value: 0, target: 100, response: 0.35 });
    const seen = path_(s, 0.35);
    expect(Math.max(...seen)).toBeLessThanOrEqual(100);
    expect(s.value).toBeGreaterThan(98);       // (1 + 2π) e^(-2π) of the way is left: 1.3%: a response is the time to be almost there (Task 18 relies on it)
    expect(s.value).toBeLessThan(99);
    path_(s, 2);
    expect(s.value).toBe(100);
    expect(s.velocity).toBe(0);
    expect(s.settled()).toBe(true);
  });

  test('the same path at any frame rate (exact steps, not an integrator)', () => {
    const a = M.spring({ value: 0, target: 80, velocity: 300, damping: 0.8 }), b = M.spring({ value: 0, target: 80, velocity: 300, damping: 0.8 });
    path_(a, 0.3, 1 / 120); path_(b, 0.3, 1 / 30);
    expect(a.value).toBeCloseTo(b.value, 6);
    expect(a.velocity).toBeCloseTo(b.velocity, 4);
  });

  test('damping 0.8 overshoots a little and comes back', () => {
    const s = M.spring({ value: 0, target: 100, damping: 0.8, response: 0.35 });
    const seen = path_(s, 1);
    const over = Math.max(...seen) - 100;
    expect(over).toBeGreaterThan(0.1);
    expect(over).toBeLessThan(5);
    expect(s.value).toBeCloseTo(100, 1);
  });

  test('re-target keeps the live value and the velocity: no jump, no stop', () => {
    const s = M.spring({ value: 0, target: 200, response: 0.35 });
    path_(s, 0.12);
    const v = s.value, vel = s.velocity;
    expect(vel).toBeGreaterThan(100);
    s.to(-50);
    expect(s.value).toBe(v);
    expect(s.velocity).toBe(vel);
    s.step(1 / 240);                           // one tiny step: continuous in value and velocity
    expect(Math.abs(s.value - v)).toBeLessThan(vel / 240 + 1e-6);
    expect(s.velocity).toBeLessThan(vel);      // now pulled back, so slowing: carried, not reset
    expect(s.velocity).toBeGreaterThan(0);
  });

  test('a launch velocity is carried toward a target in the same direction', () => {
    const slow = M.spring({ value: 0, target: 100 }), fast = M.spring({ value: 0, target: 100, velocity: 600 });
    slow.step(1 / 60); fast.step(1 / 60);
    expect(fast.value).toBeGreaterThan(slow.value + 5);
  });

  test('set jumps and stops; push adds velocity; a spring at rest on its target stays', () => {
    const s = M.spring({ value: 10, target: 10 });
    expect(s.step(1 / 60)).toBe(false);
    expect(s.value).toBe(10);
    s.push(200);
    expect(s.step(1 / 60)).toBe(true);
    expect(s.value).toBeGreaterThan(10);
    s.set(55);
    expect(s.value).toBe(55);
    expect(s.target).toBe(55);
    expect(s.velocity).toBe(0);
  });

  test('to() can change damping and response (a throw lowers damping)', () => {
    const s = M.spring({ value: 0 });
    s.to(10, { damping: 0.8, response: 0.4 });
    expect([s.damping, s.response]).toEqual([0.8, 0.4]);
  });

  test('a zero or bad dt changes nothing', () => {
    const s = M.spring({ value: 0, target: 50 });
    s.step(0); s.step(-1); s.step(NaN);
    expect(s.value).toBe(0);
  });
});

describe('point: X and Y are springs of their own', () => {
  test('they can differ and settle independently', () => {
    const p = M.point({ x: 0, y: 0, tx: 100, ty: 100 });
    p.x.to(100, { response: 0.15 });
    p.y.to(100, { response: 0.6 });
    for (let i = 0; i < 12; i++) p.step(1 / 60);
    expect(p.x.value).toBeGreaterThan(p.y.value + 20);
    for (let i = 0; i < 300; i++) p.step(1 / 60);
    expect(p.settled()).toBe(true);
    expect([p.x.value, p.y.value]).toEqual([100, 100]);
  });

  test('re-target and set act on both', () => {
    const p = M.point({ x: 5, y: 6 });
    p.to(50, 60);
    expect([p.x.target, p.y.target]).toEqual([50, 60]);
    p.set(1, 2);
    expect([p.x.value, p.y.value, ...p.velocity()]).toEqual([1, 2, 0, 0]);
  });
});

describe('project', () => {
  test('Apple: (v / 1000) · d / (1 − d), with d = 0.998', () => {
    expect(M.project(1000)).toBeCloseTo(499, 6);
    expect(M.project(-2000)).toBeCloseTo(-998, 6);
    expect(M.project(0)).toBe(0);
    expect(M.project(1000, 0.99)).toBeCloseTo(99, 6);
  });
  test('snap picks the target nearest the projected endpoint, not the nearest to where the thing is', () => {
    const marks = [0, 100, 200, 300];
    expect(M.snap(90, 0, marks)).toBe(100);             // at rest: the nearest
    expect(M.snap(90, 700, marks)).toBe(300);           // 90 + 349
    expect(M.snap(90, 300, marks)).toBe(200);           // 90 + 150 = 240: nearest 200
    expect(M.snap(90, -300, marks)).toBe(0);            // 90 − 150 = −60
    expect(M.snap(180, -400, marks)).toBe(0);           // a flick back over the midpoint turns it round: the sign decides
  });
});

describe('rubberband', () => {
  test('0 at the edge, grows with the pull, never past the dimension, with the pull’s sign', () => {
    expect(M.rubberband(0, 400)).toBe(0);
    expect(M.rubberband(100, 400)).toBeCloseTo((1 - 1 / (100 * 0.55 / 400 + 1)) * 400, 6);
    expect(M.rubberband(-100, 400)).toBeCloseTo(-M.rubberband(100, 400), 6);
    expect(M.rubberband(1e9, 400)).toBeLessThanOrEqual(400);
    expect(M.rubberband(50, 400)).toBeLessThan(M.rubberband(100, 400));
  });
  test('the first pixels follow the finger at c, then it gets heavier', () => {
    expect(M.rubberband(1, 1000)).toBeCloseTo(0.55, 2);
    expect(M.rubberband(200, 1000)).toBeLessThan(200 * 0.55);
    expect(M.rubberband(100, 400, 0.3)).toBeLessThan(M.rubberband(100, 400, 0.55));
  });
  test('band holds a value between the edges and bands past them', () => {
    expect(M.band(50, 0, 100, 400)).toBe(50);
    expect(M.band(100, 0, 100, 400)).toBe(100);
    expect(M.band(130, 0, 100, 400)).toBeCloseTo(100 + M.rubberband(30, 400), 6);
    expect(M.band(-30, 0, 100, 400)).toBeCloseTo(-M.rubberband(30, 400), 6);
  });
});

describe('tracker', () => {
  test('velocity of the last 100 ms, px/s', () => {
    const t = M.tracker();
    for (let i = 0; i <= 10; i++) t.push(i * 10, i * 5, i * -2.5);     // 500 px/s right, 250 px/s up
    const [vx, vy] = t.velocity(100);
    expect(vx).toBeCloseTo(500, 3);
    expect(vy).toBeCloseTo(-250, 3);
  });
  test('only the window counts: it sped up, so the speed it has now is what is let go', () => {
    const t = M.tracker();
    for (let i = 0; i < 10; i++) t.push(i * 10, i, 0);                 // 100 px/s
    for (let i = 10; i <= 20; i++) t.push(i * 10, 9 + (i - 9) * 10, 0); // 1000 px/s
    expect(t.velocity(200)[0]).toBeCloseTo(1000, 3);
  });
  test('held still before the release: let go at rest', () => {
    const t = M.tracker();
    t.push(0, 0, 0); t.push(10, 50, 0); t.push(20, 100, 0);
    expect(t.velocity(70)[0]).toBeCloseTo(5000, 3);     // 50 ms since the last move: still moving
    expect(t.velocity(81)).toEqual([0, 0]);              // 61 ms: it stopped before the release
    expect(t.velocity(200)).toEqual([0, 0]);
    t.reset();
    expect(t.velocity(20)).toEqual([0, 0]);
  });
  test('a single sample has no velocity', () => {
    const t = M.tracker(); t.push(0, 5, 5);
    expect(t.velocity(10)).toEqual([0, 0]);
  });
});
