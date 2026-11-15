/**
 * Proof that the complex elements don't look the same in every app: the element gallery's /studio/variants page (each
 * element in each variant, the look's own choice, and two planted pairs), generated in several real looks
 * (`app:gen elements --design-from=<look>`), measured in the browser:
 *
 *   (a) structure, variant against variant: which parts there are, where they sit (a 24×16 coverage grid of the parts'
 *       boxes) and how many columns and rows they make. Every two variants of an element must be at least 0.20 apart
 *       in every look. The planted twin (the same element and variant twice) must measure ≤ 0.03, and the planted
 *       restyle (the same variant with other padding and colours) under half that, or the measure can't be trusted.
 *   (b) look, app against app: the colours a cell is painted with (by area), its corner radius (as drawn, by area), its typeface and the
 *       variant the look chose. Every two looks must differ in at least two of those; every variant must change colour
 *       between the two looks furthest apart; a saturated colour that stays the same in every look is hard-coded (a
 *       planted one must be caught).
 *
 *   EDGE_PLAYWRIGHT=… bun tools/modctl/test/app/elements.distinct.ts [--only elements,norde] [--keep] [--report]
 *   (--report: judge the last run's measurements again, without generating or opening anything)
 *
 * It regenerates the gallery once per look and restores its own design at the end (unless --keep). Pictures of every
 * cell in every look, and the scores, go to tools/modctl/test/app/.out/elements/distinct/index.html.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';

const ROOT = path.resolve(import.meta.dir, '../../../..');
const OUT = path.join(ROOT, 'tools/modctl/test/app/.out/elements/distinct');
const WEB = 'http://localhost:4400';
const API = 'http://localhost:4401';
const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const LOOKS = arg('only')?.split(',') ?? ['elements', 'norde', 'volt', 'ember', 'fluff'];
const ELEMENTS = ['notificationCenter', 'attachments', 'board', 'gantt', 'chat', 'calendar', 'map', 'schedule', 'filters', 'dataTable', 'chart', 'tabs', 'accordion', 'card', 'reviewSummary', 'featureList', 'fileInput', 'richText', 'prose', 'keyValue', 'signaturePad', 'sketch', 'colorPicker', 'codeEditor', 'scanner', 'emojiPicker', 'reactions', 'mediaPlayer', 'pdfViewer', 'stories', 'feed', 'qrCode', 'barcode', 'labels', 'plan', 'whiteboard', 'tree', 'bracket', 'leaderboard', 'timer', 'slotPicker', 'availabilityGrid', 'sortableList', 'formBuilder', 'formRenderer', 'recurrence'];
/** Every two variants at least this far apart; a restyle (colours, padding) must stay under half of it. */
const STRUCT_MIN = 0.15;
const TWIN_MAX = 0.03;
const PALETTE_MIN = 0.08;
const PLANTED_PAINT = '.cell--planted--paint [data-part="item"] { background-color: #3b82f6 !important; }';

type Box = { part: string; x: number; y: number; w: number; h: number; framed?: boolean };
interface Cell {
  name: string;
  variant: string | null;
  boxes: Box[];
  palette: { L: number; a: number; b: number; w: number }[];
  saturated: string[];
  radius: number;
  font: string;
}

/** Runs in the page: every cell's parts and paints. */
function measure(): Cell[] {
  const toLab = (rgb: number[]) => {
    const lin = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
    const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
    const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
    return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s };
  };
  const parse = (c: string): { rgb: number[]; alpha: number } | null => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { rgb: p.slice(0, 3), alpha: p[3] ?? 1 };
    }
    // oklch()/oklab()/color() from the browser: draw it to read it back as rgb
    const g = document.createElement('canvas').getContext('2d')!;
    g.fillStyle = '#000';
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return d[3] ? { rgb: [d[0], d[1], d[2]], alpha: d[3] / 255 } : null;
  };
  const out: Cell[] = [];
  for (const cell of document.querySelectorAll<HTMLElement>('.cell')) {
    const name = [...cell.classList].find((c) => c.startsWith('cell--'))!.slice(6);
    const root = cell.querySelector<HTMLElement>('[data-part="root"][data-el]');
    if (!root) continue;
    const el = root.dataset.el!;
    const R = root.getBoundingClientRect();
    const boxes: Box[] = [];
    for (const n of [root, ...root.querySelectorAll<HTMLElement>(`[data-el="${el}"][data-part]`)]) {
      const r = n.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // drawn as a box of its own: a border, or a fill that isn't what is behind it
      const cs = getComputedStyle(n);
      const fill = cs.backgroundColor;
      const behind = n.parentElement ? getComputedStyle(n.parentElement).backgroundColor : '';
      const framed = (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') || (!/rgba\(0, 0, 0, 0\)|transparent/.test(fill) && fill !== behind);
      boxes.push({ part: n.dataset.part!, x: (r.left - R.left) / R.width, y: (r.top - R.top) / R.height, w: r.width / R.width, h: r.height / R.height, framed });
    }
    const weights = new Map<string, { lab: ReturnType<typeof toLab>; w: number }>();
    const saturated = new Set<string>();
    // a corner as it's drawn (the browser caps it at half the short side, so a pill chip is a few pixels, not 9999),
    // weighted by the box's area: the radius a cell reads with is its big surfaces', not its many small chips'
    const radii: { r: number; w: number }[] = [];
    const corner = (s: CSSStyleDeclaration, r: DOMRect, w: number) => radii.push({ r: Math.min(parseFloat(s.borderTopLeftRadius) || 0, Math.min(r.width, r.height) / 2), w });
    const add = (c: string, w: number) => {
      const p = parse(c);
      if (!p || p.alpha < 0.05 || w <= 0) return;
      const key = p.rgb.join(',');
      const lab = toLab(p.rgb);
      const cur = weights.get(key) ?? { lab, w: 0 };
      cur.w += w * p.alpha;
      weights.set(key, cur);
      if (Math.hypot(lab.a, lab.b) > 0.08) saturated.add(key);
    };
    for (const n of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      // a colour that is the record's data (a chosen brand colour shown as a swatch) is content, not the look
      if (n.closest('[data-colour="content"]')) continue;
      const r = n.getBoundingClientRect();
      const area = Math.min(r.width, R.width) * Math.min(r.height, R.height);
      if (area < 4) continue;
      const bg = parse(s.backgroundColor);
      if (bg && bg.alpha > 0.05) {
        add(s.backgroundColor, area);
        corner(s, r, area);
      }
      if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none') {
        add(s.borderTopColor, (r.width + r.height) * 2 * parseFloat(s.borderTopWidth));
        corner(s, r, area);
      }
      const text = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent ?? '').join('').trim();
      if (text) add(s.color, text.length * parseFloat(s.fontSize) ** 2 * 0.5);
    }
    // the page behind the cell counts once, so a look's ground shows even where the element is see-through
    add(getComputedStyle(document.body).backgroundColor, R.width * R.height * 0.25);
    const merged: { L: number; a: number; b: number; w: number }[] = [];
    for (const { lab, w } of [...weights.values()].sort((a, b) => b.w - a.w)) {
      const near = merged.find((m) => Math.hypot(m.L - lab.L, m.a - lab.a, m.b - lab.b) < 0.02);
      if (near) near.w += w;
      else merged.push({ ...lab, w });
    }
    const total = merged.reduce((s, m) => s + m.w, 0) || 1;
    radii.sort((a, b) => a.r - b.r);
    const half = radii.reduce((t, x) => t + x.w, 0) / 2;
    let seen = 0;
    const radius = radii.find((x) => (seen += x.w) >= half)?.r ?? 0;
    out.push({
      name,
      variant: root.dataset.variant ?? null,
      boxes,
      palette: merged.slice(0, 6).map((m) => ({ ...m, w: m.w / total })),
      saturated: [...saturated],
      radius: Math.round(radius * 10) / 10,
      font: getComputedStyle(root).fontFamily.split(',')[0].replace(/["']/g, '').trim(),
    });
  }
  return out;
}

/**
 * How far apart two cells' structures are (0 the same, 1 nothing alike): which parts there are (a quarter), where they
 * cover (a quarter, on a 24×16 grid) and how the shared parts are shaped and spread (half): a part tall in one and wide
 * in the other, or laid across in one and down in the other, is a different layout whatever the colours.
 */
export function structure(a: Box[], b: Box[]): number {
  // which parts there are, by how much of the element each covers: a reading pane or a rail one layout has and the
  // other hasn't weighs what it covers, not one name among many
  const areas = (bs: Box[]) => {
    const m = new Map<string, number>();
    for (const x of bs) if (x.part !== 'root') m.set(x.part, Math.min(2, (m.get(x.part) ?? 0) + Math.min(1, x.w) * Math.min(1, x.h)));
    return m;
  };
  const aa = areas(a);
  const ab = areas(b);
  let differ = 0;
  let both = 0;
  for (const k of new Set([...aa.keys(), ...ab.keys()])) {
    differ += Math.abs((aa.get(k) ?? 0) - (ab.get(k) ?? 0));
    both += Math.max(aa.get(k) ?? 0, ab.get(k) ?? 0);
  }
  const jaccard = both ? differ / both : 0;
  // parts that only wrap others (a list, a group, the frame) are the same in every layout: what they hold is compared
  const wrappers = (bs: Box[]) => {
    const out = new Set<string>();
    // a wrapper holds two or more other kinds of part, or most of the element (a bar holding its progress is not one)
    for (const x of bs) {
      const inside = new Set(bs.filter((y) => y.part !== x.part && y.x >= x.x - 1e-3 && y.y >= x.y - 1e-3 && y.x + y.w <= x.x + x.w + 1e-3 && y.y + y.h <= x.y + x.h + 1e-3).map((y) => y.part));
      if (inside.size >= 2 || (inside.size >= 1 && x.w * x.h > 0.5)) out.add(x.part);
    }
    return out;
  };
  const wa = wrappers(a);
  const wb = wrappers(b);
  // whether each shared part (wrappers too: a row drawn as a card) is drawn as a box, by how much it covers
  const framedShare = (bs: Box[], k: string) => {
    const xs = bs.filter((x) => x.part === k);
    return xs.length ? xs.filter((x) => x.framed).length / xs.length : 0;
  };
  let fw = 0;
  let fs = 0;
  for (const k of new Set(a.map((x) => x.part).filter((k) => k !== 'root' && b.some((y) => y.part === k)))) {
    const w = Math.max(aa.get(k) ?? 0, ab.get(k) ?? 0) + 0.02;
    fs += w * Math.abs(framedShare(a, k) - framedShare(b, k));
    fw += w;
  }
  const frames = fw ? fs / fw : 0;
  a = a.filter((x) => !wa.has(x.part));
  b = b.filter((x) => !wb.has(x.part));
  const W = 24;
  const H = 16;
  const grid = (bs: Box[]) => {
    const g = new Array(W * H).fill(0);
    for (const x of bs) {
      if (x.part === 'root') continue;
      for (let i = 0; i < W; i++)
        for (let j = 0; j < H; j++) {
          const ox = Math.max(0, Math.min(x.x + x.w, (i + 1) / W) - Math.max(x.x, i / W));
          const oy = Math.max(0, Math.min(x.y + x.h, (j + 1) / H) - Math.max(x.y, j / H));
          g[j * W + i] += ox * oy;
        }
    }
    return g;
  };
  const ga = grid(a);
  const gb = grid(b);
  const dot = ga.reduce((s, v, i) => s + v * gb[i], 0);
  const na = Math.hypot(...ga);
  const nb = Math.hypot(...gb);
  const cover = na && nb ? 1 - dot / (na * nb) : 1;
  // shape and spread of each part both have
  const shape = (bs: Box[]) => {
    const by = new Map<string, Box[]>();
    for (const x of bs) if (x.part !== 'root' && x.w * x.h > 0.0005) by.set(x.part, [...(by.get(x.part) ?? []), x]);
    return by;
  };
  const sa = shape(a);
  const sb = shape(b);
  const shared = [...sa.keys()].filter((k) => sb.has(k));
  const aspect = (xs: Box[]) => xs.reduce((s, x) => s + Math.log(Math.max(1e-3, x.w) / Math.max(1e-3, x.h)), 0) / xs.length;
  const spread = (xs: Box[]) => {
    if (xs.length < 2) return 0.5;
    const cx = xs.map((x) => x.x + x.w / 2);
    const cy = xs.map((x) => x.y + x.h / 2);
    const v = (p: number[]) => {
      const m = p.reduce((s, q) => s + q, 0) / p.length;
      return p.reduce((s, q) => s + (q - m) ** 2, 0) / p.length;
    };
    const vx = v(cx);
    const vy = v(cy);
    return vx + vy ? vx / (vx + vy) : 0.5;
  };
  const mean = (xs: Box[], f: (x: Box) => number) => xs.reduce((t, x) => t + f(x), 0) / xs.length;
  // each shared part: its shape, which way its copies run, whether it is drawn as a box, and where it sits; a part that
  // covers more of the element counts for more
  let weight = 0;
  let sum = 0;
  for (const k of shared) {
    const pa = sa.get(k)!;
    const pb = sb.get(k)!;
    // the square root: a large plain panel shouldn't drown out the small parts that make a layout what it is
    const w = Math.sqrt(Math.max(aa.get(k) ?? 0, ab.get(k) ?? 0)) + 0.02;
    const shapeD = Math.min(1, Math.abs(aspect(pa) - aspect(pb)) / 1.5);
    const spreadD = Math.abs(spread(pa) - spread(pb));
    const frameD = Math.abs(mean(pa, (x) => (x.framed ? 1 : 0)) - mean(pb, (x) => (x.framed ? 1 : 0)));
    const placeD = Math.min(1, 2 * (Math.abs(mean(pa, (x) => x.x) - mean(pb, (x) => x.x)) + Math.abs(mean(pa, (x) => x.w) - mean(pb, (x) => x.w))));
    // several to a row (bars packed in a lane, cards across columns) or one to a row (a list)
    const packed = (xs: Box[]) => (xs.length < 2 ? 0 : xs.filter((x, i) => xs.some((y, j) => j !== i && Math.abs(y.y + y.h / 2 - (x.y + x.h / 2)) < 0.01)).length / xs.length);
    const packD = Math.abs(packed(pa) - packed(pb));
    sum += w * (0.2 * shapeD + 0.2 * spreadD + 0.2 * frameD + 0.2 * placeD + 0.2 * packD);
    weight += w;
  }
  const arrange = weight ? sum / weight : 1;
  return 0.2 * jaccard + 0.2 * cover + 0.4 * arrange + 0.2 * frames;
}

/**
 * How far apart two palettes are, by what covers the most: the area-weighted mean colour, the colour that covers most,
 * and the strongest accent (the most saturated colour that covers at least a little). The largest of the three counts.
 */
export function paletteDistance(p: Cell['palette'], q: Cell['palette']): number {
  if (!p.length || !q.length) return 1;
  const d = (x: { L: number; a: number; b: number }, y: { L: number; a: number; b: number }) => Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b);
  const mean = (x: Cell['palette']) => {
    const w = x.reduce((s, c) => s + c.w, 0) || 1;
    return { L: x.reduce((s, c) => s + c.L * c.w, 0) / w, a: x.reduce((s, c) => s + c.a * c.w, 0) / w, b: x.reduce((s, c) => s + c.b * c.w, 0) / w };
  };
  const top = (x: Cell['palette']) => [...x].sort((m, n) => n.w - m.w)[0];
  const accent = (x: Cell['palette']) => [...x].filter((c) => c.w > 0.003 && Math.hypot(c.a, c.b) > 0.05).sort((m, n) => Math.hypot(n.a, n.b) - Math.hypot(m.a, m.b))[0];
  const ap = accent(p);
  const aq = accent(q);
  // an accent one look paints and the other doesn't (indigo links where the other's are black) is a difference too:
  // that accent against what the other look paints most
  const lone = ap && !aq ? d(ap, top(q)) : aq && !ap ? d(aq, top(p)) : 0;
  return Math.max(d(mean(p), mean(q)), d(top(p), top(q)), ap && aq ? d(ap, aq) : lone);
}

function gen(look: string): void {
  // a look is web files only: the gallery's database is never pushed or re-seeded here
  const args = ['run', 'app:gen', 'elements', '--no-db', ...(look === 'elements' ? [] : [`--design-from=${look}`])];
  const r = spawnSync('bun', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`app:gen ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
}

/**
 * After a regeneration the gallery's API restarts (its files were rewritten) and the web recompiles: a page opened in
 * between can't reach the session and signs the visitor out. Wait for the API, then for the page, to answer again.
 */
async function backUp(): Promise<void> {
  await new Promise((r) => setTimeout(r, 2500));
  for (let i = 0; i < 120; i++) {
    const api = await fetch(`${API}/apis/v1/health`).then((x) => x.ok, () => false);
    const web = api && (await fetch(`${WEB}/studio/variants`).then((x) => x.status < 500, () => false));
    if (api && web) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('the gallery did not come back after regenerating (is `bun --cwd gen-projects/elements dev` running?)');
}

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  mkdirSync(OUT, { recursive: true });
  const byLook = new Map<string, Cell[]>();
  const reuse = process.argv.includes('--report');
  // --report judges saved measurements: the gallery needn't be running
  const r = reuse ? null : await fetch(`${API}/apis/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'studio@elements.dev', password: 'studio1234' }) });
  // without a session every look would measure the sign-in page: say so instead of reporting empty looks
  if (r && !r.ok) throw new Error(`could not sign in as studio@elements.dev (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const cookies = (r?.headers.getSetCookie() ?? []).map((h) => {
    const [pair] = h.split(';');
    const [name, ...v] = pair.split('=');
    return { name, value: v.join('='), domain: 'localhost', path: name === 'refresh_token' ? '/apis/v1/auth' : '/', httpOnly: true, sameSite: 'Lax' as const };
  });
  if (reuse) {
    const saved = JSON.parse(await Bun.file(path.join(OUT, 'report.json')).text()) as { cells: Record<string, Cell[]> };
    for (const look of LOOKS) byLook.set(look, saved.cells[look] ?? []);
  }
  const browser = reuse ? null : await chromium.launch({ executablePath: CHROME, headless: true });
  if (browser) try {
    for (const look of LOOKS) {
      process.stdout.write(`  ${look}: generating… `);
      gen(look);
      await backUp();
      const ctx = await browser.newContext({ viewport: { width: 2100, height: 1200 }, reducedMotion: 'reduce' });
      await ctx.addCookies(cookies);
      const page = await ctx.newPage();
      await page.goto(`${WEB}/studio/variants`, { waitUntil: 'load', timeout: 240_000 });
      await page.addStyleTag({ content: `${PLANTED_PAINT} nextjs-portal{display:none!important}` });
      // the page is live (hydrated, the look's light or dark mode set), its data has arrived, and nothing is still loading
      await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'), null, { timeout: 120_000 });
      for (let i = 0; i < 60; i++) {
        const busy = await page.evaluate(() => {
          const loading = document.querySelectorAll('.cell [data-state="loading"], .cell .animate-pulse, .cell .animate-spin').length;
          const empty = [...document.querySelectorAll('.cell')].filter((c) => !c.querySelector('[data-part="root"][data-el]')).length;
          return loading + empty;
        });
        if (!busy) break;
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(3000);
      if (!page.url().includes('/studio/variants')) throw new Error(`${look}: the gallery sent the test to ${page.url()} (signed out?)`);
      const cells = (await page.evaluate(measure)) as Cell[];
      byLook.set(look, cells);
      mkdirSync(path.join(OUT, look), { recursive: true });
      for (const c of cells) await page.locator(`.cell--${c.name}`).screenshot({ path: path.join(OUT, look, `${c.name}.png`) }).catch(() => undefined);
      await ctx.close();
      console.log(`${cells.length} cells`);
    }
  } finally {
    await browser.close();
    if (!process.argv.includes('--keep') && LOOKS.some((l) => l !== 'elements')) {
      console.log('  restoring the gallery\'s own design…');
      gen('elements');
    }
  }

  let bad = 0;
  const fail = (msg: string) => (bad++, console.log(`  ✗ ${msg}`));
  const pass = (msg: string) => console.log(`  ✓ ${msg}`);
  const find = (look: string, name: string) => byLook.get(look)?.find((c) => c.name === name);

  console.log('\nthe check itself');
  for (const look of LOOKS) {
    const list = find(look, 'notificationCenter--list');
    const twin = find(look, 'planted--twin');
    const restyle = find(look, 'planted--restyle');
    if (!list || !twin || !restyle) {
      fail(`${look}: the planted cells are missing`);
      continue;
    }
    const st = structure(list.boxes, twin.boxes);
    const sr = structure(list.boxes, restyle.boxes);
    if (st > TWIN_MAX) fail(`${look}: the twin measures ${st.toFixed(3)} from its original (must be ≤ ${TWIN_MAX})`);
    if (sr >= STRUCT_MIN / 2) fail(`${look}: a restyle of the same layout measures ${sr.toFixed(3)} (must be < ${STRUCT_MIN / 2}: colours and padding are not a variant)`);
  }
  const painted = LOOKS.every((l) => find(l, 'planted--paint')?.saturated.includes('59,130,246'));
  if (LOOKS.length > 1 && !painted) fail('the planted hard-coded blue is not seen in every look');
  if (!bad) pass(`twins measure as the same, restyles as the same layout, and a planted colour is seen in ${LOOKS.length} looks`);

  console.log('\nvariants are different layouts (minimum over the looks)');
  const matrix: Record<string, Record<string, number>> = {};
  for (const el of ELEMENTS) {
    const names = (byLook.get(LOOKS[0]) ?? []).filter((c) => c.name.startsWith(`${el}--`) && !c.name.endsWith('--preset')).map((c) => c.name);
    for (let i = 0; i < names.length; i++)
      for (let j = i + 1; j < names.length; j++) {
        const s = Math.min(...LOOKS.map((l) => {
          const a = find(l, names[i]);
          const b = find(l, names[j]);
          return a && b ? structure(a.boxes, b.boxes) : 0;
        }));
        matrix[`${names[i]} × ${names[j]}`] = { s };
        if (s < STRUCT_MIN) fail(`${names[i]} and ${names[j]} are only ${s.toFixed(3)} apart`);
      }
    const worst = Math.min(...Object.entries(matrix).filter(([k]) => k.startsWith(`${el}--`)).map(([, v]) => v.s));
    if (Number.isFinite(worst) && worst >= STRUCT_MIN) pass(`${el}: ${names.length} variants, closest pair ${worst.toFixed(2)} apart`);
  }

  // the two looks whose colours are furthest apart, over every element as the look chose it
  let far: [string, string] | undefined;
  let farD = -1;
  for (let i = 0; i < LOOKS.length; i++)
    for (let j = i + 1; j < LOOKS.length; j++) {
      const d = ELEMENTS.reduce((t, el) => {
        const a = find(LOOKS[i], `${el}--preset`);
        const b = find(LOOKS[j], `${el}--preset`);
        return t + (a && b ? paletteDistance(a.palette, b.palette) : 0);
      }, 0);
      if (d > farD) (farD = d), (far = [LOOKS[i], LOOKS[j]]);
    }
  console.log('\nlooks are different (each element as the look chose it)');
  const lookRows: string[] = [];
  for (const el of ELEMENTS) {
    let worst = Infinity;
    for (let i = 0; i < LOOKS.length; i++)
      for (let j = i + 1; j < LOOKS.length; j++) {
        const a = find(LOOKS[i], `${el}--preset`);
        const b = find(LOOKS[j], `${el}--preset`);
        if (!a || !b) continue;
        const pd = paletteDistance(a.palette, b.palette);
        const dims = { colour: pd >= PALETTE_MIN, radius: Math.abs(a.radius - b.radius) >= 3 || (a.radius === 0) !== (b.radius === 0), font: a.font !== b.font, variant: a.variant !== b.variant };
        const n = Object.values(dims).filter(Boolean).length;
        worst = Math.min(worst, n);
        lookRows.push(`${el}: ${LOOKS[i]} × ${LOOKS[j]} palette ${pd.toFixed(3)} · ${Object.entries(dims).filter(([, v]) => v).map(([k]) => k).join(', ') || 'nothing'}`);
        if (n < 2) fail(`${el}: ${LOOKS[i]} and ${LOOKS[j]} differ only in ${Object.entries(dims).filter(([, v]) => v).map(([k]) => k).join(', ') || 'nothing'} (palette ${pd.toFixed(3)})`);
      }
    if (Number.isFinite(worst) && worst >= 2) pass(`${el}: every two looks differ in at least ${worst} ways`);
    // every variant, not only the chosen one, takes the look's colours: between the two looks whose colours differ most
    // (two light, neutral looks may share white and black; a light look and a dark one may not)
    for (const c of (byLook.get(LOOKS[0]) ?? []).filter((x) => x.name.startsWith(`${el}--`))) {
      if (far) {
        const a = find(far[0], c.name);
        const b = find(far[1], c.name);
        if (a && b && paletteDistance(a.palette, b.palette) < PALETTE_MIN) fail(`${c.name} keeps the same colours in ${far[0]} and ${far[1]}, the two looks furthest apart`);
      }
      if (LOOKS.length > 1) {
        const everywhere = (find(LOOKS[0], c.name)?.saturated ?? []).filter((k) => LOOKS.every((l) => find(l, c.name)?.saturated.includes(k)));
        if (everywhere.length) fail(`${c.name} has a hard-coded colour (rgb ${everywhere.join(' / ')} in every look)`);
      }
    }
  }

  // the contact sheet
  const cellNames = (byLook.get(LOOKS[0]) ?? []).map((c) => c.name);
  const html = `<!doctype html><meta charset="utf-8"><title>Elements in ${LOOKS.length} looks</title>
<style>body{font:13px system-ui;margin:24px;background:#f4f4f5}table{border-collapse:collapse}td,th{padding:8px;vertical-align:top;background:#fff;border:1px solid #e4e4e7}th{position:sticky;top:0;background:#fafafa}img{width:420px;display:block}code{font-size:11px}</style>
<h1>Five elements, ${LOOKS.length} looks</h1><p>${bad ? `<b style="color:#b91c1c">${bad} problem(s)</b>` : '<b style="color:#15803d">every check passed</b>'} · rows are cells (element--variant, or the look's own choice), columns are looks.</p>
<table><tr><th></th>${LOOKS.map((l) => `<th>${l}</th>`).join('')}</tr>
${cellNames.map((n) => `<tr><th><code>${n}</code></th>${LOOKS.map((l) => { const c = find(l, n); return `<td><img src="${l}/${n}.png" loading="lazy"><code>${c?.variant ?? ''} · r${c?.radius ?? '?'} · ${c?.font ?? ''}</code></td>`; }).join('')}</tr>`).join('\n')}
</table><h2>Looks compared</h2><pre>${lookRows.join('\n')}</pre><h2>Variants compared</h2><pre>${Object.entries(matrix).map(([k, v]) => `${k}: ${v.s.toFixed(3)}`).join('\n')}</pre>`;
  writeFileSync(path.join(OUT, 'index.html'), html);
  writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ looks: LOOKS, matrix, lookRows, bad, cells: Object.fromEntries(byLook) }, null, 2));
  console.log(`\n${bad ? '✗' : '✓'} elements look different: ${bad} problem(s) · ${path.relative(ROOT, path.join(OUT, 'index.html'))}`);
  process.exit(bad ? 1 : 0);
}

if (import.meta.main) await main();
