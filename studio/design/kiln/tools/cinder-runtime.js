  /* ---------------- Cinder: Studio's signature, a coal in pixel art ----------------
     <span class="k-cinder" data-cinder="mark|portrait" data-mood="idle|listening|working|done|help|asleep" data-scale="1"></span>
     Optional: data-cinder-listen="<selector>" (looks up while someone types there), data-label (makes it an image for screen readers).
     Moods change by setting data-mood. One shared ticker at 9 frames a second; off-screen and hidden tabs pause.
     The live Cinder (one per page, living on the screen) is further down: Kiln.cinder.live(). */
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
  var C_MOODS = ['idle', 'listening', 'working', 'done', 'help', 'asleep'];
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

  /* The eyes: cleared, then drawn at the look offset; wide adds the row above; help droops the outer ends. */
  function cEyes(map, E, mood, lx, ly, wide, blink, happy) {
    var eyes = E.l.concat(E.r), i;
    for (i = 0; i < eyes.length; i++) map[E.y][eyes[i]] = 'M';
    if (mood === 'asleep' || blink) return;
    if (happy && E.l.length === 3) { [E.l, E.r].forEach(function (g) { var y = E.y + ly; map[y][g[0] + lx] = 'e'; map[y - 1][g[1] + lx] = 'e'; map[y][g[2] + lx] = 'e'; }); return; }   // ^ ^
    for (i = 0; i < eyes.length; i++) map[E.y + ly][eyes[i] + lx] = 'e';
    if (wide) for (i = 0; i < eyes.length; i++) map[E.y + ly - 1][eyes[i] + lx] = 'e';
    if (mood === 'help') {
      var a = E.l[0] + lx, b = E.r[E.r.length - 1] + lx, y = E.y + ly;
      map[y][a] = 'M'; map[y + 1][a] = 'e'; map[y][b] = 'M'; map[y + 1][b] = 'e';
    }
  }
  /* One pixel's colour in a mood. p: { mood, t, dt (ticks since the mood began), hot (first row of the heated base), hover } */
  function cColour(ch, x, y, p) {
    var mood = p.mood, done = mood === 'done', dt = p.dt, col = C_BODY[ch];
    if (ch === 'k') col = mood === 'working' ? C_HEAT[1 + (cHash(x, y, p.t >> 1) % 4)] : done ? (dt < 10 ? C_HEAT[Math.min(4, (dt / 3) | 0)] : C_MOOD.idle.k) : C_MOOD[mood].k;
    if (ch === 'e') col = mood === 'working' ? (cHash(x, y, p.t) % 5 === 0 ? C_HEAT[0] : C_HEAT[1]) : done ? (dt < 12 ? C_HEAT[Math.min(3, (dt / 4) | 0)] : C_MOOD.idle.e) : (p.hover && mood === 'idle' ? C_MOOD.listening.e : C_MOOD[mood].e);
    if (done && dt < 9 && 'HLMD'.indexOf(ch) >= 0) { var r = C_COOL[dt]; col = ch === 'H' ? r : cShade(r, ch === 'D' ? 0.55 : ch === 'L' ? 0.85 : 0.7); }
    if (mood === 'working' && ch === 'D' && y >= p.hot) col = '#2e1c13';
    return col;
  }
  /* The map as SVG rects, runs of one colour merged into one rect; (ox, oy) offsets it inside the drawing. */
  function cPaint(map, p, ox, oy) {
    var out = '';
    for (var y = 0; y < map.length; y++) {
      var row = map[y], runCol = '', runX = 0;
      for (var x = 0; x <= row.length; x++) {
        var col = x < row.length && row[x] !== '.' ? cColour(row[x], x, y, p) : '';
        if (col === runCol) continue;
        if (runCol) out += '<rect x="' + (runX + ox) + '" y="' + (y + oy) + '" width="' + (x - runX) + '" height="1" fill="' + runCol + '"/>';
        runCol = col; runX = x;
      }
    }
    return out;
  }
  function cPx(x, y, fill, op) { return '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + fill + '"' + (op != null ? ' opacity="' + op.toFixed(2) + '"' : '') + '/>'; }
  /* Overlays drawn around a portrait-sized body whose top-left is (ox, oy): the done burst, the sleeping wisp, click puffs. */
  function cBurst(dt, ox, oy) { var out = ''; for (var i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2, rr = 2 + dt * 1.6; out += cPx(ox + Math.round(12 + Math.cos(a) * (8 + rr)), oy + Math.round(9 + Math.sin(a) * (6 + rr * 0.8)), C_HEAT[Math.min(3, dt >> 1)], 1 - dt / 9); } return out; }
  function cWisp(t, ox, oy) { var l2 = t % 16; return l2 < 12 ? cPx(ox + 13 + (l2 > 6 ? 1 : 0), oy - 1 - ((l2 / 2) | 0), '#55555b', 0.7 - l2 / 18) : ''; }
  function cPuffs(c, t, ox, oy) {
    var out = '';
    for (var i = 0; i < c.puffs.length; i++) { var p = c.puffs[i], pl = t - p.t; if (pl >= 0 && pl < 10) out += cPx(ox + p.x + (pl > 5 ? p.d : 0), oy + p.y - pl, C_HEAT[Math.min(4, pl >> 1)], 1 - pl / 11); }
    c.puffs = c.puffs.filter(function (p) { return t - p.t < 10; });
    return out;
  }
  function cPuff(c, n) { for (var i = 0; i < n; i++) c.puffs.push({ x: 6 + ((cHash(cTick, i, 9) % 13)), y: 4 + (cHash(i, cTick, 7) % 3), d: (cHash(i, i, cTick) % 3) - 1, t: cTick + i }); }

  function cFrame(c, t) {
    var kind = c.kind, mood = c.typing ? 'listening' : c.mood;
    var map = (kind === 'portrait' ? C_DITHERED : C_MARK).map(function (r) { return r.split(''); });
    var E = C_EYES[kind], i;
    var calm = mood === 'idle' || mood === 'listening';
    var blink = calm && !c.hover && t % 44 >= 42;
    cEyes(map, E, mood, calm ? c.look[0] : 0, calm ? c.look[1] : 0, mood === 'listening' || c.hover, blink);
    var done = mood === 'done', dt = Math.min(t - c.t0, 18);
    var out = cPaint(map, { mood: mood, t: t, dt: dt, hot: map.length - 5, hover: c.hover }, 0, 0);
    if (mood === 'working' && kind === 'portrait') for (i = 0; i < 5; i++) {
      var life = (t + i * 7) % 14, seed = (((t + i * 7) / 14) | 0) * 31 + i, x0 = [17, 16, 5, 18, 4][cHash(seed, i, 1) % 5];
      if (life < 9) out += cPx(x0 + (life > 4 ? (cHash(seed, 2, 3) % 3) - 1 : 0), 5 - life + (x0 < 10 ? 6 : 0), C_HEAT[Math.min(4, life >> 1)], 1 - life / 10);
    }
    if (mood === 'working' && kind === 'mark' && c.scale >= 2 && t % 10 < 6) out += '<rect x="12" y="' + ((2 - (t % 10) / 2) | 0) + '" width="1" height="1" fill="' + C_HEAT[1] + '"/>';
    if (done && kind === 'portrait' && dt < 9) out += cBurst(dt, 0, 0);
    if (mood === 'asleep' && kind === 'portrait') out += cWisp(t, 0, 0);
    out += cPuffs(c, t, 0, 0);
    return out;
  }

  var cinders = [], cTick = 0, cTimer = 0;
  var cMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null, cRM = !!(cMQ && cMQ.matches);
  if (cMQ && cMQ.addEventListener) cMQ.addEventListener('change', function () { cRM = cMQ.matches; });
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
      cPuff(c, 5);
    });
    var sel = el.getAttribute('data-cinder-listen');
    if (sel) document.addEventListener('input', function (e) {   // only fields inside the same [data-cinder-scope] (or [data-theme] pane), if there is one
      var scope = el.closest('[data-cinder-scope]') || el.closest('[data-theme]:not(html)');
      if (e.target.closest && e.target.closest(sel) && (!scope || scope.contains(e.target))) { c.typing = true; c.typedAt = Date.now(); }
    }, true);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { c.visible = es[0].isIntersecting; }).observe(el);
    draw(c);
    cStart();
    return c;
  }
  function cStart() { if (!cTimer) cTimer = setInterval(cLoop, 110); }
  function draw(c) { c.svg.innerHTML = cFrame(c, cRM ? (c.mood === 'done' ? c.t0 + 18 : 0) : cTick); }
  function cLoop() {
    if (document.hidden) return;
    cTick++;
    for (var i = 0; i < cinders.length; i++) {
      var c = cinders[i];
      if (!c.el.isConnected) { cinders.splice(i--, 1); continue; }
      if (c.tick) { c.tick(); continue; }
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
  function cinderAll(root) {
    (root || document).querySelectorAll('[data-cinder]').forEach(cMount);
    var auto = !root && document.querySelector('[data-cinder-live]');   // <div data-cinder-live data-home="…" data-scale="2" data-doze-after="25000">
    if (auto) cLive({ home: auto.getAttribute('data-home') || undefined, scale: +auto.getAttribute('data-scale') || undefined, dozeAfter: +auto.getAttribute('data-doze-after') || undefined });
  }

  /* ---------------- the live Cinder: one character per page, living on the screen ----------------
     var cinder = Kiln.cinder.live({ home: '.k-composer', scale: 2, dozeAfter: 25000 });   // or <div data-cinder-live data-home="…">
     It sits on the top edge of [data-cinder-perch] elements (="left|center|right" or an x offset, negative from the right),
     never over text or controls, and rides its perch through scroll, resize and layout changes.
       cinder.work(el, { mood })   hop onto el and work there (sparks fall onto it); resolves when it lands
       cinder.home()               go back home (resolves when it lands)
       cinder.follow(target)       keep perching on the current match of a selector, element or function; follow(null) stops
       cinder.mood(m)              idle | listening | working | done | help | asleep
       cinder.react(kind)          nod | delight | startle | done
       cinder.attend(el, ms)       look at something for a moment
       cinder.dozeAfter            ms without input before it dozes (25000)
       cinder.homeSelector         where home is; a later page's Kiln.cinder.live({ home }) replaces it
       cinder.state()              { x, y (where it is drawn), mode, pose, mood, look, perch, work, shown, busy, hover }
     What the person drives runs on Kiln.motion (the springs): it is carried 1:1 from where it was grabbed (rubber-banding at the window's edges),
     let go with the speed of the pointer, and lands on the perch nearest where that speed would take it: gravity down, a spring sideways.
     Every trip starts from where it is on screen and carries its speed (gravity decides the time, so a flight that can reach its perch comes down onto the edge
     and never goes up through it; sideways it turns at a bounded rate and lands on the nearest reachable part of the edge, then walks to where it was sent);
     a newer trip re-targets it in the air without a lunge (it steers only toward a place ahead of it, and the end of a steered arc is gravity alone; sent back the other way,
     or where no arc reaches, it lands where it was going and hops on), a press holds it where it is. Its perch moving is followed 1:1 while it is scrolled,
     dragged, animated or resized, and a perch that jumps eases it along, never a snap; a perch that goes sends it home in that very frame. Its body, not only
     its edge, must be inside the scroller it sits in, and the whole layer is clipped to that scroller while it rests there. A hidden tab pauses it; back, if its place moved,
     it is simply there, faded in.
     It says a few words, about the screen, in a small tag beside it (say, hush); never a sentence of the conversation. It lives in a fixed layer with pointer-events: none;
     only its body takes the pointer.
     Frames come from the shared ticker; rAF runs only while it moves or its perch moves; nothing runs in a hidden tab. */
  var C_LIVE = null;
  var C_CTL = 'a[href],button,input,select,textarea,summary,label,[role="button"],[role="tab"],[role="option"],[role="checkbox"],[role="switch"],[contenteditable="true"],[contenteditable=""],[tabindex]:not([tabindex="-1"])';
  var C_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  var C_AX = 0.03;   // px/ms²: the most a push in the air moves it sideways (the spring of a fall); the tests' A_X is the same number
  function cClamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function cSign(v, dead) { return v > (dead || 0) ? 1 : v < -(dead || 0) ? -1 : 0; }
  function cTurn(p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); }
  function cCross(a, b, c, d) { var d1 = cTurn(c, d, a), d2 = cTurn(c, d, b), d3 = cTurn(a, b, c), d4 = cTurn(a, b, d); return d1 * d2 < 0 && d3 * d4 < 0; }   // the segments ab and cd cross (touching is not crossing)
  function cNear(p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? cClamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }   // p to the segment ab
  function cRows(m, rows, dup) { var o = []; m.forEach(function (r, y) { var hit = rows.indexOf(y) >= 0; if (!hit || dup) o.push(r); if (hit && dup) o.push(r.slice()); }); return o; }
  function cCols(m, cols, dup) { return m.map(function (r) { var o = []; r.forEach(function (ch, x) { var hit = cols.indexOf(x) >= 0; if (!hit || dup) o.push(ch); if (hit && dup) o.push(ch); }); return o; }); }
  /* Squash and stretch as real pixel frames made from the sprite: rows dropped or doubled below the eyes, middle columns doubled or dropped. */
  var C_POSE = {
    crouch: function (m) { return cCols(cRows(m, [14], 0), [11], 1); },            // 25×17: anticipation, settling
    squash: function (m) { return cCols(cRows(m, [11, 14], 0), [11, 12], 1); },     // 26×16: landing
    stretch: function (m) { return cCols(cRows(m, [11, 13], 1), [11, 12], 0); }     // 22×20: takeoff, falling, carried
  };
  /* Pad two columns each side, shift the upper rows by a lean of -2..2 pixels, then close any gap in the outline. */
  function cLean(m, L) {
    var H = m.length, Hs = H - 6;
    var o = m.map(function (r, y) {
      var k = L && y < Hs ? cSign(L) * Math.round(Math.abs(L) * (Hs - y) / Hs) : 0, row = ['.', '.'].concat(r, ['.', '.']);
      if (k > 0) row = new Array(k + 1).join('.').split('').concat(row.slice(0, row.length - k));
      if (k < 0) row = row.slice(-k).concat(new Array(1 - k).join('.').split(''));
      return row;
    });
    if (!L) return o;
    var fix = [];
    for (var y = 0; y < H; y++) for (var x = 0; x < o[y].length; x++) if (o[y][x] === '.') {
      var n = [o[y][x - 1], o[y][x + 1], o[y - 1] && o[y - 1][x], o[y + 1] && o[y + 1][x]];
      if (n.some(function (ch) { return ch && ch !== '.' && ch !== 'O'; })) fix.push([x, y]);
    }
    fix.forEach(function (p) { o[p[1]][p[0]] = 'O'; });
    return o;
  }

  function cLive(o) {
    if (C_LIVE) { if (o && o.home) C_LIVE.homeSelector = o.home; return C_LIVE; }   // one per page: a later page's home replaces the selector
    o = o || {};
    var s = +o.scale === 3 ? 3 : 2, AX = 16, AY = 23;            // the drawing is 32×26 sprite pixels; (AX, AY) is the middle of the body's bottom edge
    var api = { dozeAfter: o.dozeAfter || 25000, homeSelector: o.home || '.k-composer' };
    var layer = document.createElement('div');
    layer.className = 'k-cinder-layer'; layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;z-index:var(--layer-creature,var(--layer-cinder,30));pointer-events:none;overflow:hidden;contain:strict;display:block!important';   // the hidden attribute takes it away by a fade (below), never by display: none
    layer.innerHTML = '<div class="k-cinder-live" style="position:absolute;inset:0;opacity:0">' +
      '<i class="k-cinder-live__shadow" style="position:absolute;left:0;top:0;width:' + 14 * s + 'px;height:' + s + 'px;will-change:transform"></i>' +
      '<div class="k-cinder-live__body" style="position:absolute;left:0;top:0;width:' + 32 * s + 'px;height:' + 26 * s + 'px;will-change:transform">' +
        '<svg width="' + 32 * s + '" height="' + 26 * s + '" viewBox="0 0 32 26" shape-rendering="crispEdges" style="position:absolute;inset:0;overflow:visible;pointer-events:none"></svg>' +
        '<i class="k-cinder-live__hit" data-own-cursor style="position:absolute;left:' + (AX - 12) * s + 'px;top:' + (AY - 18) * s + 'px;width:' + 24 * s + 'px;height:' + 18 * s + 'px;pointer-events:auto;touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none"></i>' +
      '</div></div>';
    var wrap = layer.firstChild, shadow = wrap.firstChild, body = wrap.lastChild, svg = body.firstChild, hit = body.lastChild;
    /* The fade is the one motion reduced motion keeps, so it is set important: a page-wide `transition-duration: 0.01ms !important` for reduced motion must not take it away.
       One duration (--dur-base) and one symmetric curve for both ways, out and in: a fade that is turned round starts from the opacity drawn at that moment. */
    function fadeOn(on) { wrap.style.setProperty('transition', on ? 'opacity var(--dur-base, 200ms) ease-in-out' : 'none', 'important'); }
    function fadeMs() { var v = getComputedStyle(layer).getPropertyValue('--dur-base').trim(); return parseFloat(v) * (/ms$/.test(v) ? 1 : 1000) || 200; }   // the token may be minified to .2s
    fadeOn(true);
    var c = { el: layer, svg: svg, kind: 'portrait', scale: s, mood: 'idle', t0: cTick, look: [0, 0], hover: false, typing: false, puffs: [], visible: true, tick: tick };

    var st = { x: 0, y: 0, ground: 0, pose: 'n', lean: 0, look: [0, 0], off: [0, 0], mode: 'rest', seat: null, shown: false, squint: false, happy: false };
    var work = null, follow = null, followMood = 'working', followLost = 0, attendEl = null, attendUntil = 0, listening = false;
    var typedAt = 0, typeEl = null, pointer = null, pointerAt = 0, hovCtl = null, lastInput = Date.now(), lastCall = 0, dozing = false;
    var hover = false, down = null, dragging = false, pressed = false, clicks = [], lastNod = 0, calmUntil = 0, preview = null;
    /* Motion: slack = how far the drawn body is from where it logically is (a perch that jumped is eased along, never snapped to); hang = the 2px it dangles
       lower when carried; track = the pointer's release velocity; mv = its own speed on screen (px/ms), what a re-target in the air starts from when the flight has none of its own (flying.v). */
    var M = Motion, slack = M.point({ response: 0.3 }), hang = M.spring({ response: 0.3 }), track = M.tracker(), mv = [0, 0], flying = null, fading = false;
    var lastFrame = 0, lastPos = null, frameNo = 0, scrollFrame = -1, drivenUntil = 0, shownAt = 0, pt = [0, 0], clipKey = '', movedPrev = false, late = false, gAir = 0.0026, held = null;
    var path = [], onward = false;   // path: where it has been in the air since it left the ground (a new arc never crosses it); onward: it landed with a newer trip waiting (the next hop is a bounce)
    var gen = 0, jobs = [], raf = 0, tracking = 0, trip = null, busy = false, idleAct = false, running = null, waiting = false, lastR = null, hiddenSince = 0, settleAt = 0, handDown = false;
    var nextFidget = Date.now() + 4000, nextBlink = cTick + 20, blinkTo = 0, idleLook = null, idleLookUntil = 0, lastWander = Date.now(), heldUntil = 0;
    var clips = typeof WeakMap === 'function' ? new WeakMap() : null, ro = 'ResizeObserver' in window ? new ResizeObserver(function () { startTrack(); settleAt = Date.now() + 400; }) : null;
    var measure = document.createElement('canvas').getContext('2d'), lastKey = '';

    /* ---- geometry: perches, edges, what can be seen ---- */
    function rect(el) { return el.getBoundingClientRect(); }
    function margin(r) { return Math.min(8 * s, r.width / 2); }      // the base (16 sprite pixels) stays on the edge
    function seatPt(seat) {      // where it sits; a perch that is gone or not laid out keeps its last place, so it never jumps to a corner
      var r = seat.el.isConnected && rect(seat.el);
      if (!r || (!r.width && !r.height)) return seat.at || { x: st.x, y: st.y };
      var m = margin(r);
      return (seat.at = { x: r.left + cClamp(seat.px, m, r.width - m), y: r.top });
    }
    function prefPx(el, r) {
      var v = (el.getAttribute('data-cinder-perch') || 'right').trim(), m = margin(r), n = parseFloat(v), inset = 12 * s + 12;   // clear of a rounded corner
      if (v === 'left') return Math.min(inset, r.width / 2);
      if (v === 'center') return r.width / 2;
      if (!isNaN(n)) return cClamp(n < 0 ? r.width + n : n, m, r.width - m);
      return Math.max(r.width / 2, r.width - inset);
    }
    function scrollers(el) {     // ancestors that clip, cached per element
      var list = clips && clips.get(el);
      if (list && list.every(function (p) { return p.isConnected && p.contains(el); })) return list;   // an ancestor replaced since: measure again
      list = [];
      for (var p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        var cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') list.push(p);
      }
      if (clips) clips.set(el, list);
      return list;
    }
    function edgeSeen(el, x) {   // can el's top edge be seen (at x)? Inside the window and every clipping ancestor, and laid out
      if (!el || !el.isConnected) return false;
      var r = rect(el); if (!r.width && !r.height) return false;
      if (x == null) x = r.left + r.width / 2;
      var t = 0, b = innerHeight, l = 0, rr = innerWidth, list = scrollers(el);
      for (var i = 0; i < list.length; i++) { var q = rect(list[i]); t = Math.max(t, q.top); b = Math.min(b, q.bottom); l = Math.max(l, q.left); rr = Math.min(rr, q.right); }
      return r.top - 18 * s >= t - 1 && r.top <= b - 6 && x >= l && x <= rr;   // its body (18 sprite pixels above the edge) is inside too
    }
    function boxOf(el) {         // the box of the scrollers an element sits in (null: none)
      var list = scrollers(el); if (!list.length) return null;
      var t = 0, b = innerHeight, l = 0, rr = innerWidth;
      for (var i = 0; i < list.length; i++) { var q = rect(list[i]); t = Math.max(t, q.top); b = Math.min(b, q.bottom); l = Math.max(l, q.left); rr = Math.min(rr, q.right); }
      return { t: t, b: b, l: l, r: rr };
    }
    function clipFor(el) {       // that box as the layer's clip: whatever Cinder draws is drawn inside it (the wisp, the burst, a hop in place too)
      var q = boxOf(el);
      return q ? 'inset(' + Math.max(0, q.t) + 'px ' + Math.max(0, innerWidth - q.r) + 'px ' + Math.max(0, innerHeight - q.b) + 'px ' + Math.max(0, q.l) + 'px)' : '';
    }
    /* A hop that stays in a scroller's box (the layer is clipped to it) is planned to stay inside it: at every point of the arc, all it draws, its effects too, is under the box's top.
       So it hops lower. If even a flat hop would not fit, a hop in place keeps its own shape and a hop between perches takes the nod's (7 px): the clip is only a backstop. */
    function boxedH(el, y0, d, h, inPlace) {
      var q = boxOf(el); if (!q) return h;
      var m = shownMood(), fx = m === 'done' && cTick - c.t0 < 9 ? 27 : m === 'asleep' ? 25 : c.puffs.length ? 23 : m === 'working' ? 21 : 0;   // how far its effects reach above its base (sprite px)
      var fits = function (hh) {
        var b = hopB(y0, d, hh), dd = d - y0;
        for (var i = 0; i <= 40; i++) { var p = i / 40, rows = Math.max(hh > 10 && (p < 0.3 || p > 0.8) ? 20 : 18, fx) + 1; if (y0 + b * p + (dd - b) * p * p - rows * s < q.t) return false; }   // the stretch (20 rows) is drawn only above 10 px
        return true;
      };
      for (var hh = Math.floor(h); hh >= 0; hh--) if (fits(hh)) return hh;
      return inPlace ? h : Math.min(h, 7);
    }
    function hopB(y0, d, h) { var top = Math.min(y0, d) - h, a0 = y0 - top, dd = d - y0, q = Math.sqrt(Math.max(0, a0 * (a0 + dd))); return -(2 * a0 + 2 * q); }   // a hop's y(p) = y0 + b·p + (dd − b)·p², its apex h above the higher end
    function syncClip() {        // at rest in a scroller the layer is clipped to it (and stays clipped while it fades out when its perch leaves); in the air only for a flight that stays in that box (flying.box), never carried or dropped
      var el = null;
      if (st.seat && st.seat.el.isConnected) {
        if (st.mode === 'rest') el = st.seat.el;
        else if (st.mode === 'air' && flying && flying.box && flying.seat.el.isConnected) el = flying.seat.el;
      }
      var c = el ? clipFor(el) : '';
      if (c !== clipKey) { clipKey = c; wrap.style.clipPath = c; }
    }
    function showSeat(el, x) { var seen = edgeSeen(el, x); setShown(seen); return seen; }
    function under(x, y) { var list = document.elementsFromPoint(x, y); for (var i = 0; i < list.length; i++) if (!layer.contains(list[i])) return list[i]; return null; }
    function open(el, x) {       // nothing on top of the edge (a dialog, a sticky bar)
      var r = rect(el), u = under(cClamp(x, r.left + 2, r.right - 2), r.top + 2);
      return !!u && (el.contains(u) || u.contains(el));
    }
    function homeEl() { var list = document.querySelectorAll(api.homeSelector); for (var i = 0; i < list.length; i++) if (edgeSeen(list[i])) return list[i]; return list[0] || null; }
    function homeSeen() { var h = homeEl(); return h && edgeSeen(h) ? h : null; }
    var wantHome = false, mounted = false, sitFirst = null;
    function replaced(seat) {      // a perch now where the one that went used to be (its top edge within 3px of where it sat, and under it)
      var at = seat.at, list = [].slice.call(document.querySelectorAll('[data-cinder-perch]')), homes = [].slice.call(document.querySelectorAll(api.homeSelector));
      if (!at) return null;
      var all = list.concat(homes);
      for (var i = 0; i < all.length; i++) { var r = rect(all[i]); if (all[i].isConnected && r.width && Math.abs(r.top - at.y) <= 3 && at.x >= r.left && at.x <= r.right && edgeSeen(all[i], at.x)) return all[i]; }
      return null;
    }
    function adopt(seat) {         // the perch it is heading for was drawn again (a re-render): the same place's new element is the seat now
      if (seat.el.isConnected) return;
      var re = replaced(seat), was = seat.el;
      if (re) { seat.el = re; if (work === was) work = re; }
    }
    function animating(el) {       // a finite animation, running, on the perch or above it
      var list = document.getAnimations ? document.getAnimations() : [];
      for (var i = 0; i < list.length; i++) {
        var a = list[i], t = a.effect && a.effect.target;
        if (t && a.playState === 'running' && a.effect.getTiming().iterations !== Infinity && t.contains && !layer.contains(t) && t.contains(el)) return true;
      }
      return false;
    }
    function perches() { return [].slice.call(document.querySelectorAll('[data-cinder-perch]')).filter(function (el) { return edgeSeen(el); }); }
    /* Text and controls in the band Cinder would take above an edge: sampled with elementsFromPoint, then measured exactly. */
    function obstacles(r) {
      var out = [], seen = [], rng = document.createRange(), vw = innerWidth * innerHeight;
      for (var y = r.top - 18 * s + 3; y < r.top - 2; y += 8) for (var x = Math.max(0, r.left - 8 * s); x < Math.min(innerWidth, r.right + 8 * s); x += 9) {
        var e = under(x, y);
        if (!e || seen.indexOf(e) >= 0 || e === document.body || e === document.documentElement) continue;
        seen.push(e);
        var ctl = e.closest(C_CTL), q;
        if (ctl && (q = rect(ctl)).width * q.height < vw / 5) { out.push(q); continue; }
        if (e.closest('svg, img, canvas, video')) { out.push(rect(e.closest('svg, img, canvas, video'))); continue; }
        for (var n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.data)) { rng.selectNodeContents(n); [].push.apply(out, [].slice.call(rng.getClientRects())); }
      }
      return out;
    }
    function covered(obs, x, top) {   // overlap area between Cinder's body at x on an edge at top, and the obstacles
      var l = x - 11 * s, rr = x + 11 * s, t = top - 18 * s + 2, b = top - 2, a = 0;
      for (var i = 0; i < obs.length; i++) { var q = obs[i], w = Math.min(rr, q.right) - Math.max(l, q.left), h = Math.min(b, q.bottom) - Math.max(t, q.top); if (w > 0 && h > 0) a += w * h; }
      return a;
    }
    function spot(el, want) {      // the place along el's edge nearest want where Cinder covers nothing (else covers least): { px, hit }
      var r = rect(el), m = margin(r), obs = obstacles(r), best = null;
      want = cClamp(want, m, Math.max(m, r.width - m));
      var cands = [want];
      for (var px = m; px <= r.width - m + 0.5; px += 6) cands.push(px);
      cands.forEach(function (px) {
        var a = covered(obs, r.left + px, r.top), d = Math.abs(px - want);
        if (!best || a < best.hit - 4 || (Math.abs(a - best.hit) <= 4 && d < best.d)) best = { px: px, hit: a, d: d };
      });
      return { px: best.px, hit: best.hit, now: covered(obs, r.left + want, r.top) };
    }
    function seatFor(el, wantPx) { var r = rect(el); return { el: el, px: spot(el, wantPx != null ? wantPx : prefPx(el, r)).px }; }

    /* ---- frames: rAF only while something moves ---- */
    function kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(loop); }
    function loop(now) {
      raf = 0;
      if (document.hidden) return;                      // paused: back, the visibility handler takes it from there
      frameNo++;
      var dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 1 / 60; lastFrame = now;
      jobs = jobs.filter(function (j) { return !j(now, dt); });
      if (st.mode === 'rest' && st.seat) {
        var p = seatPt(st.seat), mx = p.x - st.x, my = p.y - st.y;
        if (Math.round(p.x) !== Math.round(st.x) || Math.round(p.y) !== Math.round(st.y)) {
          // scrolling, a drag, an animation and any motion that goes on from one frame to the next are followed 1:1; a perch that jumps (a relayout)
          // is eased along: the jump goes into slack, which springs out
          var jump = !cRM && !fading && st.shown && scrollFrame !== frameNo && now > drivenUntil && !movedPrev && Math.hypot(mx, my) > (late ? 1.5 : 6);   // noticed late (a tick, not an event), it has already gone a way: eased from the first pixels
          late = false;
          if (jump) { slack.x.value -= mx; slack.y.value -= my; }
          st.x = p.x; st.y = p.y; st.ground = p.y; tracking = 20; movedPrev = true;
        } else { movedPrev = false; if (tracking) tracking--; }
        if (tracking && !fading && st.seat.el.isConnected) showSeat(st.seat.el, st.x);   // a perch that is gone is for rest() to settle: drawn again here, or home
      } else tracking = 0;
      if (dragging) {
        hang.step(dt); carry();                                   // held still, it stops swinging: the velocity is the pointer's of the last 100 ms
        var v = track.velocity(now);
        st.lean = cClamp(Math.round(v[0] / 450), -2, 2); st.look = [cSign(v[0], 250), 1];
        preview = landing(st.x + M.project(v[0]), st.y + M.project(v[1]));
      }
      var live = slack.step(dt);
      if (cRM || st.mode === 'drag') { slack.set(0, 0); live = false; }   // a fade is the only motion in reduced motion; carried, it is the pointer's
      var X = st.x + slack.x.value, Y = st.y + slack.y.value;
      mv = lastPos ? [mv[0] * 0.5 + 0.5 * (X - lastPos[0]) / (dt * 1000), mv[1] * 0.5 + 0.5 * (Y - lastPos[1]) / (dt * 1000)] : [0, 0];
      lastPos = [X, Y];
      place(); late = false;
      if (jobs.length || tracking || dragging || live) kick();
      else if (st.mode !== 'air') { lastFrame = 0; lastPos = null; mv = [0, 0]; }   // in the air between two trips, the speed it has is the speed the next one starts with
    }
    function startTrack() { tracking = 20; kick(); }   // follow the perch every frame until it has been still for 20 frames
    function trackNow() {          // the perch was just moved by a script, in this frame: follow it in this frame too, not from the next one
      if (document.hidden) return;
      var was = tracking; tracking = 20;
      if (was) return;                                  // already following every frame
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      loop(performance.now());
    }
    function anim(ms, fn) {        // fn(p, dt) every frame for ms; resolves true at the end, null if a drag or a jump cut it short, false if fn returns false
      var g = gen, t0 = 0;
      return new Promise(function (done) {
        jobs.push(function (now, dt) {
          if (g !== gen) { done(null); return true; }
          if (!t0) t0 = now - Math.min(dt || 0, 0.017) * 1000;   // the first frame already moves (by one frame at most): no frame stands still between one motion and the next
          var p = ms > 0 ? Math.min(1, (now - t0) / ms) : 1;
          if (fn(p, dt) === false) { done(false); return true; }
          if (p >= 1) { done(true); return true; }
          return false;
        });
        kick();
      });
    }
    function wait(ms) { return anim(ms, function () {}); }
    function cut() { gen++; var j = jobs; jobs = []; j.forEach(function (f) { f(0); }); }   // every running motion resolves null now

    function setShown(v) { if (v !== st.shown) { st.shown = v; shownAt = performance.now(); wrap.style.opacity = v ? '1' : '0'; tagAt(); } }
    function shownMood() { var m = c.mood; return dozing ? 'asleep' : listening && (m === 'idle' || m === 'asleep') ? 'listening' : m; }
    function place() {
      syncClip();
      var sx = slack.x.value, sy = slack.y.value, X = Math.round(st.x + sx) - AX * s, Y = Math.round(st.y + sy) - AY * s;
      body.style.transform = 'translate3d(' + X + 'px,' + Y + 'px,0)';
      tagX = X + AX * s; tagY = Y + AY * s; tagAt();                         // the tag goes where the body goes, in this same call
      var g = dragging ? preview && seatPt(preview) : st.ground != null && { x: st.x + sx, y: st.ground + sy };
      if (g) {
        var hgt = dragging ? 60 : Math.max(0, st.ground - st.y), n = st.pose === 'squash' ? 14 : st.pose === 'stretch' ? 10 : 12;
        n = Math.max(6, n - 2 * Math.round(hgt / (10 * s)));
        var warm = c.mood === 'working' && work && st.seat && st.seat.el === work && st.mode === 'rest' && !cRM;
        shadow.style.transform = 'translate3d(' + (Math.round(g.x) - 7 * s) + 'px,' + Math.round(g.y) + 'px,0) scaleX(' + (n / 14).toFixed(3) + ')';   // a scale, not a width: only transform and opacity move
        shadow.style.background = warm ? 'rgba(255,106,20,' + (0.32 + (cHash(cTick, 3, 7) % 4) * 0.06).toFixed(2) + ')' : 'rgba(0,0,0,.45)';
        shadow.style.opacity = (dragging ? 0.6 : cClamp(1 - hgt / 110, 0.25, 1)).toFixed(2);
      } else shadow.style.opacity = '0';
      if (key() !== lastKey) draw();
    }
    /* ---- what it says: a few words in a tag beside it ----
       The tag is the runtime's own element: a fixed, pointer-events-none box in one role="status" region (made once, at mount), outside the clipped layer, which is aria-hidden.
       place() puts it where it puts the body, so it is never a frame behind. It sits to the right of the body, or to the left where the pane Cinder is in (the nearest
       [data-pane], else the box of its scroller, else the window) has no room, and it is out while Cinder is in the air, in a hand, or not shown. One line at a time. */
    var region = null, tag = null, tagW = 0, tagH = 0, tagX = 0, tagY = 0, tagTimer = 0, tagNext = null, tagStart = null, SAID = 'kiln-cinder-said', BREATH = 500, GAP = 6, WAIT = 3000;   // BREATH: the quiet between two lines. WAIT: a line is about the screen as it is now, so one that could not be shown within 3 s (Cinder in a hand, out of sight) is stale and is dropped, not said late
    function said() { try { var v = JSON.parse(localStorage.getItem(SAID) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
    function tagAt() {
      if (!tag) return;
      if (!st.shown || dragging || st.mode !== 'rest' || !st.seat) { if (tag.getAttribute('data-shown') !== 'no') tag.setAttribute('data-shown', 'no'); return; }
      if (tagStart && Date.now() >= tagStart.until) { tagEnd(true); return; }   // it waited too long to be shown: dropped, never said, no hint used
      var pane = st.seat.el.closest('[data-pane]'), lim = pane ? rect(pane).right : (boxOf(st.seat.el) || { r: innerWidth }).r;
      var right = tagX + 11 * s + GAP + tagW <= lim - 8;   // 11 sprite pixels: half the body's width
      tag.setAttribute('data-side', right ? 'right' : 'left');
      tag.style.transform = 'translate3d(' + Math.round(right ? tagX + 11 * s + GAP : tagX - 11 * s - GAP - tagW) + 'px,' + Math.round(tagY - 9.5 * s - tagH / 2) + 'px,0)';   // 9.5: the middle of the body's height above its base
      if (tag.getAttribute('data-shown') !== '') tag.setAttribute('data-shown', '');
      if (tagStart) {   // the first time it is shown: a hint counts as said, and the line's time begins (a line that cannot be seen yet, in the air or in a hand, has used none)
        var go = tagStart; tagStart = null;
        if (go.once) try { localStorage.setItem(SAID, JSON.stringify(said().concat(go.once))); } catch (e) { /* said again next time: no harm */ }
        clearTimeout(tagTimer);   // (the one that drops a line nobody has seen)
        tagTimer = setTimeout(tagEnd, go.ms);
      }
    }
    function tagOut(t) { if (t) { t.setAttribute('data-shown', 'no'); t.removeAttribute('data-cinder-says'); setTimeout(function () { t.remove(); }, 160); } }   // no longer the line: out over 120 ms (the sheet), then gone
    function tagEnd(stale) {      // the line has been said (it goes out, and the one that waited comes after a breath), or, stale: it was never shown, so it is simply gone and the next starts at once
      clearTimeout(tagTimer);      // whichever timer brought us here, no other is left to end a line that is not this one
      if (!tag) return;
      var t = tag, waiting = tagNext; tag = null; tagNext = null; tagStart = null;
      if (stale === true) t.remove(); else tagOut(t);
      if (waiting) tagTimer = setTimeout(function () { api.say(waiting.text, { ms: waiting.ms, once: waiting.once }); }, stale === true ? 0 : BREATH);
    }
    function animated() { var m = shownMood(); return m === 'working' || m === 'asleep' || (m === 'done' && cTick - c.t0 < 20) || c.puffs.length; }
    function key() { return [st.pose, st.lean, st.look, st.off, hover && st.mode === 'rest', pressed, shownMood(), blinking(), st.squint, st.happy, animated() && !cRM ? cTick : 0].join('|'); }
    function blinking() { return cTick < blinkTo; }
    function draw() {
      lastKey = key();
      var mood = shownMood(), t = cRM ? (mood === 'done' ? c.t0 + 18 : 0) : cTick, dt = Math.min(t - c.t0, 18);
      var map = C_DITHERED.slice(0, 18).map(function (r) { return r.split(''); });
      var still = mood === 'asleep' || (mood === 'done' && dt < 12), lx = still ? 0 : st.look[0], ly = still ? 0 : st.look[1];
      var wide = mood === 'listening' || (hover && !dragging) || dragging || pressed || st.wide;
      cEyes(map, C_EYES.portrait, mood, lx, ly, wide, st.squint || (blinking() && !wide), st.happy && mood !== 'asleep');
      var pose = st.pose === 'n' && ((mood === 'asleep' && !cRM && t % 28 >= 19) || pressed) ? 'crouch' : st.pose;   // asleep, it breathes: a slow sigh; pressed, it braces
      if (C_POSE[pose]) map = C_POSE[pose](map);
      map = cLean(map, st.lean);
      var W = map[0].length, H = map.length, ox = AX - (W >> 1) + st.off[0], oy = AY - H + st.off[1] - (hover && st.mode === 'rest' && !dragging ? 1 : 0);
      var out = cPaint(map, { mood: mood, t: t, dt: dt, hot: H - 4, hover: hover || st.happy }, ox, oy), bx = ox + 2 + ((W - 28) >> 1), by = oy + H - 18, i;
      if (!cRM && mood === 'working') {
        if (work && st.seat && st.seat.el === work && st.mode === 'rest') for (i = 0; i < 6; i++) {     // sparks fall onto the work below
          var life = (t + i * 3) % 13, seed = (((t + i * 3) / 13) | 0) * 17 + i;
          if (life > 9) continue;
          var sx = [5, 7, 10, 14, 17, 19][cHash(seed, i, 5) % 6], dr = (cHash(seed, 3, i) % 3) - 1;
          out += cPx(bx + sx + (life > 3 ? dr : 0) + (life > 7 ? dr : 0), oy + H - 1 + life + ((life * life / 14) | 0), C_HEAT[Math.min(4, (life + 1) >> 1)], 1 - life / 11);
        } else for (i = 0; i < 5; i++) {                                                                // sparks rise
          var lf = (t + i * 7) % 14, sd = (((t + i * 7) / 14) | 0) * 31 + i, x0 = [17, 16, 5, 18, 4][cHash(sd, i, 1) % 5];
          if (lf < 9) out += cPx(bx + x0 + (lf > 4 ? (cHash(sd, 2, 3) % 3) - 1 : 0), by + 5 - lf + (x0 < 10 ? 6 : 0), C_HEAT[Math.min(4, lf >> 1)], 1 - lf / 10);
        }
      }
      if (!cRM && mood === 'done' && dt < 9) out += cBurst(dt, bx, by);
      if (mood === 'asleep') out += cRM ? cWisp(4, bx, by) : cWisp(t, bx, by) + cWisp(t + 7, bx, by - 1);
      if (!cRM) out += cPuffs(c, t, bx, by); else c.puffs = [];
      svg.innerHTML = out;
    }

    /* ---- seats and travel ---- */
    function setSeat(seat) {
      if (ro && st.seat && st.seat.el !== seat.el) ro.unobserve(st.seat.el);
      if (ro && (!st.seat || st.seat.el !== seat.el)) ro.observe(seat.el);
      st.seat = seat; st.mode = 'rest'; flying = null;
      var p = seatPt(seat);
      if (st.shown && !fading && !cRM) { slack.x.value += st.x - p.x; slack.y.value += st.y - p.y; } else slack.set(0, 0);   // on screen it stays where it is drawn, and eases to the seat
      st.x = p.x; st.y = p.y; st.ground = p.y; lastR = rect(seat.el);
      place();
    }
    function travel(seat) {        // one trip at a time: a newer one takes over once the current hop lands; the older promise resolves false
      return new Promise(function (res) {
        if (trip) trip.res(false);
        trip = { seat: seat, res: res };
        if (!busy && !dragging && !down) act(trips);
      });
    }
    /* One thing at a time. Idle life (idle = true) never queues; anything real waits for a fidget to finish, never for more. */
    function act(fn, idle) {
      if (dragging) return Promise.resolve(false);
      if (down) {                                       // a hand is on it: a reaction waits for it to be let go (the newest one), idle life does not
        if (idle) return Promise.resolve(false);
        if (held) held.res(false);
        return new Promise(function (res) { held = { fn: fn, res: res }; });
      }
      if (busy) {
        if (idle || !idleAct || waiting) return Promise.resolve(false);
        waiting = true;
        return running.then(function () { waiting = false; return act(fn); });
      }
      busy = true; idleAct = !!idle;
      running = fn().then(function (v) {
        busy = false; st.wide = false; st.happy = false;
        if (v === null && !dragging) { st.pose = 'n'; st.squint = false; st.off = [0, 0]; st.lean = 0; place(); }   // cut short: stand normally
        if (trip && !dragging && !waiting) act(trips);
        return v;
      }, function (e) { busy = false; throw e; });
      return running;
    }
    async function trips() {
      while (trip && !dragging && !down) {
        var t = trip, ok = await journey(t);
        if (ok === null) break;                         // a drag cut in: the trip waits until it is put down
        if (trip === t) { trip = null; t.res(ok); }
      }
      return true;
    }
    async function journey(t) {
      var seat = t.seat;
      if (!seat.el.isConnected) return false;
      var left = st.mode === 'rest' && st.seat && st.seat.el.isConnected && !edgeSeen(st.seat.el);   // the perch it stands on went out of sight (a folded pane, another tab): it is fading already
      if (cRM || !st.shown || left || !edgeSeen(seat.el)) return fadeTo(seat, t, st.mode === 'air' ? flying && flying.v ? flying.v.slice() : [mv[0], mv[1]] : undefined);   // in the air it goes on falling while it fades
      var air = st.mode === 'air', on = onward;          // re-targeted in the air: on from where it is, with the speed it has, no crouch (nor just after a landing a newer trip cut short)
      onward = false;
      if (!air && st.seat && st.seat.el === seat.el && st.mode === 'rest') {
        var d = Math.abs(seat.px - st.seat.px);
        if (d < 3) return true;
        if (d < 96) return walk(seat.px, t);
      }
      var legs = route(seat), v = air ? (flying && flying.v ? flying.v.slice() : [mv[0], mv[1]]) : null, ahead = false, caught = false, plan1;   // the speed the flight has this frame, read from its own path
      if (air && !planArc(legs[0], v, cClamp(gAir, 0.0012, 0.006), st.x, st.y)) {   // no arc within the steering budget reaches it: it lands where it was going and goes on from there (nothing to land on: a push-off)
        var down = flying && flying.seat.el.isConnected && edgeSeen(flying.seat.el) ? flying.seat : null;
        if (down && down.el !== legs[0].el) { legs = [down].concat(route(seat, down)); ahead = true; }
      }
      for (var i = 0; i < legs.length; i++) {
        var leg = legs[i], lastLeg = i === legs.length - 1;
        var ok = await hop(leg, { bounce: i > 0 || air || on, chain: !lastLeg, from: st.seat && st.seat.el, to: leg.el, trip: t, v: i === 0 && air ? v : null, on: i === 0 && ahead, g: gAir, plan: i === 0 ? plan1 : undefined });
        if (ok === 'noarc') {                            // in the air, and nothing within the steering budget reaches that perch (it is above): it falls and lands first, then goes on from contact
          var g = cClamp(gAir, 0.0012, 0.006), cs = null;
          if (!caught) { if ((await fallAFrame(v, g)) === null || (cs = await catchSeat(v, g, seat, leg.el)) === undefined) return null; }
          if (!cs) return fadeTo(seat, t, v);
          caught = true; ahead = false; plan1 = cs.plan || undefined; legs = [cs.seat].concat(route(seat, cs.seat)); i = -1;
          continue;
        }
        if (ok === null) return null;
        if (ok === false) {                              // a newer trip took over (it goes on from here), or the perch is gone
          if (trip === t && !leg.el.isConnected) {       // gone: on from here, in this very frame, not on the next tick
            var gone = leg.el, alt = fallbackEl(gone);
            if (work === gone) work = null;
            if (alt) { t.res(false); trip = { seat: fallbackSeat(alt), res: function () {} }; }
          }
          return false;
        }
        setSeat(leg);
        if (trip !== t) return false;
      }
      var fin = legs[legs.length - 1];
      if (fin.want != null && Math.abs(fin.px - fin.want) > 6) {   // it landed where it could reach, not where it was sent: it walks the rest of the edge
        var want = fin.want; fin.want = null;
        var w = await walk(want, t);
        if (w === null) return null;
        if (w === false) return false;
      }
      return true;
    }
    function fallbackEl(not) {     // where it goes when its trip's perch is gone: its work, the seat it left, home: the first it can be seen on
      var list = [work, st.seat && st.seat.el, homeEl()];
      for (var i = 0; i < list.length; i++) { var e = list[i]; if (e && e !== not && e.isConnected && edgeSeen(e) && open(e, mid(e).x)) return e; }
      return null;
    }
    function fallbackSeat(el) { return seatFor(el, st.seat && st.seat.el === el ? st.seat.px : undefined); }
    function route(seat, from) {  // longer trips take two or three hops, using perches on the way as stepping stones (from: the seat it will have landed on, else where it is now)
      var legs = [], cur = from ? seatPt(from) : { x: st.x, y: st.y }, dest = seatPt(seat), used = [seat.el, st.seat && st.seat.el, from && from.el];
      var dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
      for (var k = 0; k < 2 && dist(cur, dest) > 340; k++) {
        var cands = [], best = null, left = dist(cur, dest);
        perches().concat([homeEl()]).forEach(function (el) {   // the stone that adds the least detour, and gets it meaningfully closer
          if (!el || used.indexOf(el) >= 0) return;
          var r = rect(el), m = margin(r), mx = cClamp((cur.x + dest.x) / 2 - r.left, m, r.width - m), pt = { x: r.left + mx, y: r.top };
          var d1 = dist(cur, pt), d2 = dist(pt, dest), score = d1 + d2 + Math.abs(d1 - d2) * 0.25;   // and splits the trip evenly
          if (d1 < 100 || d1 > 460 || d2 < 100 || d2 > left - 120 || d1 + d2 > left * 1.25) return;   // on the way, not a detour
          if (!from && st.mode === 'air' && r.top < cur.y - 8) return;          // in the air, a stone above it would be a kick up from a fall: only a stone it can come down onto
          cands.push({ el: el, px: mx, score: score });
        });
        cands.sort(function (a, b) { return a.score - b.score; });
        for (var c = 0; c < cands.length && c < 4 && !best; c++) {   // a stone is a seat too: never on text; the best few are measured, the first clear one wins
          var sp = spot(cands[c].el, cands[c].px);
          if (sp.hit <= 4) best = { el: cands[c].el, px: sp.px };
        }
        if (!best) break;
        legs.push(best); used.push(best.el); cur = seatPt(best);
      }
      legs.push(seat);
      return legs;
    }
    /* An arc in the air (a plan from planArc) t ms after it starts, from where it started: [x, y, vx, vy]. Gravity, plus one push (ax, ay) that is at its fullest in the
       frame it starts and falls off in a straight line to nothing L ms later; from there on it is gravity alone. Turned the wrong way (only when it hardly moves sideways),
       it first pushes sideways at the full budget (a1) for ts ms, until it stops going that way. */
    function arcPd(s, L) { return s <= L ? s * s / 2 - s * s * s / (6 * L) : L * L / 3 + L * (s - L) / 2; }   // how far a push of 1 that falls off over L ms has moved it after s ms
    function arcPv(s, L) { return s <= L ? s - s * s / (2 * L) : L / 2; }                                      // and how fast
    function arcAt(P, t) {
      var k = Math.min(t, P.ts), s = Math.max(0, t - P.ts), X1 = P.vx * k + P.a1 * k * k / 2, V1 = P.vx + P.a1 * k;
      return [X1 + V1 * s + P.ax * arcPd(s, P.L), P.vy * t + P.g * t * t / 2 + P.ay * arcPd(s, P.L), V1 + P.ax * arcPv(s, P.L), P.vy + P.g * t + P.ay * arcPv(s, P.L)];
    }
    function arcPush(P, t) { if (t < P.ts) return [P.a1, 0]; var w = Math.max(0, 1 - (t - P.ts) / P.L); return [P.ax * w, P.ay * w]; }
    /* The arc a body already moving at v (px/ms) takes onto seat's edge under gravity g, or null. Cinder is a hopper, not a flyer: it steers only where that cannot look
       wrong, and everywhere else it lands and hops (journey). Steering a flight it is already in, it lands only ahead of itself, the way it is going, unless it hardly moves
       sideways (under 2 px a frame): a reversal never steers. Every push beyond gravity comes from one budget, |a − g| <= A (the hop's own sideways bound); it is at its fullest
       in the re-target frame and falls off in a straight line, so that the last 8 frames of the flight (or its last 40%, if that is less) are gravity alone and the descent curves
       and steepens like anything thrown. Down it is gravity at the fall's own time whenever it can be (T starts there and grows by 6%, up to 700 ms, a normal hop's time); with a
       longer time the push holds it up early, and then it still never rises once it falls and comes down onto the edge, speeding up. A flight it is already in is also kept from
       crossing the path flown since it left the ground (or its own), and from passing nearer than 2 px to it. Not so when it goes on to the landing it was already making (on),
       nor for a drop or a fling, whose flight starts here. A flight that starts at a release (rel: a drop, a fling, a catch) has nothing under it to push against: it is never
       pushed up (g + ay >= 0 at the push's fullest), so it never climbs with nothing under it. It lands on the clear place nearest where it was sent; none in reach: the nearest place. */
    function planArc(seat, v, g, x0, y0, on, rel) {
      var d0 = seatPt(seat), rr = rect(seat.el), mg = margin(rr), SL = rr.left + mg, SR = Math.max(SL, rr.right - mg);
      var vx = v[0], vy = v[1], dy = d0.y - y0, vcap = Math.max(1.5 * Math.hypot(vx, vy), 1), A = 0.012, VMIN = 0.12;
      if (vy >= 0 && dy <= 0 && dy > -1.5 && x0 >= SL - 4 && x0 <= SR + 4) { var lx = cClamp(x0, SL, SR); return { T: 1, L: 1, land: lx, vx: vx, vy: vy, g: g, ts: 0, a1: 0, ax: 3 * (lx - x0 - vx), ay: 3 * (dy - vy - g / 2) }; }   // on the edge already: it lands now
      var disc = vy * vy + 2 * g * dy, Ty = disc >= 0 ? (-vy + Math.sqrt(disc)) / g : 0, T0 = Ty > 0 ? Math.max(Ty, 1) : 30, obs = obstacles(rr), clear = [], all = [];
      for (var px = mg; px <= rr.width - mg + 0.5; px += 3) { all.push(rr.left + px); if (Math.round(px - mg) % 6 === 0 && covered(obs, rr.left + px, rr.top) <= 4) clear.push(rr.left + px); }
      all.push(cClamp(x0 + vx * T0, SL, SR));                                   // and where it lands with no push at all: in reach even when the edge is under a frame away
      if (on) clear.push(all[all.length - 1]);                                  // going on to the landing it was making: that very place, so the flight goes on unchanged
      var nearest = function (a, b) { return Math.abs(a - d0.x) - Math.abs(b - d0.x); }, steer = !on && path.length > 1;   // steering a flight it is already in (a drop or a fling starts one here: no path behind it)
      var ahead = steer && Math.abs(vx) >= 0.12;                                // 2 px a frame sideways: it only lands the way it is going
      clear.sort(nearest); all.sort(nearest);
      return search(clear) || search(all);
      function search(xs) {
        for (var T = T0; T <= Math.max(700, T0 * 1.3); T *= 1.06) {
          var tail = Math.min(8 * 16.7, 0.4 * T);                                // the end of the flight that is gravity alone
          for (var k = 0; k < xs.length; k++) {
            var D = xs[k] - x0;
            if (ahead && D * vx < 0) continue;                                   // behind it: a reversal, it lands and hops instead
            var rev = vx * D < 0, ts = rev ? Math.abs(vx) / A : 0, a1 = rev ? (D > 0 ? A : -A) : 0, L = T - tail - ts;
            if (L <= 0) continue;
            var K = arcPd(T - ts, L), ax = (D - vx * ts - a1 * ts * ts / 2 - (vx + a1 * ts) * (T - ts)) / K, ay = (dy - vy * T - g * T * T / 2) / K;
            if (ax * ax + ay * ay > A * A) continue;                             // one budget for both
            if (rel && g + ay < 0) continue;                                     // a release: gravity only, or a push that never beats it
            var P = { T: T, L: L, land: xs[k], vx: vx, vy: vy, g: g, ts: ts, a1: a1, ax: ax, ay: ay }, ve = arcAt(P, T)[2];
            if (!rev && ax * vx < 0 && ve * vx < 0) continue;                     // slowing toward the place, it never turns back from it
            if (Math.abs(ve) > vcap || !falls(P)) continue;
            if (!steer || clearOfPath(P)) return P;
          }
        }
        return null;
      }
      function falls(P) {
        var fell = vy >= VMIN;
        for (var i = 1; i <= 40; i++) {
          var t = P.T * i / 40, w = arcAt(P, t)[3];
          if (w >= VMIN) fell = true; else if (fell) return false;              // once it falls it never slows to a stop or goes back up
          if (P.T - t <= 50 && P.g + arcPush(P, t)[1] < 0) return false;        // and it speeds up over the last frames: down onto the edge, not creeping onto it
        }
        return arcAt(P, P.T)[3] >= VMIN;
      }
      function clearOfPath(P) {
        var n = Math.max(8, Math.ceil(P.T / 8)), pts = [], m = path.length, i, j;
        for (i = 0; i <= n; i++) { var w = arcAt(P, P.T * i / n); pts.push([x0 + w[0], y0 + w[1]]); }
        for (j = 0; j < n; j++) {
          for (i = 0; i < m - 1; i++) {
            if (!(j === 0 && i === m - 2) && cCross(path[i], path[i + 1], pts[j], pts[j + 1])) return false;   // (the step it is on meets the arc where it starts)
            if (i < m - 3 && P.T * (j + 1) / n >= 25 && cNear(pts[j + 1], path[i], path[i + 1]) < 2) return false;
          }
          for (i = 0; i < j - 1; i++) if (cCross(pts[i], pts[i + 1], pts[j], pts[j + 1])) return false;
        }
        return true;
      }
    }
    /* A hop on a parabola: crouch (anticipation), push (the legs extend), stretch (takeoff), eyes on where it's going, squash (landing), settle.
       From a perch it is pushed off, never thrown: the feet are on the perch for at least 33 ms and as long as it takes (speed / A_LEG: 105 ms for a launch at 2 px/ms) while the body
       speeds up from rest, at a constant rate no more than A_LEG, to the speed the arc leaves with; the pose goes crouch, plain, stretch across it, and the arc starts from where the
       push ends, at that speed, and lands where it always did, after the same flight.
       o.v = [vx, vy] px/ms: it is already moving (re-targeted in the air, or a fling that has to climb), so the path starts from its live position at that speed, with no push;
       when no arc within the steering budget reaches a perch that is above it, there is nothing in the air to push against: it returns 'noarc' before it moves, and the
       caller lands it first (catchSeat). o.rel: the flight starts at a release (a drop, a fling): its plan is never pushed up. o.trip: a newer trip ends this one in the air. */
    async function hop(seat, o) {   // to a seat (read every frame, so a moving perch is followed); lands on it
      o = o || {};
      var x0 = st.x, y0 = st.y, d0 = seatPt(seat), dx = d0.x - x0, dy = d0.y - y0, dist = Math.hypot(dx, dy), fromAir = st.mode === 'air';
      var ms = o.ms || cClamp(300 + dist * 0.8, 350, 700), h = o.h != null ? o.h : cClamp(14 + dist * 0.2, 14, 80), sp = o.v ? Math.hypot(o.v[0], o.v[1]) : 0, shift = 0, landPx = null, plan = null, gr = cClamp(o.g || 0.0026, 0.0012, 0.006), byLive = null;
      if (o.v) {
        // Already moving: it goes on from where it is at the speed it has, on both axes, under the flight's own gravity; any push beyond gravity is one vector within a fixed budget
        // (planArc). When no arc within that budget reaches the perch, its sideways speed turns at the bounded rate and, going down to it, its speed down is its own; a perch
        // above that nothing reaches is not for this flight at all ('noarc').
        plan = o.plan !== undefined ? o.plan : planArc(seat, o.v, gr, x0, y0, o.on, o.rel);   // (o.plan: the caller planned it in this very frame)
        if (plan) { var rr = rect(seat.el), mg = margin(rr), pEnd = arcAt(plan, plan.T); ms = plan.T; shift = plan.land - d0.x; landPx = cClamp(plan.land - rr.left, mg, Math.max(mg, rr.width - mg)); }
        else {
          var vx = o.v[0], A = 0.012, vcap = Math.max(1.5 * sp, 1);
          if (sp > 0.5) ms = cClamp(1.6 * dist / sp, 200, ms);
          for (var m2 = ms, j = 0; j < 14; j++, m2 *= 1.2) { var ve = 2 * dx / m2 - vx; if (Math.abs(ve - vx) / m2 <= A && Math.abs(ve) <= Math.max(vcap, 1.6)) break; }
          ms = Math.min(m2, 2500);
          if (dy >= 0 && 2 * (dy - o.v[1] * ms) / (ms * ms) >= 0.0012) byLive = o.v[1] * ms;   // down to the perch (or level): it goes on at the speed it has down too, falling, not a new jump
          else return 'noarc';
        }
      }
      var src = o.from ? rect(o.from) : null, goal = M.point({ x: d0.x, y: d0.y, response: 0.12 });   // a perch that jumps mid-hop is followed by a spring, not a jump
      var inBox = false, pf = flying;     // the layer is clipped to a scroller in the air only for a flight that never leaves it: a hop in place, or from rest between two perches in one scroller
      if (o.inPlace) inBox = !!clipFor(seat.el);
      else if (st.mode === 'rest' && st.seat && st.seat.el.isConnected) { var c0 = clipFor(st.seat.el); inBox = !!c0 && c0 === clipFor(seat.el); }
      else if (st.mode === 'air' && pf && pf.box && pf.seat.el.isConnected) { var c1 = clipFor(pf.seat.el); inBox = !!c1 && c1 === clipFor(seat.el); }
      if (!o.keepLook) st.look = [cSign(dx, 6), cSign(dy, 40)];
      if (!o.bounce) { st.pose = 'crouch'; st.lean = 0; place(); if (!(await wait(o.prep || (dist > 160 ? 120 : 90)))) return null; }
      var TC = 0, sc = [0, 0], V1 = [0, 0], cx0 = st.x, cy0 = st.y, A_LEG = 0.019;   // A_LEG px/ms²: the most the legs push (about 7 g)
      var s0 = !fromAir && st.seat && st.seat.el.isConnected ? st.seat : null, q0 = s0 && seatPt(s0), cox = 0, coy = 0;   // the perch it pushes off: if it moves meanwhile, the body goes with it
      if (!fromAir) {
        path = [[cx0, cy0]];                             // it leaves the ground here
        x0 = cx0; y0 = cy0;                              // from where it stands after the crouch (a perch that moved meanwhile carried it)
        if (!o.v) {
          var h0 = h, launch = function (px, py) {       // the arc's launch velocity (px/ms) from a start point, and its apex height there
            var hh = inBox ? boxedH(seat.el, py, d0.y, h0, !!o.inPlace) : h0;
            return { h: hh, v: [(d0.x - px) / ms, hopB(py, d0.y, hh) / ms] };
          };
          for (var k = 0, L, tc = 33; k < 6; k++) {      // the push is as long as the legs need for that speed (never a shorter one: that would be a harder push than A_LEG); the arc then leaves from where the push ends, so the speed it leaves at moves with it
            L = launch(cx0 + sc[0], cy0 + sc[1]);
            tc = Math.max(Math.hypot(L.v[0], L.v[1]) / A_LEG, 33);
            sc = [L.v[0] * tc / 2, L.v[1] * tc / 2];
          }
          TC = tc; V1 = [2 * sc[0] / TC, 2 * sc[1] / TC];
          x0 = cx0 + sc[0]; y0 = cy0 + sc[1]; h = launch(x0, y0).h;
        }
      } else if (inBox && !o.v) h = boxedH(seat.el, y0, d0.y, h, !!o.inPlace);
      st.mode = 'air'; st.lean = 0; flying = { seat: seat, box: inBox, v: o.v ? o.v.slice() : null }; tagAt();   // (the tag is out from the moment it is in the air)
      var ok = await anim(TC + ms, function (P, dt) {
        var T = P * (TC + ms), inC = T < TC, p = TC ? Math.max(0, (T - TC) / ms) : P;   // T ms into the push and the arc; p: how far along the arc
        if (inC && s0 && s0.el.isConnected) { var q = seatPt(s0); cox = q.x - q0.x; coy = q.y - q0.y; if (o.from && o.from.isConnected) src = rect(o.from); }   // as at rest, a perch that moves carries it
        else if (cox || coy) { x0 += cox; y0 += coy; cox = coy = 0; }              // it has left it: the arc starts from where the push carried it
        var was = seat.el; adopt(seat); if (o.to === was) o.to = seat.el;
        var stop = !inC && ((o.trip && trip !== o.trip) || !seat.el.isConnected);   // a newer trip, or the perch is gone: this frame still moves, then it ends in the air (not in the push: that goes on to the arc)
        if (stop && p >= 1 && seat.el.isConnected) stop = false;          // unless it reaches the edge in this very frame: then it has landed, and the newer trip is a hop from here
        var d = seatPt(seat); goal.to(d.x, d.y); goal.step(dt); d = { x: goal.x.value, y: goal.y.value };
        var dd = d.y - y0, b = hopB(y0, d.y, h), ex = d.x + shift - x0, bx = ex, py = st.y;
        if (inC) {       // the push: from rest to V1 at a constant rate, the feet on the perch
          var u = T / TC;
          st.x = cx0 + cox + sc[0] * u * u; st.y = cy0 + coy + sc[1] * u * u;
          flying.v = [V1[0] * u, V1[1] * u];
          gAir = cClamp(2 * (dd - b) / (ms * ms), 0.0012, 0.006);
        } else if (plan) {      // gravity and the planned push; the edge is read now, so a perch that moves is met (what it moved is blended in, w(p) = p²(3 − 2p))
          var w = arcAt(plan, p * ms), mx = ex - pEnd[0], my = dd - pEnd[1], bl = p * p * (3 - 2 * p), bv = 6 * p * (1 - p) / ms;
          st.x = x0 + w[0] + mx * bl; st.y = y0 + w[1] + my * bl;
          flying.v = [w[2] + mx * bv, w[3] + my * bv];
          gAir = gr;                                    // this flight's gravity: a trip that re-targets it goes on with the same
        } else {         // y(p) = y0 + b·p + (dd − b)·p²; a push-off carries its sideways speed exactly, and going down to its perch its speed down too
          if (o.v) bx = o.v[0] * ms;
          if (byLive != null) b = byLive;
          gAir = cClamp(2 * (dd - b) / (ms * ms), 0.0012, 0.006);
          st.x = x0 + bx * p + (ex - bx) * p * p;
          st.y = y0 + b * p + (dd - b) * p * p;
          flying.v = [(bx + 2 * (ex - bx) * p) / ms, (b + 2 * (dd - b) * p) / ms];
        }
        if (stop && trip && trip !== o.trip && trip.seat && trip.seat.el.isConnected) {      // this frame ends the trip: if it would carry it through the edge of the perch it is now sent to, it stops on the edge
          var nt = seatPt(trip.seat), nr = rect(trip.seat.el), nm = margin(nr);
          if (py <= nt.y && st.y > nt.y && st.x >= nr.left + nm - 4 && st.x <= nr.right - nm + 4) st.y = nt.y;
        }
        path.push([st.x, st.y]);
        var tr = o.to ? rect(o.to) : null;      // the shadow falls on whichever surface is under it: the one it left, then the one it's heading for
        st.ground = p < 0.5 ? (src && st.x > src.left && st.x < src.right ? src.top : null) : (!tr || (st.x > tr.left && st.x < tr.right)) ? d.y : null;
        st.pose = inC ? (T < TC * 0.34 ? 'crouch' : h > 10 && T >= TC * 0.67 ? 'stretch' : 'n') : h > 10 && (p < 0.3 || p > 0.8) ? 'stretch' : 'n';   // the push blends crouch to stretch
        if (stop) return false;
      });
      if (!ok) return ok;
      if (landPx != null) { if (Math.abs(landPx - seat.px) > 1 && seat.want == null) seat.want = seat.px; seat.px = landPx; }   // it lands where it could reach; it walks to where it was sent
      setSeat(seat);
      st.pose = 'squash'; if (o.puff && !cRM) cPuff(c, o.puff); place();
      var next = !!o.trip && trip !== o.trip;           // a newer trip is waiting (asked for in the frame it landed): the squash's beat, then a bounce, the seam of a chained landing
      if (o.chain || next) { if (next) onward = true; return wait(70); }
      if (!(await wait(o.land || 100))) return null;
      st.pose = 'crouch'; place();
      if (!(await wait(70))) return null;
      st.pose = 'n'; place();
      return true;
    }
    async function walk(px, t) {      // shuffle along the same edge, one pixel of bob a step
      var seat = st.seat, from = seat.px, d = px - from, ms = cClamp(Math.abs(d) * 9, 260, 900);
      st.look = [cSign(d), 0]; st.lean = cSign(d);
      var ok = await anim(ms, function (p) {
        if (t && trip !== t) return false;                // a newer trip: on from wherever along the edge it is
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        seat.px = from + d * e; st.off[1] = Math.floor(p * ms / 90) % 2 ? -1 : 0;
      });
      st.off[1] = 0; st.lean = 0;
      if (ok === null) return null;
      if (ok === false) return false;
      seat.px = px; return true;
    }
    function faded() { return +getComputedStyle(wrap).opacity < 0.01; }   // drawn to nothing (a page that is busy delays the first frame of a transition: the clock alone is not enough)
    async function fadeTo(seat, t, v) {  // reduced motion, or out of sight, or in the air (v, px/ms) with nowhere to land: fade out, move, fade in
      fading = true;
      try {
        setShown(false);
        var vv = v && st.mode === 'air' ? v.slice() : null;      // in the air it goes on falling while it fades: no stop without a force
        var out = await anim(fadeMs() + 400, function (p, dt) {    // the fade-out (--dur-base, maybe begun a moment ago) is over before it moves
          if (vv) drift(vv, gAir, dt * 1000);
          if (faded()) return false;
        });
        if (out === null) return null;
        if (t && trip !== t) return false;
        setSeat(seat); st.pose = 'n'; place();
        if (!(await wait(0))) return null;               // a frame, still unseen: it is never seen mid-move
        setShown(edgeSeen(seat.el, st.x));
        return true;
      } finally { fading = false; }
    }
    async function shake(n, ms) { for (var i = 0; i < n; i++) { st.off[0] = i === n - 1 ? 0 : i % 2 ? -1 : 1; place(); if (!(await wait(ms))) { st.off[0] = 0; return null; } } return true; }
    async function hopHere(h, ms, puff) {     // a hop in place; puff: sparks shaken loose on landing
      var seat = st.seat; if (!seat) return false;
      return hop(seat, { h: h, ms: ms, prep: 70, keepLook: true, from: seat.el, to: seat.el, puff: puff, inPlace: true });
    }

    /* ---- the person: hover, click, drag and drop ----
       Pressing answers at once (it braces); carried, it tracks the pointer 1:1 from where it was grabbed and rubber-bands at the window's edges;
       let go, the pointer's speed is handed to it: sideways a spring carries it, down gravity does, onto the perch nearest where that speed would take it. */
    hit.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') { hover = true; place(); } });
    hit.addEventListener('pointerleave', function () { hover = false; place(); });
    hit.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || down) return;
      e.preventDefault();
      try { hit.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers can't be captured */ }
      var X = st.x + slack.x.value, Y = st.y + slack.y.value;          // grabbed where it is drawn
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: X - e.clientX, oy: Y - e.clientY };
      pt = [e.clientX, e.clientY]; track.reset(); track.push(e.timeStamp, X, Y);
      input();
      if (st.mode === 'air') pickUp();                                  // caught in the air: no waiting for it to land
      else { cut(); pressed = true; place(); }                          // held: nothing it was doing goes on while the hand is on it
    });
    hit.addEventListener('pointermove', function (e) {
      if (!down || e.pointerId !== down.id) return;
      pt = [e.clientX, e.clientY];
      if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 4) pickUp();
      if (!dragging) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;   // the release speed is the body's: past the window's edge it moves at the band's rate, not the hand's
      (evs && evs.length ? evs : [e]).forEach(function (q) { track.push(q.timeStamp, bandX(q.clientX + down.ox), bandY(q.clientY + down.oy)); });
      carry(); kick();
    });
    function bandX(x) { return M.band(x, 11 * s, innerWidth - 11 * s, innerWidth); }
    function bandY(y) { return M.band(y, 18 * s, innerHeight, innerHeight); }
    function carry() {      // 1:1 with the pointer, the grab kept; past the window's edge it rubber-bands; carried by the top, it hangs lower
      st.x = bandX(pt[0] + down.ox);
      st.y = bandY(pt[1] + down.oy) + hang.value;
    }
    function release(e) {
      if (!down || e.pointerId !== down.id) return;
      down = null; pressed = false; document.documentElement.style.cursor = ''; hit.style.cursor = 'grab';
      if (dragging) { drop(); return; }
      place(); if (e.type === 'pointerup') click();
      var h = held; held = null;
      if (h) { var go = function () { return busy && running ? running.then(go, go) : act(h.fn).then(h.res); }; go(); }   // what waited for the hand goes on, after the click's own reaction
      else if (trip && !busy) act(trips);
    }
    hit.addEventListener('pointerup', release);
    hit.addEventListener('pointercancel', release);
    hit.addEventListener('lostpointercapture', release);
    function pickUp() {
      cut(); dragging = true; dozing = false; pressed = false; onward = false;
      st.x += slack.x.value; st.y += slack.y.value; slack.set(0, 0);   // what was left of an easing is where it is now
      st.mode = 'drag'; st.pose = 'stretch'; st.off = [0, 0]; st.squint = false; st.ground = null; flying = null; tagAt();
      down.ox = st.x - down.x; down.oy = st.y - down.y;              // the grab, from where it is drawn now: whatever moved it since the press, nothing snaps
      hang.set(0); hang.to(2 * s);
      document.documentElement.style.cursor = 'grabbing'; hit.style.cursor = 'grabbing';
      setShown(true); carry(); kick();
    }
    function landing(x, y) {       // the first perch below the point, else the nearest one, else home
      var list = perches(), h = homeEl(), best = null, by = Infinity, bd = Infinity;
      if (h && list.indexOf(h) < 0 && edgeSeen(h)) list.push(h);
      list.forEach(function (el) { var r = rect(el); if (x >= r.left - 6 && x <= r.right + 6 && r.top >= y - 6 && r.top < by) { best = el; by = r.top; } });
      if (!best) list.forEach(function (el) { var r = rect(el), d = Math.hypot(cClamp(x, r.left, r.right) - x, r.top - y); if (d < bd) { best = el; bd = d; } });
      if (!best) return null;
      var r = rect(best);
      return { el: best, px: cClamp(x - r.left, margin(r), r.width - margin(r)) };
    }
    function drop() {
      var v = track.velocity(performance.now()), sp = Math.hypot(v[0], v[1]);
      if (sp < 60) v = [0, 0];                             // a hand that hardly moved lets go at rest
      v = [cClamp(v[0], -4000, 4000), cClamp(v[1], -4000, 4000)];       // the hand's speed, as it is: up it goes on up (fall flies the climb under gravity and the band's spring)
      dragging = false; st.lean = 0; hang.set(0); st.mode = 'air'; tagAt();        // st.y already holds the hang: it lets go from where it is drawn (and the tag stays out until it rests)
      var target = landing(st.x + M.project(v[0]), st.y + M.project(v[1]));    // where its speed would take it, not just where it is
      if (!target) { var kept = st.seat && st.seat.el.isConnected && st.seat; if (!kept) { st.mode = 'rest'; return; } target = { el: kept.el, px: kept.px }; }   // nowhere to land: back where it was picked up
      target = seatFor(target.el, target.px); heldUntil = Date.now() + 1500; flying = { seat: target }; path = [[st.x, st.y]];
      act(function () { return cRM ? fadeTo(target) : fall(target, v); });
    }
    function fallT(seat, vy, g) {  // the time gravity takes to bring it down onto seat's edge from where it is, at vy (never clamped: the speed it was let go at is the speed it has); Infinity: it never gets there
      var disc = vy * vy + 2 * g * (seatPt(seat).y - st.y);
      return disc >= 0 ? Math.max(1, (-vy + Math.sqrt(disc)) / g) : Infinity;
    }
    /* The spring that carries a falling body sideways onto its perch: critically damped (less so after a throw), a response of 0.85 of the fall's time (T ms; 0.1 to 0.45 s).
       It is a force of the model like any other, so its push is bounded: one step (dt s) changes the speed by at most C_AX x dt. x px, vx px/ms; the spring's own units are px and px/s. */
    function sway(x, vx, T, thrown) {
      var sp = M.spring({ value: x, velocity: vx * 1000, damping: thrown ? 0.8 : 1, response: cClamp(T / 1000 * 0.85, 0.1, 0.45) });
      sp.pull = function (tx, dt) {
        var x0 = sp.value, v0 = sp.velocity, lim = C_AX * 1e6 * dt;
        sp.to(tx); sp.step(dt);
        if (Math.abs(sp.velocity - v0) > lim) { sp.velocity = v0 + cSign(sp.velocity - v0) * lim; sp.value = x0 + (v0 + sp.velocity) / 2 * dt; }
        return sp.value;
      };
      return sp;
    }
    function fallable(seat, v, g) {   // a fall reaches it: the edge is not above it, the spring sideways need not be stiff, and that spring, bounded and run as fall runs it, is on the edge's place when the fall ends (within 4 px)
      var d0 = seatPt(seat), T = fallT(seat, v[1], g);
      if (d0.y < st.y - 8 || T === Infinity || Math.abs(d0.x - st.x) > 40 + 0.35 * T) return false;
      var sp = sway(st.x, v[0], T, Math.hypot(v[0], v[1]) > 0.4);
      for (var t = 0, dt; t < T; t += dt) { dt = Math.min(1000 / 60, T - t); sp.pull(d0.x, dt / 1000); }
      return Math.abs(sp.value - d0.x) <= 4;
    }
    /* In the air, and nothing within the steering budget reaches where it was going (a perch above it, or out of reach): there is nothing in the air to push against, so it falls
       and lands first, on the perch below it that is nearest where it was going and that it can still reach (a fall under gravity with a spring sideways, or a steered arc);
       from contact it can go on. The search takes a frame for each steered arc it tries (it goes on falling meanwhile, v is changed in place), so no frame is a long one.
       Resolves { seat, plan } (plan: the steered arc, or null for a fall), null when no perch below it can be reached, undefined when a hand or a newer motion cut it short.
       `not`: the element that cannot be reached. */
    async function catchSeat(v, g, want, not) {
      var w = seatPt(want), list = perches().concat([homeEl()]), cands = [], i, tried;
      list.forEach(function (el, k) {
        if (!el || el === not || list.indexOf(el) !== k) return;
        var r = rect(el), m = margin(r), px = cClamp(w.x - r.left, m, Math.max(m, r.width - m));
        cands.push({ el: el, px: px, d: Math.hypot(r.left + px - w.x, r.top - w.y) });
      });
      cands.sort(function (a, b) { return a.d - b.d; });
      var below = function (c) { return c.el.isConnected && rect(c.el).top >= st.y + 8; };
      for (i = 0; i < cands.length; i++) {       // a fall is judged at the place it will be seated at (never on text: seatFor may move it); that search costs a frame's worth, so one place a frame
        if (!below(cands[i]) || !fallable(cands[i], v, g)) continue;   // (the place as asked for: cheap, and it leaves out what cannot be reached)
        var seat = seatFor(cands[i].el, cands[i].px);
        if (fallable(seat, v, g)) return { seat: seat, plan: null };
        if ((await fallAFrame(v, g)) === null) return undefined;
      }
      for (i = 0, tried = 0; i < cands.length && tried < 4; i++) {
        if (!below(cands[i])) continue;
        var plan = planArc(cands[i], v, g, st.x, st.y, false, true);
        if (plan) { var r = rect(cands[i].el), m = margin(r); return { seat: { el: cands[i].el, px: cClamp(plan.land - r.left, m, Math.max(m, r.width - m)) }, plan: plan }; }   // (it lands where the plan says: a clear place already)
        tried++;
        if ((await fallAFrame(v, g)) === null) return undefined;
      }
      return null;
    }
    /* Free flight with nothing to steer to: one step of dt ms under gravity g and, outside the window's band, the band's spring (critically damped, 0.8 s: at the most the hand
       can draw it, 145 px, it pulls back at under 0.03 px/ms², a third of a px/ms a frame; toward the nearest edge of the band). The speed it has goes on from frame to frame:
       it changes only by these forces. v: px/ms, changed in place. */
    function drift(v, g, dt) {
      var w = 2 * Math.PI / 800, lo = 11 * s, hi = innerWidth - 11 * s, top = 18 * s, bot = innerHeight;
      var ex = st.x < lo ? st.x - lo : st.x > hi ? st.x - hi : 0, ey = st.y < top ? st.y - top : st.y > bot ? st.y - bot : 0;
      v[0] += (-w * w * ex - (ex ? 2 * w * v[0] : 0)) * dt;
      v[1] += (g - w * w * ey - (ey ? 2 * w * v[1] : 0)) * dt;
      st.x += v[0] * dt; st.y += v[1] * dt;
      if (flying) flying.v = v.slice();
    }
    /* One frame of falling while it is decided where to land: the work of deciding is not done in the frame it let go in. */
    function fallAFrame(v, g) { return anim(1, function (p, dt) { drift(v, g, dt * 1000); }); }
    async function fall(seat, v, caught, plan) { // gravity onto the perch, a squash and a shake; v: the speed it was let go at, px/s
      var g = 0.0026, u = [v[0] / 1000, v[1] / 1000];
      gAir = g;
      if (u[1] < 0) {       // let go going up: it goes on up at the speed it has, under gravity and the band's spring (past the window's edge it is held back by it), a frame at a time to the apex;
        while (u[1] < 0) if ((await fallAFrame(u, g)) === null) return null;   // from there it comes down (the arcs that decide where know no ceiling, so they start after it)
        return fall(seat, [u[0] * 1000, u[1] * 1000], caught);
      }
      var x0 = st.x, y0 = st.y, vy = u[1], T = fallT(seat, vy, g), den = vy * T + g * T * T / 2;
      if (!fallable(seat, u, g)) {      // up there, or too far across for the spring (its push is bounded): a hop that starts from here at this speed
        var far = await hop(seat, { bounce: true, to: seat.el, v: [u[0], vy], g: g, plan: plan, rel: true });
        if (far === 'noarc') {                                      // nothing in the air reaches it: it falls and lands first, where it can, and stays there
          var vv = [u[0], vy];
          if (caught || (await fallAFrame(vv, g)) === null) return caught ? fadeTo(seat, null, vv) : null;
          var cs = await catchSeat(vv, g, seat, seat.el);
          return cs === undefined ? null : cs ? fall(cs.seat, [vv[0] * 1000, vv[1] * 1000], true, cs.plan) : fadeTo(seat, null, vv);
        }
        if (far !== true || seat.want == null || Math.abs(seat.px - seat.want) <= 6) return far;
        var want = seat.want; seat.want = null;                     // it landed where it could reach: it walks the rest of the edge
        return walk(want);
      }
      var xs = sway(x0, u[0], T, Math.hypot(u[0], vy) > 0.4);
      st.mode = 'air'; st.pose = 'stretch'; st.look = [0, 1]; tagAt();
      var ok = await anim(T, function (p, dt) {
        adopt(seat);
        var t = p * T, f = (vy * t + g * t * t / 2) / den, d = seatPt(seat), r = rect(seat.el);
        st.x = xs.pull(d.x, dt); st.y = y0 + f * (d.y - y0);
        st.lean = cClamp(Math.round(xs.velocity / 450), -2, 2);
        st.ground = st.x > r.left && st.x < r.right ? d.y : null;
      });
      if (!ok) return ok;
      setSeat(seat); st.pose = 'squash'; st.wide = true; place();
      if (!(await wait(110))) return null;
      st.pose = 'crouch';
      if (!(await shake(4, 55))) return null;
      st.pose = 'n'; st.wide = false; place();
      return true;
    }
    function click() {
      var now = Date.now();
      clicks = clicks.filter(function (t) { return now - t < 1400; }); clicks.push(now);
      if (clicks.length >= 3 && now > calmUntil) { clicks = []; calmUntil = now + 1600; act(dizzy); return; }
      if (now - lastNod < 1000 || now < calmUntil) return;
      lastNod = now;
      act(function () { st.happy = true; return cRM ? flash() : hopHere(8, 300, 4).then(function (ok) { return ok && wait(260); }); });
    }
    async function dizzy() {       // rapid clicks: the eyes roll and it shakes it off, quietly
      if (cRM) return flash();
      for (var i = 0; i < 9; i++) { st.look = C_DIRS[i % 8]; st.off[0] = i === 8 ? 0 : i % 2 ? -1 : 1; place(); if (!(await wait(70))) { st.off[0] = 0; return null; } }
      st.look = [0, 0]; st.squint = true; place();
      if (!(await wait(220))) return null;
      st.squint = false; place();
      return true;
    }
    async function flash() { st.wide = true; place(); var ok = await wait(500); st.wide = false; place(); return ok; }

    /* ---- attention and idle life (every tick) ---- */
    function mid(el) { var r = rect(el); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    function caret(el) {           // roughly where the text ends in the composer, so its eyes follow what's typed
      var r = rect(el), cs = getComputedStyle(el), v = String(el.value || el.textContent || '').split('\n').pop();
      measure.font = cs.font;
      return { x: r.left + parseFloat(cs.paddingLeft || 0) + Math.min(measure.measureText(v).width, r.width - 24), y: r.top + r.height / 2 };
    }
    function attention(now) {
      if (st.mode !== 'rest' || dragging || busy) return;
      var eye = { x: st.x, y: st.y - 9 * s }, tgt = null, near = function (p, d) { return Math.hypot(p.x - eye.x, p.y - eye.y) < d; };
      listening = now - typedAt < 1600 && !!typeEl;
      if (hover && pointer) tgt = pointer;
      else if (attendEl && now < attendUntil && attendEl.isConnected) tgt = mid(attendEl);
      else if (listening) tgt = caret(typeEl);
      else if (hovCtl && hovCtl.isConnected && pointer && now - pointerAt < 3000 && near(mid(hovCtl), 300)) tgt = mid(hovCtl);
      else if (work && st.seat && st.seat.el === work && c.mood === 'working') tgt = { x: st.x, y: st.y + 60 };
      else if (pointer && now - pointerAt < 4000 && near(pointer, 480)) tgt = pointer;
      else if (idleLook && now < idleLookUntil) tgt = { x: eye.x + idleLook[0] * 100, y: eye.y + idleLook[1] * 100 };
      var dx = tgt ? tgt.x - eye.x : 0, dy = tgt ? tgt.y - eye.y : 0;
      st.look = Math.hypot(dx, dy) < 20 ? [0, 0] : [Math.abs(dx) > Math.abs(dy) * 0.41 ? cSign(dx) : 0, Math.abs(dy) > Math.abs(dx) * 0.41 ? cSign(dy) : 0];
      st.lean = st.look[0] && Math.abs(dx) > 100 ? st.look[0] : 0;
    }
    function lookAround(now) { idleLook = C_DIRS[[0, 4, 0, 4, 7, 5, 1, 3][(Math.random() * 8) | 0]]; idleLookUntil = now + 1100 + Math.random() * 1300; }
    function fidget(now) {
      var r = Math.random(), seat = st.seat;
      if (r < 0.42) return lookAround(now);
      if (r < 0.64) return act(async function () {          // a small stretch, eyes shut (an idle act: second argument)
        st.pose = 'crouch'; place(); if (!(await wait(110))) return null;
        st.pose = 'stretch'; st.squint = true; place(); if (!(await wait(420))) return null;
        st.pose = 'crouch'; st.squint = false; place(); if (!(await wait(80))) return null;
        st.pose = 'n'; place(); return true;
      }, true);
      if (r < 0.94 || now - lastWander < 60000) return act(async function () {   // a shuffle along the perch, to another clear spot
        var rr = rect(seat.el), want = seat.px + (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 28), sp = spot(seat.el, want);
        if (sp.hit > 0 || Math.abs(sp.px - seat.px) < 8 || rr.width < 24 * s) return true;
        return walk(sp.px);
      }, true);
      lastWander = now;
      return act(async function () {                        // very rarely: a hop to a nearby perch, a look around, and back
        var near = perches().filter(function (el) { if (el === seat.el) return false; var q = rect(el); return Math.hypot(q.left + q.width / 2 - st.x, q.top - st.y) < 340; });
        if (!near.length) return true;
        var there = seatFor(near[(Math.random() * near.length) | 0]), back = { el: seat.el, px: seat.px };
        var ok = await hop(there, { from: seat.el, to: there.el });
        if (!ok) return ok; setSeat(there);
        lookAround(Date.now());
        for (var i = 0; i < 26; i++) { if (trip || waiting) return true; if (!(await wait(100))) return null; }   // anything real: it stays where it is
        ok = await hop(back, { from: there.el, to: back.el });
        if (!ok) return ok; setSeat(back);
        return true;
      }, true);
    }
    function tick() {
      var now = Date.now();
      if (!st.seat) { var h0 = homeEl(); if (h0 && edgeSeen(h0)) { setSeat(seatFor(h0)); setShown(true); } else return; }
      if (wantHome && !busy) { var hw = homeSeen(); if (hw) { wantHome = false; travel(seatFor(hw)); } }   // home was out of sight when asked for: it goes once home shows
      if (follow) {
        var f = follow();
        if (f && f !== work) { followLost = 0; api.work(f, { mood: followMood }); }
        else if (!f && work) { if (!followLost) followLost = now; else if (now - followLost > 2000) { work = null; followLost = 0; api.home(); } }
      }
      if (c.mood === 'done' && cTick - c.t0 > 22) { c.mood = 'idle'; c.t0 = cTick; }
      if (!dragging && !busy && !trip && st.mode === 'air') {   // a trip that ended in the air (its perch went): down onto the seat it left, else home
        var back = fallbackEl(null);
        if (back) travel(fallbackSeat(back));
      }
      if (!dragging && !down && !busy && st.mode === 'rest') rest(now);
      attention(now);
      if (cTick >= nextBlink && !cRM) { blinkTo = cTick + 1 + (Math.random() < 0.3 ? 1 : 0); nextBlink = cTick + 25 + ((Math.random() * 40) | 0); if (Math.random() < 0.15) nextBlink = cTick + 4; }
      if (st.shown) place();
    }
    function rest(now) {
      var el = st.seat.el;
      if (!el.isConnected) {
        var same = replaced(st.seat);                      // the same place, drawn again by a re-render: it stays, with no hop
        if (same) { if (work === el) work = same; setSeat({ el: same, px: cClamp(st.x - rect(same).left, margin(rect(same)), rect(same).width - margin(rect(same))) }); return; }
        var h1 = homeEl(); if (h1 && h1 !== el) { work = work === el ? null : work; travel(seatFor(h1)); } else setShown(false);
        return;
      }
      if (!tracking && animating(el)) { late = true; startTrack(); }   // a Web Animation moves it: no event announces those
      var r = rect(el), seen = edgeSeen(el, st.x) && open(el, st.x);
      if (!lastR || r.left !== lastR.left || r.top !== lastR.top || r.width !== lastR.width) { lastR = r; if (!tracking) late = true; startTrack(); settleAt = now + 400; }
      if (!seen) {
        setShown(false);
        if (!hiddenSince) hiddenSince = now;
        var gone = !r.width && !r.height;
        if (gone || now - hiddenSince > 1500) {
          var alt = [work, homeEl()].filter(function (e) { return e && e !== el && edgeSeen(e) && open(e, mid(e).x); })[0];
          if (alt) { hiddenSince = 0; travel(seatFor(alt)); }
        }
        return;
      }
      hiddenSince = 0; setShown(true);
      if (now < heldUntil) return;                                // just put down: it stays a moment before going back to its work
      if (work && el !== work && edgeSeen(work) && open(work, mid(work).x)) { travel(seatFor(work)); return; }   // its work came into sight
      if (c.mood === 'idle' && !dozing && !hover && now - Math.max(lastInput, lastCall) > api.dozeAfter) { dozing = true; idleLook = null; place(); }
      if (hover || now - typedAt < 2000) return;
      if (!handDown && (settleAt && now > settleAt || cTick % 45 === 0)) {   // after layout settles, and now and then: is the spot still clear? Not with a button down: the hand is moving the layout (a pane's edge), and a hop of its own would leave the perch it rides
        settleAt = 0;
        var sp = spot(el, st.seat.px);
        if (sp.now > 40 && sp.hit < sp.now * 0.5 && Math.abs(sp.px - st.seat.px) > 4) { travel({ el: el, px: sp.px }); return; }
      }
      if (!cRM && !dozing && c.mood === 'idle' && now >= nextFidget && now - typedAt > 3000) { nextFidget = now + 4000 + Math.random() * 6000; fidget(now); }
    }
    function input() {
      lastInput = Date.now();
      if (dozing) { dozing = false; nextFidget = Date.now() + 5000; if (!cRM) act(function () { return shake(5, 60); }, true); else place(); }
    }

    document.addEventListener('pointermove', function (e) { pointer = { x: e.clientX, y: e.clientY }; pointerAt = Date.now(); input(); if (e.buttons && st.mode === 'rest') { drivenUntil = performance.now() + 300; startTrack(); } }, { passive: true });   // a drag elsewhere (a pane's edge) moves the perch: followed 1:1
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, function (e) { handDown = e.buttons !== 0; }, { passive: true, capture: true }); });   // a button is down somewhere: the hand is on something
    document.addEventListener('pointerover', function (e) { hovCtl = e.target.closest && !layer.contains(e.target) ? e.target.closest(C_CTL) : null; }, { passive: true });
    ['pointerdown', 'keydown', 'wheel'].forEach(function (t) { document.addEventListener(t, input, { passive: true, capture: true }); });
    document.addEventListener('input', function (e) {
      input();
      var h = homeEl();
      if (h && e.target.closest && h.contains(e.target)) { typedAt = Date.now(); typeEl = e.target; }
    }, true);
    window.addEventListener('scroll', function () { lastInput = Date.now(); scrollFrame = frameNo + 1; if (st.mode === 'rest') startTrack(); settleAt = Date.now() + 400; }, { capture: true, passive: true });   // scrolling is followed 1:1
    ['transitionrun', 'animationstart'].forEach(function (t) {   // a pane that folds, a panel that slides: what moves its perch is followed 1:1 from the first frame
      document.addEventListener(t, function (e) {
        var el = st.seat && st.seat.el, own = el && e.target.contains && e.target.contains(el);   // an ancestor of the perch moves it
        var layout = t === 'transitionrun' && /^(width|height|min-|max-|margin|padding|top|left|right|bottom|inset|flex|grid|gap|translate|scale)/.test(e.propertyName);   // so can a change of size anywhere
        if (layer.contains(e.target) || !(own || layout)) return;
        drivenUntil = performance.now() + 700;
        if (st.mode === 'rest' && st.seat && !tracking) startTrack();
      }, { capture: true, passive: true });
    });
    new MutationObserver(function (recs) {     // a style or class change at or above the perch can move it: follow from the next frame, not from the next tick
      var el = st.seat && st.seat.el;
      if (!el || st.mode !== 'rest') return;
      for (var i = 0; i < recs.length; i++) { var t = recs[i].target; if (!layer.contains(t) && t.contains(el)) { trackNow(); return; } }
    }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('resize', function () { clips = clips && new WeakMap(); startTrack(); settleAt = Date.now() + 400; });
    /* A route change is a fade, never a cut. A page that hides the layer for good (a route that has no Cinder) lets it fade out first (the layer is never display: none, which would
       take it away in the frame, but visibility: hidden once it has faded). A page that hides it and shows it again for the next one, in one commit: its perch went with the old page,
       so Cinder fades out where it stood and fades in at the next page's home, and is not seen crossing the screen. (A layer toggled with its perch still in the page, as React's
       double mount does, is left alone.) */
    var hideTimer = 0;
    function fadeAway() {      // what it was doing stops; in the air it goes on falling, under gravity and the band's spring, while it fades: no stop without a force
      var v = st.mode === 'air' ? flying && flying.v ? flying.v.slice() : [mv[0], mv[1]] : null;
      cut(); setShown(false);
      if (v) void anim(fadeMs(), function (p, dt) { if (st.mode !== 'air' || fading) return false; drift(v, gAir, dt * 1000); });   // (a fade of its own, fadeTo, takes over with this speed)
    }
    new MutationObserver(function () {
      clearTimeout(hideTimer);
      if (layer.hidden) {
        api.hush();      // a line about one page is never said on another
        fadeAway();
        hideTimer = setTimeout(function () { if (layer.hidden) layer.style.visibility = 'hidden'; }, fadeMs() + 40);
        return;
      }
      layer.style.visibility = '';
      if (!st.seat || st.seat.el.isConnected || !st.shown) return;
      fadeAway();
    }).observe(layer, { attributes: true, attributeFilter: ['hidden'] });
    /* A hidden tab pauses it: whatever was in the air stops. Back, it is where it was going (or still sitting), and if that place moved while the tab was away
       it is simply there, faded in, not a body crossing the screen. */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (st.mode === 'air' || jobs.length) cut(); return; }
      lastInput = Date.now();
      var seat = (trip && trip.seat) || (flying && flying.seat) || st.seat;
      if (!seat || !seat.el.isConnected || dragging) { startTrack(); return; }
      var p = seatPt(seat), moved = Math.hypot(p.x - st.x, p.y - st.y) > 4 || st.mode !== 'rest' || !st.seat || st.seat.el !== seat.el;
      if (moved && st.shown) {
        cut(); fading = true; fadeOn(false); wrap.style.opacity = '0'; st.shown = false; void wrap.offsetWidth;
        setSeat(seat); st.pose = 'n'; st.off = [0, 0]; st.lean = 0; st.look = [0, 0]; flying = null; place();
        if (trip && trip.seat === seat) { trip.res(true); trip = null; }
        requestAnimationFrame(function () { fadeOn(true); fading = false; setShown(edgeSeen(seat.el, st.x)); });
      } else startTrack();
    });

    /* ---- the API (every call counts as activity, so it never dozes straight after doing something) ---- */
    api.mood = function (m) { lastCall = Date.now();
      if (C_MOODS.indexOf(m) < 0) return api;
      if (m !== c.mood || m === 'done') { c.mood = m; c.t0 = cTick; }
      if (m !== 'idle') dozing = false; else nextFidget = Date.now() + 2500;
      place();
      return api;
    };
    api.work = function (el, opt) { lastCall = Date.now();
      if (!el || !el.isConnected) return Promise.resolve(false);
      var m = (opt && opt.mood) || 'working', target = edgeSeen(el) ? el : homeEl();   // out of sight: it works from home
      work = el;
      if (!target) return Promise.resolve(false);
      return travel(seatFor(target)).then(function (ok) { if (ok && work === el) api.mood(m); return ok; });
    };
    api.home = function () { lastCall = Date.now(); work = null; follow = null; var h = homeSeen(); if (!h) { wantHome = true; return Promise.resolve(false); } wantHome = false; return travel(seatFor(h)); };   // a hidden home: it stays put until home shows
    api.sit = function (el) {   // first paint: it is already sitting on el, no hop (for example asleep on a card). After mount it simply moves there
      if (!el) return api;
      if (!mounted) { sitFirst = el; return api; }
      if (!edgeSeen(el)) return api;
      var to = seatFor(el), at = seatPt(to), seen = st.shown || !faded();     // (still drawn while it fades out)
      if (seen && Math.hypot(at.x - st.x, at.y - st.y) > 48 && !cRM) { void act(function () { return fadeTo(to); }); return api; }   // not the same place: not a slide across the screen, nor a jump while it fades
      setSeat(to); setShown(true); place(); return api;
    };
    api.follow = function (target, opt) {
      follow = !target ? null : typeof target === 'function' ? target : typeof target === 'string' ? function () { return document.querySelector(target); } : function () { return target.isConnected ? target : null; };
      followMood = (opt && opt.mood) || 'working'; followLost = 0;
      return api;
    };
    api.attend = function (el, ms) { lastCall = Date.now(); attendEl = el; attendUntil = Date.now() + (ms || 2400); return api; };
    api.react = function (kind) { lastCall = Date.now();
      if (kind === 'done') {
        api.mood('done');
        return cRM ? Promise.resolve(true) : act(async function () { st.pose = 'stretch'; place(); var ok = await wait(220); st.pose = 'n'; place(); return ok; });
      }
      if (kind === 'startle') {
        var away = attendEl ? cSign(st.x - mid(attendEl).x, 4) || -1 : pointer ? cSign(st.x - pointer.x, 4) || -1 : -1;
        if (cRM || busy || !st.seat) { api.mood('help'); return Promise.resolve(true); }
        return act(async function () {
          var seat = st.seat, r = rect(seat.el), m = margin(r), px = cClamp(seat.px + away * 22, m, r.width - m);
          if (Math.abs(px - seat.px) < 8) px = seat.px;           // no room behind it: it jumps straight up
          var to = { el: seat.el, px: px }; st.wide = true; st.look = [-cSign(px - seat.px), 0];
          var ok = await hop(to, { bounce: true, h: 12, ms: 280, keepLook: true, from: seat.el, to: seat.el, inPlace: true });
          if (!ok) return ok;
          setSeat(to); api.mood('help');
          return true;
        });
      }
      if (kind === 'nod') return cRM ? act(flash) : act(function () { return hopHere(7, 280); });
      if (kind === 'delight') return act(function () { st.happy = true; return cRM ? flash() : hopHere(26, 480, 6).then(function (ok) { return ok && wait(500); }); });
      return Promise.resolve(false);
    };
    /* say(text, { ms, once, asked }): Cinder says text for ms once it is shown (long enough to read by default). once: a hint, said one time ever in this browser, by that name, and
       counted when it is first shown, not while it waits or while Cinder is in the air. A line that comes while another is said waits for it to end (of those that wait, the latest is
       the one said) unless it was asked for (a click on Cinder): that one replaces it at once, whatever is focused. Nothing else is said over the person's typing. A line with no one to
       see it (no Cinder on the page, the layer hidden, the tab hidden) is dropped, and a hint is not used up by it. */
    api.say = function (text, o) {
      o = o || {};
      var a = document.activeElement, typing = a && a.matches && a.matches('textarea, input:not([type]), input[type="text"], input[type="search"]') && a.value;
      if (!region || layer.hidden || document.hidden || (typing && !o.asked)) return;
      if (o.once && said().indexOf(o.once) >= 0) return;
      if (tag && !o.asked) { tagNext = { text: text, ms: o.ms, once: o.once }; return; }
      if (o.asked) tagNext = null;
      clearTimeout(tagTimer);
      if (tag) tag.remove();
      tag = document.createElement('div');
      tag.className = 'k-cinder-says'; tag.setAttribute('data-cinder-says', ''); tag.setAttribute('data-shown', 'no');
      tag.textContent = text;
      region.appendChild(tag);
      tagW = tag.offsetWidth; tagH = tag.offsetHeight;
      tagStart = { ms: o.ms != null ? o.ms : Math.max(2600, 1400 + text.length * 70), once: o.once, until: Date.now() + WAIT };   // about 14 characters a second, after a beat to find it; begun by tagAt, when it is first shown (within WAIT, else dropped)
      tagTimer = setTimeout(function () { tagEnd(true); }, WAIT);
      tagAt();
    };
    /* hush(): Cinder stops talking (the page it was talking about is gone). */
    api.hush = function () { clearTimeout(tagTimer); tagNext = null; tagStart = null; var t = tag; tag = null; tagOut(t); };
    api.state = function () { return { x: Math.round(st.x + slack.x.value), y: Math.round(st.y + slack.y.value), mode: dragging ? 'drag' : st.mode, hover: hover, pose: pressed && st.pose === 'n' ? 'crouch' : st.pose, mood: shownMood(), look: st.look.slice(), pressed: pressed, perch: st.seat && st.seat.el, work: work, shown: st.shown, busy: busy }; };
    api.el = layer;

    function mount() {
      document.body.appendChild(layer);
      region = document.createElement('div');
      region.className = 'k-cinder-says-region'; region.setAttribute('role', 'status');   // there before the first line, so a line that arrives is announced
      document.body.appendChild(region);
      mounted = true;
      var h = sitFirst && edgeSeen(sitFirst) ? sitFirst : homeEl();
      fadeOn(false);                                                // no motion on first paint: it is simply there
      if (h && edgeSeen(h)) { setSeat(seatFor(h)); setShown(true); }
      draw(); place();
      requestAnimationFrame(function () { requestAnimationFrame(function () { fadeOn(true); }); });
      cinders.push(c); cStart();
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    C_LIVE = api;
    return api;
  }

