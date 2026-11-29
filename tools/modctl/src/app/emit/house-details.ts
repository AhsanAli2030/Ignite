/**
 * The kit's small fixed details, dealt per app (2026-11-29 similarity check). Apps for unrelated businesses had different
 * frames, lists, forms and colours, and a blind judge still called 12 of 28 pairs "same maker": every table had the same
 * small uppercase letter-spaced column heads on a tinted row, the same search box in the same place, the same rounded frame,
 * and every photo field the same dashed drop area with an upload icon in a circle. Those come from the kit, not from the
 * design, and designers wrote the same classes over them ("text-xs font-semibold text-muted-foreground").
 *
 * So each app Studio made (its spec folder holds look.json) is dealt one of each from its own name, written into its
 * design.css. design.css is not in a CSS layer, so it wins over the kit's utility classes. Nothing here names a colour:
 * everything reads the app's own tokens, in light and dark.
 *
 * STUDIO_VARIETY2=off: nothing (the measurement's "before"). Hand-made specs (no look.json) keep the kit's own details.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const T = '[data-el="dataTable"]';
/** Studio's list pages (blocks-data.tsx EntityTable, a Panel around a shadcn table): the same parts, its own markup. */
const L = '[data-el="entityTable"]';
const F = '[data-el="fileInput"][data-part="zone"]';
/** Both tables' head and frame. */
const H = `:is(${T}, ${L})[data-part="head"]`;
const FR = `:is(${T}, ${L})[data-part="frame"]`;

/** How the columns are named. "caps" is the kit's own. */
const HEADS: Record<string, string[]> = {
  caps: [],
  sentence: [`${H} th { text-transform: none; letter-spacing: 0; font-size: 0.875rem; font-weight: 600; color: var(--foreground); }`],
  ruled: [
    `${H}, ${H} tr { background: transparent; }`,
    `${H} th { text-transform: none; font-variant-caps: all-small-caps; letter-spacing: 0.05em; font-size: 0.95rem; font-weight: 600; color: var(--foreground); border-bottom: 2px solid var(--foreground); }`,
  ],
  brand: [
    `${H} { background: color-mix(in oklab, var(--primary) 10%, var(--background)); }`,
    `${H} tr { background: transparent; }`,
    `${H} th { text-transform: none; letter-spacing: 0; font-size: 0.8125rem; font-weight: 600; color: color-mix(in oklab, var(--primary) 72%, var(--foreground)); }`,
  ],
};

/** What holds the table. "card" is the kit's own rounded, bordered box. */
const FRAMES: Record<string, string[]> = {
  card: [],
  open: [`${FR} { border-width: 0; border-radius: 0; box-shadow: none; background: transparent; }`],
  rules: [`${FR} { border-width: 2px 0 1px; border-color: var(--foreground) transparent var(--border); border-radius: 0; box-shadow: none; }`],
};

/**
 * Where the search sits and what it looks like. "start" is the kit table's own (a bordered box from the left); a list page's
 * own is at the end, so each gets the rule it lacks.
 */
const SEARCH: Record<string, string[]> = {
  start: [`${L}[data-part="bar"] { justify-content: flex-start; }`, `${L}[data-part="bar"] > span:first-child:empty { display: none; }`],
  end: [`${T}[data-part="toolbar"] { justify-content: flex-end; }`, `${T}[data-part="toolbar"] > label:first-child { flex: 0 1 18rem; order: 9; }`],
  underline: [
    `${T}[data-part="toolbar"] > label:first-child { flex: 0 1 24rem; }`,
    `${T}[data-part="toolbar"] input[type="search"], ${L}[data-part="search"] input { border-width: 0 0 1px; border-radius: 0; background: transparent; box-shadow: none; }`,
    `${L}[data-part="search"] input { width: 20rem; }`,
  ],
  wide: [
    `${T}[data-part="toolbar"] > label:first-child { flex: 1 1 100%; }`,
    `${L}[data-part="toolbar"], ${L}[data-part="search"] { flex: 1 1 100%; }`,
    `${T}[data-part="toolbar"] input[type="search"], ${L}[data-part="search"] input { width: 100%; height: 2.75rem; border-color: transparent; background: var(--muted); font-size: 0.9375rem; }`,
  ],
};

/** A file or photo field with nothing in it yet. "dashed" is the kit's own drop area. */
const ZONES: Record<string, string[]> = {
  dashed: [],
  row: [
    `${F} { grid-auto-flow: column; justify-content: start; justify-items: start; align-items: center; text-align: start; padding: 0.625rem 0.875rem; border-width: 1px; border-style: solid; }`,
    `${F} > span:first-child { display: none; }`,
  ],
  tile: [
    `${F} { width: min(100%, 12rem); aspect-ratio: 1; align-content: center; border-width: 1px; border-style: solid; background: color-mix(in oklab, var(--primary) 6%, var(--background)); }`,
  ],
};

function pick<T extends Record<string, unknown>>(name: string, salt: string, from: T): keyof T {
  let h = 2166136261;
  for (const c of `${salt}:${name}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 16;
  const keys = Object.keys(from);
  return keys[(h >>> 0) % keys.length] as keyof T;
}

/** This app's dealt details: which of each it has (for tests and reports). */
export function houseDetails(name: string) {
  return { head: pick(name, 'head', HEADS), frame: pick(name, 'frame', FRAMES), search: pick(name, 'search', SEARCH), zone: pick(name, 'zone', ZONES) };
}

/** The CSS of this app's details, or [] for a hand-made spec or with STUDIO_VARIETY2=off. */
export function houseDetailsCss(name: string, specDir: string): string[] {
  if (process.env.STUDIO_VARIETY2 === 'off') return [];
  if (!existsSync(join(specDir, 'look.json'))) return [];
  const d = houseDetails(name);
  const css = [...HEADS[d.head], ...FRAMES[d.frame], ...SEARCH[d.search], ...ZONES[d.zone]];
  return css.length ? [`/* house details (${d.head} heads, ${d.frame} frame, ${d.search} search, ${d.zone} file field): emit/house-details.ts */\n${css.join('\n')}`] : [];
}
