/**
 * Repairs made in code before a fixer is asked: what the checker refuses that has one right answer, so no model
 * is paid to make it. Each reads the generator's own message for one place in a piece and changes only that place:
 *
 * - one or two keys an element or block doesn't have ("Unrecognized key") holding settings (`pageSize: 20`) —
 *   dropped; a key holding a name, words or a structure belongs under another key (a fixer moves it), and more
 *   than two means the node is the wrong shape altogether, which a fixer rewrites;
 * - one value where a list goes — made a list of one;
 * - a form field its action doesn't take — renamed to the input the generator suggests, else removed (not when
 *   the action takes no inputs at all: then the form is aimed wrong, and a fixer re-aims it);
 * - `period` on a list (stats take it; lists take a `range`) — dropped;
 * - an image src that is an Unsplash photo written another way — written as unsplash:<id> or https://;
 * - a `link` written as `{ "page": "<id>" }` where the page id goes — the id;
 * - an element's PascalCase `name` — its first letter lowered, when nothing else in the piece uses that name.
 *
 * And one the checker can't see: `unsplash:photo-<id>` loads `photo-photo-<id>` (runtime/web/image.ts adds the
 * prefix), so it is written as `unsplash:<id>`. Each repair is named, so the writer hears about it once.
 */

type Step = string | number;
export type Repair = { json: unknown; fixed: string[]; left: string[] };

/** The node at a path, or undefined. Numeric steps index arrays. */
function get(root: unknown, path: Step[]): unknown {
  let n = root;
  for (const s of path) {
    if (n === null || typeof n !== 'object') return undefined;
    n = (n as Record<string, unknown>)[String(s)];
  }
  return n;
}

const quoted = (s: string) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
/**
 * A setting that is safe to drop with its key (`pageSize: 20`, `dense: true`): a number, a boolean or nothing.
 * A string or a structure names or holds something (`entity: "Book"`, words, columns): a fixer moves it.
 */
const setting = (v: unknown) => v === null || v === undefined || typeof v === 'number' || typeof v === 'boolean';

/** An Unsplash photo in a form the generator refuses (or misreads), as `unsplash:<id>` / an https URL. */
export function photoRef(src: string): string | null {
  const s = src.trim();
  let m = /^(?:https?:\/\/)?images\.unsplash\.com\/photo-([A-Za-z0-9_-]+)/.exec(s);
  if (m) return `unsplash:${m[1]}`;
  m = /^(?:unsplash:)?photo-([A-Za-z0-9_-]+)$/.exec(s);
  if (m) return `unsplash:${m[1]}`;
  if (/^\d{10,}-[0-9a-f]{6,}$/.test(s)) return `unsplash:${s}`;
  if (/^http:\/\//.test(s)) return s.replace(/^http:/, 'https:');
  if (/^\/\/[a-z0-9.-]+\.[a-z]{2,}\//i.test(s)) return `https:${s}`;
  return null;
}

/**
 * The checker's errors on one piece ("<pointer>: <message>", the pointer from the manifest's frontend), repaired
 * where there is one right answer. `root` is how many pointer steps name the piece itself: 2 for `pages/<id>` and
 * `views/<name>`, 3 for `surfaces/<area>/chrome`, 1 for `notFound`.
 */
export function repair(json: unknown, errors: string[], root: number): Repair {
  const out = structuredClone(json);
  const fixed: string[] = [];
  const left: string[] = [];
  const removals: { list: unknown[]; at: number }[] = [];
  for (const e of errors) {
    const cut = e.indexOf(': ');
    const path = (cut < 0 ? [] : e.slice(0, cut).split('/').slice(root)).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
    const message = cut < 0 ? e : e.slice(cut + 2);
    if (cut < 0 || !fix(out, path, message, fixed, removals)) left.push(e);
  }
  // last, and from the end of each list: a removal never moves a place another repair points at
  for (const r of removals.sort((a, b) => b.at - a.at)) r.list.splice(r.at, 1);
  return { json: out, fixed, left };
}

function fix(piece: unknown, path: Step[], message: string, fixed: string[], removals: { list: unknown[]; at: number }[]): boolean {
  const last = path[path.length - 1];
  const parent = get(piece, path.slice(0, -1)) as Record<string, unknown> | unknown[] | undefined;
  if (/^Unrecognized keys?: /.test(message)) {
    const node = get(piece, path) as Record<string, unknown> | undefined;
    const keys = quoted(message);
    if (!node || typeof node !== 'object' || !keys.length || keys.length > 2 || !keys.every((k) => setting(node[k]))) return false;
    for (const k of keys) delete node[k];
    const what = String(node.el ?? node.block ?? 'this node');
    fixed.push(`${what} has no ${keys.map((k) => `"${k}"`).join(', ')} — dropped`);
    return true;
  }
  if (message === 'Invalid input: expected array, received string' && parent && typeof last !== 'undefined') {
    const holder = parent as Record<string, unknown>;
    const v = holder[String(last)];
    if (typeof v !== 'string') return false;
    holder[String(last)] = [v];
    fixed.push(`"${String(last)}" takes a list — "${v.slice(0, 40)}" made a list of one`);
    return true;
  }
  const notInput = /^"([^"]+)" is not an input of this form(?:'s action)?(?: \(did you mean "([^"]+)"\?\))?/.exec(message);
  if (notInput && last === 'name' && parent && !Array.isArray(parent)) {
    if (notInput[2]) {
      (parent as Record<string, unknown>).name = notInput[2];
      fixed.push(`the form field "${notInput[1]}" is the input "${notInput[2]}" — renamed`);
      return true;
    }
    // "(inputs: none)": the form's action takes nothing — it is aimed at the wrong place, not given a stray field
    if (/\(inputs: none\)/.test(message)) return false;
    const list = get(piece, path.slice(0, -2));
    const at = path[path.length - 2];
    if (!Array.isArray(list) || typeof at !== 'number') return false;
    if (!removals.some((r) => r.list === list && r.at === at)) removals.push({ list, at });
    fixed.push(`the form field "${notInput[1]}" isn't an input of its form's action — removed (${/\(inputs: ([^)]*)\)/.exec(message)?.[1] ?? 'see the action'})`);
    return true;
  }
  // a link written as { "page": "<id>" } where the page id itself goes (a fixer made this change every time)
  if (message === 'Invalid input: expected string, received object' && last === 'link' && parent && !Array.isArray(parent)) {
    const v = (parent as Record<string, unknown>).link;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const keys = Object.keys(v);
    const id = (v as Record<string, unknown>).page;
    if (keys.length !== 1 || keys[0] !== 'page' || typeof id !== 'string') return false;
    (parent as Record<string, unknown>).link = id;
    fixed.push(`"link" takes a page id — { "page": "${id}" } written as "${id}"`);
    return true;
  }
  // an element's name written in PascalCase (`BookRide`) where camelCase goes: its first letter lowered, when no
  // other place in the piece uses either spelling (a name something else points at is a fixer's to change)
  if (message.startsWith('must be camelCase') && last === 'name' && parent && !Array.isArray(parent)) {
    const node = parent as Record<string, unknown>;
    const old = node.name;
    if (typeof node.el !== 'string' || typeof old !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(old)) return false;
    const next = `${old[0].toLowerCase()}${old.slice(1)}`;
    let uses = 0;
    const walk = (n: unknown) => {
      if (n === old || n === next) uses++;
      else if (n && typeof n === 'object') for (const v of Object.values(n)) walk(v);
    };
    walk(piece);
    if (uses !== 1) return false;
    node.name = next;
    fixed.push(`the name "${old}" of a ${node.el} is camelCase — written as "${next}"`);
    return true;
  }
  if (message.startsWith('`period` is for stats') && last === 'period' && parent && !Array.isArray(parent)) {
    delete (parent as Record<string, unknown>).period;
    fixed.push('`period` on a list — dropped (lists take `range`, stats take `period`)');
    return true;
  }
  if (message.startsWith('an image src is') && last === 'src' && parent && !Array.isArray(parent)) {
    const src = (parent as Record<string, unknown>).src;
    const ref = typeof src === 'string' ? photoRef(src) : null;
    if (!ref) return false;
    (parent as Record<string, unknown>).src = ref;
    fixed.push(`an image src "${String(src).slice(0, 60)}" — written as ${ref.slice(0, 60)}`);
    return true;
  }
  return false;
}

/** `unsplash:photo-<id>` anywhere in a piece, written as `unsplash:<id>` (in place). Returns what it changed. */
export function normalizePhotos(json: unknown): string[] {
  const fixed: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    for (const k of Object.keys(n)) {
      const v = (n as Record<string, unknown>)[k];
      if (typeof v === 'string' && /^unsplash:photo-[A-Za-z0-9_-]+$/.test(v)) {
        (n as Record<string, unknown>)[k] = v.replace('unsplash:photo-', 'unsplash:');
        fixed.push(`${v} — written as ${v.replace('unsplash:photo-', 'unsplash:')} (unsplash: takes the id without "photo-")`);
      } else walk(v);
    }
  };
  walk(json);
  return fixed;
}

/**
 * The complex elements whose layout is drawn per app (design-seed.ts ELEMENT_AXES, written as design.elements presets): a
 * writer's own `variant` on one of them is taken off, so the drawn layout shows. Writers tended to pick the same favourite
 * (a schedule as a grid in most apps) whatever was drawn. Returns what it changed.
 */
export const DRAWN_ELEMENTS = new Set(['schedule', 'calendar', 'board', 'chat', 'notificationCenter', 'attachments', 'gantt', 'map', 'chart', 'thread', 'tabs', 'card', 'gallery']);
export function keepDrawnVariants(json: unknown, presets: Record<string, { variant?: string } | undefined>): string[] {
  const fixed: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const o = n as Record<string, unknown>;
    const el = typeof o.el === 'string' ? o.el : undefined;
    const drawn = el && DRAWN_ELEMENTS.has(el) ? presets[el]?.variant : undefined;
    if (drawn && typeof o.variant === 'string' && o.variant !== drawn) {
      fixed.push(`${el} variant "${o.variant}" taken off: this app's ${el} is drawn as "${drawn}" (design.elements)`);
      delete o.variant;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(json);
  return fixed;
}
