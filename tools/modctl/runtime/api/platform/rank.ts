/**
 * Hand-kept order as strings that sort the same in JavaScript and in MySQL (lower-case base 36, never ending in "0"), so a
 * row moves between two others by writing one value. A new key sits strictly between its neighbours; a short random tail
 * keeps two people dropping into the same gap at once from getting the same key.
 */
const A = '0123456789abcdefghijklmnopqrstuvwxyz';

/** A key strictly between `a` and `b` (null: the start or the end). */
export function between(a: string | null | undefined, b: string | null | undefined, tail = true): string {
  if (a && b && a >= b) throw new Error(`rank: "${a}" is not before "${b}"`);
  let out = '';
  let lower = a ?? '';
  let upper: string | null = b ?? null;
  for (let i = 0; ; i++) {
    const ca = i < lower.length ? A.indexOf(lower[i]) : 0;
    const cb = upper !== null && i < upper.length ? A.indexOf(upper[i]) : 36;
    if (ca === cb) {
      out += A[ca];
      continue;
    }
    const mid = Math.floor((ca + cb) / 2);
    if (mid > ca) return out + A[mid] + (tail ? noise() : '');
    // the two are next to each other here: keep the lower one and find room after the rest of it
    out += A[ca];
    upper = null;
  }
}

function noise(): string {
  // two characters, neither "0", so the key still never ends in "0"
  return A[1 + Math.floor(Math.random() * 35)] + A[1 + Math.floor(Math.random() * 35)];
}

/** `n` keys in order, evenly spread, all the same length: a column made fresh when its keys grow long. */
export function spread(n: number): string[] {
  const width = Math.max(2, Math.ceil(Math.log(n + 2) / Math.log(36)) + 1);
  const span = 36 ** width;
  const step = span / (n + 1);
  const keys: string[] = [];
  for (let i = 1; i <= n; i++) {
    let v = Math.floor(step * i);
    let s = '';
    for (let k = 0; k < width; k++) {
      s = A[v % 36] + s;
      v = Math.floor(v / 36);
    }
    // a key may not end in "0": nudge it up by one in the last place, still below the next one
    if (s.endsWith('0')) s = s.slice(0, -1) + '1';
    keys.push(s);
  }
  return keys;
}

export const RANK_MAX = 40;
