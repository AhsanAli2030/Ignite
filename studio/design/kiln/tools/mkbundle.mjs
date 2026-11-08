import fs from 'node:fs';
const icons = JSON.parse(fs.readFileSync('shot/ph-light.json', 'utf8'));
const cinder = fs.readFileSync('shot/cinder-runtime.js', 'utf8');
const write = fs.readFileSync('shot/write-runtime.js', 'utf8');
const motion = fs.readFileSync('shot/motion-runtime.js', 'utf8');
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
    window.addEventListener('scroll', hide, true);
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
  function boot() { sprite(); bindTips(); bindSeg(); cinderAll(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.Kiln = { version: 3, icons: Object.keys(ICONS), icon: icon, sprite: sprite, spec: spec, swap: swap, tooltips: bindTips, motion: Motion, cinder: { mount: cMount, all: cinderAll, settle: cSettle, live: cLive }, write: kWrite };
})();
`;
if (/<\/script|<!--/i.test(js)) throw new Error('forbidden sequence in bundle.js');
fs.writeFileSync('kiln3/project/components/bundle.js', js);
console.log('bundle.js', js.length);
