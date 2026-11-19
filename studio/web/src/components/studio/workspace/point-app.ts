/**
 * Pointing into the running app (docs/superpowers/specs/2026-11-15-pointing-design.md, "Inside the app"): what the pieces of `use-pointing.ts` that are
 * about the app need to know. The words (what an element is called, in the name tag, the popover's crumbs and a note's chip), the target a pick makes, and where the framed
 * app's pixels are in Studio's. Nothing here reads a mark: a mark is the app's address for a part, opaque to Studio, and the words come from
 * what the app says the element is (its role, its name, its text) and from the page it is on.
 */
import { TARGET_TEXT_CAP, type Target } from 'studio-shared';
import type { Bridge, Hit, Lite, Rect } from './bridge';

/** The page on screen in the preview: its id in the plan (when the plan has it), its title, the route pattern, and the real address with its query. */
export type ShownPage = { id?: string; title: string; path: string; url: string };
/** What the App view gives the pointer to reach the framed app. Each part is read when it is needed: the view's state changes while a pick is held. */
export type AppSurface = {
  frame: () => HTMLIFrameElement | null;
  /** The device the app is shown in: what "this page" is drawn around. */
  device: () => HTMLElement | null;
  bridge: () => Bridge;
  page: () => ShownPage | null;
  /** Why pointing into it is off (asleep, starting, not answering, covered by Compare), else null. */
  off: () => string | null;
};

export const LABEL_MAX = 80;
export const clip = (s: string, max = LABEL_MAX) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };

/** What an element is: by its role, else its tag, in plain words; a plain wrapper (a div, a span with tags in it) is a group. */
const KIND: Record<string, string> = {
  link: 'Link', a: 'Link', button: 'Button', textbox: 'Field', input: 'Field', textarea: 'Field', combobox: 'Field', checkbox: 'Field', switch: 'Switch',
  search: 'Search', searchbox: 'Search', form: 'Form', table: 'Table', grid: 'Table', columnheader: 'Column', row: 'Row', cell: 'Cell', gridcell: 'Cell', list: 'List', listitem: 'Item',
  navigation: 'Nav', nav: 'Nav', heading: 'Heading', img: 'Image', icon: 'Icon', svg: 'Icon', menu: 'Menu', menuitem: 'Menu item', option: 'Option', tab: 'Tab',
  region: 'Section', section: 'Section', main: 'Section', group: 'Group', dialog: 'Dialog', text: 'Text',
};
export const kindOf = (p: { tag: string; role?: string }) => (p.role && KIND[p.role]) || KIND[p.tag] || 'Group';
/** Words cut at a word, at about `max` characters ("…" says it was cut). */
export const cut = (s: string, max = 32) => {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const w = t.slice(0, max + 1).replace(/\s+\S*$/, '');
  return `${(w.length > 8 ? w : t.slice(0, max)).trimEnd()}…`;
};
/** What a thing is and holds: "Cell · 07700 900142", "Group · Booked 14", "Section · Next up"; `full`: its whole name, not cut. */
export const nameFor = (p: { tag: string; role?: string; name?: string }, full = false, max = 32) => (p.name ? `${kindOf(p)} · ${full ? p.name : cut(p.name, max)}` : kindOf(p));

/**
 * The words for what is lit or picked, on a page called `title`: one name, used by the name tag, the note's chip, the thread and the screen reader.
 * - tag: "Cell · 07700 900142", "Text · 312 patients", "Group · Booked 14", "Area · 3 elements"; what it is, then what it holds, cut at a word
 * - full: the same with the whole name
 * - word: the kind alone ("Table"), for the line that says an element is out of view
 */
export function wordsFor(hit: Pick<Hit, 'element' | 'area' | 'count'>, title: string): { tag: string; full: string; word: string } {
  if (hit.area) { const t = hit.count ? `Area · ${hit.count} element${hit.count === 1 ? '' : 's'}` : 'Area'; return { tag: t, full: t, word: 'Area' }; }
  const { element } = hit;
  if (!element) { const t = `Page · ${cut(title)}`; return { tag: t, full: `Page · ${title}`, word: 'Page' }; }
  return { tag: clip(nameFor(element)), full: clip(nameFor(element, true)), word: kindOf(element) };
}

/** One step of the way down in the note's popover: what it says, its whole name, the level to move the pick to, and (the fold) what it hides. */
export type Crumb = { text: string; tip?: string; level: number; fold?: Crumb[] };
const FOLD = 4;

/**
 * The way down to the element, as the note's popover shows it: the page, then only the ancestors worth a step. One is not when it holds the whole page, when it says nothing its child
 * or its parent does not (a wrapper with the same name), or when it is named as its child is. At most four crumbs: past that, the middle is one "…" that opens the rest. `current`: the level picked now.
 */
export function crumbsOf(hit: Hit, title: string): { crumbs: Crumb[]; current: number } {
  const chain: Lite[] = hit.chain ?? (hit.element ? [hit.element] : []), n = chain.length, cur = hit.chain ? hit.level ?? 0 : 0;   // (a note opened from its chip has no chain: the element is the one level, the page is above it)
  const page: Crumb = { text: cut(title, 24), tip: 'The whole page', level: n };
  if (hit.area) return { crumbs: [page, { text: 'Area', level: -1 }], current: -1 };
  const worth = chain.flatMap((p, i) => {
    const as = i > 0 ? chain[i - 1].name : undefined, up = chain[i + 1]?.name;
    const skip = i !== 0 && i !== cur && (p.role === 'main' || (p.top && !p.role) || (!p.role && (!p.name || p.name === as || p.name === up)) || (!!p.name && p.name === as));
    return skip ? [] : [{ text: nameFor(p, false, i === cur ? 18 : 12), tip: nameFor(p, true), level: i }];   // a crumb is shorter than the name: four of them share one line (the tip has the whole name)
  }).reverse();
  const items = [page, ...worth], at = Math.max(0, items.findIndex((c) => c.level === cur));
  if (items.length <= FOLD) return { crumbs: items, current: cur };
  const end = Math.max(2, at >= items.length - 2 ? items.length - 1 : at + 1);
  const shown = [end - 1, end], hidden = items.filter((_, i) => i !== 0 && !shown.includes(i));
  return { crumbs: [items[0], { text: '…', tip: 'More of the way down', level: -2, fold: hidden }, items[end - 1], items[end]], current: cur };
}

/** The target for a pick: the element (or the area) as the app said it, on the page it was on. A pick with no element is the page. */
export function targetOf(hit: Hit, page: ShownPage | null, label: string): Target {
  const e = hit.element;
  return {
    surface: 'app',
    ...(page ? { page: { id: page.id, path: page.path.slice(0, TARGET_TEXT_CAP), url: page.url.slice(0, TARGET_TEXT_CAP) } } : {}),   // a long address (a query string) is cut: a target past its caps is dropped whole
    ...(hit.marks.length ? { marks: hit.marks } : {}),
    ...(e ? { element: { tag: e.tag, role: e.role, name: e.name, text: e.text, rect: e.rect, ...(hit.path ? { path: hit.path } : {}) } } : {}),
    ...(hit.area ? { area: hit.area } : {}),
    ...(hit.area || hit.inside?.length ? { inside: hit.inside ?? [] } : {}),   // a box says what lies in it; an element with no mark of its own, which marked parts it holds
    ...(hit.rev ? { rev: hit.rev } : {}),
    ...(hit.view ? { view: hit.view } : {}),
    label,
  };
}

/** The frame's pixels in Studio's: a point or a box in the frame, from the frame's own box (`r`) and its scale (`k`: Studio's px for one of the frame's). */
export const toStudio = (r: DOMRect, k: number, [x, y, w, h]: Rect): Rect => [r.left + x * k, r.top + y * k, w * k, h * k];
export const toFrame = (r: DOMRect, k: number, x: number, y: number): [number, number] => [(x - r.left) / k, (y - r.top) / k];
