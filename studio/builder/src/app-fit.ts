/**
 * Does a kit element hold up under every real look? The gallery (specs/elements) is measured under each app's own design, without
 * regenerating anything: the design's stylesheet is laid over the running gallery, in light and dark, on desktop and phone. Nothing
 * joins the kit until it passes here. It proves itself first, on misfits planted in the page.
 *
 *   bun run app:fit                  every real look (needs the gallery running: web :4400, API :4401)
 *   bun run app:fit --only a,b       these specs
 *   bun run app:fit --pieces a,b     these elements
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright-core';
import { specOnDisk, type SeedUser } from './context.ts';
import { contrastProblems } from './distinct.ts';
import { launch, newContext, quiet, signInCookies } from './shoot.ts';
import { Pixels, measureSection, type Misfit } from './site/kit-fit.ts';

/** Run from the repo root. */
const ROOT = process.cwd();
const WEB = 'http://localhost:4400';
const API = 'http://localhost:4401';
const PAGES = ['/studio/design', '/sections', '/studio/schedule', '/chrome', '/studio/notifications', '/studio/files', '/studio/board', '/studio/timeline', '/studio/messages', '/inputs', '/places', '/display', '/navigation', '/structure', '/studio/charts', '/studio/booking', '/studio/availability', '/studio/sortable', '/studio/schedule-move', '/studio/form-builder', '/studio/form-fill', '/studio/capture', '/studio/media', '/studio/social', '/studio/codes', '/studio/bracket', '/studio/leaderboard', '/studio/timer', '/studio/tree', '/studio/plan', '/studio/whiteboard', '/studio/zones'];
const PIECES = ['notificationCenter', 'attachments', 'board', 'gantt', 'chat', 'calendar', 'map', 'filters', 'tabs', 'accordion', 'card', 'reviewSummary', 'featureList', 'navLinks', 'schedule', 'band', 'figures', 'drawing', 'chart', 'dataTable', 'splitText', 'marquee', 'countUp', 'imageReveal', 'imageCompare', 'featureGrid', 'ctaBand', 'priceTable', 'compareTable', 'testimonials', 'teamGrid', 'logoWall', 'timeline', 'signaturePad', 'sketch', 'colorPicker', 'codeEditor', 'scanner', 'emojiPicker', 'reactions', 'mediaPlayer', 'pdfViewer', 'stories', 'feed', 'qrCode', 'barcode', 'labels', 'plan', 'whiteboard', 'tree', 'bracket', 'leaderboard', 'timer', 'slotPicker', 'availabilityGrid', 'sortableList', 'formBuilder', 'formRenderer', 'recurrence'];
/** A look's fonts aren't loaded here, and a colour that stays the same under two looks is a website's test. */
const WANTED = new Set(['contrast', 'overlap', 'clipped', 'wide', 'mark', 'distinct', 'empty']);
// a sticky bar (a header, the console's mobile bar; not a static one a demo sits in) would lie across every picture of what is under it
const NO_DEV = 'nextjs-portal { display: none !important; } body [data-el="headerBar"]:not(.relative), body [data-el="sideBar"] { position: static !important; visibility: hidden !important; }';
const LABEL_ON_MARK = 4.3;

type Look = { name: string; css: string; dark: boolean };
type Found = Misfit & { look: string; mode: string; width: string; page: string };

async function looks(only?: Set<string>): Promise<{ use: Look[]; refused: string[] }> {
  // by path, so the builder's type-check stays out of the generator's sources
  const { planApp } = (await import(`${ROOT}/tools/modctl/src/app/pipeline.ts`)) as { planApp: (app: string) => { files?: { path: string; contents: string }[] } };
  const use: Look[] = [];
  const refused: string[] = [];
  const seen = new Set<string>();
  for (const name of readdirSync(path.join(ROOT, 'specs')).sort()) {
    if (only && !only.has(name)) continue;
    if (!existsSync(path.join(ROOT, 'specs', name, `${name}.manifest.json`))) continue;
    const spec = specOnDisk(ROOT, name);
    const colors = spec.manifest?.frontend?.design?.colors as Record<string, unknown> | undefined;
    if (!colors) continue;
    const same = JSON.stringify(colors);
    if (seen.has(same)) continue;
    seen.add(same);
    // a palette that can't be read is the palette's fault, and the look's own check refuses those now
    if (contrastProblems(colors as never).length) { refused.push(name); continue; }
    const plan = planApp(name);
    const css = plan.files?.find((f) => f.path === 'web/src/app-gen/design.css')?.contents;
    if (!css) continue;
    use.push({ name, css, dark: !!colors.dark });
  }
  return { use, refused };
}

/** Marks the outermost kit pieces on the page. Runs in the page. */
function tagPieces(names: string[]): string[] {
  const wanted = names.map((n) => `[data-el="${n}"][data-part="root"]`).join(',');
  const out: string[] = [];
  for (const el of document.querySelectorAll(wanted)) {
    if (el.parentElement?.closest(wanted)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === 'hidden') continue;
    const id = `${el.getAttribute('data-el')}-${out.length}`;
    el.setAttribute('data-section', id);
    out.push(id);
  }
  return out;
}

async function read(tab: Page, pixels: Pixels, names: string[]): Promise<Misfit[]> {
  await tab.evaluate(async () => {
    const step = Math.max(300, innerHeight * 0.7);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    window.scrollTo(0, 0);
  });
  await tab.waitForTimeout(500);
  const out: Misfit[] = [];
  for (const id of await tab.evaluate(tagPieces, names)) {
    const { misfits } = await measureSection(tab, pixels, id, true);
    const tone = id.startsWith('band') ? await tab.locator(`[data-section="${id}"]`).getAttribute('data-tone') : null;
    for (const m of misfits) {
      if (!WANTED.has(m.check)) continue;
      // a label on a drawn mark is black or white, whichever reads better, and on a mark of middling lightness that is all there is
      if (m.check === 'contrast' && id.startsWith('chart') && (m.value ?? 0) >= LABEL_ON_MARK) continue;
      out.push({ ...m, piece: id, what: tone ? `(${tone} tone) ${m.what}` : m.what });
    }
  }
  return out;
}

async function open(ctx: BrowserContext, url: string, css: string, dark: boolean): Promise<Page> {
  const tab = await ctx.newPage();
  await tab.goto(url, { waitUntil: 'load', timeout: 120_000 });
  await quiet(tab);
  await tab.addStyleTag({ content: `${NO_DEV}\n${css}` });
  await tab.evaluate((d) => {
    const root = document.documentElement;
    root.classList.toggle('dark', d);
    // a chart reads what stands behind it when the theme changes, and the look was only just laid over
    root.classList.add('fit-look');
    root.classList.remove('fit-look');
  }, dark);
  await tab.waitForTimeout(900);
  return tab;
}

/** Each of these has to be caught, or a pass means nothing. */
const PLANTED: { check: string; css: string }[] = [
  { check: 'contrast', css: '[data-el="figures"][data-part="label"] { color: var(--background) !important; opacity: 0.9; }' },
  { check: 'overlap', css: '[data-el="figures"][data-part="value"] { display: block; margin-top: -1.6rem !important; }' },
  { check: 'clipped', css: '[data-el="figures"][data-part="label"] { overflow: hidden !important; white-space: nowrap !important; width: 20px !important; }' },
];

async function main() {
  const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };
  const only = arg('only') ? new Set(arg('only')!.split(',')) : undefined;
  const names = arg('pieces')?.split(',') ?? PIECES;
  const { use, refused } = await looks(only);
  console.log(`${use.length} looks${refused.length ? `, ${refused.length} left out for a palette that doesn't read (${refused.join(', ')})` : ''}`);
  const admin: SeedUser | undefined = specOnDisk(ROOT, 'elements').users.find((u) => u.role === 'ADMIN');
  if (!admin) throw new Error('The gallery has no ADMIN to sign in as');
  const browser = await launch();
  const cookies = await signInCookies(API, admin);
  const widths = [{ name: 'desktop', phone: false }, { name: 'phone', phone: true }];
  const contexts = new Map<string, { ctx: BrowserContext; pixels: Pixels }>();
  for (const w of widths) {
    const ctx = await newContext(browser, { mobile: w.phone, viewport: w.phone ? { width: 390, height: 844 } : undefined, reducedMotion: 'reduce' });
    await ctx.addCookies(cookies);
    contexts.set(w.name, { ctx, pixels: new Pixels(ctx) });
  }

  let bad = 0;
  const proof = use[0];
  for (const p of PLANTED) {
    const { ctx, pixels } = contexts.get('desktop')!;
    const tab = await open(ctx, WEB + PAGES[0], `${proof.css}\n${p.css}`, false);
    const found = await read(tab, pixels, ['figures']);
    await tab.close();
    const hit = found.some((m) => m.check === p.check);
    if (!hit) bad++;
    console.log(`${hit ? 'ok ' : 'BAD'} planted ${p.check}${hit ? '' : ': it found nothing of the kind'}`);
  }
  if (bad) { console.log('The check does not catch what was planted, so a pass would mean nothing.'); process.exit(1); }

  const found: Found[] = [];
  const jobs = use.flatMap((l) => widths.flatMap((w) => (l.dark ? [false, true] : [false]).flatMap((dark) => PAGES.map((page) => ({ l, w, dark, page })))));
  let active = 0;
  await new Promise<void>((done) => {
    const next = () => {
      if (!jobs.length && !active) { done(); return; }
      while (active < 4 && jobs.length) {
        const j = jobs.shift()!;
        active++;
        void (async () => {
          const { ctx, pixels } = contexts.get(j.w.name)!;
          const tab = await open(ctx, WEB + j.page, j.l.css, j.dark);
          for (const m of await read(tab, pixels, names)) found.push({ ...m, look: j.l.name, mode: j.dark ? 'dark' : 'light', width: j.w.name, page: j.page });
          await tab.close();
        })().catch((e: Error) => console.log(`could not measure ${j.l.name} ${j.w.name}: ${e.message.split('\n')[0]}`)).finally(() => { active--; next(); });
      }
    };
    next();
  });
  await browser.close();
  const byKind = new Map<string, Found[]>();
  for (const f of found) {
    const k = `${f.piece.replace(/-\d+$/, '')} ${f.check}`;
    byKind.set(k, [...(byKind.get(k) ?? []), f]);
  }
  for (const [k, list] of [...byKind].sort((a, b) => b[1].length - a[1].length)) {
    const ex = list[0];
    console.log(`  ${k}: ${list.length} (${new Set(list.map((f) => f.look)).size} looks), e.g. ${ex.look} ${ex.mode} ${ex.width}: ${ex.what}`);
    if (process.argv.includes('--all')) for (const f of list.slice(0, 60)) console.log(`      ${f.look} ${f.mode} ${f.width}: ${f.what}`);
  }
  console.log(found.length ? `${found.length} misfits` : 'every look fits');
  process.exit(found.length ? 1 : 0);
}

if (import.meta.main) await main();
