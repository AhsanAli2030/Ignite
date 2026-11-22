import fs from 'node:fs';
import path from 'node:path';
// Reads its parts from this folder and writes the bundle to ../project/components, so it runs from a checkout of the repo (node design/kiln/tools/mkbundle.mjs).
const here = import.meta.dirname;
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const icons = JSON.parse(read('ph-light.json'));
const cinder = read('cinder-runtime.js');
const write = read('write-runtime.js');
const motion = read('motion-runtime.js');
const js = `/* Kiln v3 runtime: the Phosphor Light icon sprite, tooltips, Cinder and the specimen helper. No React, no network. */
(function () {
  var ICONS = ${JSON.stringify(icons)};
  var NS = 'http://www.w3.org/2000/svg';
  function sprite() {
    if (document.getElementById('k-sprite')) return;
    var s = document.createElementNS(NS, 'svg');
    s.id = 'k-sprite'; s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    s.innerHTML = Object.keys(ICONS).map(function (n) { return '<symbol id="ph-' + n + '" viewBox="0 0 256 256">' + ICONS[n] + '</symbol>'; }).join('');
    document.body.insertBefore(s, document.body.firstChild);
  }
  function icon(name, cls) { return '<svg class="k-i' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#ph-' + name + '"/></svg>'; }

  /* Tooltips on [data-tip] (and optional data-tip-kbd). The first waits 500ms; neighbours open at once;
     the one being left disappears at once. Use aria-disabled, not disabled, on a control whose tooltip explains why it is off. */
  var tip = null, showTimer = 0, openFor = null, pendingFor = null, lastClosed = 0;
  function tipEl() {
    if (!tip) { tip = document.createElement('div'); tip.className = 'k-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'k-tip'; document.body.appendChild(tip); }
    return tip;
  }
  function place(el) {
    var t = tipEl(), r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight, gap = 6;
    var below = r.top < h + gap + 8;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    t.style.left = left + 'px';
    t.style.top = (below ? r.bottom + gap : r.top - h - gap) + 'px';
    t.style.setProperty('--k-origin', (r.left + r.width / 2 - left) + 'px ' + (below ? 'top' : 'bottom'));
  }
  function show(el, instant) {
    var t = tipEl(), kbd = el.getAttribute('data-tip-kbd');
    t.textContent = el.getAttribute('data-tip') || el.textContent.trim();
    if (kbd) {                                   // one cap per key: "⇧⌘T" → ⇧ ⌘ T, "Esc" stays whole, spaces or + separate keys
      var g = document.createElement('span'); g.className = 'k-kbds';
      kbd.split(/[\s+]+/).forEach(function (tok) {
        var keys = []; while (tok.length > 1 && '⌘⇧⌥⌃'.indexOf(tok[0]) >= 0) { keys.push(tok[0]); tok = tok.slice(1); }
        if (tok) keys.push(tok);
        keys.forEach(function (key) { var k = document.createElement('span'); k.className = 'k-kbd'; k.textContent = key; g.appendChild(k); });
      });
      t.appendChild(g);
    }
    if (instant) t.setAttribute('data-instant', ''); else t.removeAttribute('data-instant');
    place(el); el.setAttribute('aria-describedby', 'k-tip'); openFor = el;
    requestAnimationFrame(function () { if (openFor === el) t.setAttribute('data-open', ''); });   // hidden in the same frame: it never opens
    watch();
  }
  function watch() {   // while a tooltip is open: its trigger gone, hidden, or no longer under the pointer or focused takes it away
    if (watch.on) return; watch.on = true;
    (function loop() {
      var el = openFor;
      if (!el) { watch.on = false; return; }
      if (!el.isConnected || !el.getClientRects().length || !(el.matches(':hover') || el.matches(':focus-visible') || el.contains(document.activeElement) && el.matches(':focus-within'))) { hide(); watch.on = false; return; }
      requestAnimationFrame(loop);
    })();
  }
  function hide() {
    clearTimeout(showTimer);
    if (!openFor) return;
    openFor.removeAttribute('aria-describedby'); openFor = null; lastClosed = Date.now();
    var t = tipEl(); t.setAttribute('data-instant', ''); t.removeAttribute('data-open');
  }
  /* [data-trunc]: text cut off (an ellipsis on one line, or a line clamp) shows its full text as a tooltip, only while it is actually cut. */
  function tipTarget(node) {
    var el = node.closest && node.closest('[data-tip], [data-trunc]');
    if (el && !el.hasAttribute('data-tip') && el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) return null;
    return el;
  }
  function bindTips() {
    if (bindTips.done) return; bindTips.done = true;
    document.addEventListener('pointerover', function (e) {
      var el = tipTarget(e.target);
      if (!el || el === openFor) return;
      var warm = openFor || Date.now() - lastClosed < 400;
      hide(); clearTimeout(showTimer);
      if (warm) show(el, true); else { pendingFor = el; showTimer = setTimeout(function () { pendingFor = null; if (el.isConnected) show(el, false); }, 500); }
    });
    document.addEventListener('pointerout', function (e) {
      var el = e.target.closest && e.target.closest('[data-tip], [data-trunc]');
      if (el && el === pendingFor && !el.contains(e.relatedTarget)) { clearTimeout(showTimer); pendingFor = null; }   // left before the delay ended: never opens
      if (el && el === openFor && !el.contains(e.relatedTarget)) hide();
    });
    document.addEventListener('focusin', function (e) {
      var el = tipTarget(e.target);
      if (el && el.matches(':focus-visible')) { hide(); show(el, false); }
    });
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    // a scroll takes a tooltip (open, or waiting to open) away when it moves its trigger: the page's own scroll, or one of something the trigger is in. Another part of the
    // page scrolling by itself (the conversation following what Studio writes, beside the plan) leaves it
    window.addEventListener('scroll', function (e) { var el = openFor || pendingFor, at = e.target; if (el && (!at.contains || at.contains(el))) hide(); }, true);
  }

  /* Specimens: write the dark pane once; spec() adds the same pane in light. */
  function spec() {
    var panes = document.querySelectorAll('.k-spec > [data-theme]');
    if (panes.length !== 1) return;
    var c = panes[0].cloneNode(true); c.setAttribute('data-theme', 'light');
    var lab = c.querySelector('.k-spec__theme'); if (lab) lab.textContent = 'Light';
    c.querySelectorAll('[id],[for],[aria-describedby]').forEach(function (el) { el.removeAttribute('id'); el.removeAttribute('for'); el.removeAttribute('aria-describedby'); });
    c.querySelectorAll('[name]').forEach(function (el) { el.setAttribute('name', el.getAttribute('name') + '-light'); });
    panes[0].parentNode.appendChild(c);
  }

  /* A state swap in place, such as Approve to Approved: blur out, change, blur in. */
  function swap(btn, html) {
    var label = btn.querySelector('.k-btn__label') || btn;
    btn.setAttribute('data-swapping', '');
    setTimeout(function () { label.innerHTML = html; requestAnimationFrame(function () { btn.removeAttribute('data-swapping'); }); }, 200);
  }

${motion}
${cinder}
${write}
  /* Segmented: Tab reaches the group, arrow keys (and Home, End) move between its items. A group that switches a value
     presses the item it moves to; a group of links (items with data-go, or data-seg-nav on the group) only moves focus. */
  function bindSeg() {
    document.addEventListener('keydown', function (e) {
      var it = e.target.closest && e.target.closest('.k-seg__item'); if (!it || e.altKey || e.metaKey || e.ctrlKey) return;
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -99, End: 99 }[e.key]; if (!d) return;
      var seg = it.closest('.k-seg'), items = [].slice.call(seg.querySelectorAll('.k-seg__item')).filter(function (x) { return !x.disabled && x.getAttribute('aria-disabled') !== 'true' && x.getClientRects().length; });
      var i = items.indexOf(it), n = d === -99 ? 0 : d === 99 ? items.length - 1 : (i + d + items.length) % items.length, to = items[n];
      if (!to || to === it) return;
      e.preventDefault(); to.focus();
      if (!seg.hasAttribute('data-seg-nav') && !to.hasAttribute('data-go')) to.click();
    });
  }
  /* Whether the last thing the person did was a key. A change a key made does not animate (a menu, the pill, a pane, the Simple/Technical swap):
     keys are for people who do it often. A press puts it back. */
  var byKey = false;
  document.addEventListener('keydown', function () { byKey = true; }, true);
  document.addEventListener('pointerdown', function () { byKey = false; }, true);

  /* Segmented pill. The selected item's raised surface is one element that slides (transform only, dur-press) to the item that becomes selected;
     an interrupted slide goes on from where the pill is drawn. From a key, and for the first placement, it is just there; under reduced motion it
     fades onto the next item. Kiln.seg(group) adds the pill if there is none; groups already on the page are bound at boot (React renders its own pill). */
  var segs = new ResizeObserver(function (list) {
    list.forEach(function (e) { if (!e.target.isConnected) segs.unobserve(e.target); else segPlace(e.target, false); });
  });
  function segPlace(seg, slide) {
    var th = seg.__thumb, it = seg.querySelector('.k-seg__item[aria-pressed="true"], .k-seg__item[aria-selected="true"]');
    if (!th) return;
    if (!it || !it.offsetWidth) { th.style.opacity = '0'; th.__w = 0; return; }
    var x = it.offsetLeft, y = it.offsetTop, w = it.offsetWidth, h = it.offsetHeight, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var seen = th.__w > 0 && th.style.opacity !== '0', moved = !th.__to || th.__to !== x + ',' + y + ',' + w;
    th.__to = x + ',' + y + ',' + w;
    var t = getComputedStyle(th).transform, m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();   // where it is drawn now (read before the transition is stopped)
    th.style.transition = 'none';
    if (slide && seen && !still && moved) {
      th.style.width = w + 'px'; th.style.height = h + 'px';
      th.style.transform = 'translate(' + m.e + 'px,' + m.f + 'px) scaleX(' + (th.__w * m.a / w) + ')';
      void th.offsetWidth;
      th.style.transition = '';
      th.style.transform = 'translate(' + x + 'px,' + y + 'px) scaleX(1)';
    } else {
      th.style.width = w + 'px'; th.style.height = h + 'px';
      th.style.transform = 'translate(' + x + 'px,' + y + 'px) scaleX(1)';
      if (still && slide && seen && moved) th.style.opacity = '0';
      void th.offsetWidth;
      th.style.transition = ''; th.style.opacity = '';
    }
    th.__w = w;
  }
  function segBind(seg) {
    if (seg.__thumb) return;
    var th = seg.querySelector(':scope > .k-seg__thumb');
    if (!th) { th = document.createElement('span'); th.className = 'k-seg__thumb'; th.setAttribute('aria-hidden', 'true'); seg.insertBefore(th, seg.firstChild); }
    seg.__thumb = th; th.__w = 0;
    seg.setAttribute('data-thumb', '');
    segPlace(seg, false);
    segs.observe(seg);
  }
  new MutationObserver(function (list) {
    var hit = [];
    list.forEach(function (r) { var g = r.target.closest && r.target.closest('.k-seg'); if (g && g.__thumb && hit.indexOf(g) < 0) hit.push(g); });
    hit.forEach(function (g) { segPlace(g, !byKey); });
  }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['aria-pressed', 'aria-selected'] });

  /* Crossfade: change() is made at the trough of a dip: every [data-k-fade] region (only the ones whose content changes) blurs by 2px and dips to .4,
     and they come back as it lands (Simple to Technical). The regions stay live, so nothing is locked out. Every change asked for is made, in the order
     asked: one asked before the trough waits for it (they land together); one asked after turns the fade round from where it is and lands at the next
     trough; an instant one makes the changes waiting first. options.regions: elements that take part for this change alone (the sides swapping under
     reduced motion). */
  var fade = { timer: 0, slow: 0, changes: [], temp: [], rise: 0, soon: 0, live: [] };
  function fadeDone() {
    if (fade.timer || document.documentElement.hasAttribute('data-k-fading')) return;
    fade.temp.forEach(function (e) { e.removeAttribute('data-k-fade'); });
    fade.temp = [];
  }
  function fadeMake() { var q = fade.changes; fade.changes = []; q.forEach(function (f) { f(); }); }
  /* The rise begins from a quiet frame: the change is made at the start of a frame, which draws it (render, layout, paint), and the rise begins in the frame
     after, so the work of a change lands in the dip, where it is hidden, and never in the 100 ms of the rise, where one long frame is a pop. (A page nobody is
     looking at draws no frames: the timer lets it go.) */
  function afterPaint(fn) {
    var done = false, go = function () { if (!done) { done = true; fn(); } };
    requestAnimationFrame(go);
    setTimeout(go, 500);
  }
  /* The change is made when the dip has done about 96% of its depth: the rest of an ease-out is its tail, which is not seen, and a frame drawn in it (within
     .01 of the trough, from 75 ms) has to come after the change or the work of the change is time the region holds at the trough. So it is made at the start
     of the first frame that is TROUGH ms into the dip (a frame, not a timer: a timer that runs late would have such a frame come first), and the frame that
     draws it is one of the dip's own, never in the tail. */
  var TROUGH = 56;
  function land() { fade.timer = 0; clearTimeout(fade.slow); fadeMake(); rise(); }
  function wait() {
    /* (t0: the time the dip's animations were given to start at, in glide) */
    var t0 = document.timeline.currentTime != null ? document.timeline.currentTime : performance.now(), tick = function (t) { if (t - t0 < TROUGH) fade.timer = requestAnimationFrame(tick); else land(); };
    fade.timer = requestAnimationFrame(tick);
    fade.slow = setTimeout(function () { if (fade.timer) { cancelAnimationFrame(fade.timer); land(); } }, 300);   // (a page nobody is looking at draws no frames)
  }
  /* The regions (and their own ::before and ::after: the veil that stands in for a map's dip) go from where they are drawn to where the page puts them once
     change() has been made, by Web Animations that all have the one start time. A CSS transition starts when the compositor is ready for it, and for a region
     that has had no animation yet (the panel made in the swap, drawn at the trough) that is a frame after the others: for that frame it sat below the thread.
     An animation that has its start time is never pending, so every region draws its first frame in the same frame, wherever it comes from, and one that is
     turned round (a dip asked for in a rise) goes on from the value it is drawn at. No CSS transition runs under them (data-k-gliding, in the sheet). The time
     and the curve are the dip's own (--dur-hover, --ease-out, which the transition on [data-k-fade] uses). */
  function seen(p) { var s = getComputedStyle(p[0], p[1]); return { opacity: s.opacity, filter: s.filter }; }
  function glide(els, change) {
    var root = document.documentElement, t = document.timeline.currentTime, css = getComputedStyle(root), d = css.getPropertyValue('--dur-hover').trim(), parts = [];   // (d: a time, as the sheet has it, 120ms or .12s)
    els.forEach(function (e) { ['', '::before', '::after'].forEach(function (p) { parts.push([e, p]); }); });
    var from = parts.map(seen);
    fade.live.forEach(function (a) { a.cancel(); });
    root.setAttribute('data-k-gliding', '');
    change();
    var to = parts.map(seen);
    root.removeAttribute('data-k-gliding');
    fade.live = [];
    parts.forEach(function (p, i) {
      var x = {}, y = {};
      ['opacity', 'filter'].forEach(function (k) { if (from[i][k] !== to[i][k]) { x[k] = from[i][k]; y[k] = to[i][k]; } });   // (only what changes: a map under its veil and a region inside a region do not dip, and under reduced motion there is no blur)
      if (!Object.keys(x).length) return;
      var a = p[0].animate([x, y], { duration: parseFloat(d) * (/ms$/.test(d) ? 1 : 1000), easing: css.getPropertyValue('--ease-out').trim(), pseudoElement: p[1] || null });
      if (t != null) a.startTime = t;
      fade.live.push(a);
    });
  }
  function regions() { return [].slice.call(document.querySelectorAll('[data-k-fade]')); }
  /* The change is made, the rise has not begun (fade.rise counts the rises asked for: only the last one begins). */
  function rise() {
    var n = ++fade.rise;
    afterPaint(function () {
      if (n !== fade.rise || fade.soon) return;
      fade.rise = 0;
      if (!fade.timer) glide(regions(), function () { document.documentElement.removeAttribute('data-k-fading'); });
      setTimeout(fadeDone, 160);   // once the page has drawn the change (the regions are let go after they are back)
    });
  }
  function crossfade(change, o) {
    var root = document.documentElement, extra = (o && o.regions) || [];
    if ((o && o.instant) || (!extra.length && !document.querySelector('[data-k-fade]'))) { cancelAnimationFrame(fade.timer); clearTimeout(fade.slow); fade.timer = 0; cancelAnimationFrame(fade.soon); fade.soon = 0; fade.rise = 0; if (root.hasAttribute('data-k-fading')) glide(regions(), function () { root.removeAttribute('data-k-fading'); }); fadeMake(); change(); fadeDone(); return; }
    extra.forEach(function (e) { if (!e.hasAttribute('data-k-fade')) { e.setAttribute('data-k-fade', ''); fade.temp.push(e); } });
    fade.changes.push(change);
    var dip = function () { root.setAttribute('data-k-fading', ''); };
    glide(regions(), dip);   // the dip too is one start time for every region (a map's veil, never animated yet, began its CSS transition a frame or two late, and the change was made before it drew: .6 in one frame); asked in the middle of a rise, it goes down from where the regions are drawn
    if (fade.timer || fade.soon) return;
    // the regions are already at the trough (the change before this one is made, they have not begun to rise): this one lands on the next frame, not after a dip of its own
    if (fade.rise) { fade.soon = requestAnimationFrame(function () { fade.soon = 0; fadeMake(); rise(); }); return; }
    wait();
  }
  /* A group drawn after boot (a script wrote it) has no pill yet: it gets one the first time the pointer or focus reaches it, before anything is pressed. */
  ['pointerover', 'focusin'].forEach(function (t) {
    document.addEventListener(t, function (e) { var g = e.target.closest && e.target.closest('.k-seg'); if (g && !g.__thumb) segBind(g); }, true);
  });
  function boot() { sprite(); bindTips(); bindSeg(); [].forEach.call(document.querySelectorAll('.k-seg'), function (g) { if (!g.querySelector(':scope > .k-seg__thumb')) segBind(g); }); cinderAll(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.Kiln = { version: 3, icons: Object.keys(ICONS), icon: icon, sprite: sprite, spec: spec, swap: swap, tooltips: bindTips, motion: Motion, seg: segBind, crossfade: crossfade, byKey: function () { return byKey; }, cinder: { mount: cMount, all: cinderAll, settle: cSettle, live: cLive }, write: kWrite };
})();
`;
if (/<\/script|<!--/i.test(js)) throw new Error('forbidden sequence in bundle.js');
fs.writeFileSync(path.join(here, '../project/components/bundle.js'), js);
console.log('bundle.js', js.length);
