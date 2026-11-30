/**
 * What the person asked for, kept from the interview to the built site (2026-11-30, docs/superpowers/specs/2026-11-30-website-asks-design.md).
 * The Brief holds `said` (their description as typed) and `asks` (one entry a concrete thing they asked for, ./brief.ts `siteAskSchema`).
 * Here: which page carries an ask, which section does it, whether that section is built with the ask's piece, and the report the Build
 * writes (site-specs/<slug>/asks.json). Pure, no I/O and no kit: what the kit's names are and whether a piece fits a section's words is
 * the builder's (studio/builder/src/site/asks.ts), handed in as functions.
 */
import { z } from 'zod';
import type { SiteAsk, SiteBrief } from './brief';
import type { PlanPage, PlanSection } from './plan';

/** A description of at least this many words is asked to have its asks recorded before the interview may finish. */
export const ASKS_FROM_WORDS = 12;

export const ASK_STATUSES = ['met', 'nearest', 'cannot', 'missing'] as const;
export type AskStatus = (typeof ASK_STATUSES)[number];

/**
 * One line of site-specs/<slug>/asks.json. `met`: its section is on the site and uses its piece (or it needed none). `nearest`: its section is
 * on the site, built another way (`note` says how). `cannot`: a website can't do it; `note` is what the site offers instead. `missing`: no
 * section carries it, or that section wasn't written.
 */
export const askReportSchema = z.object({
  id: z.string(),
  said: z.string(),
  /** The path of the page that carries it. */
  page: z.string(),
  section: z.string().optional(),
  piece: z.string().optional(),
  status: z.enum(ASK_STATUSES),
  note: z.string().optional(),
});
export type AskReport = z.infer<typeof askReportSchema>;

/** An ask's piece as its parts: "Chart:line" is the Chart, drawn as a line; anything else is the name itself. */
export function askPiece(piece: string | undefined): { name: string; chart?: string } | null {
  const p = (piece ?? '').trim();
  if (!p) return null;
  const m = /^(Chart|ChartBlock)\s*[:.]\s*([A-Za-z]+)$/i.exec(p);
  return m ? { name: 'Chart', chart: m[2] } : { name: p };
}

type Pages = readonly { key: string; path: string }[];

/** The key of the page an ask names (by key or by path), or null when the Brief has no such page. */
export function askPageKey(ask: Pick<SiteAsk, 'page'>, pages: Pages): string | null {
  const want = ask.page.trim();
  if (!want) return null;
  const path = want.startsWith('/') ? want.replace(/(.)\/+$/, '$1') : `/${want}`;
  return (pages.find((p) => p.key === want) ?? pages.find((p) => p.path === path) ?? pages.find((p) => p.key.toLowerCase() === want.toLowerCase()))?.key ?? null;
}

/** The home page's key: the page at "/", else the first. */
export const homeKey = (pages: Pages): string | null => (pages.find((p) => p.path === '/') ?? pages[0])?.key ?? null;

/**
 * The Brief's asks, each on a page that exists: an ask whose page is gone (taken out after it was recorded) or was never named is carried
 * by the home page. `moved`: the ids that were reassigned.
 */
export function settledAsks(asks: readonly SiteAsk[] | undefined, pages: Pages): { asks: SiteAsk[]; moved: string[] } {
  const home = homeKey(pages);
  const moved: string[] = [];
  const out = (asks ?? []).map((a) => {
    const key = askPageKey(a, pages);
    if (key) return key === a.page ? a : { ...a, page: key };
    if (!home) return a;
    moved.push(a.id);
    return { ...a, page: home };
  });
  return { asks: out, moved };
}

/** The asks one page carries, after `settledAsks`. */
export const asksOfPage = (b: Pick<SiteBrief, 'asks' | 'pages'>, key: string): SiteAsk[] => settledAsks(b.asks, b.pages).asks.filter((a) => a.page === key);

/** The asks of a page a website can do that no section of it is tagged with yet: its writer's `done` waits for these. */
export function untaggedAsks(page: Pick<PlanPage, 'sections'>, asks: readonly SiteAsk[]): SiteAsk[] {
  const tagged = new Set(page.sections.flatMap((s) => s.asks ?? []));
  return asks.filter((a) => !a.cannot && !tagged.has(a.id));
}

/** The section of a page that does an ask: the first tagged with its id. */
export const askSection = (page: Pick<PlanPage, 'sections'> | undefined, id: string): PlanSection | undefined => page?.sections.find((s) => s.asks?.includes(id));

/** Whether a section's plan builds it with an ask's piece: its ready-made block, its `kit`, or (a move) its `motion`. A chart is a Chart or a ChartBlock. */
export function sectionHasPiece(s: Pick<PlanSection, 'kit' | 'block' | 'motion'>, piece: string, isMove: (name: string) => boolean): boolean {
  const p = askPiece(piece);
  if (!p) return true;
  if (isMove(p.name)) return (s.motion as string[]).includes(p.name);
  const names = [...(s.kit ?? []), ...(s.block ? [s.block.el] : [])];
  return names.includes(p.name) || (p.name === 'Chart' && names.includes('ChartBlock')) || (p.name === 'ChartBlock' && names.includes('Chart'));
}

export type AskFix = { id: string; section: string; piece: string; did: 'added' | 'kept'; why?: string };

/**
 * After a page's composer: each ask with a piece whose tagged section isn't built with it gets the piece in code when it fits (`fits`
 * returns the problems of that section with that `kit`, none when it fits; a move is added to its motion when `moveAllowed`), and is left
 * as the composer made it when it doesn't (`kept`, with why). A ready-made block the composer chose stays: it is the section.
 */
export function withAskPieces(
  page: PlanPage,
  asks: readonly SiteAsk[],
  o: { isMove: (name: string) => boolean; moveAllowed?: (name: string) => boolean; fits: (s: PlanSection, kit: string[]) => string[]; max?: number },
): { page: PlanPage; fixes: AskFix[] } {
  const fixes: AskFix[] = [];
  let sections = page.sections;
  for (const a of asks) {
    const p = askPiece(a.piece);
    if (!p || a.cannot) continue;
    const s = askSection({ sections }, a.id);
    if (!s || sectionHasPiece(s, a.piece!, o.isMove)) continue;
    const put = (next: PlanSection) => { sections = sections.map((x) => (x.id === s.id ? next : x)); };
    if (o.isMove(p.name)) {
      if (o.moveAllowed && !o.moveAllowed(p.name)) { fixes.push({ id: a.id, section: s.id, piece: p.name, did: 'kept', why: `the ${p.name} move isn't one this site's design uses` }); continue; }
      put({ ...s, motion: [...s.motion, p.name] as PlanSection['motion'] });
      fixes.push({ id: a.id, section: s.id, piece: p.name, did: 'added' });
      continue;
    }
    if (s.block) { fixes.push({ id: a.id, section: s.id, piece: p.name, did: 'kept', why: `the section is the ready-made ${s.block.el}` }); continue; }
    const kit = [...(s.kit ?? []), p.name];
    const wrong = kit.length > (o.max ?? 4) ? [`${kit.length} pieces is more than a section names`] : o.fits(s, kit);
    if (wrong.length) { fixes.push({ id: a.id, section: s.id, piece: p.name, did: 'kept', why: wrong[0] }); continue; }
    put({ ...s, kit });
    fixes.push({ id: a.id, section: s.id, piece: p.name, did: 'added' });
  }
  return { page: fixes.some((f) => f.did === 'added') ? { ...page, sections } : page, fixes };
}

/**
 * After the build, each ask with where it ended up. `code(pageKey, sectionId)`: that section's file as written, or null when it isn't
 * there (or is still its skeleton). `uses(code, name)`: whether the file imports and uses that kit piece.
 */
export function asksReport(
  b: Pick<SiteBrief, 'asks' | 'pages'>,
  pages: readonly PlanPage[],
  o: { isMove: (name: string) => boolean; code: (pageKey: string, sectionId: string) => string | null; uses: (code: string, name: string) => boolean },
): AskReport[] {
  const planPages = pages.map((p) => ({ key: p.key, path: p.path }));
  return settledAsks(b.asks, planPages.length ? planPages : b.pages).asks.map((a) => {
    const page = pages.find((p) => p.key === a.page);
    const base = { id: a.id, said: a.said, page: page?.path ?? a.page, ...(a.piece ? { piece: a.piece } : {}) };
    if (a.cannot) return { ...base, status: 'cannot' as const, note: a.cannot };
    const s = askSection(page, a.id);
    if (!s) return { ...base, status: 'missing' as const, note: 'no section of its page carries it' };
    const withSection = { ...base, section: s.id };
    const code = o.code(page!.key, s.id);
    if (code === null) return { ...withSection, status: 'missing' as const, note: 'its section wasn’t written' };
    const p = askPiece(a.piece);
    if (!p) return { ...withSection, status: 'met' as const };
    const built = [...(s.block ? [s.block.el] : []), ...(s.kit ?? [])];
    const how = built.length ? `built with ${built.join(', ')}` : 'written by hand';
    if (o.isMove(p.name)) return (s.motion as string[]).includes(p.name) ? { ...withSection, status: 'met' as const } : { ...withSection, status: 'nearest' as const, note: `${how}, without the ${p.name} move` };
    const names = p.name === 'Chart' || p.name === 'ChartBlock' ? ['Chart', 'ChartBlock'] : [p.name];
    if (names.some((n) => o.uses(code, n))) return { ...withSection, status: 'met' as const };
    return { ...withSection, status: 'nearest' as const, note: `${how}, not ${p.name}` };
  });
}

/** The report in one line for a job's log: "asks: 7 of 9 met, 1 nearest, 1 a website can't do". */
export function asksSummary(report: readonly AskReport[]): string {
  const n = (st: AskStatus) => report.filter((r) => r.status === st).length;
  const parts = [`${n('met')} of ${report.length} met`, ...(n('nearest') ? [`${n('nearest')} nearest`] : []), ...(n('cannot') ? [`${n('cannot')} a website can’t do`] : []), ...(n('missing') ? [`${n('missing')} missing`] : [])];
  return `asks: ${parts.join(', ')}`;
}

/** Whether a description says enough that its asks must be recorded: more than a few words. */
export const saysEnough = (description: string): boolean => description.trim().split(/\s+/).filter(Boolean).length >= ASKS_FROM_WORDS;
