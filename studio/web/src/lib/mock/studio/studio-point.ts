/**
 * Pointing into an app, from inside the app: what a person can aim at and pick in the preview. Any element with a box can be aimed at and picked (a paragraph, a cell, a
 * number, an icon, a plain container), a box dragged over the page picks the outermost elements wholly inside it, and the app draws outlines only: the one for
 * the element under the pointer, the one for the pick, the area and what it caught, and a numbered pin on each note that has been added. Studio draws the words.
 *
 * A mark (on `data-studio`, or `data-section` on a website's section, whose wrapper is `display: contents`, so its box is its children's) is the app's own address for
 * a part: it says which marked parts an element is in. An element's `path` is the child index at each step from its nearest marked part (else the body) down to it, which with
 * the marks finds it again after the page is drawn again. The app's revision is `data-studio-rev`, read from the page at each answer. Of a picked element it also says
 * how much clear room there is above it (`clear`: how far up, at points along its top edge, nothing has text of its own or is a control): where the character may stand.
 *
 * This file is in three places, kept identical (studio/shared/test/bridge-copies.test.ts): a generated app (`tools/modctl/runtime/web`) and a website
 * (`studio/sitekit/src/components`) run it from their `studio-bridge.tsx`, and Studio's two mock previews from `lib/mock/studio/preview-bridge.ts`.
 *
 * `post` is how it speaks to Studio, and the caller's: it posts to Studio's origin only, and nothing when there is none. `handle` is given what Studio sent only after the
 * caller has checked who sent it, and says whether it was one of pointing's (`aim`, `step`, `widen`, `pick`, `box`, `track`, `notes`, `clear`, `scroll`, `reveal`).
 *
 * `studioPoint` is written as a function so it is checked like any code, and sent to a mock page as its own source: it uses nothing outside itself.
 */
export function studioPoint(post: (type: string, fields?: Record<string, unknown>) => void): { handle(m: { type?: unknown; [k: string]: unknown }): boolean; stop(): void } {
  const life = new AbortController(), signal = life.signal;   // `stop` takes every listener away at once
  const MARKED = '[data-studio],[data-section]';
  const STOPS = `${MARKED},a[href],button,input,select,textarea,summary,[role=button],[role=menuitem],[role=option],[role=tab],[role=link],[role=checkbox],[role=switch],[tabindex]:not([tabindex="-1"])`;
  const RING = { light: ['#2f6fe4', '#ffffff', 'transparent'], dark: ['#6aa1ff', '#0b1220', 'transparent'] };   // Kiln's focus blue, and the colour of a number on it, and no hairline
  let ink: string[] | null = null;   // [mark, on it, hairline] as Studio's room has them, from its last message: none (Kiln's room, or a Studio that does not say) is RING, by this page's own theme
  const colour = (v: unknown): v is string => typeof v === 'string' && v.length <= 64 && CSS.supports('color', v);
  const IMPLICIT: Record<string, string> = { a: 'link', button: 'button', input: 'textbox', textarea: 'textbox', select: 'combobox', nav: 'navigation', table: 'table', form: 'form', ul: 'list', ol: 'list', li: 'listitem', img: 'img', main: 'main', section: 'region', summary: 'button', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', tr: 'row', td: 'cell', th: 'columnheader', svg: 'icon' };
  const GIVE_UP = /^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|HEAD)$/;
  type Box = [number, number, number, number];
  /** Where an element is, as Studio keeps it for a note: the marks and path find it, its tag and the start of its words say it is still the one (a path is only a position: take a sibling away and it points at the next). */
  type Addr = { marks: string[]; path: number[]; tag?: string; text?: string };
  type Cur = { levels: Element[]; i: number; page: boolean; key: Addr };
  type Entry = Addr & { id: number; n: number; off?: Box; el: Element | null; hold?: boolean; looked?: number };
  type Area = { anchor: Element | null; off: Box; fixed: Box; caught: Element[]; key: Addr };
  const norm = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();
  const markOf = (el: Element) => el.getAttribute('data-studio') || el.getAttribute('data-section');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finite = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

  let over: [number, number] | null = null, left = 0;   // where the pointer last was in this page, and when it left it (0: it has not): for an `aim` that gives no point, and the `.` key
  addEventListener('pointermove', (e) => { over = [e.clientX, e.clientY]; left = 0; }, { capture: true, passive: true, signal });
  for (const t of ['pointerleave', 'mouseleave']) document.documentElement.addEventListener(t, () => { left ||= performance.now(); }, { signal });
  /** Where the pointer is, if it is in this page. Studio covering the frame to take the pointer (it starts aiming) makes the page see it leave, so one that left a moment ago is still counted. */
  const pointer = () => (over && (!left || performance.now() - left < 300) ? over : null);

  // ---- what an element is
  const union = (boxes: (Box | null)[]): Box | null => {
    const bs = boxes.filter((b): b is Box => !!b);
    return bs.length ? [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))] : null;
  };
  /** Its box in the page; for a wrapper that has none of its own (`display: contents`), its children's. None for an element with no box: it is skipped. */
  const box = (el: Element): Box | null => {
    if (getComputedStyle(el).display === 'contents') return union([...el.children].map(box));
    const r = el.getBoundingClientRect();
    return r.width || r.height ? [r.left, r.top, r.right, r.bottom] : null;
  };
  const rectOf = (el: Element): Box | null => { const b = box(el); return b && [b[0], b[1], b[2] - b[0], b[3] - b[1]]; };
  const withMark = (m: string) => [...document.querySelectorAll(MARKED)].filter((e) => markOf(e) === m);
  const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && !!n.textContent?.trim());
  /** Text is words and nothing else (a paragraph, a number, a span with no tag inside it); an element with tags inside it and no role of its own is a group, which Studio says. */
  const TEXTY = /^(p|b|strong|em|i|u|small|mark|time|code|pre|blockquote|figcaption|dt|dd|legend|cite|q|s|abbr|sub|sup)$/;
  const roleOf = (el: Element) => { const tag = el.tagName.toLowerCase(); return el.getAttribute('role') || (tag === 'input' && (el as HTMLInputElement).type === 'search' ? 'searchbox' : IMPLICIT[tag]) || (TEXTY.test(tag) || (!el.children.length && ownText(el)) ? 'text' : undefined); };
  /** What it shows in words, as far as 240 characters: its text nodes that are drawn, a space between each (a name in one tag and the line under it in another read as two). */
  const textOf = (el: Element) => {
    let out = '';
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && out.length < 240; n = w.nextNode()) {
      const t = n.textContent?.trim(), p = n.parentElement;
      if (t && p && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName) && p.checkVisibility()) out += (out ? ' ' : '') + t;
    }
    return norm(out);
  };
  /** What it holds, in a few words: its accessible name, else the one heading inside it, else its own first words. Studio cuts it to a word at about 32 characters. */
  const nameOf = (el: Element, text = textOf(el)) => {
    const tag = el.tagName.toLowerCase(), by = el.getAttribute('aria-labelledby');
    const own = el.getAttribute('aria-label') || el.getAttribute('alt') || (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ') : '')
      || (/^(input|textarea|select)$/.test(tag) ? (el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute('placeholder') : '') || (el instanceof SVGElement ? el.querySelector('title')?.textContent : '');
    if (norm(own)) return norm(own).slice(0, 80);
    const heads = /^h[1-6]$/.test(tag) ? [] : el.querySelectorAll('h1,h2,h3,h4,h5,h6');   // a heading names what holds it only when it is the one
    return norm(heads.length === 1 ? heads[0].textContent : text).slice(0, 80);
  };
  const describe = (el: Element) => {
    const text = textOf(el);
    return { tag: el.tagName.toLowerCase(), role: roleOf(el), name: nameOf(el, text), text: text.slice(0, 200), rect: rectOf(el) };
  };
  /** An ancestor, for the way down: what it is and holds, and whether it is a direct child of the body (a wrapper of the whole page, when it has no role). */
  const lite = (el: Element) => ({ tag: el.tagName.toLowerCase(), role: roleOf(el), name: nameOf(el), top: el.parentElement === document.body });
  /** The marks of the marked parts it is in, from the element outward (itself first, if it is one). */
  const marksOf = (el: Element) => { const out: string[] = []; for (let p: Element | null = el; p; p = p.parentElement) { const m = markOf(p); if (m && m !== out[out.length - 1]) out.push(m); } return out.slice(0, 24); };
  /** An element is drawn on the page: a box with both a width and a height (a wrapper that is `display: contents` has its children's box instead), and not `visibility: hidden`. A menu kept in the page and hidden is not shown. */
  const drawn = (e: Element) => {
    const b = box(e), st = getComputedStyle(e);
    return !!b && st.visibility !== 'hidden' && (st.display === 'contents' || (b[2] > b[0] && b[3] > b[1]));
  };
  /** The marks of the outermost marked elements under it (one whose mark is found is not looked into), in document order, at most 24 (the walk stops there): what a container holds. `keep`: counts only the marked elements it says yes to (a pick: the ones drawn; a box: the ones drawn and inside it). */
  const markedUnder = (el: Element, keep: (e: Element) => boolean) => {
    const out: string[] = [];
    const walk = (p: Element) => { for (const c of p.children) { if (out.length >= 24) return; const m = markOf(c); if (!m) walk(c); else if (!out.includes(m) && keep(c)) out.push(m); } };
    walk(el);
    return out;
  };
  /** The child index at each step from its nearest marked part (else the body) down to it; none when that is deeper than 32 steps. */
  const pathOf = (el: Element) => { const out: number[] = []; for (let e: Element | null = el; e && e !== document.body && !markOf(e) && e.parentElement; e = e.parentElement) out.unshift([...e.parentElement.children].indexOf(e)); return out.length <= 32 ? out : []; };
  const addrOf = (el: Element): Addr => ({ marks: marksOf(el), path: pathOf(el), tag: el.tagName.toLowerCase(), text: textOf(el).slice(0, 60) });
  /** The element at an address, if it is there and still the one. ponytail: a mark on several elements (a website's repeated section) is found at its first; give each its own address to tell them apart. */
  const find = (a: Addr) => {
    let e: Element | undefined = a.marks[0] ? withMark(a.marks[0])[0] : document.body;
    for (const i of a.path) e = e?.children[i];
    return e?.isConnected && (!a.tag || e.tagName.toLowerCase() === a.tag) && (a.text === undefined || textOf(e).slice(0, 60) === a.text) ? e : null;
  };
  const light = () => { const m = /(\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?/.exec(getComputedStyle(document.body).backgroundColor); return !m || (m[4] !== undefined && +m[4] === 0) || +m[1] * .3 + +m[2] * .59 + +m[3] * .11 > 128; };
  const scroller = (el: Element) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p; return document.scrollingElement || document.documentElement; };

  // ---- the element: the one aimed at (`cur`), the one picked (`sel`) or the area dragged (`area`), and the notes' (`notes`)
  let cur: Cur | null = null, sel: Cur | null = null, area: Area | null = null, notes: Entry[] = [], work = 0, pt: { x: number; y: number } | null = null, scrolled = false, springing = 0;
  let lost: (Addr & { off?: Box }) | null = null;   // the picked element is not there (the page is being drawn again, or it was taken away): it is looked for until it is
  const cover = (e: Element) => e === document.documentElement || e === document.body || !!dock?.contains(e);
  /** The real ancestors of an element, nearest first, each with a box of its own (one whose box is its child's is skipped, so each step is bigger). */
  const chainOf = (leaf: Element): Element[] => {
    const out: Element[] = []; let last: Box | null = null;
    for (let e: Element | null = leaf; e && !cover(e); e = e.parentElement) {
      const b = box(e);
      if (!b || (last && b.every((v, k) => Math.abs(v - last![k]) < 2))) continue;
      out.push(e); last = b;
    }
    return out.slice(0, 20);
  };
  const curOf = (el: Element): Cur => ({ levels: chainOf(el), i: 0, page: false, key: addrOf(el) });
  const levelOf = (c: Cur) => c.levels[c.i];
  const unitAt = (x: number, y: number): Cur | null => {
    let el = document.elementFromPoint(x, y);
    if (el instanceof SVGElement && el.ownerSVGElement) el = el.ownerSVGElement;   // an icon is one piece
    return el && !cover(el) && box(el) ? curOf(el) : null;
  };
  /** The picked element is where it was, or found again by its mark and path (the page was drawn again): false when it is not there. */
  const live = (c: Cur) => {
    if (c.page || levelOf(c)?.isConnected) return true;
    const again = find(c.key), i = c.i;
    if (!again) return false;
    c.levels = chainOf(again); c.i = Math.min(i, c.levels.length - 1);
    return true;
  };
  const rev = () => document.querySelector('[data-studio-rev]')?.getAttribute('data-studio-rev') || undefined;
  const answer = (c: Cur | null, extra?: Record<string, unknown>, deep = false) => {
    const el = c && !c.page && levelOf(c), d = el && describe(el), inside = deep && el && !markOf(el) ? markedUnder(el, drawn) : [];   // an element with no mark of its own says which marked parts it holds (the ones shown)
    return { marks: el ? marksOf(el) : [], element: d && d.rect ? d : null, ...(el ? { path: pathOf(el) } : {}), ...(inside.length ? { inside } : {}), rev: rev(), ...(deep && c ? { chain: c.levels.map(lite), level: c.page ? c.levels.length : c.i } : {}), ...(deep && el && d && d.rect ? { clear: clearAbove(d.rect) } : {}), ...extra };
  };
  const view = (c: Cur | null) => { const s = c && !c.page && levelOf(c) ? scroller(levelOf(c)) : document.scrollingElement; return { w: innerWidth, h: innerHeight, scroll: [s ? s.scrollLeft : 0, s ? s.scrollTop : 0], theme: light() ? 'light' : 'dark' }; };
  /** Text of its own or a control is drawn at this point (what the character may not stand over). */
  const CTRL = 'a[href],button,input,textarea,select,summary,label,[role=button],[role=tab],[role=link],[role=menuitem],[role=option],[tabindex]:not([tabindex="-1"])';
  let rng: Range | null = null;
  const covered = (x: number, y: number) => {
    const top = document.elementsFromPoint(x, y).find((e) => !cover(e));
    if (!top) return false;
    if (top.closest(CTRL)) return true;
    rng ??= document.createRange();
    for (const n of top.childNodes) {
      if (n.nodeType !== 3 || !n.textContent?.trim()) continue;
      rng.selectNodeContents(n);
      for (const q of rng.getClientRects()) if (x >= q.left - 3 && x <= q.right + 3 && y >= q.top - 2 && y <= q.bottom + 2) return true;
    }
    return false;
  };
  /** Over an element's top edge, about every 24px along it and a little past either end: how far up (to 130px, or the page's top) is clear. */
  const clearAbove = (r: Box): [number, number][] => {
    const out: [number, number][] = [], step = Math.max(24, Math.ceil((r[2] + 120) / 40)), W = document.documentElement.clientWidth;
    for (let x = r[0] - 60; x <= r[0] + r[2] + 60; x += step) {
      const cx = Math.min(Math.max(x, 4), W - 4), reach = Math.min(130, r[1]);
      let d = 2;
      while (d < reach && !covered(cx, r[1] - d)) d += 8;
      out.push([Math.round(cx), Math.max(0, Math.min(reach, d >= reach ? reach : d - 8))]);
    }
    return out;
  };
  /** A box `b` lies wholly inside `r` (x, y, w, h), to a pixel. */
  const wholly = (b: Box, r: Box) => b[0] >= r[0] - 1 && b[1] >= r[1] - 1 && b[2] <= r[0] + r[2] + 1 && b[3] <= r[1] + r[3] + 1;
  /** The outermost elements wholly inside a box (x, y, w, h): where one is inside the box its own children are not asked. */
  const caughtIn = (r: Box): Element[] => {
    const out: Element[] = [], R = [r[0] - 1, r[1] - 1, r[0] + r[2] + 1, r[1] + r[3] + 1];
    const walk = (p: Element) => {
      for (const c of p.children) {
        if (out.length >= 200 || cover(c) || GIVE_UP.test(c.tagName) || getComputedStyle(c).visibility === 'hidden') continue;   // (a hidden part is not outlined, counted or made the box's element: `drawn` says the same of what `inside` names)
        const b = box(c);
        if (!b) continue;
        if (wholly(b, r)) out.push(c);
        else if (b[0] < R[2] && b[2] > R[0] && b[1] < R[3] && b[3] > R[1]) walk(c);
      }
    };
    walk(document.body);
    return out;
  };
  const areaRect = (a: Area): Box | null => {
    if (!a.anchor) return a.fixed;
    const r = a.anchor.isConnected ? rectOf(a.anchor) : null;
    return r && [r[0] + a.off[0], r[1] + a.off[1], a.off[2], a.off[3]];
  };
  /** An area measured from `anchor` (else it stays where it is in the window), with what it catches. */
  const areaAt = (r: Box, anchor: Element | null, caught = caughtIn(r)): Area => {
    const ar = anchor && rectOf(anchor);
    return { anchor, off: ar ? [r[0] - ar[0], r[1] - ar[1], r[2], r[3]] : r, fixed: r, caught: caught.slice(0, 48), key: anchor ? addrOf(anchor) : { marks: [], path: [] } };
  };
  const whole = () => (area ? areaRect(area) : sel && !sel.page && levelOf(sel) ? rectOf(levelOf(sel)) : null);

  // ---- the outlines: one overlay, click-through, rings placed by transform; only opacity fades, and the pick's settle is a spring
  let dock: HTMLElement | null = null, sheet: HTMLStyleElement | null = null, k = 1, kv = 0, raf = 0, last = 0, themeAt = 0;
  const rings = new Map<string, HTMLElement>(), shown = new Map<string, string>(), used = new Set<string>();
  const pops = new Map<string, { k: number; kv: number }>();   // a pin's number as it pops in: its scale, on a spring that overshoots a little
  let popAt = 0;
  const overlay = () => {
    if (dock) return dock;
    const css = sheet = document.createElement('style');
    css.textContent = '#__sx{position:fixed;inset:0;z-index:2147483647;pointer-events:none;overflow:hidden}.__r{position:absolute;left:0;top:0;box-sizing:border-box;border:2px solid var(--sp);box-shadow:0 0 0 1px var(--spe);opacity:0;will-change:transform,opacity;transition:opacity .09s ease .09s}.__r[data-on]{opacity:1;transition:opacity .12s ease}.__r::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--sp);opacity:0}.__r[data-t=aim]::before{opacity:.1}.__r[data-t=area]::before{opacity:.07}.__r[data-t=caught],.__r[data-t=pin]{border-width:1.5px}.__r[data-t=caught]{border-color:color-mix(in srgb,var(--sp) 50%,transparent)}.__r i{position:absolute;left:0;top:0;width:20px;height:20px;margin:-11px 0 0 -11px;border-radius:50%;background:var(--sp);color:var(--spt);box-shadow:0 0 0 2px var(--spt);font:600 11px/20px system-ui,sans-serif;font-style:normal;text-align:center}@media (prefers-reduced-motion:reduce){.__r,.__r[data-on]{transition:none}}';
    dock = document.createElement('div'); dock.id = '__sx';
    document.head.append(css); document.body.append(dock);
    return dock;
  };
  const ring = (key: string, t: string) => {
    let o = rings.get(key);
    if (!o) {   // an outline is for the eye; a pin has a name, for a screen reader
      o = document.createElement('div'); o.className = '__r'; o.dataset.t = t;
      if (t === 'pin') { o.setAttribute('role', 'img'); o.append(document.createElement('i')); if (!reduced()) { pops.set(key, { k: .4, kv: 0 }); popAt = 0; } } else o.setAttribute('aria-hidden', 'true');   // a new pin's number pops in
      overlay().append(o); rings.set(key, o);
    }
    return o;
  };
  /**
   * Where a pin's number goes: on a corner of its ring where it covers no text and no control (top left first, then the other corners, then outside the ring's left edge), looked at
   * (as the room over a part is) when the pin appears and again once it has stood still for a moment, so a pin that moves with a scroll keeps its corner until it stops.
   */
  const nums = new Map<string, { geo: string; at: number; done: string; k: number }>();
  let tick = 0;
  const cornerAt = (k: number, l: number, tp: number, rt: number, bt: number, W: number, H: number) => {
    const [x, y] = [[l, tp], [rt, tp], [l, bt], [rt, bt], [l - 14, tp + 12]][k];
    return [Math.min(Math.max(x, 12), W - 12), Math.min(Math.max(y, 12), H - 12)];   // and where its ring can be seen
  };
  const numberAt = (key: string, l: number, tp: number, rt: number, bt: number, W: number, H: number) => {
    let st = nums.get(key);
    if (!st) nums.set(key, st = { geo: '', at: 0, done: '', k: 0 });
    const geo = [l, tp, rt, bt].map(Math.round).join();
    if (geo !== st.geo) { st.geo = geo; st.at = tick; }
    if (st.done !== geo && (!st.done || tick - st.at > 150)) {
      st.done = geo;
      let most = 99;
      for (let k = 0; k < 5 && most; k++) {
        const [cx, cy] = cornerAt(k, l, tp, rt, bt, W, H);
        let hid = 0;
        for (const a of [-9, 0, 9]) for (const b of [-9, 0, 9]) if (covered(cx + a, cy + b)) hid++;
        if (hid < most) { most = hid; st.k = k; }
      }
    }
    return cornerAt(st.k, l, tp, rt, bt, W, H);
  };
  let held: { id: number; at: [number, number] } | null = null;   // where a note's pin would go, for a note Studio asked to hold back (it throws something there first)
  /** A ring round `r` (x, y, w, h), 4px off it; where it is flush with the page's edge the ring stays inside, so it still shows. */
  const put = (key: string, t: string, r: Box, radius = 0, n?: number, hold?: number) => {
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight, s = t === 'sel' ? k : 1;
    const inset = t === 'caught' || t === 'area' ? 0 : 4;   // a drawn box is where it was drawn
    const l = r[0] >= 0 ? Math.max(r[0] - inset, 0) : r[0] - inset, tp = r[1] >= 0 ? Math.max(r[1] - inset, 0) : r[1] - inset;
    const rt = r[0] + r[2] <= W ? Math.min(r[0] + r[2] + inset, W) : r[0] + r[2] + inset, bt = r[1] + r[3] <= H ? Math.min(r[1] + r[3] + inset, H) : r[1] + r[3] + inset;
    const [cx, cy] = n === undefined ? [l, tp] : numberAt(key, l, tp, rt, bt, W, H), dx = cx - l, dy = cy - tp;
    if (hold !== undefined) { held = { id: hold, at: [cx, cy] }; return; }   // told where, not drawn
    const o = ring(key, t), pk = pops.get(key)?.k ?? 1, sig = [l, tp, rt, bt, s, n, radius, dx, dy, pk].join();
    if (shown.get(key) !== sig) {
      shown.set(key, sig);
      o.style.borderRadius = `${radius + inset}px`;
      o.style.width = `${rt - l}px`; o.style.height = `${bt - tp}px`;
      o.style.transform = `translate3d(${l}px,${tp}px,0) scale(${s})`;
      const i = o.firstElementChild as HTMLElement | null;
      if (i) { i.textContent = String(n); i.style.transform = `translate(${dx}px,${dy}px) scale(${pk})`; o.setAttribute('aria-label', `Note ${n}`); }   // the number's centre is on the ring's corner the margin puts it at
    }
    if (!o.hasAttribute('data-on')) o.setAttribute('data-on', '');
    used.add(key);
  };
  const settle = (now: number, was: number) => {   // critically damped, response .3s (Kiln.motion's spring)
    const w = 2 * Math.PI / .3, dt = Math.min((now - was) / 1000, .05);
    kv += (-w * w * (k - 1) - 2 * w * kv) * dt; k += kv * dt;
    if (Math.abs(k - 1) < .0005 && Math.abs(kv) < .01) { k = 1; kv = 0; springing = 0; } else springing = now;
    return now;
  };
  const radius = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  let sentAim = '', sentSel = '', sentNotes = '', clearV: [number, number][] | undefined, clearFor = '', clearAt = 0, workV: [number, number][] | undefined, workFor = '', workAt = 0;
  const frame = (now: number) => {
    raf = 0; tick = now;
    if (springing) last = settle(now, last || now - 16);
    if (pops.size) {   // damped to .62 of critical, response .3 s: the number overshoots by a few percent and settles
      const w = 2 * Math.PI / .3, dt = Math.min((now - (popAt || now - 16)) / 1000, .05);
      popAt = now;
      for (const [key, p] of pops) { p.kv += (-w * w * (p.k - 1) - 2 * .62 * w * p.kv) * dt; p.k += p.kv * dt; if (Math.abs(p.k - 1) < .002 && Math.abs(p.kv) < .02) pops.delete(key); }
    }
    held = null;
    if (scrolled && cur && !cur.page && pt) {   // what is under a pointer that has not moved changes as the page scrolls
      const u = unitAt(pt.x, pt.y);
      if (!u || levelOf(u) !== levelOf(cur)) { cur = u; post('over', answer(u, { n: 0 })); }
    }
    scrolled = false;
    if (!sel && !area && lost) {   // a picked element that was not found: it may be drawn by now
      const e = find(lost), r = e && rectOf(e);
      if (e && r) { if (lost.off) area = areaAt([r[0] + lost.off[0], r[1] + lost.off[1], lost.off[2], lost.off[3]], e); else sel = curOf(e); lost = null; }
    }
    if (sel && !live(sel)) { lost = { ...sel.key }; sel = null; }
    if (area?.anchor && !area.anchor.isConnected) { const e = find(area.key); if (e) area.anchor = e; else { lost = { ...area.key, off: area.off }; area = null; } }
    used.clear();
    const wanted = [cur, sel].map((c) => (c && !c.page && live(c) ? rectOf(levelOf(c)) : null));
    if (cur && wanted[0]) put('aim', 'aim', wanted[0], radius(levelOf(cur)));
    if (sel && wanted[1]) put('sel', 'sel', wanted[1], radius(levelOf(sel)));
    const ar = area && areaRect(area);
    if (area && ar) { put('area', 'area', ar, 0); area.caught.forEach((e, i) => { const r = e.isConnected && rectOf(e); if (r) put(`c${i}`, 'caught', r, radius(e)); }); }
    const gone: number[] = [];
    let w: { id: number; rect: Box } | null = null;
    for (const e of notes) {
      if (!e.el?.isConnected && now - (e.looked ?? -1e9) >= 250) { e.el = find(e); e.looked = e.el ? undefined : now; }   // a note whose element is not there is looked for at once (find says it is the one), and after a miss four times a second: it is gone until it is found
      const r = e.el && rectOf(e.el);
      if (!e.el || !r) { gone.push(e.id); continue; }
      const q: Box = e.off ? [r[0] + e.off[0], r[1] + e.off[1], e.off[2], e.off[3]] : r;
      put(`p${e.id}`, 'pin', q, e.off ? 0 : radius(e.el), e.n, e.hold ? e.id : undefined);
      if (e.id === work) w = { id: e.id, rect: q };
    }
    for (const [key, o] of rings) {
      if (used.has(key)) continue;
      if (key === 'aim' || key === 'sel' || key === 'area') o.removeAttribute('data-on'); else { o.remove(); rings.delete(key); shown.delete(key); nums.delete(key); }
    }
    if (dock && now - themeAt > 300) { const [c, t, e] = ink ?? (light() ? RING.light : RING.dark); themeAt = now; dock.style.setProperty('--sp', c); dock.style.setProperty('--spt', t); dock.style.setProperty('--spe', e); }
    // what Studio is told: the aimed outline's box as the page moves; the pick's (and the room over it); which notes are not there, and the box of the one being worked on
    const sa = cur && wanted[0] ? wanted[0].map(Math.round).join() : 'none';
    if (sa !== sentAim) { sentAim = sa; if (cur && wanted[0]) post('rect', { rect: wanted[0], aimed: true, gone: false }); }
    if (sel || area || lost) {
      const pr = ar ?? wanted[1], ss = `${pr ? pr.map(Math.round).join() : 'none'}|${lost ? 1 : 0}`;
      if (pr && !area && clearFor !== ss && now - clearAt > 120) { clearV = clearAbove(pr); clearFor = ss; clearAt = now; sentSel = ''; }
      if (ss !== sentSel) { sentSel = ss; post('rect', { rect: pr ?? null, aimed: false, gone: !!lost, ...(pr && !area ? { clear: clearV } : {}) }); }
    }
    const wk = w ? w.rect.map(Math.round).join() : '';
    if (w && workFor !== wk && now - workAt > 120) { workV = clearAbove(w.rect); workFor = wk; workAt = now; sentNotes = ''; }
    const hd = held as { id: number; at: [number, number] } | null, sn = `${gone.join()}|${wk}|${hd ? `${hd.id},${hd.at.map(Math.round)}` : ''}`;
    if ((notes.length || sentNotes) && sn !== sentNotes) { sentNotes = sn; post('noted', { gone, ...(w ? { work: { id: w.id, rect: w.rect, clear: workV } } : {}), ...(hd ? { held: hd } : {}) }); }
    if (cur || sel || area || lost || notes.length || springing || pops.size) raf = requestAnimationFrame(frame);
  };
  /** Draws now, in the task that changed what is drawn, not a frame later. */
  const run = () => { cancelAnimationFrame(raf); raf = 0; frame(performance.now()); };
  const pop = () => { if (reduced()) return; k = 1.035; kv = 0; last = 0; springing = performance.now(); };
  addEventListener('scroll', () => { scrolled = true; if (!raf) raf = requestAnimationFrame(frame); }, { capture: true, signal });
  addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(frame); }, { signal });

  // ---- steps: the marked parts and the controls in document order, one for each mark
  const stops = () => { const seen = new Set<string | null>(); return [...document.querySelectorAll(STOPS)].filter((e) => { const m = markOf(e); if (m) { if (seen.has(m)) return false; seen.add(m); } return !cover(e) && !!box(e); }); };
  const stepFrom = (dir: number, fresh: boolean) => {
    const all = stops(), c = cur ?? sel, here = fresh || !c || c.page ? null : levelOf(c);
    let to: Element | undefined;
    if (!here) to = dir > 0 ? all[0] : all[all.length - 1];
    else if (dir > 0) to = all.find((e) => e !== here && here.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
    else to = [...all].reverse().find((e) => e !== here && here.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING);
    const wrapped = !to && !!all.length;
    if (!to) to = dir > 0 ? all[0] : all[all.length - 1];
    return { to, wrapped };
  };
  const into = (el: Element) => { const t = getComputedStyle(el).display === 'contents' ? el.firstElementChild || el : el; t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };

  // ---- Studio asks
  const canScroll = (el: Element, dx: number, dy: number) => {
    const cs = getComputedStyle(el);
    return (!!dy && /auto|scroll/.test(cs.overflowY) && (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1)) || (!!dx && /auto|scroll/.test(cs.overflowX) && (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1));
  };
  let flung = 0;
  /** Scrolls what is under (x, y) by (dx, dy): the nearest thing that can scroll that way, else the page. Whether it moved. */
  const scrollBy = (x: number, y: number, dx: number, dy: number) => {
    let el: Element | null = document.elementFromPoint(x, y);
    while (el && !canScroll(el, dx, dy)) el = el.parentElement;
    const s = el && el !== document.documentElement && el !== document.body ? el : document.scrollingElement || document.documentElement;
    const [l, t] = [s.scrollLeft, s.scrollTop];
    s.scrollBy(dx, dy);
    return s.scrollLeft !== l || s.scrollTop !== t;
  };
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);
  const addrIn = (x: Record<string, unknown>): Addr | null => (Array.isArray(x?.marks) && Array.isArray(x.path)
    ? { marks: x.marks.filter((m): m is string => typeof m === 'string'), path: x.path.filter(finite), tag: str(x.tag, 24), text: str(x.text, 60) } : null);
  const offIn = (v: unknown) => (Array.isArray(v) && v.length === 4 && v.every(finite) ? v as Box : undefined);
  const entries = (v: unknown): Entry[] => (Array.isArray(v) ? v.slice(0, 24).flatMap((x: Record<string, unknown>) => { const a = addrIn(x); return a && finite(x.id) && finite(x.n) ? [{ ...a, id: x.id, n: x.n, off: offIn(x.off), el: null, hold: x.hold === true }] : []; }) : []);

  // ---- what Studio sends
  /** Whether `m` was one of pointing's, and if it was, does what it says. */
  const handle = (m: { type?: unknown; [k: string]: unknown }): boolean => {
    if (typeof m.type !== 'string' || !/^(aim|step|widen|pick|box|track|notes|clear|scroll|reveal)$/.test(m.type)) return false;
    const r = m.ring as Record<string, unknown> | null | undefined;   // the colours of Studio's room, read as data: three colours, or none
    ink = r && colour(r.mark) && colour(r.on) && colour(r.edge) ? [r.mark, r.on, r.edge] : null;   // (drawn within 300 ms: the next time the theme is read)
    const n = m.n;
    if (m.type === 'aim') {   // at a point, else where the pointer last was if it is still in this page (and "outside" if it is not)
      const p = finite(m.x) && finite(m.y) ? [m.x, m.y] : pointer();
      if (!p) { post('over', { n, outside: true, marks: [], element: null }); return true; }
      pt = { x: p[0], y: p[1] }; cur = unitAt(p[0], p[1]); sentAim = ''; run(); post('over', { n, ...answer(cur) });
    }
    else if (m.type === 'step') {
      const { to, wrapped } = stepFrom((m.dir as number) < 0 ? -1 : 1, !!m.fresh);
      pt = null; cur = to ? curOf(to) : null;
      if (to) into(to);
      sentAim = ''; run(); post('over', { n, ...answer(cur), wrapped });
    } else if (m.type === 'widen') {
      const c = finite(m.to) ? sel ?? cur : cur ?? sel;   // a level asked for is the note's: the selection, not what the pointer is over
      if (c && finite(m.to)) { c.page = m.to >= c.levels.length; c.i = Math.max(0, Math.min(m.to, c.levels.length - 1)); }
      else if (c && (m.dir as number) > 0) { if (!c.page && c.i + 1 < c.levels.length) c.i++; else c.page = true; }
      else if (c && c.page) { if (c.levels.length) c.page = false; }
      else if (c && c.i > 0) c.i--;
      sentAim = sentSel = ''; run(); post('over', { n, ...answer(c, undefined, true) });
    } else if (m.type === 'pick') {
      if (finite(m.x) && finite(m.y)) cur = unitAt(m.x, m.y);
      sel = cur ?? { levels: [], i: 0, page: true, key: { marks: [], path: [] } }; cur = null; area = null; lost = null; sentAim = sentSel = ''; pop();
      run(); post('picked', { n, ...answer(sel, undefined, true), view: view(sel) });
    } else if (m.type === 'box' && [m.x, m.y, m.w, m.h].every(finite)) {   // the outermost elements wholly inside it are caught
      const r = [m.x, m.y, m.w, m.h] as Box, caught = caughtIn(r), a = caught[0] ?? document.elementFromPoint(r[0] + r[2] / 2, r[1] + r[3] / 2), anchor = a && !cover(a) && rectOf(a) ? a : null;
      area = areaAt(r, anchor, caught); sel = null; cur = null; lost = null; sentAim = sentSel = ''; pop();
      const marks = new Set<string>();   // the marks of what lies wholly inside the box: a caught element's nearest marked part counts only when that part's own box is inside it too (else the element is a piece of something bigger, which the box only touches)
      for (const c of caught) {
        let p: Element | null = c;
        while (p && !markOf(p)) p = p.parentElement;
        const b = p && p !== c ? box(p) : null;
        if (p && (p === c || (b && wholly(b, r))) && drawn(p)) marks.add(markOf(p)!);
        if (!markOf(c)) markedUnder(c, (e) => { const k = box(e); return !!k && wholly(k, r) && drawn(e); }).forEach((m) => marks.add(m));   // a caught element with no mark of its own: the marked parts it holds are in the box too, when each one is shown and its own box is inside it (a menu kept hidden in the page is not what was boxed)
      }
      run();
      post('picked', { n, area: r, inside: [...marks].slice(0, 48), count: caught.length, ...(anchor ? { marks: marksOf(anchor), element: describe(anchor), path: pathOf(anchor) } : { marks: [], element: null }), rev: rev(), view: view(null) });
    } else if (m.type === 'track' && addrIn(m)) {   // a pick that was made before the page was drawn again, found by its address
      const a = addrIn(m)!, el = find(a), off = offIn(m.off);
      if (el && (off ? area?.anchor === el : sel && !sel.page && levelOf(sel) === el)) return true;   // it is there already (Studio says it again when it hears the app say ready): the chain it was walked up stays
      cur = null; sel = el && !off ? curOf(el) : null; area = null; lost = sel ? null : { ...a, off }; sentSel = ''; run();
    } else if (m.type === 'notes') {   // the notes whose pins are drawn on this page, and the one Studio is working on
      notes = entries(m.list); work = finite(m.work) ? m.work : 0; sentNotes = ''; workFor = ''; run();
    } else if (m.type === 'clear') { cur = null; if (!m.keep) { sel = null; area = null; lost = null; } sentAim = sentSel = ''; run(); }
    else if (m.type === 'scroll' && finite(m.x) && finite(m.y)) {   // a wheel, or a finger dragging; `fling` (px/ms): the finger let go moving, and the page goes on, slowing
      cancelAnimationFrame(flung);
      scrollBy(m.x, m.y, finite(m.dx) ? m.dx : 0, finite(m.dy) ? m.dy : 0);
      if (Array.isArray(m.fling) && finite(m.fling[0]) && finite(m.fling[1]) && !reduced()) {
        let vx = m.fling[0], vy = m.fling[1], t0 = performance.now();
        const glide = (t: number) => {
          const dt = Math.min(t - t0, 50); t0 = t;
          const f = Math.exp(-dt / 325); vx *= f; vy *= f;
          if (Math.hypot(vx, vy) < .02 || !scrollBy(m.x as number, m.y as number, vx * dt, vy * dt)) return;
          flung = requestAnimationFrame(glide);
        };
        flung = requestAnimationFrame(glide);
      }
    } else if (m.type === 'reveal') {   // into view (a note's, when it names one); `pad`: with this much of the bottom covered (a sheet over it), the element is brought above it
      const el = finite(m.note) ? notes.find((e) => e.id === m.note)?.el : area?.anchor ?? (sel && !sel.page ? levelOf(sel) : cur && !cur.page ? levelOf(cur) : null);
      if (!el) return true;
      into(el);
      const r = whole() ?? rectOf(el);
      if (r && finite(m.pad) && m.pad > 0) { const over = r[1] + r[3] - (innerHeight - m.pad) + 12; if (over > 0) scroller(el).scrollBy(0, Math.min(over, Math.max(0, r[1] - 8))); }
    }
    return true;
  };
  // a bare "." in the app (not in a field) is Studio's key for pointing, which it cannot hear while the app has the focus; with where the pointer is, which Studio cannot see over the app
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    if (e.key === '.' && !e.metaKey && !e.ctrlKey && !e.altKey && !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) post('key', { key: '.', at: pointer() });
  }, { signal });
  return {
    handle,
    stop: () => { life.abort(); cancelAnimationFrame(raf); cancelAnimationFrame(flung); dock?.remove(); sheet?.remove(); },
  };
}
