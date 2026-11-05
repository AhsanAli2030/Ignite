  /* ---------------- Cinder: Studio's signature, a coal in pixel art ----------------
     <span class="k-cinder" data-cinder="mark|portrait" data-mood="idle|listening|working|done|help|asleep" data-scale="1"></span>
     Optional: data-cinder-listen="<selector>" (looks up while someone types there), data-label (makes it an image for screen readers).
     Moods change by setting data-mood. One shared ticker at 9 frames a second; off-screen and hidden tabs pause. */
  var C_PORTRAIT = [
    '........OOOOOO..........', '......OOHHHLLLOO........', '....OOHHLLLLLLMMOOO.....', '...OHHLLLLLLLMMMMMMOO...',
    '..OHLLLLLLLLMMMMMMMMMO..', '..OHLLLLLLLMMMMMMkMMMO..', '.OHLLLLLLMMMMMMMkkMMMMO.', '.OLLLLLMMMMMMMMMMkMMMMO.',
    '.OLLLMeeeMMMMMMeeeMMMDO.', 'OLLLMMMMMMMMMMMMMMMMMDDO', 'OLLMMMMMMMMMMMMMMMMMDDDO', 'OLMMkMMMMMMMMMMMMMMDDDDO',
    'OMMMkkMMMMMMMMMMMMkDDDDO', 'OMMMMkMMMMMMMMMMMkkDDDDO', '.OMMMMMMMMMMMMMMMDDDDDO.', '.OMMMMMMMMMMMMMDDDDDDDO.',
    '..OODDDDDDDDDDDDDDDDOO..', '....OOOOOOOOOOOOOOOO....', '......ssssssssssss......'];
  var C_MARK = [
    '.....OOOOO......', '...OOHHLLMOO....', '..OHLLLLMMMMOO..', '.OHLLLLMMMMMkMO.', '.OLLLMMMMMMMkMO.', 'OLLeeMMMMMeeMMDO',
    'OLMMMMMMMMMMMDDO', 'OMMkMMMMMMMMDDDO', 'OMMkkMMMMMMkDDDO', '.OMMMMMMMMMDDDO.', '..OODDDDDDDDOO..', '....OOOOOOOO....'];
  var C_EYES = { portrait: { y: 8, l: [6, 7, 8], r: [15, 16, 17] }, mark: { y: 5, l: [3, 4], r: [10, 11] } };
  var C_BODY = { O: '#141416', H: '#74747b', L: '#5a5a61', M: '#46464c', D: '#333338', s: 'rgba(0,0,0,.45)' };   /* one step lighter than the stage so idle reads on dark */
  var C_MOOD = { idle: { k: '#2a2a2e', e: '#8a3f17' }, listening: { k: '#3a2216', e: '#ff8a4c' }, help: { k: '#2a2a2e', e: '#b0552a' }, asleep: { k: '#222226', e: null } };
  var C_HEAT = ['#fff3d1', '#ffb020', '#ff8a1f', '#ff5a00', '#c2410c'];
  var C_COOL = ['#fff3d1', '#ffe2a0', '#ffb020', '#ff8a1f', '#e0631a', '#a8481a', '#6e3a22', '#4a3328', '#3a3330'];
  function cHash(x, y, t) { return ((x * 73856093) ^ (y * 19349663) ^ (t * 83492791)) >>> 0; }
  function cShade(hex, f) { var n = parseInt(hex.slice(1), 16); return '#' + ((1 << 24) | (((n >> 16) * f) << 16) | ((((n >> 8) & 255) * f) << 8) | ((n & 255) * f | 0)).toString(16).slice(1); }
  var C_DITHERED = (function () {
    var m = C_PORTRAIT.map(function (r) { return r.split(''); });
    for (var y = 0; y < m.length; y++) {
      var row = m[y], lastL = row.lastIndexOf('L'), firstD = row.indexOf('D');
      if (lastL > 0 && row[lastL + 2] === 'M' && y % 2 === 0) row[lastL + 2] = 'L';
      if (lastL > 0 && row[lastL + 1] === 'M' && y % 2 === 1 && row[lastL + 3] === 'M') row[lastL + 3] = 'L';
      if (firstD > 2 && y < m.length - 3 && row[firstD - 2] === 'M' && y % 2 === 1) row[firstD - 2] = 'D';
    }
    return m.map(function (r) { return r.join(''); });
  })();

  function cFrame(c, t) {
    var kind = c.kind, mood = c.typing ? 'listening' : c.mood;
    var map = (kind === 'portrait' ? C_DITHERED : C_MARK).map(function (r) { return r.split(''); });
    var W = map[0].length, E = C_EYES[kind], eyes = E.l.concat(E.r), i, x, y;
    for (i = 0; i < eyes.length; i++) map[E.y][eyes[i]] = 'M';
    var calm = mood === 'idle' || mood === 'listening';
    var blink = calm && !c.hover && t % 44 >= 42;
    var lx = calm ? c.look[0] : 0, ly = calm ? c.look[1] : 0;
    if (mood !== 'asleep' && !blink) {
      for (i = 0; i < eyes.length; i++) map[E.y + ly][eyes[i] + lx] = 'e';
      if (mood === 'listening' || c.hover) for (i = 0; i < eyes.length; i++) map[E.y + ly - 1][eyes[i] + lx] = 'e';
      if (mood === 'help') { map[E.y][E.l[0]] = 'M'; map[E.y + 1][E.l[0]] = 'e'; map[E.y][E.r[E.r.length - 1]] = 'M'; map[E.y + 1][E.r[E.r.length - 1]] = 'e'; }
    }
    var done = mood === 'done', dt = Math.min(t - c.t0, 18), out = '';
    for (y = 0; y < map.length; y++) for (x = 0; x < W; x++) {
      var ch = map[y][x]; if (ch === '.') continue;
      var col = C_BODY[ch];
      if (ch === 'k') col = mood === 'working' ? C_HEAT[1 + (cHash(x, y, t >> 1) % 4)] : done ? (dt < 10 ? C_HEAT[Math.min(4, (dt / 3) | 0)] : C_MOOD.idle.k) : C_MOOD[mood].k;
      if (ch === 'e') col = mood === 'working' ? (cHash(x, y, t) % 5 === 0 ? C_HEAT[0] : C_HEAT[1]) : done ? (dt < 12 ? C_HEAT[Math.min(3, (dt / 4) | 0)] : C_MOOD.idle.e) : (c.hover && mood === 'idle' ? C_MOOD.listening.e : C_MOOD[mood].e);
      if (done && dt < 9 && 'HLMD'.indexOf(ch) >= 0) { var r = C_COOL[dt]; col = ch === 'H' ? r : cShade(r, ch === 'D' ? 0.55 : ch === 'L' ? 0.85 : 0.7); }
      if (mood === 'working' && ch === 'D' && y >= map.length - 5) col = '#2e1c13';
      out += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + col + '"/>';
    }
    if (mood === 'working' && kind === 'portrait') for (i = 0; i < 5; i++) {
      var life = (t + i * 7) % 14, seed = (((t + i * 7) / 14) | 0) * 31 + i, x0 = [17, 16, 5, 18, 4][cHash(seed, i, 1) % 5];
      if (life < 9) out += '<rect x="' + (x0 + (life > 4 ? (cHash(seed, 2, 3) % 3) - 1 : 0)) + '" y="' + (5 - life + (x0 < 10 ? 6 : 0)) + '" width="1" height="1" fill="' + C_HEAT[Math.min(4, life >> 1)] + '" opacity="' + (1 - life / 10) + '"/>';
    }
    if (mood === 'working' && kind === 'mark' && c.scale >= 2 && t % 10 < 6) out += '<rect x="12" y="' + ((2 - (t % 10) / 2) | 0) + '" width="1" height="1" fill="' + C_HEAT[1] + '"/>';
    if (done && kind === 'portrait' && dt < 9) for (i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2, rr = 2 + dt * 1.6; out += '<rect x="' + Math.round(12 + Math.cos(a) * (8 + rr)) + '" y="' + Math.round(9 + Math.sin(a) * (6 + rr * 0.8)) + '" width="1" height="1" fill="' + C_HEAT[Math.min(3, dt >> 1)] + '" opacity="' + (1 - dt / 9) + '"/>'; }
    if (mood === 'asleep' && kind === 'portrait') { var l2 = t % 16; if (l2 < 12) out += '<rect x="' + (13 + (l2 > 6 ? 1 : 0)) + '" y="' + (-1 - ((l2 / 2) | 0)) + '" width="1" height="1" fill="#55555b" opacity="' + (0.7 - l2 / 18) + '"/>'; }
    for (i = 0; i < c.puffs.length; i++) { var p = c.puffs[i], pl = t - p.t; if (pl < 10) out += '<rect x="' + (p.x + (pl > 5 ? p.d : 0)) + '" y="' + (p.y - pl) + '" width="1" height="1" fill="' + C_HEAT[Math.min(4, pl >> 1)] + '" opacity="' + (1 - pl / 11) + '"/>'; }
    c.puffs = c.puffs.filter(function (p) { return t - p.t < 10; });
    return out;
  }

  var cinders = [], cTick = 0, cTimer = 0, cRM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cPointer = null;
  function cMount(el) {
    if (el.__cinder) return el.__cinder;
    var kind = el.getAttribute('data-cinder') === 'portrait' ? 'portrait' : 'mark';
    var map = kind === 'portrait' ? C_PORTRAIT : C_MARK, s = Math.max(1, parseInt(el.getAttribute('data-scale') || '1', 10));
    el.innerHTML = '<svg width="' + map[0].length * s + '" height="' + map.length * s + '" viewBox="0 0 ' + map[0].length + ' ' + map.length + '" shape-rendering="crispEdges" style="display:block;overflow:visible"></svg>';
    var label = el.getAttribute('data-label');
    if (label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); } else el.setAttribute('aria-hidden', 'true');
    var c = { el: el, svg: el.firstChild, kind: kind, scale: s, mood: el.getAttribute('data-mood') || 'idle', t0: cTick, look: [0, 0], hover: false, typing: false, typedAt: 0, puffs: [], visible: true, lastClick: 0 };
    el.__cinder = c; cinders.push(c);
    new MutationObserver(function () { var m = el.getAttribute('data-mood') || 'idle'; if (m !== c.mood) { c.mood = m; c.t0 = cTick; draw(c); } }).observe(el, { attributes: true, attributeFilter: ['data-mood'] });
    el.addEventListener('pointerenter', function () { c.hover = true; draw(c); });
    el.addEventListener('pointerleave', function () { c.hover = false; draw(c); });
    if (kind === 'portrait') el.addEventListener('click', function () {   // a click puffs a few sparks, at most once a second
      if (cRM || Date.now() - c.lastClick < 900) return; c.lastClick = Date.now();
      for (var i = 0; i < 5; i++) c.puffs.push({ x: 6 + ((cHash(cTick, i, 9) % 13)), y: 4 + (cHash(i, cTick, 7) % 3), d: (cHash(i, i, cTick) % 3) - 1, t: cTick + i });
    });
    var sel = el.getAttribute('data-cinder-listen');
    if (sel) document.addEventListener('input', function (e) {   // only fields inside the same [data-cinder-scope] (or [data-theme] pane), if there is one
      var scope = el.closest('[data-cinder-scope]') || el.closest('[data-theme]:not(html)');
      if (e.target.closest && e.target.closest(sel) && (!scope || scope.contains(e.target))) { c.typing = true; c.typedAt = Date.now(); }
    }, true);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { c.visible = es[0].isIntersecting; }).observe(el);
    draw(c);
    if (!cTimer) cTimer = setInterval(cLoop, 110);
    return c;
  }
  function draw(c) { c.svg.innerHTML = cFrame(c, cRM ? (c.mood === 'done' ? c.t0 + 18 : 0) : cTick); }
  function cLoop() {
    if (document.hidden) return;
    cTick++;
    for (var i = 0; i < cinders.length; i++) {
      var c = cinders[i];
      if (!c.el.isConnected) { cinders.splice(i--, 1); continue; }
      if (!c.visible) continue;
      if (c.typing && Date.now() - c.typedAt > 1200) c.typing = false;
      if (cPointer && (c.mood === 'idle' || c.mood === 'listening')) {     // the eyes find the pointer
        var r = c.el.getBoundingClientRect(), dx = cPointer[0] - (r.left + r.width / 2), dy = cPointer[1] - (r.top + r.height / 2), far = Math.hypot(dx, dy) > 480;
        c.look = far ? [0, 0] : [Math.abs(dx) < r.width * 0.6 ? 0 : dx > 0 ? 1 : -1, dy < -r.height * 0.8 ? -1 : 0];
      }
      draw(c);
    }
  }
  document.addEventListener('pointermove', function (e) { cPointer = [e.clientX, e.clientY]; }, { passive: true });
  function cSettle(el) { var c = el && el.__cinder; if (c) { c.typing = false; draw(c); } }   // stop listening now, before a mood change
  function cinderAll(root) { (root || document).querySelectorAll('[data-cinder]').forEach(cMount); }
