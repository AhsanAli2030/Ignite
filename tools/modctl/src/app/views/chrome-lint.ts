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

/** What to do instead, in the words of the error. */
export const SIDE_MENU_ADVICE =
  'make this area\'s navigation a side menu: a `sideBar` (variant "toggle" or "rail") holding the `brand`, the `navLinks` with variant "list", and the account, and below md a bar with a `mobileNav` (FORMAT.md, "chrome")';

/** The block names whose presets must stay free of layout. */
export const CHROME_BLOCKS = ['headerBar', 'sideBar', 'navLinks', 'brand', 'mobileNav', 'accountMenu'] as const;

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
