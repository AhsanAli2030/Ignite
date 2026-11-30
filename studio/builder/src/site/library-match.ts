/**
 * Does a design that already exists suit this organisation? Code filters first (structure too close to the last sites,
 * what was already shown on this project, a picture policy the brief can't live with), a keyword shortlist of twelve,
 * then a strict judge (the judge model) rates each 0 to 10. At the bar the design is reused; below it the caller invents one.
 * With "Use saved looks only" (Settings, `savedOnly`) the variety rules are lifted and a saved design is reused whatever its
 * score, spread over the saved designs (2026-11-27): the shortlist also holds the few worn least lately, and of the designs
 * rated within a point of the best, the one worn least lately wins (never worn first), so sites don't converge on a few. The
 * caller invents one only when nothing could be rated. Anything that goes wrong here returns "no match": a site always gets made.
 *
 *   bun studio/builder/src/site/library-match.ts --check
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { normaliseExperience, stylesOf, type SiteAsset, type SiteBrief } from 'studio-shared';
import { abort, def, reply, run, type Agent } from '../agent.ts';
import { effort, model } from '../models.ts';
import { log } from '../events.ts';
import { fingerprintText, different, type Fingerprint } from './axes.ts';
import { allSpecRoots, hiddenFromHistory, ownSpecDir, prompt, dataBlock } from './common.ts';
import { familyById, type Family } from './families.ts';
import { candidates, distanceTo, originOf, shortlist, systemFamily, type Candidate } from './library.ts';
import { fingerprintOf, history, type Direction } from './seed.ts';

/** A design whose structure is this close to one of the last sites' is not offered: two sites in a row would look alike. */
const TOO_CLOSE = 3;
const LAST = 2;
/** How many of this machine's latest sites are looked at when counting how often a structure has been used. */
const WINDOW = 8;

export const matchBar = () => {
  const n = Number(process.env.STUDIO_DESIGN_MATCH_AT);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? n : 7;
};
/** A structure may appear this many times among the last eight sites: past that, another one is made, so sites don't converge on one look. */
export const reuseCap = () => {
  const n = Number(process.env.STUDIO_DESIGN_REUSE_CAP);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 2;
};
/** The ten built-in families made every site look alike before the library: they are the inventor's fallback, not reused as they are, unless asked. */
export const builtinsOn = () => (process.env.STUDIO_DESIGN_BUILTINS ?? 'off').toLowerCase() === 'on';
export const libraryOn = () => (process.env.STUDIO_DESIGN_LIBRARY ?? 'on').toLowerCase() !== 'off';

export type Match = {
  candidate: Candidate; score: number; why: string;
  /** With saved looks only: the best score, how many saved designs rated within a point of it, and how many sites ago this one was last worn (null: never). */
  spread?: { best: number; near: number; ago: number | null };
};
export type MatchResult = {
  chosen: Match | null;
  /** The best score any design got, or -1 when nothing could be rated. */
  closest: number;
  rated: { id: string; name: string; score: number; why: string }[];
  /** How many candidates the filters left. */
  considered: number;
};

/** What the code filters leave of the library for this brief. Exported for the dry-run command and the self-check. */
export function eligible(slug: string, brief: SiteBrief, assets: SiteAsset[], opts: { old?: Direction | null; tried?: string[]; origin?: string; skipRecent?: boolean; savedOnly?: boolean } = {}): { list: Candidate[]; skipped: { dir: string; problems: string[] }[] } {
  const { all, skipped } = candidates();
  // a dry run over an existing site has no "last sites": every design is open to it
  const past = opts.skipRecent ? [] : history(slug).slice(0, WINDOW).map(fingerprintOf);
  const recent = past.slice(0, LAST);
  const cap = reuseCap();
  const before = opts.old ? [fingerprintOf(opts.old)] : [];
  const tried = new Set(opts.tried ?? []);
  const own = opts.origin ?? originOf(slug);
  const photos = assets.filter((a) => a.kind === 'photo').length;
  const drawn = (f: Fingerprint) => f.pictures === 'drawn-only' || f.pictures === 'type-only';
  // "Use saved looks only" (Settings): every saved design that suits the site may be offered, however often or lately it was used, so
  // the site wears a saved one rather than a new one (matchDesign spreads the choice over them); what makes a design unfit still applies
  const saved = !!opts.savedOnly;
  const fits = all.filter((c) => {
    if (tried.has(c.id)) return false;
    // a design made for some parts of the kit serves a site that uses at least those (its plan adds the rest); a site
    // with film or depth is made of pictures, so a design that draws everything in code or in type can't carry it
    const card = c.system?.card;
    const parts = stylesOf(brief);
    if (!normaliseExperience(card?.experience ?? (card?.cinematic ? 'cinematic' : null)).every((x) => parts.includes(x))) return false;
    if ((parts.includes('cinematic') || parts.includes('depth')) && drawn(c.fingerprint)) return false;
    if (c.kind === 'builtin' && !builtinsOn()) return false;
    // a structure already used `cap` times lately rests (the site it came from counts as a use)
    if (!saved && past.filter((p) => different(c.fingerprint, p) < TOO_CLOSE).length >= cap) return false;
    if (!saved && [...recent, ...before].some((p) => different(c.fingerprint, p) < TOO_CLOSE)) return false;
    if (brief.design.imagery !== 'photography' && !drawn(c.fingerprint)) return false;
    // a site with its own photographs keeps them: a design that draws everything in code can't be it
    if (photos >= 3 && drawn(c.fingerprint)) return false;
    return true;
  });
  // this site's own saved design is never offered back to it (with saved looks only: unless it is the only saved design that fits)
  const others = fits.filter((c) => c.system?.origin !== own);
  const list = saved && !others.length ? fits : others;
  return { list, skipped };
}

/* ---------- with saved looks only: the reuse spread over the saved designs ---------- */

/** How many saved designs worn least lately join the judge's shortlist, beside the keyword top. */
const LEAST_WORN = 4;
/** Designs rated within this of the best count as good as the best: of those, the one worn least lately wins (2 since 2026-11-28: a fresh design a little below the best beats a worn one). */
const NEAR_BEST = 2;
/** With saved looks only, a design worn by one of this machine's last this many sites rests (2026-11-28: 2 of 10 sites in a row wore the same design). */
export const REST_WINDOW = Number(process.env.STUDIO_DESIGN_REST ?? 20);
/** The fewest designs the rest may leave to choose from: below it the window halves. */
const REST_KEEP = 4;

/**
 * Picks made but not yet on disk where other sites can see them: a design chosen in a prep job lives in that job's own folder
 * until Approve, so two sites prepared at once could take the same one. Shared by the main checkout and every replica.
 */
const LEDGER_TTL = 6 * 3600_000;
const ledgerFile = () => path.join(process.cwd().split(`${path.sep}.claude${path.sep}worktrees${path.sep}`)[0], 'studio-data', 'design-picks.jsonl');
export function notePick(slug: string, id: string) {
  try { mkdirSync(path.dirname(ledgerFile()), { recursive: true }); appendFileSync(ledgerFile(), `${JSON.stringify({ slug, library: id, at: Date.now() })}\n`); } catch (e) { log(`design ledger: ${(e as Error).message}`); }
}
function ledger(): { slug: string; library: string; at: number }[] {
  try {
    return readFileSync(ledgerFile(), 'utf8').split('\n').flatMap((l) => { try { const r = JSON.parse(l); return r && Date.now() - r.at < LEDGER_TTL && !hiddenFromHistory(r.slug, r.at) ? [r] : []; } catch { return []; } });
  } catch { return []; }
}

/** The designs that may be worn now with saved looks only: none worn within REST_WINDOW sites, the window halving until at least REST_KEEP remain. */
export function rested<T extends { id: string }>(list: T[], ago: Map<string, number>): T[] {
  for (let w = REST_WINDOW; w >= 1; w = Math.floor(w / 2)) {
    const ok = list.filter((c) => !ago.has(c.id) || ago.get(c.id)! >= w);
    if (ok.length >= Math.min(REST_KEEP, list.length)) return ok;
  }
  return list;
}

/** This machine's other sites, newest first (as `history` orders them), and the design each wore: its library id, or its family. */
export function recentWear(slug: string): { slug: string; library?: string; family?: string }[] {
  const rows: { slug: string; at: number; library?: string; family?: string }[] = [];
  for (const root of allSpecRoots()) {
    for (const s of readdirSync(root)) {
      const dir = path.join(root, s);
      const f = path.join(dir, 'direction.json');
      if (ownSpecDir(slug, dir) || !existsSync(f)) continue;
      try {
        const d = JSON.parse(readFileSync(f, 'utf8')) as Direction;
        if (d.from === 'site') continue;
        rows.push({ slug: s, at: statSync(f).mtimeMs, ...(d.library?.id ? { library: d.library.id } : {}), ...(d.family ? { family: d.family } : {}) });
      } catch { /* a broken file */ }
    }
  }
  // picks still in a prep folder count as the newest wear (unless their site is already on disk)
  const seen = new Set(rows.map((r) => r.slug));
  for (const p of ledger()) if (p.slug !== slug && !seen.has(p.slug)) { rows.push({ slug: p.slug, at: p.at, library: p.library }); seen.add(p.slug); }
  return rows.sort((a, b) => b.at - a.at).map(({ at: _at, ...r }) => r);
}

/** How many sites ago each design was last worn (0: by the latest site), by id; a design never worn is absent. The site a design came from wore it. */
export function wornAgo(list: Candidate[], wear: { slug: string; library?: string; family?: string }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of list) {
    const i = wear.findIndex((w) => w.library === c.id || w.family === c.id || w.family === `library-${c.id}` || (!!c.system?.origin && originOf(w.slug) === c.system.origin));
    if (i !== -1) out.set(c.id, i);
  }
  return out;
}

/** The judge's list with saved looks only: the keyword top, then the designs worn least lately (never worn first) that it left out. */
export function spreadShortlist(list: Candidate[], brief: SiteBrief, ago: Map<string, number>, size = 12): Candidate[] {
  const top = shortlist(list, brief, size - LEAST_WORN, Math.floor((size - LEAST_WORN) / 2));
  const picked = new Set(top.map((c) => c.id));
  // the rest by keyword, so of the designs never worn the ones nearest this brief come first
  const rest = shortlist(list.filter((c) => !picked.has(c.id)), brief, list.length, 0);
  const idle = rest.map((c, i) => ({ c, i, ago: ago.get(c.id) ?? Number.POSITIVE_INFINITY })).sort((a, b) => b.ago - a.ago || a.i - b.i).slice(0, LEAST_WORN).map((x) => x.c);
  return [...top, ...idle];
}

/** With saved looks only: of the rated designs within NEAR_BEST of the best, the one worn least lately (never worn first), then the better rated, a proven one, the one used least. */
export function spreadPick<T extends { id: string; status?: string }>(rated: { c: T; score: number }[], ago: Map<string, number>, uses: (c: T) => number): { c: T; score: number; best: number; near: number; ago: number | null } | null {
  if (!rated.length) return null;
  const best = Math.max(...rated.map((r) => r.score));
  const near = rated.filter((r) => r.score >= best - NEAR_BEST);
  const idle = (c: T) => ago.get(c.id) ?? Number.POSITIVE_INFINITY;
  const top = [...near].sort((a, b) => idle(b.c) - idle(a.c) || b.score - a.score || (a.c.status === 'proven' ? 0 : 1) - (b.c.status === 'proven' ? 0 : 1) || uses(a.c) - uses(b.c))[0];
  return { c: top.c, score: top.score, best, near: near.length, ago: ago.has(top.c.id) ? ago.get(top.c.id)! : null };
}

const cardText = (c: Candidate) => `<design id="${c.id}">\n${dataBlock('card', `${c.name}. ${c.idea}\nSuits: ${c.suits}${c.avoid ? `\nAvoid for: ${c.avoid}` : ''}\nStructure: ${fingerprintText(c.fingerprint)}`)}\n</design>`;

/** The judge's ratings, by design id. Throws only when the whole run was stopped. */
async function rate(list: Candidate[], brief: SiteBrief, assets: SiteAsset[]): Promise<Map<string, { score: number; why: string }>> {
  const out = new Map<string, { score: number; why: string }>();
  const submit = def(tool('rate', 'Your ratings: every design id, a score from 0 to 10, and one short reason.', { ratings: z.array(z.object({ id: z.string(), score: z.number(), why: z.string() })) }, async ({ ratings }) => {
    for (const r of ratings) if (list.some((c) => c.id === r.id)) out.set(r.id, { score: Math.max(0, Math.min(10, Math.round(r.score))), why: r.why.trim().slice(0, 240) });
    const missing = list.filter((c) => !out.has(c.id)).map((c) => c.id);
    return missing.length ? reply(`Not complete: rate ${missing.join(', ')} too.`, true) : reply('ok — finished; stop here.');
  }));
  const agent: Agent = { name: 'design judge', model: model('JUDGE'), effort: effort('SMALL'), maxTurns: 4, system: prompt('plan-design-match.md'), tools: [submit] };
  const { site, voice, design, motion } = brief;
  const who = {
    name: site.name, what: site.oneLiner, type: site.type, industry: brief.context.industry, audience: site.audience, mainAction: site.primaryAction, voice,
    ...(design.fromPerson ? { lookInThePersonsWords: design.direction } : {}),
    ...(design.avoid ? { looksToAvoid: design.avoid } : {}),
    imagery: design.imagery, motion: motion.level, pages: brief.pages.map((p) => p.title),
    uploads: { logo: assets.some((a) => a.kind === 'logo'), photos: assets.filter((a) => a.kind === 'photo').length },
  };
  const text = `${dataBlock('organisation', JSON.stringify(who))}\n\n<designs>\n${list.map(cardText).join('\n')}\n</designs>\n\nRate every design.`;
  try {
    await run(agent, text, 'design-match');
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`design judge: ${(e as Error).message}`);
  }
  return out;
}

/** Looks for a design worth reusing. Never throws except for a stopped run. */
export async function matchDesign(slug: string, brief: SiteBrief, assets: SiteAsset[], opts: { old?: Direction | null; tried?: string[]; origin?: string; at?: number; skipRecent?: boolean; savedOnly?: boolean } = {}): Promise<MatchResult> {
  const none: MatchResult = { chosen: null, closest: -1, rated: [], considered: 0 };
  try {
    const { list, skipped } = eligible(slug, brief, assets, opts);
    for (const s of skipped) log(`design library: skipped ${s.dir}: ${s.problems.join('; ')}`);
    if (!list.length) return { ...none, closest: 0 };
    // with saved looks only, the judge also sees the saved designs worn least lately, so the reuse spreads over them
    const ago = opts.savedOnly ? wornAgo(list, opts.skipRecent ? [] : recentWear(slug)) : new Map<string, number>();
    // with saved looks only, a design worn lately rests: never the same design twice within REST_WINDOW sites
    const open = opts.savedOnly ? rested(list, ago) : list;
    if (open.length < list.length) log(`design library: ${list.length - open.length} saved design(s) rest, worn by the last sites`);
    const short = opts.savedOnly ? spreadShortlist(open, brief, ago) : shortlist(open, brief);
    const scores = await rate(short, brief, assets);
    if (!scores.size) return { ...none, considered: list.length };
    const rated = short.filter((c) => scores.has(c.id)).map((c) => ({ id: c.id, name: c.name, ...scores.get(c.id)! }));
    const past = history(slug);
    const uses = (c: Candidate) => past.filter((d) => d.library?.id === c.id || d.family === c.id || d.family === `library-${c.id}`).length;
    // with saved looks only a saved design is worn whatever its score: of those within a point of the best, the one worn least lately
    if (opts.savedOnly) {
      const pick = spreadPick(short.filter((c) => scores.has(c.id)).map((c) => ({ c, score: scores.get(c.id)!.score })), ago, uses);
      const best = Math.max(...rated.map((r) => r.score));
      if (pick && !opts.skipRecent) notePick(slug, pick.c.id);
      return { chosen: pick ? { candidate: pick.c, score: pick.score, why: scores.get(pick.c.id)!.why, spread: { best: pick.best, near: pick.near, ago: pick.ago } } : null, closest: best, rated, considered: list.length };
    }
    const bar = opts.at ?? matchBar();
    const fits = short
      .filter((c) => scores.get(c.id) && scores.get(c.id)!.score >= bar)
      // the best score wins; ties go to a proven design, then to the one used least on this machine
      .sort((a, b) => scores.get(b.id)!.score - scores.get(a.id)!.score || (a.status === 'proven' ? 0 : 1) - (b.status === 'proven' ? 0 : 1) || uses(a) - uses(b));
    const best = Math.max(...rated.map((r) => r.score));
    const top = fits[0];
    return { chosen: top ? { candidate: top, score: scores.get(top.id)!.score, why: scores.get(top.id)!.why } : null, closest: best, rated, considered: list.length };
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`design library: ${(e as Error).message}`);
    return none;
  }
}

/** The family a candidate brings, and what `drawDirection` needs to record it. */
export function reuseFamily(c: Candidate, slug: string): { family: Family; found?: { fingerprint: Fingerprint; tries: number; distance: number } } {
  if (c.kind === 'builtin') {
    const family = familyById(c.id);
    if (!family) throw new Error(`no built-in family ${c.id}`);
    return { family };
  }
  const past = history(slug).map(fingerprintOf);
  return { family: systemFamily(c.system!), found: { fingerprint: c.fingerprint, tries: 0, distance: distanceTo(c.fingerprint, past) } };
}

/* ---------- self-check (no model): the spread with saved looks only ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  let bad = 0;
  const ok = (name: string, pass: boolean, detail = '') => { if (!pass) { bad++; console.log(`BAD ${name}${detail ? `: ${detail}` : ''}`); } };
  const c = (id: string, status: 'proven' | 'seed' = 'seed', origin?: string) => ({ id, status, system: origin ? { origin } : undefined }) as unknown as Candidate;
  const a = c('a', 'proven'), b = c('b'), d = c('d'), e = c('e', 'seed', originOf('maker'));
  const wear = [{ slug: 'x', library: 'a' }, { slug: 'y', family: 'library-b' }, { slug: 'maker' }, { slug: 'z', library: 'a' }];
  const ago = wornAgo([a, b, d, e], wear);
  ok('the latest site wore a', ago.get('a') === 0, JSON.stringify([...ago]));
  ok('a family named after a design counts as wearing it', ago.get('b') === 1);
  ok('the site a design came from wore it', ago.get('e') === 2);
  ok('a design nobody wore is absent', !ago.has('d'));
  const none = () => 0;
  const pick = (r: [Candidate, number][]) => spreadPick(r.map(([x, score]) => ({ c: x, score })), ago, none);
  ok('of two equally rated, the one never worn wins', pick([[a, 8], [d, 8]])?.c.id === 'd');
  ok('within a point of the best, the one worn least lately wins', pick([[a, 9], [d, 8]])?.c.id === 'd');
  ok('two points below the best still counts as near (NEAR_BEST 2)', pick([[a, 9], [d, 7]])?.c.id === 'd');
  ok('three points below the best stays out', pick([[a, 9], [d, 6]])?.c.id === 'a');
  ok('worn longer ago beats worn lately', pick([[a, 8], [b, 8], [e, 8]])?.c.id === 'e');
  ok('a low best still finds a saved design (never a new one while one can be used)', pick([[a, 2]])?.c.id === 'a');
  ok('it says how near and how long ago', JSON.stringify(pick([[a, 9], [d, 8]])) .includes('"near":2') && pick([[a, 9], [d, 8]])?.ago === null);
  ok('nothing rated, nothing chosen', spreadPick([], ago, none) === null);
  const brief = { site: { type: 'business', oneLiner: 'Bread', audience: '', name: 'B' }, context: { industry: 'bakery' }, voice: { tone: '' }, design: { imagery: 'photography', fromPerson: false, direction: '' }, pages: [] } as unknown as SiteBrief;
  const many = Array.from({ length: 20 }, (_, i) => ({ ...c(`s${i}`), text: i < 10 ? 'bakery bread' : 'other', avoid: '' }) as unknown as Candidate);
  const manyAgo = new Map(many.slice(0, 16).map((x, i) => [x.id, i] as const));
  const short = spreadShortlist(many, brief, manyAgo);
  ok('the shortlist is still twelve', short.length === 12, String(short.length));
  ok('the designs never worn make the shortlist', ['s16', 's17', 's18', 's19'].every((id) => short.some((x) => x.id === id)), short.map((x) => x.id).join(','));
  ok('the keyword top is kept', short.slice(0, 8).every((x) => Number(x.id.slice(1)) < 10), short.map((x) => x.id).join(','));
  // the rest: a design worn within the window is left out, the window halving until enough remain
  const pool = Array.from({ length: 30 }, (_, i) => c(`r${i}`));
  const poolAgo = new Map(pool.slice(0, 25).map((x, i) => [x.id, i] as const));
  const free = rested(pool, poolAgo);
  ok('a design worn within the last 20 sites rests', free.every((x) => !poolAgo.has(x.id) || poolAgo.get(x.id)! >= 20), free.map((x) => x.id).join(','));
  ok('the never-worn and long-ago ones stay', free.length === 10, String(free.length));
  const tight = rested(pool.slice(0, 22), poolAgo);
  ok('with too few left, the window halves', tight.length >= 4 && tight.every((x) => poolAgo.get(x.id)! >= 10), tight.map((x) => x.id).join(','));
  ok('a small library is never emptied', rested([a], new Map([['a', 0]])).length === 1);
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
}
