/**
 * Chrome markup that can't be drawn right by hand, recognised from its classes — shared by the compiler's warnings
 * (compile.ts lintMarkup / presetChecks) and Studio, which refuses them outright in the apps it builds
 * (studio/builder/src/design-notes.ts).
 *
 * - A hand-rolled side rail: fixed or sticky and full height, a width that changes on hover, or `main` offset to
 *   make room for it. The `sideBar` block draws one in the page's flow, hides its labels while collapsed (instead of
 *   cutting them off) and opens opaque and on top, on hover and on keyboard focus.
 * - A row of links in a header that holds more than a header can: the viewer sees more than HEADER_LINKS_MAX of them. A
 *   header row that long wraps or is cut off; an area with that many links is a side menu (`sideBar` + `navLinks` list).
 * - A chrome-block preset (design.elements) that carries layout: presets apply to every area's chrome, while each
 *   area arranges its own — a top bar's `bg-transparent` or `mx-auto` breaks another area's side rail.
 */

/** The most links a header row holds for any one viewer; more than this is a side menu. */
export const HEADER_LINKS_MAX = 7;

/** A row of section tabs (navLinks variant "tabs") is a row of its own under the header: it holds a few more. */
export const TABS_LINKS_MAX = 9;

/** What to do instead, in the words of the error. */
export const SIDE_MENU_ADVICE =
  'give this area a frame that holds that many: a `sideBar` (variant "toggle" or "rail") or a `dualSide` holding the menu, a `tabBar` (the rest behind its "More" tab), a `mobileNav` with show "always" (a drawer), or a `launcher` home with `breadcrumbs` (FORMAT.md, "chrome", frames)';

/**
 * The frames a signed-in area can have (`chrome.frame`): where its navigation, its account control and its page
 * title live. Each names the blocks it is made of (with the variant, when it matters) and the most links it holds
 * for one person. The compiler checks a chrome against its frame; Studio draws one per app (design-seed.ts).
 */
export interface FrameSpec {
  /** one line: what it looks like */
  about: string;
  /** chrome blocks it must have at the top level of the header (or anywhere in it, for navLinks / breadcrumbs / mobileNav) */
  needs: { el: string; variant?: readonly string[]; show?: string }[];
  /** chrome blocks it never has */
  never: readonly string[];
  /** the most links one person sees in it (Infinity: a side menu or a page of tiles) */
  links: number;
  /** the class its main takes (the page's own container sits inside) */
  main?: string;
}

export const FRAMES = {
  sidebar: { about: 'a grouped side menu beside the page, with a slim top bar', needs: [{ el: 'sideBar', variant: ['open', 'toggle'] }], never: ['dualSide', 'tabBar'], links: Infinity },
  rail: { about: 'an icon rail that opens to labels, with a page-title strip on top', needs: [{ el: 'sideBar', variant: ['rail'] }], never: ['dualSide', 'tabBar'], links: Infinity },
  dual: { about: 'two columns down the side: section icons, and the pages of the chosen one', needs: [{ el: 'dualSide' }], never: ['sideBar'], links: Infinity },
  topbar: { about: 'one top bar holding the links (the rest under "More")', needs: [{ el: 'navLinks' }], never: ['sideBar', 'dualSide', 'tabBar'], links: HEADER_LINKS_MAX },
  tabs: { about: 'a brand bar over a full-width row of section tabs', needs: [{ el: 'navLinks', variant: ['tabs'] }], never: ['sideBar', 'dualSide', 'tabBar'], links: TABS_LINKS_MAX },
  dock: { about: 'a slim title bar and a floating dock of sections at the bottom, on every screen', needs: [{ el: 'tabBar', variant: ['floating'] }], never: ['sideBar', 'dualSide'], links: Infinity },
  tabbar: { about: 'mobile-first: a title bar and a bottom tab bar (side tabs from md up)', needs: [{ el: 'tabBar', variant: ['bottom', 'side'] }], never: ['sideBar', 'dualSide'], links: Infinity },
  launcher: { about: 'no lasting menu: the home is a page of section tiles, inner pages carry breadcrumbs', needs: [{ el: 'breadcrumbs' }], never: ['sideBar', 'dualSide', 'tabBar'], links: Infinity },
  drawer: { about: 'full-width content and a menu button that opens a navigation drawer on every screen', needs: [{ el: 'mobileNav', show: 'always' }], never: ['sideBar', 'dualSide', 'tabBar'], links: Infinity },
  column: { about: 'one narrow centred column with centred links: a personal tool', needs: [], never: ['sideBar', 'dualSide'], links: 6, main: 'mx-auto w-full max-w-3xl' },
} as const satisfies Record<string, FrameSpec>;

export type FrameId = keyof typeof FRAMES;
export const FRAME_IDS = Object.keys(FRAMES) as FrameId[];

/** The block names whose presets must stay free of layout. */
export const CHROME_BLOCKS = ['headerBar', 'sideBar', 'navLinks', 'brand', 'mobileNav', 'accountMenu', 'tabBar', 'dualSide', 'breadcrumbs'] as const;

/** A class without its variants (`md:hover:w-60` → `w-60`) and its important mark. */
const bare = (c: string) => c.split(':').pop()!.replace(/^!/, '').replace(/!$/, '');
const tokens = (classes: unknown) => (typeof classes === 'string' ? classes.split(/\s+/).filter(Boolean) : []);

/** Why this node is a hand-rolled side rail, or null. */
export function handRolledRail(classes: unknown): string | null {
  const t = tokens(classes);
  const b = t.map(bare);
  if (t.some((c) => /(^|:)(group-|peer-)?hover:(w|min-w|max-w)-/.test(c))) return 'a width that changes on hover';
  const pinned = b.some((c) => c === 'fixed' || c === 'sticky');
  const tall = b.some((c) => c === 'inset-y-0' || c === 'inset-0' || /^h-(screen|svh|dvh|lvh)$/.test(c) || /^min-h-(screen|svh|dvh)$/.test(c));
  if (pinned && tall) return 'fixed or sticky positioning at full height';
  return null;
}

/** Why `main` is offset to make room for a hand-rolled rail (`md:pl-16`), or null. */
export function offsetMain(classes: unknown): string | null {
  const hit = tokens(classes).find((c) => /^(p[ls]|m[ls])-(?!0$|auto$)/.test(bare(c)));
  return hit ? `\`${hit}\` makes room for a rail` : null;
}

/**
 * The layout classes in a chrome-block preset's root (`class` / `parts.root`): position, size, margins, display and
 * placement, overflow, and see-through backgrounds. Type, colour, borders and padding are what presets are for.
 */
export function presetLayout(classes: unknown): string[] {
  const LAYOUT =
    /^(fixed|absolute|sticky|relative|static|inset(-[xy])?-.+|(top|bottom|left|right|start|end)-.+|-?(w|h|size|min-w|max-w|min-h|max-h)-.+|-?m[trblxyse]?-.+|block|inline(-block|-flex|-grid)?|flex|grid|hidden|contents|(col|row)-(span|start|end)-.+|order-.+|self-.+|justify-self-.+|overflow(-[xy])?-.+|z-.+|bg-transparent|bg-[a-z-]+\/\d+|opacity-.+)$/;
  return tokens(classes).filter((c) => LAYOUT.test(bare(c)));
}
