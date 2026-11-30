/**
 * Distinctness: does a new app look like another app Studio has made? Pure functions over manifest JSON and
 * specs/<slug>/look.json, used by the Spec stage's look check and the build's chrome/home checks:
 *   - the look (lookIssues, L1–L9): fonts, palette, signal hue, the drawn hue, monochrome glut, preset, generic
 *     style names, the drawn account control;
 *   - the structure (structureIssues, C1–C3, H1): the public header and footer signatures, the account control,
 *     the home page's composition; and the stock patterns (cliches, H2).
 * A "Studio app" has a look.json (newest first: its drawnAt, else the file's mtime); every other spec with a
 * manifest is a golden/older app and joins only the font and palette comparisons.
 *
 *   bun studio/builder/src/distinct.ts [slugs…]     # every Studio app (or these), their features and every flagged pair
 */
import { entryTime, hiddenFromHistory } from './site/common.ts';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIDGETS, type WidgetSpec } from '../../../tools/modctl/src/app/views/widgets.ts';
import { CHROME_BLOCKS, presetLayout } from '../../../tools/modctl/src/app/views/chrome-lint.ts';
import { CANVAS_HABIT, CANVAS_WINDOW, COLOUR_CANVAS, HUE_BANDS, NEUTRAL_CHROMA, PARTS, HOUSE_AXES, accountProps, bandOfHue, canvasTemperature, degreesOutside, hexLab, lchOf, optionOf, ownerFirst, seedIdsOf, type Canvas, type Lab, type SeedIds } from './design-seed.ts';
import { usableElements } from './pack.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Json = any;
const json = (p: string): Json => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};
const deltaE = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const KIT = WIDGETS as unknown as Record<string, WidgetSpec | undefined>;

export type Issue = { rule: string; text: string };

/**
 * The elements whose layout the draw decides (an option's `needs` naming one of these with a variant is pinned): the complex
 * elements, and the page heading every page opens with.
 */
const PINNED_ELEMENTS = new Set(['chat', 'board', 'gantt', 'notificationCenter', 'attachments', 'calendar', 'map', 'schedule', 'dataTable', 'filters', 'chart', 'thread', 'tabs', 'card', 'gallery', 'pageHeader']);

/**
 * The layouts drawn for this app's complex elements, for the ones the app can use (its backend has what they need).
 * `stateful`: the app has workflows (records moving through states, so a board fits) — a manifest says so only once
 * the build has added the states' labels. Any drawn option may name them (the Lists option names the table and the filters).
 * `props`: the literal settings the option names with its variant (the page heading's size).
 */
export function drawnVariants(ids: SeedIds, manifest: Json, opts: { stateful?: boolean } = {}): { el: string; variant: string; label: string; props?: Record<string, string> }[] {
  if (!PARTS || !manifest) return [];
  const fits = usableElements(manifest);
  const usable = (el: string) => fits(el) || (el === 'board' && !!opts.stateful);
  const out: { el: string; variant: string; label: string; props?: Record<string, string> }[] = [];
  for (const [axis, drawnId] of Object.entries(ids as Record<string, string | undefined>)) {
    const option = drawnId ? optionOf(axis as never, drawnId) : undefined;
    for (const n of option?.needs ?? []) {
      if (!n.variant || !PINNED_ELEMENTS.has(n.el) || !usable(n.el) || out.some((x) => x.el === n.el)) continue;
      out.push({ el: n.el, variant: n.variant, label: option?.label ?? drawnId!, ...(n.props && Object.keys(n.props).length ? { props: { ...n.props } } : {}) });
    }
  }
  return out;
}

/**
 * Sets each usable complex element's preset to the layout drawn for the app, in place: which layout an app gets is
 * the draw's, not a writer's, so it is set here rather than asked for (a preset's other settings stay).
 */
export function pinDrawnVariants(ids: SeedIds, manifest: Json, opts: { stateful?: boolean; family?: readonly string[]; seed?: string } = {}): string[] {
  const design = manifest?.frontend?.design;
  if (!design) return [];
  const pinned: string[] = [];
  // the drawn tokens every element reads: corners, how chosen things are filled, how far things stand off the page, how tight
  for (const [key, want] of Object.entries(drawnTokens(ids))) {
    if (key === 'radius' || key === 'shadows') {
      const shape = (design.shape ??= {});
      if (key === 'radius' && shape.corners === 'square') continue;
      if (shape[key] !== want) (shape[key] = want), pinned.push(`shape.${key}: ${want}`);
    } else if (design[key] !== want) (design[key] = want), pinned.push(`${key}: ${want}`);
  }
  // the small parts every app has (the last tab, the brand's mark, a form's buttons, the way back, the © line): the
  // drawn way of each, read by the kit from design.house
  for (const [axis, key] of Object.entries(HOUSE_AXES) as [keyof SeedIds, string][]) {
    const want = ids[axis];
    if (!want || !optionOf(axis as never, want)) continue;
    const house = (design.house ??= {});
    if (house[key] !== want) (house[key] = want), pinned.push(`house.${key}: ${want}`);
  }
  for (const d of drawnVariants(ids, manifest, opts)) {
    const preset = (design.elements ??= {})[d.el] ?? {};
    const want: Record<string, string> = { variant: d.variant, ...(d.props ?? {}) };
    if (Object.entries(want).every(([k, v]) => preset[k] === v)) continue;
    design.elements[d.el] = { ...preset, ...want };
    pinned.push(`${d.el}: ${Object.values(want).join(' ')}`);
  }
  // the family elements this app shows (a seat plan, a player, a signature pad): one of their layouts, drawn from the
  // app's own name, so two apps asking for the same thing get different layouts; a look's preset that chose one stays
  for (const el of opts.family ?? []) {
    const spec = KIT[el];
    if (!spec || spec.variants.length < 2) continue;
    const preset = (design.elements ??= {})[el] ?? {};
    if (preset.variant) continue;
    let h = 2166136261;
    for (const c of `${opts.seed ?? ''}:${el}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const variant = spec.variants[(h >>> 0) % spec.variants.length];
    design.elements[el] = { ...preset, variant };
    pinned.push(`${el}: ${variant}`);
  }
  return pinned;
}

/** The design tokens the draw sets: shape → corner radius, density → the kit's inside spacing, emphasis, depth → shadows. */
export function drawnTokens(ids: SeedIds): Record<string, string> {
  const out: Record<string, string> = {};
  const radius = ({ square: 'none', soft: 'md', pill: 'xl' } as Record<string, string>)[ids.shape ?? ''];
  if (radius) out.radius = radius;
  if (ids.density && ['compact', 'comfortable', 'spacious'].includes(ids.density)) out.density = ids.density;
  if (ids.emphasis && ['ink', 'primary', 'tint'].includes(ids.emphasis)) out.emphasis = ids.emphasis;
  const shadows = ({ flat: 'none', soft: 'soft', crisp: 'crisp', deep: 'deep' } as Record<string, string>)[ids.depth ?? ''];
  if (shadows) out.shadows = shadows;
  return out;
}

/* ---------- the palette ---------- */

export type Palette = {
  primary: Lab | null;
  background: Lab | null;
  accent: Lab | null;
  hex: { primary: string; background: string; accent: string };
  /** the brand's signal colour: the higher-chroma of primary and accent */
  signal: { hex: string; hue: number; chroma: number; band: string } | null;
  canvas: 'dark' | 'mid' | 'light' | '?';
  /** a near-grey primary on a light canvas */
  mono: boolean;
};

export function paletteOf(design: Json): Palette {
  const c = design?.colors ?? {};
  const hex = { primary: String(c.primary ?? ''), background: String(c.background ?? ''), accent: String(c.accent ?? '') };
  const primary = hexLab(hex.primary);
  const background = hexLab(hex.background);
  const accent = hexLab(hex.accent);
  const cands = ([[hex.primary, primary], [hex.accent, accent]] as [string, Lab | null][]).filter((x): x is [string, Lab] => !!x[1]).map(([h, lab]) => ({ hex: h, ...lchOf(lab) }));
  const top = cands.sort((a, b) => b.c - a.c)[0];
  const signal = top ? { hex: top.hex, hue: Math.round(top.h) % 360, chroma: Math.round(top.c), band: top.c < NEUTRAL_CHROMA ? 'neutral' : bandOfHue(top.h) } : null;
  const L = background?.[0];
  const canvas = L === undefined ? '?' : L < 35 ? 'dark' : L < 80 ? 'mid' : 'light';
  const mono = !!primary && canvas === 'light' && lchOf(primary).c < 10;
  return { primary, background, accent, hex, signal, canvas, mono };
}

/* ---------- the apps ---------- */

export type AppLook = {
  /** whose app it is (look.json `owner`) */
  owner?: string;
  slug: string;
  /** look.json's drawnAt, else its mtime (golden apps: the manifest's mtime) */
  at: number;
  /** made by Studio: it has a look.json */
  studio: boolean;
  fonts: string;
  preset: string;
  corners: string;
  palette: Palette;
  styles: string[];
  elements: Record<string, Json>;
  /** the seed ids it was drawn with (look.json) */
  ids: SeedIds;
  manifest: Json;
};

const fontsOf = (fe: Json) => {
  const d = fe?.design ?? {};
  const h = d.typography?.heading ?? fe?.theme?.font ?? '';
  const b = d.typography?.body ?? fe?.theme?.font ?? '';
  return h || b ? `${h}/${b}` : '';
};

function appLook(slug: string, fe: Json, at: number, studio: boolean, ids: SeedIds, manifest: Json): AppLook {
  const d = fe?.design ?? {};
  return {
    slug, at, studio, ids, manifest,
    fonts: fontsOf(fe),
    preset: String(fe?.theme?.preset ?? ''),
    corners: String(d.shape?.corners ?? fe?.theme?.radius ?? ''),
    palette: paletteOf(d),
    styles: Object.keys(d.styles ?? {}),
    elements: d.elements ?? {},
  };
}

function readApps(root: string, exceptSlug?: string): AppLook[] {
  const dir = path.join(root, 'specs');
  if (!existsSync(dir)) return [];
  const out: AppLook[] = [];
  for (const slug of readdirSync(dir)) {
    if (slug === exceptSlug) continue;
    const mf = path.join(dir, slug, `${slug}.manifest.json`);
    const lf = path.join(dir, slug, 'look.json');
    if (hiddenFromHistory(slug, () => entryTime(lf, mf))) continue;
    const hasLook = existsSync(lf);
    if (!hasLook && !existsSync(mf)) continue;
    const m = json(mf);
    const look = hasLook ? json(lf) : null;
    const drawn = Date.parse(look?.drawnAt ?? '');
    const at = Number.isFinite(drawn) ? drawn : statSync(hasLook ? lf : mf).mtimeMs;
    const ids = look ? { ...seedIdsOf(look.seed), ...(look.seedIds ?? {}) } : {};
    if (!hasLook && !m?.frontend?.design) continue;
    out.push({ ...appLook(slug, m?.frontend ?? {}, at, hasLook, ids, m), ...(look?.owner ? { owner: String(look.owner) } : {}) });
  }
  // the owner's own apps first (design-seed.ts ownerFirst): every check against "the newest apps" sees theirs before others'
  return ownerFirst(out.sort((a, b) => b.at - a.at || a.slug.localeCompare(b.slug)));
}

/** Studio apps (they have a look.json), newest first. */
export function studioApps(root: string, exceptSlug?: string): AppLook[] {
  return readApps(root, exceptSlug).filter((a) => a.studio);
}

/** Every app: the Studio apps newest first, then the golden/older specs (a manifest with a design, no look.json). */
export function allApps(root: string, exceptSlug?: string): AppLook[] {
  const apps = readApps(root, exceptSlug);
  return [...apps.filter((a) => a.studio), ...apps.filter((a) => !a.studio)];
}

/** The measured signal hue bands of the newest `n` Studio apps (for drawSeed's `taken.hueBands`). */
export function recentHueBands(root: string, slug: string, n = 6): string[] {
  return [...new Set(studioApps(root, slug).filter((a) => a.palette.signal).slice(0, n).map((a) => a.palette.signal!.band).filter((b) => b !== 'neutral'))];
}

/** The canvas a look shows first: its dark palette's background when the theme opens dark, else the light one's. */
export function canvasOf(fe: Json): { hex: string; canvas: Canvas | '' } {
  const c = fe?.design?.colors ?? {};
  const hex = String((fe?.theme?.mode === 'dark' && c.dark?.background) || c.background || '');
  return { hex, canvas: canvasTemperature(hex) };
}

/** The canvases of the newest `n` Studio apps, newest first (for drawSeed's `taken.canvases`). */
export function recentCanvases(root: string, slug: string, n = CANVAS_WINDOW): string[] {
  return studioApps(root, slug).slice(0, n).map((a) => canvasOf(a.manifest?.frontend).canvas).filter(Boolean);
}

/** The person said what the page's ground is (a colour, or words like "cream", "dark", "white"): the canvas is theirs. */
export const CANVAS_WORDS = /\b(?:cream|creamy|ivory|paper|parchment|beige|sand|stone|off[- ]?white|white|black|dark|night|navy|charcoal|grey|gray|slate|pastels?|tint(?:ed)?|colou?rs?|palette)\b/i;

/* ---------- the look: L1–L8 ---------- */

/** Style names every template reaches for: an app names its styles in its own business's words. */
export const GENERIC = new Set(['hero', 'heroTitle', 'heroLead', 'eyebrow', 'panel', 'section', 'sectionTitle', 'sectionHead', 'kpi', 'kpiLabel', 'kpiValue', 'kpiGrid', 'badge', 'grid2', 'grid3', 'btnPrimary', 'btnGhost', 'lead', 'card']);
const MONO_COLOURS = new Set(['mono-accent', 'bw-neon']);
const ACCOUNT_KEYS = ['variant', 'face', 'panel', 'signedOut'] as const;

const paletteDistance = (a: Palette, b: Palette): number | null => {
  if (!a.primary || !a.background || !b.primary || !b.background) return null;
  return 0.4 * deltaE(a.primary, b.primary) + 0.35 * deltaE(a.background, b.background) + 0.25 * deltaE(a.accent ?? a.primary, b.accent ?? b.primary);
};
const signalText = (p: Palette) => (p.signal ? `${p.signal.hex} (${p.signal.band}${p.signal.band === 'neutral' ? '' : ` ${p.signal.hue}°`})` : '—');
const band = (id: string) => HUE_BANDS.find((b) => b.id === id);

/** A kit default: a literal prop's first value, a variant the first variant (the convention widgets.ts follows). */
function kitDefault(el: string, key: string): string | undefined {
  const spec = KIT[el];
  if (!spec) return undefined;
  if (key === 'variant') return spec.variants[0];
  const p = spec.props[key];
  return p?.kind.k === 'lit' ? p.kind.values?.[0] : undefined;
}

/** A colour's relative luminance; null when it isn't #rgb or #rrggbb. */
function lum(hex: unknown): number | null {
  if (typeof hex !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : hex;
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ratio = (a: unknown, b: unknown) => {
  const [x, y] = [lum(a), lum(b)];
  return x === null || y === null ? null : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/**
 * L10: the pairs that must read, in light and in dark, measured rather than asked for. What the person named themselves
 * stays: a pair is only sent back when one of its colours is Studio's own choice.
 */
export function contrastProblems(colors: Json, named: readonly string[] = []): Issue[] {
  if (!colors) return [];
  const mine = new Set(named.map((c) => c.toLowerCase()));
  const out: Issue[] = [];
  const check = (mode: string, c: Json) => {
    const card = c.card ?? c.background;
    const pairs: [string, unknown, unknown, number][] = [
      ['foreground on background', c.foreground, c.background, 4.5],
      ['foreground on card', c.foreground, card, 4.5],
      ['mutedForeground on background', c.mutedForeground, c.background, 4.5],
      ['mutedForeground on card', c.mutedForeground, card, 4.5],
      ['primaryForeground on primary', c.primaryForeground, c.primary, 4.5],
    ];
    for (const [what, fg, bg, need] of pairs) {
      const r = ratio(fg, bg);
      if (r === null || r >= need) continue;
      if (typeof fg === 'string' && typeof bg === 'string' && mine.has(fg.toLowerCase()) && mine.has(bg.toLowerCase())) continue;
      out.push({ rule: 'L10', text: `design.colors${mode}: ${what} is ${r.toFixed(2)}:1 (${String(fg)} on ${String(bg)}) and has to reach ${need}:1` });
    }
  };
  const { dark, ...light } = colors;
  check('', light);
  if (dark) check('.dark', dark);
  return out;
}

/**
 * What makes a look (not yet on disk: `{ theme, brand, design }`) too close to the apps before it, each with the
 * other app and its values so the next try can move away. `ids`: the seed it was drawn with. `person`: what the
 * person chose themselves (their colours, their fonts, their account control) is not judged.
 */
export function lookIssues(root: string, slug: string, look: Json, opts: { ids?: SeedIds; person?: { colours: boolean; fonts: boolean; account?: boolean; canvas?: boolean } } = {}): Issue[] {
  const own = appLook(slug, look ?? {}, Date.now(), true, opts.ids ?? {}, null);
  const ids = opts.ids ?? {};
  const person = opts.person ?? { colours: false, fonts: false };
  const apps = readApps(root, slug);
  const studio = apps.filter((a) => a.studio);
  // fonts and palette: the newest 20 Studio apps and every golden/older app
  const near = [...studio.slice(0, 20), ...apps.filter((a) => !a.studio)];
  const out: Issue[] = [];
  const p = own.palette;

  if (!person.fonts && own.fonts) {
    for (const o of near) if (o.fonts === own.fonts) out.push({ rule: 'L1', text: `${o.slug} already uses the same fonts (${own.fonts}): choose another heading and body pair` });
  }
  if (!person.colours) {
    for (const o of near) {
      const d = paletteDistance(p, o.palette);
      if (d !== null && d < 15) out.push({ rule: 'L2', text: `${o.slug} has nearly the same palette (primary ${o.palette.hex.primary}, background ${o.palette.hex.background}, accent ${o.palette.hex.accent || '—'}; distance ${d.toFixed(1)} of at least 15): move the primary, background and accent well away from it` });
    }
    if (p.signal) {
      for (const o of studio.filter((a) => a.palette.signal).slice(0, 6)) {
        if (o.palette.signal!.band === p.signal.band && o.palette.canvas === p.canvas) out.push({ rule: 'L3', text: `${o.slug}, one of the last 6 apps, has the same signal family on the same canvas (${signalText(o.palette)} on a ${o.palette.canvas} canvas): take the signal colour into another hue family, or change the canvas` });
      }
    }
    const want = ids.hue ? band(ids.hue) : undefined;
    if (want && p.signal) {
      if (p.signal.band === 'neutral') {
        if (!MONO_COLOURS.has(ids.colour ?? '')) out.push({ rule: 'L4', text: `the signal colour ${p.signal.hex} has no hue (chroma ${p.signal.chroma}), but the drawn hue family is ${optionOf('hue', ids.hue)?.text ?? ids.hue} (LCh hue ${want.from}–${want.to}°): make the primary or accent a clear ${want.id}` });
      } else {
        const off = degreesOutside(p.signal.hue, want.id);
        if (off > 10) out.push({ rule: 'L4', text: `the signal colour ${p.signal.hex} sits at hue ${p.signal.hue}° (${p.signal.band}), ${Math.round(off)}° outside the drawn family ${optionOf('hue', ids.hue)?.text ?? ids.hue} (LCh hue ${want.from}–${want.to}°): bring it into ${want.id}` });
      }
    }
    if (p.mono && !MONO_COLOURS.has(ids.colour ?? '')) {
      const monos = studio.slice(0, 6).filter((a) => a.palette.mono);
      if (monos.length >= 2) out.push({ rule: 'L5', text: `a near-grey primary (${p.hex.primary}) on a light canvas, like ${monos.map((a) => `${a.slug} (${a.palette.hex.primary})`).join(' and ')} among the last 6 apps: give the primary a real colour` });
    }
  }
  if (own.preset) {
    for (const o of studio.slice(0, 2)) if (o.preset === own.preset) out.push({ rule: 'L6', text: `${o.slug}, one of the last 2 apps, uses the same theme preset "${own.preset}": choose another preset` });
  }
  const generic = own.styles.filter((s) => GENERIC.has(s));
  if (generic.length >= 4) out.push({ rule: 'L7', text: `design.styles uses ${generic.length} generic names (${generic.join(', ')}): name the styles in this business's own words (its things, its paperwork, its places), at most 3 generic ones` });
  // L12: the canvas is not the one the newest apps keep repeating (cream after cream), unless the drawn colour strategy makes it or
  // the person said what the ground is
  if (!person.colours && !person.canvas) {
    const { hex, canvas } = canvasOf(look);
    const asked: string[] = [...(COLOUR_CANVAS[ids.colour ?? ''] ?? []), ...(ids.character === 'dark-tech' ? ['dark'] : [])];
    const same = studio.slice(0, CANVAS_WINDOW).filter((a) => canvasOf(a.manifest?.frontend).canvas === canvas);
    if (canvas && !asked.includes(canvas) && same.length >= CANVAS_HABIT) {
      const strategy = optionOf('colour', ids.colour);
      out.push({ rule: 'L12', text: `design.colors${look?.theme?.mode === 'dark' ? '.dark' : ''}.background ${hex} makes a ${canvas} canvas, like ${same.map((a) => `${a.slug} (${canvasOf(a.manifest?.frontend).hex})`).join(' and ')} among the ${CANVAS_WINDOW} newest apps: ${asked.length && strategy ? `the drawn colour strategy (${strategy.text}) makes a ${asked.join(', ')} canvas — use one of those` : 'give this app a canvas of another temperature (white, cool, a pale tint of its own hue, a mid-tone or dark)'}, with the dark set to match` });
    }
  }
  // L13: style names the newest apps already share (a house set every look inherits): this app names its own
  const used = new Map<string, number>();
  for (const a of studio.slice(0, 12)) for (const s of new Set(a.styles)) used.set(s, (used.get(s) ?? 0) + 1);
  const shared = own.styles.filter((s) => (used.get(s) ?? 0) >= 3 && !GENERIC.has(s));
  if (shared.length >= 2) out.push({ rule: 'L13', text: `design.styles: ${shared.slice(0, 6).map((s) => `@${s}`).join(', ')}${shared.length > 6 ? ' …' : ''} are names three or more of the 12 newest Studio apps already use: name these styles from this business's own world (\`renames\` in adjust_look keeps every "@name" use in step)` });

  const drawn = PARTS && !person.account && ids.account ? accountProps(ids.account) : undefined;
  if (drawn) {
    const preset = own.elements.accountMenu as Record<string, unknown> | undefined;
    const keys = ACCOUNT_KEYS.filter((k) => drawn[k] !== undefined);
    const want = keys.map((k) => `${k} "${drawn[k]}"`).join(', ');
    if (!preset) out.push({ rule: 'L8', text: `design.elements.accountMenu is missing: the drawn account control (${optionOf('account', ids.account)?.label}) is ${want}` });
    else {
      const off = keys.filter((k) => String(preset[k] ?? kitDefault('accountMenu', k) ?? '') !== drawn[k]);
      if (off.length) out.push({ rule: 'L8', text: `design.elements.accountMenu has ${off.map((k) => `${k} "${String(preset[k] ?? kitDefault('accountMenu', k) ?? '—')}"`).join(', ')}; the drawn account control (${optionOf('account', ids.account)?.label}) is ${want}` });
    }
  }
  // L11: the complex elements the app has are set to the layouts drawn for it, so the next app's look different
  // (a new app's manifest isn't written yet: the Spec stage pins them itself with pinDrawnVariants)
  const manifest = json(path.join(root, 'specs', slug, `${slug}.manifest.json`));
  if (manifest) {
    const wf = path.join(root, 'specs', slug, 'workflows');
    const stateful = existsSync(wf) && readdirSync(wf).some((f) => f.endsWith('.workflow.json'));
    for (const d of drawnVariants(ids, manifest, { stateful })) {
      const preset = own.elements[d.el] as { variant?: unknown } | undefined;
      if (preset?.variant !== d.variant) out.push({ rule: 'L11', text: `design.elements.${d.el} should be variant "${d.variant}" (${d.label}), drawn for this app: ${preset ? `it has "${String(preset.variant ?? 'none')}"` : 'it is missing'}` });
    }
  }
  // L9: chrome-block presets apply to every area's chrome, while each area arranges its own (a top bar's
  // bg-transparent or mx-auto broke a staff rail): type and colour only
  for (const b of CHROME_BLOCKS) {
    const p = own.elements[b] as { class?: unknown; parts?: { root?: unknown } } | undefined;
    const layout = p ? [...presetLayout(p.class), ...presetLayout(p.parts?.root)] : [];
    if (layout.length) out.push({ rule: 'L9', text: `design.elements.${b} carries layout (${layout.slice(0, 4).join(' ')}): presets of the chrome blocks apply to every area, so keep them to type and colour — position, size, margins, display, overflow and see-through backgrounds go on each use` });
  }
  return out;
}

/* ---------- structure: the chrome ---------- */

type Node = Record<string, Json> & { el: string };
const isNode = (n: unknown): n is Node => !!n && typeof n === 'object' && !Array.isArray(n) && typeof (n as Node).el === 'string';
const nodesOf = (v: unknown): Node[] => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []);
type Views = Record<string, Json> | undefined;

/** A node's child nodes; a `use` gives its fragment's (frontend.views). */
function childrenOf(n: Node, views: Views): Node[] {
  if (n.el === 'use' && views && typeof n.view === 'string') {
    const f = views[n.view];
    return nodesOf(f?.children ?? f?.view ?? f);
  }
  return nodesOf(n.children);
}

export const CHROME_PARTS = new Set(['brand', 'navLinks', 'accountMenu', 'themeToggle', 'mobileNav', 'bell', 'headerBar', 'footerLinks', 'socialLinks', 'smallPrint', 'siteHeader', 'siteFooter']);
const PLAIN = new Set(['div', 'header', 'footer', 'nav', 'section', 'main', 'aside', 'article', 'use']);

/** A part's props with the app's preset under them (design.elements.<el>: the preset first, the node wins). */
const effective = (n: Node, elements: Json) => ({ ...(elements?.[n.el] ?? {}), ...n }) as Record<string, Json>;
const val = (el: string, props: Record<string, Json>, key: string) => String(props[key] ?? kitDefault(el, key) ?? '-');

/** One chrome part as it appears in a signature, with its key props. */
function partSig(n: Node, elements: Json): string {
  const p = effective(n, elements);
  switch (n.el) {
    case 'accountMenu': return `accountMenu:${ACCOUNT_KEYS.map((k) => val('accountMenu', p, k)).join('·')}`;
    case 'navLinks': return `navLinks:${val('navLinks', p, 'variant')}`;
    case 'mobileNav': return `mobileNav:${val('mobileNav', p, 'variant')}·${val('mobileNav', p, 'show')}`;
    case 'footerLinks': return `footerLinks:${val('footerLinks', p, 'variant')}`;
    case 'headerBar': return `headerBar:${val('headerBar', p, 'variant')}`;
    case 'siteHeader': return `siteHeader[${p.account ?? '-'},${p.theme ?? '-'}]`;
    default: return n.el;
  }
}

/** The chrome parts inside a node, in document order (hand-written links and menus: 'markup'). */
function partsIn(n: Node, elements: Json, views: Views, out: string[] = []): string[] {
  if (CHROME_PARTS.has(n.el)) {
    out.push(partSig(n, elements));
    if (n.el === 'siteHeader' || n.el === 'siteFooter') return out;
  } else if (n.el === 'a' || n.el === 'menu') {
    if (out[out.length - 1] !== 'markup') out.push('markup');
    return out;
  }
  for (const c of childrenOf(n, views)) partsIn(c, elements, views, out);
  return out;
}

/**
 * The arrangement of a chrome header or footer as a stable string: wrappers with one child are looked through
 * (a headerBar is kept as a prefix), then each child of the first row with several children is a group, listing
 * the chrome parts it holds in order with their key props (after the app's design.elements preset).
 * E.g. `headerBar:sticky>[brand][navLinks:underline][accountMenu:face·circle·dropdown·links|mobileNav:sheet·phone]`;
 * an app with the one-node kit chrome: `siteHeader[menu,bar]`. No chrome: ''.
 */
export function chromeSig(chromeNodes: unknown, designElements?: Json, views?: Views): string {
  let row = nodesOf(chromeNodes);
  const prefix: string[] = [];
  while (row.length === 1) {
    const n = row[0];
    if (n.el === 'headerBar') prefix.push(partSig(n, designElements));
    else if (CHROME_PARTS.has(n.el) || !PLAIN.has(n.el)) break;
    const next = childrenOf(n, views);
    if (!next.length) break;
    row = next;
  }
  const groups = row.map((n) => partsIn(n, designElements, views)).filter((g) => g.length);
  if (!prefix.length && groups.length === 1 && groups[0].length === 1) return groups[0][0];
  return `${prefix.map((p) => `${p}>`).join('')}${groups.map((g) => `[${g.join('|')}]`).join('')}`;
}

/** The first accountMenu in the chrome, and whether it sits inside a mobileNav. */
function findAccount(nodes: Node[], views: Views, inNav = false): { node: Node; inNav: boolean } | null {
  let nested: { node: Node; inNav: boolean } | null = null;
  for (const n of nodes) {
    if (n.el === 'accountMenu') {
      if (!inNav) return { node: n, inNav };
      nested ??= { node: n, inNav };
      continue;
    }
    if (n.el === 'siteHeader') continue;
    const hit = findAccount(childrenOf(n, views), views, inNav || n.el === 'mobileNav');
    if (hit && !hit.inNav) return hit;
    nested ??= hit;
  }
  return nested;
}

const anyNode = (nodes: Node[], views: Views, test: (n: Node) => boolean): Node | null => {
  for (const n of nodes) {
    if (test(n)) return n;
    const hit = anyNode(childrenOf(n, views), views, test);
    if (hit) return hit;
  }
  return null;
};

/**
 * How the chrome presents the account: `variant·face·panel·signedOut@bar` (or `@mobileNav` when the accountMenu
 * sits in the phone/overlay menu); `mobileNav` when there is no accountMenu but a mobileNav carries the account's
 * links; `siteHeader:<account>` for the kit header; `markup` for hand-written sign-in links; else `none`.
 */
export function accountSig(chrome: unknown, designElements?: Json, views?: Views): string {
  const nodes = nodesOf(chrome);
  const hit = findAccount(nodes, views);
  if (hit) {
    const p = effective(hit.node, designElements);
    return `${ACCOUNT_KEYS.map((k) => val('accountMenu', p, k)).join('·')}@${hit.inNav ? 'mobileNav' : 'bar'}`;
  }
  const site = anyNode(nodes, views, (n) => n.el === 'siteHeader');
  if (site) return `siteHeader:${effective(site, designElements).account ?? '-'}`;
  const nav = anyNode(nodes, views, (n) => n.el === 'mobileNav');
  if (nav && String(effective(nav, designElements).account ?? true) !== 'false') return 'mobileNav';
  const link = anyNode(nodes, views, (n) => (n.el === 'a' || n.el === 'button') && /login|sign|register|join|account/i.test(JSON.stringify([n.to, n.action, n.text]) ?? ''));
  return link ? 'markup' : 'none';
}

/** Does an account signature present the drawn account props (accountProps)? Props a draw leaves out match anything. */
export function accountMatches(sig: string, drawn: Record<string, string>): boolean {
  const placement = drawn.placement ?? 'bar';
  if (sig === 'mobileNav') return placement === 'mobileNav';
  const [tuple, at] = sig.split('@');
  if (!at) return false;
  const vals = tuple.split('·');
  return at === placement && ACCOUNT_KEYS.every((k, i) => drawn[k] === undefined || vals[i] === drawn[k]);
}

const accountText = (p: Record<string, string>) =>
  `${ACCOUNT_KEYS.filter((k) => p[k] !== undefined).map((k) => `${k} ${p[k]}`).join(' · ')}${p.placement === 'mobileNav' ? ', inside the mobileNav' : ''}`;

/* ---------- structure: the home page ---------- */

const FLAGS = ['h1', 'img', 'search', 'records', 'stats', 'quote', 'steps', 'map'] as const;
const RECORD_BLOCKS = new Set(['table', 'grid', 'list', 'cards']);
const STAT_BLOCKS = new Set(['kpi', 'stats', 'chart']);

function flagsOf(n: Node): string[] {
  const t = n.block?.type;
  const f: string[] = [];
  if (n.el === 'h1' || n.el === 'pageHeader') f.push('h1');
  if (n.el === 'img' || n.el === 'gallery') f.push('img');
  if (n.el === 'searchBar' || (n.el === 'form' && n.action && typeof n.action === 'object' && 'query' in n.action)) f.push('search');
  if (['each', 'rail', 'dataTable'].includes(n.el) || (n.el === 'block' && RECORD_BLOCKS.has(t))) f.push('records');
  if (['kpi', 'stat', 'statGrid', 'chart'].includes(n.el) || (n.el === 'block' && STAT_BLOCKS.has(t))) f.push('stats');
  if (n.el === 'blockquote' || n.el === 'quote') f.push('quote');
  if (n.el === 'steps') f.push('steps');
  if (n.el === 'map') f.push('map');
  return f;
}

/** A view's top-level nodes, looking through wrappers that hold everything (`[{ el: "main", children: […] }]`). */
function topLevel(view: unknown, views: Views): Node[] {
  let row = nodesOf(view);
  while (row.length === 1 && ['div', 'main', 'article', 'use'].includes(row[0].el)) {
    const next = childrenOf(row[0], views);
    if (next.length < 1) break;
    row = next;
  }
  return row;
}

/**
 * The home page's composition: one token per top-level node, the things found in it (to depth 4) joined by '+'
 * — h1, img, search, records, stats, quote, steps, map — or 'text'. E.g. ['h1+img', 'records', 'text', 'stats'].
 */
export function homeTokens(view: unknown, views?: Views): string[] {
  return topLevel(view, views).map((top) => {
    const found = new Set<string>();
    const walk = (n: Node, depth: number) => {
      for (const f of flagsOf(n)) found.add(f);
      if (depth < 4) for (const c of childrenOf(n, views)) walk(c, depth + 1);
    };
    walk(top, 0);
    return FLAGS.filter((f) => found.has(f)).join('+') || 'text';
  });
}

function levenshtein<T>(a: readonly T[], b: readonly T[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Two home pages open the same way and run alike: the same first token, and ≥ 75% alike token by token. */
export function homeSimilar(a: readonly string[], b: readonly string[]): boolean {
  if (!a.length || !b.length || a[0] !== b[0]) return false;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length) >= 0.75;
}

/* ---------- stock patterns (H2) ---------- */

const INLINE = new Set(['em', 'i', 'strong', 'b', 'span', 'small', 'a', 'mark', 'u', 'time', 'code', 'icon', 'br']);
const STOCK = /\b(to|at) your (door|doorstep)\b|feels? like (home|yours)|all in one place|made (simple|easy)|your \w+, your way|seamless(ly)?|effortless(ly)?/gi;
const DOT_LIST = /\S\s[·•|/]\s\S/;

/** A node's own words: its text and its string and inline children (not those of block children). */
function ownText(n: Node, views: Views): string {
  const bits: string[] = [];
  if (typeof n.text === 'string') bits.push(n.text);
  for (const c of Array.isArray(n.children) ? n.children : []) {
    if (typeof c === 'string') bits.push(c);
    else if (isNode(c) && INLINE.has(c.el)) bits.push(ownText(c, views));
  }
  return bits.join('').replace(/\s+/g, ' ').trim();
}

function flatten(nodes: Node[], views: Views, out: Node[] = []): Node[] {
  for (const n of nodes) {
    out.push(n);
    flatten(childrenOf(n, views), views, out);
  }
  return out;
}

const quote = (s: string) => `"${s.length > 70 ? `${s.slice(0, 69)}…` : s}"`;

/**
 * The house-style habits on a page: a dot-list eyebrow ("A · B · C") just before the first h1, an h1 that ends in
 * an italic phrase, stock phrases ("to your door", "feels like home", "seamless" …), and the formula opening
 * (eyebrow → h1 → lead → two links → photo) in the first section.
 */
export function cliches(pageView: unknown, views?: Views): string[] {
  const all = flatten(nodesOf(pageView), views);
  const out: string[] = [];

  const h1 = all.findIndex((n) => n.el === 'h1');
  if (h1 > 0) {
    for (let i = h1 - 1; i >= 0; i--) {
      const t = ownText(all[i], views);
      if (!t) continue;
      if (['p', 'span', 'small', 'div', 'strong'].includes(all[i].el) && t.length <= 80 && DOT_LIST.test(t)) out.push(`dot-list eyebrow ${quote(t)}`);
      break;
    }
  }
  for (const n of all) {
    if (n.el === 'h1' && Array.isArray(n.children)) {
      const kids = (n.children as unknown[]).filter((c) => !(typeof c === 'string' && !c.trim()));
      const last = kids[kids.length - 1];
      if (isNode(last) && (last.el === 'em' || last.el === 'i' || /(^|\s)italic(\s|$)/.test(String(last.class ?? '')))) out.push(`h1 ends in an italic phrase ${quote(ownText(last, views))}`);
    }
    // the kit's page heading: `*words*` are its emphasis part, so a title ending in them is the same habit
    if (n.el === 'pageHeader' && typeof n.title === 'string' && /\*[^*]+\*[.!?…]?\s*$/.test(n.title)) out.push(`pageHeader title ends in an emphasised phrase ${quote(n.title)}`);
  }

  const phrases = new Set<string>();
  for (const n of all) {
    const texts = [ownText(n, views), ...['title', 'lead', 'label', 'eyebrow', 'subtitle'].map((k) => n[k]).filter((x): x is string => typeof x === 'string')];
    for (const t of texts) for (const m of t.matchAll(STOCK)) phrases.add(m[0].toLowerCase());
  }
  for (const p of phrases) out.push(`stock phrase "${p}"`);

  const first = topLevel(pageView, views)[0];
  if (first) {
    const seq = flatten([first], views);
    const steps: ((n: Node) => boolean)[] = [
      (n) => (n.el === 'p' || n.el === 'span') && !!ownText(n, views) && ownText(n, views).length <= 80,
      (n) => n.el === 'h1',
      (n) => n.el === 'p' && !!ownText(n, views),
      (n) => n.el === 'a',
      (n) => n.el === 'a',
      (n) => n.el === 'img',
    ];
    let k = 0;
    for (const n of seq) if (k < steps.length && steps[k](n)) k++;
    if (k === steps.length) out.push('the formula opening: eyebrow → h1 → lead → two links → photo');
  }
  return out;
}

/* ---------- structure of an app ---------- */

/**
 * The heading a page opens with: its first `pageHeader`'s title (the page's own title when it gives none) or its first `h1`'s words,
 * else the page's title. Templates (`{$user.firstName}`) are kept as written.
 */
export function headingOf(page: Json, views?: Views): string {
  const title = typeof page?.title === 'string' ? page.title : '';
  const first = flatten(nodesOf(page?.view), views).find((n) => n.el === 'pageHeader' || n.el === 'h1');
  const words = !first ? title : first.el === 'pageHeader' ? (typeof first.title === 'string' ? first.title : title) : ownText(first, views);
  return words.replace(/\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export type Structure = {
  surface: string; header: string; footer: string; account: string; home: string[]; homePage: string | null; dashboard: string[]; frames?: Record<string, string>;
  /** the headings of the pages the staff roles land on (one per page, in the order of the sign-in landings) */
  headings?: string[];
};

/**
 * The frame a signed-in area's chrome is drawn in (`chrome.frame`); for an app made before frames, the one its blocks
 * make: a sideBar (rail or not), a tabBar, a row of tabs, else a top bar.
 */
export function frameSig(chrome: Json): string {
  if (typeof chrome?.frame === 'string') return chrome.frame;
  const top: Json[] = Array.isArray(chrome?.header) ? chrome.header : [];
  const side = top.find((n) => n?.el === 'sideBar');
  if (side) return side.variant === 'rail' ? 'rail' : 'sidebar';
  if (top.some((n) => n?.el === 'dualSide')) return 'dual';
  const tab = top.find((n) => n?.el === 'tabBar');
  if (tab) return tab.variant === 'floating' ? 'dock' : 'tabbar';
  const text = JSON.stringify(chrome?.header ?? []);
  if (/"variant":"tabs"/.test(text)) return 'tabs';
  if (/"show":"always"/.test(text)) return 'drawer';
  return chrome?.header ? 'topbar' : 'kit';
}

/** The public surface's header, footer and account signatures and its home page's tokens (no public surface: the first customer area). */
export function structureOf(manifest: Json): Structure | null {
  const fe = manifest?.frontend;
  const surfaces: [string, Json][] = Array.isArray(fe?.surfaces)
    ? fe.surfaces.map((s: Json, i: number) => [String(s?.id ?? s?.name ?? i), s])
    : Object.entries(fe?.surfaces ?? {});
  if (!surfaces.length) return null;
  const pick = surfaces.find(([, s]) => s?.access === 'public') ?? surfaces.find(([, s]) => s?.layout === 'account' || s?.layout === 'storefront') ?? surfaces[0];
  const [name, s] = pick;
  const els = fe.design?.elements;
  const views = fe.views as Views;
  const kit = `kit:${s?.layout ?? '?'}`;
  const header = nodesOf(s?.chrome?.header);
  const footer = nodesOf(s?.chrome?.footer);
  const page = (fe.pages ?? []).find((p: Json) => p?.id === s?.home);
  // the page the main staff role lands on (else the first staff area's opening page): where two apps' insides look alike
  const console_ = surfaces.find(([, a]) => a?.layout === 'console')?.[1];
  const pages: Json[] = fe.pages ?? [];
  const consoles = new Set(surfaces.filter(([, a]) => a?.layout === 'console').map(([id]) => id));
  const landed = Object.values((fe.auth?.landing ?? {}) as Record<string, string>).map((id) => pages.find((p) => p?.id === id)).find((p) => p && consoles.has(p.surface));
  const staffHome = landed ?? (console_ ? pages.find((p: Json) => p?.id === console_.home) : undefined);
  // each kind of signed-in area's frame (the first of its kind)
  const frames: Record<string, string> = {};
  for (const [, a] of surfaces) if (a?.access !== 'public' && a?.chrome && (a.layout === 'console' || a.layout === 'account') && !frames[a.layout]) frames[a.layout] = frameSig(a.chrome);
  // what the staff homes are headed (where "Today's …" became every app's opening line)
  const homes = [...new Set(Object.values((fe.auth?.landing ?? {}) as Record<string, string>))].map((id) => pages.find((p) => p?.id === id)).filter((p) => p && consoles.has(p.surface));
  const headings = [...new Set((homes.length ? homes : staffHome ? [staffHome] : []).map((p) => headingOf(p, views)).filter(Boolean))];
  return {
    surface: name,
    header: header.length ? chromeSig(header, els, views) || 'markup' : kit,
    footer: footer.length ? chromeSig(footer, els, views) || 'markup' : kit,
    account: header.length ? accountSig(header, els, views) : kit,
    home: page?.view ? homeTokens(page.view, views) : page ? ['kit'] : [],
    homePage: page?.id ?? null,
    dashboard: staffHome?.view ? homeTokens(staffHome.view, views) : [],
    frames,
    headings,
  };
}

export type OtherStructure = { slug: string; structure: Structure; labels: { header?: string; account?: string; footer?: string; home?: string } };

const labelsOf = (ids: SeedIds) => ({
  header: optionOf('header', ids.header)?.label,
  account: optionOf('account', ids.account)?.label,
  footer: optionOf('footer', ids.footer)?.label,
  home: optionOf('home', ids.home)?.label,
});

/** The newest `n` Studio apps' structures and the header/account/footer/home they were drawn with. */
export function otherStructures(root: string, slug: string, n = 12): OtherStructure[] {
  const out: OtherStructure[] = [];
  for (const a of studioApps(root, slug)) {
    if (out.length >= n) break;
    const structure = structureOf(a.manifest);
    if (structure) out.push({ slug: a.slug, structure, labels: labelsOf(a.ids) });
  }
  return out;
}

/**
 * The build's checks on the public chrome and home page: C1/C2 the same header/footer signature as another app,
 * C3 an account control other than the one drawn (with the chrome blocks only), H1 a home page composed like another's.
 */
/** How many of the newest apps a signed-in area's frame may not repeat (there are ten frames). */
export const FRAME_WINDOW = 4;

export function structureIssues(own: { header?: string; footer?: string; account?: string; home?: string[]; dashboard?: string[]; frame?: { layout: string; id: string } }, others: OtherStructure[], drawnAccountProps?: Record<string, string>): Issue[] {
  const out: Issue[] = [];
  for (const [i, o] of others.entries()) {
    const s = o.structure;
    if (own.frame && i < FRAME_WINDOW && s.frames?.[own.frame.layout] === own.frame.id) out.push({ rule: own.frame.layout === 'account' ? 'S2' : 'S1', text: `${o.slug}, made just before, has its ${own.frame.layout === 'account' ? 'customer' : 'staff'} area in the same "${own.frame.id}" frame: this app's is the frame its task names, composed so it doesn't read as that app` });
    if (own.header && own.header === s.header) out.push({ rule: 'C1', text: `${o.slug} has the same header (${s.header}${o.labels.header ? `, its "${o.labels.header}" header` : ''}): arrange this app's header differently` });
    if (own.footer && own.footer === s.footer) out.push({ rule: 'C2', text: `${o.slug} has the same footer (${s.footer}${o.labels.footer ? `, its "${o.labels.footer}" footer` : ''}): arrange this app's footer differently` });
    if (own.dashboard?.length && s.dashboard?.length && homeSimilar(own.dashboard, s.dashboard)) out.push({ rule: 'H3', text: `${o.slug}'s dashboard is built the same way (${s.dashboard.join(' / ')} against ${own.dashboard.join(' / ')}): build this one as its own direction says, around what this business watches` });
    if (own.home?.length && homeSimilar(own.home, s.home)) out.push({ rule: 'H1', text: `${o.slug}'s home page is composed the same way (${s.home.join(' / ')} against ${own.home.join(' / ')}): open and order the home page differently` });
  }
  if (PARTS && drawnAccountProps && own.account && !accountMatches(own.account, drawnAccountProps)) {
    out.push({ rule: 'C3', text: `the account control is ${own.account}, not the one drawn (${accountText(drawnAccountProps)}): set the accountMenu (or its design.elements preset) to exactly that` });
  }
  return out;
}

/* ---------- for the look agent: the looks already taken ---------- */

/** The looks other apps already have, one line each (Studio apps newest first, then the golden/older ones). */
export function takenLooks(root: string, slug: string): string[] {
  return allApps(root, slug).map((a) => {
    const p = a.palette;
    const l = labelsOf(a.ids);
    const drawn = [l.header && `header ${l.header}`, l.account && `account ${l.account}`, l.footer && `footer ${l.footer}`, l.home && `home ${l.home}`].filter(Boolean);
    const ground = canvasOf(a.manifest?.frontend);
    return [
      `${a.slug}: fonts ${a.fonts || '?'}`,
      `signal ${signalText(p)}`,
      ground.canvas ? `${ground.canvas} canvas ${ground.hex}` : `${p.canvas} canvas`,
      `${a.corners || '?'} corners`,
      `preset ${a.preset || '—'}`,
      ...(p.mono ? ['near-grey primary'] : []),
      ...drawn,
    ].join(' · ');
  });
}

/* ---------- v1 compatibility: the look check spec-run.ts and quality.ts still call ---------- */

type V1Look = { app: string; fonts: string; accent: Lab | null; accentHex: string; canvas: number; corners: string };
const CANVAS = ['dark', 'mid-tone', 'light'];

function v1LookOf(app: string, m: Json): V1Look | null {
  const d = m?.frontend?.design;
  if (!d) return null;
  const fe = m.frontend;
  const canvas = hexLab(d.colors?.background)?.[0] ?? -1;
  return {
    app,
    fonts: `${d.typography?.heading ?? fe.theme?.font ?? ''}/${d.typography?.body ?? fe.theme?.font ?? ''}`,
    accent: hexLab(d.colors?.primary),
    accentHex: String(d.colors?.primary ?? ''),
    canvas: canvas < 0 ? -1 : canvas < 35 ? 0 : canvas < 80 ? 1 : 2,
    corners: String(d.shape?.corners ?? fe.theme?.radius ?? ''),
  };
}

function v1OtherLooks(root: string, slug: string): V1Look[] {
  const dir = path.join(root, 'specs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((app) => app !== slug && !hiddenFromHistory(app, () => entryTime(path.join(dir, app, 'look.json'), path.join(dir, app, `${app}.manifest.json`))))
    .map((app) => v1LookOf(app, json(path.join(dir, app, `${app}.manifest.json`))))
    .filter((l): l is V1Look => !!l);
}

/**
 * v1: the other apps a look resembles (same fonts; or a primary within ΔE 12 on the same canvas with the same
 * corners). `m` is a manifest or `{ frontend }`; `fontsOnly`: only the font pair counts.
 */
export function lookalikesOf(root: string, slug: string, m: Json, opts: { fontsOnly?: boolean } = {}): string[] {
  const own = v1LookOf(slug, m);
  if (!own) return [];
  const out: string[] = [];
  for (const other of v1OtherLooks(root, slug)) {
    if (own.fonts !== '/' && own.fonts === other.fonts) out.push(`${other.app} (the same fonts: ${own.fonts})`);
    else if (!opts.fontsOnly && own.accent && other.accent && deltaE(own.accent, other.accent) < 12 && own.canvas === other.canvas && own.corners === other.corners) {
      out.push(`${other.app} (accent ${other.accentHex} on a ${CANVAS[other.canvas] ?? ''} canvas with ${other.corners} corners: move the accent well away from it, or change the corners)`);
    }
  }
  return out;
}

/** v1: the same, for an app on disk. */
export function lookalikes(root: string, slug: string): string[] {
  return lookalikesOf(root, slug, json(path.join(root, 'specs', slug, `${slug}.manifest.json`)));
}

/* ---------- the report ---------- */

if (import.meta.main) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const every = readApps(root);
  const apps = asked.length ? asked.map((s) => every.find((a) => a.slug === s) ?? (console.error(`no spec ${s}`), process.exit(2))) : every.filter((a) => a.studio);
  const cut = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const rows = apps.map((a) => {
    const fe = a.manifest?.frontend ?? {};
    const st = structureOf(a.manifest);
    const pub = st ? (fe.pages ?? []).filter((p: Json) => p?.view && p.surface === st.surface) : [];
    const hits = pub.map((p: Json) => [p.id as string, cliches(p.view, fe.views)] as const).filter(([, c]: readonly [string, string[]]) => c.length);
    return { a, st, hits };
  });

  for (const { a, st, hits } of rows) {
    const p = a.palette;
    const generic = a.styles.filter((s) => GENERIC.has(s));
    const l = labelsOf(a.ids);
    console.log(`\n${a.slug}  ${new Date(a.at).toISOString().slice(0, 16)}${a.studio ? '' : ' (golden)'}${l.header ? `  drawn: ${[l.header, l.account, l.footer, l.home].join(' / ')}` : ''}`);
    console.log(`  look     ${a.fonts || '?'} · preset ${a.preset || '—'} · primary ${p.hex.primary || '—'} bg ${p.hex.background || '—'} accent ${p.hex.accent || '—'} · signal ${signalText(p)} · ${p.canvas} canvas${p.mono ? ' · near-grey primary' : ''} · ${generic.length} generic styles`);
    if (!st) { console.log('  (no surfaces yet)'); continue; }
    console.log(`  header   ${cut(st.header)}`);
    console.log(`  footer   ${cut(st.footer)}`);
    console.log(`  account  ${st.account}`);
    console.log(`  home     ${st.homePage ?? '—'}: ${st.home.join(' / ') || '—'}`);
    for (const [id, c] of hits) console.log(`  clichés  ${id}: ${c.join('; ')}`);
  }

  // every pair the rules flag, whatever their distance in time (the checks themselves look back 20 / 6 / 2 / 12 apps)
  console.log('\n== Flagged pairs (rules without their time windows) ==');
  const groups = (rule: string, key: (a: AppLook) => string, what: string) => {
    const by = new Map<string, string[]>();
    for (const a of apps) { const k = key(a); if (k) by.set(k, [...(by.get(k) ?? []), a.slug]); }
    for (const [k, slugs] of by) if (slugs.length > 1) console.log(`  ${rule} ${what} ${k} × ${slugs.length}: ${slugs.join(', ')}`);
  };
  groups('L1', (a) => a.fonts, 'fonts');
  for (let i = 0; i < apps.length; i++) for (let j = i + 1; j < apps.length; j++) {
    const d = paletteDistance(apps[i].palette, apps[j].palette);
    if (d !== null && d < 15) console.log(`  L2 palette ${apps[i].slug} ~ ${apps[j].slug}: distance ${d.toFixed(1)} (${apps[i].palette.hex.primary}/${apps[i].palette.hex.background}/${apps[i].palette.hex.accent} vs ${apps[j].palette.hex.primary}/${apps[j].palette.hex.background}/${apps[j].palette.hex.accent})`);
  }
  groups('L3', (a) => (a.palette.signal ? `${a.palette.signal.band} on ${a.palette.canvas}` : ''), 'signal');
  groups('L6', (a) => a.preset, 'preset');
  const st = new Map(rows.map((r) => [r.a.slug, r.st]));
  groups('C1', (a) => st.get(a.slug)?.header ?? '', 'header');
  groups('C2', (a) => st.get(a.slug)?.footer ?? '', 'footer');
  for (let i = 0; i < apps.length; i++) for (let j = i + 1; j < apps.length; j++) {
    const x = st.get(apps[i].slug)?.home ?? [];
    const y = st.get(apps[j].slug)?.home ?? [];
    if (homeSimilar(x, y)) console.log(`  H1 home ${apps[i].slug} ~ ${apps[j].slug}: ${x.join(' / ')}  |  ${y.join(' / ')}`);
  }
  console.log('\n== Clichés (H2) ==');
  for (const { a, hits } of rows) if (hits.length) console.log(`  ${a.slug}: ${hits.map(([id, c]: readonly [string, string[]]) => `${id} (${c.length})`).join(', ')}`);
}
