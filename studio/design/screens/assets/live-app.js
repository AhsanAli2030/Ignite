/* live.html and asleep.html: the running app, the conversation that changes it, its versions, and the one live Cinder.
   <body data-start="live|asleep">. Markup is Kiln's (DeviceFrame, StudioMessage, StepList, ChangeCard, Composer, Mention, Menu,
   VersionsPopover, Dialog); this file only fills it and moves it between states. Load it at the end of <body>.
   Cinder: at home on the composer (or the folded conversation's rail). While a change is made it works where the change is,
   on the page in the preview when that page is on screen, else on the change's card; it nods when the change lands and goes home.
   On asleep.html it sleeps on the sleeping preview and wakes with it. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var START = document.body.getAttribute('data-start') || 'live';
  var ASLEEP = START === 'asleep';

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

  /* every change Studio made after the first build, oldest first. flag: what it does to the drawn app.
     title names the change (the card), say is what to look for (Studio's one sentence), sum is why (behind "Thought for"),
     steps are what Studio did ([label, tool, time, page]); they fold into "Thought for" once the change is live */
  var CHANGES = [
    { n: 11, flag: 'paid', title: 'Takings so far on Today', pages: ['today'], ask: "Show how much we've taken today on the Today page",
      sum: 'Payments are already kept, so this needs no new data.', say: 'The Paid today figure sits beside the visit counts.',
      steps: [['Read the Today page', 'get_page today', '0.6s', 'today'], ['Added Paid today to Today', 'put_page today', '3.4s', 'today'], ['Checked that Today works', 'app:check today', '1.2s'], ['Updated your app', 'app:gen', '1.1s']],
      meta: 'turn 1 · 44s · $0.27', secs: 4, when: 'Yesterday, 11:02', ago: 'Yesterday', time: '44s', cost: '$0.27' },
    { n: 12, flag: 'clinic', title: 'Clinic name in every page header', pages: ['today', 'appointments', 'patients', 'invoices'], ask: "Show which clinic you're at on every page",
      sum: 'The header is shared, so one change reaches all four staff pages.', say: 'Every staff page now names its clinic in the title.',
      steps: [['Read the staff pages', 'get_page ×4', '1.1s'], ['Added the clinic to the shared header', 'set_frontend /text', '2.6s'], ['Checked every staff page works', 'app:check ×4', '2.9s'], ['Updated your app', 'app:gen', '1.2s']],
      meta: 'turn 2 · 52s · $0.42', secs: 3, when: 'Yesterday, 17:30', ago: 'Yesterday', time: '52s', cost: '$0.42' },
    { n: 13, flag: 'big', title: 'A bigger Check in button', pages: ['today'], from: 'today', state: 'undone', ask: "Make Check in bigger, it's hard to hit on the touchscreen",
      sum: 'Only waiting patients can be checked in, so only their rows change.', say: 'Waiting patients now have a full-size Check in button.',
      steps: [['Read the Today page', 'get_page today', '0.5s', 'today'], ['Made Check in a full button', 'put_page today', '2.8s', 'today'], ['Checked that Today works', 'app:check today', '1.3s'], ['Updated your app', 'app:gen', '1.0s']],
      meta: 'turn 3 · 31s · $0.18', secs: 3, when: 'Today, 09:15', ago: ASLEEP ? '3h ago' : '1h ago', time: '31s', cost: '$0.18' },
    { n: 14, flag: 'first', title: 'Today leads the front desk menu', pages: ['today'], ask: 'The front desk starts on Today, put it first in their menu',
      sum: "Only the front desk's menu changes. Physios and managers keep theirs.", say: 'The menu now matches where the front desk lands.',
      steps: [['Read the front desk menu', 'get_frontend /menus', '0.4s'], ['Put Today first in the menu', 'set_frontend /menus', '1.6s'], ['Checked the menus work', 'app:check menus', '0.9s'], ['Updated your app', 'app:gen', '1.0s']],
      meta: 'turn 4 · 28s · $0.12', secs: 2, when: 'Today, 10:42', ago: ASLEEP ? '1h ago' : '9m ago', time: '28s', cost: '$0.12' },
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
    return '<section class="s-live-app-card">' + row(rows.head, ' s-live-app-row--head') + rows.body.map(function (r) { return row(r); }).join('') + '</section>';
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
          [who('RP', 'Rafael Pires'), '07700 900611', '6 Nov', 'Today 14:45'], [who('DW', 'Dev Walia'), '07700 900276', '30 Oct', 'Today 15:30'],
          [who('OP', 'Owen Price'), '07700 900903', '5 Nov', 'Wed 11 Nov'], [who('MK', 'Mei Kobayashi'), '07700 900734', '10 Nov', 'Thu 12 Nov']] });
    },
    invoices: function (f) {
      var st = function (s) { return pill(s, s === 'Paid' ? 'data-on' : s === 'Overdue' ? 'data-warn' : ''); };
      return head('Invoices' + at(f), 'November', btn('plus', 'New invoice', true)) + stats([['Paid', '£14,980'], ['Due', '£2,860'], ['Overdue', '£580']]) +
        table(['', 'data-lo', '', ''], { head: ['Patient', 'Date', 'Amount', 'Status'], body: [
          [who('', 'Lena Brandt', 'INV-2041'), '10 Nov', '£45.00', st('Paid')], [who('', 'Mei Kobayashi', 'INV-2040'), '10 Nov', '£60.00', st('Due')],
          [who('', 'Jamie Hart', 'INV-2039'), '10 Nov', '£45.00', st('Due')], [who('', 'Rafael Pires', 'INV-2038'), '6 Nov', '£75.00', st('Paid')],
          [who('', 'Owen Price', 'INV-2037'), '5 Nov', '£45.00', st('Paid')], [who('', 'Sara Nilsson', 'INV-2035'), '2 Nov', '£45.00', st('Paid')],
          [who('', 'Tom Okafor', 'INV-2036'), '28 Oct', '£90.00', st('Overdue')]] });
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
    if (p.as === 'desk' && !f.first) links = [links[1], links[0]].concat(links.slice(2));   /* before change 14, Appointments came first */
    var nav = '<div class="s-live-app-nav"><span class="s-live-app-burger"></span><span class="s-live-app-brand">Harbour Clinics</span>' +
      '<span class="s-live-app-links">' + links.map(function (x) { return '<a data-page="' + x + '"' + (x === id ? ' aria-current="page"' : '') + '>' + page(x).name + '</a>'; }).join('') + '</span><span class="s-live-app-me">' + role.me + '</span></div>';
    return '<div class="k-deviceframe__app s-live-app"' + label + '>' + nav + '<div class="s-live-app-main">' + VIEWS[p.id](f) + '</div></div>';
  }

  /* ================= state ================= */
  var S = { page: 'today', follow: true, chip: true, run: null, asleep: ASLEEP, cmp: null };
  var F = $('.s-live-frame'), screen = $('.k-deviceframe__screen', F), device = $('.k-deviceframe__device', F);
  var thread = $('.s-thread'), comp = $('.k-composer'), ta = $('.k-composer__input', comp), send = $('.k-send', comp), stop = $('.k-stop', comp), hint = $('.k-composer__hint', comp);

  function blurIn(el, ms) { if (!el.animate) return; el.animate(RM ? { opacity: [0.35, 1] } : { opacity: [0.35, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: ms || 280, easing: 'cubic-bezier(.23,1,.32,1)' }); }
  function render(fade) {   /* the same page again changes in place: the app, its scroller and its top element stay, so Cinder working there stays put */
    var d = document.createElement('div'); d.innerHTML = appHTML(S.page, flags());
    var app = screen.firstElementChild, main = app && $('.s-live-app-main', app), top = main && main.firstElementChild;
    var nApp = d.firstElementChild, nMain = $('.s-live-app-main', nApp), nTop = nMain.firstElementChild;
    if (screen.getAttribute('data-page') === S.page && top && top.className === nTop.className) {
      var nav = $('.s-live-app-nav', app), nNav = $('.s-live-app-nav', nApp); if (nav && nNav) nav.replaceWith(nNav);
      top.innerHTML = nTop.innerHTML;
      [].slice.call(main.children).forEach(function (c) { if (c !== top) c.remove(); });
      [].slice.call(nMain.children).slice(1).forEach(function (c) { main.appendChild(c); });
    } else screen.replaceChildren(nApp);
    screen.setAttribute('data-page', S.page);
    if (fade) blurIn(screen);
    if (S.run) toWork();
  }
  function setFrame(state) {
    F.setAttribute('data-state', state);
    var name = '<b>' + page(S.page).name + '</b>';
    var live = $('.k-deviceframe__live > span:last-child', F); if (live) live.innerHTML = 'Editing ' + name;
    var note = $('.k-deviceframe__notice > span:last-child', F); if (note) note.textContent = 'Updating ' + page(S.page).name;
  }
  /* a control that vanishes under the pointer: Kiln's tooltip runtime closes an open tooltip itself; a pending one is forgotten on pointerout */
  function hideTip(el) { if (el && el.dispatchEvent) el.dispatchEvent(new Event('pointerout', { bubbles: true })); }
  /* the thread changed shape under Cinder: let it look again for a clear spot (it re-checks after a scroll settles) */
  function nudge() { setTimeout(function () { window.dispatchEvent(new Event('scroll')); }, 260); }
  function onTabs() { return matchMedia('(max-width: 760px)').matches; }
  function showPanel() { if (!onTabs()) return; var b = $('[data-tab-btn="panel"]'); if (b) b.click(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------------- the page picker ---------------- */
  var pick = $('.s-live-pick'), pickBtn = $('.k-deviceframe__page', pick), menu = $('.k-menu', pick);
  function menuHTML() {
    var out = '', area = '';
    PAGES.forEach(function (p) {
      var a = p.as === 'public' ? 'public' : 'staff'; if (area && a !== area) out += '<div class="k-menu__sep" role="separator"></div>'; area = a;
      out += '<button class="k-menu__item" role="menuitemradio" aria-checked="' + (p.id === S.page) + '" data-page="' + p.id + '" tabindex="-1"><span class="k-menu__lead"><svg class="k-i k-menu__check" aria-hidden="true"><use href="#ph-check"/></svg></span><span class="k-menu__label" data-trunc>' + p.name + '</span><span class="k-menu__end">' + p.path + '</span></button>';
    });
    return out;
  }
  function syncPicker() {
    var p = page(S.page), n = $('.k-deviceframe__page-name', pickBtn), pa = $('.k-deviceframe__page-path', pickBtn);
    n.textContent = p.name; pa.textContent = p.path; pickBtn.setAttribute('aria-label', 'Page: ' + p.name + ', ' + p.path);
    if (n.scrollWidth > n.clientWidth + 1 || pa.scrollWidth > pa.clientWidth + 1) pickBtn.setAttribute('data-tip', p.name + ' · ' + p.path); else pickBtn.removeAttribute('data-tip');
  }
  function openMenu(kb) {
    menu.innerHTML = menuHTML(); menu.style.setProperty('--k-origin', pickBtn.offsetWidth / 2 + 'px 0');
    menu.toggleAttribute('data-instant', !!kb); menu.setAttribute('data-open', ''); pickBtn.setAttribute('aria-expanded', 'true');
    if (kb) { var c = $('[aria-checked="true"]', menu) || $('.k-menu__item', menu); c.focus(); }
  }
  function closeMenu(kb, ret) { if (!menu.hasAttribute('data-open')) return; hideTip(); menu.toggleAttribute('data-instant', !!kb); menu.removeAttribute('data-open'); pickBtn.setAttribute('aria-expanded', 'false'); if (ret) pickBtn.focus(); }

  /* ---------------- the composer's chip: the page you're on goes with what you say ---------------- */
  function syncChip() {
    var box = $('.k-composer__chips', comp), p = page(S.page);
    box.innerHTML = S.chip ? '<span class="k-chip" data-tip="The page you\'re on">' + I('browser', 'k-i--sm') + '<span class="k-chip__text">' + p.name + '</span><span class="k-mono s-live-tech">' + p.path + '</span><button aria-label="Remove the page" data-tip="Remove" data-act="unchip">' + I('x', 'k-i--sm') + '</button></span>' : '';
    box.hidden = !S.chip;
  }
  function goPage(id, opts) {
    if (!PAGES.some(function (p) { return p.id === id; })) id = 'today';
    if (S.cmp && !(opts && opts.keepCmp)) closeCompare();
    var moved = id !== S.page; S.page = id; S.chip = true;
    if (moved || (opts && opts.force)) render(false);
    syncPicker(); syncChip();
    if (S.run && F.getAttribute('data-state') !== 'updating') setFrame(S.follow && S.page === S.run.P.target ? 'following' : 'live');
  }

  /* ================= the conversation ================= */
  /* Pages named in what is said are mentions, as in the brief: ink at 600, and they open the page. Studio links them when it reads a message:
     they come in hot (ember) and cool to ink. A message that names no page carries the page it was sent from as a chip instead. */
  var NAME_RE = new RegExp('\\b(' + PAGES.map(function (p) { return p.name; }).sort(function (a, b) { return b.length - a.length; }).join('|') + ')\\b', 'g');
  function byName(n) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].name === n) return PAGES[i]; return null; }
  function names(t) { NAME_RE.lastIndex = 0; return NAME_RE.test(t); }
  function linked(t, hot) {
    return esc(t).replace(NAME_RE, function (m) { var p = byName(m); return '<button type="button" class="k-mention s-live-ref' + (hot ? ' is-hot' : '') + '" data-page="' + p.id + '" data-tip="Open ' + p.name + '">' + m + '</button>'; });
  }
  function cool(root) { var hot = $$('.k-mention.is-hot', root); if (!hot.length) return; requestAnimationFrame(function () { requestAnimationFrame(function () { hot.forEach(function (m) { m.classList.remove('is-hot'); }); }); }); }

  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + I('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + I('warning-circle', 'k-i--sm') + '</span></span>';
  var BADGES = '<span class="k-change__b" data-for="applying"><span class="k-spinner k-spinner--heat"></span>Applying<span class="k-num k-change__clock">0:00</span></span><span class="k-change__b" data-for="applied">' + I('check', 'k-i--sm') + 'Live</span><span class="k-change__b" data-for="undone">' + I('arrow-u-up-left', 'k-i--sm') + '<span class="s-live-undone">Undone</span></span><span class="k-change__b" data-for="failed">' + I('warning-circle', 'k-i--sm') + "Didn't work</span><span class=\"k-change__b\" data-for=\"data\">" + I('database', 'k-i--sm') + 'Needs new data</span>';
  var ACTS = '<button class="k-btn k-btn--ghost k-btn--sm k-change__compare" data-act="compare" data-tip="Before and after" aria-pressed="false"><span class="k-btn__label">' + I('columns', 'k-i--sm') + 'Compare</span></button>' +
    '<button class="k-btn k-btn--ghost k-btn--sm k-change__undo" data-act="undo"><span class="k-btn__label">' + I('arrow-u-up-left', 'k-i--sm') + 'Undo</span></button>' +
    '<button class="k-btn k-btn--ghost k-btn--sm k-change__restore" data-act="restore" data-tip="Go back to before this. Later changes stay in the history."><span class="k-btn__label">' + I('clock-counter-clockwise', 'k-i--sm') + 'Restore</span></button>' +
    '<button class="k-btn k-btn--secondary k-btn--sm k-change__retry" data-retry><span class="k-btn__label">' + I('arrow-clockwise', 'k-i--sm') + 'Try again</span></button>' +
    '<button class="k-btn k-btn--secondary k-btn--sm k-change__plan" data-tip="Opens the plan with your request ready to send"><span class="k-btn__label">Open the plan' + I('arrow-right', 'k-i--sm') + '</span></button>';

  function chipHTML(id) { var p = page(id); return '<button class="k-msg__chip" data-page="' + p.id + '" data-tip="Open ' + p.name + '">' + I('browser', 'k-i--sm') + '<span class="k-msg__page">' + p.name + '<span class="k-msg__path">' + p.path + '</span></span></button>'; }
  function youHTML(text, from, plain) { return '<div class="k-msg k-msg--you"><p class="k-msg__text">' + (plain ? esc(text) : linked(text)) + '</p>' + (from && !names(text) ? chipHTML(from) : '') + '</div>'; }
  function thinkHTML(state, task, secs, n) {
    return '<div class="k-msg__think" data-state="' + state + '"><span class="k-msg__layer k-msg__layer--live"><span class="k-msg__live"><span class="k-msg__dot"><span class="k-live"></span></span><span class="k-msg__task">' + esc(task || '') + '</span></span></span>' +
      '<span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false" aria-controls="s-live-sum' + n + '">' + I('caret-right', 'k-i--sm') + '<span>Thought for <span class="k-num k-msg__secs">' + (secs || 1) + 's</span></span></button></span></div>';
  }
  function sumHTML(sum, meta, n, steps) { return '<div class="k-msg__sum" id="s-live-sum' + n + '"><div class="k-msg__clip"><div class="k-msg__sum-body"><p>' + esc(sum) + '</p>' + (steps || '') + '<p class="k-msg__meta">' + esc(meta) + '</p></div></div></div>'; }
  function stepLink(t, pid) { return pid ? '<a class="k-step__link" href="#' + pid + '" data-page="' + pid + '">' + t + I('arrow-up-right', 'k-i--sm') + '</a>' : t; }
  function doneSteps(list) {   /* the record behind "Thought for": plain labels, the card carries the pages */
    return '<ol class="k-steps s-live-steps">' + list.map(function (s) {
      return '<li class="k-step" data-s="done">' + GLYPHS + '<span class="k-step__body"><span class="k-step__label">' + s[0] + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + s[1] + ' · ' + s[2] + '</span></span></li>';
    }).join('') + '</ol>';
  }
  function pageChips(c) {
    return c.pages.map(function (id) { var p = page(id); return '<button class="k-change__page" data-page="' + id + '" data-tip="Open ' + p.name + '">' + (c.state === 'applying' ? '<span class="k-live"></span>' : I('browser', 'k-i--sm')) + '<span class="k-change__name">' + p.name + '<span class="k-change__path">' + p.path + '</span></span></button>'; }).join('');
  }
  function cardHTML(c) {
    return '<div class="k-change" data-state="' + c.state + '" data-latest="' + (c === latest()) + '" data-n="' + c.n + '" role="group" aria-labelledby="s-live-c' + c.n + '">' +
      '<div class="k-change__body"><div class="k-change__head"><p class="k-change__title" id="s-live-c' + c.n + '">' + esc(c.title) + '</p><span class="k-change__badge" aria-live="polite">' + BADGES + '</span></div>' +
      '<div class="k-change__pages">' + pageChips(c) + '</div></div>' +
      '<div class="k-change__foot"><div class="k-change__clip"><div class="k-change__acts">' + ACTS + '<span class="k-change__meta" tabindex="0" data-tip="Change ' + c.n + ' · ' + c.time + ' · ' + c.cost + '">' + c.ago + '</span></div></div></div></div>';
  }
  function turnHTML(c) {
    return '<div class="s-live-turn" data-turn="' + c.n + '">' + youHTML(c.ask, c.from) +
      '<div class="k-msg">' + thinkHTML('done', '', c.secs, c.n) + sumHTML(c.sum, c.meta, c.n, doneSteps(c.steps)) + '<p class="k-msg__text">' + linked(c.say) + '</p></div>' + cardHTML(c) + '</div>';
  }
  /* older changes fold into one line at the top of the thread, as the interview folds its answers */
  function foldHTML() {
    return '<div class="k-msg s-live-fold" hidden><div class="k-msg__think" data-state="done"><span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false" aria-controls="s-live-past">' +
      I('caret-right', 'k-i--sm') + '<span data-count></span></button></span></div>' +
      '<div class="k-msg__sum" id="s-live-past"><div class="k-msg__clip"><div class="s-live-past"></div></div></div></div>';
  }
  function foldTurn(turn) {
    var fold = $('.s-live-fold', thread), past = $('.s-live-past', fold), n;
    past.appendChild(turn); n = past.children.length; fold.hidden = false;
    $('[data-count]', fold).innerHTML = '<span class="k-num">' + n + '</span> earlier change' + (n > 1 ? 's' : '');
  }
  function fitThread() {   /* first paint: the latest exchanges that fit, never fewer than one; the rest fold */
    if (S.touched || !thread.clientHeight) return;
    var shown = $$(':scope > .s-live-turn', thread);
    while (shown.length > 1 && thread.scrollHeight > thread.clientHeight + 1) foldTurn(shown.shift());
    scrollDown(true);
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
  function stepLabel(st, s) { var t = stepText(st, s); return s === 'live' || s === 'done' ? stepLink(t, st.page) : t; }
  function stepEl(st, i) {
    var li = document.createElement('li'); li.className = 'k-step'; li.setAttribute('data-s', 'live'); li.setAttribute('aria-current', 'step'); li.style.setProperty('--i', i);
    li.innerHTML = GLYPHS + '<span class="k-step__body"><span class="k-step__label">' + stepLabel(st, 'live') + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + st.tool + '</span></span>';
    return li;
  }
  function stepState(li, st, s) {
    li.setAttribute('data-s', s); if (s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    setLabel(li, s === 'stopped' ? st.next : stepLabel(st, s), true);
    $('.k-step__sub', li).innerHTML = s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : '';
    if (s === 'done') $('.k-step__detail', li).textContent = st.tool + ' · ' + st.t;
  }
  function stream(p, html, done) {   /* Studio's sentence, word by word; mentions arrive whole */
    var msg = p.closest('.k-msg'), tmp = document.createElement('div'), parts = [], caret = document.createElement('span'), i = 0;
    tmp.innerHTML = html;
    [].slice.call(tmp.childNodes).forEach(function (n) { if (n.nodeType === 3) n.data.split(/(?<=\s)/).forEach(function (w) { if (w) parts.push(w); }); else parts.push(n); });
    caret.className = 'k-msg__caret'; caret.setAttribute('aria-hidden', 'true'); p.appendChild(caret); msg.classList.add('k-msg--streaming'); p.setAttribute('aria-busy', 'true');
    (function next() {
      if (i < parts.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; if (typeof parts[i] === 'string') w.textContent = parts[i]; else w.appendChild(parts[i]); p.insertBefore(w, caret); i++; S.streamT = setTimeout(next, 46); }
      else { msg.classList.remove('k-msg--streaming'); caret.remove(); p.innerHTML = html; p.removeAttribute('aria-busy'); if (done) done(); }
    })();
  }

  /* ---------------- the live Cinder ---------------- */
  var cinder = null, cgen = 0;
  var HOME = '.k-composer, .s-body > .k-rail .k-rail__foot';   /* the conversation folded: it waits at the foot of its rail */
  function workEl() {   /* the top of the page being changed: its header, the booking hero, the sign-in card. It sits 96px in from the right,
                           over where a header's button goes and clear of the app's own avatar in the bar above */
    var el = $('.s-live-app-main > :first-child', screen); if (el) el.setAttribute('data-cinder-perch', '-96'); return el;
  }
  function homeShown() { return $$(HOME).some(function (h) { return h.getClientRects().length && h.getBoundingClientRect().width; }); }
  function toWork() {   /* while a change is made, Cinder works where it is: the page in the preview if that page is on screen, else its card */
    var R = S.run; if (!cinder || !R || !R.working) return;
    var el = S.page === R.P.target && !S.asleep ? workEl() : R.card;
    if (el && el !== cinder.state().work) cinder.work(el);
  }
  function settle(react) {   /* the work is over: it nods where it is, then goes home */
    if (!cinder) return; var g = ++cgen;
    cinder.mood('idle');
    (react ? cinder.react('nod') : Promise.resolve()).then(function () { return sleep(react ? 500 : 0); }).then(function () {
      if (g !== cgen || S.run) return;
      if (homeShown()) cinder.home(); else S.homeLater = true;   /* phones: the conversation is the other tab; it goes home when that tab opens */
    });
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
      sum: 'The front desk books from Today all day, so the button goes in the page header.',
      say: 'Book appointment sits beside the date, where the front desk looks first.',
      steps: [{ next: 'Read the Today page', live: 'Reading the Today page', done: 'Read the Today page', page: 'today', tool: 'get_page today', t: '0.6s', ms: 1100 },
        { next: 'Add a Book appointment button to Today', live: 'Adding a Book appointment button to Today', done: 'Added a Book appointment button to Today', page: 'today', tool: 'put_page today', t: '3.8s', ms: 2300, show: true },
        { next: 'Check that Today works', live: 'Checking that Today works', done: 'Checked that Today works', tool: 'app:check today', t: '1.4s', ms: 1300 },
        { next: 'Update your app', live: 'Updating your app', done: 'Updated your app', tool: 'app:gen', t: '1.1s', ms: 1000 }] };
    var named = null; NAME_RE.lastIndex = 0; var m = NAME_RE.exec(text); if (m) named = byName(m[1]);
    var p = named || page(S.page), t = text.replace(/[.\s]+$/, ''), title = t.length > 56 ? t.slice(0, 54).replace(/\s+\S*$/, '') + '…' : t;
    return {
      title: title.charAt(0).toUpperCase() + title.slice(1), flag: null, target: p.id, task: 'Reading the ' + p.name + ' page', secs: 1,
      sum: 'Only ' + p.name + ' needed to change.', say: p.name + ' is updated.',
      steps: [{ next: 'Read the ' + p.name + ' page', live: 'Reading the ' + p.name + ' page', done: 'Read the ' + p.name + ' page', page: p.id, tool: 'get_page ' + p.id, t: '0.7s', ms: 1100 },
        { next: 'Change the ' + p.name + ' page', live: 'Changing the ' + p.name + ' page', done: 'Changed the ' + p.name + ' page', page: p.id, tool: 'put_page ' + p.id, t: '3.2s', ms: 2200, show: true },
        { next: 'Check that ' + p.name + ' works', live: 'Checking that ' + p.name + ' works', done: 'Checked that ' + p.name + ' works', tool: 'app:check ' + p.id, t: '1.3s', ms: 1300 },
        { next: 'Update your app', live: 'Updating your app', done: 'Updated your app', tool: 'app:gen', t: '1.0s', ms: 1000 }] };
  }
  function run(text) {
    var P = plan(text), n = CHANGES[CHANGES.length - 1].n + 1;
    var ch = { n: n, flag: P.flag, title: P.title, pages: [P.target], from: S.chip ? S.page : null, ask: text, state: 'applying', when: 'Today, 10:51', ago: 'just now', time: '', cost: '$0.21' };
    CHANGES.push(ch); closeCompare(); S.touched = true; S.homeLater = false;
    var turn = document.createElement('div'); turn.className = 's-live-turn'; turn.setAttribute('data-turn', n);
    turn.innerHTML = youHTML(text, ch.from, true) + '<div class="k-msg">' + thinkHTML('live', P.task, P.secs, n) + sumHTML(P.sum, 'turn 5 · 7.2s · $0.21', n) + '</div>';
    thread.appendChild(turn); scrollDown();
    ta.value = ''; busy(true);
    var R = S.run = { ch: ch, P: P, turn: turn, timers: [], i: -1, li: null, secs: 0 };
    var later = function (ms, fn) { R.timers.push(setTimeout(fn, ms)); };
    if (cinder) { ++cgen; cinder.mood('working'); }   /* it thinks where it sits */
    later(300, function () {   /* Studio reads the message: the pages it names link, hot, and cool */
      var p = $('.k-msg--you .k-msg__text', turn); if (names(text)) { p.innerHTML = linked(text, true); cool(p); }
    });
    later(320, function () {   /* the card arrives, applying */
      var d = document.createElement('div'); d.innerHTML = cardHTML(ch); var card = d.firstChild; card.classList.add('k-change--in');
      turn.appendChild(card); R.card = card; scrollDown(true);   /* in place at once: sending never animates, and the card never slides under Cinder */
      R.clock = setInterval(function () { R.secs++; var k = $('.k-change__clock', card); if (k) k.textContent = '0:' + String(R.secs).padStart(2, '0'); }, 1000);
    });
    later(1300, function () {   /* thinking folds; the steps start; the preview goes to the page, and so does Cinder */
      $('.k-msg__think', turn).setAttribute('data-state', 'done');
      var wrap = document.createElement('div'); wrap.className = 's-live-run'; wrap.innerHTML = '<ol class="k-steps k-steps--enter s-live-steps"></ol>';
      turn.insertBefore(wrap, R.card || null); R.wrap = wrap; R.ol = wrap.firstChild;
      R.working = true;
      if (S.follow && S.page !== P.target) goPage(P.target);
      setFrame(S.follow && S.page === P.target ? 'following' : 'live');
      toWork();
      next();
    });
    function next() {
      R.i++; var st = P.steps[R.i];
      if (!st) return finish();
      var li = stepEl(st, R.i); R.ol.appendChild(li); R.li = li; scrollDown();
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
      foldSteps(R);
      var msg = $('.k-msg:not(.k-msg--you)', R.turn), p = document.createElement('p');
      p.className = 'k-msg__text'; p.setAttribute('aria-live', 'polite'); msg.appendChild(p);
      stream(p, linked(P.say), function () { setTimeout(scrollDown, 60); nudge(); });
      settle(true);
    }
  }
  /* the change is live: its steps fold into "Thought for", so the turn reads like every earlier one: you, Studio, the card */
  function foldSteps(R) {
    var wrap = R.wrap; if (!wrap) return;
    var body = $('.k-msg__sum-body', R.turn), meta = $('.k-msg__meta', body);
    var put = function () {
      R.ol.classList.remove('k-steps--enter'); $$('.k-step__link', R.ol).forEach(function (a) { a.replaceWith(a.firstChild.cloneNode()); });
      body.insertBefore(R.ol, meta); wrap.remove();
    };
    wrap.setAttribute('data-folding', '');
    setTimeout(put, RM ? 0 : 220);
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
    busy(false);
    settle(false);
    if (was) regenerate(); else setFrame('live');
    /* Studio says so in one line, and the steps fold away like a finished turn's (the stopped one stays in the record) */
    var msg = $('.k-msg:not(.k-msg--you)', R.turn), p = document.createElement('p'), name = page(R.P.target).name;
    p.className = 'k-msg__text'; p.setAttribute('aria-live', 'polite'); msg.appendChild(p);
    stream(p, 'Stopped. ' + linked(name) + " hasn't changed.", function () { setTimeout(scrollDown, 60); nudge(); });
    setTimeout(function () { foldSteps(R); }, 360);
  }
  /* the app regenerates after an undo, a restore or a stop: the last working version stays, dimmed, until it answers */
  function regenerate() {
    setFrame('updating');
    clearTimeout(S.regenT); S.regenT = setTimeout(function () { render(true); syncPicker(); setFrame('live'); }, 1100);
  }
  function undo(c) { hideTip(); c.state = 'undone'; syncCards(); syncVersions(); if (S.cmp) closeCompare(); regenerate(); }
  function restore(c) {
    CHANGES.filter(function (x) { return x.n >= c.n && x.state === 'applied'; }).forEach(function (x) { x.state = 'undone'; });
    syncCards(); syncVersions(); if (S.cmp) closeCompare();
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
      '<span class="s-live-cmp__line"></span><button class="s-live-cmp__handle" role="slider" aria-label="Before and after" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="Half and half">' + I('arrows-left-right', 'k-i--sm') + '</button>' +
      '<div class="s-live-cmp__bar"><b>Before</b>' + I('arrows-left-right', 'k-i--sm') + '<b>After</b><button class="k-iconbtn k-iconbtn--xs" data-act="cmp-close" aria-label="Close" data-tip="Close" data-tip-kbd="Esc">' + I('x', 'k-i--sm') + '</button></div>';
    device.appendChild(el); S.cmp = { n: c.n, el: el, btn: b }; if (b) b.setAttribute('aria-pressed', 'true');
    var h = $('.s-live-cmp__handle', el), setP = function (v) { v = Math.max(0, Math.min(100, v)); el.style.setProperty('--p', v + '%'); h.setAttribute('aria-valuenow', Math.round(v)); h.setAttribute('aria-valuetext', Math.round(v) + '% before'); };
    var move = function (e) { var r = el.getBoundingClientRect(); setP((e.clientX - r.left) / r.width * 100); };
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('.s-live-cmp__bar')) return; el.setPointerCapture(e.pointerId); el.classList.add('is-drag'); move(e); });
    el.addEventListener('pointermove', function (e) { if (el.classList.contains('is-drag')) move(e); });
    el.addEventListener('pointerup', function () { el.classList.remove('is-drag'); });
    h.addEventListener('keydown', function (e) { var v = +h.getAttribute('aria-valuenow'); if (e.key === 'ArrowLeft') setP(v - 5); else if (e.key === 'ArrowRight') setP(v + 5); else if (e.key === 'Home') setP(0); else if (e.key === 'End') setP(100); else return; e.preventDefault(); });
    if (b && b.matches(':focus-visible')) h.focus();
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
  dlg.innerHTML = '<div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-labelledby="s-live-dlg-title" aria-describedby="s-live-dlg-body"><h2 class="k-dialog__title" id="s-live-dlg-title">Restore to before this change?</h2><p class="k-dialog__body" id="s-live-dlg-body"></p>' +
    '<div class="k-dialog__actions"><button class="k-btn k-btn--secondary" data-act="dlg-cancel"><span class="k-btn__label">Cancel</span></button><button class="k-btn k-btn--primary" data-act="dlg-ok"><span class="k-btn__label">Restore</span></button></div></div>';
  document.body.appendChild(dlg);
  var dlgFor = null, dlgFrom = null;
  function openDialog(c, from) {
    var later = CHANGES.filter(function (x) { return x.n > c.n && x.state === 'applied'; }).length, words = ['', 'one', 'two', 'three', 'four'];
    $('.k-dialog__body', dlg).textContent = 'This undoes “' + c.title + '”' + (later ? ' and ' + (words[later] || later) + ' later change' + (later > 1 ? 's' : '') : '') + '. Your patients and appointments stay.';
    dlgFor = c; dlgFrom = from || document.activeElement; dlg.setAttribute('data-open', ''); $('[data-act="dlg-ok"]', dlg).focus();
  }
  function closeDialog() { if (!dlg.hasAttribute('data-open')) return; hideTip(); dlg.removeAttribute('data-open'); if (dlgFrom && dlgFrom.isConnected) dlgFrom.focus(); dlgFor = null; }

  /* ================= waking a sleeping preview: Cinder wakes on the card, the app comes back, Cinder goes home ================= */
  function wake(then) {
    var w = $('[data-act="wake"]', F); if (!S.asleep) { if (then) then(); return; }
    if (S.waking) { S.afterWake = then || S.afterWake; return; }
    S.waking = true; S.afterWake = then; S.touched = true;
    if (w) w.setAttribute('aria-busy', 'true');
    if (cinder) { ++cgen; cinder.mood('idle'); cinder.react('nod'); }
    setTimeout(function () {
      S.asleep = false; S.waking = false;
      render(true); setFrame('live');
      if (w) { w.removeAttribute('aria-busy'); if (document.activeElement === w) ta.focus({ preventScroll: true }); }
      if (cinder) cinder.home();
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

  /* Follow Studio: its label says the name, so the tooltip says what it does; when the label hides, the tooltip names it */
  var sw = $('.k-deviceframe__switch .k-switch', F), swLabel = $('.k-deviceframe__switch-label', F);
  function syncSwitchTip() { sw.setAttribute('data-tip', swLabel && swLabel.offsetWidth ? 'Show the page Studio is changing' : 'Follow Studio'); }
  if ('ResizeObserver' in window) new ResizeObserver(syncSwitchTip).observe(F); else syncSwitchTip();

  document.addEventListener('click', function (e) {
    var t = e.target, a;
    if (!t.closest) return;
    /* the frame's toolbar */
    if ((a = t.closest('.s-live-frame [data-dev]'))) { $$('[data-dev]', F).forEach(function (x) { x.setAttribute('aria-pressed', String(x === a)); }); F.setAttribute('data-device', a.getAttribute('data-dev')); return; }
    if ((a = t.closest('.k-deviceframe__reload'))) { a.classList.remove('is-spinning'); void a.offsetWidth; a.classList.add('is-spinning'); if (S.asleep) wake(); else { closeCompare(); render(true); } return; }
    if ((a = t.closest('.k-deviceframe__switch'))) {
      S.follow = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(S.follow));
      if (S.run && S.run.working && F.getAttribute('data-state') !== 'updating') { if (S.follow && S.page !== S.run.P.target) goPage(S.run.P.target); setFrame(S.follow && S.page === S.run.P.target ? 'following' : 'live'); toWork(); }
      return;
    }
    if (t.closest('.k-deviceframe__page')) { if (menu.hasAttribute('data-open')) closeMenu(e.detail === 0); else openMenu(e.detail === 0); return; }
    if ((a = t.closest('[data-act="wake"]'))) { hideTip(a); wake(); return; }
    /* anything that names a page opens it in the preview */
    if ((a = t.closest('[data-page]')) && !t.closest('.s-live-cmp')) {
      e.preventDefault(); var inMenu = !!a.closest('.k-menu'); closeMenu(false, inMenu);
      if (S.asleep) { wake(function () { goPage(a.getAttribute('data-page')); }); return; }
      goPage(a.getAttribute('data-page')); if (S.run) toWork(); if (!a.closest('.s-live-frame')) showPanel(); return;
    }
    if (t.closest('[data-act="unchip"]')) { S.chip = false; syncChip(); ta.focus(); return; }
    if ((a = t.closest('.k-msg__done'))) { S.touched = true; var sum = a.closest('.k-msg').querySelector('.k-msg__sum'), open = !sum.hasAttribute('data-open'); sum.toggleAttribute('data-open', open); a.setAttribute('aria-expanded', String(open)); nudge(); return; }
    /* change cards */
    var card = t.closest('.k-change'), ch = card && CHANGES.filter(function (c) { return String(c.n) === card.getAttribute('data-n'); })[0];
    if (ch && t.closest('[data-act="compare"]')) { if (S.asleep) { wake(function () { compare(ch, t.closest('[data-act="compare"]')); }); return; } compare(ch, t.closest('[data-act="compare"]')); showPanel(); return; }
    if (ch && t.closest('[data-act="undo"]') && ch.state === 'applied') { hideTip(t.closest('button')); undo(ch); return; }
    if (ch && t.closest('[data-act="restore"]') && ch.state === 'applied') { hideTip(t.closest('button')); openDialog(ch, t.closest('button')); return; }
    if (t.closest('[data-act="cmp-close"]')) { hideTip(t.closest('button')); var cb = S.cmp && S.cmp.btn; closeCompare(); if (cb && cb.isConnected) cb.focus({ preventScroll: true }); return; }
    /* versions */
    if (t.closest('[data-ver-trigger]')) { if (verPanel.hasAttribute('data-open')) closeVersions(e.detail === 0); else openVersions(e.detail === 0); return; }
    if ((a = t.closest('.k-versions__restore'))) { hideTip(a); var c2 = CHANGES.filter(function (c) { return String(c.n) === a.getAttribute('data-n'); })[0]; closeVersions(true); openDialog(c2, verBtn); return; }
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
      if (S.cmp) { var cb = S.cmp.btn, back = S.cmp.el.contains(document.activeElement); closeCompare(); if (back && cb && cb.isConnected) cb.focus({ preventScroll: true }); return; }
    }
    if (dlg.hasAttribute('data-open') && e.key === 'Tab') {   /* focus stays in the dialog */
      var bs = $$('button', dlg), i = bs.indexOf(document.activeElement); e.preventDefault(); bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); return;
    }
    if (menu.hasAttribute('data-open') && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
      var items = $$('.k-menu__item', menu), k = items.indexOf(document.activeElement); e.preventDefault();
      k = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (k + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[k].focus();
    }
    if (e.key === 'Tab' && menu.hasAttribute('data-open')) closeMenu(true);
    /* the size control: arrows move inside it */
    var seg = e.target.closest && e.target.closest('.s-live-frame .k-deviceframe__bar > .k-seg');
    if (seg && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      var its = $$('.k-seg__item', seg), j = its.indexOf(e.target); if (j < 0) return;
      e.preventDefault(); j = Math.max(0, Math.min(its.length - 1, j + (e.key === 'ArrowRight' ? 1 : -1))); its[j].focus(); its[j].click();
    }
  });
  document.addEventListener('click', function (e) {   /* phones: a tab opened */
    if (!e.target.closest || !e.target.closest('[data-tab-btn]')) return;
    requestAnimationFrame(function () { fitThread(); if (cinder && S.homeLater && homeShown()) { S.homeLater = false; cinder.home(); } });
  });
  document.addEventListener('shell:panes', function () {   /* a pane folded or opened: Cinder leaves what went out of sight */
    if (!cinder) return; var p = cinder.state().perch;
    if (S.run && S.run.working) { toWork(); return; }
    if (p && !p.getClientRects().length && !S.asleep) cinder.home();
  });

  /* ================= first paint: nothing moves ================= */
  thread.innerHTML = foldHTML() + CHANGES.map(turnHTML).join('');
  $$(':scope > .s-live-turn', thread).slice(0, -2).forEach(foldTurn);   /* the two latest exchanges show; fitThread folds one more if they don't fit */
  render(false); syncPicker(); syncChip(); busy(false);
  setFrame(S.asleep ? 'asleep' : 'live');
  document.addEventListener('DOMContentLoaded', function () {   /* after the shell has laid out the top bar and the panes */
    mountVersions(); fitThread();
    if (!S.asleep) { cinder = Kiln.cinder.live({ home: HOME }); return; }
    /* asleep: it is already asleep on the sleeping preview at first paint (Kiln: cinder.sit), no hop */
    var nest = $('.k-deviceframe__sleep [data-cinder-perch]', F);
    cinder = Kiln.cinder.live({ home: HOME });
    if (nest) cinder.sit(nest);
    cinder.mood('asleep'); if (nest) cinder.work(nest, { mood: 'asleep' });
  });
  if (document.fonts) document.fonts.ready.then(fitThread);
  ['wheel', 'touchstart', 'keydown'].forEach(function (t) { thread.addEventListener(t, function () { S.touched = true; }, { passive: true }); });   /* once someone reads back, the thread is theirs */
  window.__live = { S: S, cinder: function () { return cinder; }, CHANGES: CHANGES };
})();
