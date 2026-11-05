/* live.html and asleep.html: the running app, the conversation that changes it, and its versions.
   <body data-start="live|asleep">. Markup is Kiln's (DeviceFrame, StudioMessage, StepList, ChangeCard, Composer, Menu,
   VersionsPopover, Dialog); this file only fills it and moves it between states. Load it at the end of <body>. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var START = document.body.getAttribute('data-start') || 'live';

  /* ================= the person's app: Harbour Clinics ================= */
  var PAGES = [
    { id: 'today', name: 'Today', path: '/today', as: 'desk' },
    { id: 'myday', name: 'My day', path: '/my-day', as: 'physio' },
    { id: 'appointments', name: 'Appointments', path: '/appointments', as: 'desk' },
    { id: 'patients', name: 'Patients', path: '/patients', as: 'desk' },
    { id: 'clinics', name: 'Clinics', path: '/clinics', as: 'manager' },
    { id: 'invoices', name: 'Invoices', path: '/invoices', as: 'desk' },
    { id: 'book', name: 'Book online', path: '/book', as: 'public' },
    { id: 'signin', name: 'Sign in', path: '/sign-in', as: 'public' },
  ];   /* SCREENS.md "Harbour Clinics' pages"; /patients/[id] opens from its list, so the picker leaves it out */
  /* the preview signs in as a demo user whose role may open the page: each role has its own menu */
  var ROLES = { desk: { me: 'PS', menu: ['today', 'appointments', 'patients', 'invoices'] }, physio: { me: 'EH', menu: ['myday', 'appointments', 'patients'] }, manager: { me: 'AC', menu: ['clinics', 'appointments', 'invoices'] } };
  function page(id) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].id === id) return PAGES[i]; return PAGES[0]; }
  function pagesNow() { return PAGES; }

  /* every change Studio made after the first build, oldest first; flag = what it does to the drawn app */
  var CHANGES = [
    { n: 11, flag: 'paid', title: 'Takings so far on Today', pages: ['today'], from: 'today', ask: "Show how much we've taken today on the Today page",
      sum: 'Payments are already kept, so this is a new figure on the page, not new data.', meta: 'turn 1 · get_page today, put_page today · 44s · $0.27',
      say: "Today now shows what's been paid so far, beside the visit counts.", secs: 4, when: 'Yesterday, 11:02', ago: 'Yesterday', time: '44s', cost: '$0.27' },
    { n: 12, flag: 'clinic', title: 'Clinic name in every page header', pages: ['today', 'appointments', 'patients', 'invoices'], from: 'today', ask: "Show which clinic you're at on every page",
      sum: 'The page title is shared, so one change reaches every staff page.', meta: 'turn 2 · set_frontend /text · get_page ×4 · 52s · $0.42',
      say: 'Every staff page now names the clinic in its title.', secs: 3, when: 'Yesterday, 17:30', ago: 'Yesterday', time: '52s', cost: '$0.42' },
    { n: 13, flag: 'first', title: 'Today leads the front desk menu', pages: ['today'], from: 'appointments', ask: 'The front desk starts on Today, put it first in their menu',
      sum: 'The front desk already lands on Today; the menu now matches.', meta: 'turn 3 · set_frontend /menus · 28s · $0.12',
      say: 'Today comes first in the menu now.', secs: 2, when: 'Today, 09:15', ago: START === 'asleep' ? '2h ago' : '1h ago', time: '28s', cost: '$0.12' },
    { n: 14, flag: 'big', title: 'A bigger Check in button', pages: ['today'], from: 'today', state: 'undone', ask: "Make Check in bigger, it's hard to hit on the touchscreen",
      sum: 'Only waiting patients can be checked in, so only their rows change.', meta: 'turn 4 · put_page today · 31s · $0.18',
      say: 'Check in is a full button on every waiting patient now.', secs: 3, when: 'Today, 10:42', ago: START === 'asleep' ? '41m ago' : '9m ago', time: '31s', cost: '$0.18' },
  ];
  CHANGES.forEach(function (c) { c.state = c.state || 'applied'; });
  var BUILD = { title: 'First full build', when: 'Mon 2 Nov, 10:43', cost: '$1.84' };

  function flags() { var f = {}; CHANGES.forEach(function (c) { if (c.flag && (c.state === 'applied' || c.shown)) f[c.flag] = 1; }); return f; }
  function isVersion(c) { return c.state === 'applied' || c.state === 'undone'; }
  function latest() { var v = CHANGES.filter(isVersion); return v[v.length - 1]; }
  function current() { var a = CHANGES.filter(function (c) { return c.state === 'applied'; }); return a[a.length - 1] || null; }

  var APPTS = [['09:00', 'LB', 'Lena Brandt', 'Dr Hale', 'Checked in'], ['09:30', 'MK', 'Mei Kobayashi', 'Dr Osei', 'Checked in'], ['10:00', 'JH', 'Jamie Hart', 'Dr Kaur', 'Checked in'],
    ['10:30', 'AY', 'Amina Yusuf', 'Dr Hale', 'Waiting'], ['10:45', 'OP', 'Owen Price', 'Dr Osei', 'Waiting'], ['11:15', 'TO', 'Tom Okafor', 'Dr Osei', 'Booked'],
    ['12:00', 'SN', 'Sara Nilsson', 'Dr Hale', 'Booked'], ['14:45', 'RP', 'Rafael Pires', 'Dr Kaur', 'Booked'], ['15:30', 'DW', 'Dev Walia', 'Dr Osei', 'Booked']];

  function head(title, sub, end) { return '<div class="s-live-app-head"><div class="s-live-app-title"><b>' + title + '</b><span>' + sub + '</span></div>' + (end || '') + '</div>'; }
  function btn(icon, label, ghost) { return '<span class="s-live-app-btn' + (ghost ? ' s-live-app-btn--ghost' : '') + '">' + (icon ? I(icon) : '') + label + '</span>'; }
  function stats(list) { return '<div class="s-live-app-stats">' + list.map(function (s) { return '<span class="s-live-app-stat">' + s[0] + '<b>' + s[1] + '</b></span>'; }).join('') + '</div>'; }
  function pill(t, on) { return '<span class="s-live-app-pill"' + (on ? ' ' + on : '') + '>' + t + '</span>'; }
  function who(av, name, small) { return '<span class="s-live-app-who">' + (av ? '<span class="s-live-app-av">' + av + '</span>' : '') + '<span class="s-live-app-name">' + name + (small ? '<small>' + small + '</small>' : '') + '</span></span>'; }
  function side(title, rows) { return '<section class="s-live-app-card"><h5>' + title + '</h5>' + rows.map(function (r) { return '<div class="s-live-app-row s-live-app-row--3"><span class="s-live-app-av">' + r[0] + '</span><span class="s-live-app-name">' + r[1] + '</span><span class="s-live-app-sum">' + r[2] + '</span></div>'; }).join('') + '</section>'; }
  function table(cols, rows) {
    var row = function (cells, cls) { return '<div class="s-live-app-row s-live-app-row--4' + (cls || '') + '">' + cells.map(function (c, i) { return '<span class="s-live-app-cell"' + (cols[i] ? ' ' + cols[i] : '') + '>' + c + '</span>'; }).join('') + '</div>'; };
    return '<section class="s-live-app-card">' + row(cols.map(function (c, i) { return rows.head[i]; }), ' s-live-app-row--head') + rows.body.map(function (r) { return row(r); }).join('') + '</section>';
  }
  var at = function (f) { return f.clinic ? ' · Harbour Quay' : ''; };

  var VIEWS = {
    today: function (f) {
      var rows = APPTS.map(function (a) {
        var end = a[4] === 'Waiting' && f.big ? '<span class="s-live-app-btn s-live-app-btn--sm">Check in</span>' : pill(a[4], a[4] === 'Checked in' ? 'data-on' : a[4] === 'Waiting' ? 'data-warn' : '');
        return '<div class="s-live-app-row"><time>' + a[0] + '</time><span class="s-live-app-av">' + a[1] + '</span><span class="s-live-app-name">' + a[2] + '<small>with ' + a[3] + '</small></span>' + end + '</div>';
      }).join('');
      return head(f.clinic ? 'Today at Harbour Quay' : 'Today', 'Tuesday 10 November', f.book ? btn('plus', 'Book appointment') : '') +
        stats([['Booked', '14'], ['Checked in', '3'], ['Waiting', '2']].concat(f.paid ? [['Paid today', '£1,240']] : [])) +
        '<div class="s-live-app-cols"><section class="s-live-app-card"><h5>Next up</h5>' + rows + '</section><div class="s-live-app-side">' +
        side('Waiting room', [['AY', 'Amina Yusuf', '6 min'], ['OP', 'Owen Price', '2 min']]) +
        side('To pay', [['LB', 'Lena Brandt', '£45.00'], ['MK', 'Mei Kobayashi', '£60.00'], ['JH', 'Jamie Hart', '£45.00']]) + '</div></div>';
    },
    appointments: function (f) {
      var week = [['Mon 9', [['09:00', 'Lena Brandt'], ['11:30', 'Tom Okafor'], ['15:00', 'Sara Nilsson']]], ['Tue 10', [['09:00', 'Lena Brandt'], ['10:30', 'Amina Yusuf'], ['11:15', 'Tom Okafor'], ['14:45', 'Rafael Pires']], 1],
        ['Wed 11', [['08:30', 'Owen Price'], ['13:00', 'Mei Kobayashi']]], ['Thu 12', [['10:00', 'Jamie Hart'], ['12:30', 'Dev Walia'], ['16:15', 'Amina Yusuf']]], ['Fri 13', [['09:30', 'Rafael Pires'], ['14:00', 'Lena Brandt']]]];
      return head('Appointments' + at(f), 'Week of 9 November', btn('plus', 'Book appointment', true)) + '<div class="s-live-app-week">' + week.map(function (d) {
        return '<div class="s-live-app-day"' + (d[2] ? ' data-today' : '') + '><b' + (d[2] ? ' aria-current="date"' : '') + '>' + d[0] + '</b>' + d[1].map(function (s) { return '<span class="s-live-app-slot"><time>' + s[0] + '</time><span>' + s[1] + '</span></span>'; }).join('') + '</div>';
      }).join('') + '</div>';
    },
    patients: function (f) {
      return head('Patients' + at(f), '312 patients', btn('user-plus', 'Add patient')) + '<div class="s-live-app-search">' + I('magnifying-glass') + 'Search by name or phone</div>' +
        table(['', 'data-mid', 'data-lo', ''], { head: ['Name', 'Phone', 'Last visit', 'Next'], body: [
          [who('LB', 'Lena Brandt'), '07700 900142', '3 Nov', 'Today 09:00'], [who('AY', 'Amina Yusuf'), '07700 900318', '27 Oct', 'Today 10:30'],
          [who('TO', 'Tom Okafor'), '07700 900527', '28 Oct', 'Today 11:15'], [who('SN', 'Sara Nilsson'), '07700 900885', '2 Nov', 'Today 12:00'],
          [who('RP', 'Rafael Pires'), '07700 900611', '6 Nov', 'Today 14:45'], [who('MK', 'Mei Kobayashi'), '07700 900734', '10 Nov', 'Thu 12 Nov'],
          [who('OP', 'Owen Price'), '07700 900903', '5 Nov', 'Wed 11 Nov'], [who('DW', 'Dev Walia'), '07700 900276', '30 Oct', 'Today 15:30']] });
    },
    invoices: function (f) {
      var st = function (s) { return pill(s, s === 'Paid' ? 'data-on' : s === 'Overdue' ? 'data-warn' : ''); };
      return head('Invoices' + at(f), 'November', btn('plus', 'New invoice', true)) + stats([['Paid', '£14,980'], ['Due', '£2,860'], ['Overdue', '£580']]) +
        table(['', 'data-lo', '', ''], { head: ['Patient', 'Date', 'Amount', 'Status'], body: [
          [who('', 'Lena Brandt', 'INV-2041'), '10 Nov', '£45.00', st('Paid')], [who('', 'Mei Kobayashi', 'INV-2040'), '10 Nov', '£60.00', st('Due')],
          [who('', 'Jamie Hart', 'INV-2039'), '10 Nov', '£45.00', st('Due')], [who('', 'Rafael Pires', 'INV-2038'), '6 Nov', '£75.00', st('Paid')],
          [who('', 'Owen Price', 'INV-2037'), '5 Nov', '£45.00', st('Paid')], [who('', 'Tom Okafor', 'INV-2036'), '28 Oct', '£90.00', st('Overdue')],
          [who('', 'Sara Nilsson', 'INV-2035'), '2 Nov', '£45.00', st('Paid')]] });
    },
    clinics: function () {
      return head('Clinics', 'Six clinics across Edinburgh', btn('plus', 'Add clinic', true)) +
        table(['', 'data-lo', 'data-mid', ''], { head: ['Clinic', 'Address', 'Hours', 'Physios'], body: [
          [who('', 'Harbour Quay'), '12 Quay Street, Leith', '08:00–19:00', '6'], [who('', 'Stockbridge'), '4 Raeburn Place', '08:00–18:00', '4'],
          [who('', 'Portobello'), '221 Portobello High Street', '09:00–18:00', '3'], [who('', 'Morningside'), '310 Morningside Road', '08:00–19:00', '5'],
          [who('', 'Bruntsfield'), '88 Bruntsfield Place', '09:00–17:30', '3'], [who('', 'Musselburgh'), '15 High Street, Musselburgh', '09:00–17:00', '2']] });
    },
    myday: function () {
      var mine = APPTS.filter(function (a) { return a[3] === 'Dr Hale'; }).concat([['13:30', 'GM', 'Grace Mensah', 'Dr Hale', 'Booked'], ['16:00', 'CB', 'Callum Byrne', 'Dr Hale', 'Booked']]);
      return head('My day', 'Dr Hale · Tuesday 10 November') + '<div class="s-live-app-cols"><section class="s-live-app-card"><h5>Patients<span>' + mine.length + ' today</span></h5>' +
        mine.map(function (a) { return '<div class="s-live-app-row"><time>' + a[0] + '</time><span class="s-live-app-av">' + a[1] + '</span><span class="s-live-app-name">' + a[2] + '</span>' + pill(a[4] === 'Checked in' ? 'Seen' : a[4], a[4] === 'Checked in' ? 'data-on' : a[4] === 'Waiting' ? 'data-warn' : '') + '</div>'; }).join('') +
        '</section><div class="s-live-app-side">' + side('Notes to write', [['LB', 'Lena Brandt', 'Today']]) + '</div></div>';
    },
    book: function () {
      var times = ['09:00', '09:30', '10:00', '11:15', '12:00', '13:30', '14:00', '15:45', '16:30', '17:15'];
      return '<div class="s-live-app-hero"><b>Book a physio appointment</b><span>Six clinics across Edinburgh</span></div>' +
        '<div class="s-live-app-chips">' + ['Harbour Quay', 'Stockbridge', 'Portobello', 'Morningside', 'Bruntsfield', 'Musselburgh'].map(function (c, i) { return '<span class="s-live-app-chip"' + (i ? '' : ' data-on') + '>' + c + '</span>'; }).join('') + '</div>' +
        '<section class="s-live-app-card"><h5>Tuesday 10 November<span>Assessment · 60 min</span></h5><div class="s-live-app-times">' +
        times.map(function (t, i) { return '<span class="s-live-app-time"' + (i === 3 ? ' data-on' : i === 1 || i === 4 || i === 7 ? ' data-off' : '') + '>' + t + '</span>'; }).join('') + '</div></section>';
    },
    signin: function () {
      return '<div class="s-live-app-login"><b class="s-live-app-brand">Harbour Clinics</b><span class="s-live-app-mut">Sign in to your clinic</span>' +
        '<label class="s-live-app-field">Email<span>priya.shah@harbourclinics.co.uk</span></label><label class="s-live-app-field">Password<span>••••••••••</span></label>' +
        btn('', 'Sign in') + '</div>';
    },
  };
  function appHTML(id, f) {
    var p = page(id), role = ROLES[p.as], label = ' role="document" aria-label="Harbour Clinics, the ' + p.name + ' page"';
    if (p.id === 'signin') return '<div class="k-deviceframe__app s-live-app"' + label + '><div class="s-live-app-main s-live-app-main--center">' + VIEWS.signin(f) + '</div></div>';
    if (!role) return '<div class="k-deviceframe__app s-live-app"' + label + '><div class="s-live-app-nav"><span class="s-live-app-brand">Harbour Clinics</span></div><div class="s-live-app-main">' + VIEWS[p.id](f) + '</div></div>';
    var links = role.menu.slice();
    if (p.as === 'desk' && !f.first) links = [links[1], links[0]].concat(links.slice(2));   /* before change 13, Appointments came first */
    var nav = '<div class="s-live-app-nav"><span class="s-live-app-burger"></span><span class="s-live-app-brand">Harbour Clinics</span>' +
      '<span class="s-live-app-links">' + links.map(function (x) { return '<a data-page="' + x + '"' + (x === id ? ' aria-current="page"' : '') + '>' + page(x).name + '</a>'; }).join('') + '</span><span class="s-live-app-me">' + role.me + '</span></div>';
    return '<div class="k-deviceframe__app s-live-app"' + label + '>' + nav + '<div class="s-live-app-main">' + VIEWS[p.id](f) + '</div></div>';
  }

  /* ================= state ================= */
  var S = { page: 'today', follow: true, chip: true, run: null, asleep: START === 'asleep', cmp: null };
  var F = $('.s-live-frame'), screen = $('.k-deviceframe__screen', F), device = $('.k-deviceframe__device', F);
  var thread = $('.s-thread'), comp = $('.k-composer'), ta = $('.k-composer__input', comp), send = $('.k-send', comp), stop = $('.k-stop', comp), hint = $('.k-composer__hint', comp);

  function crossfade(el) { if (!RM) el.animate([{ opacity: .35, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 280, easing: 'cubic-bezier(.23,1,.32,1)' }); else el.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 200 }); }
  function render(fade) { screen.innerHTML = appHTML(S.page, flags()); if (fade) crossfade(screen); }
  function setFrame(state) {
    F.setAttribute('data-state', state);
    var name = '<b>' + page(S.page).name + '</b>';
    var live = $('.k-deviceframe__live > span:last-child', F); if (live) live.innerHTML = 'Editing ' + name;
    var note = $('.k-deviceframe__notice > span:last-child', F); if (note) note.textContent = 'Updating ' + page(S.page).name;
  }
  function hideTip() { window.dispatchEvent(new Event('scroll')); }   /* Kiln's tooltip runtime closes on scroll; a control that vanishes under the pointer never sends pointerout */
  function onTabs() { return matchMedia('(max-width: 760px)').matches; }
  function showPanel() { if (!onTabs()) return; var b = $('[data-tab-btn="panel"]'); if (b) b.click(); }

  /* ---------------- the page picker ---------------- */
  var pick = $('.s-live-pick'), pickBtn = $('.k-deviceframe__page', pick), menu = $('.k-menu', pick);
  function menuHTML() {
    var f = flags(), out = '', area = '';
    pagesNow(f).forEach(function (p) {
      var a = p.as === 'public' ? 'public' : 'staff'; if (area && a !== area) out += '<div class="k-menu__sep" role="separator"></div>'; area = a;
      out += '<button class="k-menu__item" role="menuitemradio" aria-checked="' + (p.id === S.page) + '" data-page="' + p.id + '"><span class="k-menu__lead"><svg class="k-i k-menu__check" aria-hidden="true"><use href="#ph-check"/></svg></span><span class="k-menu__label" data-trunc>' + p.name + '</span><span class="k-menu__end">' + p.path + '</span></button>';
    });
    return out;
  }
  function syncPicker() {
    var p = page(S.page), n = $('.k-deviceframe__page-name', pickBtn), pa = $('.k-deviceframe__page-path', pickBtn);
    n.textContent = p.name; pa.textContent = p.path; pickBtn.setAttribute('aria-label', 'Page: ' + p.name + ', ' + p.path);
    if (n.scrollWidth > n.clientWidth + 1 || pa.scrollWidth > pa.clientWidth + 1) pickBtn.setAttribute('data-tip', p.name + ' · ' + p.path); else pickBtn.removeAttribute('data-tip');
  }
  function openMenu(kb) {
    menu.innerHTML = menuHTML(); var x = pickBtn.offsetWidth / 2; menu.style.setProperty('--k-origin', x + 'px 0');
    menu.toggleAttribute('data-instant', !!kb); menu.setAttribute('data-open', ''); pickBtn.setAttribute('aria-expanded', 'true');
    if (kb) { var c = $('[aria-checked="true"]', menu) || $('.k-menu__item', menu); c.focus(); }
  }
  function closeMenu(kb, ret) { if (!menu.hasAttribute('data-open')) return; hideTip(); menu.toggleAttribute('data-instant', !!kb); menu.removeAttribute('data-open'); pickBtn.setAttribute('aria-expanded', 'false'); if (ret) pickBtn.focus(); }

  /* ---------------- the composer chip follows the page you're on ---------------- */
  function syncChip() {
    var box = $('.k-composer__chips', comp), p = page(S.page);
    box.innerHTML = S.chip ? '<span class="k-chip" data-tip="The page you\'re on · ' + p.path + '">' + I('app-window', 'k-i--sm') + '<span class="k-chip__text">' + p.name + '</span><button aria-label="Remove the page" data-tip="Remove" data-act="unchip">' + I('x', 'k-i--sm') + '</button></span>' : '';
    box.hidden = !S.chip;
  }
  function goPage(id, opts) {
    if (!pagesNow(flags()).some(function (p) { return p.id === id; })) id = 'today';
    if (S.cmp && !(opts && opts.keepCmp)) closeCompare();
    var moved = id !== S.page; S.page = id; S.chip = true;
    if (moved || (opts && opts.force)) render(false);
    syncPicker(); syncChip();
    if (S.run && F.getAttribute('data-state') !== 'updating') setFrame(S.follow ? 'following' : 'live');
  }

  /* ================= the conversation ================= */
  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + I('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + I('warning-circle', 'k-i--sm') + '</span></span>';
  var BADGES = '<span class="k-change__b" data-for="applying"><span class="k-spinner k-spinner--heat"></span>Applying<span class="k-num k-change__clock">0:00</span></span><span class="k-change__b" data-for="applied">' + I('check', 'k-i--sm') + 'Live</span><span class="k-change__b" data-for="undone">' + I('arrow-u-up-left', 'k-i--sm') + '<span class="s-live-undone">Undone</span></span><span class="k-change__b" data-for="failed">' + I('warning-circle', 'k-i--sm') + "Didn't work</span><span class=\"k-change__b\" data-for=\"data\">" + I('database', 'k-i--sm') + 'Needs new data</span>';
  var ACTS = '<button class="k-btn k-btn--ghost k-btn--sm k-change__compare" data-act="compare" data-tip="See the page before and after" aria-pressed="false"><span class="k-btn__label">' + I('columns', 'k-i--sm') + 'Compare</span></button>' +
    '<button class="k-btn k-btn--ghost k-btn--sm k-change__undo" data-act="undo"><span class="k-btn__label">' + I('arrow-u-up-left', 'k-i--sm') + 'Undo</span></button>' +
    '<button class="k-btn k-btn--ghost k-btn--sm k-change__restore" data-act="restore" data-tip="Put the app back as it was before this change. Later changes stay in the history."><span class="k-btn__label">' + I('clock-counter-clockwise', 'k-i--sm') + 'Restore</span></button>' +
    '<button class="k-btn k-btn--secondary k-btn--sm k-change__retry" data-retry><span class="k-btn__label">' + I('arrow-clockwise', 'k-i--sm') + 'Try again</span></button>' +
    '<button class="k-btn k-btn--secondary k-btn--sm k-change__plan" data-tip="Opens the plan with your request ready to send"><span class="k-btn__label">Open the plan' + I('arrow-right', 'k-i--sm') + '</span></button>';

  function chipHTML(id) { var p = page(id); return '<button class="k-msg__chip" data-page="' + p.id + '" data-tip="Open ' + p.name + '">' + I('browser', 'k-i--sm') + '<span class="k-msg__page">' + p.name + '<span class="k-msg__path">' + p.path + '</span></span></button>'; }
  function youHTML(text, from) { return '<div class="k-msg k-msg--you"><p class="k-msg__text">' + esc(text) + '</p>' + (from ? chipHTML(from) : '') + '</div>'; }
  function thinkHTML(state, task, secs) {
    return '<div class="k-msg__think" data-state="' + state + '"><span class="k-msg__layer k-msg__layer--live"><span class="k-msg__live"><span class="k-msg__dot"><span class="k-live"></span></span><span class="k-msg__task">' + esc(task || '') + '</span></span></span>' +
      '<span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false">' + I('caret-right', 'k-i--sm') + '<span>Thought for <span class="k-num k-msg__secs">' + (secs || 1) + 's</span></span></button></span></div>';
  }
  function sumHTML(sum, meta) { return '<div class="k-msg__sum"><div class="k-msg__clip"><div class="k-msg__sum-body"><p>' + esc(sum) + '</p><p class="k-msg__meta">' + esc(meta) + '</p></div></div></div>'; }
  function pageChips(c) {
    return c.pages.map(function (id) { var p = page(id); return '<button class="k-change__page" data-page="' + id + '" data-tip="Open ' + p.name + '">' + (c.state === 'applying' ? '<span class="k-live"></span>' : I('file-text', 'k-i--sm')) + '<span class="k-change__name">' + p.name + '<span class="k-change__path">' + p.path + '</span></span></button>'; }).join('');
  }
  function cardHTML(c) {
    return '<div class="k-change" data-state="' + c.state + '" data-latest="' + (c === latest()) + '" data-n="' + c.n + '" role="group" aria-labelledby="s-live-c' + c.n + '">' +
      '<div class="k-change__body"><div class="k-change__head"><p class="k-change__title" id="s-live-c' + c.n + '">' + esc(c.title) + '</p><span class="k-change__badge" aria-live="polite">' + BADGES + '</span></div>' +
      '<div class="k-change__pages">' + pageChips(c) + '</div></div>' +
      '<div class="k-change__foot"><div class="k-change__clip"><div class="k-change__acts">' + ACTS + '<span class="k-change__meta" tabindex="0" data-tip="Change ' + c.n + ' · ' + c.time + ' · ' + c.cost + '">' + c.ago + '</span></div></div></div></div>';
  }
  function turnHTML(c) {
    return '<div class="s-live-turn" data-turn="' + c.n + '">' + youHTML(c.ask, c.from) +
      '<div class="k-msg">' + thinkHTML('done', '', c.secs) + sumHTML(c.sum, c.meta) + '<p class="k-msg__text">' + esc(c.say) + '</p></div>' + cardHTML(c) + '</div>';
  }
  function cardOf(c) { return $('.k-change[data-n="' + c.n + '"]', thread); }
  function syncCards() {
    var L = latest();
    CHANGES.forEach(function (c) { var el = cardOf(c); if (!el || c.state === 'applying' || c.state === 'stopped') return; el.setAttribute('data-state', c.state); el.setAttribute('data-latest', String(c === L)); });
  }
  function scrollDown(instant) { thread.scrollTo({ top: thread.scrollHeight, behavior: instant || RM ? 'instant' : 'smooth' }); }

  function setLabel(li, html, animate) {
    var l = $('.k-step__label', li);
    if (!animate || RM) { l.innerHTML = html; return; }
    l.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(2px)' }], { duration: 100, fill: 'forwards' }).onfinish = function () {
      l.innerHTML = html; l.animate([{ opacity: 0, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 120, fill: 'forwards' }).onfinish = function (e) { e.target.cancel(); };
    };
  }
  function stepText(st, s) { return s === 'live' ? st.live : s === 'done' ? st.done : st.next; }
  function stepLabel(st, s) { var t = stepText(st, s); return st.page && (s === 'live' || s === 'done') ? '<a class="k-step__link" href="#' + st.page + '" data-page="' + st.page + '">' + t + I('arrow-up-right', 'k-i--sm') + '</a>' : t; }
  function stepEl(st) {
    var li = document.createElement('li'); li.className = 'k-step'; li.setAttribute('data-s', 'live'); li.setAttribute('aria-current', 'step');
    li.innerHTML = GLYPHS + '<span class="k-step__body"><span class="k-step__label">' + stepLabel(st, 'live') + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + st.tool + '</span></span>';
    return li;
  }
  function stepState(li, st, s) {
    li.setAttribute('data-s', s); if (s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    setLabel(li, s === 'stopped' ? st.next : stepLabel(st, s), true);
    $('.k-step__sub', li).innerHTML = s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : '';
    if (s === 'done') $('.k-step__detail', li).textContent = st.tool + ' · ' + st.t;
  }
  function stream(p, text, done) {
    var msg = p.closest('.k-msg'), words = text.split(' '), i = 0, caret = document.createElement('span');
    caret.className = 'k-msg__caret'; caret.setAttribute('aria-hidden', 'true'); p.appendChild(caret); msg.classList.add('k-msg--streaming'); p.setAttribute('aria-busy', 'true');
    (function next() {
      if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = words[i] + (i < words.length - 1 ? ' ' : ''); p.insertBefore(w, caret); i++; S.streamT = setTimeout(next, 46); }
      else { msg.classList.remove('k-msg--streaming'); caret.remove(); p.textContent = text; p.removeAttribute('aria-busy'); if (done) done(); }
    })();
  }

  /* ---------------- a change, made live ---------------- */
  function busy(on) {
    comp.toggleAttribute('data-busy', on);
    ta.placeholder = on ? 'Tell me what to change while I work' : 'Tell me what to change';
    hint.innerHTML = on ? '<span class="k-kbd">Esc</span><span>to stop</span>' : '';
    send.disabled = !ta.value.trim();
  }
  function plan(text) {
    if (/book/i.test(text)) return {
      title: 'Book appointment at the top of Today', flag: 'book', target: 'today', task: 'Choosing where the button goes', secs: 2,
      sum: 'The front desk books from Today all day, so the button sits beside the date.',
      say: 'Book appointment now sits at the top of Today, beside the date.',
      steps: [{ next: 'Read the Today page', live: 'Reading the Today page', done: 'Read the Today page', page: 'today', tool: 'get_page today', t: '0.6s', ms: 1100 },
        { next: 'Add a Book appointment button to Today', live: 'Adding a Book appointment button to Today', done: 'Added a Book appointment button to Today', page: 'today', tool: 'put_page today', t: '3.8s', ms: 2300, show: true },
        { next: 'Check that Today works', live: 'Checking that Today works', done: 'Checked that Today works', tool: 'app:check today', t: '1.4s', ms: 1300 },
        { next: 'Update your app', live: 'Updating your app', done: 'Updated your app', tool: 'app:gen', t: '1.1s', ms: 1000 }] };
    var p = page(S.page), t = text.replace(/[.\s]+$/, ''), title = t.length > 56 ? t.slice(0, 54).replace(/\s+\S*$/, '') + '…' : t;
    return {
      title: title.charAt(0).toUpperCase() + title.slice(1), flag: null, target: p.id, task: 'Reading the ' + p.name + ' page', secs: 1,
      sum: 'Only the ' + p.name + ' page needs to change.', say: 'Changed the ' + p.name + ' page.',
      steps: [{ next: 'Read the ' + p.name + ' page', live: 'Reading the ' + p.name + ' page', done: 'Read the ' + p.name + ' page', page: p.id, tool: 'get_page ' + p.id, t: '0.7s', ms: 1100 },
        { next: 'Change the ' + p.name + ' page', live: 'Changing the ' + p.name + ' page', done: 'Changed the ' + p.name + ' page', page: p.id, tool: 'put_page ' + p.id, t: '3.2s', ms: 2200, show: true },
        { next: 'Check that ' + p.name + ' works', live: 'Checking that ' + p.name + ' works', done: 'Checked that ' + p.name + ' works', tool: 'app:check ' + p.id, t: '1.3s', ms: 1300 },
        { next: 'Update your app', live: 'Updating your app', done: 'Updated your app', tool: 'app:gen', t: '1.0s', ms: 1000 }] };
  }
  function run(text) {
    var P = plan(text), n = CHANGES[CHANGES.length - 1].n + 1;
    var ch = { n: n, flag: P.flag, title: P.title, pages: [P.target], from: S.chip ? S.page : null, ask: text, state: 'applying', when: 'Today, 10:51', ago: 'just now', time: '', cost: '$0.21' };
    CHANGES.push(ch); closeCompare();
    var turn = document.createElement('div'); turn.className = 's-live-turn'; turn.setAttribute('data-turn', n);
    turn.innerHTML = youHTML(text, ch.from) + '<div class="k-msg">' + thinkHTML('live', P.task, P.secs) + sumHTML(P.sum, 'turn 5 · ' + P.steps.map(function (s) { return s.tool; }).slice(0, 2).join(', ') + ' · 7.2s · $0.21') + '</div>';
    thread.appendChild(turn); scrollDown();
    ta.value = ''; busy(true);
    var R = S.run = { ch: ch, P: P, turn: turn, timers: [], i: -1, li: null, secs: 0 };
    var later = function (ms, fn) { R.timers.push(setTimeout(fn, ms)); };
    later(320, function () {   /* the card arrives, applying */
      var d = document.createElement('div'); d.innerHTML = cardHTML(ch); var card = d.firstChild; card.classList.add('k-change--in');
      turn.appendChild(card); R.card = card; scrollDown();
      R.clock = setInterval(function () { R.secs++; var k = $('.k-change__clock', card); if (k) k.textContent = '0:' + String(R.secs).padStart(2, '0'); }, 1000);
    });
    later(1300, function () {   /* thinking folds; the steps start */
      $('.k-msg__think', turn).setAttribute('data-state', 'done');
      var ol = document.createElement('ol'); ol.className = 'k-steps k-steps--enter'; turn.insertBefore(ol, R.card || null); R.ol = ol;
      if (S.follow && S.page !== P.target) goPage(P.target);
      setFrame(S.follow ? 'following' : 'live');
      next();
    });
    function next() {
      R.i++; var st = P.steps[R.i];
      if (!st) return finish();
      var li = stepEl(st); R.ol.appendChild(li); R.li = li; scrollDown();
      later(st.ms, function () {
        stepState(li, st, 'done');
        if (st.show) { ch.shown = true; if (S.page === P.target) render(true); }
        next();
      });
    }
    function finish() {
      clearInterval(R.clock); ch.state = 'applied'; ch.time = (R.secs + 1) + 's'; delete ch.shown; S.run = null;
      setFrame('live'); busy(false);
      var card = R.card, m = $('.k-change__meta', card);
      card.setAttribute('data-fresh', ''); card.setAttribute('data-state', 'applied');
      m.textContent = 'just now'; m.setAttribute('data-tip', 'Change ' + ch.n + ' · ' + ch.time + ' · ' + ch.cost);
      $('.k-change__pages', card).innerHTML = pageChips(ch);
      syncCards(); syncVersions();
      var msg = document.createElement('div'); msg.className = 'k-msg'; msg.innerHTML = '<p class="k-msg__text" aria-live="polite"></p>';
      R.turn.insertBefore(msg, card); stream($('.k-msg__text', msg), P.say, function () { setTimeout(scrollDown, 60); });
    }
  }
  function stopRun() {
    var R = S.run; if (!R) return;
    R.timers.forEach(clearTimeout); clearInterval(R.clock); S.run = null;
    var ch = R.ch, was = ch.shown; ch.state = 'stopped'; delete ch.shown;
    $('.k-msg__think', R.turn).setAttribute('data-state', 'done');
    if (R.li && R.li.getAttribute('data-s') === 'live') stepState(R.li, R.P.steps[R.i], 'stopped');
    if (R.card) {   /* ChangeCard has no stopped state: it steps back like undone, and says Stopped */
      $('.s-live-undone', R.card).textContent = 'Stopped'; var cmp = $('.k-change__compare', R.card); if (cmp) cmp.remove();
      $('.k-change__pages', R.card).innerHTML = pageChips({ pages: ch.pages, state: 'stopped' });
      var m = $('.k-change__meta', R.card); m.textContent = 'just now'; m.setAttribute('data-tip', 'Stopped after ' + (R.secs + 1) + 's · nothing changed');
      R.card.setAttribute('data-state', 'undone'); R.card.setAttribute('data-latest', 'false');
    }
    busy(false); setTimeout(scrollDown, 240);
    if (was) regenerate(); else setFrame('live');
  }
  /* the app regenerates after an undo, a restore or a stop: the last working version stays, dimmed, until it answers */
  function regenerate() {
    setFrame('updating');
    clearTimeout(S.regenT); S.regenT = setTimeout(function () { render(true); syncPicker(); setFrame(S.run ? (S.follow ? 'following' : 'live') : 'live'); }, 1100);
  }
  function undo(c) { hideTip(); c.state = 'undone'; syncCards(); syncVersions(); if (S.cmp) closeCompare(); regenerate(); }
  function restore(c) {
    var hit = CHANGES.filter(function (x) { return x.n >= c.n && x.state === 'applied'; });
    hit.forEach(function (x) { x.state = 'undone'; }); syncCards(); syncVersions(); if (S.cmp) closeCompare();
    if (!pagesNow(flags()).some(function (p) { return p.id === S.page; })) S.page = 'today';
    regenerate(); syncChip();
  }

  /* ---------------- Compare: before and after, a line you drag ---------------- */
  function closeCompare() {
    if (!S.cmp) return; S.cmp.el.remove(); var b = S.cmp.btn; if (b) b.setAttribute('aria-pressed', 'false'); S.cmp = null;
  }
  function compare(c, b) {
    var again = S.cmp && S.cmp.n === c.n; closeCompare(); if (again) return;
    var pid = c.pages.indexOf(S.page) >= 0 ? S.page : c.pages[0]; goPage(pid);
    var before = flags(), after = flags(); if (c.flag) { delete before[c.flag]; after[c.flag] = 1; }
    var el = document.createElement('div'); el.className = 's-live-cmp'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', page(pid).name + ' before and after “' + c.title + '”');
    el.innerHTML = '<div class="s-live-cmp__layer">' + appHTML(pid, before) + '</div><div class="s-live-cmp__layer s-live-cmp__layer--after" aria-hidden="true">' + appHTML(pid, after) + '</div>' +
      '<span class="s-live-cmp__line"></span><button class="s-live-cmp__handle" role="slider" aria-label="Before and after" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">' + I('arrows-left-right', 'k-i--sm') + '</button>' +
      '<div class="s-live-cmp__bar"><b>Before</b>' + I('arrows-left-right', 'k-i--sm') + '<b>After</b><button class="k-iconbtn k-iconbtn--xs" data-act="cmp-close" aria-label="Close" data-tip="Close" data-tip-kbd="Esc">' + I('x', 'k-i--sm') + '</button></div>';
    device.appendChild(el); S.cmp = { n: c.n, el: el, btn: b }; if (b) b.setAttribute('aria-pressed', 'true');
    var h = $('.s-live-cmp__handle', el), setP = function (v) { v = Math.max(0, Math.min(100, v)); el.style.setProperty('--p', v + '%'); h.setAttribute('aria-valuenow', Math.round(v)); };
    var move = function (e) { var r = el.getBoundingClientRect(); setP((e.clientX - r.left) / r.width * 100); };
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('.s-live-cmp__bar')) return; el.setPointerCapture(e.pointerId); el.classList.add('is-drag'); move(e); });
    el.addEventListener('pointermove', function (e) { if (el.classList.contains('is-drag')) move(e); });
    el.addEventListener('pointerup', function () { el.classList.remove('is-drag'); });
    h.addEventListener('keydown', function (e) { var v = +h.getAttribute('aria-valuenow'); if (e.key === 'ArrowLeft') setP(v - 5); else if (e.key === 'ArrowRight') setP(v + 5); else return; e.preventDefault(); });
  }

  /* ================= versions (top bar) and the restore dialog ================= */
  var verAnchor, verPanel, verBtn;
  function versionsRows() {
    var cur = current();
    var rows = CHANGES.filter(isVersion).slice().reverse().map(function (c) {
      var end = c === cur ? '<span class="k-versions__status k-versions__status--live">Live</span>'
        : c.state === 'undone' ? '<span class="k-versions__status">' + I('arrow-u-up-left', 'k-i--sm') + 'Undone</span>'
        : '<button class="k-iconbtn k-iconbtn--xs k-versions__restore" type="button" data-act="restore" data-n="' + c.n + '" aria-label="Restore to before this" data-tip="Restore to before this">' + I('arrow-counter-clockwise') + '</button>';
      return '<li class="k-versions__row"' + (c === cur ? ' aria-current="true"' : '') + (c.state === 'undone' ? ' data-undone' : '') + '>' + I('pencil-simple', 'k-versions__kind') +
        '<div class="k-versions__main"><span class="k-versions__title" data-trunc>' + esc(c.title) + '</span><span class="k-versions__when">' + c.when + '<span class="k-versions__tech"> · ' + c.cost + '</span></span></div>' + end + '</li>';
    }).join('');
    return rows + '<li class="k-versions__row"' + (cur ? '' : ' aria-current="true"') + '>' + I('cube', 'k-versions__kind') + '<div class="k-versions__main"><span class="k-versions__title" data-trunc>' + BUILD.title + '</span><span class="k-versions__when">' + BUILD.when + '<span class="k-versions__tech"> · ' + BUILD.cost + '</span></span></div>' + (cur ? '' : '<span class="k-versions__status k-versions__status--live">Live</span>') + '</li>';
  }
  function syncVersions() { if (verPanel) $('.k-versions__list', verPanel).innerHTML = versionsRows(); }
  function mountVersions() {
    verBtn = $('.k-topbar [aria-label="Versions"]'); if (!verBtn) return;
    verAnchor = document.createElement('div'); verAnchor.className = 'k-versions-anchor';
    verBtn.parentNode.insertBefore(verAnchor, verBtn); verAnchor.appendChild(verBtn);
    verBtn.setAttribute('data-ver-trigger', ''); verBtn.setAttribute('aria-haspopup', 'dialog'); verBtn.setAttribute('aria-expanded', 'false');
    verPanel = document.createElement('div'); verPanel.className = 'k-versions'; verPanel.setAttribute('role', 'dialog'); verPanel.setAttribute('aria-label', 'Versions');
    verPanel.innerHTML = '<ul class="k-versions__list"></ul><button class="k-versions__all" type="button" data-go="building.html"><span>All versions</span>' + I('arrow-up-right', 'k-i--sm') + '</button>';
    verAnchor.appendChild(verPanel); syncVersions();
  }
  function openVersions(kb) {
    var x = verBtn.offsetLeft + verBtn.offsetWidth / 2; verPanel.style.setProperty('--k-origin', Math.max(12, x) + 'px 0');
    verPanel.toggleAttribute('data-instant', !!kb); verPanel.setAttribute('data-open', ''); verBtn.setAttribute('aria-expanded', 'true');
    if (kb) { var f = $('button', verPanel); if (f) f.focus({ preventScroll: true }); }
  }
  function closeVersions(kb, ret) { if (!verPanel || !verPanel.hasAttribute('data-open')) return; hideTip(); verPanel.toggleAttribute('data-instant', !!kb); verPanel.removeAttribute('data-open'); verBtn.setAttribute('aria-expanded', 'false'); if (ret) verBtn.focus(); }

  var dlg = document.createElement('div'); dlg.className = 'k-dialog';
  dlg.innerHTML = '<div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-label="Restore to before this change" aria-describedby="s-live-dlg-body"><h2 class="k-dialog__title">Restore to before this change?</h2><p class="k-dialog__body" id="s-live-dlg-body"></p>' +
    '<div class="k-dialog__actions"><button class="k-btn k-btn--secondary" data-act="dlg-cancel"><span class="k-btn__label">Cancel</span></button><button class="k-btn k-btn--primary" data-act="dlg-ok"><span class="k-btn__label">Restore</span></button></div></div>';
  document.body.appendChild(dlg);
  var dlgFor = null, dlgFrom = null;
  function openDialog(c, from) {
    var later = CHANGES.filter(function (x) { return x.n > c.n && x.state === 'applied'; }).length, words = ['', 'one', 'two', 'three', 'four'];
    $('.k-dialog__body', dlg).textContent = 'This undoes “' + c.title + '”' + (later ? ' and ' + (words[later] || later) + ' later change' + (later > 1 ? 's' : '') : '') + '. Your patients and appointments stay.';
    dlgFor = c; dlgFrom = from || document.activeElement; dlg.setAttribute('data-open', ''); $('[data-act="dlg-ok"]', dlg).focus();
  }
  function closeDialog() { if (!dlg.hasAttribute('data-open')) return; hideTip(); dlg.removeAttribute('data-open'); if (dlgFrom && dlgFrom.isConnected) dlgFrom.focus(); dlgFor = null; }

  /* ================= waking a sleeping preview ================= */
  function wake(then) {
    var w = $('[data-act="wake"]', F); if (!S.asleep) { if (then) then(); return; }
    if (S.waking) { S.afterWake = then || S.afterWake; return; }
    S.waking = true; S.afterWake = then;
    if (w) w.setAttribute('aria-busy', 'true');
    var c = $('.k-deviceframe__sleep .k-cinder', F); if (c) c.setAttribute('data-mood', 'idle');
    setTimeout(function () {
      S.asleep = false; S.waking = false; render(true); setFrame(S.run ? (S.follow ? 'following' : 'live') : 'live');
      if (w) w.removeAttribute('aria-busy');
      var fn = S.afterWake; S.afterWake = null; if (fn) fn();
    }, 1500);
  }

  /* ================= events ================= */
  function trySend() { var t = ta.value.trim(); if (!t || S.run) return; if (S.asleep) { ta.value = ''; send.disabled = true; wake(function () { run(t); }); return; } run(t); }
  ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); trySend(); }
    else if (e.key === 'Escape' && S.run) { e.preventDefault(); e.stopPropagation(); stopRun(); }
  });
  send.addEventListener('click', trySend);
  stop.addEventListener('click', stopRun);

  document.addEventListener('click', function (e) {
    var t = e.target, a;
    if (!t.closest) return;
    /* the frame's toolbar */
    if ((a = t.closest('.s-live-frame [data-dev]'))) { $$('[data-dev]', F).forEach(function (x) { x.setAttribute('aria-pressed', String(x === a)); }); F.setAttribute('data-device', a.getAttribute('data-dev')); return; }
    if ((a = t.closest('.k-deviceframe__reload'))) { a.classList.remove('is-spinning'); void a.offsetWidth; a.classList.add('is-spinning'); if (S.asleep) wake(); else { closeCompare(); render(true); } return; }
    if ((a = t.closest('.k-deviceframe__switch'))) {
      var sw = $('.k-switch', a); S.follow = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(S.follow));
      if (S.run && F.getAttribute('data-state') !== 'updating') { if (S.follow && S.page !== S.run.P.target) goPage(S.run.P.target); setFrame(S.follow ? 'following' : 'live'); }
      return;
    }
    if (t.closest('.k-deviceframe__page')) { if (menu.hasAttribute('data-open')) closeMenu(e.detail === 0); else openMenu(e.detail === 0); return; }
    if ((a = t.closest('[data-act="wake"]'))) { wake(); return; }
    /* anything that names a page opens it in the preview */
    if ((a = t.closest('[data-page]')) && !t.closest('.s-live-cmp')) {
      e.preventDefault(); var inMenu = !!a.closest('.k-menu'); closeMenu(false, inMenu);
      if (S.asleep) { wake(function () { goPage(a.getAttribute('data-page')); }); return; }
      goPage(a.getAttribute('data-page')); if (!a.closest('.s-live-frame')) showPanel(); return;
    }
    if (t.closest('[data-act="unchip"]')) { S.chip = false; syncChip(); ta.focus(); return; }
    if ((a = t.closest('.k-msg__done'))) { var sum = a.closest('.k-msg').querySelector('.k-msg__sum'), open = !sum.hasAttribute('data-open'); sum.toggleAttribute('data-open', open); a.setAttribute('aria-expanded', String(open)); return; }
    /* change cards */
    var card = t.closest('.k-change'), ch = card && CHANGES.filter(function (c) { return String(c.n) === card.getAttribute('data-n'); })[0];
    if (ch && t.closest('[data-act="compare"]')) { compare(ch, t.closest('[data-act="compare"]')); showPanel(); return; }
    if (ch && t.closest('[data-act="undo"]') && ch.state === 'applied') { undo(ch); return; }
    if (ch && t.closest('[data-act="restore"]') && ch.state === 'applied') { openDialog(ch, t.closest('button')); return; }
    if (t.closest('[data-act="cmp-close"]')) { closeCompare(); return; }
    /* versions */
    if (t.closest('[data-ver-trigger]')) { if (verPanel.hasAttribute('data-open')) closeVersions(e.detail === 0); else openVersions(e.detail === 0); return; }
    if ((a = t.closest('.k-versions__restore'))) { var c2 = CHANGES.filter(function (c) { return String(c.n) === a.getAttribute('data-n'); })[0]; closeVersions(true); openDialog(c2, verBtn); return; }
    /* the dialog */
    if (t.closest('[data-act="dlg-cancel"]') || t === dlg) { closeDialog(); return; }
    if (t.closest('[data-act="dlg-ok"]')) { var c3 = dlgFor; closeDialog(); if (c3) restore(c3); return; }
    /* outside: close what's open */
    if (!t.closest('.s-live-pick')) closeMenu();
    if (verAnchor && !t.closest('.k-versions-anchor')) closeVersions();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (dlg.hasAttribute('data-open')) { closeDialog(); return; }
      if (menu.hasAttribute('data-open')) { closeMenu(true, true); return; }
      if (verPanel && verPanel.hasAttribute('data-open')) { closeVersions(true, true); return; }
      if (S.cmp) { closeCompare(); return; }
    }
    if (dlg.hasAttribute('data-open') && e.key === 'Tab') {   /* focus stays in the dialog */
      var bs = $$('button', dlg), i = bs.indexOf(document.activeElement); e.preventDefault(); bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); return;
    }
    if (menu.hasAttribute('data-open') && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
      var items = $$('.k-menu__item', menu), k = items.indexOf(document.activeElement); e.preventDefault();
      k = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (k + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[k].focus();
    }
    if (e.key === 'Tab' && menu.hasAttribute('data-open')) closeMenu(true);
  });

  /* ================= first paint ================= */
  thread.innerHTML = CHANGES.map(turnHTML).join('');
  render(false); syncPicker(); syncChip(); busy(false);
  F.setAttribute('data-state', S.asleep ? 'asleep' : 'live');
  document.addEventListener('DOMContentLoaded', function () { mountVersions(); scrollDown(true); });
  if (document.fonts) document.fonts.ready.then(function () { scrollDown(true); });
})();
