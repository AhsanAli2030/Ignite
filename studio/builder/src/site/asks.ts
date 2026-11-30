/**
 * What the person asked for, from the interview to the built site (2026-11-30, docs/superpowers/specs/2026-11-30-website-asks-design.md).
 * The Brief's `asks` name, for each concrete thing the person asked for, the page that carries it and the kit piece that best does it.
 * Here is the builder's half (studio-shared site/asks.ts has the pure half): the catalog the interviewer chooses pieces from, built by
 * code from the kit's own sources (kit-digest.ts for the pieces and their jobs, studio-shared blocks.ts for the ready-made sections, the
 * kit's chart adapters, the motion moves); the check of an ask at the interviewer's tool; what the page writers, the composers and the
 * section writers are told of a page's asks; the composers' repair; and the report the Build writes (site-specs/<slug>/asks.json).
 *
 * All of it is behind STUDIO_ASKS (on unless `off`): off, no prompt says a word of asks and no check runs.
 *
 *   bun studio/builder/src/site/asks.ts --check
 */
import path from 'node:path';
import {
  MOTION_EFFECTS, askPageKey, askPiece, askSection, asksOfPage, asksReport, asksSummary, homeKey, settledAsks, siteAskSchema, withAskPieces,
  type AskFix, type AskReport, type ListStyle, type PlanPage, type PlanSection, type SiteAsk, type SiteBrief, type SitePlan, type Style,
} from 'studio-shared';
import { CHART_ADAPTERS } from '../../../sitekit/src/kit/charts/adapters.ts';
import { missingKit } from './checker.ts';
import { specDir, writeAtomic } from './common.ts';
import { KIT_MAX, MOTION_KIT, checkKit, isReadyMade, jobOf, nearestKit, pickableKit } from './kit-digest.ts';

/** The switch: on unless STUDIO_ASKS=off (studio/api/.env; the API passes it to every runner). */
export const asksOn = () => process.env.STUDIO_ASKS !== 'off';

/* ---------- the catalog ---------- */

/** Not an ask's to name: the home page's opening is its design's, and a texture or a field behind a section answers nothing a person asks for. */
const NOT_ASKED = new Set(['HomeOpening', 'Grain', 'GradientField', 'ChartBlock']);
/** Moves an ask may name: the ordinary ones (a style's own moves come with film, depth or live 3D, which the Brief's `experience` chooses). The shader is for technical subjects only. */
const ASK_MOVES = (MOTION_EFFECTS as readonly string[]).filter((m) => m !== 'shader' && MOTION_KIT[m]);

export const isMove = (name: string) => ASK_MOVES.includes(name);
export const chartTypes = () => Object.keys(CHART_ADAPTERS);

export type AskCatalog = { pieces: string[]; blocks: string[]; charts: string[]; moves: string[]; text: string };

let catalogCache: AskCatalog | null = null;
/**
 * Everything an ask's `piece` may name, a line each saying its job: the pieces a section can name on any site (no style's own), the
 * ready-made sections, every chart type, the moves. About 5 KB; the same for every site, so it sits in the interviewer's system prompt.
 */
export function askCatalog(): AskCatalog {
  if (catalogCache) return catalogCache;
  const all = [...pickableKit([])].filter((n) => !NOT_ASKED.has(n) && jobOf(n));
  const blocks = all.filter(isReadyMade);
  const pieces = all.filter((n) => !isReadyMade(n));
  const charts = chartTypes();
  const line = (n: string) => `- ${n}: ${jobOf(n)}`;
  const text = [
    'Ready-made sections (a whole band of the page, drawn from the section\'s words):',
    ...blocks.map(line),
    'Pieces (inside a section):',
    ...pieces.map(line),
    'Charts, written "Chart:<type>" (real figures the person gave, never invented ones):',
    ...charts.map((t) => `- Chart:${t}: ${CHART_ADAPTERS[t].shape.rows}`),
    'Moves (how a thing arrives or behaves), written as the move\'s name:',
    ...ASK_MOVES.map((m) => `- ${m}: ${jobOf(MOTION_KIT[m][0]) ?? m}`),
  ].join('\n');
  return (catalogCache = { pieces, blocks, charts, moves: ASK_MOVES, text });
}

/**
 * An ask's `piece` as the interviewer wrote it, checked against the catalog: the name as the kit spells it, or why it is refused (with
 * the name it most likely meant). A chart type alone ("line") or "Chart" with no type is read the kind way.
 */
export function checkAskPiece(raw: string): { piece: string } | { problem: string } {
  const c = askCatalog();
  const given = raw.trim().replace(/^<\s*|\s*\/?>$|\(\)$/g, '').trim();
  const names = [...c.blocks, ...c.pieces];
  const cased = (list: string[], n: string) => list.find((x) => x.toLowerCase() === n.toLowerCase());
  const p = askPiece(given);
  if (!p) return { problem: 'piece is empty: leave it out when no piece fits' };
  if (p.chart !== undefined) {
    const t = cased(c.charts, p.chart);
    return t ? { piece: `Chart:${t}` } : { problem: `there is no chart "${p.chart}": the charts are ${c.charts.join(', ')}` };
  }
  if (given === 'Chart' || given === 'ChartBlock') return { piece: 'Chart' };
  const name = cased(names, given) ?? cased(c.moves, given);
  if (name) return { piece: name };
  const chart = cased(c.charts, given);
  if (chart) return { piece: `Chart:${chart}` };
  const near = nearestKit(given, new Set(names));
  return { problem: `the kit has no "${given}"${near ? `: did you mean ${near}?` : ''} Name a piece from <kit_catalog> as it is written there, or leave piece out` };
}

/* ---------- the interviewer's tool boundary ---------- */

const idOf = (said: string, taken: Set<string>) => {
  const base = said.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '').split('-').filter((w) => w.length > 2).slice(0, 3).join('-').slice(0, 30).replace(/-+$/, '') || 'ask';
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
};

/**
 * The Brief's asks as the interviewer wrote them (`raw`: the list after its patch), checked and tidied: an id for each (made from its words
 * when it gave none, unique), its page as a page key of the Brief, its piece as the catalog spells it, and no piece beside a `cannot`.
 * Problems refuse the patch; each says what to write instead.
 */
export function checkAsks(raw: unknown, pages: SiteBrief['pages']): { asks: SiteAsk[]; problems: string[] } {
  if (!Array.isArray(raw)) return { asks: [], problems: ['asks is a list: [{ "said": "…", "page": "<page key>", "piece": "PriceTable" }]'] };
  const problems: string[] = [];
  const asks: SiteAsk[] = [];
  const taken = new Set<string>();
  for (const [i, item] of raw.entries()) {
    const x = (item && typeof item === 'object' ? { ...(item as Record<string, unknown>) } : {}) as Record<string, unknown>;
    const said = typeof x.said === 'string' ? x.said.trim().replace(/\s+/g, ' ').slice(0, 240) : '';
    const what = said ? `“${said.slice(0, 40)}”` : `asks.${i}`;
    if (!said) { problems.push(`asks.${i}: \`said\` is what the person asked for, in their own words`); continue; }
    let id = typeof x.id === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(x.id) ? x.id : '';
    if (!id || taken.has(id)) id = idOf(said, taken);
    taken.add(id);
    const cannot = typeof x.cannot === 'string' && x.cannot.trim() ? x.cannot.trim().slice(0, 240) : undefined;
    const pageGiven = typeof x.page === 'string' ? x.page : '';
    const page = askPageKey({ page: pageGiven }, pages) ?? (pageGiven.trim() ? null : homeKey(pages));
    if (!pages.length) { problems.push(`${what}: write the pages first; an ask names the page that carries it`); continue; }
    if (!page) { problems.push(`${what}: there is no page "${pageGiven}" (the pages: ${pages.map((p) => p.key).join(', ')})`); continue; }
    let piece: string | undefined;
    if (!cannot && typeof x.piece === 'string' && x.piece.trim()) {
      const got = checkAskPiece(x.piece);
      if ('problem' in got) { problems.push(`${what}: ${got.problem}`); continue; }
      piece = got.piece;
    }
    const parsed = siteAskSchema.safeParse({ id, said, page, ...(piece ? { piece } : {}), ...(cannot ? { cannot } : {}) });
    if (!parsed.success) { problems.push(`${what}: ${parsed.error.issues[0]?.message ?? 'not an ask'}`); continue; }
    asks.push(parsed.data);
  }
  if (asks.length > 30) problems.push(`${asks.length} asks: 30 at most, the concrete things they asked for`);
  return { asks, problems };
}

/* ---------- what the planners and writers are told ---------- */

const pieceWords = (piece: string) => {
  const p = askPiece(piece)!;
  if (p.chart) return `a ${p.chart} chart (\`Chart\`, type "${p.chart}"; copy.data holds ${CHART_ADAPTERS[p.chart]?.shape.rows ?? 'its rows'})`;
  if (isMove(p.name)) return `the ${p.name} move (in the section's motion)`;
  return `\`${p.name}\`${jobOf(p.name) ? ` (${jobOf(p.name)})` : ''}`;
};

/** A page writer's task: the asks its page carries, each to be given a section tagged with its id. Empty when the page has none. */
export function pageAsksText(brief: SiteBrief, key: string): string {
  const mine = asksOfPage(brief, key);
  if (!mine.length) return '';
  const can = mine.filter((a) => !a.cannot);
  const cannot = mine.filter((a) => a.cannot);
  return [
    ...(can.length ? [
      'What the person asked for that this page carries, in their own words. Each one needs a section that does it: tag that section with the ask\'s id ("asks": ["<id>"]; one section may do two), and plan its words and pictures in the shape its piece needs. done is refused while one has no section.',
      ...can.map((a) => `- ${a.id}: “${a.said}”${a.piece ? ` → ${pieceWords(a.piece)}` : ''}`),
    ] : []),
    ...(cannot.length ? [
      'What they asked for that a website can\'t do, and what this site offers instead: say the offer plainly where a visitor would look for it.',
      ...cannot.map((a) => `- “${a.said}”: ${a.cannot}`),
    ] : []),
  ].join('\n');
}

/** A composer's text: the page's asks, the section each is tagged on, and the piece that does it. Empty when the page has none with a section. */
export function composerAsksText(brief: SiteBrief, page: PlanPage): string {
  const rows = asksOfPage(brief, page.key).filter((a) => !a.cannot).map((a) => ({ a, s: askSection(page, a.id) })).filter((x) => x.s);
  if (!rows.length) return '';
  return `<asks>\nWhat the person asked for on this page, in their own words, and the section that does each:\n${rows.map(({ a, s }) => `- section "${s!.id}": “${a.said}”${a.piece ? ` → ${pieceWords(a.piece)}` : ''}`).join('\n')}\n</asks>`;
}

/** A section writer's line: what the person said, for a section tagged with their asks. Empty for any other section. */
export function sectionAsksText(asks: readonly SiteAsk[] | undefined, s: Pick<PlanSection, 'asks'>): string {
  const mine = (asks ?? []).filter((a) => s.asks?.includes(a.id) && !a.cannot);
  if (!mine.length) return '';
  return `The person asked for this section in their own words: ${mine.map((a) => `“${a.said}”`).join('; ')}. A visitor who came for it finds it here, plainly: don't bury it under decoration.`;
}

/** The moves a site's asks name: allowed in its pages beside its design family's own. */
export const askMoves = (brief: SiteBrief): string[] => [...new Set((brief.asks ?? []).map((a) => askPiece(a.piece)?.name ?? '').filter(isMove))];

/** A page as put by its writer: tags that name no ask of the Brief are dropped (an id it made up says nothing). */
export function keepKnownTags(page: PlanPage, brief: SiteBrief): PlanPage {
  const known = new Set((brief.asks ?? []).map((a) => a.id));
  if (!page.sections.some((s) => s.asks)) return page;
  return { ...page, sections: page.sections.map((s) => {
    if (!s.asks) return s;
    const { asks, ...rest } = s;
    const kept = asks.filter((id) => known.has(id));
    return kept.length ? { ...rest, asks: kept } : rest;
  }) };
}

/**
 * After a page's composer: an ask's piece its tagged section isn't built with is added in code when the section's words fit it
 * (`checkKit`), and left as composed when they don't. Returns the page (the same object when nothing was added) and what was done.
 */
export function settleAskPieces(page: PlanPage, brief: SiteBrief, o: { styles: readonly Style[]; lists?: ListStyle; signatures?: readonly string[]; moveAllowed?: (name: string) => boolean }): { page: PlanPage; fixes: AskFix[] } {
  return withAskPieces(page, asksOfPage(brief, page.key), {
    isMove, max: KIT_MAX, moveAllowed: o.moveAllowed,
    fits: (s, kit) => checkKit(kit, s, { styles: o.styles, brief, lists: o.lists, signatures: o.signatures }).problems,
  });
}

/* ---------- the report ---------- */

export const asksFile = (slug: string) => path.join(specDir(slug), 'asks.json');

/**
 * After the build: site-specs/<slug>/asks.json, each ask with its page, its section, its piece and whether it is on the site, and a
 * short summary for the job's log (one line, then one a thing not met). `code`: a section's file as written, null when missing or still
 * its skeleton. Null when the Brief has no asks, or STUDIO_ASKS is off. Never throws: an unmet ask is reported, never a failed build.
 */
export function writeAsksReport(slug: string, brief: SiteBrief, plan: SitePlan, code: (pageKey: string, sectionId: string) => string | null, say: (line: string) => void): AskReport[] | null {
  if (!asksOn() || !brief.asks?.length) return null;
  try {
    const report = asksReport(brief, plan.pages, { isMove, code, uses: (text, name) => !missingKit(text, [name]).length });
    writeAtomic(asksFile(slug), JSON.stringify(report, null, 2));
    say(asksSummary(report));
    for (const r of report.filter((x) => x.status !== 'met')) say(`asks: ${r.status} · “${r.said.slice(0, 60)}” (${r.page}${r.section ? ` → ${r.section}` : ''})${r.note ? `: ${r.note}` : ''}`);
    return report;
  } catch (e) {
    say(`asks: the report wasn't written: ${(e as Error).message}`);
    return null;
  }
}

export { settledAsks };

/* ---------- self-check ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  const { siteBriefSchema, planPageSchema, siteFinishGaps, untaggedAsks, BLOCKS: blocks } = await import('studio-shared');
  let bad = 0;
  let n = 0;
  const ok = (name: string, pass: boolean, detail = '') => { n++; if (!pass) { bad++; console.log(`BAD ${name}${detail ? `: ${detail}` : ''}`); } };
  const c = askCatalog();
  console.log(`catalog: ${c.blocks.length} ready-made sections, ${c.pieces.length} pieces, ${c.charts.length} charts, ${c.moves.length} moves, ${Buffer.byteLength(c.text)} B`);
  ok('the catalog lists all 16 chart types', c.charts.length === 16 && c.charts.every((t) => c.text.includes(`- Chart:${t}: `)), String(c.charts.length));
  // ChartBlock is the chart's ready-made twin: an ask names the chart ("Chart:<type>"), so the other 14 are listed by name
  ok('the catalog lists every ready-made section (15, the chart\'s as Chart:<type>)', Object.keys(blocks).length === 15 && Object.keys(blocks).every((b) => b === 'ChartBlock' || c.text.includes(`- ${b}: `)), Object.keys(blocks).filter((b) => !c.text.includes(`- ${b}: `)).join(', '));
  ok('the catalog lists the moves', c.moves.length >= 15 && c.moves.every((m) => c.text.includes(`- ${m}: `)));
  ok('every line says a job', c.text.split('\n').filter((l) => l.startsWith('- ')).every((l) => l.split(': ').slice(1).join(': ').trim().length > 8));
  ok('the catalog stays small', Buffer.byteLength(c.text) < 8000, String(Buffer.byteLength(c.text)));
  const pieceCases: [string, string | null][] = [
    ['PriceTable', 'PriceTable'], ['pricetable', 'PriceTable'], ['MapBlock', 'MapBlock'], ['Countdown', 'Countdown'], ['Chart:line', 'Chart:line'], ['chart: Funnel', 'Chart:funnel'],
    ['line', 'Chart:line'], ['Chart', 'Chart'], ['count-up', 'count-up'], ['Chart:pie', null], ['BookingCalendar', null], ['VideoBand', null], ['HomeOpening', null], ['Gallery', null],
  ];
  for (const [given, want] of pieceCases) {
    const got = checkAskPiece(given);
    ok(`piece "${given}"`, want === null ? 'problem' in got : 'piece' in got && got.piece === want, JSON.stringify(got));
  }
  ok('a near miss names the piece meant', (() => { const g = checkAskPiece('Gallery'); return 'problem' in g && g.problem.includes('GalleryGrid'); })());

  const brief = siteBriefSchema.parse({
    site: { name: 'Crumb', oneLiner: 'Cakes and brunch in Bath' },
    pages: [{ key: 'home', title: 'Home', path: '/' }, { key: 'menu', title: 'Menu', path: '/menu' }, { key: 'visit', title: 'Visit', path: '/visit' }],
    contact: { address: '7 Little Orchard Lane, Bath' },
  });
  const checked = checkAsks([
    { said: 'show our prices', page: '/menu', piece: 'pricetable' },
    { id: 'find-us', said: 'where to find us', page: 'visit', piece: 'MapBlock' },
    { said: 'let people pay online', page: 'menu', piece: 'PriceTable', cannot: 'a form that emails the order' },
    { said: 'count down to the opening', piece: 'Countdown' },
  ], brief.pages);
  ok('asks are tidied', !checked.problems.length && checked.asks.length === 4, JSON.stringify(checked.problems));
  ok('a path is read as its page', checked.asks[0]?.page === 'menu' && checked.asks[0]?.piece === 'PriceTable');
  ok('an id is made from the words', checked.asks[0]?.id === 'show-our-prices', checked.asks[0]?.id);
  ok('a cannot has no piece', checked.asks[2]?.cannot === 'a form that emails the order' && checked.asks[2]?.piece === undefined);
  ok('an ask with no page is the home page\'s', checked.asks[3]?.page === 'home');
  ok('a page that isn\'t in the Brief is refused', checkAsks([{ said: 'our team', page: 'team' }], brief.pages).problems.some((p) => p.includes('no page "team"')));
  ok('a piece that isn\'t in the kit is refused', checkAsks([{ said: 'a booking calendar', page: 'home', piece: 'BookingCalendar' }], brief.pages).problems.some((p) => p.includes('the kit has no')));
  ok('an ask with no words is refused', checkAsks([{ page: 'home' }], brief.pages).problems.length === 1);

  const withAsks = { ...brief, asks: [...checked.asks, { id: 'gone', said: 'our story on its own page', page: 'about' }] };
  const settled = settledAsks(withAsks.asks, withAsks.pages);
  ok('an ask on a page that is gone is the home page\'s', settled.moved.join() === 'gone' && settled.asks.find((a) => a.id === 'gone')?.page === 'home');
  ok('the page writer is told its asks', /show-our-prices: “show our prices” → `PriceTable`/.test(pageAsksText(withAsks, 'menu')) && /can't do/.test(pageAsksText(withAsks, 'menu')) && pageAsksText(withAsks, 'visit').includes('find-us'));
  ok('a page with no asks is told nothing', pageAsksText(brief, 'menu') === '');

  const sec = (id: string, over: Record<string, unknown> = {}) => ({ id, kind: 'custom', heading: 'A heading', ...over });
  const menu = planPageSchema.parse({ key: 'menu', path: '/menu', title: 'Menu', sections: [
    sec('intro'),
    sec('prices', { kind: 'pricing', asks: ['show-our-prices', 'made-up'], copy: { items: [{ title: 'Tea', price: '£3' }, { title: 'Cake', price: '£4' }] } }),
  ] });
  const tidy = keepKnownTags(menu, withAsks);
  ok('a tag that names no ask is dropped', tidy.sections[1].asks?.join() === 'show-our-prices');
  ok('done waits for an untagged ask', untaggedAsks(planPageSchema.parse({ ...menu, sections: [sec('intro')] }), asksOfPage(withAsks, 'menu')).map((a) => a.id).join() === 'show-our-prices');
  ok('a cannot needs no section', untaggedAsks(tidy, asksOfPage(withAsks, 'menu')).length === 0);
  ok('the composer is told the ask and its section', /section "prices": “show our prices” → `PriceTable`/.test(composerAsksText(withAsks, tidy)));
  ok('the section writer is told what was said', /“show our prices”/.test(sectionAsksText(withAsks.asks, tidy.sections[1])) && sectionAsksText(withAsks.asks, tidy.sections[0]) === '');

  const fixed = settleAskPieces(tidy, withAsks, { styles: [] });
  ok('a piece that fits is added in code', fixed.fixes[0]?.did === 'added' && fixed.page.sections[1].kit?.join() === 'PriceTable', JSON.stringify(fixed.fixes));
  const noPrices = planPageSchema.parse({ ...menu, sections: [sec('intro'), sec('prices', { kind: 'pricing', asks: ['show-our-prices'], copy: { items: [{ title: 'Tea' }, { title: 'Cake' }] } })] });
  const kept = settleAskPieces(noPrices, withAsks, { styles: [] });
  ok('a piece its words can\'t fit is left, with why', kept.fixes[0]?.did === 'kept' && /price on every item/.test(kept.fixes[0]?.why ?? '') && kept.page === noPrices, JSON.stringify(kept.fixes));
  ok('a section already built with it is left alone', settleAskPieces(fixed.page, withAsks, { styles: [] }).fixes.length === 0);
  const home = planPageSchema.parse({ key: 'home', path: '/', title: 'Home', sections: [sec('opening', { asks: ['count-down-the'], copy: { body: 'We open on 14 March 2027.' } }), sec('figures', { asks: ['numbers'] })] });
  const moving = { ...withAsks, asks: [...withAsks.asks.map((a) => (a.said.startsWith('count down') ? { ...a, id: 'count-down-the' } : a)), { id: 'numbers', said: 'numbers that count up', page: 'home', piece: 'count-up' }] };
  const moved = settleAskPieces(home, moving, { styles: [] });
  ok('a move is added to the section\'s motion', (moved.page.sections[1].motion as string[]).includes('count-up') && moved.page.sections[0].kit?.join() === 'Countdown', JSON.stringify(moved.fixes));
  ok('a move the design doesn\'t use is left', settleAskPieces(home, moving, { styles: [], moveAllowed: () => false }).fixes.some((f) => f.piece === 'count-up' && f.did === 'kept'));
  ok('the asks\' moves are allowed in the plan', askMoves(moving).join() === 'count-up');

  const files: Record<string, string> = {
    'menu/prices': 'import { PriceTable } from \'@/kit\';\nexport function Prices() { return <PriceTable items={[]} />; }',
    'visit/map': 'import { Section } from \'@/kit\';\nexport function Map() { return <Section>Find us</Section>; }',
  };
  const plan = [fixed.page, planPageSchema.parse({ key: 'visit', path: '/visit', title: 'Visit', sections: [sec('map', { kind: 'map', asks: ['find-us'], kit: ['MapEmbed'] })] }), planPageSchema.parse({ key: 'home', path: '/', title: 'Home', sections: [sec('opening')] })];
  const report = asksReport(withAsks, plan, { isMove, code: (p, s) => files[`${p}/${s}`] ?? null, uses: (text, name) => !missingKit(text, [name]).length });
  const st = (id: string) => report.find((r) => r.id === id);
  ok('met: the section is written and uses the piece', st('show-our-prices')?.status === 'met' && st('show-our-prices')?.section === 'prices' && st('show-our-prices')?.page === '/menu', JSON.stringify(st('show-our-prices')));
  ok('nearest: written another way, and how', st('find-us')?.status === 'nearest' && /MapEmbed, not MapBlock/.test(st('find-us')?.note ?? ''), JSON.stringify(st('find-us')));
  ok('cannot: with what is offered', st('let-people-pay')?.status === 'cannot' && st('let-people-pay')?.note === 'a form that emails the order', JSON.stringify(report.map((r) => r.id)));
  ok('missing: no section carries it', st('gone')?.status === 'missing' && st('gone')?.page === '/');
  ok('the summary counts each', /1 of 5 met, 1 nearest, 1 a website can’t do, 2 missing/.test(asksSummary(report)), asksSummary(report));

  const long = 'A website for my bakery in Bath with our prices, where to find us and a countdown to the opening day';
  ok('a described site with no asks may not finish', siteFinishGaps(brief, long, { asks: true }).some((g) => g.startsWith('asks:')));
  ok('with its asks it may', !siteFinishGaps(withAsks, long, { asks: true }).some((g) => g.startsWith('asks:')));
  ok('a few words ask for nothing', !siteFinishGaps(brief, 'A site for my bakery', { asks: true }).some((g) => g.startsWith('asks:')));
  ok('off, nothing is asked', !siteFinishGaps(brief, long).some((g) => g.startsWith('asks:')));
  ok('a brief made before asks still reads', siteBriefSchema.parse({ site: { name: 'Old' } }).asks === undefined && siteBriefSchema.parse({ site: { name: 'Old' } }).said === undefined);
  console.log(bad ? `${bad} of ${n} failed` : `all ${n} passed`);
  process.exit(bad ? 1 : 0);
}
