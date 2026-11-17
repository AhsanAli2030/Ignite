/**
 * Pointing into the running app (docs/superpowers/specs/2026-11-15-pointing-design.md, "Inside the app"): what the pieces of `use-pointing.ts` that are
 * about the app need to know. The words (what a part is called, in the name tag and in the chip), the target a pick makes, and where the framed
 * app's pixels are in Studio's. Nothing here reads a mark: a mark is the app's address for a part, opaque to Studio, and the words come from
 * what the app says the part is (its role, its name, its text) and from the page it is on.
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

/** What a part is called: by its role, else its tag. `bare`: its own words say it ("Cancel"), so the chip does not add the kind ("Cancel menu item"); so do the kinds that are no kind at all ("Checked in 3", not "Checked in 3 part"). */
const KIND: Record<string, [word: string, bare?: boolean]> = {
  link: ['Link'], a: ['Link'], button: ['Button'], textbox: ['Field'], input: ['Field'], textarea: ['Field'], combobox: ['Field'], checkbox: ['Field'], switch: ['Switch'],
  search: ['Search'], searchbox: ['Search'], form: ['Form'], table: ['Table'], grid: ['Table'], columnheader: ['Column'], row: ['Row', true], cell: ['Cell', true], list: ['List'], listitem: ['Item', true],
  navigation: ['Navigation'], nav: ['Navigation'], heading: ['Heading'], img: ['Image'], menu: ['Menu'], menuitem: ['Menu item', true], option: ['Option', true], tab: ['Tab'],
  region: ['Section'], section: ['Section'], group: ['Group'], dialog: ['Dialog'], main: ['Page'],
};
const kindOf = (p: { tag: string; role?: string }, marked: boolean, inside: boolean): [string, boolean?] =>
  (p.role && KIND[p.role]) || KIND[p.tag] || [marked ? (inside ? 'Part' : 'Section') : 'Element', true];

/**
 * The words for what is lit or picked, on a page called `title`.
 * - tag: what the name tag on the outline says while aiming ("Table · Appointments", "Button · Confirm", "Menu item · Cancel"): the part's own name, else the page's
 * - chip: what the composer's chip says ("Appointments › Table", "Book online › Confirm button", "Home › Care that fits your week › Book now button", "Appointments › Cancel")
 * - word: the kind alone ("Table"), for the line that says a part is out of view
 */
export function wordsFor(hit: Pick<Hit, 'marks' | 'element' | 'within'>, title: string): { tag: string; chip: string; word: string } {
  const { element, within } = hit;
  if (!element) return { tag: `Page · ${title}`, chip: 'This page', word: 'Page' };
  const marked = hit.marks.length > 0, [word, bare] = kindOf(element, marked, !!within);
  const same = (n?: string) => !n || n.toLowerCase() === title.toLowerCase();
  const own = !same(element.name);
  const last = !own ? word : bare || element.name!.toLowerCase().includes(word.toLowerCase()) ? element.name! : `${element.name} ${word.toLowerCase()}`;   // "Cancel", "Search patients", "Confirm button"
  const around = within && (same(within.name) ? kindOf(within, true, false)[0] : within.name!);
  return { tag: clip(`${word} · ${own ? element.name : title}`), chip: clip([title, around, last].filter(Boolean).join(' › ')), word };
}

/** The target for a pick: the part and the parts around it as the app said them, on the page it was on. A pick with no part is the page. */
export function targetOf(hit: Hit, page: ShownPage | null, label: string): Target {
  const e = hit.element;
  return {
    surface: 'app',
    ...(page ? { page: { id: page.id, path: page.path, url: page.url } } : {}),
    ...(hit.marks.length ? { marks: hit.marks } : {}),
    ...(e ? { element: { tag: e.tag, role: e.role, name: e.name, text: e.text, rect: e.rect } } : {}),
    ...(hit.rev ? { rev: hit.rev } : {}),
    ...(hit.view ? { view: hit.view } : {}),
    label,
  };
}

/** The frame's pixels in Studio's: a point or a box in the frame, from the frame's own box (`r`) and its scale (`k`: Studio's px for one of the frame's). */
export const toStudio = (r: DOMRect, k: number, [x, y, w, h]: Rect): Rect => [r.left + x * k, r.top + y * k, w * k, h * k];
export const toFrame = (r: DOMRect, k: number, x: number, y: number): [number, number] => [(x - r.left) / k, (y - r.top) / k];
