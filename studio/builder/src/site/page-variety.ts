/**
 * Inner pages that don't all look alike (2026-11-29 similarity check). A blind judge and a person both saw the same inner
 * page again and again across unrelated businesses: a small heading with a grey intro at the top left, then a band with a
 * heading on the left and content on the right, the same "What your first visit is like" ruled list, the same section
 * titles. Each saved design names one way an inner page opens, and every inner page of every site wearing it got it.
 *
 * So each inner page is dealt its own opening and its own body arrangement from these lists (the design's own opening is
 * one of the openings), none repeated inside a site until all are used, and the left/right split on one page at most; and
 * page writers see the section headings recent sites already used, so the same titles don't come back.
 *
 * STUDIO_VARIETY2=off turns all of it off (the measurement's "before").
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { allSpecRoots, entryTime, hiddenFromHistory } from './common.ts';

export const variety2 = () => process.env.STUDIO_VARIETY2 !== 'off';

export const INNER_OPENINGS = [
  { id: 'picture-band', photo: true, text: 'a full-width band of one of this page\'s photographs with the page\'s heading set over its lower part; the short intro sits below the picture, never on it' },
  { id: 'split-even', photo: false, text: 'split in two at equal weight: the heading and one line on one side, a picture or a panel of the key facts on the other' },
  { id: 'giant-title', photo: false, text: 'one very large heading across the whole width and no intro paragraph: the content starts right beneath it' },
  { id: 'straight-in', photo: false, text: 'straight into the content: a small heading above the most useful thing this page holds (the prices, the timetable, the list), which fills the first screen' },
  { id: 'index', photo: false, text: 'the heading with a row of links that jump to this page\'s own sections, so a visitor sees at once everything the page holds' },
  { id: 'facts-strip', photo: false, text: 'a modest heading over a strip of three or four key facts (from-price, how long, when, where) as the first thing on the page' },
  { id: 'voice-line', photo: false, text: 'one line in the organisation\'s own voice, large and centred like a quotation, then the first section\'s heading' },
  { id: 'side-panel', photo: false, text: 'a tall coloured panel down one side holding the page\'s heading; the content runs beside it from the very top' },
] as const;

export const BODY_ARRANGEMENTS = [
  { id: 'column', text: 'one centred reading column, top to bottom, with generous space between sections' },
  { id: 'tiles', text: 'a grid of tiles or cards that a visitor scans across' },
  { id: 'alternating', text: 'full-width rows that alternate which side the picture or the visual sits on' },
  { id: 'full-list', text: 'one long list or table at full width (rows a visitor reads down), not split into columns' },
  { id: 'steps', text: 'large numbered steps or stages running down the page' },
  { id: 'split', text: 'sections split into a heading column on the left and the content on the right' },
] as const;

/** A number in [0, 1) from a string: the same site and page draw the same. */
function seeded(s: string): () => number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Each inner page's opening and arrangement, in page order. `familyOpening` (the design's own) is dealt to one page;
 * picture openings only when the site has photographs; the left/right split to one page at most.
 */
export function dealPages(slug: string, keys: string[], familyOpening: string | undefined, pictured: boolean): Map<string, { opening: string; arrangement: string }> {
  const rand = seeded(`${slug}:pages`);
  const openings: string[] = shuffled(INNER_OPENINGS.filter((o) => pictured || !o.photo).map((o) => o.text), rand);
  if (familyOpening) openings.splice(Math.floor(rand() * Math.min(3, openings.length + 1)), 0, `the design's own way: ${familyOpening}`);
  const bodies = shuffled(BODY_ARRANGEMENTS.map((b) => b.text), rand);
  const split = BODY_ARRANGEMENTS.find((b) => b.id === 'split')!.text;
  const out = new Map<string, { opening: string; arrangement: string }>();
  let splitUsed = false;
  keys.forEach((k, i) => {
    let body = bodies[i % bodies.length];
    if (body === split) { if (splitUsed) body = bodies[(i + 1) % bodies.length] === split ? bodies[(i + 2) % bodies.length] : bodies[(i + 1) % bodies.length]; splitUsed = true; }
    out.set(k, { opening: openings[i % openings.length], arrangement: body });
  });
  return out;
}

/** The section headings recent sites (other than this one) used, newest first: what page writers must not reuse. */
export function recentHeadings(slug: string, sites = 12, max = 60): string[] {
  const plans: { at: number; file: string }[] = [];
  for (const root of allSpecRoots()) {
    for (const s of readdirSync(root)) {
      if (s === slug) continue;
      const f = path.join(root, s, 'plan.json');
      if (hiddenFromHistory(s, () => entryTime(f))) continue;
      if (existsSync(f)) plans.push({ at: statSync(f).mtimeMs, file: f });
    }
  }
  plans.sort((a, b) => b.at - a.at);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of plans.slice(0, sites)) {
    let plan: { pages?: { path?: string; sections?: { heading?: string }[] }[] };
    try { plan = JSON.parse(readFileSync(p.file, 'utf8')); } catch { continue; }
    for (const pg of plan.pages ?? []) for (const s of pg.sections ?? []) {
      const h = (s.heading ?? '').trim();
      // the reusable shape of a heading, not its brand: "What your first class is like" → kept whole; names drop out by being unique
      if (h.split(/\s+/).length < 3 || h.length > 70) continue;
      const k = h.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(h);
    }
  }
  return out.slice(0, max);
}
