import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { planPageSchema, sitePlanSchema } from 'studio-shared';
import { checkFile, type CheckCtx } from '../src/site/checker';
import { pageFile, sectionIdsOf } from '../src/site/common';
import { pageRouteSource, pagesLayoutSource, planRevision } from '../src/site/generate';

/** A page of the plan with three sections; its route as Studio writes it, and the check a change agent's file goes through. */
const page = planPageSchema.parse({
  key: 'home', path: '/', title: 'Home',
  sections: ['hero', 'at-a-glance', 'contact'].map((id) => ({ id, kind: 'custom' })),
});
const route = pageFile(page.path);
const plan = sitePlanSchema.parse({ pages: [page] });
const ctx: CheckCtx = { kitNames: new Set(), lucideNames: new Set(), assetKeys: new Set(), sectionIds: sectionIdsOf(() => plan) };
const written = pageRouteSource(page);

describe('a route keeps its sections’ marks', () => {
  test('a route that keeps every id passes, however the wrapper is written', () => {
    expect(checkFile(route, written, ctx)).toMatchObject({ ok: true, reasons: [] });
    const rewritten = written.replace('<div data-section="hero" className="contents">', "<div className=\"contents\" data-section={'hero'}>");
    expect(checkFile(route, rewritten, ctx).ok).toBe(true);
  });

  test('a route that drops hero is refused, and the reason names hero and only hero', () => {
    const dropped = written.split('\n').filter((l) => !l.includes('data-section="hero"')).join('\n');
    const r = checkFile(route, dropped, ctx);
    expect(r.ok).toBe(false);
    expect(r.reasons.join(' ')).toContain('"hero"');
    expect(r.reasons.join(' ')).not.toContain('"contact"');
  });

  test('a mark that is only in a comment does not count', () => {
    const r = checkFile(route, written.replace('<div data-section="contact" className="contents">', '{/* data-section="contact" */}<div className="contents">'), ctx);
    expect(r.ok).toBe(false);
    expect(r.reasons.join(' ')).toContain('"contact"');
  });

  test('a file that is no plan page’s route is not asked for marks', () => {
    expect(checkFile('src/app/(pages)/new/page.tsx', written, ctx).ok).toBe(true);
    expect(checkFile('src/sections/home/hero.tsx', 'export const Hero = () => <div />;\n', ctx).ok).toBe(true);
  });
});

describe('the site’s revision', () => {
  const file = '{\n  "pages": [ { "key": "home", "sections": [] } ],\n  "forms": []\n}\n';

  test('is the hash of the plan file as parsed and written again, whatever its spacing', () => {
    const want = createHash('sha1').update('{"pages":[{"key":"home","sections":[]}],"forms":[]}').digest('hex').slice(0, 12);
    expect(planRevision(file)).toBe(want);
    expect(planRevision(JSON.stringify(JSON.parse(file)))).toBe(want);
    expect(planRevision(file.replace('[]', '[ ]'))).toBe(want);
    expect(planRevision(file.replace('home', 'about'))).not.toBe(want);
  });

  test('is the same revision the API and the generator work out: one fixed value, pinned in each of the three places', () => {
    expect(planRevision('{"a": 1,  "b": [true, null]}')).toBe('df11b3b927ce');
  });

  test('is written by the layout over every page, not by a route', () => {
    expect(pagesLayoutSource('abc123def456')).toContain('data-studio-rev="abc123def456"');
    expect(written).not.toContain('data-studio-rev');
  });
});
