/* Studio screens: Harbour Clinics' eight pages, drawn small for the Build view's map (building, first-build, needs-help,
   technical-build). Each page is the real page as the first build writes it, in Harbour's own look (the map's --a-* look
   variables: canvas, surface, ink, muted, accent, on, soft, rule, head, body), at a design width of 288px and scaled to
   its node's slot. Names and numbers are the running app's (assets/live-app.js) at the first build, before any change.

   A page is made of parts: its top (the app bar and the title), then its sections, the plan's own (FlowMap.HARBOUR:
   the same grid areas). Each part is raw (the plan, dashed, its label in words you can read), hot (being written: the
   ember edge, its rows streaming in), in (the real UI) or failed (the danger edge). Sign in is the gate: one strip.

   BuildPages.html(id, partStates)  the slot's markup; partStates[i] is 'raw' | 'hot' | 'in' | 'failed'
   BuildPages.count(id)             how many parts the page has (its top + its sections)
   BuildPages.label(id, i)          a part's name in words ('Next up'), for the conversation's sub-line
   BuildPages.fit(slot)             scale the page to its slot (a ResizeObserver calls it; see build-run.js)
   Markup is phrasing content only (spans): a node is a button. Classes: s-build-* (build.css). */
(function () {
  'use strict';
  var DW = 288, GATE_H = 36;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var tech = function () { return document.documentElement.dataset.view === 'technical'; };
  var node = function (id) { return FlowMap.HARBOUR.nodes.filter(function (n) { return n.id === id; })[0]; };

  /* ---------------- the parts of the app, drawn in its look ---------------- */
  var MENU = { desk: [['Appointments', 'appts'], ['Today', 'today'], ['Patients', 'patients'], ['Invoices', 'invoices']],   // before change 14, Appointments came first
    physio: [['My day', 'myday'], ['Appointments', 'appts'], ['Patients', 'patients']], manager: [['Clinics', 'clinics'], ['Appointments', 'appts'], ['Invoices', 'invoices']] };
  var ME = { desk: 'PS', physio: 'EH', manager: 'AC' };
  function bar(as, on) {
    return '<span class="s-build-bar"><b class="s-build-brand">Harbour Clinics</b>' + (as === 'public' ? '<span class="s-build-links"><i data-on>Book online</i></span>' :
      '<span class="s-build-links">' + MENU[as].map(function (l) { return '<i' + (l[1] === on ? ' data-on' : '') + '>' + l[0] + '</i>'; }).join('') + '</span><i class="s-build-me">' + ME[as] + '</i>') + '</span>';
  }
  function title(t, sub, btn, ghost) {
    return '<span class="s-build-title"><span class="s-build-title__t"><b>' + t + '</b><small>' + sub + '</small></span>' + (btn ? '<i class="s-build-btn' + (ghost ? ' s-build-btn--ghost' : '') + '">' + btn + '</i>' : '') + '</span>';
  }
  function stats(list) { return '<span class="s-build-stats">' + list.map(function (s, i) { return '<span class="s-build-stat" style="--i:' + i + '"><small>' + s[0] + '</small><b>' + s[1] + '</b></span>'; }).join('') + '</span>'; }
  function pill(t, k) { return '<em class="s-build-pill"' + (k ? ' data-k="' + k + '"' : '') + '>' + t + '</em>'; }
  function av(x) { return '<i class="s-build-av">' + x + '</i>'; }
  function card(head, n, rows, cls) {
    return '<span class="s-build-card' + (cls ? ' ' + cls : '') + '"><span class="s-build-ch"><b>' + head + '</b>' + (n != null ? '<small>' + n + '</small>' : '') + '</span>' +
      '<span class="s-build-rows">' + rows.map(function (r, i) { return r.replace('<span class="s-build-row', '<span style="--i:' + i + '" class="s-build-row'); }).join('') + '</span></span>';
  }
  function row(cells, cls) { return '<span class="s-build-row' + (cls ? ' ' + cls : '') + '">' + cells.join('') + '</span>'; }
  function nm(t, small) { return '<span class="s-build-nm">' + t + (small ? '<small>' + small + '</small>' : '') + '</span>'; }
  function t(x) { return '<time>' + x + '</time>'; }
  function field(l, v) { return '<span class="s-build-field"><small>' + l + '</small><span>' + v + '</span></span>'; }
  function end(x) { return '<span class="s-build-end">' + x + '</span>'; }

  var APPTS = [['09:00', 'LB', 'Lena Brandt', 'Checked in', 'on'], ['09:30', 'MK', 'Mei Kobayashi', 'Checked in', 'on'], ['10:00', 'JH', 'Jamie Hart', 'Checked in', 'on'],
    ['10:30', 'AY', 'Amina Yusuf', 'Waiting', 'warn'], ['10:45', 'OP', 'Owen Price', 'Waiting', 'warn'], ['11:15', 'TO', 'Tom Okafor', 'Booked', ''],
    ['12:00', 'SN', 'Sara Nilsson', 'Booked', ''], ['14:45', 'RP', 'Rafael Pires', 'Booked', ''], ['15:30', 'DW', 'Dev Walia', 'Booked', '']];
  var CLINICS = ['Harbour Quay', 'Stockbridge', 'Portobello', 'Morningside', 'Bruntsfield', 'Musselburgh'];

  /* each page: who it is for, its top, the grid its sections sit on (the plan's areas), and each section's UI */
  var PAGES = {
    today: { as: 'desk', top: ['Today', 'Tuesday 10 November'], cols: '1.5fr 1fr', rows: 'auto minmax(0, 1fr) minmax(0, 1fr)', secs: {
      c: function () { return stats([['Booked', '14'], ['Checked in', '3'], ['Waiting', '2']]); },
      n: function () { return card('Next up', 9, APPTS.map(function (a) { return row([t(a[0]), av(a[1]), nm(a[2]), pill(a[3], a[4])]); })); },
      w: function () { return card('Waiting room', null, [row([av('AY'), nm('Amina Yusuf'), end('6 min')], 's-build-row--sm'), row([av('OP'), nm('Owen Price'), end('2 min')], 's-build-row--sm')]); },
      p: function () { return card('To pay', null, [row([av('LB'), nm('Lena Brandt'), end('£45.00')], 's-build-row--sm'), row([av('MK'), nm('Mei Kobayashi'), end('£60.00')], 's-build-row--sm'), row([av('JH'), nm('Jamie Hart'), end('£45.00')], 's-build-row--sm')]); } } },
    myday: { as: 'physio', top: ['My day', 'Dr Hale · Tuesday 10 November'], rows: 'minmax(0, 1fr) minmax(0, 1fr) auto', secs: {
      p: function () { return card('Your patients', 5, [['09:00', 'LB', 'Lena Brandt', 'Seen', 'on'], ['10:30', 'AY', 'Amina Yusuf', 'Waiting', 'warn'], ['12:00', 'SN', 'Sara Nilsson', 'Booked', ''], ['13:30', 'GM', 'Grace Mensah', 'Booked', ''], ['16:00', 'CB', 'Callum Byrne', 'Booked', '']].map(function (a) { return row([t(a[0]), av(a[1]), nm(a[2]), pill(a[3], a[4])]); })); },
      n: function () { return card('Notes to write', 1, [row([av('LB'), nm('Lena Brandt', '09:00 · assessment'), end(pill('Write', 'on'))], 's-build-row--sm')], 's-build-card--line'); } } },
    appts: { as: 'desk', top: ['Appointments', 'Week of 9 November', 'Book appointment', 1], rows: 'auto minmax(0, 1fr) minmax(0, 1fr)', secs: {
      f: function () { return '<span class="s-build-chips">' + CLINICS.map(function (c, i) { return '<i style="--i:' + i + '"' + (i ? '' : ' data-on') + '>' + c + '</i>'; }).join('') + '</span>'; },
      w: function () {
        var week = [['Mon 9', [['09:00', 'Lena Brandt'], ['11:30', 'Tom Okafor'], ['15:00', 'Sara Nilsson']]], ['Tue 10', [['09:00', 'Lena Brandt'], ['10:30', 'Amina Yusuf'], ['11:15', 'Tom Okafor'], ['14:45', 'Rafael Pires']], 1],
          ['Wed 11', [['08:30', 'Owen Price'], ['13:00', 'Mei Kobayashi']]], ['Thu 12', [['10:00', 'Jamie Hart'], ['12:30', 'Dev Walia'], ['16:15', 'Amina Yusuf']]], ['Fri 13', [['09:30', 'Rafael Pires'], ['14:00', 'Lena Brandt']]]];
        return '<span class="s-build-week">' + week.map(function (d, i) { return '<span class="s-build-day" style="--i:' + i + '"' + (d[2] ? ' data-today' : '') + '><b>' + d[0] + '</b>' + d[1].map(function (s) { return '<span class="s-build-slot"><time>' + s[0] + '</time>' + s[1] + '</span>'; }).join('') + '</span>'; }).join('') + '</span>';
      } } },
    patients: { as: 'desk', top: ['Patients', '312 patients', 'Add patient'], rows: 'auto minmax(0, 1fr) auto', secs: {
      s: function () { return '<span class="s-build-search"><i class="s-build-glass"></i>Search by name or phone</span>'; },
      t: function () {
        return card('', null, [row([nm('Name'), '<span class="s-build-c">Phone</span>', '<span class="s-build-c">Next visit</span>'], 's-build-row--head')].concat(
          [['LB', 'Lena Brandt', '07700 900142', 'Today 09:00'], ['AY', 'Amina Yusuf', '07700 900318', 'Today 10:30'], ['TO', 'Tom Okafor', '07700 900527', 'Today 11:15'], ['SN', 'Sara Nilsson', '07700 900885', 'Today 12:00'],
           ['RP', 'Rafael Pires', '07700 900611', 'Today 14:45'], ['DW', 'Dev Walia', '07700 900276', 'Today 15:30'], ['OP', 'Owen Price', '07700 900903', 'Wed 11 Nov']].map(function (p) {
            return row(['<span class="s-build-who">' + av(p[0]) + nm(p[1]) + '</span>', '<span class="s-build-c">' + p[2] + '</span>', '<span class="s-build-c">' + p[3] + '</span>'], 's-build-row--table');
          })), 's-build-card--table');
      },
      r: function () { return '<span class="s-build-record">' + av('AY') + nm('Amina Yusuf', 'Since 2023') + '<span class="s-build-facts"><span><small>Visits</small>6</span><span><small>Next</small>Tue 10:30</span><span><small>To pay</small>£0.00</span></span></span>'; } } },
    clinics: { as: 'manager', top: ['Clinics', 'Six clinics across Edinburgh', 'Add clinic', 1], rows: 'auto minmax(0, 1fr) minmax(0, 1fr)', secs: {
      c: function () { return stats([['Visits this week', '412'], ['Booked', '86%'], ['Missed', '18']]); },
      t: function () {
        return card('', null, [row([nm('Clinic'), '<span class="s-build-c">Hours</span>', '<span class="s-build-c s-build-c--n">Physios</span>'], 's-build-row--head')].concat(
          [['Harbour Quay', '08:00–19:00', '6'], ['Stockbridge', '08:00–18:00', '4'], ['Portobello', '09:00–18:00', '3'], ['Morningside', '08:00–19:00', '5'], ['Bruntsfield', '09:00–17:30', '3'], ['Musselburgh', '09:00–17:00', '2']].map(function (c) {
            return row([nm(c[0]), '<span class="s-build-c">' + c[1] + '</span>', '<span class="s-build-c s-build-c--n">' + c[2] + '</span>'], 's-build-row--table');
          })), 's-build-card--table');
      } } },
    invoices: { as: 'desk', top: ['Invoices', 'November', 'New invoice', 1], rows: 'auto minmax(0, 1fr) minmax(0, 1fr)', secs: {
      c: function () { return stats([['Paid', '£14,980'], ['Due', '£2,860'], ['Overdue', '£580']]); },
      t: function () {
        return card('', null, [row([nm('Patient'), '<span class="s-build-c">Amount</span>', '<span class="s-build-c s-build-c--n">Status</span>'], 's-build-row--head')].concat(
          [['Lena Brandt', '£45.00', 'Paid', 'on'], ['Mei Kobayashi', '£60.00', 'Due', ''], ['Jamie Hart', '£45.00', 'Due', ''], ['Rafael Pires', '£75.00', 'Paid', 'on'], ['Owen Price', '£45.00', 'Paid', 'on'], ['Tom Okafor', '£90.00', 'Overdue', 'warn']].map(function (v) {
            return row([nm(v[0]), '<span class="s-build-c">' + v[1] + '</span>', '<span class="s-build-c s-build-c--n">' + pill(v[2], v[3]) + '</span>'], 's-build-row--table');
          })), 's-build-card--table');
      } } },
    book: { as: 'public', top: ['Book a physio appointment', 'Six clinics across Edinburgh'], rows: 'auto minmax(0, 1fr) auto', secs: {
      k: function () { return '<span class="s-build-chips">' + CLINICS.map(function (c, i) { return '<i style="--i:' + i + '"' + (i ? '' : ' data-on') + '>' + c + '</i>'; }).join('') + '</span>'; },
      t: function () {
        var times = ['09:00', '09:30', '10:00', '11:15', '12:00', '13:30', '14:00', '15:45', '16:30', '17:15'];
        return '<span class="s-build-card s-build-times"><span class="s-build-ch"><b>Tuesday 10 November</b><small>Assessment · 60 min</small></span><span class="s-build-tgrid">' +
          times.map(function (x, i) { return '<i style="--i:' + i + '"' + (i === 3 ? ' data-on' : i === 1 || i === 4 || i === 7 ? ' data-off' : '') + '>' + x + '</i>'; }).join('') + '</span></span>';
      },
      f: function () { return '<span class="s-build-form">' + field('Name', 'Amina Yusuf') + field('Phone', '07700 900318') + '<i class="s-build-btn">Book · £20 deposit</i></span>'; } } },
    signin: { as: 'gate', secs: {
      f: function () { return '<span class="s-build-login">' + field('Email', 'priya.shah@harbourclinics.co.uk') + field('Password', '••••••••••') + '<i class="s-build-btn">Sign in</i></span>'; } } },
  };
  function topUI(id) {
    var p = PAGES[id];
    if (p.as === 'gate') return '<span class="s-build-gatebrand"><b class="s-build-brand">Harbour Clinics</b><small>Sign in to your clinic</small></span>';
    if (p.as === 'public') return bar('public') + '<span class="s-build-hero"><b>' + p.top[0] + '</b><small>' + p.top[1] + '</small></span>';
    return bar(p.as, id) + title(p.top[0], p.top[1], p.top[2], p.top[3]);
  }

  /* ---------------- a part: the plan underneath (raw), the real UI on top ---------------- */
  var SK = [[64, 40], [52, 72], [70, 46], [58, 64]];
  function rawHTML(n, s, i) {
    if (!s) return '<span class="s-build-raw" aria-hidden="true"><i style="--w:38%"></i><i style="--w:62%"></i></span>';   // the top: a sketch of the bar and the title
    if (s.kind === 'nums') return '<span class="s-build-raw s-build-raw--nums" aria-hidden="true">' + s.nums.map(function () { return '<i></i>'; }).join('') + '</span>';
    var lab = s.label ? s.label[tech() ? 1 : 0] : '', sk = SK[i % SK.length];
    return '<span class="s-build-raw" aria-hidden="true"><span class="s-build-raw__l">' + esc(lab) + '<svg class="k-i s-build-raw__x" aria-hidden="true"><use href="#ph-warning"/></svg></span><i style="--w:' + sk[0] + '%"></i><i style="--w:' + sk[1] + '%"></i></span>';
  }
  function count(id) { var n = node(id); return 1 + n.secs.length; }
  function label(id, i) { var n = node(id), s = n.secs[i - 1]; if (!s) return 'Header'; return s.label ? s.label[0] : s.tip[0].split(':')[0].split(' · ')[0]; }
  function html(id, st) {
    var n = node(id), p = PAGES[id], gate = p.as === 'gate', state = function (i) { return (st && st[i]) || 'raw'; };
    var top = '<span class="s-build-part s-build-top" data-p="0" data-b="' + state(0) + '">' + rawHTML(n, null, 0) + '<span class="s-build-ui">' + topUI(id) + '</span></span>';
    var secs = n.secs.map(function (s, i) {
      return '<span class="s-build-part" data-p="' + (i + 1) + '" data-sec="' + s.id + '" data-kind="' + s.kind + '" data-b="' + state(i + 1) + '" style="grid-area:' + s.id + '">' + rawHTML(n, s, i) +
        '<span class="s-build-ui">' + p.secs[s.id]() + '</span></span>';
    }).join('');
    var grid = gate ? '' : ' style="grid-template-areas:' + esc(n.areas) + ';grid-template-rows:' + p.rows + (p.cols ? ';grid-template-columns:' + p.cols : '') + '"';
    return '<span class="s-build-page' + (gate ? ' s-build-page--gate' : '') + '" data-page="' + id + '" style="--s:.5">' + top + '<span class="s-build-grid"' + grid + '>' + secs + '</span></span>';
  }

  /* ---------------- scale: the page keeps its design width (a gate keeps its height) and fills the slot ---------------- */
  function fit(slot) {
    var pg = slot && slot.querySelector('.s-build-page'); if (!pg || !slot.clientWidth) return;
    var gate = pg.classList.contains('s-build-page--gate'), s = gate ? slot.clientHeight / GATE_H : slot.clientWidth / DW;
    pg.style.setProperty('--s', s.toFixed(4));
    var h = slot.clientHeight / s, over = function () {   // a page that doesn't fit (it overflows, or a part spills onto the next) drops its title row, then its heading
      if (pg.scrollHeight > pg.clientHeight + 1) return true;
      var ps = [].slice.call(pg.querySelectorAll('.s-build-grid > .s-build-part')).map(function (p) { return [p.offsetLeft, p.offsetTop, p.offsetLeft + p.offsetWidth, p.offsetTop + p.offsetHeight]; });
      return ps.some(function (a, i) { return ps.some(function (b, j) { return j > i && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1; }); });
    };
    pg.removeAttribute('data-short'); pg.removeAttribute('data-tiny');
    if (!gate && (h < 140 || over())) pg.setAttribute('data-short', '');
    if (!gate && (h < 96 || over())) pg.setAttribute('data-tiny', '');
    pg.toggleAttribute('data-narrow', gate && slot.clientWidth / s < 420);
    pg.querySelectorAll('.s-build-part').forEach(function (p) {   // the plan's words only where they fit: else the label alone, else one bar
      var h = p.getBoundingClientRect().height, f = h >= 32 ? '' : h >= 13.5 ? 'mid' : 'low';
      if ((p.getAttribute('data-fit') || '') !== f) { if (f) p.setAttribute('data-fit', f); else p.removeAttribute('data-fit'); }
    });
  }

  window.BuildPages = { html: html, count: count, label: label, fit: fit, DW: DW };
})();
