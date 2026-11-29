/**
 * Would a person think two of Studio's products are the same thing? A blind judge, for websites and apps alike.
 *
 * A product is a bundle: a folder of screenshots named by screen kind plus a meta.json ({ id, kind: 'site'|'app', set,
 * trade }). `bundle` makes them from the folders site-e2e.ts / studio-e2e.ts / crawl.ts already write; `judge` compares
 * products pair by pair, screen kind by screen kind, and once more on a whole contact sheet (in colour, and blurred grey
 * so only the arrangement shows). Each comparison is asked several times with A and B swapped, and the median kept.
 *
 *   bun studio/builder/src/similarity-judge.ts bundle --kind=site|app --from=<shots dir> --to=<bundles dir> --set=<name>
 *     [--trades=case:trade,…]
 *   bun studio/builder/src/similarity-judge.ts judge --bundles=<dir>[,<dir>…] --out=<dir> [--pairs=a|b,…|--within=set|--across=setA:setB]
 *     [--screens=overall,structure,first-screen,…] [--votes=3] [--jobs=6] [--calib=<file>]
 *
 * --calib: a JSON list of { a, b, expect: 'same'|'maker'|'unrelated' } pairs (bundles too) judged blind among the rest; the
 * report says how often the judge got them right, so its verdicts on real pairs can be weighed.
 *
 * Verdicts (0–3): 3 the same product with new colours and words; 2 clearly the same maker or template; 1 loosely related
 * (shares conventions or a similar style); 0 unrelated. Needs STUDIO_MODEL_PLAN (run with studio/api/.env loaded).
 */
process.env.STUDIO_EVENTS = 'off';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import sharp from 'sharp';
import { z } from 'zod';
import { def, reply, run, setMaxCost, spent, type Agent } from './agent.ts';
import { model } from './models.ts';

const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const readJson = <T>(f: string): T | null => { try { return JSON.parse(readFileSync(f, 'utf8')) as T; } catch { return null; } };

export type Meta = { id: string; kind: 'site' | 'app'; set: string; trade?: string; slug?: string; source?: string };
type Bundle = Meta & { dir: string; screens: Map<string, string> };

/* ---------- bundles ---------- */

/** A website page's screen kind from its plan key. */
export function sitePageKind(key: string): string {
  const k = key.toLowerCase();
  if (/^(about|story|ourstory|us|practice|people|team|studio|founder|history|whoweare)/.test(k)) return 'about';
  if (/(contact|visit|find|location|book|booking|reserve|enquir|appointment|consult)/.test(k)) return 'contact';
  if (/(menu|service|treatment|project|work|portfolio|cake|room|class|programme|program|area|offer|product|shop|price|pricing|course|event|gallery|collection|listing|stay|watch|wine|dish)/.test(k)) return 'offer';
  return 'inner';
}

/** An app page's screen kind from its page id (and the account it was taken as, when the file name says). */
export function appPageKind(id: string): string | null {
  const k = id.toLowerCase();
  if (/(sign-?in|login|log-in)/.test(k)) return 'sign-in';
  if (/(sign-?up|register|join)/.test(k)) return 'sign-up';
  if (/(settings|notifications|profile|account|verify|two-factor|reset|forgot)/.test(k)) return null;
  if (/(-new|new-|create|add-)/.test(k)) return 'form';
  if (/(-edit|edit-)/.test(k)) return null;
  if (/(-detail|-view|\[|record|-id$)/.test(k)) return 'record';
  if (/^(home|dashboard|overview|today|landing|welcome|index|start|staff|admin|owner|customer|member|client|my-?|portal)/.test(k)) return 'home';
  if (/s$/.test(k)) return 'list';
  return 'other';
}

async function cropTop(src: string, dst: string, height: number) {
  const m = await sharp(src).metadata();
  const h = Math.min(m.height ?? height, height);
  await sharp(src).extract({ left: 0, top: 0, width: m.width ?? 1280, height: h }).png().toFile(dst);
}
async function cropBottom(src: string, dst: string, height: number) {
  const m = await sharp(src).metadata();
  const H = m.height ?? height;
  const h = Math.min(H, height);
  await sharp(src).extract({ left: 0, top: H - h, width: m.width ?? 1280, height: h }).png().toFile(dst);
}

async function bundle() {
  const kind = flag('kind') as 'site' | 'app';
  const from = path.resolve(flag('from')!);
  const to = path.resolve(flag('to')!);
  const set = flag('set') ?? 'set';
  const trades = new Map((flag('trades') ?? '').split(',').filter(Boolean).map((p) => p.split(':') as [string, string]));
  const only = flag('only')?.split(',');
  for (const id of readdirSync(from)) {
    if (only && !only.includes(id)) continue;
    const src = path.join(from, id);
    let files: string[];
    try { files = readdirSync(src).filter((f) => f.endsWith('.png')); } catch { continue; }
    if (!files.length) { console.log(`${id}: no pictures, left out`); continue; }
    const dir = path.join(to, id);
    mkdirSync(dir, { recursive: true });
    const got: string[] = [];
    const put = async (name: string, file: string, how: 'copy' | 'top' = 'copy') => {
      if (got.includes(name)) return;
      const dst = path.join(dir, `${name}.png`);
      if (how === 'top') await cropTop(file, dst, 1800); else copyFileSync(file, dst);
      got.push(name);
    };
    if (kind === 'site') {
      const f = (n: string) => (files.includes(n) ? path.join(src, n) : null);
      if (f('home-fold.png')) await put('first-screen', f('home-fold.png')!);
      if (f('home-desktop.png')) {
        await put('home', f('home-desktop.png')!);
        await cropBottom(f('home-desktop.png')!, path.join(dir, 'footer.png'), 700); got.push('footer');
      }
      if (f('home-phone.png')) await put('phone-home', f('home-phone.png')!);
      const inner = files.filter((x) => x.endsWith('-desktop.png') && x !== 'home-desktop.png').map((x) => x.replace('-desktop.png', ''));
      for (const key of inner) await put(sitePageKind(key), path.join(src, `${key}-desktop.png`), 'top');
      const firstInner = inner[0];
      if (firstInner) await put('inner-any', path.join(src, `${firstInner}-desktop.png`), 'top');
      const phoneInner = files.find((x) => x.endsWith('-phone.png') && x !== 'home-phone.png');
      if (phoneInner) await put('phone-inner', path.join(src, phoneInner), 'top');
    } else {
      // app shots: <page>-desktop.png / <page>-phone.png (studio-e2e), or <who>__<page>.png (crawl --shots)
      const desk = files.filter((x) => !x.endsWith('-phone.png'));
      for (const x of desk) {
        const page = x.replace(/-desktop\.png$|\.png$/, '').replace(/^[^_]+__/, '');
        const k = appPageKind(page);
        if (k && k !== 'other') await put(k, path.join(src, x), 'top');
      }
      for (const x of desk) if (got.length < 6) await put('any-1', path.join(src, x), 'top');
      const phones = files.filter((x) => x.endsWith('-phone.png'));
      const ph = phones.find((x) => /home|dashboard|customer|member|client/.test(x)) ?? phones[0];
      if (ph) await put('phone-1', path.join(src, ph), 'top');
    }
    const meta: Meta = { id: `${set}:${id}`, kind, set, trade: trades.get(id), source: src };
    writeFileSync(path.join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
    console.log(`${id}: ${got.join(', ')}`);
  }
}

function loadBundles(dirs: string[]): Bundle[] {
  const out: Bundle[] = [];
  for (const root of dirs) for (const d of readdirSync(root)) {
    const dir = path.join(root, d);
    const meta = readJson<Meta>(path.join(dir, 'meta.json'));
    if (!meta) continue;
    const screens = new Map(readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => [f.replace(/\.png$/, ''), path.join(dir, f)]));
    out.push({ ...meta, dir, screens });
  }
  return out;
}

/* ---------- pictures for the model ---------- */

const jpeg = async (img: sharp.Sharp) => ({ mediaType: 'image/jpeg' as const, data: (await img.jpeg({ quality: 70 }).toBuffer()).toString('base64') });

/** One screen, its first ~2 screens' height, at a size the model reads. */
async function screenImage(file: string, blur = false) {
  const m = await sharp(file).metadata();
  const w = m.width ?? 1280;
  const h = Math.min(m.height ?? 1600, Math.round(w * 1.3));
  let img = sharp(file).extract({ left: 0, top: 0, width: w, height: h }).resize({ width: w < 500 ? 390 : 860 });
  if (blur) img = img.greyscale().blur(6);
  return jpeg(img);
}

const SHEET_ORDER = ['first-screen', 'home', 'offer', 'about', 'contact', 'inner', 'inner-any', 'phone-home', 'sign-in', 'list', 'form', 'record', 'any-1', 'phone-1'];

/** A product's contact sheet: up to six of its screens' tops in a 3×2 grid. */
async function sheet(b: Bundle, blur = false) {
  const picks = SHEET_ORDER.filter((k) => b.screens.has(k)).filter((k) => !(k === 'home' && b.screens.has('first-screen')) && !(k === 'inner-any' && ['offer', 'about', 'contact', 'inner'].some((x) => b.screens.has(x)))).slice(0, 6);
  const W = 420;
  const H = 520;
  const tiles = await Promise.all(picks.map(async (k) => {
    const f = b.screens.get(k)!;
    const m = await sharp(f).metadata();
    const w = m.width ?? 1280;
    const h = Math.min(m.height ?? 1600, Math.round((w * H) / W));
    let t = sharp(f).extract({ left: 0, top: 0, width: w, height: h }).resize({ width: W, height: H, fit: 'contain', position: 'top', background: '#ffffff' });
    if (blur) t = t.greyscale().blur(5);
    return t.png().toBuffer();
  }));
  const canvas = sharp({ create: { width: W * 3 + 20, height: H * 2 + 10, channels: 3, background: '#9a9a9a' } });
  return jpeg(sharp(await canvas.composite(tiles.map((input, i) => ({ input, left: (i % 3) * (W + 10), top: Math.floor(i / 3) * (H + 10) }))).png().toBuffer()));
}

/* ---------- the judge ---------- */

export const VERDICTS = ['unrelated', 'loosely related', 'same maker', 'same product reskinned'] as const;
type Vote = { verdict: (typeof VERDICTS)[number]; level: number; evidence: { where: string; trait: string }[]; notice: string };

const SYSTEM = `You help business owners judge the software and websites they buy. You see two products, A and B, made for two DIFFERENT businesses (their trades may differ). Imagine you own business A and come across B. Decide which is true:
- "same product reskinned": B is obviously the same product as A with other colours, words and photos.
- "same maker": not identical, but you would be fairly sure the same maker or template made both: distinctive choices repeat.
- "loosely related": a similar general style or the same common conventions, but you would not suspect the same maker.
- "unrelated": nothing beyond what any product of this kind has.
Common conventions are NOT evidence by themselves: a menu across the top, a big heading with a button, a sign-in form with email and password, a table with column headings, cards in a grid, a footer with links, a calendar. Only distinctive shared choices count: the same arrangement of blocks in the same order and proportions, the same component shapes and details, the same headline or label pattern, the same decorations, the same rhythm of light and dark bands. Ignore the businesses' names, the subjects of photos and brand words.
Decide first, then give at most 5 pieces of evidence (where on screen, which shared trait), then say in one short sentence what an ordinary owner would notice. Call the verdict tool once.`;

const BLURRED = ' The pictures are blurred and grey on purpose: judge only how the masses are arranged (layout, proportions, rhythm), not colour or words.';

async function ask(images: { mediaType: 'image/jpeg'; data: string }[], what: string, blur: boolean, id: string): Promise<Vote | null> {
  let got: Vote | null = null;
  const t = tool('verdict', 'Record your judgement (call once).', {
    verdict: z.enum(VERDICTS),
    evidence: z.array(z.object({ where: z.string(), trait: z.string() })).max(5),
    notice: z.string().describe('what an ordinary owner would notice, one short sentence'),
  }, async (r) => { got = { ...(r as Omit<Vote, 'level'>), level: VERDICTS.indexOf((r as Vote).verdict) }; return reply('ok'); });
  const agent: Agent = {
    name: 'similarity-judge',
    model: model('PLAN'),
    system: SYSTEM + (blur ? BLURRED : ''),
    tools: [def(t)],
    maxTurns: 3,
    effort: 'low',
    endAfter: (n) => n === 'verdict',
    images,
  };
  for (let attempt = 0; attempt < 2 && !got; attempt++) {
    try { await run(agent, `${what} The first picture is product A, the second product B. Judge them with the verdict tool now.`, id); } catch (e) { console.log(`judge call failed: ${(e as Error).message.slice(0, 200)}`); }
  }
  return got;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

type Comparison = { a: string; b: string; screen: string; votes: (Vote & { swapped: boolean })[]; median: number | null; split: boolean };

async function compareScreen(a: Bundle, b: Bundle, screen: string, votes: number): Promise<Comparison> {
  const blur = screen === 'structure';
  const what = screen === 'overall' || screen === 'structure' ? 'Each picture is a contact sheet of one product: several of its screens side by side.' : `Both pictures show the same kind of screen (${screen}).`;
  const pics = async (x: Bundle) => (screen === 'overall' || screen === 'structure' ? sheet(x, blur) : screenImage(x.screens.get(screen)!));
  const [pa, pb] = await Promise.all([pics(a), pics(b)]);
  const run1 = async (i: number) => {
    const swapped = i % 2 === 1;
    const v = await ask(swapped ? [pb, pa] : [pa, pb], what, blur, `sim-${a.id}-${b.id}-${screen}-${i}`.replace(/[^a-z0-9-]/gi, '_'));
    return v ? { ...v, swapped } : null;
  };
  let got = (await Promise.all(Array.from({ length: votes }, (_, i) => run1(i)))).filter(Boolean) as Comparison['votes'];
  let levels = got.map((v) => v.level);
  let split = levels.length > 1 && Math.max(...levels) - Math.min(...levels) >= 2;
  if (split) { // a split vote: two more
    got = [...got, ...((await Promise.all([run1(votes), run1(votes + 1)])).filter(Boolean) as Comparison['votes'])];
    levels = got.map((v) => v.level);
    split = Math.max(...levels) - Math.min(...levels) >= 2;
  }
  return { a: a.id, b: b.id, screen, votes: got, median: median(levels), split };
}

async function pool<T>(items: (() => Promise<T>)[], jobs: number): Promise<T[]> {
  const out: T[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await items[i](); }
  }));
  return out;
}

async function judgeMain() {
  setMaxCost(Number(flag('max-cost') ?? 150));
  const bundles = loadBundles(flag('bundles')!.split(',').map((d) => path.resolve(d)));
  const out = path.resolve(flag('out')!);
  mkdirSync(out, { recursive: true });
  const votes = Number(flag('votes') ?? 3);
  const jobs = Number(flag('jobs') ?? 6);
  const wanted = flag('screens')?.split(',');
  const byId = new Map(bundles.map((b) => [b.id, b]));
  const calib = flag('calib') ? (readJson<{ a: string; b: string; expect: string }[]>(path.resolve(flag('calib')!)) ?? []) : [];

  let pairs: [Bundle, Bundle][] = [];
  if (flag('pairs')) pairs = flag('pairs')!.split(',').map((p) => p.split('|')).map(([x, y]) => [byId.get(x)!, byId.get(y)!]).filter(([x, y]) => x && y) as [Bundle, Bundle][];
  else if (flag('within')) {
    const sets = flag('within')!.split(',');
    const list = bundles.filter((b) => sets.includes(b.set));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i].kind === list[j].kind) pairs.push([list[i], list[j]]);
  } else if (flag('across')) {
    const [s1, s2] = flag('across')!.split(':');
    for (const x of bundles.filter((b) => b.set === s1)) for (const y of bundles.filter((b) => b.set === s2)) if (x.kind === y.kind) pairs.push([x, y]);
  }
  for (const c of calib) { const x = byId.get(c.a); const y = byId.get(c.b); if (x && y) pairs.push([x, y]); else console.log(`calibration pair ${c.a} × ${c.b}: bundle missing`); }

  // a resumable run: comparisons already in judge.jsonl are kept
  const logFile = path.join(out, 'judge.jsonl');
  const done = new Map<string, Comparison>();
  if (existsSync(logFile)) for (const l of readFileSync(logFile, 'utf8').split('\n')) { try { const c = JSON.parse(l) as Comparison; if (c.median !== null) done.set(`${c.a}|${c.b}|${c.screen}`, c); } catch { /* blank */ } }

  const tasks: (() => Promise<Comparison>)[] = [];
  for (const [a, b] of pairs) {
    const shared = [...a.screens.keys()].filter((k) => b.screens.has(k));
    const screens = ['overall', 'structure', ...shared].filter((s) => !wanted || wanted.includes(s));
    for (const s of screens) {
      const key = `${a.id}|${b.id}|${s}`;
      if (done.has(key)) continue;
      tasks.push(async () => {
        const c = await compareScreen(a, b, s, votes);
        if (c.median !== null) { writeFileSync(logFile, `${JSON.stringify(c)}\n`, { flag: 'a' }); done.set(key, c); }
        console.log(`${a.id} × ${b.id} [${s}]: ${c.median === null ? 'no answer' : VERDICTS[c.median]}${c.split ? ' (split)' : ''}  · spent $${spent().toFixed(2)}`);
        return c;
      });
    }
  }
  console.log(`${pairs.length} pairs, ${tasks.length} comparisons to make (${done.size} already made)`);
  await pool(tasks, jobs);

  // the summary: per pair, every screen's median; calibration hits
  const all = [...done.values()];
  const rows = pairs.map(([a, b]) => {
    const mine = all.filter((c) => c.a === a.id && c.b === b.id);
    const by = Object.fromEntries(mine.map((c) => [c.screen, c.median]));
    const screens = mine.filter((c) => c.screen !== 'overall' && c.screen !== 'structure' && c.median !== null).map((c) => c.median!);
    const cal = calib.find((c) => c.a === a.id && c.b === b.id);
    return { a: a.id, b: b.id, kind: a.kind, sets: `${a.set}/${b.set}`, sameTrade: !!a.trade && a.trade === b.trade, overall: by.overall ?? null, structure: by.structure ?? null, screensMax: screens.length ? Math.max(...screens) : null, screensMean: screens.length ? screens.reduce((s, x) => s + x, 0) / screens.length : null, by, expect: cal?.expect ?? null, split: mine.some((c) => c.split) };
  });
  const calRows = rows.filter((r) => r.expect);
  const hit = (r: (typeof rows)[number]) => {
    const v = r.overall ?? -1;
    return r.expect === 'same' ? v === 3 : r.expect === 'maker' ? v >= 2 : v <= 1;
  };
  const calibration = ['same', 'maker', 'unrelated'].map((e) => { const rs = calRows.filter((r) => r.expect === e); return { expect: e, n: rs.length, right: rs.filter(hit).length, wrong: rs.filter((r) => !hit(r)).map((r) => `${r.a} × ${r.b}: ${r.overall === null ? '–' : VERDICTS[r.overall]}`) }; });
  writeFileSync(path.join(out, 'judge-summary.json'), `${JSON.stringify({ rows, calibration, spent: spent() }, null, 2)}\n`);

  const name = (v: number | null | undefined) => (v === null || v === undefined ? '–' : ['0 unrelated', '1 loose', '2 SAME MAKER', '3 RESKIN'][v]);
  const md = [
    `# Blind similarity judge`, '',
    `${rows.length} pairs · ${votes} votes each (A/B swapped), 2 more when split · model ${model('PLAN')} · spent $${spent().toFixed(2)}`, '',
    ...(calRows.length ? ['## Calibration', '', '| expected | right | wrong |', '|---|---|---|', ...calibration.filter((c) => c.n).map((c) => `| ${c.expect} | ${c.right}/${c.n} | ${c.wrong.join('; ') || '–'} |`), ''] : []),
    '## Pairs (most alike first)', '',
    '| A | B | same trade | overall | structure | worst screen | screens |', '|---|---|---|---|---|---|---|',
    ...rows.filter((r) => !r.expect).sort((x, y) => (y.overall ?? 0) + (y.screensMax ?? 0) - ((x.overall ?? 0) + (x.screensMax ?? 0))).map((r) => `| ${r.a} | ${r.b} | ${r.sameTrade ? 'yes' : ''} | ${name(r.overall)} | ${name(r.structure)} | ${name(r.screensMax)} | ${Object.entries(r.by).filter(([k]) => k !== 'overall' && k !== 'structure').map(([k, v]) => `${k} ${v ?? '–'}`).join(', ')} |`),
  ].join('\n');
  writeFileSync(path.join(out, 'judge.md'), `${md}\n`);
  console.log(`wrote ${path.join(out, 'judge.md')}`);
}

const cmd = process.argv[2];
if (cmd === 'bundle') await bundle();
else if (cmd === 'judge') await judgeMain();
else console.log('usage: similarity-judge.ts bundle|judge … (see the header)');
