/* Home's project tiles (Kiln ProjectTile) and the miniatures inside them.
   A miniature is the person's own app or site, drawn in its own palette at a design width (data-dw) and scaled to the tile.
   In the product a live miniature is the app's screenshot; drafting, planned and building ones are drawn from the brief and the plan.
   HomeTiles.tile(p, { size, i, perch })  the tile's markup
   HomeTiles.fit(root)                     scales every miniature to its tile, and keeps doing it as tiles resize
   HomeTiles.fire(tile)                    a building miniature carries on: the section in the kiln cools, the next one fires */
(function () {
  function I(n, c) { return '<svg class="k-i' + (c ? ' ' + c : '') + '" aria-hidden="true"><use href="#ph-' + n + '"/></svg>'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function sec(state, real, bars) {
    return '<div class="k-ptile__sec" data-state="' + state + '"><div class="k-ptile__real">' + real + '</div><div class="k-ptile__sk">' +
      bars.map(function (w) { return '<i style="width:' + w + '%"></i>'; }).join('') + '</div></div>';
  }
  function page(key, dw, body) { return '<div class="k-ptile__page s-home-m s-home-m--' + key + '" data-dw="' + dw + '" style="--k-dw:' + dw + 'px">' + body + '</div>'; }

  /* ---- Harbour Clinics: the Today page, being built (nav and title done; the figures in the kiln; the lists still raw) ---- */
  var HC_ROWS = [['09:00', 'LB', 'Lena Brandt', 'Dr Hale', 'Checked in', 'in'], ['09:30', 'MK', 'Mei Kobayashi', 'Dr Osei', 'Checked in', 'in'], ['10:00', 'JH', 'Jamie Hart', 'Dr Kaur', 'Checked in', 'in'],
    ['10:30', 'AY', 'Amina Yusuf', 'Dr Hale', 'Waiting', 'wait'], ['10:45', 'OP', 'Owen Price', 'Dr Osei', 'Waiting', 'wait'], ['11:15', 'TO', 'Tom Okafor', 'Dr Osei', 'Booked', ''], ['12:00', 'SN', 'Sara Nilsson', 'Dr Hale', 'Booked', '']];
  function hcNav(on) {
    return '<div class="m-nav"><b>Harbour Clinics</b>' + ['Today', 'Appointments', 'Patients', 'Invoices'].map(function (l) { return '<span' + (l === on ? ' class="on"' : '') + '>' + l + '</span>'; }).join('') + '<i>PS</i></div>';
  }
  function harbour() {
    var rows = HC_ROWS.map(function (r) { return '<p><time>' + r[0] + '</time><i>' + r[1] + '</i><span>' + r[2] + ' <small>with ' + r[3] + '</small></span><em class="' + r[5] + '">' + r[4] + '</em></p>'; }).join('');
    return page('harbour', 1200,
      sec('drawn', hcNav('Today'), [26]) +
      '<div class="m-main">' +
        sec('drawn', '<div class="m-head"><div><b>Today at Harbour Quay</b><span>Tuesday 10 November</span></div><u>Book appointment</u></div>', [38, 22]) +
        sec('firing', '<div class="m-stats"><p><span>Booked</span><b class="pr">14</b></p><p><span>Checked in</span><b>3</b></p><p><span>Waiting</span><b>2</b></p><p><span>Paid today</span><b>£1,240</b></p></div>', [80, 56]) +
        '<div class="m-cols">' +
          sec('raw', '<div class="m-card"><h5>Next up<span>14 today</span></h5>' + rows + '</div>', [72, 58, 66, 50, 62, 44]) +
          '<div class="m-side">' +
            sec('raw', '<div class="m-card"><h5>Waiting room</h5><p class="m-sm"><i>AY</i><span>Amina Yusuf</span><em>6 min</em></p><p class="m-sm"><i>OP</i><span>Owen Price</span><em>2 min</em></p></div>', [64, 48]) +
            sec('raw', '<div class="m-card"><h5>To pay</h5><p class="m-sm"><i>LB</i><span>Lena Brandt</span><em>£45.00</em></p><p class="m-sm"><i>MK</i><span>Mei Kobayashi</span><em>£60.00</em></p><p class="m-sm"><i>JH</i><span>Jamie Hart</span><em>£45.00</em></p></div>', [60, 44, 52]) +
          '</div>' +
        '</div>' +
      '</div>');
  }

  /* ---- Northfield School of Architecture: a sketch. Only what the interview has settled is written; the rest is dashed ---- */
  function northfield() {
    return page('sketch', 640,
      '<div class="m-nav"><b></b><i></i><i></i><i></i><i></i></div>' +
      '<div class="m-hero"><span>Northfield School of Architecture</span><i style="width:44%"></i><i style="width:28%"></i></div>' +
      '<div class="m-row"><p>Courses</p><p>Research</p><p>Degree show</p></div>' +
      '<div class="m-row"><p></p><p></p></div>');
  }

  /* ---- Marrow & Grain: the plan. Four pages laid out in its own palette, nothing written yet ---- */
  function marrow() {
    var card = '<p><span class="m-img"></span><i></i><i style="width:48%"></i></p>';
    return page('plan', 640,
      '<div class="m-sheet m-sheet--3"></div><div class="m-sheet m-sheet--2"></div>' +
      '<div class="m-sheet">' +
        '<div class="m-nav"><b>Marrow &amp; Grain</b><span>Coffees</span><span>Wholesale</span><span>Visit</span><u>Shop the coffee</u></div>' +
        '<div class="m-hero"><div><i class="h"></i><i class="h" style="width:64%"></i><i style="width:86%"></i><i style="width:58%"></i><u></u></div><span class="m-img"></span></div>' +
        '<div class="m-band"><i style="width:34%"></i><i style="width:22%"></i></div>' +
        '<div class="m-cards">' + card + card + card + '</div>' +
      '</div>');
  }

  /* ---- Northwind Kitchen: the last version that worked, the prep list ---- */
  function northwind() {
    var rows = [['Sourdough loaves', 84, 1], ['Cinnamon buns', 120, 1], ['Granola pots', 60, 0], ['Banana bread', 36, 0], ['Quiche lorraine', 48, 0], ['Brownies', 72, 0], ['Sausage rolls', 90, 0]]
      .map(function (r) { return '<p' + (r[2] ? ' class="done"' : '') + '><s></s><span>' + r[0] + '</span><b>' + r[1] + '</b></p>'; }).join('');
    return page('nk', 640,
      '<div class="m-top"><b>Northwind Kitchen</b><span class="on">Prep list</span><span>Orders</span><span>Route</span><i>MK</i></div>' +
      '<div class="m-body"><div class="m-head"><b>Prep for Thursday</b><span>6 Nov · 14 cafés · locked at 14:00</span></div><div class="m-list">' + rows + '</div></div>');
  }

  /* ---- Atelier Tejo: the live site, light on a white house ---- */
  function tejo() {
    return page('tejo', 800,
      '<div class="m-nav"><b>Atelier Tejo</b><span>Work</span><span>Studio</span><span>Journal</span><span>Contact</span></div>' +
      '<div class="m-photo"><i class="ground"></i><i class="back"></i><i class="front"></i><i class="cast"></i><i class="slot"></i><i class="door"></i><i class="tree"></i></div>' +
      '<div class="m-text"><b>Quiet houses, full of light</b><span>Casa do Rio · Alcácer do Sal · 2025</span></div>');
  }

  /* ---- Tidemark: the live app, this sprint's board ---- */
  function tidemark() {
    function col(name, cards) {
      return '<div class="m-col"><h6>' + name + '<span>' + cards.length + '</span></h6>' + cards.map(function (c) {
        return '<p><code>' + c[0] + '</code><span>' + c[1] + '</span><em><i class="' + c[2] + '"></i><b>' + c[3] + '</b></em></p>';
      }).join('') + '</div>';
    }
    return page('tm', 800,
      '<aside class="m-side"><b>Tidemark</b><span>My day</span><span class="on">Board</span><span>Work items</span><span>Sprints</span><span>Attendance</span><span>Time</span></aside>' +
      '<div class="m-main"><div class="m-head"><div><b>Sprint 14</b><span>3 – 14 Nov · 23 items</span></div><u>New item</u></div><div class="m-board">' +
        col('New', [['TM-1048', 'Export timesheets to CSV', 'story', 'MA'], ['TM-1051', 'Half-day leave in the calendar', 'story', 'HN'], ['TM-1053', 'Totals off by a day in March', 'bug', 'OM']]) +
        col('Active', [['TM-1042', 'Log time from the board', 'story', 'MA'], ['TM-1044', 'Lock a sprint when it closes', 'task', 'HN'], ['TM-1046', 'Overtime rule for Fridays', 'story', 'OM']]) +
        col('Ready for QA', [['TM-1039', 'Attendance by week', 'story', 'OM'], ['TM-1040', 'Office and home minutes', 'task', 'MA']]) +
        col('Done', [['TM-1031', 'Sign in with Google', 'story', 'HN'], ['TM-1033', 'Running balance', 'story', 'MA'], ['TM-1036', 'Sprint goals', 'task', 'OM']]) +
      '</div></div>');
  }

  /* ---- starter ideas (first visit): what each would become ---- */
  function clinic() {
    var days = ['Mon 9', 'Tue 10', 'Wed 11', 'Thu 12', 'Fri 13'];
    var visits = [[1, 1, 2, 'Lena Brandt'], [1, 4, 1, 'Tom Okafor'], [2, 2, 1, 'Amina Yusuf'], [2, 5, 2, 'Mei Kobayashi'], [3, 1, 1, 'Jamie Hart'], [3, 3, 2, 'Rafael Pires'],
      [4, 2, 2, 'Sara Nilsson'], [4, 6, 1, 'Owen Price'], [5, 1, 1, 'Ana Costa'], [5, 4, 2, 'Lena Brandt']];
    return page('harbour', 720,
      hcNav('Appointments') +
      '<div class="m-cal"><div class="m-calhead"><b>This week</b><span>Harbour Quay · Dr Hale</span></div><div class="m-calgrid">' +
        days.map(function (d, i) { return '<h6 style="grid-column:' + (i + 2) + '">' + d + '</h6>'; }).join('') +
        ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00'].map(function (t, i) { return '<time style="grid-row:' + (i + 2) + '">' + t + '</time>'; }).join('') +
        visits.map(function (v) { return '<p style="grid-column:' + (v[0] + 1) + ';grid-row:' + (v[1] + 1) + ' / span ' + v[2] + '"><b>' + v[3] + '</b><span>' + (v[2] > 1 ? 'Assessment' : 'Follow-up') + '</span></p>'; }).join('') +
      '</div></div>');
  }
  function inspect() {
    return page('fn', 720,
      '<div class="m-phone"><div class="m-screen">' +
        '<div class="m-bar"><span>9:41</span><i></i></div>' +
        '<div class="m-title"><b>Quayside Block B</b><span>Level 3 · 14 of 22 checked</span></div>' +
        '<div class="m-photos"><i></i><i></i><i></i></div>' +
        '<p class="ok"><s></s><span>Fire doors close</span></p><p class="ok"><s></s><span>Handrails fixed</span></p>' +
        '<p class="stop"><s></s><span>Scaffold tie missing</span><em>Stop work</em></p><p><s></s><span>Lift shaft guarded</span></p>' +
        '<u>Submit inspection</u>' +
      '</div></div>');
  }
  function bakery() {
    return page('bake', 720,
      '<div class="m-nav"><b>Field Street Bakery</b><span>Menu</span><span>Order</span><span>Visit</span></div>' +
      '<div class="m-hero"><div class="m-loaf"><i></i><i></i><i></i></div><div class="m-copy"><b>Bread from 7am</b><span>Order by 6pm, collect tomorrow</span><u>Order for collection</u></div></div>' +
      '<div class="m-menu"><p><span>Country sourdough</span><b>£4.80</b></p><p><span>Seeded rye</span><b>£4.20</b></p><p><span>Cardamom bun</span><b>£3.10</b></p></div>');
  }
  var MINI = { harbour: harbour, northfield: northfield, marrow: marrow, northwind: northwind, tejo: tejo, tidemark: tidemark, clinic: clinic, inspect: inspect, bakery: bakery };

  /* StatusBadge: glyph, word */
  var BADGE = {
    BUILDING: ['heat', '<span class="k-live"></span>', 'Building'], DRAFTING: ['neutral', I('note-pencil', 'k-i--sm'), 'Drafting'],
    SPEC_READY: ['neutral', I('list-checks', 'k-i--sm'), 'Plan ready'], FAILED: ['danger', I('warning-octagon', 'k-i--sm'), 'Needs a fix'],
    LIVE: ['success', I('check-circle', 'k-i--sm'), 'Live'], ARCHIVED: ['muted', I('archive', 'k-i--sm'), 'Archived'],
  };
  var STATE = { BUILDING: 'building', DRAFTING: 'drafting', SPEC_READY: 'planned', FAILED: 'failed', LIVE: 'live', ARCHIVED: 'archived' };
  function badge(p) {
    var b = BADGE[p.status];
    return '<span class="k-status k-status--' + b[0] + '" data-status="' + p.status + '"><span class="k-status__glyph" aria-hidden="true">' + b[1] + '</span>' +
      '<span class="k-status__text">' + b[2] + (p.meta ? '<span class="k-status__meta"> · <span class="k-num">' + p.meta + '</span></span>' : '') + '</span></span>';
  }

  /* a project: p = { key, name, kind, status, meta, next or progress, when, at, go, slug, tech }; o = { size: 'sm', i, perch } */
  function tile(p, o) {
    o = o || {};
    var sm = o.size === 'sm', st = STATE[p.status] || 'live', idea = !p.status;
    var tag = idea ? 'button' : 'a', attrs = idea ? ' type="button" data-idea="' + esc(p.idea) + '" data-kind="' + p.kind.toLowerCase() + '"' : ' href="' + p.go + '" data-go="' + p.go + '"';
    var kind = p.kind === 'SITE' && !idea ? '<span class="k-ptile__kind" role="img" aria-label="Website" data-tip="Website">' + I('globe', 'k-i--sm') + '</span>' : '';
    var foot = idea
      ? '<span class="k-ptile__title"><span class="k-ptile__name" data-trunc>' + esc(p.name) + '</span></span>'
      : sm
        ? '<span class="k-ptile__title"><span class="k-ptile__name" data-trunc>' + esc(p.name) + '</span>' + kind + '<span class="k-ptile__aside" data-tip="Edited ' + p.at + '"><span class="k-num">' + p.when + '</span> ago</span></span>'
        : '<span class="k-ptile__title"><span class="k-ptile__name" data-trunc>' + esc(p.name) + '</span>' + kind + '</span>' +
          '<span class="k-ptile__meta">' + badge(p) + (p.next ? '<span class="k-ptile__next">' + p.next + I('arrow-right') + '</span>' : p.progress ? '<span class="k-ptile__aside">' + p.progress + '</span>' : '') + '</span>';
    return '<' + tag + ' class="k-ptile' + (sm ? ' k-ptile--sm' : '') + '"' + attrs + (idea ? '' : ' data-state="' + st + '"') + (o.i != null ? ' data-enter style="--k-i:' + o.i + '"' : '') + '>' +
      '<span class="k-ptile__frame"' + (o.perch ? ' data-cinder-perch' : '') + '>' +
        (st === 'building' && !idea ? '<span class="k-ptile__glow" aria-hidden="true"></span>' : '') +
        '<span class="k-ptile__mini" aria-hidden="true">' + MINI[p.key]() + '</span>' +
      '</span>' +
      '<span class="k-ptile__foot">' + foot + (p.slug ? '<span class="k-ptile__tech">' + p.slug + ' · ' + p.tech + '</span>' : '') + '</span>' +
    '</' + tag + '>';
  }

  /* scale each miniature to its tile; ResizeObserver keeps it right as the grid reflows */
  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) { es.forEach(function (e) { size(e.target); }); }) : null;
  function size(mini) { var pg = mini.querySelector('.k-ptile__page'); if (pg && mini.clientWidth) pg.style.setProperty('--k-s', (mini.clientWidth / +pg.getAttribute('data-dw')).toFixed(4)); }
  function fit(root) { (root || document).querySelectorAll('.k-ptile__mini').forEach(function (m) { size(m); if (ro) ro.observe(m); }); }

  /* the build carries on: every few seconds the section in the kiln cools and the next raw one fires; it stops at the last */
  function fire(tileEl, every) {
    var secs = [].slice.call(tileEl.querySelectorAll('.k-ptile__sec'));
    var t = setInterval(function () {
      var hot = secs.filter(function (s) { return s.getAttribute('data-state') === 'firing'; })[0], next = secs.filter(function (s) { return s.getAttribute('data-state') === 'raw'; })[0];
      if (!hot || !next) { clearInterval(t); return; }
      hot.setAttribute('data-state', 'drawn'); next.setAttribute('data-state', 'firing');
    }, every || 5200);
    return function () { clearInterval(t); };
  }

  window.HomeTiles = { tile: tile, fit: fit, fire: fire, badge: badge };
})();
