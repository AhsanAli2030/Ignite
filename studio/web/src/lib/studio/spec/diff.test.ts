import { describe, expect, test } from 'bun:test';
import { DIFF_LIMIT, addedLines, diffLines, hunks, linesOf, type Row } from './diff';

const L = (s: string) => s.split('');
const ops = (rows: Row[]) => rows.map((r) => (r.op === 'ctx' ? '=' : r.op === 'add' ? '+' : '-') + r.text).join(' ');

describe('linesOf', () => {
  test('a final newline is not a line, and no text is no lines', () => {
    expect(linesOf('a\nb\n')).toEqual(['a', 'b']);
    expect(linesOf('a\r\nb')).toEqual(['a', 'b']);
    expect(linesOf('')).toEqual([]);
    expect(linesOf('\n')).toEqual(['']);
  });
});

describe('diffLines', () => {
  test('the same text: every line is context, nothing counted', () => {
    const d = diffLines(L('abc'), L('abc'));
    expect(ops(d.rows)).toBe('=a =b =c');
    expect([d.added, d.removed, d.capped]).toEqual([0, 0, false]);
  });

  test('a line added in the middle is one add and no removal, numbered in the new text', () => {
    const d = diffLines(L('ac'), L('abc'));
    expect(ops(d.rows)).toBe('=a +b =c');
    expect([d.added, d.removed]).toEqual([1, 0]);
    expect(d.rows[1]).toEqual({ op: 'add', text: 'b', a: null, b: 2 });
    expect(d.rows[2]).toEqual({ op: 'ctx', text: 'c', a: 2, b: 3 });
  });

  test('a line removed is one rm, numbered in the old text', () => {
    const d = diffLines(L('abc'), L('ac'));
    expect(ops(d.rows)).toBe('=a -b =c');
    expect([d.added, d.removed]).toEqual([0, 1]);
    expect(d.rows[1]).toEqual({ op: 'rm', text: 'b', a: 2, b: null });
  });

  test('a changed line is a removal and an addition', () => {
    const d = diffLines(L('abc'), L('aXc'));
    expect(ops(d.rows)).toBe('=a -b +X =c');
    expect([d.added, d.removed]).toEqual([1, 1]);
  });

  test('the old and new line numbers advance together through context', () => {
    const d = diffLines(['x', 'y', 'z', 'w'], ['x', 'N', 'y', 'z']);
    expect(d.rows.map((r) => [r.a, r.b])).toEqual([[1, 1], [null, 2], [2, 3], [3, 4], [4, null]]);
    expect(ops(d.rows)).toBe('=x +N =y =z -w');
  });

  test('a new text from nothing is all added, and the other way all removed', () => {
    expect(diffLines([], L('ab')).rows.map((r) => r.op)).toEqual(['add', 'add']);
    expect(diffLines([], L('ab'))).toMatchObject({ added: 2, removed: 0 });
    expect(diffLines(L('ab'), [])).toMatchObject({ added: 0, removed: 2 });
    expect(diffLines([], [])).toEqual({ rows: [], added: 0, removed: 0, capped: false });
  });

  test('it finds the shortest script: moved and repeated lines do not inflate the counts', () => {
    expect(diffLines(L('abcabba'), L('cbabac'))).toMatchObject({ added: 2, removed: 3 });   // Myers' own example: a longest common run of 4 lines, so 3 out and 2 in
    const d = diffLines(['a', 'a', 'a', 'b'], ['a', 'a', 'b']);
    expect(ops(d.rows)).toBe('=a =a -a =b');
  });

  test('every old line is in the result once as context or removed, every new line once as context or added', () => {
    const a = L('the quick brown fox jumps over the lazy dog'.replace(/ /g, ''));
    const b = L('a quick brown cat jumps over the very lazy dog'.replace(/ /g, ''));
    const d = diffLines(a, b);
    expect(d.rows.filter((r) => r.op !== 'add').map((r) => r.text).join('')).toBe(a.join(''));
    expect(d.rows.filter((r) => r.op !== 'rm').map((r) => r.text).join('')).toBe(b.join(''));
  });

  test('a big file with one change is cheap: the shared ends are set aside', () => {
    const a = Array.from({ length: 50_000 }, (_, i) => `line ${i}`);
    const b = [...a.slice(0, 25_000), 'inserted', ...a.slice(25_000)];
    const d = diffLines(a, b);
    expect([d.added, d.removed, d.capped]).toEqual([1, 0, false]);
    expect(d.rows).toHaveLength(50_001);
  });

  test('past the limit it gives up on lines and counts: a floor, with `capped` set', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `old ${i}`);
    const b = Array.from({ length: 3000 }, (_, i) => `new ${i}`);
    const d = diffLines(a, b);
    expect(d.capped).toBe(true);
    expect(d.rows).toEqual([]);
    expect([d.added, d.removed]).toEqual([3000, 3000]);
    // lines they still share are not counted
    const c = diffLines([...a, ...Array.from({ length: 10 }, (_, i) => `same ${i}`)], [...b, ...Array.from({ length: 10 }, (_, i) => `same ${9 - i}`)]);
    expect([c.capped, c.added, c.removed]).toEqual([true, 3000, 3000]);
  });

  test('a small edit distance under the limit is listed in full even when the files are long', () => {
    const a = Array.from({ length: 10_000 }, (_, i) => `l${i}`);
    const b = a.map((l, i) => (i % 20 === 0 ? `${l}!` : l));   // 500 changed lines: 1000 edits
    const d = diffLines(a, b);
    expect(d.capped).toBe(false);
    expect([d.added, d.removed]).toEqual([500, 500]);
    expect(DIFF_LIMIT).toBe(2000);
  });
});

describe('hunks', () => {
  const numbered = (n: number) => Array.from({ length: n }, (_, i) => `l${i + 1}`);

  test('a change with three lines of context each side, and a gap for the rest', () => {
    const a = numbered(30), b = [...a.slice(0, 14), 'new', ...a.slice(14)];
    const h = hunks(diffLines(a, b));
    expect(h.map((r) => (r.op === 'gap' ? `⋯${r.count}` : ops([r])))).toEqual(['⋯11', '=l12', '=l13', '=l14', '+new', '=l15', '=l16', '=l17', '⋯13']);
  });

  test('two changes close together share their context; far apart they have a gap between', () => {
    const gaps = (b: string[]) => hunks(diffLines(numbered(40), b)).flatMap((r) => (r.op === 'gap' ? [r.count] : []));
    const near = numbered(40), far = numbered(40);
    near.splice(10, 0, 'x'); near.splice(14, 0, 'y');
    far.splice(5, 0, 'x'); far.splice(35, 0, 'y');
    expect(gaps(near)).toEqual([7, 24]);       // the head and the tail only
    expect(gaps(far)).toEqual([2, 23, 3]);     // and one between the two
  });

  test('a change at the very top or bottom has no gap on that side', () => {
    const a = numbered(20);
    const top = hunks(diffLines(a, ['new', ...a]));
    expect(top[0]).toMatchObject({ op: 'add', text: 'new' });
    const bottom = hunks(diffLines(a, [...a, 'new']));
    expect(bottom.at(-1)).toMatchObject({ op: 'add', text: 'new' });
  });

  test('no change shows every line', () => {
    expect(hunks(diffLines(numbered(30), numbered(30)))).toHaveLength(30);
  });
});

describe('addedLines', () => {
  test('the new text’s line numbers that were added', () => {
    expect([...addedLines(diffLines(L('ac'), L('abdc')))]).toEqual([2, 3]);
    expect(addedLines(diffLines(L('ab'), L('ab'))).size).toBe(0);
  });
});
