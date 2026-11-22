import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cap, composeGive, falloff, hostsFrame, massOf, paintKey, peak } from './touch';

/**
 * The maths of light and touch (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §11.3, §11.4). The DOM half (the layer, the patches, the give written to
 * an element) is seen in the browser, not here. The springs are Kiln.motion's real ones: the runtime is a plain script that mkbundle inlines, so it is read as text and
 * run here the way motion.test.ts does.
 */
const source = readFileSync(path.join(import.meta.dirname, '../../../../design/kiln/tools/motion-runtime.js'), 'utf8');
type Spring = { value: number; response: number; push(v: number): Spring; step(dt: number): boolean };
const M = new Function(`${source}\nreturn Motion;`)() as { spring(o?: { value?: number; target?: number; velocity?: number; damping?: number; response?: number }): Spring };

const near = (a: number, b: number, eps: number) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('light', () => {
  test('peak: full at z 45, a quarter at twice the height, never past 1', () => {
    expect(peak(1, 45)).toBe(1);
    expect(peak(1, 90)).toBe(0.25);
    expect(peak(2, 10)).toBe(1);
  });

  test('falloff: full at the middle, (1 + 1)^-1.5 one height out', () => {
    expect(falloff(0, 20)).toBe(1);
    near(falloff(20, 20), 0.3536, 1e-4);
  });

  test('falloff matches the spec table at the pool\'s fractions of R = 4 z', () => {
    for (const [s, a] of [[0.125, 0.716], [0.25, 0.354], [0.375, 0.171], [0.5, 0.089], [0.75, 0.032]]) near(falloff(s * 4 * 30, 30), a, 1e-3);
  });

  test('paintKey: lights within .5 px and .005 power share a key; one moved by 1 px does not', () => {
    const a = { x: 100, y: 50, z: 40, power: 0.5 };
    expect(paintKey([a])).toBe(paintKey([{ x: 100.2, y: 50.2, z: 40.2, power: 0.502 }]));
    expect(paintKey([a])).not.toBe(paintKey([{ ...a, x: 101 }]));
    expect(paintKey([a])).not.toBe(paintKey([{ ...a, power: 0.51 }]));
    expect(paintKey([a, a])).not.toBe(paintKey([a]));
  });
});

describe('hit', () => {
  test('massOf: grows with the size of the element, with a floor for a small part', () => {
    near(massOf(250, 190), 5.45, 0.01);
    expect(massOf(10, 10)).toBe(0.6);
  });

  test('cap: soft limit on a starting velocity, so a hard hit gives more and never past amp', () => {
    near(cap(1e6, 5, 0.42), (5 * 2 * Math.PI) / 0.42, 0.01);
    near(cap(-1e6, 5, 0.42), -(5 * 2 * Math.PI) / 0.42, 0.01);
    expect(cap(-1e6, 5, 0.42)).toBeLessThan(0);
    // tanh is close to the line for a small velocity: 10 px/s of a limit that allows 74.8 comes out as 9.94 (not 10: the soft limit already bends)
    near(cap(10, 5, 0.42), 74.8 * Math.tanh(10 / 74.8), 0.01);
    near(cap(10, 5, 0.42), 10, 0.1);
  });

  test('cap on the real card spring: a hard hit gives more than a soft one and never goes past the limit', () => {
    const peakOf = (v: number) => {
      const s = M.spring({ value: 0, target: 0, response: 0.42, damping: 0.55 });
      s.push(cap(v, 5, s.response));
      let top = 0;
      for (let i = 0; i < 120; i++) { s.step(1 / 60); top = Math.max(top, Math.abs(s.value)); }
      return top;
    };
    expect(peakOf(60)).toBeLessThan(peakOf(300));
    expect(peakOf(300)).toBeLessThan(peakOf(1e6));
    expect(peakOf(1e6)).toBeLessThanOrEqual(5);
    expect(peakOf(1e6)).toBeGreaterThan(2);
  });

  test('hostsFrame: a frame, or something that holds one; not a plain element', () => {
    expect(hostsFrame({ tagName: 'IFRAME' })).toBe(true);
    expect(hostsFrame({ tagName: 'DIV', querySelector: (s: string) => (s === 'iframe' ? ({} as Element) : null) })).toBe(true);
    expect(hostsFrame({ tagName: 'DIV', querySelector: () => null })).toBe(false);
    expect(hostsFrame({ tagName: 'DIV' })).toBe(false);
  });

  test('composeGive: adds the give to the element\'s own translate, rotate and scale', () => {
    expect(composeGive({ translate: [10, 0], rotate: 3, scale: 1.1 }, { tx: 2, ty: 1, rz: 0.5, p: 5 })).toEqual({ translate: '12px 1px', rotate: '3.5deg', scale: '1.089' });
  });

  test('composeGive: no give leaves the element\'s own values, and a plain element gets the give alone', () => {
    expect(composeGive({ translate: [-4, 6], rotate: 0, scale: 1 }, { tx: 0, ty: 0, rz: 0, p: 0 })).toEqual({ translate: '-4px 6px', rotate: '0deg', scale: '1' });
    expect(composeGive({ translate: [0, 0], rotate: 0, scale: 1 }, { tx: 1.234, ty: -0.5, rz: 0.1234, p: 7 })).toEqual({ translate: '1.23px -0.5px', rotate: '0.123deg', scale: '0.986' });
  });
});
