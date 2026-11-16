/**
 * The app's side of Studio's preview link in the prototype's two mock previews (the Harbour app, the mock website): what a real app's
 * `studio-bridge.tsx` does, version 2 (workspace/bridge.ts is Studio's side, and has the message list). It answers Studio's hello with its page
 * and `v: 2`, goes where it is asked, reloads when told, and can be pointed into: it draws the one outline itself, answers what is under a point,
 * steps through its marked parts, widens to the part around the one it has, and reports the box of what it outlines as it moves.
 *
 * A mark is one opaque string on `data-studio` (a website's section: `data-section`; its wrapper is `display: contents`, so its box is its children's).
 * The part under the pointer is the innermost marked element or control (a link, a button, a field, a heading, a menu item): a menu or a dialog
 * drawn outside every mark is a part with no marks. The app's revision is `data-studio-rev`, read from the page at each answer.
 *
 * `bridgeMain` is written as a function so it is checked like any code, and sent to the page as its own source: it uses nothing outside itself.
 */
function bridgeMain(base: string) {
  const SEL = '[data-studio],[data-section],a[href],button,input,select,textarea,summary,img,h1,h2,h3,h4,h5,h6,[role=button],[role=menuitem],[role=option],[role=tab],[role=link],[role=checkbox],[role=switch]';
  const MARKED = '[data-studio],[data-section]';
  const TRUST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const RING = { light: '#2f6fe4', dark: '#6aa1ff' };   // Kiln's focus blue, the only blue
  const IMPLICIT: Record<string, string> = { a: 'link', button: 'button', input: 'textbox', textarea: 'textbox', select: 'combobox', nav: 'navigation', table: 'table', form: 'form', ul: 'list', ol: 'list', li: 'listitem', img: 'img', main: 'main', section: 'region', summary: 'button', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading' };
  type Box = [number, number, number, number];
  type Cur = { levels: Element[]; i: number; page: boolean };
  const ancestors = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  let parentOrigin: string | null = null;
  for (const o of [ancestors && ancestors[0], document.referrer && new URL(document.referrer).origin]) if (o && TRUST.test(o)) { parentOrigin = o; break; }
  const at = () => (location.pathname.slice(base.length) || '/') + location.search;
  const tell = (type: string, extra?: Record<string, unknown>) => { if (parent !== window && parentOrigin) parent.postMessage({ source: 'studio-app', type, ...extra }, parentOrigin); };
  const norm = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();
  const markOf = (el: Element) => el.getAttribute('data-studio') || el.getAttribute('data-section');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- what a part is
  const union = (boxes: (Box | null)[]): Box | null => {
    const bs = boxes.filter((b): b is Box => !!b);
    return bs.length ? [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))] : null;
  };
  /** Its box in the page; for a wrapper that has none of its own (`display: contents`), its children's. */
  const box = (el: Element): Box | null => {
    if (getComputedStyle(el).display === 'contents') return union([...el.children].map(box));
    const r = el.getBoundingClientRect();
    return r.width || r.height ? [r.left, r.top, r.right, r.bottom] : null;
  };
  const withMark = (m: string) => [...document.querySelectorAll(MARKED)].filter((e) => markOf(e) === m);
  /** What it takes up: every element with its mark (a column is a cell in each row). */
  const rectOf = (el: Element): [number, number, number, number] | null => {
    const m = markOf(el), b = union((m ? withMark(m) : [el]).map(box));
    return b && [b[0], b[1], b[2] - b[0], b[3] - b[1]];
  };
  const describe = (el: Element) => {
    const tag = el.tagName.toLowerCase(), text = norm((el as HTMLElement).innerText ?? el.textContent), heading = el.querySelector('h1,h2,h3,h4,h5,h6');
    const name = el.getAttribute('aria-label') || el.getAttribute('alt') || (markOf(el) ? (text.length <= 48 ? text : norm(heading?.textContent)) : text.length <= 60 ? text : '');
    return { tag, role: el.getAttribute('role') || IMPLICIT[tag], name: name.slice(0, 80), text: text.slice(0, 200), rect: rectOf(el) };
  };
  const light = () => { const m = /(\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?/.exec(getComputedStyle(document.body).backgroundColor); return !m || (m[4] !== undefined && +m[4] === 0) || +m[1] * .3 + +m[2] * .59 + +m[3] * .11 > 128; };
  const scroller = (el: Element) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p; return document.scrollingElement || document.documentElement; };

  // ---- the part: the one pointed at (`cur`) and the one picked (`held`); the outline is on the first there is
  let cur: Cur | null = null, held: Cur | null = null, mode: 'aim' | 'picked' = 'aim', pt: { x: number; y: number } | null = null, sent = '', scrolled = false;
  let lost: { mark: string | null } | null = null;   // the picked part is not there (the page is being drawn again, or it was taken away): its mark is looked for until it is
  const chain = (unit: Element): Element[] => { const out = [unit]; for (let p = unit.parentElement; p; p = p.parentElement) if (markOf(p) && markOf(p) !== markOf(out[out.length - 1])) out.push(p); return out; };
  const levelOf = (c: Cur) => c.levels[c.i];
  const marksOf = (c: Cur) => (c.page ? [] : c.levels.slice(c.i).map(markOf).filter((m): m is string => !!m));
  const live = (c: Cur) => { if (c.page) return true; const el = levelOf(c); if (el.isConnected) return true; const m = markOf(el); const again = m && withMark(m)[0]; if (again) { c.levels = chain(again); c.i = 0; return true; } return false; };
  const answer = (c: Cur | null, extra?: Record<string, unknown>) => {
    const el = c && !c.page && levelOf(c), outer = c && !c.page && c.levels.slice(c.i + 1).find(markOf);
    const d = el && describe(el), w = outer && describe(outer);
    const rev = document.querySelector('[data-studio-rev]')?.getAttribute('data-studio-rev') || undefined;
    return { marks: c ? marksOf(c) : [], element: d && d.rect ? d : null, within: w ? { tag: w.tag, role: w.role, name: w.name } : undefined, rev, ...extra };
  };
  const view = (c: Cur | null) => { const s = c && !c.page ? scroller(levelOf(c)) : document.scrollingElement; return { w: innerWidth, h: innerHeight, scroll: [s ? s.scrollLeft : 0, s ? s.scrollTop : 0], theme: light() ? 'light' : 'dark' }; };
  const unitAt = (x: number, y: number): Cur | null => { const el = document.elementFromPoint(x, y)?.closest(SEL); return el ? { levels: chain(el), i: 0, page: false } : null; };

  // ---- the outline: one element, click-through, placed by transform; its opacity fades and nothing else is animated but the pick's settle (a spring)
  let ring: HTMLElement | null = null, k = 1, kv = 0, springing = 0, raf = 0, shown = '';
  const outline = () => {
    if (ring) return ring;
    const css = document.createElement('style');
    css.textContent = '.__sp{position:fixed;left:0;top:0;z-index:2147483647;box-sizing:border-box;pointer-events:none;border:2px solid var(--sp);opacity:0;will-change:transform,opacity;transition:opacity .09s ease .09s}.__sp[data-on]{opacity:1;transition:opacity .12s ease}.__sp::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--sp);opacity:.1;transition:opacity .12s ease}.__sp[data-state=picked]::before{opacity:0}@media (prefers-reduced-motion:reduce){.__sp,.__sp[data-on],.__sp::before{transition:none}}';
    ring = document.createElement('div'); ring.className = '__sp'; ring.setAttribute('aria-hidden', 'true');
    document.head.append(css); document.body.append(ring);
    return ring;
  };
  const settle = (now: number, last: number) => {   // critically damped, response .3s (Kiln.motion's spring)
    const w = 2 * Math.PI / .3, dt = Math.min((now - last) / 1000, .05);
    kv += (-w * w * (k - 1) - 2 * w * kv) * dt; k += kv * dt;
    if (Math.abs(k - 1) < .0005 && Math.abs(kv) < .01) { k = 1; kv = 0; springing = 0; } else springing = now;
    return now;
  };
  const place = (c: Cur | null, state: 'aim' | 'picked') => {
    const o = outline(), el = c && !c.page && levelOf(c), r = el ? rectOf(el) : null;
    if (!el || !r) { o.removeAttribute('data-on'); shown = ''; return null; }
    // the ring stands 4px off the part; where the part is flush with the page's edge (a section across it) the ring stays inside, so it still shows
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    const l = r[0] >= 0 ? Math.max(r[0] - 4, 0) : r[0] - 4, t = r[1] >= 0 ? Math.max(r[1] - 4, 0) : r[1] - 4;
    const rt = r[0] + r[2] <= W ? Math.min(r[0] + r[2] + 4, W) : r[0] + r[2] + 4, bt = r[1] + r[3] <= H ? Math.min(r[1] + r[3] + 4, H) : r[1] + r[3] + 4;
    const key = [l, t, rt, bt, state, k].join();
    if (key !== shown) {
      shown = key;
      o.style.setProperty('--sp', light() ? RING.light : RING.dark);
      o.style.borderRadius = `${(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) + 4}px`;
      o.style.width = `${rt - l}px`; o.style.height = `${bt - t}px`;
      o.style.transform = `translate3d(${l}px,${t}px,0) scale(${k})`;
      o.dataset.state = state;
    }
    o.setAttribute('data-on', '');
    return r;
  };
  let last = 0;
  const frame = (now: number) => {
    raf = 0;
    if (springing) last = settle(now, last || now - 16);
    if (scrolled && cur && !cur.page && mode === 'aim' && pt) {   // what is under a pointer that has not moved changes as the page scrolls
      const u = unitAt(pt.x, pt.y);
      if (!u || levelOf(u) !== levelOf(cur)) { cur = u; tell('over', answer(u, { n: 0 })); }
    }
    scrolled = false;
    if (!cur && !held && lost?.mark) {   // a picked part that was not found: it may be drawn by now
      const m = withMark(lost.mark)[0];
      if (m) { held = { levels: chain(m), i: 0, page: false }; lost = null; }
    }
    const c = cur ?? held;
    if (c && !live(c)) { if (c === cur) cur = null; else { lost = { mark: markOf(levelOf(c)) }; held = null; } }
    const drawn = cur ?? held, r = place(drawn, cur ? 'aim' : 'picked'), sig = r ? r.map(Math.round).join() : 'none';
    if (sig !== sent) { sent = sig; tell('rect', { rect: r, aimed: !!cur, gone: !!lost }); }
    if (cur || held || lost?.mark || springing) raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const pop = () => { if (reduced()) return; k = 1.035; kv = 0; last = 0; springing = performance.now(); };
  addEventListener('scroll', () => { scrolled = true; run(); }, true);
  addEventListener('resize', run);

  // ---- steps: the marked parts in document order, one for each mark
  const parts = () => { const seen = new Set<string | null>(); return [...document.querySelectorAll(MARKED)].filter((e) => { const m = markOf(e); if (seen.has(m) || !box(e)) return false; seen.add(m); return true; }); };
  const stepFrom = (dir: number, fresh: boolean) => {
    const all = parts(), here = fresh ? null : cur && !cur.page ? levelOf(cur) : held && !held.page ? levelOf(held) : null;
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
  const finite = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
  addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== parent || !TRUST.test(e.origin) || !m || m.source !== 'studio') return;
    if (m.type === 'hello') { parentOrigin = e.origin; tell('ready', { path: at(), v: 2 }); return; }
    if (e.origin !== parentOrigin) return;
    const n = m.n;
    if (m.type === 'navigate') { if (typeof m.path === 'string' && m.path[0] === '/' && m.path[1] !== '/') location.href = base + m.path; }
    else if (m.type === 'refresh') location.reload();
    else if (m.type === 'aim' && finite(m.x) && finite(m.y)) { pt = { x: m.x, y: m.y }; mode = 'aim'; cur = unitAt(m.x, m.y); sent = ''; tell('over', { n, ...answer(cur) }); run(); }
    else if (m.type === 'step') {
      const { to, wrapped } = stepFrom(m.dir < 0 ? -1 : 1, !!m.fresh);
      pt = null; mode = 'aim'; cur = to ? { levels: chain(to), i: 0, page: false } : null;
      if (to) into(to);
      sent = ''; tell('over', { n, ...answer(cur), wrapped }); run();
    } else if (m.type === 'widen') {
      const c = cur ?? held;
      if (c && m.dir > 0) { if (!c.page && c.i + 1 < c.levels.length) c.i++; else c.page = true; }
      else if (c && c.page) c.page = false;
      else if (c && c.i > 0) c.i--;
      sent = ''; tell('over', { n, ...answer(c) }); run();
    } else if (m.type === 'pick') {
      if (finite(m.x) && finite(m.y)) cur = unitAt(m.x, m.y);
      held = cur; cur = null; mode = 'picked'; lost = null; sent = ''; pop();
      tell('picked', { n, ...answer(held), view: view(held) }); run();
    } else if (m.type === 'track' && Array.isArray(m.marks)) {   // a pick that was made before the page was drawn again: by its mark, else (a part with none: a menu) by where it was
      const mark = typeof m.marks[0] === 'string' ? m.marks[0] : null, el = mark ? withMark(mark)[0] : null, u = !el && Array.isArray(m.at) && finite(m.at[0]) && finite(m.at[1]) ? unitAt(m.at[0], m.at[1]) : null;
      cur = null; held = el ? { levels: chain(el), i: 0, page: false } : u; lost = held ? null : { mark }; sent = ''; run();
    } else if (m.type === 'clear') { cur = null; if (!m.keep) { held = null; lost = null; } sent = ''; run(); }
    else if (m.type === 'scroll' && finite(m.x) && finite(m.y)) {
      const dx = finite(m.dx) ? m.dx : 0, dy = finite(m.dy) ? m.dy : 0;
      let el: Element | null = document.elementFromPoint(m.x, m.y);
      while (el && !canScroll(el, dx, dy)) el = el.parentElement;
      (el && el !== document.documentElement && el !== document.body ? el : document.scrollingElement || document.documentElement).scrollBy(dx, dy);
    } else if (m.type === 'reveal') { const c = cur ?? held; if (c && !c.page) into(levelOf(c)); }
  });
  // a bare "." in the app (not in a field) is Studio's key for pointing, which it cannot hear while the app has the focus; with where the pointer is, which Studio cannot see over the app
  let over: [number, number] | null = null;
  addEventListener('pointermove', (e) => { over = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    if (e.key === '.' && !e.metaKey && !e.ctrlKey && !e.altKey && !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) tell('key', { key: '.', at: over });
  });
  addEventListener('DOMContentLoaded', () => tell('ready', { path: at(), v: 2 }));
}

/** The script a mock preview page carries. `base`: where the preview's pages are served from (its paths are told to Studio without it). */
export const previewBridge = (base: string) => `<script>(${bridgeMain.toString()})(${JSON.stringify(base)})</script>`;

/** A short stand-in for a manifest's revision: the same text gives the same hash. */
export const revOf = (text: string) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
