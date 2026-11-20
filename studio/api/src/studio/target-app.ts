import { createHash } from 'node:crypto';
import { pageAt, type Resolved, type Target } from './shared';
import type { Sources } from './target';

/**
 * The revision a generated app or website says it was built from (`data-studio-rev`): the file as parsed from disk and written again as JSON, hashed.
 * The manifest `specs/<slug>/<slug>.manifest.json` for an app, `site-specs/<slug>/plan.json` for a website. Never a schema-parsed or defaulted copy:
 * the generator (tools/modctl, `loadApp`) and the website builder (`planRevision`) hash the same way.
 */
export const revOf = (parsed: unknown): string => createHash('sha1').update(JSON.stringify(parsed)).digest('hex').slice(0, 12);

const PROTOTYPE = new Set(['__proto__', 'constructor', 'prototype']);
/** The keys of `frontend` that hold a collection (or a table) of parts: a mark that is only one of these names the whole of it, which is no part. The app never writes one: its marks are a page or a view's node, `navbar`, `footer`, `menus/<m>`; `flows`, `labels` and `auth` are here only so that none could be read as a piece. */
const COLLECTIONS = new Set(['pages', 'blocks', 'views', 'menus', 'surfaces', 'flows', 'labels', 'auth']);
/** One step of a mark: an array is indexed by a whole number, an object by an own key. Never a prototype's. */
const step = (o: unknown, k: string): unknown => {
  if (PROTOTYPE.has(k)) return undefined;
  if (Array.isArray(o)) return /^(0|[1-9]\d*)$/.test(k) ? o[Number(k)] : undefined;
  return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? (o as Record<string, unknown>)[k] : undefined;
};

/**
 * What a mark names in the manifest's `frontend`: a pointer relative to it (`pages/<id>/content/2/columns/1`, `blocks/<name>/…`, `views/<name>/…`,
 * `surfaces/<s>/chrome/…`, `navbar`, `menus/<m>`, `footer`, `notFound/…`). Pages are found by their `id`; every other first segment is a key of `frontend`.
 * `undefined` when anything on the way is missing.
 */
export function atMark(frontend: unknown, mark: string): unknown {
  const segs = mark.split('/');
  if (segs.length === 1 && COLLECTIONS.has(segs[0])) return undefined;
  let at = step(frontend, segs[0]), rest = segs.slice(1);
  if (segs[0] === 'pages' && segs.length > 1) {   // a page is found by its id, not its position
    at = Array.isArray(at) ? at.find((p) => step(p, 'id') === segs[1]) : undefined;
    rest = segs.slice(2);
  }
  return rest.reduce(step, at);
}

/** Every sentence `why` can be: written here, never built from words that came from the screen or the app. */
const CHANGED = {
  app: 'The app changed after this was picked, or was built before pointing, so where this is in its plan is not known: only the page and the element’s words are known.',
  site: 'The site changed after this was picked, or was built before pointing, or this is not a section of the page: only the page and the element’s words are known.',
};
const LOOSE = 'This part is not a piece of the plan on its own (a menu, a dialog or a list the page opens): only the page and the element’s words are known.';
const NOT_PIECE = 'This part is not a piece of the plan: only the page and the element’s words are known.';
const HOLDS = 'This part holds the plan pieces listed; it is not one itself.';
const OPENED = /^(menu|dialog|listbox|option|menuitem)$/;   // the roles of what a page opens, which is in no piece of the plan (the app's word: tested, never quoted)
const NO_SECTION = 'This part is in no section of the page (the header or the footer): only the page and the element’s words are known.';
const WHOLE_LIST = 'This names a whole list of the plan, not one piece of it.';
const BOX = 'A box names the plan pieces it touches; it may cover only part of one.';

const LIMIT = 8000;
/** What the pieces of one request (the target and every note) may come to, in characters of JSON: the target's first, then each note's in order. */
export const REQUEST_LIMIT = 32000;
const LARGE = 'The piece is large: read it at its address.';
const NO_ROOM = 'This piece did not fit: read it at its address.';   // (it is small: the request's other pieces used the budget first)

type Page = { path: string; id?: string; key?: string; title?: string; sections?: { id: string }[] };

/**
 * What a target inside the app is, in the plan: the page (from the real address, with the record's key when the route has one), and the piece of the manifest
 * its mark is at (a website's mark is a section). `exact` only while the app's revision is the one the pick was made on and every mark is found; else only
 * the page and the element's words are known, and `why` says so. Never null. `budget`: what is left of the request's `REQUEST_LIMIT`, shared by every target of one request (a piece takes from it as it is kept).
 */
export function resolveApp(src: Sources, t: Target, budget: { left: number } = { left: REQUEST_LIMIT }): Resolved {
  const site = src.kind === 'SITE';
  const pages = ([site ? src.sitePlan?.pages : src.model?.screens?.pages, src.model?.pages].find((l) => Array.isArray(l)) ?? []) as Page[];   // (a plan file is an agent's, read as written: `pages` may be anything)
  const hit = t.page ? pageAt(pages, t.page.url) : null;
  const [name, value] = Object.entries(hit?.params ?? {})[0] ?? [];
  const raw = site ? src.sitePlanRaw : src.manifest;
  const same = !!t.rev && raw != null && t.rev === revOf(raw);
  const frontend = site ? null : step(src.manifest, 'frontend');
  /** The piece a mark is: the manifest's fragment, or a website's section and its file; nothing when the revision is not the pick's or the mark is not there. */
  const find = (mark: string): unknown => {
    if (!same) return undefined;
    if (!site) return atMark(frontend, mark);
    const section = hit?.page.sections?.find((s) => s.id === mark);
    return section ? { id: section.id, file: `src/sections/${hit.page.key}/${section.id}.tsx` } : undefined;
  };
  let room = LIMIT, note: string | undefined;
  /** A piece goes in while the pieces so far, with it, are at most `LIMIT` characters of JSON (and the request's, `budget`); one that does not is left out and `note` says to read it at its address. */
  const keep = (piece: unknown) => {
    const n = JSON.stringify(piece).length;
    if (n > room || n > budget.left) { note ??= n > room ? LARGE : NO_ROOM; return {}; }
    room -= n; budget.left -= n;
    return { piece };
  };
  const out = (kind: Resolved['kind'], exact: boolean, data: object, why?: string): Resolved => ({
    label: t.label, kind, exact,
    data: {
      ...(t.page ? { page: { id: hit?.page.key ?? hit?.page.id ?? t.page.id, title: hit?.page.title, path: hit?.page.path ?? t.page.path, url: t.page.url, ...(name ? { record: { name, value } } : {}) } } : {}),
      ...data,
      ...(t.element ? { element: { tag: t.element.tag, role: t.element.role, name: t.element.name, text: t.element.text, path: t.element.path } } : {}),
      ...(note ? { note } : {}),
    },
    ...(why ? { why } : {}),
  });
  const changed = CHANGED[site ? 'site' : 'app'];

  /** The addresses a box or a container says it holds, each found with its piece (a website's: its section), under the shared budget. */
  const parts = (inside?: string) => (t.inside ?? []).flatMap((address) => {
    const piece = find(address);
    return piece === undefined ? [] : [{ address, ...(inside && address.startsWith(`${inside}/`) ? {} : keep(piece)) }];   // (a part inside the piece that is sent is in it already: only its address)
  });
  if (t.area) return out('area', false, { parts: parts() }, BOX);   // a box: the parts it touches, each by its mark. Never exact: it names the pieces that are in it or that hold what is in it, and may cover only part of one
  const marks = t.marks ?? [];
  if (!marks.length) {
    const held = parts();
    if (held.length) return out('element', false, { parts: held }, HOLDS);   // an element with no mark of its own that holds marked parts (a page's wrapper): like a box
    if (t.inside?.length && !same) return out('element', false, {}, changed);   // (a wrapper picked on another revision: the pieces it held are not found, which is the app having changed, not a wrapper with none)
    return out('element', false, {}, site ? (same ? NO_SECTION : changed) : OPENED.test(t.element?.role ?? '') ? LOOSE : NOT_PIECE);   // (a website that was built before pointing, or since changed, has no marks to tell a header from anything else: that is the reason, not "in no section")
  }
  const piece = find(marks[0]);
  if (piece === undefined) return out('element', false, {}, !site && COLLECTIONS.has(marks[0]) ? WHOLE_LIST : changed);   // (a website's mark is a section's id, which may be any word)
  const mine = site ? { section: piece } : { address: marks[0], ...keep(piece), around: marks.slice(1) }, held = parts(marks[0]);   // (the piece takes the budget first)
  return out('element', true, held.length ? { ...mine, parts: held } : mine);
}
