/**
 * Pointing into the running app (docs/superpowers/specs/2026-11-15-pointing-design.md, "Inside the app"): what the pieces of `use-pointing.ts` that are
 * about the app need to know. The words (what an element is called, in the name tag, the popover's crumbs and a note's chip), the target a pick makes, and where the framed
 * app's pixels are in Studio's. Nothing here reads a mark: a mark is the app's address for a part, opaque to Studio, and the words come from
 * what the app says the element is (its role, its name, its text) and from the page it is on.
 */
import type { Target } from 'studio-shared';
import type { Bridge, Hit, Rect } from './bridge';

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

/** What an element is called: by its role, else its tag; an element with neither is a container. */
const KIND: Record<string, string> = {
  link: 'Link', a: 'Link', button: 'Button', textbox: 'Field', input: 'Field', textarea: 'Field', combobox: 'Field', checkbox: 'Field', switch: 'Switch',
  search: 'Search', searchbox: 'Search', form: 'Form', table: 'Table', grid: 'Table', columnheader: 'Column', row: 'Row', cell: 'Cell', list: 'List', listitem: 'Item',
  navigation: 'Navigation', nav: 'Navigation', heading: 'Heading', img: 'Image', icon: 'Icon', svg: 'Icon', menu: 'Menu', menuitem: 'Menu item', option: 'Option', tab: 'Tab',
  region: 'Section', section: 'Section', group: 'Group', dialog: 'Dialog', main: 'Content', text: 'Text',
};
export const kindOf = (p: { tag: string; role?: string }) => (p.role && KIND[p.role]) || KIND[p.tag] || 'Container';

/**
 * The words for what is lit or picked, on a page called `title`.
 * - tag: what the name tag on the outline says while aiming, and what a note is called ("Cell · 07700 900142", "Text · 312 patients", "Container", "Area · 3 elements")
 * - word: the kind alone ("Table"), for the line that says an element is out of view
 */
export function wordsFor(hit: Pick<Hit, 'element' | 'area' | 'count'>, title: string): { tag: string; word: string } {
  if (hit.area) return { tag: hit.count ? `Area · ${hit.count} element${hit.count === 1 ? '' : 's'}` : 'Area', word: 'Area' };
  const { element } = hit;
  if (!element) return { tag: `Page · ${title}`, word: 'Page' };
  const word = kindOf(element);
  return { tag: clip(element.name && word !== 'Container' ? `${word} · ${element.name}` : word), word };   // a container is named for what it is, not by the words inside it
}

/** The way down to the element, as the note's popover shows it: the page, then each real ancestor to the element (its kind; the name is its tip), and which of them is picked now. */
export function crumbsOf(hit: Hit, title: string): { items: { text: string; tip?: string }[]; at: number; up: number } {
  const page = { text: title, tip: 'The whole page' };
  if (hit.area) return { items: [page, { text: 'Area' }], at: 1, up: 0 };
  const n = hit.chain?.length ?? 0, ups = [...(hit.chain ?? (hit.element ? [hit.element] : []))].reverse();
  return { items: [page, ...ups.map((p) => ({ text: kindOf(p), tip: p.name }))], at: hit.chain ? n - (hit.level ?? 0) : hit.element ? 1 : 0, up: n };
}

/** The target for a pick: the element (or the area) as the app said it, on the page it was on. A pick with no element is the page. */
export function targetOf(hit: Hit, page: ShownPage | null, label: string): Target {
  const e = hit.element;
  return {
    surface: 'app',
    ...(page ? { page: { id: page.id, path: page.path, url: page.url } } : {}),
    ...(hit.marks.length ? { marks: hit.marks } : {}),
    ...(e ? { element: { tag: e.tag, role: e.role, name: e.name, text: e.text, rect: e.rect, ...(hit.path ? { path: hit.path } : {}) } } : {}),
    ...(hit.area ? { area: hit.area, inside: hit.inside ?? [] } : {}),
    ...(hit.rev ? { rev: hit.rev } : {}),
    ...(hit.view ? { view: hit.view } : {}),
    label,
  };
}

/** The frame's pixels in Studio's: a point or a box in the frame, from the frame's own box (`r`) and its scale (`k`: Studio's px for one of the frame's). */
export const toStudio = (r: DOMRect, k: number, [x, y, w, h]: Rect): Rect => [r.left + x * k, r.top + y * k, w * k, h * k];
export const toFrame = (r: DOMRect, k: number, x: number, y: number): [number, number] => [(x - r.left) / k, (y - r.top) / k];
