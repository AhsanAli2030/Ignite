/**
 * The line diff behind Compare (spec §11.7, item 2): two versions of one spec file, as `plan-spec.js` draws them. Both texts are
 * already in the page (tanstack caches each version's file), so the API needs no endpoint. Pure, for the panel and for `bun test`.
 */

export type Op = 'ctx' | 'add' | 'rm';
/** One line of the result: `a` and `b` are its 1-based numbers in the old and the new text (null where the line is not in it). */
export type Row = { op: Op; text: string; a: number | null; b: number | null };
export type Diff = {
  /** Every line of both texts in order; empty when `capped`. */
  rows: Row[];
  added: number;
  removed: number;
  /** The files differ too much to list line by line: only the counts are known (and they are a floor). */
  capped: boolean;
};

/** A text's lines: no trailing line for a final newline, and none at all for no text. */
export const linesOf = (text: string): string[] => (text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/));

/** The edit distance past which a diff stops: ~2000 changed lines already read as a rewrite, and the work grows with its square. */
export const DIFF_LIMIT = 2000;

/** How many lines of `x` have no partner in `y`, by the lines' text alone (what is left of a diff nobody can list). */
function unmatched(x: readonly string[], y: readonly string[]): number {
  const left = new Map<string, number>();
  for (const l of y) left.set(l, (left.get(l) ?? 0) + 1);
  let n = 0;
  for (const l of x) {
    const c = left.get(l) ?? 0;
    if (c > 0) left.set(l, c - 1);
    else n++;
  }
  return n;
}

/**
 * Myers' O(ND) line diff of `a` against `b`. The ends the two share are set aside first (a version is mostly the one before it).
 * ponytail: it stops at an edit distance of `limit` (2000) and gives only counts, by the lines' text; patience diff when a big
 * rewrite needs line detail.
 */
export function diffLines(a: readonly string[], b: readonly string[], limit = DIFF_LIMIT): Diff {
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
  let ea = a.length, eb = b.length;
  while (ea > lo && eb > lo && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const A = a.slice(lo, ea), B = b.slice(lo, eb), n = A.length, m = B.length;

  // the shortest edit script of the middle: v[k] is the furthest x reached on diagonal k; each round keeps the slice it read (diagonals -d-1 to d+1) to walk back
  const max = Math.min(n + m, limit), off = max + 1;
  const trace: Int32Array[] = [];
  const v = new Int32Array(2 * max + 3);
  let found = -1;
  search: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { found = d; break search; }
    }
  }
  if (found < 0) return { rows: [], added: unmatched(b, a), removed: unmatched(a, b), capped: true };

  const mid: Row[] = [];
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const prev = trace[d], k = x - y, at = (diagonal: number) => prev[diagonal + d + 1];
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const px = at(down ? k + 1 : k - 1), py = px - (down ? k + 1 : k - 1);
    while (x > px && y > py) { x--; y--; mid.push({ op: 'ctx', text: A[x], a: lo + x + 1, b: lo + y + 1 }); }
    if (down) { y--; mid.push({ op: 'add', text: B[y], a: null, b: lo + y + 1 }); } else { x--; mid.push({ op: 'rm', text: A[x], a: lo + x + 1, b: null }); }
  }
  while (x > 0 && y > 0) { x--; y--; mid.push({ op: 'ctx', text: A[x], a: lo + x + 1, b: lo + y + 1 }); }
  mid.reverse();

  const rows: Row[] = [
    ...a.slice(0, lo).map((text, i): Row => ({ op: 'ctx', text, a: i + 1, b: i + 1 })),
    ...mid,
    ...a.slice(ea).map((text, i): Row => ({ op: 'ctx', text, a: ea + i + 1, b: eb + i + 1 })),
  ];
  return { rows, added: mid.filter((r) => r.op === 'add').length, removed: mid.filter((r) => r.op === 'rm').length, capped: false };
}

/** A run of unchanged lines left out between two hunks ("⋯ 12 lines"). */
export type Gap = { op: 'gap'; count: number };

/**
 * The rows worth showing: every change with `context` unchanged lines on each side, and a gap for each longer run left out. A diff
 * with no change shows every line, as the artifact does.
 */
export function hunks(diff: Diff, context = 3): (Row | Gap)[] {
  const { rows } = diff;
  if (!diff.added && !diff.removed) return rows;
  const near = rows.map(() => false);
  rows.forEach((r, i) => {
    if (r.op === 'ctx') return;
    for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) near[k] = true;
  });
  const out: (Row | Gap)[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (near[i]) { out.push(rows[i]); continue; }
    let count = 0;
    while (i + count < rows.length && !near[i + count]) count++;
    out.push({ op: 'gap', count });
    i += count - 1;
  }
  return out;
}

/** The new text's lines that were added: what a markdown page marks. */
export const addedLines = (diff: Diff): Set<number> => new Set(diff.rows.flatMap((r) => (r.op === 'add' && r.b !== null ? [r.b] : [])));
