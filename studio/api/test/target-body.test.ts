import { describe, expect, test } from 'bun:test';
import { readNotes, readTarget } from '../src/studio/target';

/** What a request's `target` and `notes` become on the API: checked by hand, a bad one dropped with a warning, never a failure. */
const target = (label: string) => ({ surface: 'studio' as const, label });
const warned = () => {
  const said: string[] = [];
  return { said, warn: (m: string) => said.push(m) };
};

describe('readNotes', () => {
  test('twelve notes, one with 5000 characters and one with no target: ten kept in order, two warnings', () => {
    const body = Array.from({ length: 12 }, (_, i) => ({ text: `note ${i}`, target: target(`piece ${i}`) }));
    body[3] = { text: 'x'.repeat(5000), target: target('long') };
    (body[7] as { text: string; target?: unknown }).target = undefined;
    const w = warned();
    const notes = readNotes(body, w.warn);
    expect(notes.map((n) => n.text)).toEqual([0, 1, 2, 4, 5, 6, 8, 9, 10, 11].map((i) => `note ${i}`));
    expect(w.said).toHaveLength(2);
  });

  test('at most twelve are kept, the first ones', () => {
    const notes = readNotes(Array.from({ length: 15 }, (_, i) => ({ text: `n${i}`, target: target('p') })), () => {});
    expect(notes.map((n) => n.text)).toEqual(Array.from({ length: 12 }, (_, i) => `n${i}`));
  });

  test('null, a string, an object: none, no throw', () => {
    for (const raw of [undefined, null, 'notes', { text: 'x' }, 7]) expect(readNotes(raw, () => {})).toEqual([]);
  });
});

describe('readTarget', () => {
  test('a target with a 300-character label is dropped with one warning', () => {
    const w = warned();
    expect(readTarget(target('x'.repeat(300)), w.warn)).toBeUndefined();
    expect(w.said).toHaveLength(1);
    expect(w.said[0]).toContain('label:');   // where it failed (a key of the schema), and none of what the sender wrote
    expect(w.said[0]).not.toContain('xxx');
  });

  test('a note whose page address is over 200 characters says which field in the warning', () => {
    const w = warned();
    expect(readNotes([{ text: 'Wider', target: { ...target('Cell'), surface: 'app', page: { path: '/a', url: `/a?${'q'.repeat(300)}` } } }], w.warn)).toEqual([]);
    expect(w.said[0]).toContain('target.page.url:');
    expect(w.said[0]).not.toContain('qqq');
  });

  test('a rect of three numbers is dropped, four are kept', () => {
    const el = (rect: number[]) => ({ ...target('Cell'), surface: 'app', element: { tag: 'td', rect } });
    expect(readTarget(el([1, 2, 3]), () => {})).toBeUndefined();
    expect(readTarget(el([1, 2, 3, 4]), () => {})?.element?.rect).toEqual([1, 2, 3, 4]);
  });

  test('null, a string and an array give nothing, no throw', () => {
    for (const raw of [undefined, null, 'target', ['a'], 7]) expect(readTarget(raw, () => {})).toBeUndefined();
  });

  test('`found` and `shot` are not taken from a sender', () => {
    expect(readTarget({ ...target('Plan'), found: true, shot: '../../x.png' }, () => {})).toEqual(target('Plan'));
  });
});
