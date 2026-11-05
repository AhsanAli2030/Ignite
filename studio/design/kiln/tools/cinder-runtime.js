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
     Cinder never speaks. It lives in a fixed layer with pointer-events: none; only its body takes the pointer.
     Frames come from the shared ticker; rAF runs only while it moves or its perch moves; nothing runs in a hidden tab. */
  var C_LIVE = null;
  var C_CTL = 'a[href],button,input,select,textarea,summary,label,[role="button"],[role="tab"],[role="option"],[role="checkbox"],[role="switch"],[contenteditable="true"],[contenteditable=""],[tabindex]:not([tabindex="-1"])';
  var C_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  function cClamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function cSign(v, dead) { return v > (dead || 0) ? 1 : v < -(dead || 0) ? -1 : 0; }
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
    if (C_LIVE) return C_LIVE;
    o = o || {};
    var s = +o.scale === 3 ? 3 : 2, AX = 16, AY = 23;            // the drawing is 32×26 sprite pixels; (AX, AY) is the middle of the body's bottom edge
    var homeSel = o.home || '.k-composer';
    var api = { dozeAfter: o.dozeAfter || 25000 };
    var layer = document.createElement('div');
    layer.className = 'k-cinder-layer'; layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;z-index:var(--layer-cinder,30);pointer-events:none;overflow:hidden;contain:strict';
    layer.innerHTML = '<div class="k-cinder-live" style="position:absolute;inset:0;opacity:0;transition:opacity 160ms ease">' +
      '<i class="k-cinder-live__shadow" style="position:absolute;left:0;top:0;height:' + s + 'px;will-change:transform"></i>' +
      '<div class="k-cinder-live__body" style="position:absolute;left:0;top:0;width:' + 32 * s + 'px;height:' + 26 * s + 'px;will-change:transform">' +
        '<svg width="' + 32 * s + '" height="' + 26 * s + '" viewBox="0 0 32 26" shape-rendering="crispEdges" style="position:absolute;inset:0;overflow:visible;pointer-events:none"></svg>' +
        '<i class="k-cinder-live__hit" style="position:absolute;left:' + (AX - 12) * s + 'px;top:' + (AY - 18) * s + 'px;width:' + 24 * s + 'px;height:' + 18 * s + 'px;pointer-events:auto;touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none"></i>' +
      '</div></div>';
    var wrap = layer.firstChild, shadow = wrap.firstChild, body = wrap.lastChild, svg = body.firstChild, hit = body.lastChild;
    var c = { el: layer, svg: svg, kind: 'portrait', scale: s, mood: 'idle', t0: cTick, look: [0, 0], hover: false, typing: false, puffs: [], visible: true, tick: tick };

    var st = { x: 0, y: 0, ground: 0, pose: 'n', lean: 0, look: [0, 0], off: [0, 0], mode: 'rest', seat: null, shown: false, squint: false, happy: false };
    var work = null, follow = null, followMood = 'working', followLost = 0, attendEl = null, attendUntil = 0, listening = false;
    var typedAt = 0, typeEl = null, pointer = null, pointerAt = 0, hovCtl = null, lastInput = Date.now(), lastCall = 0, dozing = false;
    var hover = false, down = null, dragging = false, vel = [0, 0], last = null, clicks = [], lastNod = 0, calmUntil = 0, preview = null;
    var gen = 0, jobs = [], raf = 0, tracking = 0, trip = null, busy = false, idleAct = false, running = null, waiting = false, lastR = null, hiddenSince = 0, settleAt = 0;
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
      return r.top >= t - 1 && r.top <= b - 6 && x >= l && x <= rr;
    }
    function under(x, y) { var list = document.elementsFromPoint(x, y); for (var i = 0; i < list.length; i++) if (!layer.contains(list[i])) return list[i]; return null; }
    function open(el, x) {       // nothing on top of the edge (a dialog, a sticky bar)
      var r = rect(el), u = under(cClamp(x, r.left + 2, r.right - 2), r.top + 2);
      return !!u && (el.contains(u) || u.contains(el));
    }
    function homeEl() { var list = document.querySelectorAll(homeSel); for (var i = 0; i < list.length; i++) if (edgeSeen(list[i])) return list[i]; return list[0] || null; }
    function homeSeen() { var h = homeEl(); return h && edgeSeen(h) ? h : null; }
    var wantHome = false, mounted = false, sitFirst = null;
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
    function kick() { if (!raf) raf = requestAnimationFrame(loop); }
    function loop(now) {
      raf = 0;
      jobs = jobs.filter(function (j) { return !j(now); });
      if (st.mode === 'rest' && st.seat) {
        var p = seatPt(st.seat);
        if (Math.round(p.x) !== Math.round(st.x) || Math.round(p.y) !== Math.round(st.y)) { st.x = p.x; st.y = p.y; st.ground = p.y; tracking = 20; }
        else if (tracking) tracking--;
        if (tracking) setShown(edgeSeen(st.seat.el, st.x));
      } else tracking = 0;
      if (dragging) {             // held still, it stops swinging: the velocity fades between pointer moves
        if (last && now - last.t > 40) { vel = [vel[0] * 0.8, vel[1] * 0.8]; st.lean = cClamp(Math.round(vel[0] / 0.45), -2, 2); st.look = [cSign(vel[0], 0.25), 1]; }
        preview = landing(st.x, st.y);
      }
      place();
      if (jobs.length || tracking || dragging) kick();
    }
    function startTrack() { tracking = 20; kick(); }   // follow the perch every frame until it has been still for 20 frames
    function anim(ms, fn) {        // fn(p) every frame for ms; resolves true at the end, null if a drag or a jump cut it short
      var g = gen, t0 = 0;
      return new Promise(function (res) {
        jobs.push(function (now) {
          if (g !== gen) { res(null); return true; }
          if (!t0) t0 = now;
          var p = ms > 0 ? Math.min(1, (now - t0) / ms) : 1;
          fn(p);
          if (p >= 1) { res(true); return true; }
          return false;
        });
        kick();
      });
    }
    function wait(ms) { return anim(ms, function () {}); }
    function cut() { gen++; var j = jobs; jobs = []; j.forEach(function (f) { f(0); }); }   // every running motion resolves null now

    function setShown(v) { if (v !== st.shown) { st.shown = v; wrap.style.opacity = v ? '1' : '0'; } }
    function shownMood() { var m = c.mood; return dozing ? 'asleep' : listening && (m === 'idle' || m === 'asleep') ? 'listening' : m; }
    function place() {
      var X = Math.round(st.x) - AX * s, Y = Math.round(st.y) - AY * s;
      body.style.transform = 'translate3d(' + X + 'px,' + Y + 'px,0)';
      var g = dragging ? preview && seatPt(preview) : st.ground != null && { x: st.x, y: st.ground };
      if (g) {
        var hgt = dragging ? 60 : Math.max(0, st.ground - st.y), n = st.pose === 'squash' ? 14 : st.pose === 'stretch' ? 10 : 12;
        n = Math.max(6, n - 2 * Math.round(hgt / (10 * s)));
        var warm = c.mood === 'working' && work && st.seat && st.seat.el === work && st.mode === 'rest' && !cRM;
        shadow.style.width = n * s + 'px';
        shadow.style.transform = 'translate3d(' + (Math.round(g.x) - n * s / 2) + 'px,' + Math.round(g.y) + 'px,0)';
        shadow.style.background = warm ? 'rgba(255,106,20,' + (0.32 + (cHash(cTick, 3, 7) % 4) * 0.06).toFixed(2) + ')' : 'rgba(0,0,0,.45)';
        shadow.style.opacity = (dragging ? 0.6 : cClamp(1 - hgt / 110, 0.25, 1)).toFixed(2);
      } else shadow.style.opacity = '0';
      if (key() !== lastKey) draw();
    }
    function animated() { var m = shownMood(); return m === 'working' || m === 'asleep' || (m === 'done' && cTick - c.t0 < 20) || c.puffs.length; }
    function key() { return [st.pose, st.lean, st.look, st.off, hover && st.mode === 'rest', shownMood(), blinking(), st.squint, st.happy, animated() && !cRM ? cTick : 0].join('|'); }
    function blinking() { return cTick < blinkTo; }
    function draw() {
      lastKey = key();
      var mood = shownMood(), t = cRM ? (mood === 'done' ? c.t0 + 18 : 0) : cTick, dt = Math.min(t - c.t0, 18);
      var map = C_DITHERED.slice(0, 18).map(function (r) { return r.split(''); });
      var still = mood === 'asleep' || (mood === 'done' && dt < 12), lx = still ? 0 : st.look[0], ly = still ? 0 : st.look[1];
      var wide = mood === 'listening' || (hover && !dragging) || dragging || st.wide;
      cEyes(map, C_EYES.portrait, mood, lx, ly, wide, st.squint || (blinking() && !wide), st.happy && mood !== 'asleep');
      var pose = st.pose === 'n' && mood === 'asleep' && !cRM && t % 28 >= 19 ? 'crouch' : st.pose;   // asleep, it breathes: a slow sigh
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
      st.seat = seat; st.mode = 'rest';
      var p = seatPt(seat); st.x = p.x; st.y = p.y; st.ground = p.y; lastR = rect(seat.el);
      place();
    }
    function travel(seat) {        // one trip at a time: a newer one takes over once the current hop lands; the older promise resolves false
      return new Promise(function (res) {
        if (trip) trip.res(false);
        trip = { seat: seat, res: res };
        if (!busy && !dragging) act(trips);
      });
    }
    /* One thing at a time. Idle life (idle = true) never queues; anything real waits for a fidget to finish, never for more. */
    function act(fn, idle) {
      if (dragging) return Promise.resolve(false);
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
      while (trip && !dragging) {
        var t = trip, ok = await journey(t);
        if (ok === null) break;                         // a drag cut in: the trip waits until it is put down
        if (trip === t) { trip = null; t.res(ok); }
      }
      return true;
    }
    async function journey(t) {
      var seat = t.seat;
      if (!seat.el.isConnected) return false;
      if (cRM || !st.shown || !edgeSeen(seat.el)) return fadeTo(seat);
      if (st.seat && st.seat.el === seat.el && st.mode === 'rest') {
        var d = Math.abs(seat.px - st.seat.px);
        if (d < 3) return true;
        if (d < 96) return walk(seat.px);
      }
      var legs = route(seat);
      for (var i = 0; i < legs.length; i++) {
        var leg = legs[i], lastLeg = i === legs.length - 1;
        var ok = await hop(leg, { bounce: i > 0, chain: !lastLeg, from: st.seat && st.seat.el, to: leg.el });
        if (ok === null) return null;
        setSeat(leg);
        if (trip !== t) return false;
      }
      return true;
    }
    function route(seat) {        // longer trips take two or three hops, using perches on the way as stepping stones
      var legs = [], cur = { x: st.x, y: st.y }, dest = seatPt(seat), used = [seat.el, st.seat && st.seat.el];
      var dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
      for (var k = 0; k < 2 && dist(cur, dest) > 340; k++) {
        var cands = [], best = null, left = dist(cur, dest);
        perches().concat([homeEl()]).forEach(function (el) {   // the stone that adds the least detour, and gets it meaningfully closer
          if (!el || used.indexOf(el) >= 0) return;
          var r = rect(el), m = margin(r), mx = cClamp((cur.x + dest.x) / 2 - r.left, m, r.width - m), pt = { x: r.left + mx, y: r.top };
          var d1 = dist(cur, pt), d2 = dist(pt, dest), score = d1 + d2 + Math.abs(d1 - d2) * 0.25;   // and splits the trip evenly
          if (d1 < 100 || d1 > 460 || d2 < 100 || d2 > left - 120 || d1 + d2 > left * 1.25) return;   // on the way, not a detour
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
    /* A hop on a parabola: crouch (anticipation), stretch (takeoff), eyes on where it's going, squash (landing), settle. */
    async function hop(seat, o) {   // to a seat (read every frame, so a moving perch is followed); lands on it
      o = o || {};
      var dest = function () { return seatPt(seat); };
      var x0 = st.x, y0 = st.y, d0 = dest(), dx = d0.x - x0, dy = d0.y - y0, dist = Math.hypot(dx, dy);
      var ms = o.ms || cClamp(300 + dist * 0.8, 350, 700), h = o.h != null ? o.h : cClamp(14 + dist * 0.2, 14, 80);
      var src = o.from ? rect(o.from) : null;
      if (!o.keepLook) st.look = [cSign(dx, 6), cSign(dy, 40)];
      if (!o.bounce) { st.pose = 'crouch'; st.lean = 0; place(); if (!(await wait(o.prep || (dist > 160 ? 120 : 90)))) return null; }
      st.mode = 'air'; st.lean = 0;
      var ok = await anim(ms, function (p) {
        var d = dest(), top = Math.min(y0, d.y) - h, a0 = y0 - top, dd = d.y - y0, q = Math.sqrt(Math.max(0, a0 * (a0 + dd))), a = dd + 2 * a0 + 2 * q, b = dd - a;
        st.x = x0 + (d.x - x0) * p; st.y = y0 + b * p + a * p * p;
        var tr = o.to ? rect(o.to) : null;      // the shadow falls on whichever surface is under it: the one it left, then the one it's heading for
        st.ground = p < 0.5 ? (src && st.x > src.left && st.x < src.right ? src.top : null) : (!tr || (st.x > tr.left && st.x < tr.right)) ? d.y : null;
        st.pose = h > 10 && (p < 0.3 || p > 0.8) ? 'stretch' : 'n';
      });
      if (!ok) return null;
      setSeat(seat);
      st.pose = 'squash'; if (o.puff && !cRM) cPuff(c, o.puff); place();
      if (o.chain) return wait(70);
      if (!(await wait(o.land || 100))) return null;
      st.pose = 'crouch'; place();
      if (!(await wait(70))) return null;
      st.pose = 'n'; place();
      return true;
    }
    async function walk(px) {      // shuffle along the same edge, one pixel of bob a step
      var seat = st.seat, from = seat.px, d = px - from, ms = cClamp(Math.abs(d) * 9, 260, 900);
      st.look = [cSign(d), 0]; st.lean = cSign(d);
      var ok = await anim(ms, function (p) {
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        seat.px = from + d * e; st.off[1] = Math.floor(p * ms / 90) % 2 ? -1 : 0;
      });
      st.off[1] = 0; st.lean = 0;
      if (!ok) return null;
      seat.px = px; return true;
    }
    async function fadeTo(seat) {  // reduced motion, or out of sight: fade out, move, fade in
      if (st.shown) { setShown(false); if (!(await wait(170))) return null; }
      setSeat(seat); st.pose = 'n'; place();
      setShown(edgeSeen(seat.el, st.x));
      return true;
    }
    async function shake(n, ms) { for (var i = 0; i < n; i++) { st.off[0] = i === n - 1 ? 0 : i % 2 ? -1 : 1; place(); if (!(await wait(ms))) { st.off[0] = 0; return null; } } return true; }
    async function hopHere(h, ms, puff) {     // a hop in place; puff: sparks shaken loose on landing
      var seat = st.seat; if (!seat) return false;
      return hop(seat, { h: h, ms: ms, prep: 70, keepLook: true, from: seat.el, to: seat.el, puff: puff });
    }

    /* ---- the person: hover, click, drag and drop ---- */
    hit.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') { hover = true; place(); } });
    hit.addEventListener('pointerleave', function () { hover = false; place(); });
    hit.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || down) return;
      e.preventDefault();
      try { hit.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers can't be captured */ }
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: st.x - e.clientX, oy: st.y - e.clientY };
      last = { x: e.clientX, y: e.clientY, t: e.timeStamp }; vel = [0, 0];
      input();
    });
    hit.addEventListener('pointermove', function (e) {
      if (!down || e.pointerId !== down.id) return;
      if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 4) pickUp();
      if (!dragging) return;
      var dt = Math.max(8, e.timeStamp - last.t);
      vel = [vel[0] * 0.5 + 0.5 * (e.clientX - last.x) / dt, vel[1] * 0.5 + 0.5 * (e.clientY - last.y) / dt];
      last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      st.x = e.clientX + down.ox; st.y = e.clientY + down.oy + 2 * s;     // carried by the top, it hangs two pixels lower
      st.lean = cClamp(Math.round(vel[0] / 0.45), -2, 2); st.look = [cSign(vel[0], 0.25), 1];
      kick();
    });
    function release(e) {
      if (!down || e.pointerId !== down.id) return;
      down = null; document.documentElement.style.cursor = ''; hit.style.cursor = 'grab';
      if (dragging) drop(); else if (e.type === 'pointerup') click();
    }
    hit.addEventListener('pointerup', release);
    hit.addEventListener('pointercancel', release);
    hit.addEventListener('lostpointercapture', release);
    function pickUp() {
      cut(); dragging = true; dozing = false;
      st.mode = 'drag'; st.pose = 'stretch'; st.off = [0, 0]; st.squint = false; st.ground = null;
      document.documentElement.style.cursor = 'grabbing'; hit.style.cursor = 'grabbing';
      setShown(true); kick();
    }
    function landing(x, y) {       // the first perch below the drop point, else the nearest one, else home
      var list = perches(), h = homeEl(), best = null, by = Infinity, bd = Infinity;
      if (h && list.indexOf(h) < 0 && edgeSeen(h)) list.push(h);
      list.forEach(function (el) { var r = rect(el); if (x >= r.left - 6 && x <= r.right + 6 && r.top >= y - 6 && r.top < by) { best = el; by = r.top; } });
      if (!best) list.forEach(function (el) { var r = rect(el), d = Math.hypot(cClamp(x, r.left, r.right) - x, r.top - y); if (d < bd) { best = el; bd = d; } });
      if (!best) return null;
      var r = rect(best);
      return { el: best, px: cClamp(x - r.left, margin(r), r.width - margin(r)) };
    }
    function drop() {
      dragging = false; st.lean = 0;
      var target = landing(st.x, st.y), v = vel;
      if (!target) { st.mode = 'rest'; return; }
      target = seatFor(target.el, target.px); heldUntil = Date.now() + 1500;
      act(function () { return cRM ? fadeTo(target) : fall(target, v); });
    }
    async function fall(seat, v) { // gravity onto the perch, a squash and a shake
      var x0 = st.x, y0 = st.y, d0 = seatPt(seat);
      if (d0.y < y0 - 8) { var up = await hop(seat, { bounce: true, to: seat.el }); if (up === null) return null; setSeat(seat); return true; }
      var g = 0.0026, vy = cClamp(v[1], -0.5, 1.2), dy = Math.max(1, d0.y - y0), T = cClamp((-vy + Math.sqrt(vy * vy + 2 * g * dy)) / g, 60, 900), den = vy * T + g * T * T / 2;
      st.mode = 'air'; st.pose = 'stretch'; st.look = [0, 1];
      var ok = await anim(T, function (p) {
        var t = p * T, f = den > dy * 0.5 ? (vy * t + g * t * t / 2) / den : p * p, d = seatPt(seat), r = rect(seat.el);
        st.x = x0 + (d.x - x0) * (1 - (1 - p) * (1 - p)); st.y = y0 + f * (d.y - y0);
        st.ground = st.x > r.left && st.x < r.right ? d.y : null;
      });
      if (!ok) return null;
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
        if (ok === null) return null; setSeat(there);
        lookAround(Date.now());
        for (var i = 0; i < 26; i++) { if (trip || waiting) return true; if (!(await wait(100))) return null; }   // anything real: it stays where it is
        ok = await hop(back, { from: there.el, to: back.el });
        if (ok === null) return null; setSeat(back);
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
      if (!dragging && !busy && st.mode === 'rest') rest(now);
      attention(now);
      if (cTick >= nextBlink && !cRM) { blinkTo = cTick + 1 + (Math.random() < 0.3 ? 1 : 0); nextBlink = cTick + 25 + ((Math.random() * 40) | 0); if (Math.random() < 0.15) nextBlink = cTick + 4; }
      if (st.shown) place();
    }
    function rest(now) {
      var el = st.seat.el;
      if (!el.isConnected) { var h1 = homeEl(); if (h1 && h1 !== el) { work = work === el ? null : work; travel(seatFor(h1)); } return; }
      var r = rect(el), seen = edgeSeen(el, st.x) && open(el, st.x);
      if (!lastR || r.left !== lastR.left || r.top !== lastR.top || r.width !== lastR.width) { lastR = r; startTrack(); settleAt = now + 400; }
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
      if (settleAt && now > settleAt || cTick % 45 === 0) {   // after layout settles, and now and then: is the spot still clear?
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

    document.addEventListener('pointermove', function (e) { pointer = { x: e.clientX, y: e.clientY }; pointerAt = Date.now(); input(); }, { passive: true });
    document.addEventListener('pointerover', function (e) { hovCtl = e.target.closest && !layer.contains(e.target) ? e.target.closest(C_CTL) : null; }, { passive: true });
    ['pointerdown', 'keydown', 'wheel'].forEach(function (t) { document.addEventListener(t, input, { passive: true, capture: true }); });
    document.addEventListener('input', function (e) {
      input();
      var h = homeEl();
      if (h && e.target.closest && h.contains(e.target)) { typedAt = Date.now(); typeEl = e.target; }
    }, true);
    window.addEventListener('scroll', function () { lastInput = Date.now(); if (st.mode === 'rest') startTrack(); settleAt = Date.now() + 400; }, { capture: true, passive: true });
    window.addEventListener('resize', function () { clips = clips && new WeakMap(); startTrack(); settleAt = Date.now() + 400; });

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
      setSeat(seatFor(el)); setShown(true); place(); return api;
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
          var ok = await hop(to, { bounce: true, h: 12, ms: 280, keepLook: true, from: seat.el, to: seat.el });
          if (ok === null) return null;
          setSeat(to); api.mood('help');
          return true;
        });
      }
      if (kind === 'nod') return cRM ? act(flash) : act(function () { return hopHere(7, 280); });
      if (kind === 'delight') return act(function () { st.happy = true; return cRM ? flash() : hopHere(26, 480, 6).then(function (ok) { return ok && wait(500); }); });
      return Promise.resolve(false);
    };
    api.state = function () { return { x: Math.round(st.x), y: Math.round(st.y), mode: dragging ? 'drag' : st.mode, hover: hover, pose: st.pose, mood: shownMood(), perch: st.seat && st.seat.el, work: work, shown: st.shown, busy: busy }; };
    api.el = layer;

    function mount() {
      document.body.appendChild(layer);
      mounted = true;
      var h = sitFirst && edgeSeen(sitFirst) ? sitFirst : homeEl();
      wrap.style.transition = 'none';                               // no motion on first paint: it is simply there
      if (h && edgeSeen(h)) { setSeat(seatFor(h)); setShown(true); }
      draw(); place();
      requestAnimationFrame(function () { requestAnimationFrame(function () { wrap.style.transition = 'opacity 160ms ease'; }); });
      cinders.push(c); cStart();
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    C_LIVE = api;
    return api;
  }

