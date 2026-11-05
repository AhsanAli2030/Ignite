/* Studio screens: the interview, direction A, "The brief grows" (interview-a.html).
   The brief is a short document: the name, one line, then only what has been decided, one sentence per answer,
   under small headings that appear once they have something under them. Earlier answers fold into one line.
   interview-a.html#ready replays the last three answers without motion. Load after kiln/bundle.js and shell.js. */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EASE = 'cubic-bezier(.23,1,.32,1)';
  var instant = false;          // true while #ready replays the answers: no waits, no motion
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var wait = function (ms) { return instant ? null : new Promise(function (r) { setTimeout(r, ms); }); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cap = function (s) { s = s.trim().replace(/[.!]+$/, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  function node(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  /* ---------------- motion ---------------- */
  function fresh(el) { if (instant) return; el.classList.add('is-fresh'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('is-fresh'); }); }); }
  function enter(el) { if (instant) return; el.classList.add('is-entering'); el.addEventListener('animationend', function () { el.classList.remove('is-entering'); }, { once: true }); }
  function rise(el, o) {
    o = o || {}; if (instant) return null;
    var k = RM ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(4px)', 'none'] };
    return el.animate(k, { duration: o.d || 200, delay: o.delay || 0, easing: EASE, fill: 'backwards' }).finished;
  }
  function leave(el) {
    if (instant) return null;
    var k = RM ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ['none', 'translateY(-4px)'] };
    return el.animate(k, { duration: 180, easing: EASE, fill: 'forwards' }).finished;
  }
  function blurIn(el) { if (!instant && el.animate) el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' }); }

  /* ---------------- Harbour Clinics: what has been decided so far ---------------- */
  var GROUPS = [['people', 'People and records'], ['how', 'How it works'], ['screens', 'Screens'], ['messages', 'Messages'], ['look', 'Look']];
  var LINES = [   // [id, group, sentence, Technical: [key, detail] pairs]
    ['roles', 'people', 'Who uses it: the front desk, physios and the operations manager. Patients book online.', [['roles', 'frontDesk · physio · manager · patient (public)']]],
    ['keeps', 'people', 'It keeps patients, appointments, clinics and invoices.', [
      ['patients', 'name, email, phone, date_of_birth, notes, clinic_id → clinics'],
      ['appointments', 'patient_id → patients, clinic_id → clinics, physio, starts_at, ends_at, status'],
      ['clinics', 'name, address, phone, opens_at, closes_at'],
      ['invoices', 'appointment_id → appointments, amount, paid_by, status']]],
    ['appt', 'how', 'An appointment is booked, checked in, then seen. It can be cancelled or missed.', [['status', 'BOOKED → CHECKED_IN → SEEN · CANCELLED · MISSED'], ['moves', 'check_in, complete, cancel, mark_missed']]],
    ['twice', 'how', 'A physio is never booked twice at the same time.', [['validation', 'unique (physio, starts_at)']]],
    ['24h', 'how', 'Patients can move or cancel up to 24 hours before.', [['permission', 'patient: move, cancel while starts_at − now ≥ 24h']]],
    ['today', 'screens', 'The front desk starts on today’s appointments, by clinic.', [['/today', 'dashboard · frontDesk']]],
    ['look', 'look', 'Clinical but warm: white space, a soft teal accent and large touch targets.', [['colours', '#F6F8F7 · #14211F · #1F7A6D'], ['type', 'Fraunces, Inter']]],
  ];
  var FIRST = 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.';
  var PAST = [   // the answers so far: [question, answer, the sentence it wrote]
    ['What does it need to keep track of?', 'Patients, appointments, clinics and invoices', 'keeps'],
    ['How does an appointment go from booked to done?', 'Booked, checked in, seen. Or cancelled or missed', 'appt'],
    ['What must never happen?', 'A physio booked twice at once', 'twice'],
    ['Can patients change their own bookings?', 'Up to 24 hours before', '24h'],
    ['What should the front desk see first?', 'Today’s appointments, by clinic', 'today'],
    ['What should Harbour Clinics feel like?', 'Clinical but warm', 'look'],
  ];

  /* ---------------- the questions left: each answer writes one sentence ---------------- */
  var Q = {
    missed: { group: 'how', title: 'When a patient misses an appointment, what should happen?', lead: 'When a patient misses an appointment: ', ownTech: [['rule', 'on mark_missed']], opts: [
      { t: 'Charge a £20 fee', s: 'A missed appointment adds £20 to the next invoice.', tech: [['computation', 'on mark_missed: invoices.amount + 20.00']], say: 'The fee goes on their next invoice.' },
      { t: 'Ask them to rebook', s: 'A missed appointment sends the patient open times that week.', tech: [['automation', 'on mark_missed: email patient, open slots ≤ 7 days']], say: 'They’ll get open times that week.' },
      { t: 'Flag them after two', s: 'Two missed appointments in a row flag the patient.', tech: [['validation', 'patients.flagged after 2 misses in a row']], say: 'The front desk will see the flag.' },
      { t: 'Decide for me', s: 'A missed appointment sends the patient open times that week.', tech: [['automation', 'on mark_missed: email patient, open slots ≤ 7 days']], say: 'Most clinics ask them to rebook first.' }] },
    physio: { group: 'screens', title: 'What should a physio see first each morning?', lead: 'A physio’s first screen: ', ownTech: [['/my-day', 'list · physio']], opts: [
      { t: 'Today’s patients, in order', s: 'Physios start on today’s patients, in order.', tech: [['/my-day', 'list · physio']], say: 'With notes from their last visit.' },
      { t: 'Their week', s: 'Physios start on a calendar of their week.', tech: [['/my-week', 'calendar · physio']], say: 'Every appointment, Monday to Saturday.' },
      { t: 'Notes still to write', s: 'Physios start on the notes they still have to write.', tech: [['/notes', 'list · physio']], say: 'Unwritten notes go to the top.' },
      { t: 'Decide for me', s: 'Physios start on today’s patients, in order.', tech: [['/my-day', 'list · physio']], say: 'Most physios start from today’s list.' }] },
    notify: { group: 'messages', title: 'Who should hear when an appointment changes?', lead: 'When an appointment changes: ', ownTech: [['automation', 'on appointments changed']], opts: [
      { t: 'The patient, by text', s: 'Patients get a text when an appointment is booked, moved or cancelled.', tech: [['automation', 'appointments booked, moved, cancelled → sms patient']] },
      { t: 'The physio', s: 'Physios hear when their day changes.', tech: [['automation', 'appointments changed → notify physio']] },
      { t: 'Both', s: 'Patients get a text and physios are told when an appointment changes.', tech: [['automation', 'appointments changed → sms patient, notify physio']] },
      { t: 'Decide for me', s: 'Patients get a text when an appointment is booked, moved or cancelled.', tech: [['automation', 'appointments booked, moved, cancelled → sms patient']] }] },
  };
  var ORDER = ['missed', 'physio', 'notify'];

  /* ---------------- Kiln markup ---------------- */
  var T = {
    piece: function (id, text, tech, o) {   // a BriefPiece: the sentence is the button that opens the editor
      o = o || {};
      return '<div class="k-briefpiece' + (o.cls ? ' ' + o.cls : '') + '" data-state="written" data-edit="' + (o.edit || 'textarea') + '" data-label="' + (o.label || 'Sentence') + '"' + (id ? ' data-line="' + id + '"' : '') + '>' +
        '<button type="button" class="k-briefpiece__body"><span class="k-sr">Change: </span><span class="k-briefpiece__text">' + esc(text) + '</span>' +
        (tech ? '<span class="s-interview-a-tech">' + tech.map(function (t) { return '<span>' + esc(t[0]) + '</span><span data-trunc>' + esc(t[1]) + '</span>'; }).join('') + '</span>' : '') +
        I('pencil-simple', 'k-i--sm k-briefpiece__hint') + '</button></div>';
    },
    group: function (key) {
      var g = GROUPS.filter(function (x) { return x[0] === key; })[0];
      return '<section class="s-interview-a-group" data-group="' + key + '"><h3 class="s-interview-a-h"><span>' + g[1] + '</span><span class="k-live" aria-hidden="true"></span></h3>' +
        '<div class="s-interview-a-lines" aria-live="polite"></div></section>';
    },
    answered: function (q, a, line) {
      return '<button class="k-answered" data-shows="' + line + '">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + esc(q) + '</span><span class="k-answered__a">' + esc(a) + '</span></span></button>';
    },
    kbd: function (keys, what) { return keys.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join(keys[0] === '1' ? '–' : '') + '<span>' + what + '</span>'; },
    plan: function () { return '<button class="k-btn k-btn--primary" data-plan><span class="k-btn__label">Plan it <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span><span class="k-spinner"></span></button>'; },
  };

  /* ---------------- mount ---------------- */
  var thread = $('.s-thread'), panel = $('.s-panel'), composer = $('.k-composer'), ta = $('.k-composer__input'), hint = $('.k-composer__hint');
  var sendBtn = $('.k-send'), mood = $('.s-composer .k-cinder');
  var at = 0, current = null, busy = false, ready = false, planning = false;

  panel.innerHTML = '<div class="k-briefpanel"><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2>' +
    '<div class="s-interview-a-state" data-state="asking"><span class="k-briefpanel__meta" data-left aria-live="polite"></span>' +
    '<div class="s-interview-a-ready">' + I('check', 'k-i--sm') + '<span>Ready to plan</span>' + T.plan() + '</div></div></header>' +
    '<div class="k-briefpanel__body"><article class="s-interview-a-doc"><div class="k-briefpanel__intro">' +
    '<h1 class="k-briefpanel__name">' + T.piece(null, 'Harbour Clinics', null, { cls: 'k-briefpiece--name', edit: 'input', label: 'Name' }) + '</h1>' +
    '<div class="k-briefpanel__lede">' + T.piece(null, 'Bookings, check-in and billing for six physiotherapy clinics.', null, { cls: 'k-briefpiece--lede', label: 'One line' }) + '</div></div>' +
    GROUPS.map(function (g) {
      var lines = LINES.filter(function (l) { return l[1] === g[0]; });
      if (!lines.length) return '';
      var sec = node(T.group(g[0]));
      $('.s-interview-a-lines', sec).innerHTML = lines.map(function (l) { return T.piece(l[0], l[2], l[3]); }).join('');
      return sec.outerHTML;
    }).join('') + '</article></div></div>';

  thread.innerHTML = '<div class="k-msg s-interview-a-fold">' +
      '<div class="k-msg__think" data-state="done"><span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false" aria-controls="s-interview-a-past">' +
      I('caret-right', 'k-i--sm') + '<span><span class="k-num" data-count>' + PAST.length + '</span> answers</span></button></span></div>' +
      '<div class="k-msg__sum" id="s-interview-a-past"><div class="k-msg__clip"><div class="s-interview-a-past">' +
        '<div class="k-msg k-msg--you"><p class="k-msg__text">' + FIRST + '</p></div>' +
        PAST.map(function (p) { return T.answered(p[0], p[1], p[2]); }).join('') +
      '</div></div></div></div>' +
    '<div class="k-msg" data-say aria-live="polite"><p class="k-msg__text">I set the look to clinical but warm.</p></div>';

  /* ---------------- small helpers ---------------- */
  function cinder(m) { if (mood) mood.setAttribute('data-mood', m); }
  function scrollThread() { thread.scrollTo({ top: thread.scrollHeight, behavior: instant || RM ? 'instant' : 'smooth' }); }
  function onPhone() { return getComputedStyle($('.s-tabs')).display !== 'none'; }
  function tabLive(on) {   // phones: an ember dot on the Brief tab while Studio writes there
    var b = $('[data-tab-btn="panel"]'); if (!b) return; var d = $('.k-live', b);
    if (on && !d) b.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
  }
  function setHint() {
    if (current) { hint.innerHTML = T.kbd(['1', String(Q[current].opts.length)], 'to answer'); ta.placeholder = 'Or answer in your own words'; }
    else if (ready) { hint.innerHTML = planning ? '' : T.kbd(['⌘', '↵'], 'to plan'); ta.placeholder = 'Tell me what to change'; }
    else hint.innerHTML = '';
  }
  function setLeft() {   // the only progress: a quiet count of the questions left
    var n = ORDER.length - at, el = $('[data-left]'), t = n > 1 ? 'About ' + n + ' more questions' : 'One more question';
    if (el.textContent === t) return;
    var had = !!el.textContent; el.textContent = t; if (had) blurIn(el);
  }
  function reveal(el) {   // keep what is being written in view, moving as little as possible
    if (instant) return;
    var body = $('.k-briefpanel__body'), b = body.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!b.height || (r.top >= b.top + 16 && r.bottom <= b.bottom - 16)) return;
    body.scrollBy({ top: r.top < b.top ? r.top - b.top - 32 : r.bottom - b.bottom + 32, behavior: RM ? 'auto' : 'smooth' });
  }

  /* ---------------- the brief: one sentence lands ---------------- */
  var lastLine = null;   // phones: the newest sentence, shown when the Brief tab opens
  async function write(id, key, text, tech) {
    var g = $('[data-group="' + key + '"]'), p = node(T.piece(id, text, tech)), body = $('.k-briefpiece__body', p);
    if (g) { g.setAttribute('data-live', ''); reveal(g); await wait(240); g.removeAttribute('data-live'); }
    else {   // a heading appears only with something under it
      g = node(T.group(key));
      var keys = GROUPS.map(function (x) { return x[0]; }), next = null;
      for (var j = keys.indexOf(key) + 1; j < keys.length && !next; j++) next = $('[data-group="' + keys[j] + '"]');
      $('.s-interview-a-doc').insertBefore(g, next);
      rise($('.s-interview-a-h', g));
    }
    $('.s-interview-a-lines', g).appendChild(p); enter(body); fresh(body);
    reveal(p); lastLine = onPhone() ? p : null;
  }

  /* ---------------- the conversation ---------------- */
  var sayGen = 0;
  function say(text) {   // Studio's one line: words stream in behind an ember caret; a newer line takes over
    var m = $('[data-say]'), p = $('.k-msg__text', m), g = ++sayGen;
    thread.insertBefore(m, $('.s-interview-a-ask'));
    if (instant) { p.textContent = text; return null; }
    p.textContent = ''; m.classList.add('k-msg--streaming'); m.setAttribute('aria-busy', 'true');
    var caret = node('<span class="k-msg__caret" aria-hidden="true"></span>'); p.appendChild(caret);
    var words = text.split(' '), i = 0;
    return new Promise(function (res) {
      (function next() {
        if (g !== sayGen) return res();
        if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = words[i] + (i < words.length - 1 ? ' ' : ''); p.insertBefore(w, caret); i++; setTimeout(next, 40); }
        else { m.classList.remove('k-msg--streaming'); caret.remove(); m.removeAttribute('aria-busy'); res(); }
      })();
    });
  }
  function ask(id) {
    var q = Q[id]; current = id;
    var el = node('<div class="k-question s-interview-a-ask" data-q="' + id + '"><h2 class="k-question__title">' + q.title + '</h2><div class="k-options">' + q.opts.map(function (o, i) {
      return '<button class="k-option" aria-pressed="false" data-i="' + i + '"><span class="k-kbd k-kbd--hint">' + (i + 1) + '</span><span><span class="k-option__title">' + o.t + '</span></span>' + I('check', 'k-option__tick') + '</button>';
    }).join('') + '</div></div>');
    thread.appendChild(el);
    if (!instant) { rise($('.k-question__title', el), { d: 220 }); $$('.k-option', el).forEach(function (o, i) { rise(o, { d: 220, delay: 40 + i * 35 }); }); }
    cinder('listening'); setHint(); scrollThread();
  }
  function fold(q, a, line) {   // the answer joins the folded ones; the count goes up by one
    $('.s-interview-a-past').appendChild(node(T.answered(q, a, line)));
    var c = $('[data-count]'); c.textContent = +c.textContent + 1;
  }
  async function answer(i, own) {   // i: the option, or -1 with the person's own words
    if (busy || !current) return;
    var id = current, q = Q[id], el = $('.s-interview-a-ask');
    var o = i >= 0 ? q.opts[i] : { t: cap(own), s: q.lead + own.trim().replace(/[.!]+$/, '') + '.', tech: q.ownTech, say: 'I wrote that in, in your words.' };
    busy = true;
    var opts = $('.k-options', el);
    if (i >= 0) opts.children[i].setAttribute('aria-pressed', 'true');
    opts.setAttribute('data-locked', '');
    await wait(160);
    cinder('working');
    await leave(el); el.remove(); current = null; at++; setHint();
    fold(q.title, o.t, id);
    tabLive(true); await write(id, q.group, o.s, o.tech); tabLive(false);
    if (at < ORDER.length) { setLeft(); say(o.say); await wait(320); ask(ORDER[at]); }
    else setReady();
    busy = false;
  }
  function setReady() {   // the last needed answer: the panel's top offers the plan; no card in the thread
    ready = true;
    $('.s-interview-a-state').dataset.state = 'ready';
    say('That’s enough to plan.');
    thread.appendChild(node('<div class="s-interview-a-phoneplan">' + T.plan() + '</div>'));
    cinder('idle'); setHint(); scrollThread();
    if (!instant && document.activeElement !== ta && !onPhone()) $('.s-interview-a-ready [data-plan]').focus({ preventScroll: true });
  }
  async function change(text) {   // words typed with no question open: a new sentence, in their words
    if (busy) return; busy = true;
    var m = node('<div class="k-msg k-msg--you"><p class="k-msg__text">' + esc(text) + '</p></div>');
    thread.insertBefore(m, $('[data-say]')); rise(m); cinder('working');
    tabLive(true); await write('own' + Date.now(), 'how', cap(text) + '.', [['rule', 'from your words']]); tabLive(false);
    await say('I added that.');
    var pp = $('.s-interview-a-phoneplan'); if (pp) thread.appendChild(pp);
    cinder(ready ? 'idle' : 'listening'); scrollThread(); busy = false;
  }
  function send() {
    var v = ta.value.trim(); if (!v || busy || planning) return;
    ta.value = ''; sendBtn.disabled = true;
    if (current) answer(-1, v); else change(v);
  }
  async function plan() {
    if (!ready || planning) return; planning = true;
    cinder('working'); setHint();
    $$('[data-plan]').forEach(function (b) { b.setAttribute('aria-busy', 'true'); });
    await wait(800);
    Shell.go('planning.html');
  }

  /* ---------------- editing a sentence in words (BriefPiece) ---------------- */
  var KB = function (k) { return '<span class="k-kbds k-kbds--hint"><span class="k-kbd">' + k + '</span></span>'; };
  function openEditor(p) {
    var ed = $('.k-briefpiece__editor', p);
    if (!ed) { ed = document.createElement('div'); ed.className = 'k-briefpiece__editor'; p.appendChild(ed); }
    ed.removeAttribute('aria-busy');
    ed.innerHTML = (p.dataset.edit === 'input' ? '<input class="k-input" type="text">' : '<textarea class="k-input" rows="2"></textarea>') +
      '<div class="k-briefpiece__actions"><button type="button" class="k-btn k-btn--primary k-btn--sm" data-act="save"><span class="k-btn__label">Save' + KB('↵') + '</span><span class="k-spinner"></span></button>' +
      '<button type="button" class="k-btn k-btn--ghost k-btn--sm" data-act="cancel"><span class="k-btn__label">Cancel' + KB('Esc') + '</span></button></div>';
    var f = $('.k-input', ed); f.value = $('.k-briefpiece__text', p).textContent.trim(); f.setAttribute('aria-label', p.dataset.label);
    p.dataset.state = 'editing'; enter(ed); f.focus(); f.setSelectionRange(f.value.length, f.value.length);
  }
  function cancelEdit(p) { p.dataset.state = 'written'; $('.k-briefpiece__body', p).focus(); }
  async function saveEdit(p) {
    var ed = $('.k-briefpiece__editor', p), f = $('.k-input', ed), textEl = $('.k-briefpiece__text', p), body = $('.k-briefpiece__body', p), v = f.value.trim();
    if (ed.getAttribute('aria-busy')) return;
    if (!v) {
      f.setAttribute('aria-invalid', 'true');
      if (!$('.k-field__error', ed)) f.insertAdjacentHTML('afterend', '<span class="k-field__error">' + I('warning-circle', 'k-i--sm') + 'Write something, or press Esc to undo</span>');
      f.focus(); return;
    }
    if (v === textEl.textContent.trim()) return cancelEdit(p);
    ed.setAttribute('aria-busy', 'true'); $('[data-act="save"]', ed).setAttribute('aria-busy', 'true'); f.readOnly = true;
    await wait(320);
    textEl.textContent = v; ed.removeAttribute('aria-busy'); p.dataset.state = 'written'; fresh(body); body.focus();
    if (p.classList.contains('k-briefpiece--name')) $$('.k-topbar__name').forEach(function (n) { n.textContent = v; });
  }
  function showLine(id) {   // an earlier answer opens on the sentence it wrote
    var p = $('[data-line="' + id + '"]'); if (!p) return;
    if (onPhone()) $('[data-tab-btn="panel"]').click();
    var body = $('.k-briefpanel__body');
    body.scrollBy({ top: p.getBoundingClientRect().top - body.getBoundingClientRect().top - 96, behavior: RM ? 'auto' : 'smooth' });
    fresh($('.k-briefpiece__body', p));
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target, c;
    if ((c = t.closest('.s-interview-a-ask .k-option'))) { answer(+c.dataset.i); return; }
    if (t.closest('[data-plan]')) { plan(); return; }
    if ((c = t.closest('.s-interview-a-fold .k-msg__done'))) {
      var open = c.getAttribute('aria-expanded') !== 'true';
      c.setAttribute('aria-expanded', String(open)); $('#s-interview-a-past').toggleAttribute('data-open', open); return;
    }
    if ((c = t.closest('.k-answered[data-shows]'))) { showLine(c.dataset.shows); return; }
    if (t.closest('[data-tab-btn="panel"]') && lastLine) { var l = lastLine; lastLine = null; requestAnimationFrame(function () { reveal(l); fresh($('.k-briefpiece__body', l)); }); return; }
    if (t.closest('.k-send')) { send(); return; }
    if ((c = t.closest('.k-composer__mic'))) { mic(); return; }
    if ((c = t.closest('.k-briefpiece__body'))) { var p = c.closest('.k-briefpiece'); if (p.dataset.state === 'written') openEditor(p); return; }
    if ((c = t.closest('.k-briefpiece__editor [data-act]'))) { var q = c.closest('.k-briefpiece'); if (c.dataset.act === 'save') saveEdit(q); else cancelEdit(q); }
  });
  document.addEventListener('keydown', function (e) {
    var f = e.target.closest && e.target.closest('.k-briefpiece__editor .k-input');
    if (f) {
      var p = f.closest('.k-briefpiece');
      if (e.key === 'Escape') { e.preventDefault(); cancelEdit(p); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(p); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { if (ready) { e.preventDefault(); plan(); } return; }
    if (e.target === ta) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } return; }
    var typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !current || !/^[1-9]$/.test(e.key)) return;
    if (+e.key <= Q[current].opts.length) { e.preventDefault(); answer(+e.key - 1); }
  });
  ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); });
  document.addEventListener('input', function (e) {
    var f = e.target; if (!f.matches || !f.matches('.k-briefpiece__editor .k-input[aria-invalid]')) return;
    f.removeAttribute('aria-invalid'); var er = $('.k-field__error', f.closest('.k-briefpiece__editor')); if (er) er.remove();
  });
  var recTimer = 0;
  function mic() {   // Speak: the composer listens, with a timer in place of the hint
    var out = $('.k-composer__rec span'), m = $('.k-composer__mic');
    if (composer.hasAttribute('data-recording')) { composer.removeAttribute('data-recording'); clearInterval(recTimer); m.setAttribute('aria-label', 'Speak'); m.setAttribute('data-tip', 'Speak'); return; }
    var s = 0; composer.setAttribute('data-recording', ''); out.textContent = '0:00'; m.setAttribute('aria-label', 'Stop listening'); m.setAttribute('data-tip', 'Stop listening');
    recTimer = setInterval(function () { s++; out.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  }
  var booted = false;
  document.addEventListener('shell:view', function () {   // Simple and Technical: the same brief, a crossfade with a 2px blur
    if (booted && !RM) $('.s-interview-a-doc').animate({ opacity: [0.2, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' });
  });

  /* ---------------- first paint: nothing moves ---------------- */
  instant = true;
  setLeft(); ask(ORDER[0]);
  if (location.hash === '#ready') (async function () { await answer(1); await answer(0); await answer(0); instant = false; })();
  else instant = false;
  document.addEventListener('DOMContentLoaded', function () {
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'instant' });
    requestAnimationFrame(function () { booted = true; });
  });
})();
