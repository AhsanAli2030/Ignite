/**
 * The design library for apps: how a finished app is organised and finished, saved after a clean build and reused when it rates
 * 7/10 or more for a new one. Only its finish is kept (character, shape, density, the element presets, the named styles' classes);
 * the colours, the type, the central idea, the style names and the whole layout (frame, first screens, page headings, the design's
 * header, console, page, account and sections, lists, records, forms) are remade, so two apps from one look are never mistaken for
 * each other.
 *
 * studio/design-library/apps/<id>/look.json. Code filters first, a strict judge (the judge model) rates what is left, and a tailor (the plan model)
 * makes a match its own through the same tools and checks as a new look. Of the looks rated within a point of the best, the one worn least
 * lately is chosen, so reuse spreads over the near-best instead of piling on one. After a clean build a librarian (the plan model) takes the
 * client out and code checks that it did. Anything that goes wrong here means "no match" or "not saved": an app always gets made.
 *
 *   bun studio/builder/src/app-library.ts --check             the rules, with no model and nothing written to the library
 *   bun studio/builder/src/app-library.ts --list              what is here
 *   bun studio/builder/src/app-library.ts --match <brief>     what a saved brief would be offered, and how it rates
 */
import { entryTime, hiddenFromHistory } from './site/common.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { briefSchema, type Brief, type DesignSource } from 'studio-shared';
import { DesignSchema, FrontendSchema, ViewNodeSchema } from '../../../tools/modctl/src/app/schema.ts';
import { abort, def, reply, run, type Agent } from './agent.ts';
import { effort, model } from './models.ts';
import { optionOf, ownerFirst, type Axis, type SeedIds } from './design-seed.ts';
import { log } from './events.ts';
import { supportedFonts } from './fonts.ts';
import { ROOT, dataBlock } from './site/common.ts';
import { libraryOn, matchBar, reuseCap } from './site/library-match.ts';
import { findLeaks, flat, mainRoot, makeId, stem, words } from './site/library.ts';

/** A look just used, or the app it came from, is not offered to the next two apps: two in a row would feel alike. */
const LAST = 2;
/** How many of this machine's latest apps are looked at when counting how often a look has been used. */
const WINDOW = 8;
/** How many of this machine's latest apps count when weighing how much a look has been worn lately (the spread below). */
const LATELY = 30;
/** The judge's shortlist: the keyword-ranked top, then the looks worn least lately, so a rested look gets rated too. */
const SHORT_TOP = 8;
const SHORT_RESTED = 4;
/**
 * With saved looks only, a look gives the finish (character, shape, density, element presets) and the layout is drawn per
 * app: how well its first business matches matters less than not wearing the same few looks out. The judge then sees
 * fewer keyword favourites and more rested looks, and looks two points from the best count as near it.
 */
const SAVED_TOP = 5;
const SAVED_RESTED = 7;
const SAVED_NEAR = 2;
/** Looks rated within this many points of the best are as good as the best: of those, the one worn least lately is chosen. */
const NEAR_BEST = 1;
/** A new look must differ from every saved one on at least this many structure axes, or the library fills with one idea. */
const MIN_NEW = 3;
/** The most a finished build waits for the librarian, which started with the writers and is nearly always done. */
export const LIBRARY_WAIT_MS = 45_000;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');
const read = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };

/* ---------- the shape ---------- */

/** What the design means: the part no palette holds, written so that every page writer can follow it (look.json, `art`). */
export const ArtSchema = z.strictObject({
  idea: z.string().min(20),
  language: z.string().min(120),
  pages: z.strictObject({ dashboard: z.string().min(20), list: z.string().min(20), record: z.string().min(20), form: z.string().min(20) }),
  signature: z.array(z.strictObject({ name: z.string().regex(/^[a-z][a-zA-Z0-9]*$/), use: z.string().min(10), drawing: z.record(z.string(), z.unknown()) })).min(1).max(2),
});
export type Art = z.infer<typeof ArtSchema>;

export const storedLookSchema = z.object({
  v: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  status: z.enum(['proven', 'seed']).default('proven'),
  /** A hash of the app it came from: never a slug or a name. */
  origin: z.string().min(1),
  createdAt: z.string(),
  card: z.object({
    name: z.string().min(2).max(40), summary: z.string().min(10), suits: z.string().min(3),
    avoid: z.string().default(''), mood: z.string().default(''), surface: z.enum(['light', 'dark', 'mixed']).default('light'),
    /** Words a shortlist may also match on. */
    aliases: z.array(z.string()).default([]),
  }),
  seedIds: z.record(z.string(), z.string()),
  theme: FrontendSchema.shape.theme,
  design: DesignSchema,
  art: ArtSchema,
});
export type StoredLook = z.infer<typeof storedLookSchema>;
export type AppLook = StoredLook & { dir: string };

/**
 * What a reused look keeps: its finish only (character, shape, density, with the element presets and the named styles' classes,
 * renamed for the new business). Colour, hue and type are drawn afresh, and so is the whole structure — the frame, the first
 * screen, the page headings, the header, the account control, how lists, records and forms are laid out — so an app made from a
 * saved look is never the same app shape as the last.
 */
export const KEPT: Axis[] = ['character', 'shape', 'density'];
/** The parts of a saved look's design that are another app's layout, not its finish: left out of what a tailor starts from (`tailorStart`). */
export const LAYOUT_KEYS = ['header', 'console', 'page', 'account', 'sections'] as const;
/** The structure a look carries, compared when a new look is saved (one too close to a saved one isn't saved). */
const STRUCTURE: Axis[] = ['character', 'navigation', 'shape', 'density', 'signIn', 'header', 'footer', 'account', 'home', 'rhythm', 'workHome', 'dashboard', 'list', 'record', 'form'];
const NEEDED: Axis[] = ['character'];
export const keptAxes = (l: { seedIds: Record<string, string> }): SeedIds => Object.fromEntries(KEPT.filter((a) => optionOf(a, l.seedIds[a])).map((a) => [a, l.seedIds[a]]));
const differing = (a: Record<string, string | undefined>, b: Record<string, string | undefined>) => STRUCTURE.filter((k) => a[k] !== b[k]).length;

/** Everything wrong with one raw entry; no `look` means it can't be used. */
export function validateLook(raw: unknown, fonts: Set<string>): { look?: StoredLook; problems: string[] } {
  const parsed = storedLookSchema.safeParse(raw);
  if (!parsed.success) return { problems: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  const l = parsed.data;
  const out: string[] = [];
  const missing = NEEDED.filter((a) => !optionOf(a, l.seedIds[a]));
  if (missing.length) out.push(`the structure needs a known value for: ${missing.join(', ')}`);
  const font = (l.theme as { font?: string } | undefined)?.font;
  if (font && fonts.size && !fonts.has(font)) out.push(`no such font: ${font}`);
  if (Object.keys(l.design.elements ?? {}).length < 5) out.push('at least 5 element presets');
  if (Object.keys(l.design.styles ?? {}).length < 10) out.push('at least 10 named styles');
  for (const s of l.art.signature) {
    if ((s.drawing as { el?: unknown }).el !== 'drawing' || !ViewNodeSchema.safeParse(s.drawing).success) out.push(`signature ${s.name} isn't a kit drawing`);
  }
  return out.length ? { problems: out } : { look: l, problems: [] };
}

/* ---------- where it lives ---------- */

const appsDir = (root: string) => path.join(root, 'studio', 'design-library', 'apps');
/** Written here, always: untracked files in a replica's tree would block its merge and removal. */
export const writeDir = () => appsDir(mainRoot());
export const readDirs = () => [...new Set([appsDir(mainRoot()), appsDir(ROOT)])].filter((d) => existsSync(d));
export const originOf = (slug: string) => createHash('sha1').update(`studio-app:${slug}`).digest('hex').slice(0, 12);

/** Every saved look that can be used, and why the others can't (reported, never thrown). */
export function loadLooks(dirs = readDirs()): { looks: AppLook[]; skipped: { dir: string; problems: string[] }[] } {
  const fonts = new Set(supportedFonts(ROOT));
  const seen = new Map<string, AppLook>();
  const skipped: { dir: string; problems: string[] }[] = [];
  for (const root of dirs) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.includes('.tmp-')) continue;
      const dir = path.join(root, entry.name);
      try {
        const v = validateLook(JSON.parse(readFileSync(path.join(dir, 'look.json'), 'utf8')), fonts);
        if (!v.look) { skipped.push({ dir, problems: v.problems }); continue; }
        if (v.look.id !== entry.name) { skipped.push({ dir, problems: [`the folder is ${entry.name} but the id is ${v.look.id}`] }); continue; }
        if (!seen.has(v.look.id)) seen.set(v.look.id, { ...v.look, dir });
      } catch (e) {
        skipped.push({ dir, problems: [(e as Error).message.slice(0, 160)] });
      }
    }
  }
  return { looks: [...seen.values()], skipped };
}

/** Written whole or not at all: a temporary folder, then one rename. The id has been through the schema: it can't leave the library. */
export function writeLook(look: StoredLook, root = writeDir()): string {
  const id = storedLookSchema.parse(look).id;
  const dir = path.join(root, id);
  const tmp = `${dir}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeFileSync(path.join(tmp, 'look.json'), `${JSON.stringify(look, null, 2)}\n`);
  rmSync(dir, { recursive: true, force: true });
  renameSync(tmp, dir);
  return dir;
}

/* ---------- what can be offered ---------- */

export type Recent = { slug: string; at: number; library?: string; owner?: string };
type LookOnDisk = { drawnAt?: string; seedIds?: Record<string, string>; art?: Art; library?: { id: string; score: number }; owner?: string };

/** This machine's other apps, newest first: when each look was drawn, and which saved look it reused. */
export function recentApps(root: string, slug: string): Recent[] {
  const dir = path.join(root, 'specs');
  if (!existsSync(dir)) return [];
  const out: Recent[] = [];
  for (const s of readdirSync(dir)) {
    if (s === slug || hiddenFromHistory(s, () => entryTime(path.join(dir, s, 'look.json')))) continue;
    const look = read<LookOnDisk>(path.join(dir, s, 'look.json'));
    if (!look) continue;
    const at = Date.parse(look.drawnAt ?? '');
    out.push({ slug: s, at: Number.isFinite(at) ? at : 0, ...(look.library ? { library: look.library.id } : {}), ...(look.owner ? { owner: look.owner } : {}) });
  }
  // the owner's own apps first: a saved look one of them wore counts as worn before anyone else's
  return ownerFirst(out.sort((a, b) => b.at - a.at || a.slug.localeCompare(b.slug)));
}

/** An app wore a look: it reused it, or the look was saved from it. */
const wore = (l: StoredLook, r: Recent) => r.library === l.id || originOf(r.slug) === l.origin;

/** What may be offered to an app: never its own, never what the last two apps wore, and nothing already used `cap` times lately (where it came from counts). */
export function offerable<T extends StoredLook>(looks: T[], recent: Recent[], own: string, cap = reuseCap()): T[] {
  return looks.filter((l) => l.origin !== own && !recent.slice(0, LAST).some((r) => wore(l, r)) && recent.slice(0, WINDOW).filter((r) => wore(l, r)).length < cap);
}

/** How much a look has been worn lately: by how many of the latest `LATELY` apps, and how many apps ago last (never: -1). */
export function wearOf(l: StoredLook, recent: Recent[]): { count: number; last: number } {
  let count = 0;
  let last = -1;
  recent.forEach((r, i) => {
    if (!wore(l, r)) return;
    if (i < LATELY) count++;
    if (last < 0) last = i;
  });
  return { count, last };
}

/** Worn less lately first: never worn, then fewer wears among the latest apps, then worn longer ago. */
export function lessWorn(a: { count: number; last: number }, b: { count: number; last: number }): number {
  if ((a.last < 0) !== (b.last < 0)) return a.last < 0 ? -1 : 1;
  return a.count - b.count || b.last - a.last;
}

const briefStems = (b: Brief) => new Set(words([b.context.industry, b.app.oneLiner, b.app.audience, ...b.roles.map((r) => r.label), ...b.records.map((r) => r.label)].join(' ')).map(stem));

/**
 * What the judge rates, at most twelve: the keyword-ranked top eight, then the four looks worn least lately among the rest (never
 * worn first; between equals, the better keyword match), so the looks that have rested get a rating beside the obvious ones.
 */
export function shortlist<T extends StoredLook>(list: T[], b: Brief, recent: Recent[] = [], top = SHORT_TOP, restedN = SHORT_RESTED): T[] {
  const stems = briefStems(b);
  const said = (t: string) => new Set(words(t).map(stem));
  const score = (l: T) => {
    let n = 0;
    for (const w of said(`${l.card.name} ${l.card.summary} ${l.card.suits} ${l.card.mood} ${l.card.aliases.join(' ')}`)) if (stems.has(w)) n++;
    for (const w of said(l.card.avoid)) if (stems.has(w)) n -= 2;
    return n;
  };
  const ranked = [...list].sort((x, y) => score(y) - score(x));
  const rested = ranked.slice(top).map((l) => ({ l, w: wearOf(l, recent) })).sort((x, y) => lessWorn(x.w, y.w)).slice(0, restedN).map((x) => x.l);
  return [...ranked.slice(0, top), ...rested];
}

/**
 * The look chosen from the rated shortlist: of those at or above the bar and within `NEAR_BEST` of the best score, the one worn least
 * lately (never worn first); between equals the higher score, then the shortlist's order. Undefined when none reaches the bar.
 */
export function pickLook<T extends StoredLook>(short: T[], scores: Map<string, { score: number }>, recent: Recent[], bar: number, nearBest = NEAR_BEST): T | undefined {
  const fits = short.filter((l) => (scores.get(l.id)?.score ?? -1) >= bar);
  if (!fits.length) return undefined;
  const best = Math.max(...fits.map((l) => scores.get(l.id)!.score));
  const near = fits.filter((l) => scores.get(l.id)!.score >= best - nearBest);
  return near.map((l) => ({ l, w: wearOf(l, recent), s: scores.get(l.id)!.score })).sort((x, y) => lessWorn(x.w, y.w) || y.s - x.s)[0].l;
}

/* ---------- the judge ---------- */

const AREA: Partial<Record<Axis, string>> = { navigation: 'staff areas only', header: 'public and customer areas only', footer: 'public and customer areas only', home: 'the public home page', signIn: 'the sign-in page', dashboard: 'staff and customer dashboards', list: 'staff lists', record: 'staff record pages', form: 'staff forms' };
const structureText = (ids: Record<string, string>) => KEPT.map((a) => { const o = optionOf(a, ids[a]); return o ? `${a}${AREA[a] ? ` (${AREA[a]})` : ''}: ${o.text}` : ''; }).filter(Boolean).join('\n');
const cardText = (l: StoredLook) => `<look id="${l.id}">\n${dataBlock('card', `${l.card.name}. ${l.art.idea}\nSuits: ${l.card.suits}${l.card.avoid ? `\nAvoid for: ${l.card.avoid}` : ''}${l.card.mood ? `\nMood: ${l.card.mood}` : ''}\nFinish:\n${structureText(l.seedIds)}`)}\n</look>`;

async function rate(list: AppLook[], brief: Brief): Promise<Map<string, { score: number; why: string }>> {
  const out = new Map<string, { score: number; why: string }>();
  const submit = def(tool('rate', 'Your ratings: every look id, a score from 0 to 10, and one short reason.', { ratings: z.array(z.object({ id: z.string(), score: z.number(), why: z.string() })) }, async ({ ratings }) => {
    for (const r of ratings) if (list.some((l) => l.id === r.id)) out.set(r.id, { score: Math.max(0, Math.min(10, Math.round(r.score))), why: r.why.trim().slice(0, 240) });
    const missing = list.filter((l) => !out.has(l.id)).map((l) => l.id);
    return missing.length ? reply(`Not complete: rate ${missing.join(', ')} too.`, true) : reply('ok — finished; stop here.');
  }));
  const agent: Agent = { name: 'look judge', model: model('JUDGE'), effort: effort('SMALL'), maxTurns: 4, system: prompt('app-look-match.md'), tools: [submit] };
  const who = {
    name: brief.app.name, what: brief.app.oneLiner, audience: brief.app.audience, industry: brief.context.industry, scale: brief.context.scale,
    people: brief.roles.map((r) => `${r.label}${r.staff ? ' (staff)' : ''}`), records: brief.records.map((r) => r.label), density: brief.design.density,
    ...(brief.design.avoid ? { looksToAvoid: brief.design.avoid } : {}),
    ...(brief.design.fromPerson && brief.design.direction.trim() ? { lookInThePersonsWords: brief.design.direction } : {}),
  };
  const text = `${dataBlock('business', JSON.stringify(who))}\n\n<looks>\n${list.map(cardText).join('\n')}\n</looks>\n\nRate every look.`;
  try {
    await run(agent, text, 'look-match');
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`look judge: ${(e as Error).message}`);
  }
  return out;
}

export type AppMatch = { look: AppLook; score: number; why: string };
export type AppMatchResult = {
  chosen: AppMatch | null;
  /** The best score any look got, or -1 when nothing could be rated. */
  closest: number;
  rated: { id: string; name: string; score: number; why: string }[];
  /** How many looks the filters left. */
  considered: number;
};

/**
 * Settings' "saved looks only" (STUDIO_LOOK_SAVED_ONLY=1, passed by the worker): an app's look must be a saved one, whatever it
 * scored: of the saved looks rated within a point of the best, the one worn least lately.
 */
export { savedLooksOnly } from './look-settings.ts';

/**
 * Looks for a saved look worth reusing. Never throws except for a stopped run.
 * The judge rates a shortlist (`shortlist`: the keyword top eight and the four looks worn least lately); of the looks at or above the
 * bar and within a point of the best, the one worn least lately is chosen (`pickLook`), so reuse spreads over the near-best looks.
 * `savedOnly`: every saved look may be offered (its own app's only when nothing else is saved; `exclude`d ids never), looks used lately
 * included. With `at: 0` one of the best-rated is then chosen whatever they scored.
 */
export async function matchAppLook(slug: string, brief: Brief, opts: { at?: number; skipRecent?: boolean; savedOnly?: boolean; exclude?: string[] } = {}): Promise<AppMatchResult> {
  const none: AppMatchResult = { chosen: null, closest: -1, rated: [], considered: 0 };
  try {
    if (!libraryOn()) return none;
    const { looks, skipped } = loadLooks();
    for (const s of skipped) log(`app design library: skipped ${s.dir}: ${s.problems.join('; ')}`);
    const recent = opts.skipRecent ? [] : recentApps(ROOT, slug);
    const open = looks.filter((l) => !opts.exclude?.includes(l.id));
    const others = open.filter((l) => l.origin !== originOf(slug));
    const list = opts.savedOnly ? (others.length ? others : open) : offerable(open, recent, originOf(slug));
    if (!list.length) return none;
    const short = opts.savedOnly ? shortlist(list, brief, recent, SAVED_TOP, SAVED_RESTED) : shortlist(list, brief, recent);
    const scores = await rate(short, brief);
    if (!scores.size) return { ...none, considered: list.length };
    const rated = short.filter((l) => scores.has(l.id)).map((l) => ({ id: l.id, name: l.card.name, ...scores.get(l.id)! }));
    const top = pickLook(short, scores, recent, opts.at ?? matchBar(), opts.savedOnly ? SAVED_NEAR : NEAR_BEST);
    return { chosen: top ? { look: top, score: scores.get(top.id)!.score, why: scores.get(top.id)!.why } : null, closest: Math.max(...rated.map((r) => r.score)), rated, considered: list.length };
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`app design library: ${(e as Error).message}`);
    return none;
  }
}

/* ---------- the tailor ---------- */

const firstSentence = (t: string) => t.trim().split(/(?<=[.!?])\s/)[0] ?? '';
type Colours = { primary?: string; background?: string };

/** What a tailor starts from: the saved look without its layout (`LAYOUT_KEYS`), which is drawn for the new app; its finish, idea and words stay, to be remade. */
export function tailorStart(saved: Pick<StoredLook, 'theme' | 'design' | 'art'>): { theme: StoredLook['theme']; design: StoredLook['design']; art: Art } {
  const design: Record<string, unknown> = { ...saved.design };
  for (const k of LAYOUT_KEYS) delete design[k];
  return structuredClone({ theme: saved.theme, design: design as StoredLook['design'], art: saved.art });
}

/** The staff frames with a menu down the side: the kit's own staff shell (`design.console.nav`) is then a side menu too. */
const SIDE_FRAMES = new Set(['sidebar', 'rail', 'dual', 'tabbar']);

/**
 * What the drawn direction settles of the layout keys (the rest is the tailor's choice): the staff frame decides `console.nav`, the
 * customer frame `account.nav`, the public header `header.layout`, and a home or rhythm drawn flush left (never centred) `sections.align`.
 */
export function layoutWanted(ids: SeedIds): { console?: string; account?: string; header?: string; sections?: string } {
  return {
    ...(ids.navigation ? { console: SIDE_FRAMES.has(ids.navigation) ? 'sidebar' : 'topbar' } : {}),
    ...(ids.accountFrame ? { account: ids.accountFrame === 'tabbar' ? 'sidebar' : 'tabs' } : {}),
    ...(ids.header ? { header: ids.header === 'masthead' || ids.header === 'split' ? 'centered' : 'classic' } : {}),
    ...(ids.home === 'split' || ids.home === 'full-bleed' || ids.rhythm === 'numbered' || ids.rhythm === 'columns' ? { sections: 'left' } : {}),
  };
}

/** The tailor's brief for the layout: what the saved look's was replaced by, drawn from this app's direction. */
export function layoutText(ids: SeedIds): string {
  const want = layoutWanted(ids);
  const label = (axis: Axis) => (ids[axis] ? `"${optionOf(axis, ids[axis])?.label ?? ids[axis]}"` : '');
  const heading = optionOf('pageHeader', ids.pageHeader)?.needs?.find((n) => n.el === 'pageHeader');
  return [
    '## The layout drawn for this app',
    `The saved look's ${LAYOUT_KEYS.map((k) => `\`design.${k}\``).join(', ')} were another app's layout and were left out. Set all of them in your first adjust_look, from the direction above:`,
    `- design.console: { "nav": ${want.console ? `"${want.console}"` : '"sidebar" or "topbar"'}, "sidebar": "light" or "dark" }${want.console ? ` — "${want.console}" for the drawn staff frame ${label('navigation')}` : ''}; the bar's tone is yours`,
    `- design.account: { "nav": ${want.account ? `"${want.account}"` : '"sidebar" or "tabs"'} }${want.account ? ` — for the drawn customer frame ${label('accountFrame')}` : ''}`,
    `- design.header: { "layout": ${want.header ? `"${want.header}"` : '"classic" or "centered"'}, "logo": "mark" or "wordmark" }${want.header ? ` — for the drawn public header ${label('header')}` : ''}`,
    `- design.sections: { "align": ${want.sections ? `"${want.sections}"` : '"left" or "center"'} }${want.sections ? ' — the drawn home and section rhythm are set flush left' : ' — as the drawn home and section rhythm read'}`,
    '- design.page: { "wide": "<classes>", "narrow": "<classes>" } — the page containers (width, gutters, padding) for this app\'s density and frame',
    ...(heading ? [`- design.elements.pageHeader: variant "${heading.variant}"${heading.props?.size ? `, size "${heading.props.size}"` : ''} — the drawn page headings (${label('pageHeader')}); restyle its parts to suit`] : []),
  ].join('\n');
}

/**
 * Renames named styles in a look: each `from` becomes `to`, and every "@from" use with it (in the presets, the other styles, the
 * custom CSS and the words), through the librarian's whole-word swaps. `reserved`: names no style may take (the generic set).
 */
export function renameStyles<L extends { design?: unknown; theme?: unknown; art?: unknown }>(look: L, renames: { from: string; to: string }[], reserved: ReadonlySet<string> = new Set()): { look: L; problems: string[] } {
  const styles = ((look.design as { styles?: Record<string, string> } | undefined)?.styles ?? {}) as Record<string, string>;
  const names = Object.keys(styles);
  const problems: string[] = [];
  const froms = new Set<string>();
  const tos = new Set<string>();
  for (const { from, to } of renames) {
    if (!(from in styles)) problems.push(`"${from}" isn't one of the look's styles (${names.slice(0, 30).join(', ')})`);
    else if (froms.has(from)) problems.push(`"${from}" is renamed twice`);
    if (!/^[a-z][A-Za-z0-9]*$/.test(to)) problems.push(`"${to}" isn't a style name (camelCase letters and digits)`);
    else if (reserved.has(to)) problems.push(`"${to}" is a name every app has: name it for what it is in this business`);
    else if (to in styles || tos.has(to)) problems.push(`"${to}" is already a style name`);
    froms.add(from);
    tos.add(to);
  }
  if (problems.length || !renames.length) return { look, problems };
  const swapped = applySwaps({ theme: look.theme, design: (look.design ?? {}) as Record<string, unknown>, art: look.art as Art }, renames.map((r) => ({ from: `@${r.from}`, to: `@${r.to}` }))).look;
  const to = new Map(renames.map((r) => [r.from, r.to]));
  const design = { ...swapped.design, styles: Object.fromEntries(Object.entries((swapped.design.styles ?? {}) as Record<string, string>).map(([k, v]) => [to.get(k) ?? k, v])) };
  return { look: { ...look, theme: swapped.theme, design, ...(look.art !== undefined ? { art: swapped.art } : {}) }, problems: [] };
}

type LayoutDesign = { colors?: unknown; typography?: unknown; styles?: unknown; header?: { layout?: string; logo?: string }; console?: { nav?: string; sidebar?: string }; page?: { wide?: unknown; narrow?: unknown }; account?: { nav?: string }; sections?: { align?: string } };

/**
 * What a tailor has left as it was saved, or drawn against the direction. The colours, the type, the idea and the style names are
 * what make an app this business's own; the layout (`LAYOUT_KEYS`) was left out of what it started from and must be drawn for this
 * app, agreeing with the drawn direction (`drawn.ids`: the staff frame decides console.nav, …). `drawn.theirWords`: the person
 * described the look, so their words lead on the header and the sections, and only that they are set is checked.
 */
export function tailorProblems(saved: StoredLook, look: { design: LayoutDesign }, art: Art | undefined, drawn: { ids?: SeedIds; theirWords?: boolean } = {}): string[] {
  const out: string[] = [];
  const was = (saved.design.colors ?? {}) as Colours;
  const now = (look.design.colors ?? {}) as Colours;
  if (now.primary === was.primary && now.background === was.background) out.push('design.colors: this is still the saved palette. Make it from this business\'s own world, light and dark');
  const type = (x: unknown) => { const t = (x ?? {}) as { heading?: string; body?: string }; return `${t.heading}+${t.body}`; };
  if (type(look.design.typography) === type(saved.design.typography)) out.push('design.typography: this is still the saved pair. Choose the heading and body fonts the drawn type asks for');
  // the style names: another app's (figureLine, ruledRow …) never carry over by inheritance
  const styles = (look.design.styles ?? {}) as Record<string, unknown>;
  const kept = Object.keys(saved.design.styles ?? {}).filter((s) => s in styles);
  if (kept.length) out.push(`design.styles: ${kept.length} still ${kept.length === 1 ? 'has its' : 'have their'} saved name${kept.length === 1 ? '' : 's'} (${kept.slice(0, 8).join(', ')}${kept.length > 8 ? ' …' : ''}). Rename each from this business's own world with \`renames\` in adjust_look (every "@name" use follows)`);
  // the layout: drawn for this app, agreeing with its direction
  const d = look.design;
  const missing = LAYOUT_KEYS.filter((k) => !d[k]);
  if (missing.length) out.push(`${missing.map((k) => `design.${k}`).join(', ')}: the saved look's ${missing.length === 1 ? 'was' : 'were'} left out. Draw this app's from its direction, as "The layout drawn for this app" lists`);
  const want = layoutWanted(drawn.ids ?? {});
  const ids = drawn.ids ?? {};
  if (d.console && want.console && d.console.nav !== want.console) out.push(`design.console.nav: "${want.console}", for the drawn staff frame "${ids.navigation}" (it has ${d.console.nav ? `"${d.console.nav}"` : 'none'})`);
  if (d.account && want.account && d.account.nav !== want.account) out.push(`design.account.nav: "${want.account}", for the drawn customer frame "${ids.accountFrame}" (it has ${d.account.nav ? `"${d.account.nav}"` : 'none'})`);
  if (!drawn.theirWords && d.header && want.header && (d.header.layout ?? 'classic') !== want.header) out.push(`design.header.layout: "${want.header}", for the drawn public header "${ids.header}"`);
  if (!drawn.theirWords && d.sections && want.sections && (d.sections.align ?? 'left') !== want.sections) out.push(`design.sections.align: "${want.sections}": the drawn home and section rhythm are set flush left, never centred`);
  if (d.page && (!d.page.wide || !d.page.narrow)) out.push('design.page: both containers, "wide" and "narrow" (width, gutters, padding)');
  if (!art) return [...out, 'art: this business needs its own idea, language, page directions and signature'];
  if (art.idea === saved.art.idea) out.push('art.idea: still the saved look\'s. Find the one visual idea only this business could have');
  if (firstSentence(art.language) === firstSentence(saved.art.language)) out.push('art.language: its first sentence is the idea, and it hasn\'t changed');
  for (const k of ['dashboard', 'list', 'record', 'form'] as const) if (art.pages[k] === saved.art.pages[k]) out.push(`art.pages.${k}: still the saved words. Say it in this business's terms`);
  const drew = (a: Art) => JSON.stringify(a.signature.map((s) => s.drawing));
  if (drew(art) === drew(saved.art)) out.push('art.signature: still the saved drawings. Draw this business\'s idea');
  return out;
}

/* ---------- the librarian ---------- */

const NAME_STOP = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that']);

/** What would identify the client: the name and its words, the slug, the tagline and the demo people. */
export function appLeakTerms(b: Brief, slug: string, brand?: { name?: string; tagline?: string }): { phrases: string[]; digits: string[] } {
  const industry = new Set(words(b.context.industry));
  const phrases = new Set<string>();
  const add = (t: string | undefined, min = 4) => { const f = flat(t ?? '').trim(); if (f.length >= min) phrases.add(f); };
  add(b.app.name); add(slug); add(b.app.slug); add(brand?.name); add(brand?.tagline);
  for (const name of [b.app.name, brand?.name ?? '']) for (const w of words(name)) if (w.length >= 4 && !NAME_STOP.has(w) && !industry.has(w)) add(w);
  for (const p of b.demo.personas) { add(p.name); for (const w of words(p.name)) if (w.length >= 4) add(w); }
  return { phrases: [...phrases], digits: [] };
}

type Look = { theme: unknown; design: Record<string, unknown>; art: Art };

/**
 * The librarian's swaps, on whole words only, so a swap for "ice" can never reach `price` in a class list. Style names are keys, and
 * are swapped too; their `@name` uses are ordinary text. What it can't find it says, so a swap is never quietly lost.
 */
export function applySwaps(look: Look, swaps: { from: string; to: string }[]): { look: Look; problems: string[] } {
  const rules = swaps.map((r) => ({ ...r, re: new RegExp(`(?<![\\w-])${r.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), hit: false }));
  const swap = (text: string) => { let t = text; for (const r of rules) { const next = t.replace(r.re, r.to); if (next !== t) { r.hit = true; t = next; } } return t; };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return swap(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const design = walk(look.design) as Record<string, unknown>;
  if (design.styles && typeof design.styles === 'object') design.styles = Object.fromEntries(Object.entries(design.styles).map(([k, x]) => [swap(k), x]));
  const out: Look = { theme: walk(look.theme), design, art: walk(look.art) as Art };
  return { look: out, problems: rules.filter((r) => !r.hit).map((r) => `"${r.from}" isn't in the look as a whole word: swaps need the exact text`) };
}

/** Every text of a saved look, by where it is, for the leak check. `piece` marks code, where a run of numbers isn't a phone number. */
function textsOf(l: StoredLook): Record<string, string> {
  const d = l.design as { styles?: unknown; elements?: unknown; customCss?: unknown };
  return {
    name: l.card.name, summary: l.card.summary, suits: l.card.suits, avoid: l.card.avoid, mood: l.card.mood, aliases: l.card.aliases.join(' '),
    idea: l.art.idea, language: l.art.language, ...Object.fromEntries(Object.entries(l.art.pages).map(([k, v]) => [`direction ${k}`, v])),
    ...Object.fromEntries(l.art.signature.flatMap((s, i) => [[`use ${i}`, `${s.name} ${s.use}`], [`piece signature ${i}`, JSON.stringify(s.drawing)]])),
    'piece design': JSON.stringify({ styles: d.styles, elements: d.elements, customCss: d.customCss }),
  };
}

/** Why this app's look won't be saved, or null. Checked before any money is spent and again at the end. */
export function whyNotSaved(slug: string, brief: Brief, file: LookOnDisk | null): string | null {
  if (!libraryOn()) return 'the design library is off';
  if (!file?.art || !file.seedIds) return 'it has no design language to save';
  if (file.library) return 'it reuses a look that is already in the library';
  const { looks } = loadLooks();
  if (looks.some((l) => l.origin === originOf(slug))) return 'this app is already in the library';
  if (looks.some((l) => differing(l.seedIds, file.seedIds!) < MIN_NEW)) return 'too close to a look already in the library';
  return null;
}

const said = {
  name: z.string().min(2).max(40), idea: z.string().min(10), summary: z.string().min(10),
  suits: z.string().min(3), avoid: z.string(), mood: z.string(), surface: z.enum(['light', 'dark', 'mixed']),
  aliases: z.array(z.string()).max(12),
  languageOpening: z.string().min(10),
  replacements: z.array(z.object({ from: z.string().min(2), to: z.string() })).max(150),
};
type Said = { [K in keyof typeof said]: z.infer<(typeof said)[K]> };

/** Takes the client out of a finished app's look. Never throws except for a stopped run: null when there is nothing to save or it can't be made clean. */
export async function prepareAppLook(slug: string, brief: Brief): Promise<StoredLook | null> {
  const dir = path.join(ROOT, 'specs', slug);
  const file = read<LookOnDisk>(path.join(dir, 'look.json'));
  const reason = whyNotSaved(slug, brief, file);
  if (reason) { log(`app design library: not saved: ${reason}`); return null; }
  const fe = read<{ frontend?: { theme?: unknown; design?: Record<string, unknown>; brand?: { name?: string; tagline?: string } } }>(path.join(dir, `${slug}.manifest.json`))?.frontend;
  if (!fe?.design || !fe.theme) { log('app design library: not saved: the app has no complete look'); return null; }
  const terms = appLeakTerms(brief, slug, fe.brand);
  const original: Look = { theme: fe.theme, design: fe.design, art: file!.art! };
  const fonts = new Set(supportedFonts(ROOT));
  let result: StoredLook | null = null;

  const submit = def(tool('generalise', 'The look with the client taken out: its name and card, and the swaps.', said, async (s: Said) => {
    const done = applySwaps(original, s.replacements);
    const problems = [...done.problems];
    if (!problems.length) {
      const rest = done.look.art.language.trim().split(/(?<=[.!?])\s/).slice(1).join(' ');
      const stored = {
        v: 1 as const, id: makeId(s.name, originOf(slug)), status: 'proven' as const, origin: originOf(slug), createdAt: new Date().toISOString().slice(0, 10),
        card: { name: s.name, summary: s.summary, suits: s.suits, avoid: s.avoid, mood: s.mood, surface: s.surface, aliases: s.aliases },
        seedIds: keptAxes({ seedIds: file!.seedIds! }) as Record<string, string>,
        theme: done.look.theme, design: done.look.design,
        art: { ...done.look.art, idea: s.idea, language: `${s.languageOpening.trim()}${rest ? ` ${rest}` : ''}` },
      };
      const valid = validateLook(stored, fonts);
      if (!valid.look) problems.push(...valid.problems);
      else {
        problems.push(...findLeaks(textsOf(valid.look), terms).slice(0, 8));
        if (!problems.length) result = valid.look;
      }
    }
    return problems.length ? reply(`Not saved: ${problems.slice(0, 8).join('; ')}. Fix exactly these, then call generalise again.`, true) : reply('ok — finished; stop here.');
  }));

  const agent: Agent = { name: 'look librarian', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 6, system: prompt('app-look-generalise.md'), tools: [submit] };
  const text = `<look>\n${JSON.stringify(original, null, 1).replaceAll('</look>', '‹/look>')}\n</look>\n\n${dataBlock('client_terms', terms.phrases.join('\n'))}\n\nTake the client out: call generalise.`;
  try {
    await run(agent, text, 'look-librarian');
    if (!result) await run(agent, 'You stopped before generalise succeeded. Call it now, fixing what was refused.', 'look-librarian-2');
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`app design library: the librarian stopped: ${(e as Error).message}`);
  }
  return result;
}

/** Writes what `prepareAppLook` made, if nothing changed in the meantime. Returns what happened, for the log. */
/** The end of a build: the look joins the library or doesn't, and the app's look.json remembers which, in words the Studio pages show. */
export function settleAppLook(slug: string, brief: Brief, prepared: StoredLook | null, clean: boolean): { saved: boolean; text: string } {
  const file = path.join(ROOT, 'specs', slug, 'look.json');
  const look = read<LookOnDisk>(file);
  const not = (why: string) => ({ saved: false, text: `Not saved to the shared library: ${why}.` });
  const reason = clean ? whyNotSaved(slug, brief, look) : 'the build left something out';
  let out = reason ? not(reason) : prepared ? null : not('the details of this business could not be taken out of it');
  if (!out) {
    writeLook(prepared!);
    out = { saved: true, text: `Saved to the shared library as “${prepared!.card.name}”.` };
  }
  if (look) writeFileSync(file, `${JSON.stringify({ ...look, sharedLibrary: out }, null, 2)}\n`);
  return out;
}

/** Why this app's design is reused or new, for the Studio pages. */
export function designSource(match: AppMatchResult | null, mode: 'build' | 'edit' | 'look', savedOnly = false): DesignSource {
  const chosen = match?.chosen;
  if (chosen) return { kind: 'reused', text: `Reusing the saved design “${chosen.look.card.name}” (${chosen.score}/10 for this business${savedOnly ? '; of the saved designs rated within a point of the best, the one used least lately: Settings allow saved looks only' : ''}). Its finish stays (character, shape, spacing and how its elements are styled); the colours, fonts, main idea, style names and the whole layout of the app (its frame, first screens, page headings, lists and forms) are made new.` };
  const text = savedOnly ? `Settings allow saved looks only, but ${!libraryOn() ? 'the shared library is switched off' : !match?.considered ? 'no saved design is available for this app' : 'the saved designs could not be rated'}`
    : mode === 'look' ? 'you asked for another look'
    : !libraryOn() ? 'the shared library is switched off'
    : !match?.considered ? 'no saved design is available for this app yet'
    : match.closest < 0 ? 'the saved designs could not be rated'
    : `the closest of ${match.considered} saved designs scored ${match.closest}/10, and reuse needs ${matchBar()}`;
  return { kind: 'new', text: `New design: ${text}.` };
}

/* ---------- commands ---------- */

function selfCheck() {
  const fonts = new Set(supportedFonts(ROOT));
  const failed: string[] = [];
  const ok = (name: string, cond: boolean) => { if (!cond) failed.push(name); };
  const palette = { background: '#ffffff', foreground: '#111111', card: '#ffffff', muted: '#eeeeee', mutedForeground: '#555555', primary: '#123456', primaryForeground: '#ffffff', accent: '#0a7a55', border: '#dddddd' };
  const sample = (over: Record<string, unknown> = {}) => ({
    v: 1, id: 'desk-ledger-ab12', status: 'proven', origin: originOf('someapp'), createdAt: '2026-11-09',
    card: { name: 'Desk ledger', summary: 'A dense staff desk of ruled rows.', suits: 'service desks' },
    seedIds: { character: 'console', navigation: 'rail', dashboard: 'chart-led', list: 'rows', record: 'side-actions', form: 'card', colour: 'bw-neon' },
    theme: { preset: 'graphite', font: [...fonts][0] ?? 'inter', mode: 'light', radius: 'lg' },
    design: {
      colors: { ...palette, dark: { ...palette, background: '#111111', foreground: '#ffffff' } }, typography: { heading: 'public-sans', body: 'public-sans' },
      elements: { pageHeader: { variant: 'standard', parts: { title: '@shelfRow0' } }, dataTable: {}, card: {}, emptyState: {}, tabs: {} },
      styles: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`shelfRow${i}`, i === 1 ? '@shelfRow0 p-2' : 'p-1'])),
      header: { layout: 'classic', logo: 'wordmark' }, console: { nav: 'sidebar', sidebar: 'dark' }, account: { nav: 'tabs' }, sections: { align: 'left' },
      page: { wide: 'mx-auto max-w-6xl px-6 py-10', narrow: 'mx-auto max-w-2xl px-6 py-12' },
    },
    art: {
      idea: 'A ledger of ruled rows that reads like the day\'s work.',
      language: 'One ruled ledger carries the whole app. Headings sit flush left over a hairline. Small text is set in upper case with space. Numbers line up on the right. Nothing is boxed twice, and nothing floats.',
      pages: { dashboard: 'What needs doing now comes first, largest.', list: 'Ruled rows, one per record, newest first.', record: 'The record on the left, its next step on the right.', form: 'One column of fields under a plain heading.' },
      signature: [{ name: 'ruledMark', use: 'At the head of every page, small.', drawing: { el: 'drawing', viewBox: '0 0 96 96', shapes: [{ kind: 'line', x1: 0, y1: 48, x2: 96, y2: 48, stroke: 'current' }] } }],
    },
    ...over,
  });
  const valid = validateLook(sample(), fonts);
  ok(`a sound look is taken (${valid.problems.join('; ')})`, !!valid.look);
  ok('a bad id is refused', !validateLook(sample({ id: 'Bad Id' }), fonts).look);
  ok('an id that climbs out of the library is refused', !validateLook(sample({ id: '../x' }), fonts).look);
  ok('an unknown character is refused', !validateLook(sample({ seedIds: { character: 'nope' } }), fonts).look);
  ok('too few styles are refused', !validateLook(sample({ design: { ...sample().design, styles: { a: 'p-1' } } }), fonts).look);
  const art = sample().art;
  ok('a signature that is not a drawing is refused', !validateLook(sample({ art: { ...art, signature: [{ ...art.signature[0], drawing: { el: 'div' } }] } }), fonts).look);

  if (!valid.look) { console.log('sample refused:', valid.problems.join(' | ')); process.exit(1); }
  const look = valid.look!;
  const kept = keptAxes(look);
  ok('colour is not kept', !('colour' in kept) && !('hue' in kept) && !('type' in kept));
  ok('the structure is drawn afresh, the finish kept', !('list' in kept) && !('navigation' in kept) && !('workHome' in kept) && 'character' in kept);

  const a = (id: string, origin: string): StoredLook => ({ ...look, id, origin });
  const own = originOf('mine');
  const recent = (xs: Partial<Recent>[]) => xs.map((x, i) => ({ slug: `app${i}`, at: 100 - i, ...x }));
  ok('its own look is never offered', offerable([a('x', own)], [], own, 2).length === 0);
  ok('a look nobody wore is offered', offerable([a('x', 'other')], [], own, 2).length === 1);
  ok('the last app\'s look is not offered', offerable([a('x', 'other')], recent([{ library: 'x' }]), own, 2).length === 0);
  ok('the app before that counts too', offerable([a('x', 'other')], recent([{}, { library: 'x' }]), own, 2).length === 0);
  ok('the app it came from counts as wearing it', offerable([a('x', originOf('app0'))], recent([{}]), own, 2).length === 0);
  ok('used once, further back, it is offered', offerable([a('x', 'other')], recent([{}, {}, { library: 'x' }]), own, 2).length === 1);
  ok('the cap holds', offerable([a('x', 'other')], recent([{}, {}, { library: 'x' }, { library: 'x' }]), own, 2).length === 0);
  ok('past the window it rests no longer', offerable([a('x', 'other')], recent([...Array.from({ length: 8 }, () => ({})), { library: 'x' }, { library: 'x' }]), own, 2).length === 1);

  // the spread: of the looks within a point of the best, the one worn least lately; never worn first
  const worn = recent([{ library: 'p' }, {}, { library: 'q' }, { library: 'p' }, {}, { library: 'r' }, ...Array.from({ length: 30 }, () => ({})), { library: 'n' }]);
  ok('wear counts the latest apps', wearOf(a('p', 'o1'), worn).count === 2 && wearOf(a('p', 'o1'), worn).last === 0 && wearOf(a('z', 'o9'), worn).last === -1);
  ok('a look worn only long ago counts no wear lately', wearOf(a('n', 'o5'), worn).count === 0 && wearOf(a('n', 'o5'), worn).last === 36);
  const pool = ['p', 'q', 'r', 'z', 'n'].map((id, i) => a(id, `o${i}`));
  const scored = (s: Record<string, number>) => new Map(Object.entries(s).map(([id, score]) => [id, { score }]));
  ok('near-best: the look never worn wins over the best-rated worn one', pickLook(pool, scored({ p: 9, q: 8, r: 6, z: 8, n: 3 }), worn, 0)?.id === 'z');
  ok('near-best: worn least lately wins among worn looks', pickLook(pool.filter((l) => l.id !== 'z'), scored({ p: 9, q: 8, r: 8, n: 8 }), worn, 0)?.id === 'n');
  ok('two points below the best never wins', pickLook(pool, scored({ p: 9, q: 7, r: 7, z: 7, n: 7 }), worn, 0)?.id === 'p');
  ok('below the bar never wins', pickLook(pool, scored({ p: 6, z: 6 }), worn, 7) === undefined);
  ok('equally worn: the higher score wins', pickLook([a('u', 'o7'), a('v', 'o8')], scored({ u: 7, v: 8 }), [], 0)?.id === 'v');
  const many = Array.from({ length: 20 }, (_, i) => a(`look${i}`, `x${i}`));
  const short = shortlist(many, briefSchema.parse({ app: { name: 'x', slug: 'x' }, context: {}, demo: {}, design: {} }), recent(many.slice(0, 16).map((l) => ({ library: l.id }))));
  ok('the shortlist is the keyword top eight and the four least worn', short.length === 12 && short.slice(8).every((l) => Number(l.id.slice(4)) >= 16));

  // the tailor starts without the saved layout, and renames carry every use
  const start = tailorStart(look);
  ok('the preload leaves the layout out', LAYOUT_KEYS.every((k) => !(k in start.design)) && !!start.design.elements && !!start.design.styles && start.art.idea === look.art.idea);
  ok('the saved look itself is untouched', LAYOUT_KEYS.every((k) => k in look.design));
  const renamed = renameStyles(start, Object.keys(look.design.styles!).map((s, i) => ({ from: s, to: `tallyMark${i}` })), new Set(['panel']));
  ok(`renames are taken (${renamed.problems.join('; ')})`, !renamed.problems.length);
  ok('a renamed style keeps its classes', (renamed.look.design.styles as Record<string, string>).tallyMark0 === 'p-1');
  ok('its uses follow, in presets and in other styles', JSON.stringify(renamed.look.design.elements).includes('@tallyMark0') && (renamed.look.design.styles as Record<string, string>).tallyMark1 === '@tallyMark0 p-2' && !JSON.stringify(renamed.look).includes('shelfRow'));
  ok('a rename to a generic or taken name is refused', renameStyles(start, [{ from: 'shelfRow0', to: 'panel' }], new Set(['panel'])).problems.length === 1 && renameStyles(start, [{ from: 'shelfRow0', to: 'shelfRow1' }]).problems.length === 1);
  ok('a rename of no such style is refused', renameStyles(start, [{ from: 'nope', to: 'okName' }]).problems.length === 1);
  ok('the drawn frames decide the layout', JSON.stringify(layoutWanted({ navigation: 'tabs', accountFrame: 'tabbar', header: 'masthead', home: 'split' })) === JSON.stringify({ console: 'topbar', account: 'sidebar', header: 'centered', sections: 'left' }));
  ok('the layout text names the drawn heading', layoutText({ navigation: 'rail', pageHeader: 'banner' }).includes('variant "banner"') && layoutText({ navigation: 'rail' }).includes('"sidebar" for the drawn staff frame'));

  const brief = briefSchema.parse({ app: { name: 'Frost Peak', slug: 'frostpeak', oneLiner: 'Sells fridges.' }, context: { industry: 'appliance retail' }, demo: { personas: [{ name: 'Ines Okafor', role: 'admin' }] }, design: {} });
  const saveable: LookOnDisk = { art: { idea: 'x' } as unknown as Art, seedIds: { character: 'swiss' } };
  ok('a look the person described is saved like any other', whyNotSaved('nosuchapp', { ...brief, design: { ...brief.design, fromPerson: true, direction: 'Dark and calm', palette: { canvas: '', ink: '', accent: '#ff0000' } } }, saveable) === null);
  const terms = appLeakTerms(brief, 'frostpeak', { name: 'Frost Peak', tagline: 'Cold things, kept cold' });
  ok('the name leaks', findLeaks({ language: 'The Frost Peak ledger.' }, terms).length > 0);
  ok('a word of the name leaks from a style name', findLeaks({ 'piece design': '{"frostBand":"p-1"}' }, terms).length > 0);
  ok('a demo person leaks', findLeaks({ language: 'Ines signs for it.' }, terms).length > 0);
  ok('design words are clean', findLeaks({ language: 'Ruled rows and a hairline.' }, terms).length === 0);
  ok('path data is not a phone number', findLeaks({ 'piece signature 0': '{"d":"M1 9 H38 M66 35 H100 L116 35 L132 9"}' }, terms).length === 0);

  const before: Look = { theme: look.theme, design: { ...look.design, styles: { fridgeRow: 'p-1 price-tag', other: 'p-2' }, elements: { card: { class: '@fridgeRow' } } }, art: { ...look.art, idea: 'Every fridge has a ruled row of its own.' } };
  const swapped = applySwaps(before, [{ from: 'fridgeRow', to: 'itemRow' }, { from: 'fridge', to: 'item' }]);
  ok('a style name is swapped', 'itemRow' in (swapped.look.design.styles as object) && !('fridgeRow' in (swapped.look.design.styles as object)));
  ok('its uses are swapped', JSON.stringify(swapped.look.design.elements).includes('@itemRow'));
  ok('prose is swapped', swapped.look.art.idea === 'Every item has a ruled row of its own.');
  ok('swaps are whole words', applySwaps(before, [{ from: 'ice', to: 'x' }]).problems.length === 1 && JSON.stringify(applySwaps(before, [{ from: 'ice', to: 'x' }]).look.design).includes('price-tag'));

  const same = tailorProblems(look, look, look.art);
  ok('an untouched look is sent back on every count', same.length >= 9 && same.some((p) => p.startsWith('design.styles')));
  ok('a look started from the preload is sent back for its missing layout', tailorProblems(look, start, look.art).some((p) => p.includes('design.header, design.console, design.page, design.account, design.sections')));
  const remade: Art = { idea: 'A van route drawn across the morning.', language: 'A route line runs through the app. Headings sit flush left over a hairline.', pages: { dashboard: 'Vans out now first.', list: 'One row per van.', record: 'The van, then its stops.', form: 'One column.' }, signature: [{ ...look.art.signature[0], drawing: { el: 'drawing', viewBox: '0 0 96 96', shapes: [] } }] };
  const drawnIds: SeedIds = { navigation: 'tabs', accountFrame: 'column', header: 'masthead', home: 'full-bleed' };
  const layout = { header: { layout: 'centered', logo: 'mark' }, console: { nav: 'topbar', sidebar: 'light' }, account: { nav: 'tabs' }, sections: { align: 'left' }, page: { wide: 'mx-auto max-w-7xl px-4 py-6', narrow: 'mx-auto max-w-xl px-4 py-8' } } as const;
  const madeNew = { colors: { primary: '#884400', background: '#f7f7f7' }, typography: { heading: 'inter', body: 'inter' }, styles: renamed.look.design.styles, ...layout } as const;
  ok('a remade look passes', tailorProblems(look, { design: madeNew }, remade, { ids: drawnIds }).length === 0);
  ok('a console against the drawn frame is sent back', tailorProblems(look, { design: { ...madeNew, console: { nav: 'sidebar', sidebar: 'light' } } }, remade, { ids: drawnIds }).some((p) => p.startsWith('design.console.nav: "topbar"')));
  ok('the saved style names are sent back', tailorProblems(look, { design: { ...madeNew, styles: look.design.styles } }, remade, { ids: drawnIds }).some((p) => p.startsWith('design.styles: 10 still')));
  ok('the person\'s words lead on the header', tailorProblems(look, { design: { ...madeNew, header: { layout: 'classic', logo: 'mark' } } }, remade, { ids: drawnIds, theirWords: true }).length === 0);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'app-library-'));
  const dir = writeLook(look, tmp);
  const back = loadLooks([tmp]);
  ok('a written look reads back', back.looks.length === 1 && back.looks[0].id === look.id && back.skipped.length === 0);
  ok('it is written whole', existsSync(path.join(dir, 'look.json')) && !readdirSync(tmp).some((n) => n.includes('.tmp-')));
  writeFileSync(path.join(dir, 'look.json'), '{ "not": "a look" }');
  const broken = loadLooks([tmp]);
  ok('a bad entry is skipped, never thrown', broken.looks.length === 0 && broken.skipped.length === 1);
  rmSync(tmp, { recursive: true, force: true });

  console.log(failed.length ? `${failed.length} failed:\n- ${failed.join('\n- ')}` : 'all passed');
  process.exit(failed.length ? 1 : 0);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) selfCheck();
  else if (args.includes('--list')) {
    const { looks, skipped } = loadLooks();
    for (const l of looks) console.log(`${l.id}  ${l.card.name}\n  suits: ${l.card.suits}\n  ${l.card.summary}`);
    for (const s of skipped) console.log(`skipped ${s.dir}: ${s.problems.join('; ')}`);
    console.log(`${looks.length} look${looks.length === 1 ? '' : 's'}`);
  } else if (args.includes('--match')) {
    const file = args[args.indexOf('--match') + 1];
    const brief = briefSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    const m = await matchAppLook('(dry run)', brief, { skipRecent: true });
    for (const r of [...m.rated].sort((a, b) => b.score - a.score)) console.log(`${r.score}/10  ${r.id}: ${r.why}`);
    console.log(m.chosen ? `would reuse ${m.chosen.look.id}` : `nothing reaches the bar of ${matchBar()} (${m.considered} considered)`);
    process.exit(0);
  } else console.log('usage: app-library.ts --check | --list | --match <brief.json>');
}
