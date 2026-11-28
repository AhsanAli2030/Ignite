/**
 * What a reader's eye trips on, measured on the rendered page, with no model: headings that break inside a word, lines set
 * too close, type too small, text against the screen's edge. The Build gives these one polish round. They never fail a build,
 * because a site with a tight heading still works. The list of things worth measuring follows Impeccable's published rules
 * (github.com/pbakaus/impeccable, Apache-2.0); the measurements are Studio's own.
 *
 * Words read against the pixels behind them, words lying on words and words cut off are measured by kit-fit's code
 * (Inspector.legibility), so they aren't here.
 *
 *   bun studio/builder/src/site/quality.ts --self-test                     planted faults and a clean page, no model
 *   bun studio/builder/src/site/quality.ts --url <site> --slug <slug>      what it finds on a running site (cwd: the repo root)
 */
import { launch } from '../shoot.ts';
import { arg, readPlan } from './common.ts';

export type QualityRule = 'mid-word' | 'squeezed' | 'tight-leading' | 'crushed-tracking' | 'long-lines' | 'tiny-text' | 'screen-edge' | 'cramped' | 'skipped-heading' | 'long-caps' | 'wide-tracking' | 'small-target' | 'nested-frame';
/** `kit`: the app kit element it is inside, if any (its `data-el`): a writer can't change what the kit draws. */
export type Finding = { rule: QualityRule; section: string; text: string; value: number; kit?: string };

/** Off only by hand: STUDIO_QUALITY=off. (An app's polish; a website reads `siteQualityMode`.) */
export const qualityOn = () => process.env.STUDIO_QUALITY !== 'off' && process.env.STUDIO_QUALITY !== 'legible';

/**
 * What a website's final pass reads beyond its errors (`STUDIO_QUALITY`): `legible` (the default) only whether its words can be read (words against the
 * pixels behind them, words on words, words cut off), a fixer only for words that clearly can't be; `full` (or `on`) that and what a reader's eye trips on,
 * with one polish round; `off` nothing.
 */
export type SiteQuality = 'off' | 'legible' | 'full';
export const siteQualityMode = (): SiteQuality => {
  const v = process.env.STUDIO_QUALITY?.toLowerCase();
  return v === 'off' ? 'off' : v === 'full' || v === 'on' ? 'full' : 'legible';
};
/**
 * What a website's Build does once its writers are done (`STUDIO_SITE_CHECKS`): `none` (the default, 2026-11-27: "as the pages are done the site is
 * Ready") nothing — no type check, no hidden browser, no pictures, no production build, no fixers: the site is Ready the moment its last section is
 * written; `full` everything it did before (each page looked at as it lands, the ready-made sections measured and judged, the final checks and their fix
 * rounds, with `STUDIO_QUALITY` as above). Either way each file a writer puts passes the static checker and a syntax parse in the same call.
 */
export const siteChecks = (): 'none' | 'full' => (process.env.STUDIO_SITE_CHECKS?.toLowerCase() === 'full' ? 'full' : 'none');

/** Words this far under what they need (a contrast ratio, `worst / need`) can't be read: a fixer, even in `legible`. */
export const UNREADABLE = 0.55;

/** Reads the page as it stands. Runs in the browser: it can't reach anything out here. */
export function readQuality(arg: { phone: boolean; skip: string[]; app?: boolean }): Finding[] {
  const out: Finding[] = [];
  const vw = document.documentElement.clientWidth;
  const skip = new Set(arg.skip);
  const NOT_READ = '[data-marquee],[aria-roledescription="carousel"],[aria-hidden="true"],[data-fit-skip],svg,noscript,script,style,template';
  const sectionOf = (el: Element) => el.closest('[data-section]')?.getAttribute('data-section') ?? null;
  const counted = (el: Element) => { const s = sectionOf(el); return !!s && !skip.has(s) && !el.closest(NOT_READ); };
  const opacityOf = (el: Element) => { let o = 1; for (let a: Element | null = el; a; a = a.parentElement) o *= parseFloat(getComputedStyle(a).opacity || '1'); return o; };
  const srOnly = (el: Element) => { for (let a: Element | null = el; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)' || (s.position === 'absolute' && a.getBoundingClientRect().width <= 1)) return true; } return false; };
  const scrolls = (el: Element) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  const seen = (el: Element) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && opacityOf(el) > 0.02 && !srOnly(el); };
  const rectsOf = (n: Text) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].filter((b) => b.width > 0.5 && b.height > 0.5); };
  const linesOf = (rects: DOMRect[], px: number) => { let n = 0; let last = -1e9; for (const t of rects.map((r) => r.top).sort((a, b) => a - b)) if (t - last > px * 0.5) { n++; last = t; } return n; };
  const wordsOf = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
  const say = (rule: QualityRule, el: Element, text: string, value: number) => {
    const kit = el.closest('[data-el]')?.getAttribute('data-el') ?? undefined;
    out.push({ rule, section: sectionOf(el) ?? '', text: text.trim().replace(/\s+/g, ' ').slice(0, 50), value, ...(kit ? { kit } : {}) });
  };
  const ownText = (el: Element) => [...el.childNodes].filter((c): c is Text => c.nodeType === 3 && !!(c as Text).data.trim());
  const allText = (el: Element) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const found: Text[] = []; for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (n.data.trim() && n.parentElement && !n.parentElement.closest(NOT_READ)) found.push(n); return found; };
  const HEADING = 'h1,h2,h3,h4,h5,h6';

  /** Does a line end inside a word? One text node at a time: separate nodes are separate on purpose. */
  const breaksInWord = (n: Text, px: number) => {
    const s = n.data;
    if (s.length > 240 || /[぀-ヿ㐀-鿿가-힯]/.test(s) || /@|:\/\//.test(s)) return false;
    const r = document.createRange();
    let top: number | null = null;
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i])) { top = null; continue; }
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      const at = r.getClientRects()[0];
      if (!at) continue;
      if (top !== null && at.top > top + px * 0.5 && !/[-‐‑–—/­]/.test(s[i - 1])) return true;
      top = at.top;
    }
    return false;
  };

  const measure = (el: Element, nodes: Text[], heading: boolean) => {
    if (!nodes.length || !counted(el) || !seen(nodes[0].parentElement!)) return;
    const st = getComputedStyle(nodes[0].parentElement!);
    const px = parseFloat(st.fontSize);
    const text = nodes.map((n) => n.data).join(' ');
    const rects = nodes.flatMap(rectsOf);
    if (!rects.length) return;
    const lines = linesOf(rects, px);
    const words = wordsOf(text);
    const lh = parseFloat(st.lineHeight);
    const spacing = parseFloat(st.letterSpacing);
    const big = px >= 24;
    const caps = st.textTransform === 'uppercase' || (/[A-Za-z]/.test(text) && text === text.toUpperCase());

    if ((heading || px >= 20) && st.hyphens !== 'auto' && nodes.some((n) => breaksInWord(n, px))) say('mid-word', el, text, px);
    if (words >= 5 && lines >= words - 1) say('squeezed', el, text, lines);
    if (Number.isFinite(lh) && lines >= 2) {
      const r = lh / px;
      if (big ? r < (caps ? 0.85 : 0.95) : words >= 8 && r < 1.3) say('tight-leading', el, text, r);
    }
    if (Number.isFinite(spacing) && spacing / px < -0.05) say('crushed-tracking', el, text, spacing / px);
    if (!arg.phone && !big && lines >= 3 && text.trim().length / (lines - 0.5) > 95) say('long-lines', el, text, text.trim().length / (lines - 0.5));
    // a working screen sets its small labels a size below a website's
    if (px < (arg.app ? 11 : 12) && words >= 2) say('tiny-text', el, text, px);
    if (arg.phone && words >= 3 && !scrolls(el) && st.position !== 'fixed') {
      const off = Math.min(...rects.map((r) => Math.min(r.left, vw - r.right)));
      if (off < 8) say('screen-edge', el, text, off);
    }
    if (caps && words >= 12) say('long-caps', el, text, words);
    if (Number.isFinite(spacing) && spacing / px > 0.06 && words >= 12) say('wide-tracking', el, text, spacing / px);

    // words in a painted box, too near its edge. A band that fills the page is a section, not a box, and a count or initials
    // in a little badge is meant to fill it
    if (!heading && !(arg.app && text.trim().length <= 3)) {
      let box: Element | null = el;
      for (let up = 0; up < 3 && box; up++, box = box.parentElement) {
        const s = getComputedStyle(box);
        const filled = !/rgba\(\d+, \d+, \d+, 0(?:\.0\d*)?\)|transparent/.test(s.backgroundColor) && s.backgroundColor !== '';
        const framed = ['Top', 'Right', 'Bottom', 'Left'].every((d) => parseFloat(s[`border${d}Width` as 'borderTopWidth']) > 0 && s[`border${d}Style` as 'borderTopStyle'] !== 'none');
        if (!filled && !framed) continue;
        if (box.hasAttribute('data-section') || box.hasAttribute('data-tone')) break;
        const b = box.getBoundingClientRect();
        if (b.width >= vw * 0.9 || b.width < 1) break;
        const side = Math.min(...rects.map((r) => Math.min(r.left - b.left, b.right - r.right)));
        const end = Math.min(...rects.map((r) => Math.min(r.top - b.top, b.bottom - r.bottom)));
        if (side < 6 || end < 1) say('cramped', el, text, Math.min(side, end));
        break;
      }
    }
  };

  for (const h of document.querySelectorAll(`[data-section] :is(${HEADING})`)) measure(h, allText(h), true);
  for (const el of document.querySelectorAll('[data-section] *')) if (!el.closest(HEADING)) measure(el, ownText(el), false);

  // heading levels, across the whole page: a screen reader's table of contents
  let last = 0;
  for (const h of document.querySelectorAll<HTMLElement>(`main :is(${HEADING})`)) {
    if (h.closest(NOT_READ) || !seen(h)) continue;
    const level = Number(h.tagName[1]);
    if (last && level > last + 1 && counted(h)) say('skipped-heading', h, h.textContent ?? '', level);
    last = level;
  }

  // a box drawn just inside another box: two frames around one thing
  if (arg.app) {
    const framed = (el: Element) => { const s = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].every((d) => parseFloat(s[`border${d}Width` as 'borderTopWidth']) > 0 && s[`border${d}Style` as 'borderTopStyle'] !== 'none'); };
    for (const el of document.querySelectorAll('[data-section] *')) {
      if (el.matches('input,textarea,select,button,a,table,tr,td,th,svg,svg *') || !counted(el) || !seen(el) || !framed(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 80 || r.width < 120) continue;
      let up = el.parentElement;
      for (let i = 0; i < 3 && up; i++, up = up.parentElement) {
        if (framed(up)) {
          const b = up.getBoundingClientRect();
          const inset = Math.max(r.left - b.left, b.right - r.right, r.top - b.top, b.bottom - r.bottom);
          if (inset <= 28) say('nested-frame', el, el.textContent ?? '', inset);
          break;
        }
        if (up.hasAttribute('data-section')) break;
      }
    }
  }

  if (arg.phone) {
    const small = (r: DOMRect) => r.width < 24 || r.height < 24;
    const targets = [...document.querySelectorAll('[data-section] :is(a[href],button,[role="button"],summary,select,input,[role="tab"],[role="checkbox"],[role="switch"])')].filter((el) => !el.closest(NOT_READ) && seen(el)).map((el) => ({ el, r: el.getBoundingClientRect() })).filter((t) => t.r.width >= 1 && t.r.height >= 1);
    const middle = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2];
    // WCAG 2.5.8: a small target with room around it is fine. A 24 px circle on its middle touches no other target or small target's circle
    const roomy = (el: Element, r: DOMRect) => targets.every((o) => {
      if (o.el === el || o.el.contains(el) || el.contains(o.el)) return true;
      const [x, y] = middle(r);
      if (Math.hypot(Math.max(o.r.left - x, 0, x - o.r.right), Math.max(o.r.top - y, 0, y - o.r.bottom)) < 12) return false;
      if (!small(o.r)) return true;
      const [ox, oy] = middle(o.r);
      return Math.hypot(ox - x, oy - y) >= 24;
    });
    for (const el of document.querySelectorAll('[data-section] :is(a[href],button,[role="button"],summary,select)')) {
      if (!counted(el) || !seen(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || !small(r)) continue;
      // a link inside a sentence is as tall as the sentence, and that is allowed
      const running = getComputedStyle(el).display === 'inline' && ownText(el.parentElement!).length > 0;
      if (!running && !(arg.app && roomy(el, r))) say('small-target', el, (el.textContent ?? '') || el.getAttribute('aria-label') || 'a control', Math.min(r.width, r.height));
    }
  }

  const unique = new Map<string, Finding>();
  for (const f of out) unique.set(`${f.rule}:${f.section}:${f.text}`, f);
  return [...unique.values()];
}

/** One finding as a sentence a fixer can act on. Starts with its section, as the Build's other findings do. */
export function sentence(f: Finding): string {
  const t = `"${f.text}"`;
  const what: Record<QualityRule, string> = {
    'mid-word': `${t} breaks in the middle of a word. Make it smaller at this width or give its column more room`,
    squeezed: `${t} is squeezed to about one word a line (${Math.round(f.value)} lines): its column is far too narrow. Give it more width`,
    'nested-frame': `${t} has a frame drawn just inside another frame (${Math.round(f.value)} px apart). Remove one of the two`,
    'tight-leading': `the lines of ${t} sit too close (line height ${f.value.toFixed(2)} times the type size). Open the leading`,
    'crushed-tracking': `the letters of ${t} are squeezed together (${f.value.toFixed(3)}em). Loosen the tracking`,
    'long-lines': `${t} runs to about ${Math.round(f.value)} characters a line, too long to read easily. Narrow its column to about 70 characters`,
    'tiny-text': `${t} is only ${f.value.toFixed(1)} px. Make it at least 12 px`,
    'screen-edge': `${t} sits ${Math.round(f.value)} px from the edge of the screen. Give it the page gutter`,
    cramped: f.value < 0 ? `${t} spills ${Math.round(-f.value)} px out of its box. Make the box wider or let the words wrap inside it` : `${t} is ${Math.round(f.value)} px from the edge of its box. Give the box more padding`,
    'skipped-heading': `the heading ${t} skips a level (it is an h${f.value} with no heading one level above it before it). Change the tag and keep the look`,
    'long-caps': `${t} is ${f.value} words in capitals, which is hard to read. Use normal case`,
    'wide-tracking': `${t} is spaced too widely (${f.value.toFixed(3)}em) for this much text. Remove the tracking`,
    'small-target': `${t} is only ${Math.round(f.value)} px across or tall on a phone, too small to tap. Make its tap area at least 24 px`,
  };
  return `in section ${f.section}: ${what[f.rule]}.`;
}

/* ---------- proof: planted faults, one at a time, and a page with none ---------- */

const WORDS = 'Good sentences need room to breathe and the people reading them should never have to work hard for it at all.';
const page = (body: string, head = '<h1>Page</h1>') => `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.6 Arial,sans-serif}main{padding:0 24px}</style><main>${head}<div data-section="s">${body}</div></main>`;

const PLANTED: { rule: QualityRule; phone?: boolean; app?: boolean; html: string }[] = [
  { rule: 'mid-word', html: page('<h2 style="width:150px;font-size:34px;line-height:1.2;overflow-wrap:anywhere">Internationalisation</h2>') },
  { rule: 'tight-leading', html: page(`<p style="width:300px;font-size:16px;line-height:1.05">${WORDS}</p>`) },
  { rule: 'tight-leading', html: page('<h2 style="width:320px;font-size:48px;line-height:.8">Some long words here</h2>') },
  { rule: 'crushed-tracking', html: page('<h2 style="font-size:40px;line-height:1.2;letter-spacing:-.08em">Squeezed</h2>') },
  { rule: 'long-lines', html: page(`<p style="width:1200px;font-size:14px;line-height:1.6">${WORDS} ${WORDS} ${WORDS} ${WORDS} ${WORDS}</p>`) },
  { rule: 'tiny-text', html: page('<p style="font-size:10px;line-height:1.6">Two words</p>') },
  { rule: 'screen-edge', phone: true, html: `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.6 Arial,sans-serif}</style><main><h1 style="padding:0 24px">Page</h1><div data-section="s"><p style="margin:0 0 0 2px">${WORDS}</p></div></main>` },
  { rule: 'cramped', html: page('<div style="background:#ddd;padding:1px 2px;width:300px;line-height:1.6">Some words in a filled box</div>') },
  { rule: 'skipped-heading', html: page('<h4 style="font-size:20px;line-height:1.3">This one skips two levels</h4>') },
  { rule: 'long-caps', html: page(`<p style="width:640px;text-transform:uppercase;line-height:1.6">${WORDS}</p>`) },
  { rule: 'wide-tracking', html: page(`<p style="width:640px;letter-spacing:.12em;line-height:1.6">${WORDS}</p>`) },
  { rule: 'small-target', phone: true, html: page('<a href="#x" style="display:inline-block;font-size:13px;line-height:14px">Go</a>') },
];

PLANTED.push(
  { rule: 'squeezed', html: page('<h2 style="width:90px;font-size:22px;line-height:1.3">Five chairs and your name on one</h2>') },
  { rule: 'nested-frame', app: true, html: page('<div style="border:1px solid #bbb;padding:8px;width:500px"><div style="border:1px solid #bbb;height:200px;padding:16px;line-height:1.6">A frame inside a frame</div></div>') },
);

const CLEAN = page(`<h2 style="font-size:40px;line-height:1.1;letter-spacing:-.02em">A heading of a good size</h2>
  <p style="max-width:60ch;line-height:1.6">${WORDS} ${WORDS}</p>
  <h3 style="font-size:24px;line-height:1.2">Then a smaller one</h3>
  <p style="max-width:60ch;line-height:1.6">Read <a href="#a">this link</a> inside a sentence, which may be as tall as the sentence is.</p>
  <span style="font-size:12px;letter-spacing:.14em;text-transform:uppercase">A short tracked label</span>
  <div style="background:#eee;padding:16px 20px;width:280px;line-height:1.5">Words in a box with room around them</div>
  <a href="#b" style="display:inline-block;padding:12px 20px;line-height:1.5">A proper button</a>`);

async function selfTest() {
  const browser = await launch();
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  let bad = 0;
  const read = async (html: string, isPhone: boolean, app = false) => {
    const p = await (isPhone ? phone : desktop).newPage();
    await p.setContent(html);
    const found = await p.evaluate(readQuality, { phone: isPhone, skip: [], app });
    await p.close();
    return found;
  };
  for (const c of PLANTED) {
    const found = await read(c.html, !!c.phone, !!c.app);
    const rules = [...new Set(found.map((f) => f.rule))];
    const ok = rules.length === 1 && rules[0] === c.rule;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${c.rule}${c.phone ? ' (phone)' : ''}${ok ? '' : `: found ${rules.join(', ') || 'nothing'}`}`);
  }
  for (const isPhone of [false, true]) {
    const found = await read(CLEAN, isPhone, true);
    if (found.length) bad++;
    console.log(`${found.length ? 'BAD' : 'ok '} a clean page (${isPhone ? 'phone' : 'desktop'})${found.length ? `: ${found.map(sentence).join(' ')}` : ''}`);
  }
  const skipped = await (async () => { const p = await desktop.newPage(); await p.setContent(PLANTED[1].html); const f = await p.evaluate(readQuality, { phone: false, skip: ['s'] }); await p.close(); return f; })();
  if (skipped.length) bad++;
  console.log(`${skipped.length ? 'BAD' : 'ok '} a ready-made section is left alone`);
  await browser.close();
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
}

/** What it finds on a running site, on desktop and phone, by rule. Nothing changes. */
async function onSite(url: string, slug: string) {
  const plan = readPlan(slug);
  if (!plan) throw new Error(`No plan for ${slug}`);
  const { Inspector } = await import('./inspector.ts');
  const inspector = new Inspector(url);
  const found = (await Promise.all(plan.pages.map(async (p) => [
    ...(await Promise.all((['desktop', 'mobile'] as const).map((m) => inspector.visit(p, m, null)))).flat(),
    ...(await inspector.legibility(p)),
  ]))).flat().filter((i) => i.level === 'quality');
  const count = new Map<string, number>();
  for (const i of found) count.set(i.rule ?? '?', (count.get(i.rule ?? '?') ?? 0) + 1);
  console.log(`${slug}: ${found.length} on ${plan.pages.length} pages. ${[...count].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(', ')}`);
  for (const i of found) console.log(`  [${i.rule}] ${i.page} ${i.what}`);
  await inspector.close();
  process.exit(0);
}

if (import.meta.main) {
  if (process.argv.includes('--self-test')) await selfTest();
  else if (arg('url') && arg('slug')) await onSite(arg('url')!, arg('slug')!);
  else console.error('--self-test, or --url <site> --slug <slug>');
}
