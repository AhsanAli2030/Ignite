import { describe, expect, test } from 'bun:test';
import { emptyBrief, type Brief } from '../src/brief';
import { applyPatch, keepDepth, previewEffects, readEffects, type BriefPatch } from '../src/patch';
import { emptySiteBrief } from '../src/site/brief';
import { applySitePatch } from '../src/site/patch';

const rule = (text: string) => JSON.stringify({ text, kind: 'validation' });
const same = (p: BriefPatch) => p;
const preview = (b: Brief, count: number, raw: Parameters<typeof previewEffects<Brief>>[4], guard = same) => previewEffects(b, applyPatch, guard, count, raw);

describe('previewEffects', () => {
  test('a suggestion’s patches come back as patches, by its index; one with no patches or none sent is null', () => {
    const out = preview(emptyBrief(), 3, [
      { suggestion: 1, patches: [{ path: 'rules.-', value_json: rule('A') }, { path: 'app.name', value_json: '"Harbour"' }] },
      { suggestion: 2, patches: [] },
    ]);
    expect(out).toEqual([null, [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }, { path: 'app.name', value: 'Harbour' }], null]);
  });

  test('a removal is kept as one, with its words', () => {
    const b = applyPatch(emptyBrief(), { path: 'rules.-', value: { text: 'Old', kind: 'validation' } });
    const out = preview(b, 1, [{ suggestion: 0, patches: [{ op: 'remove', path: 'rules.0', match: 'Old' }] }]);
    expect(out).toEqual([[{ op: 'remove', path: 'rules.0', match: 'Old' }]]);
  });

  test('the patches apply to each other in order: a later one can use what an earlier one made', () => {
    const out = preview(emptyBrief(), 1, [{ suggestion: 0, patches: [{ path: 'rules.-', value_json: rule('A') }, { path: 'rules.0.text', value_json: '"B"' }] }]);
    expect(out[0]).toHaveLength(2);
  });

  test('a suggestion is whole or not at all: one bad patch drops the lot, and the others stand', () => {
    const out = preview(emptyBrief(), 3, [
      { suggestion: 0, patches: [{ path: 'rules.-', value_json: rule('A') }, { op: 'remove', path: 'rules.5' }] },   // nothing to remove
      { suggestion: 1, patches: [{ path: 'rules.-', value_json: '{not json' }] },
      { suggestion: 2, patches: [{ path: 'rules.-', value_json: rule('C') }] },
    ]);
    expect(out.map((x) => x?.length ?? null)).toEqual([null, null, 1]);
  });

  test('a set without value_json, a value the brief refuses and a patch the guard refuses are all null', () => {
    const locked = { ...emptyBrief().context, depth: 'quick' as const, depthLocked: true };
    const b = { ...emptyBrief(), context: locked };
    const guard = (p: BriefPatch) => keepDepth(p, 'quick');
    const out = preview(b, 3, [
      { suggestion: 0, patches: [{ path: 'rules.-' }] },
      { suggestion: 1, patches: [{ path: 'rules.-', value_json: JSON.stringify({ text: '' }) }] },
      { suggestion: 2, patches: [{ path: 'context.depth', value_json: '"thorough"' }] },
    ], guard);
    expect(out).toEqual([null, null, null]);
  });

  test('an index that is not a suggestion is dropped, and the first set for an index wins', () => {
    const out = preview(emptyBrief(), 2, [
      { suggestion: 5, patches: [{ path: 'rules.-', value_json: rule('A') }] },
      { suggestion: -1, patches: [{ path: 'rules.-', value_json: rule('A') }] },
      { suggestion: 0.5, patches: [{ path: 'rules.-', value_json: rule('A') }] },
      { suggestion: 1, patches: [{ path: 'rules.-', value_json: rule('first') }] },
      { suggestion: 1, patches: [{ path: 'rules.-', value_json: rule('second') }] },
    ]);
    expect(out).toEqual([null, [{ path: 'rules.-', value: { text: 'first', kind: 'validation' } }]]);
  });

  test('a website’s patches are applied with its own apply', () => {
    const out = previewEffects(emptySiteBrief(), applySitePatch, same, 1, [{ suggestion: 0, patches: [{ path: 'site.audience', value_json: '"Locals"' }] }]);
    expect(out).toEqual([[{ path: 'site.audience', value: 'Locals' }]]);
  });
});

describe('readEffects', () => {
  const set = [{ path: 'rules.-', value: { text: 'A', kind: 'validation' } }];
  test('a list is read by index, with exactly `count` entries', () => {
    expect(readEffects([set], 3)).toEqual([set, null, null]);
    expect(readEffects([set, set, set], 1)).toEqual([set]);
  });
  test('what is not a list is null, and an entry that is not patches is null on its own', () => {
    expect(readEffects(null, 2)).toBeNull();
    expect(readEffects({ 0: set }, 2)).toBeNull();
    expect(readEffects([[], 'x', [{ path: 3 }], [{ op: 'nope', path: 'a' }], set], 5)).toEqual([null, null, null, null, set]);
  });
  test('a removal reads back as one', () => {
    expect(readEffects([[{ op: 'remove', path: 'rules.0', match: 'Old' }]], 1)).toEqual([[{ op: 'remove', path: 'rules.0', match: 'Old' }]]);
  });
});
