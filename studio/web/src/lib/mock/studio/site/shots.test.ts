import { beforeAll, describe, expect, test } from 'bun:test';
import path from 'node:path';
import { SITES } from './fixtures';
import { shotOf } from './shots';

/** The route reads the shots from the web app's own folder (the server's working directory); the test runs from wherever bun was started. */
beforeAll(() => process.chdir(path.join(import.meta.dir, '..', '..', '..', '..', '..')));

const webp = (b: Buffer | null) => !!b && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';

describe('the mock\'s committed site screenshots', () => {
  const withPlan = SITES.filter((f) => f.plan && f.look);

  test('every site with a plan and a look has one, a small WebP', () => {
    expect(withPlan.map((f) => f.slug).sort()).toEqual(['ateliertejo', 'lumenweddings', 'marrowgrain']);
    for (const f of withPlan) {
      const shot = shotOf(f.slug, f.plan, f.look);
      expect(webp(shot)).toBe(true);
      expect(shot!.length).toBeLessThan(80_000);
    }
  });

  test('a site no longer the seed\'s has none: its plan or its look changed, so the route draws it as it is now', () => {
    const tejo = SITES.find((f) => f.slug === 'ateliertejo')!;
    expect(webp(shotOf(tejo.slug, tejo.plan, tejo.look))).toBe(true);
    expect(shotOf(tejo.slug, { ...tejo.plan!, nav: { links: [] } }, tejo.look)).toBeNull();
    expect(shotOf(tejo.slug, tejo.plan, { ...tejo.look!, character: 'changed' })).toBeNull();
  });

  test('a site with no plan yet, or one that is not in the seed, has none', () => {
    const north = SITES.find((f) => f.slug === 'northfieldarchitecture')!;
    expect(shotOf(north.slug, north.plan, north.look)).toBeNull();
    expect(shotOf('nosuchsite', SITES[0].plan, SITES[0].look)).toBeNull();
  });
});
