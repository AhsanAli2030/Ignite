/* Studio screens: the interview, v3 (interview-v3.html). A direction to react to, not yet approved.
   What changes from v2 is the conversation rail:
   - the open question is the one large thing on it, with the words it is about in the room's colour;
   - the answer is the control that fits the question: pick one, yes or no, pick several, a line with stops, a number, or your own words;
   - what was said is a row of chips (the question is each chip's tooltip), not a list of questions and answers;
   - the wait is the answer being used: it goes to the character, the character throws an ember at each piece Studio writes, and each
     piece is listed in the rail as it lands. Nothing moves that is not an event of the real stream (a thought, a piece written, the note, the question).
   The panel is v2's brief and map as they stand after six answers, drawn once (no layout engine here): this file only fires its pieces.
   The switches at the top of the map are the mockup's own. Load after kiln/bundle.js and shell.js. */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches, M = Kiln.motion;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return [].slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var node = function (html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var cap = function (s) { s = s.trim().replace(/[.!]+$/, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  var short = function (s, n) { s = s.trim().replace(/[.!]+$/, ''); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
  var m = function (words, ref) { return '<span class="k-mention" data-ref="' + ref + '">' + words + '</span>'; };
  var typingIn = function (el) { return !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"]')); };

  var thread = $('.s-thread'), composer = $('.k-composer'), ta = $('.k-composer__input'), sendBtn = $('.k-send');
  var mapEl = $('.s-iv2-map'), board = $('.s-iv2-board');
  var speed = 1;      // the mockup's "Quick" runs the same wait in less time
  var gen = 0;        // a jump from the mockup's switches ends the turn under way
  var current = null, busy = false, keys = null;

  /* ---------------- the panel: v2's pieces, fired by hand ---------------- */
  var P = {
    rule: $('.s-iv2-rule'), pending: $('.s-iv2-pending'),
    node: function (n) { return $('[data-node="' + n + '"]'); }, edge: function (n) { return $('[data-edge="' + n + '"]'); }, lane: function (i) { return $('[data-lane="' + i + '"]'); },
  };
  function fit() {   // the board keeps its drawn size and is scaled to fit its pane, centred
    var w = mapEl.clientWidth, h = mapEl.clientHeight, bw = 635, bh = 762, s = Math.min(1, (w - 16) / bw, (h - 16) / bh);
    board.style.transform = 'translate(' + Math.round((w - bw * s) / 2) + 'px,' + Math.round((h - bh * s) / 2) + 'px) scale(' + s.toFixed(4) + ')';
  }
  new ResizeObserver(fit).observe(mapEl); fit();
  function fire(el, hot, done) {   // the ember edge while it is written, then the slow cool
    if (!el) return;
    el.classList.remove('is-off'); el.removeAttribute('data-cool'); el.setAttribute('data-state', hot || 'firing');
    setTimeout(function () { el.setAttribute('data-cool', ''); el.setAttribute('data-state', done || 'fired'); setTimeout(function () { el.removeAttribute('data-cool'); }, 1700); }, 1700);
  }
  function setRule(text) { var r = P.rule; r.classList.remove('is-asking'); r.setAttribute('aria-label', text); $('[data-trunc]', r).textContent = text; r.style.left = Math.max(14, Math.round(88.5 - r.offsetWidth / 2)) + 'px'; }
  function setNode(el, icon, name, sub) { el.classList.remove('s-iv2-node--q'); el.setAttribute('aria-label', name); el.innerHTML = '<span class="s-iv2-glow" aria-hidden="true"></span>' + I(icon) + '<span class="s-iv2-node__name">' + esc(name) + '</span><span class="s-iv2-node__sub">' + esc(sub) + '</span>'; }
  function setSub(n, sub) { var s = $('.s-iv2-node__sub', P.node(n)); if (s) s.textContent = sub; }
  var TITLES = { people: 'People and records', how: 'How it works', screens: 'Screens', messages: 'Messages', look: 'Look' };
  function writeLine(group, html) {   // the sentence the answer wrote, in the brief
    var sec = $('[data-group="' + group + '"]');
    if (!sec) {
      sec = node('<section class="s-iv2-group" data-group="' + group + '"><h3 class="s-iv2-h"><span>' + TITLES[group] + '</span><span class="k-live" aria-hidden="true"></span></h3><div class="s-iv2-lines" data-brief-lines></div></section>');
      $('[data-group="look"]').before(sec);
    }
    var d = node('<div class="k-briefpiece is-new" data-state="written"><p class="k-briefpiece__text">' + html + '</p></div>');
    $('[data-brief-lines]', sec).appendChild(d); sec.setAttribute('data-live', '');
    var body = $('.s-iv2-brief'), r = d.getBoundingClientRect(), b = body.getBoundingClientRect();
    if (r.bottom > b.bottom - 16) body.scrollBy({ top: r.bottom - b.bottom + 48, behavior: RM ? 'auto' : 'smooth' });
    setTimeout(function () { d.classList.remove('is-new'); sec.removeAttribute('data-live'); }, 2800);
    return d;
  }
  function lit(els, on) { [].concat(els).forEach(function (el) { if (el) el.classList.toggle('is-lit', on); }); }

  /* ---------------- the character: at home on the composer; it throws, it does not travel ---------------- */
  var cinder = Kiln.cinder.live({ home: '.k-composer' });
  window.__cinder = cinder;   // for the mockup's checks
  function hand() { var s = cinder.state(); return [s.x, s.y - 14]; }
  /* An ember from `from` to where `to()` is now (asked every frame). It leaves up and away and is pulled in by a spring, so it arcs; three fainter ones trail it.
     `landed` runs as it touches. Transform and opacity only. Under reduced motion nothing is thrown, and `landed` runs at once. */
  function throwEmber(from, to, landed) {
    if (RM || !M) { landed(); return; }
    var t0 = to(), bits = [9, 6, 5, 4].map(function (d, i) { var e = document.createElement('i'); e.className = i ? 's-iv3-ember' : 's-iv3-ember s-iv3-ember--head'; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', d + 'px'); document.body.appendChild(e); return e; });
    var head = M.point({ x: from[0], y: from[1], tx: t0[0], ty: t0[1], damping: 1, response: .42 });
    head.x.push(Math.sign(from[0] - t0[0] || 1) * 120); head.y.push(-760);
    var tails = [.5, .62, .76].map(function (response) { return M.point({ x: from[0], y: from[1], tx: from[0], ty: from[1], damping: 1, response: response }); });
    var burst = M.spring({ value: 0, target: 0, response: .22, damping: 1 }), t = 0, hit = false;
    var put = function (e, x, y, k, o) { e.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + k.toFixed(3) + ')'; e.style.opacity = String(o); };
    var off = function () { bits.forEach(function (e) { e.remove(); }); };
    M.run(function (dt) {
      t += dt;
      if (!hit) { var p = to(); head.to(p[0], p[1]); head.step(dt); if (t > .12 && Math.hypot(p[0] - head.x.value, p[1] - head.y.value) < 7) { hit = true; burst.to(1); landed(); } }
      else burst.step(dt);
      var b = burst.value, hx = head.x.value, hy = head.y.value;
      tails.forEach(function (p, i) { p.to(hx, hy); p.step(dt); put(bits[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); });
      put(bits[0], hx, hy, 1 + 1.8 * b, 1 - b);
      if (hit && burst.settled()) { off(); return false; }
      if (t > 1.8) { if (!hit) landed(); off(); return false; }
    });
  }
  var mid = function (el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  /* While Studio thinks, the character plays with what it was given: the answer first, then a spark for each thought (three at most). They are what it throws at the
     pieces when Studio starts writing, so nothing here claims progress: it says "thinking", and it has as many sparks as Studio has had thoughts.
     It leaves the composer for the stage as soon as it has the answer, and the longer the wait, the bigger the play, each in turn and then round again:
       skip    a spark skips across the earlier answers, and each lights as it is touched (Studio reads them all again, every turn)
       high    one thrown high, watched, caught with a nod
       tower   the sparks stacked on its head and balanced, swaying more and more
       trip    it leaves the rail: over to the piece of the map the question is about, a look, and back
     Whenever it is in the air (a trip, or in the person's hand) its sparks trail it. The person can play too: a spark near the pointer is batted away (a tower topples),
     falls, bounces off the rail's edges and the composer, and is pulled back; the character nods as it catches it. A long wait ends with the sparks let off.
     Under reduced motion there is none of this: the character's mood says it. */
  var play = (function () {
    var G = 1700, list = [], stop = null, t = 0, nodAt = 0, side = 1, trick = null, towerT = 0, rg = 0, turn = null, shelf = null, steps = [], step = 0, rx = 0, ry = 0;
    var hold = function () { var s = cinder.state(); return [s.x, s.y - 44]; };
    var nod = function () { if (t - nodAt > .9) { nodAt = t; cinder.react('nod'); } };
    var free = function (b) { return b.state === 'hold' || b.state === 'air'; };
    var spring = function (b, response, damping) { b.p = M.point({ x: b.x, y: b.y, tx: b.x, ty: b.y, response: response, damping: damping }); b.p.x.velocity = b.vx || 0; b.p.y.velocity = b.vy || 0; };
    function launch(b, h) {
      var high = b.high; b.high = false;
      var room = h[1] - thread.getBoundingClientRect().top - 24, H = high ? Math.max(70, Math.min(240, room)) : 30 + 9 * list.length;
      var x1 = h[0] - b.side * 10; b.vy = -Math.sqrt(2 * G * H); var T = 2 * -b.vy / G; b.vx = (x1 - b.x) / T; b.state = 'air'; b.side = -b.side; b.watch = high;
      cinder.attend(b.el, high ? T * 1000 + 200 : 260);
    }
    function high() { var b = list.filter(function (x) { return x.state === 'hold'; })[0] || list.filter(free)[0]; if (b) b.high = true; }
    function skip() {
      var b = list.filter(free).pop(), chips = $$('.s-iv3-chip:not([data-hot])', trail).reverse();
      if (!b || !chips.length) return;
      b.state = 'skip'; b.path = chips; b.leg = null; trick = 'skip'; cinder.attend(b.el, 2600);
    }
    function tower() {
      if (list.filter(free).length < 2) { high(); return; }
      trick = 'tower'; towerT = 0;
      list.forEach(function (b, i) { if (free(b)) { b.state = 'stack'; spring(b, .22 + .06 * i, .7); } });
    }
    function trip() {
      var to = turn && turn.about()[0], g = ++rg;
      if (!to || !to.isConnected) return;
      trick = 'trip';
      cinder.work(to, { mood: 'working' }).then(function () {
        if (g !== rg) return;
        cinder.attend(to, 1600);
        return sleep(2200).then(function () { if (g === rg) return cinder.work(shelf && shelf.isConnected ? shelf : composer, { mood: 'working' }); });
      }).then(function () { if (g === rg) trick = null; });
    }
    function frame(dt) {
      t += dt;
      var s = cinder.state(), h = hold(), box = thread.getBoundingClientRect(), floor = composer.getBoundingClientRect().top - 5;
      if (s.mode === 'rest') { rx = s.x; ry = s.y; }
      var fly = s.mode !== 'rest' && Math.hypot(s.x - rx, s.y - ry) > 14;   // a trip, or a hand: not a nod where it stands
      if (!trick && !fly && step < steps.length && t > steps[step][0]) steps[step++][1]();
      if (trick === 'tower') {
        towerT += dt;
        if (towerT > 3) { trick = null; list.forEach(function (b, i) { if (b.state === 'stack') { b.state = 'hold'; b.wait = .1 * i; } }); }
      }
      var k = 0;
      list.forEach(function (b, i) {
        if (fly && (free(b) || b.state === 'stack' || b.state === 'trail')) {   // it is in the air, or in a hand: its sparks trail it
          if (b.state !== 'trail') { if (b.state === 'stack' && trick === 'tower') trick = null; b.state = 'trail'; spring(b, .16 + .07 * i, .85); }
          b.p.to(h[0], h[1] + 12); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value;
        }
        else if (b.state === 'trail') { b.state = 'back'; b.caught = false; }
        else if (b.state === 'hold') { b.x = h[0] + b.side * 10; b.y = h[1]; b.wait -= dt; if (b.wait <= 0) launch(b, h); }
        else if (b.state === 'air') {
          b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.vy > 0 && b.y >= h[1]) { b.y = h[1]; b.state = 'hold'; b.wait = .09; if (b.watch) nod(); }
        } else if (b.state === 'stack') {   // balanced on its head: the higher, the more it sways, and more as it goes on
          var lean = Math.sin(towerT * 2.7) * (1 + towerT * 1.1);
          b.p.to(h[0] + lean * (k + 1), h[1] + 6 - k * 11); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value; k++;
          if (k === 1) cinder.attend(b.el, 300);
        } else if (b.state === 'skip') {   // from one earlier answer to the next, a low arc each
          if (!b.leg) {
            var c = b.path.shift();
            if (!c || !c.isConnected) { b.state = 'back'; b.vx = b.vy = 0; spring(b, .34, .85); b.caught = true; }
            else { var r = c.getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top - 3, d = Math.hypot(tx - b.x, ty - b.y); b.leg = { x0: b.x, y0: b.y, x1: tx, y1: ty, u: 0, dur: .15 + d / 1500, h: 12 + d * .16, chip: c }; }
          }
          if (b.leg) {
            var L = b.leg; L.u = Math.min(1, L.u + dt / L.dur);
            b.x = L.x0 + (L.x1 - L.x0) * L.u; b.y = L.y0 + (L.y1 - L.y0) * L.u - 4 * L.h * L.u * (1 - L.u);
            if (L.u >= 1) { L.chip.setAttribute('data-touch', ''); (function (chip) { setTimeout(function () { chip.removeAttribute('data-touch'); }, 420); })(L.chip); b.leg = null; }
          }
        } else if (b.state === 'loose') {   // batted: it falls, and bounces off the rail's edges and the composer
          b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt;
          if (b.x < box.left + 6) { b.x = box.left + 6; b.vx = Math.abs(b.vx) * .6; } else if (b.x > box.right - 6) { b.x = box.right - 6; b.vx = -Math.abs(b.vx) * .6; }
          if (b.y > floor) { b.y = floor; b.vy = -Math.abs(b.vy) * .55; b.vx *= .8; } else if (b.y < box.top + 6) { b.y = box.top + 6; b.vy = Math.abs(b.vy) * .5; }
          if (b.age > .95) { b.state = 'back'; spring(b, .36, .8); b.caught = true; cinder.attend(b.el, 700); }
        }
        if (b.state === 'back') {   // pulled back to its hands
          if (!b.p) spring(b, .34, .85);
          b.p.to(h[0] + b.side * 10, h[1]); b.p.step(dt); b.x = b.p.x.value; b.y = b.p.y.value;
          if (Math.hypot(b.x - h[0] - b.side * 10, b.y - h[1]) < 5) { b.state = 'hold'; b.wait = .12; if (trick === 'skip') trick = null; if (b.caught) { b.caught = false; nod(); } }
        }
        b.el.style.transform = 'translate3d(' + b.x.toFixed(1) + 'px,' + b.y.toFixed(1) + 'px,0)';
      });
      return true;
    }
    document.addEventListener('pointermove', function (e) {
      if (!stop) return;
      list.forEach(function (b) {
        if (b.state === 'hold' || b.state === 'trail') return;
        var dx = b.x - e.clientX, dy = b.y - e.clientY, d = Math.hypot(dx, dy);
        if (d >= 30) return;
        var hit = function (x, kx, ky) { var q = 460 / Math.max(10, d); x.state = 'loose'; x.age = 0; x.leg = null; x.vx = dx * q * kx + (e.movementX || 0) * 16; x.vy = dy * q - 300 * ky + (e.movementY || 0) * 16; };
        if (b.state === 'stack') { list.forEach(function (x, i) { if (x.state === 'stack') hit(x, .6 + .5 * i, .5 + .4 * i); }); trick = null; }   // one touched: the tower topples
        else { if (b.state === 'skip') trick = null; hit(b, 1, 1); }
        cinder.attend(b.el, 900);
      });
    });
    return {
      /** A wait begins: `about` is what the question was about (where a trip goes). */
      start: function (about) {
        this.end(false); if (RM || !M) return;
        turn = about; t = 0; nodAt = 0; trick = null; step = 0; ++rg;
        steps = [[2.6, skip], [5, high], [7.2, tower], [10.4, trip]];
        for (var at = 16, n = 0; at < 95; at += 3.6, n++) steps.push([at, [high, skip, tower, n % 8 === 7 ? trip : high][n % 4]]);
        stop = M.run(frame);
      },
      /** It leaves the composer for the stage: `el` is where it stands while Studio thinks. */
      shelf: function (el) { shelf = el; if (stop) cinder.work(el, { mood: 'working' }); },
      /** One more in the air: the answer, or a thought. */
      add: function () {
        if (!stop || list.length >= 3) return;
        var e = document.createElement('i'), h = hold(); e.className = 's-iv3-ember s-iv3-ember--head'; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', '8px'); document.body.appendChild(e);
        side = -side; list.push({ el: e, x: h[0], y: h[1], vx: 0, vy: 0, side: side, state: 'hold', wait: .05 + .16 * list.length, age: 0, high: false, watch: false, caught: false, p: null, leg: null, path: null });
        e.animate({ opacity: [0, 1] }, { duration: 160 });
      },
      /** One leaves to be thrown at a piece: where it is now (null: it has none, and throws from its hands). */
      take: function () { var b = list.pop(); if (!b) return null; if (b.state === 'skip' && trick === 'skip') trick = null; b.el.remove(); return [b.x, b.y]; },
      /** The writing is done: it goes back to the composer, where the next question will be. */
      home: function () { ++rg; if (trick === 'trip') trick = null; cinder.home(); },
      /** The wait is over. `glad`: a long one ends with the sparks let off. */
      end: function (glad) {
        var long = glad && t > 12 && list.length > 0; ++rg; trick = null;
        if (stop) { stop(); stop = null; }
        list.forEach(function (b) {
          var e = b.el;
          if (!long) { e.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' }).onfinish = function () { e.remove(); }; return; }
          e.remove();
          for (var i = 0; i < 9; i++) {   // let off: up, then a ring of sparks that fall
            var a = i / 9 * Math.PI * 2, bit = document.createElement('i'), R = 46 + (i % 3) * 14, up = 96;
            bit.className = 's-iv3-ember'; bit.setAttribute('aria-hidden', 'true'); bit.style.setProperty('--d', (i % 2 ? 4 : 5) + 'px'); document.body.appendChild(bit);
            bit.animate([{ transform: 'translate3d(' + b.x + 'px,' + b.y + 'px,0)', opacity: 1, offset: 0 }, { transform: 'translate3d(' + b.x + 'px,' + (b.y - up) + 'px,0)', opacity: 1, offset: .32, easing: 'cubic-bezier(.23,1,.32,1)' },
              { transform: 'translate3d(' + (b.x + Math.cos(a) * R).toFixed(1) + 'px,' + (b.y - up + Math.sin(a) * R + 26).toFixed(1) + 'px,0)', opacity: 0, offset: 1 }], { duration: 900, easing: 'cubic-bezier(.33,0,.67,1)', fill: 'forwards' }).onfinish = (function (x) { return function () { x.remove(); }; })(bit);
          }
        });
        if (long) cinder.react('delight');
        list = [];
        return long;
      },
    };
  })();

  /* ---------------- the questions: one of each kind of answer ----------------
     kind: choice · confirm · multi · scale · number · words. `q`: the words in [brackets] are what it is about. `about`: the pieces it lights.
     `out(a)`: what the answer becomes: the chip, Studio's thoughts, the pieces it writes (each lands on a piece of the map), the sentence, the note. */
  var TURNS = [
    { id: 'missed', kind: 'choice', label: 'Pick one', q: 'When a patient [misses an appointment], what should happen?', decide: 0,
      about: function () { return [P.rule]; },
      opts: [{ t: 'Ask them to rebook', d: 'They get open times that week', rule: 'Missed → rebook text' }, { t: 'Charge a £20 fee', d: 'Added to their next invoice', rule: 'Missed → £20 fee' }, { t: 'Flag them after two', rule: 'Missed twice → flag' }],
      peek: function (i) { var r = P.rule; if (i == null) { r.setAttribute('data-state', 'ask'); r.classList.add('is-asking'); $('[data-trunc]', r).textContent = 'If they miss it?'; r.style.left = '41px'; } else { setRule(this.opts[i].rule); r.setAttribute('data-state', 'ghost'); } },
      out: function (a) {
        var o = a.own ? null : this.opts[a.i], rule = o ? o.rule : 'Missed → ' + short(a.own, 16);
        var by = [
          { s: 'A missed ' + m('appointment', 'rec:appt') + ' texts the ' + m('patient', 'role:patient') + ' open times that week.', note: 'They get open times that week', two: { k: 'Message', t: 'Text to the patient', icon: 'device-mobile', at: P.node('book') }, think: ['A missed slot can go to someone else that week', 'A text is less work for the front desk than a call'] },
          { s: 'A missed ' + m('appointment', 'rec:appt') + ' adds £20 to the next ' + m('invoice', 'rec:invoice') + '.', note: '£20 goes on their next invoice', two: { k: 'Record', t: 'Invoice · missed fee', icon: 'receipt', at: P.node('invoices') }, think: ['The fee needs somewhere to land: the next invoice', 'The front desk should be able to waive it'] },
          { s: 'Two missed ' + m('appointments', 'rec:appt') + ' in a row flag the ' + m('patient', 'role:patient') + '.', note: 'The front desk sees the flag', two: { k: 'Screen', t: 'Patients · flag', icon: 'user', at: P.node('patients') }, think: ['One miss is forgiven, two is a pattern', 'The flag belongs where bookings are made'] },
        ][a.own ? 0 : a.i];
        return { chip: o ? o.t : cap(a.own), note: a.own ? 'Written in, in your words' : by.note, think: by.think, line: ['how', a.own ? 'When a patient misses an appointment: ' + esc(a.own.trim().replace(/[.!]+$/, '')) + '.' : by.s],
          pieces: [{ k: 'Rule', t: rule, icon: 'arrow-right', at: P.rule, set: function () { setRule(rule); fire(P.edge('branch'), 'hot', 'solid'); } }, by.two] };
      } },
    { id: 'length', kind: 'number', label: 'A number', q: 'How long is a [first appointment]?', decide: 45,
      about: function () { return [P.node('appts')]; },
      num: { min: 15, max: 90, step: 5, value: 45, unit: 'minutes', marks: [[15, '15'], [30, 'Short'], [45, 'Usual'], [60, 'Long'], [90, '90']] },
      out: function (a) {
        var n = a.own ? null : a.n, t = a.own ? cap(a.own) : n + ' minutes';
        return { chip: t, note: a.own ? 'Written in, in your words' : n + '-minute first visits', think: ['Slot length decides how many fit in a day', 'Follow-ups are usually shorter than a first visit'],
          line: ['how', 'A first ' + m('appointment', 'rec:appt') + ' takes ' + (a.own ? esc(a.own) : n + ' minutes') + '.'],
          pieces: [{ k: 'Rule', t: 'First visit · ' + short(t, 14), icon: 'clock', at: P.node('appts') }, { k: 'Screen', t: 'Book online · slots', icon: 'calendar-blank', at: P.node('book'), set: function () { setSub('book', a.own ? 'picks a time' : 'picks a ' + n + ' min slot'); } }] };
      } },
    { id: 'notify', kind: 'multi', label: 'Several', q: 'Who should hear when an appointment [changes]?', decide: [0, 2],
      about: function () { return [P.pending]; },
      opts: [{ t: 'The patient', d: 'By text', on: true, lane: 0 }, { t: 'Front desk', lane: 1 }, { t: 'The physio', d: 'In the app', on: true, lane: 2 }, { t: 'Operations manager', lane: 3 }],
      peek: function (i) { for (var k = 0; k < 4; k++) lit(P.lane(k), i != null && this.opts[i].lane === k); },
      out: function (a) {
        var o = this.opts, who = a.own ? [] : a.list.map(function (i) { return o[i]; }), names = who.map(function (x) { return x.t.replace(/^The /, ''); });
        var t = cap(a.own || names.join(', ')), label = a.own ? short(cap(a.own), 20) : names.map(cap).join(' · ');
        return { chip: t, note: a.own ? 'Written in, in your words' : who.length + (who.length === 1 ? ' person hears' : ' people hear') + ' about changes', think: ['Whoever is waiting for the patient has to know first', 'A text for people outside, the app for staff'],
          line: ['messages', a.own ? 'When an ' + m('appointment', 'rec:appt') + ' changes: ' + esc(a.own) + '.' : cap(names.join(', ').replace(/, ([^,]*)$/, ' and $1')) + ' hear when an ' + m('appointment', 'rec:appt') + ' is booked, moved or cancelled.'],
          pieces: [{ k: 'Message', t: label, icon: 'bell', at: P.pending, set: function () { P.pending.textContent = label; fire(P.edge('q3c'), 'hot', 'solid'); } }].concat(who.slice(0, 1).map(function () { return { k: 'Rule', t: 'On booked, moved, cancelled', icon: 'arrow-right', at: P.node('appts') }; })) };
      } },
    { id: 'myday', kind: 'confirm', label: 'Yes or no', lead: 'I’d start physios on My day: today’s patients, in order.', q: 'Is that the [right first screen]?', decide: 0,
      about: function () { return [P.node('myday')]; },
      opts: [{ t: 'Yes', d: 'Today’s patients, in order' }, { t: 'No', d: 'Ask me what instead' }],
      out: function (a) {
        var yes = !a.own && a.i === 0, sub = yes ? 'sees patients' : a.own ? short(a.own, 16) : 'to be decided';
        return { chip: a.own ? cap(a.own) : yes ? 'Physios start on My day' : 'Not My day', note: yes ? 'Physios start on My day' : 'I’ll ask what they start on', think: ['A physio’s morning is the list of who is coming', 'Notes from the last visit belong beside each name'],
          line: ['screens', m('Physios', 'role:physio') + ' start on ' + m('My day', 'page:myday') + ': ' + (yes ? 'today’s patients, in order.' : a.own ? esc(a.own) + '.' : 'still to decide.')],
          pieces: [{ k: 'Screen', t: 'My day', icon: 'list-numbers', at: P.node('myday'), set: function () { setNode(P.node('myday'), 'list-numbers', 'My day', sub); fire(P.edge('e2'), 'hot', 'solid'); fire(P.edge('e3'), 'hot', 'solid'); $$('.s-iv2-verb[data-state="raw"]').forEach(function (v) { v.removeAttribute('data-state'); }); } }] };
      } },
    { id: 'invoice', kind: 'scale', label: 'A scale', q: 'How much can the front desk [change on an invoice]?', decide: 1,
      about: function () { return [P.node('invoices'), P.lane(1)]; },
      stops: [{ t: 'Nothing', d: 'Only the manager changes an invoice', sub: 'manager only' }, { t: 'Notes', d: 'They add a note, never the amount', sub: 'desk adds notes' }, { t: 'Discounts', d: 'Up to 10% off, with a reason', sub: 'desk can discount' }, { t: 'Anything', d: 'Every change is kept in a log', sub: 'desk edits, logged' }], value: 1,
      out: function (a) {
        var s = a.own ? null : this.stops[a.i];
        return { chip: s ? 'Invoices: ' + s.t.toLowerCase() : cap(a.own), note: s ? 'Front desk: ' + s.t.toLowerCase() + ' on invoices' : 'Written in, in your words', think: ['Money changes need a name beside them', 'The manager signs off anything the desk cannot'],
          line: ['how', 'On an ' + m('invoice', 'rec:invoice') + ', the ' + m('front desk', 'role:desk') + ' can change ' + (s ? ['nothing', 'the notes only', 'the notes, and give up to 10% off', 'anything, and every change is logged'][a.i] : esc(a.own)) + '.'],
          pieces: [{ k: 'Rule', t: 'Invoices · ' + (s ? s.t.toLowerCase() : 'your rule'), icon: 'receipt', at: P.node('invoices'), set: function () { if (s) setSub('invoices', s.sub); } }] };
      } },
    { id: 'hello', kind: 'words', label: 'Your words', q: 'What should the booking page [say first]?', decide: 'Book a physio in two minutes',
      about: function () { return [P.node('book')]; },
      says: ['Book a physio in two minutes', 'Find a time near you'],
      out: function (a) {
        var t = a.own ? cap(a.own) : this.says[a.i];
        return { chip: '“' + t + '”', note: 'The booking page opens with it', think: ['The first line tells a patient they are in the right place', 'It should fit on a phone without wrapping twice'],
          line: ['screens', m('Book online', 'page:book') + ' opens with “' + esc(t) + '”.'], pieces: [{ k: 'Screen', t: 'Book online · headline', icon: 'pencil-simple', at: P.node('book') }] };
      } },
  ];
  var byId = function (id) { return TURNS.filter(function (t) { return t.id === id; })[0]; };
  var PAST = [['What does it need to keep track of?', 'Patients, appointments, clinics, invoices', 'keeps'], ['How does an appointment go from booked to done?', 'Booked, checked in, seen', 'appt'], ['What must never happen?', 'A physio booked twice', 'twice'],
    ['Can patients change their own bookings?', 'Up to 24 hours before', '24h'], ['What should the front desk see first?', 'Today, by clinic', 'today'], ['What should Harbour Clinics feel like?', 'Clinical but warm', 'look']];

  /* ---------------- the rail ---------------- */
  thread.innerHTML = '<p class="s-iv3-first" data-tip="Your idea">Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.</p><div class="s-iv3-trail" aria-label="Your answers"></div><div class="s-iv3-stage" aria-live="polite"></div>';
  var trail = $('.s-iv3-trail'), stage = $('.s-iv3-stage');
  function addChip(q, a, line, hot) {   // an answer, in sight for the whole interview; its question is the tooltip, and it lights the sentence it wrote
    var c = node('<button type="button" class="s-iv3-chip" data-tip="' + esc(q) + '"' + (hot ? ' data-hot' : '') + '><i class="s-iv3-chip__dot" aria-hidden="true"></i><span>' + esc(a) + '</span></button>');
    c._line = line || null;
    var on = function (v) { var el = typeof c._line === 'string' ? $('[data-line="' + c._line + '"] .k-briefpiece__text') : c._line && $('.k-briefpiece__text', c._line); lit(el, v); };
    c.addEventListener('pointerenter', function () { on(true); }); c.addEventListener('pointerleave', function () { on(false); });
    c.addEventListener('focus', function () { on(true); }); c.addEventListener('blur', function () { on(false); });
    trail.appendChild(c);
    if (hot && !RM) c.animate({ opacity: [0, 1], transform: ['translateY(8px) scale(.96)', 'none'] }, { duration: 280, easing: 'cubic-bezier(.23,1,.32,1)' });
    return c;
  }
  PAST.forEach(function (p) { addChip(p[0], p[1], p[2]); });
  function show(nodes) {   // the stage's content changes: the new pieces rise in, 35 ms apart, and the stage takes its new height
    var h0 = stage.offsetHeight;
    stage.replaceChildren.apply(stage, nodes);
    nodes.forEach(function (n, i) { n.classList.add('s-iv3-rise'); n.style.setProperty('--i', i); });
    var h1 = stage.offsetHeight;
    if (!RM && h0 && Math.abs(h0 - h1) > 2) { stage.style.overflow = 'hidden'; stage.animate({ height: [h0 + 'px', h1 + 'px'] }, { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' }).onfinish = function () { stage.style.overflow = ''; thread.scrollTop = thread.scrollHeight; }; }
    thread.scrollTop = thread.scrollHeight;
  }
  var qHTML = function (q) { return esc(q).replace(/\[([^\]]+)\]/g, '<em>$1</em>'); };
  var plain = function (q) { return q.replace(/[\[\]]/g, ''); };

  /* A track with stops: the thumb follows the pointer 1:1 (keeping where it was grabbed), is thrown with the release speed and lands on the stop its
     momentum reaches; a click on the track springs it there; the arrow keys step with no animation. */
  function slider(track, n, at, onChange) {
    var thumb = $('.s-iv3-thumb', track), fill = $('.s-iv3-track__fill', track), sp = M.spring({ value: 0, response: .3, damping: 1 }), i = at, stop = null, grab = 0, tr = M.tracker();
    var W = function () { return track.clientWidth; }, px = function (k) { return 14 + (k / (n - 1)) * (W() - 28); };
    var draw = function () { thumb.style.transform = 'translateX(' + sp.value.toFixed(1) + 'px)'; fill.style.transform = 'scaleX(' + (sp.value / W()).toFixed(4) + ')'; };
    var near = function (x) { return Math.max(0, Math.min(n - 1, Math.round((x - 14) / (W() - 28) * (n - 1)))); };
    var tell = function (k) { if (k !== i) { i = k; track.setAttribute('aria-valuenow', String(k)); onChange(k); } };
    var go = function () { if (stop) stop(); stop = M.run(function (dt) { var on = sp.step(dt); draw(); if (!on) stop = null; return on; }); };
    var api = {
      set: function (k, glide) { k = Math.max(0, Math.min(n - 1, k)); tell(k); if (glide && !RM) { sp.to(px(k), { damping: 1, response: .3 }); go(); } else { if (stop) { stop(); stop = null; } sp.set(px(k)); draw(); } },
      get: function () { return i; },
    };
    track.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      track.setPointerCapture(e.pointerId); track.setAttribute('data-held', '');
      if (stop) { stop(); stop = null; }
      var x = e.clientX - track.getBoundingClientRect().left;
      grab = Math.abs(x - sp.value) <= 16 ? x - sp.value : 0;   // on the thumb: it keeps the offset; on the track: it comes to the pointer
      if (!grab) { if (RM) sp.set(M.band(x, 14, W() - 14, W())); else { sp.to(M.band(x, 14, W() - 14, W()), { response: .18, damping: 1 }); go(); } }
      tr.reset(); tr.push(e.timeStamp, e.clientX, 0); tell(near(x - grab));
    });
    track.addEventListener('pointermove', function (e) {
      if (!track.hasAttribute('data-held')) return;
      var x = e.clientX - track.getBoundingClientRect().left - grab;
      tr.push(e.timeStamp, e.clientX, 0);
      if (stop) sp.to(M.band(x, 14, W() - 14, W())); else { sp.set(M.band(x, 14, W() - 14, W())); draw(); }
      tell(near(x));
    });
    var up = function (e) {
      if (!track.hasAttribute('data-held')) return;
      track.removeAttribute('data-held');
      var v = tr.velocity(e.timeStamp)[0], stops = [], k;
      for (k = 0; k < n; k++) stops.push(px(k));
      var to = M.snap(sp.value, v, stops); tell(stops.indexOf(to));
      if (RM) { sp.set(to); draw(); return; }
      sp.velocity = v; sp.to(to, { damping: Math.abs(v) > 400 ? .8 : 1, response: .32 }); go();
    };
    track.addEventListener('pointerup', up); track.addEventListener('pointercancel', up);
    track.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'Home' ? -n : e.key === 'End' ? n : 0;
      if (d) { e.preventDefault(); api.set(i + d, false); }
    });
    new ResizeObserver(function () { if (!track.hasAttribute('data-held')) { sp.set(px(i)); draw(); } }).observe(track);
    sp.set(px(i)); draw();
    return api;
  }
  var trackHTML = function (label, n, at, ticks) { return '<div class="s-iv3-track" tabindex="0" role="slider" aria-label="' + esc(label) + '" aria-valuemin="0" aria-valuemax="' + (n - 1) + '" aria-valuenow="' + at + '"><span class="s-iv3-track__fill"></span>' + ticks.map(function (f) { return '<i class="s-iv3-track__tick" style="left: calc(14px + (100% - 28px) * ' + f + ')"></i>'; }).join('') + '<span class="s-iv3-thumb"></span></div>'; };
  var markHTML = function (f, text, k) { return '<button type="button" class="s-iv3-mark" data-k="' + k + '"' + (f === 0 ? ' data-edge="start"' : f === 1 ? ' data-edge="end"' : '') + ' style="left: calc(14px + (100% - 28px) * ' + f + ')">' + esc(text) + '</button>'; };
  var sendHTML = function (text) { return '<button type="button" class="s-iv3-send"><span data-send>' + esc(text) + '</span><span class="k-kbd">↵</span></button>'; };
  var decideHTML = function (key) { return '<div class="s-iv3-foot"><button type="button" class="s-iv3-decide">' + (key ? '<span class="k-kbd k-kbd--hint">' + key + '</span>' : '') + 'Decide for me</button></div>'; };

  function ask(turn, first) {
    current = turn; busy = false; keys = null; play.end(false);
    stage.removeAttribute('data-locked'); composer.removeAttribute('data-ask'); ta.placeholder = 'Or answer in your own words';
    var parts = [], q = node('<h2 class="s-iv3-q">' + qHTML(turn.q) + '</h2>'), ctl, foot;
    if (turn.lead) parts.push(node('<p class="s-iv3-lead">' + esc(turn.lead) + '</p>'));
    parts.push(q);
    var peek = function (i) { if (busy) return; lit(turn.about(), i != null); if (turn.peek) turn.peek(i); if (i != null) cinder.attend(turn.about()[0], 1600); };

    if (turn.kind === 'choice' || turn.kind === 'confirm') {
      ctl = node('<div class="s-iv3-opts"' + (turn.kind === 'confirm' ? ' data-cols="2"' : '') + '>' + turn.opts.map(function (o, i) { return '<button type="button" class="s-iv3-opt"><span class="s-iv3-opt__k">' + (i + 1) + '</span><span><span class="s-iv3-opt__t">' + esc(o.t) + '</span>' + (o.d ? '<span class="s-iv3-opt__d">' + esc(o.d) + '</span>' : '') + '</span></button>'; }).join('') + '</div>');
      $$('.s-iv3-opt', ctl).forEach(function (b, i) {
        b.addEventListener('click', function (e) { b.classList.add('is-picked'); answer({ i: i }, e.detail ? b : null); });
        b.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') peek(i); }); b.addEventListener('focus', function () { peek(i); });
      });
      ctl.addEventListener('pointerleave', function () { peek(null); }); ctl.addEventListener('focusout', function (e) { if (!ctl.contains(e.relatedTarget)) peek(null); });
      keys = function (e) { var k = +e.key; if (k >= 1 && k <= turn.opts.length) { $$('.s-iv3-opt', ctl)[k - 1].classList.add('is-picked'); answer({ i: k - 1 }, null); return true; } if (k === turn.opts.length + 1) { decide(); return true; } };
      foot = node(decideHTML(turn.opts.length + 1));
      parts.push(ctl, foot);
    } else if (turn.kind === 'multi') {
      ctl = node('<div class="s-iv3-opts" data-multi>' + turn.opts.map(function (o) { return '<button type="button" class="s-iv3-opt" role="checkbox" aria-checked="' + !!o.on + '"' + (o.on ? ' data-on' : '') + '><span class="s-iv3-opt__k">' + I('check') + '</span><span><span class="s-iv3-opt__t">' + esc(o.t) + '</span>' + (o.d ? '<span class="s-iv3-opt__d">' + esc(o.d) + '</span>' : '') + '</span></button>'; }).join('') + '</div>');
      var send = node(sendHTML('Send')), list = function () { return $$('.s-iv3-opt', ctl).map(function (b, i) { return b.hasAttribute('data-on') ? i : -1; }).filter(function (i) { return i >= 0; }); };
      var count = function () { var l = list(); $('[data-send]', send).textContent = l.length ? 'Send ' + l.length + (l.length === 1 ? ' person' : ' people') : 'Pick at least one'; send.disabled = !l.length; };
      var toggle = function (b) { b.toggleAttribute('data-on'); b.setAttribute('aria-checked', String(b.hasAttribute('data-on'))); count(); };
      $$('.s-iv3-opt', ctl).forEach(function (b, i) {
        b.addEventListener('click', function () { toggle(b); });
        b.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') peek(i); }); b.addEventListener('focus', function () { peek(i); });
      });
      ctl.addEventListener('pointerleave', function () { peek(null); }); ctl.addEventListener('focusout', function (e) { if (!ctl.contains(e.relatedTarget)) peek(null); });
      send.addEventListener('click', function (e) { answer({ list: list() }, e.detail ? send : null); });
      keys = function (e) { var k = +e.key; if (k >= 1 && k <= turn.opts.length) { toggle($$('.s-iv3-opt', ctl)[k - 1]); return true; } if (e.key === 'Enter' && !send.disabled) { answer({ list: list() }, null); return true; } };
      count(); foot = node(decideHTML()); parts.push(ctl, send, foot);
    } else if (turn.kind === 'scale') {
      var S = turn.stops, n = S.length;
      ctl = node('<div class="s-iv3-dial"><div class="s-iv3-read s-iv3-read--stop"><span class="s-iv3-read__t"></span><span class="s-iv3-read__d"></span></div><div class="s-iv3-slide">' + trackHTML(plain(turn.q), n, turn.value, S.map(function (_, k) { return k / (n - 1); })) + '</div><div class="s-iv3-marks">' + S.map(function (s, k) { return markHTML(k / (n - 1), s.t, k); }).join('') + '</div></div>');
      var sendS = node(sendHTML('')), read = $('.s-iv3-read', ctl), sl;
      var paint = function (k, swap) { $('.s-iv3-read__t', read).textContent = S[k].t; $('.s-iv3-read__d', read).textContent = S[k].d; $('[data-send]', sendS).textContent = 'Choose ' + S[k].t.toLowerCase(); $$('.s-iv3-mark', ctl).forEach(function (b, j) { b.toggleAttribute('data-on', j === k); }); if (swap && !RM) { read.classList.remove('is-swap'); void read.offsetWidth; read.classList.add('is-swap'); } };
      paint(turn.value);
      requestAnimationFrame(function () { sl = slider($('.s-iv3-track', ctl), n, turn.value, function (k) { paint(k, true); }); });
      $$('.s-iv3-mark', ctl).forEach(function (b) { b.addEventListener('click', function () { sl.set(+b.dataset.k, true); }); });
      sendS.addEventListener('click', function (e) { answer({ i: sl.get() }, e.detail ? sendS : null); });
      ctl.addEventListener('pointerenter', function () { peek(0); }); ctl.addEventListener('pointerleave', function () { peek(null); });
      keys = function (e) { var k = +e.key; if (k >= 1 && k <= n) { sl.set(k - 1, false); return true; } if (e.key === 'Enter') { answer({ i: sl.get() }, null); return true; } };
      foot = node(decideHTML()); parts.push(ctl, sendS, foot);
    } else if (turn.kind === 'number') {
      var N = turn.num, cnt = Math.round((N.max - N.min) / N.step) + 1, idx = function (v) { return Math.max(0, Math.min(cnt - 1, Math.round((v - N.min) / N.step))); }, val = function (k) { return N.min + k * N.step; }, f = function (v) { return (v - N.min) / (N.max - N.min); };
      ctl = node('<div class="s-iv3-dial"><div class="s-iv3-read"><input class="s-iv3-read__n" inputmode="numeric" aria-label="' + esc(plain(turn.q)) + '" value="' + N.value + '"><span class="s-iv3-read__u">' + esc(N.unit) + '</span></div><div class="s-iv3-slide" data-steps><button type="button" class="s-iv3-step" aria-label="Less" data-d="-1">' + I('minus') + '</button>' + trackHTML(plain(turn.q), cnt, idx(N.value), N.marks.map(function (x) { return f(x[0]); })) + '<button type="button" class="s-iv3-step" aria-label="More" data-d="1">' + I('plus') + '</button></div><div class="s-iv3-marks">' + N.marks.map(function (x) { return markHTML(f(x[0]), x[1], idx(x[0])); }).join('') + '</div></div>');
      var sendN = node(sendHTML('')), inp = $('.s-iv3-read__n', ctl), sn, typed = null;
      var now = function () { return typed != null ? typed : val(sn ? sn.get() : idx(N.value)); };
      var wide = function () { inp.style.width = Math.max(1, inp.value.length) + 'ch'; };
      var paintN = function (k) { typed = null; inp.value = String(val(k)); wide(); $('[data-send]', sendN).textContent = val(k) + ' ' + N.unit; $$('.s-iv3-mark', ctl).forEach(function (b) { b.toggleAttribute('data-on', +b.dataset.k === k); }); };
      paintN(idx(N.value));
      requestAnimationFrame(function () { sn = slider($('.s-iv3-track', ctl), cnt, idx(N.value), paintN); });
      $$('.s-iv3-mark', ctl).forEach(function (b) { b.addEventListener('click', function () { sn.set(+b.dataset.k, true); }); });
      $$('.s-iv3-step', ctl).forEach(function (b) { b.addEventListener('click', function () { sn.set(sn.get() + +b.dataset.d, false); }); });
      inp.addEventListener('focus', function () { inp.select(); });
      inp.addEventListener('input', function () { var v = parseInt(inp.value.replace(/\D/g, ''), 10); inp.value = isNaN(v) ? '' : String(Math.min(v, 999)); wide(); if (isNaN(v)) return; sn.set(idx(v), true); typed = Math.min(v, 999); inp.value = String(typed); wide(); $('[data-send]', sendN).textContent = typed + ' ' + N.unit; });   // a number between the stops is kept as typed
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); answer({ n: now() }, null); } });
      sendN.addEventListener('click', function (e) { answer({ n: now() }, e.detail ? sendN : null); });
      ctl.addEventListener('pointerenter', function () { peek(0); }); ctl.addEventListener('pointerleave', function () { peek(null); });
      keys = function (e) { if (e.key === 'Enter') { answer({ n: now() }, null); return true; } };
      foot = node(decideHTML()); parts.push(ctl, sendN, foot);
    } else {   // your own words: the composer is the control
      ctl = node('<div class="s-iv3-says">' + turn.says.map(function (s) { return '<button type="button" class="s-iv3-say">' + esc(s) + '</button>'; }).join('') + '</div>');
      $$('.s-iv3-say', ctl).forEach(function (b, i) { b.addEventListener('click', function (e) { answer({ i: i }, e.detail ? b : null); }); });
      composer.setAttribute('data-ask', ''); ta.placeholder = 'Write it here';
      ctl.addEventListener('pointerenter', function () { peek(0); }); ctl.addEventListener('pointerleave', function () { peek(null); });
      foot = node(decideHTML()); parts.push(ctl, foot);
      if (!first) ta.focus({ preventScroll: true });
    }
    var dec = $('.s-iv3-decide', foot);
    dec.addEventListener('click', function () { decide(); });
    dec.addEventListener('pointerenter', function () { cinder.attend(dec, 1200); });   // the choice is being handed over: it looks up
    function decide() { var d = turn.decide; answer(turn.kind === 'multi' ? { list: d } : turn.kind === 'number' ? { n: d } : turn.kind === 'words' ? { own: d } : { i: d }, null); }
    show(parts);
    cinder.mood('listening');
    $$('[data-mock="kind"] .k-seg__item').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.id === turn.id)); });
  }

  /* ---------------- an answer: it goes to the character, and the character throws a piece of itself at everything Studio writes ---------------- */
  var T = function (ms) { return sleep(ms * speed); };
  async function answer(a, from) {
    if (busy || !current) return;
    var turn = current, g = ++gen, out = turn.out(a);
    busy = true; stage.setAttribute('data-locked', ''); composer.removeAttribute('data-ask'); ta.placeholder = 'Add more. Studio reads it next';
    lit(turn.about(), false); if (turn.kind === 'multi') turn.peek(null);
    var chip = addChip(plain(turn.q), out.chip, null, true);
    thread.scrollTop = thread.scrollHeight;
    play.start(turn);
    if (from) throwEmber(mid(from), hand, function () { cinder.react('nod'); play.add(); }); else play.add();   // a pick by key throws nothing (frequent actions do not animate): the character simply has it
    cinder.mood('working');
    var slow = setTimeout(function () { if (g === gen) cinder.say('Longer than usual, still going', { ms: 5000 }); }, 25000);
    await T(560); if (g !== gen) return;

    var think = node('<div class="s-iv3-think"><span class="k-live" aria-hidden="true"></span><span class="s-iv3-think__t">Reading your answer</span></div>'), made = node('<div class="s-iv3-made" data-cinder-perch="right" aria-label="What your answer became"></div>');
    var say = function (t) { var el = $('.s-iv3-think__t', think); el.textContent = t; if (!RM) { el.classList.remove('is-swap'); void el.offsetWidth; el.classList.add('is-swap'); } };
    show([think, made]);
    play.shelf(made);   // it leaves the composer for the stage
    await T(1500); if (g !== gen) return; say(out.think[0]); play.add();   // a thought: one more spark in the air
    await T(1900); if (g !== gen) return; say(out.think[1]); play.add();
    var line = null;
    for (var k = 0; k < out.pieces.length; k++) {
      await T(1500); if (g !== gen) return;
      (function (p, firstPiece) {
        say('Writing the ' + p.k.toLowerCase());
        var row = node('<button type="button" class="s-iv3-row">' + I(p.icon) + '<span>' + esc(p.t) + '</span><span class="s-iv3-row__k">' + p.k + '</span></button>');
        row.addEventListener('pointerenter', function () { lit(p.at, true); }); row.addEventListener('pointerleave', function () { lit(p.at, false); });
        made.appendChild(row); thread.scrollTop = thread.scrollHeight;
        setTimeout(function () { row.setAttribute('data-cool', ''); }, 1900);
        cinder.attend(p.at, 1500);
        throwEmber(play.take() || hand(), function () { return mid(p.at); }, function () {   // it throws what it was juggling
          if (p.set) p.set();
          fire(p.at);
          if (firstPiece) { line = writeLine(out.line[0], out.line[1]); chip._line = line; }
        });
      })(out.pieces[k], k === 0);
    }
    await T(1300); if (g !== gen) return; cinder.say(out.note);
    await T(900); if (g !== gen) return; say('Choosing the next question'); play.home();
    await T(1700); if (g !== gen) return;

    clearTimeout(slow); var glad = play.end(true);
    chip.removeAttribute('data-hot');   // read and written down: it cools, and keeps how many pieces it became
    chip.appendChild(node('<span class="s-iv3-chip__n" data-tip="Pieces written">' + out.pieces.length + '</span>'));
    if (!glad) cinder.react('nod');
    var next = TURNS[TURNS.indexOf(turn) + 1];
    if (next) ask(next); else ready();
  }
  function ready() {
    current = null; busy = false; keys = null;
    var plan = node(sendHTML('Plan it'));
    plan.addEventListener('click', function () { cinder.react('delight'); });
    keys = function (e) { if (e.key === 'Enter') { cinder.react('delight'); return true; } };
    show([node('<h2 class="s-iv3-q">That’s <em>enough to plan</em>.</h2>'), plan]);
    var st = $('.s-iv2-state'); if (st) st.setAttribute('data-state', 'ready');
    ta.placeholder = 'Tell me what to change';
    cinder.mood('idle'); cinder.say('Enough to plan now');
    $$('[data-mock="kind"] .k-seg__item').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
  }

  /* ---------------- keys and the composer ---------------- */
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || busy || !keys) return;
    if (typingIn(e.target) || (e.key === 'Enter' && e.target.closest && e.target.closest('button, a, [role="slider"]') && !e.target.closest('.s-iv3-track'))) return;
    if (keys(e)) e.preventDefault();
  });
  function sendWords() { var v = ta.value.trim(); if (!v || busy || !current) return; ta.value = ''; sendBtn.disabled = true; answer({ own: v }, null); }
  ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); });
  ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendWords(); } });
  sendBtn.addEventListener('click', sendWords);

  /* ---------------- the mockup's own switches ---------------- */
  var mock = node('<div class="s-iv3-mock" aria-label="Mockup switches"><span class="s-iv3-mock__l">mockup</span>' +
    '<div class="k-seg k-seg--sm" data-mock="kind" role="group" aria-label="Answer control">' + TURNS.map(function (t) { return '<button class="k-seg__item" data-id="' + t.id + '" aria-pressed="false">' + t.label + '</button>'; }).join('') + '</div>' +
    '<div class="k-seg k-seg--sm" data-mock="speed" role="group" aria-label="Wait"><button class="k-seg__item" data-s=".4" aria-pressed="false">Quick</button><button class="k-seg__item" data-s="1" aria-pressed="true">Real wait</button><button class="k-seg__item" data-s="3" aria-pressed="false">Long wait</button></div>' +
    '<div class="s-iv3-pals" role="group" aria-label="Character palette">' + [['kiln', 'Cinder · orange', 0, '#ff5a00'], ['clinker', 'Clinker · blue', 195, '#2b7fff'], ['gather', 'Gather · aqua', 160, '#08bcbc'], ['bisque', 'Bisque · violet', 232, '#9c80f8']].map(function (p, i) { return '<button class="s-iv3-pal" data-pal="' + p[0] + '" data-hue="' + p[2] + '" style="background:' + p[3] + '" data-tip="' + p[1] + '" aria-label="' + p[1] + '" aria-pressed="' + (i === 0) + '"></button>'; }).join('') + '</div></div>');
  mapEl.appendChild(mock);
  mock.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) { ++gen; cinder.hush(); ask(byId(b.dataset.id)); }
    else if (b.dataset.s) { speed = +b.dataset.s; $$('[data-mock="speed"] .k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); }
    else if (b.dataset.pal) {   // the room takes the character's colour; the flat Cinder is tinted to match (the real characters carry their own heat)
      if (b.dataset.pal === 'kiln') document.documentElement.removeAttribute('data-palette'); else document.documentElement.setAttribute('data-palette', b.dataset.pal);
      cinder.el.style.filter = +b.dataset.hue ? 'hue-rotate(' + b.dataset.hue + 'deg)' : '';
      $$('.s-iv3-pal').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    }
  });

  ask(byId((location.hash || '').slice(1)) || TURNS[0], true);
})();
