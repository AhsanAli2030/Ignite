/**
 * The spec files' house format: compact JSON. A value that fits on one line (its indent, key and trailing comma
 * included) stays on one line. An object that doesn't keeps its other entries on its first line and opens its last
 * one there when that is a list or an object, so a view node reads like a line of HTML with its children below:
 *
 *   {"el": "section", "class": "grid gap-6", "children": [
 *     {"el": "h2", "text": "Where you'll sleep"},
 *     …
 *   ]}
 *
 * Anything else breaks into one item per line. Key order is kept.
 *
 * Specs are written by people and by models, and a model pays for every line break and indent it writes: the
 * one-key-per-line style of `JSON.stringify(x, null, 2)` costs far more tokens than this, for the same data.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const FMT_WIDTH = 120;

/** One line, with a space after each `:` and `,`. */
function flat(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(flat).join(', ')}]`;
  if (v && typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
    return `{${entries.map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}`).join(', ')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** A value that reads as one item on a line: a scalar, or a small list or object. */
const ATOM = 80;
const atomic = (x: unknown) => !x || typeof x !== 'object' || flat(x).length <= ATOM;

/** `v` at `indent`, with `reserved` columns already taken on its first line (a key) and its last (a comma). */
function layout(v: unknown, indent: string, reserved: number, width: number): string {
  const one = flat(v);
  if (!v || typeof v !== 'object' || indent.length + reserved + one.length <= width) return one;
  // a node or row of short values stays one line however long it gets: breaking it only adds lines
  if (Array.isArray(v) ? v.every((x) => !x || typeof x !== 'object') : Object.values(v).every(atomic)) return one;
  const inner = `${indent}  `;
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return `[\n${v.map((x, i) => inner + layout(x, inner, i < v.length - 1 ? 1 : 0, width)).join(',\n')}\n${indent}]`;
  }
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  if (!entries.length) return '{}';
  // the other entries on the first line (a long string can't break anyway), the last list or object opened there
  const [lastKey, last] = entries[entries.length - 1];
  const head = entries.slice(0, -1);
  const fits = (x: unknown) => !x || typeof x !== 'object' || inner.length + flat(x).length <= width;
  if (last && typeof last === 'object' && Object.keys(last).length && head.every(([, x]) => fits(x))) {
    const open = `{${head.map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}, `).join('')}${JSON.stringify(lastKey)}: `;
    if (Array.isArray(last)) {
      return `${open}[\n${last.map((x, i) => inner + layout(x, inner, i < last.length - 1 ? 1 : 0, width)).join(',\n')}\n${indent}]}`;
    }
    const kids = Object.entries(last as Record<string, unknown>).filter(([, x]) => x !== undefined);
    const lines = kids.map(([k, x], i) => {
      const key = `${JSON.stringify(k)}: `;
      return inner + key + layout(x, inner, key.length + (i < kids.length - 1 ? 1 : 0), width);
    });
    return `${open}{\n${lines.join(',\n')}\n${indent}}}`;
  }
  const lines = entries.map(([k, x], i) => {
    const key = `${JSON.stringify(k)}: `;
    return inner + key + layout(x, inner, key.length + (i < entries.length - 1 ? 1 : 0), width);
  });
  return `{\n${lines.join(',\n')}\n${indent}}`;
}

/** A JSON value in the house format, with a final newline. */
export function formatJson(value: unknown, width = FMT_WIDTH): string {
  return `${layout(value, '', 0, width)}\n`;
}

/** The JSON files of a spec folder: the manifest, the workflows and the seed. */
export function specJsonFiles(specDir: string): string[] {
  const out: string[] = [];
  for (const dir of ['', 'workflows', 'seed']) {
    const at = join(specDir, dir);
    if (!existsSync(at)) continue;
    for (const f of readdirSync(at).sort()) if (f.endsWith('.json')) out.push(join(at, f));
  }
  return out;
}

/** Rewrite (or, with `check`, only list) the spec files that are not in the house format. */
export function formatSpec(specDir: string, check: boolean): { file: string; before: number; after: number }[] {
  const changed: { file: string; before: number; after: number }[] = [];
  for (const file of specJsonFiles(specDir)) {
    const text = readFileSync(file, 'utf8');
    const next = formatJson(JSON.parse(text));
    if (next === text) continue;
    changed.push({ file, before: text.length, after: next.length });
    if (!check) writeFileSync(file, next);
  }
  return changed;
}
