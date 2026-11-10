import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The boundary between Kiln and the screens (Global Constraint 1): Kiln owns every `k-` class, and a screen's CSS is layout on its own `s-` classes. So no rule in a
 * screen's stylesheet has a selector that reaches a `k-` class (or a Kiln hook, `[data-k-…]`): what a screen needs of a Kiln part is a variant or a state in Kiln's own
 * sources (studio/design/kiln/parts, with its README), vendored by `bun run kiln:sync`; a screen places a part with an `s-` class on the same element.
 *
 * One exception stands, ruled once: the flow map's markup is a string (flowmap.ts, with its parity copy), and it sizes and colours the Kiln icons inside its own
 * parts. Those selectors are listed below, whole; a ninth does not pass, and one that goes stays gone (the list is checked against the file).
 */
const SRC = path.join(import.meta.dirname, '..', '..');
const GENERATED = path.join('kiln', 'kiln.css');   // src/kiln/kiln.css is Kiln itself, copied in by kiln:sync

/** The flow map's Kiln icons (map/flowmap.css), as the selectors are written there (comma lists split, whitespace as one space). */
const FLOW_MAP = new Set([
  '.s-fm-node__head > .k-i',
  '.s-fm-node.is-lit .s-fm-node__head > .k-i',
  '.s-fm-node:hover .s-fm-node__head > .k-i',
  '.s-fm-board[data-stage="brief"] .s-fm-node__head > .k-i',
  '.s-fm-sec__flag > .k-i',
  '.s-fm-field > .k-i',
  '.s-fm-board[data-narrow="2"] .s-fm-node__head > .k-i:first-child',
  '.s-fm-row1__x > .k-i',
  '.s-fm-badge > .k-i',
]);
const FLOW_MAP_FILE = path.join('components', 'studio', 'map', 'flowmap.css');

const css = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const at = path.join(dir, e.name);
  return e.isDirectory() ? (e.name === 'node_modules' ? [] : css(at)) : e.name.endsWith('.css') ? [at] : [];
});

/** The selectors of a comma list, one by one: split at the commas that are not inside (...) or [...], whitespace as one space. */
const split = (list: string) => {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i <= list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if ((c === ',' && depth === 0) || i === list.length) { out.push(list.slice(start, i).trim().replace(/\s+/g, ' ')); start = i + 1; }
  }
  return out;
};

/** Every style rule's selectors in a stylesheet, one by one: what comes before each `{`, outside comments, in rules and inside `@media`, `@container` and `@supports` (a `@keyframes` step is not a selector). */
function selectors(source: string): string[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  const open: boolean[] = [];   // for each open block: is it a @keyframes (its steps are not selectors)?
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") { i = text.indexOf(c, i + 1); continue; }   // a string (a `content`) may hold a brace
    if (c === '{') {
      const prelude = text.slice(from, i).trim();
      if (!prelude.startsWith('@') && !open.some(Boolean)) out.push(...split(prelude));
      open.push(/^@(-\w+-)?keyframes\b/.test(prelude));
      from = i + 1;
    } else if (c === '}') {
      open.pop();
      from = i + 1;
    } else if (c === ';') from = i + 1;   // the end of a declaration, or of a top-level @import
  }
  return out;
}

const REACHES_KILN = /\.k-[a-z]|\[data-k-/;

test('no screen stylesheet has a selector that reaches a Kiln class or hook, outside the flow map\'s ruled list', () => {
  const found: string[] = [];
  for (const file of css(SRC)) {
    const rel = path.relative(SRC, file);
    if (rel === GENERATED) continue;
    for (const sel of selectors(readFileSync(file, 'utf8'))) {
      if (REACHES_KILN.test(sel) && !(rel === FLOW_MAP_FILE && FLOW_MAP.has(sel))) found.push(`${rel}: ${sel}`);
    }
  }
  expect(found, 'a screen never restyles Kiln: add a variant to studio/design/kiln (parts + README), `bun run kiln:sync`, and put its class on the element').toEqual([]);
});

test('the flow map\'s list is whole: each selector in it is still in flowmap.css, and each Kiln selector in flowmap.css is in it', () => {
  const reach = selectors(readFileSync(path.join(SRC, FLOW_MAP_FILE), 'utf8')).filter((s) => REACHES_KILN.test(s));
  expect([...new Set(reach)].sort()).toEqual([...FLOW_MAP].sort());
});
