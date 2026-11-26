/**
 * Does a design that already exists suit this organisation? Code filters first (structure too close to the last sites,
 * what was already shown on this project, a picture policy the brief can't live with), a keyword shortlist of twelve,
 * then a strict judge (the judge model) rates each 0 to 10. At the bar the design is reused; below it the caller invents one.
 * With "Use saved looks only" (Settings, `savedOnly`) the variety rules are lifted and the best-rated saved design is reused
 * whatever its score: the caller invents one only when nothing could be rated. Anything that goes wrong here returns "no
 * match": a site always gets made.
 */
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { normaliseExperience, stylesOf, type SiteAsset, type SiteBrief } from 'studio-shared';
import { abort, def, reply, run, type Agent } from '../agent.ts';
import { effort, model } from '../models.ts';
import { log } from '../events.ts';
import { fingerprintText, different, type Fingerprint } from './axes.ts';
import { prompt, dataBlock } from './common.ts';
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

export type Match = { candidate: Candidate; score: number; why: string };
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
  // the site wears the best saved one rather than a new one; what makes a design unfit for this site still applies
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
    const short = shortlist(list, brief);
    const scores = await rate(short, brief, assets);
    if (!scores.size) return { ...none, considered: list.length };
    const rated = short.filter((c) => scores.has(c.id)).map((c) => ({ id: c.id, name: c.name, ...scores.get(c.id)! }));
    // with saved looks only the best-rated saved design is worn, whatever its score
    const bar = opts.savedOnly ? 0 : opts.at ?? matchBar();
    const past = history(slug);
    const uses = (c: Candidate) => past.filter((d) => d.library?.id === c.id || d.family === c.id || d.family === `library-${c.id}`).length;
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
