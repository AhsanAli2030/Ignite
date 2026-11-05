/* Page screens (Home, Settings): load at the end of <body>, before the screen's own script.
   - <div data-page-head='{"back":"home.html"}'></div> becomes the slim page header: wordmark left; Simple/Technical and the account menu right
   - Page.toast(text, kind) shows a Kiln toast above the review bar
   - in Technical, every .k-status[data-status] carries its raw API status as a tooltip */
(function () {
  var root = document.documentElement;
  function I(n, c) { return '<svg class="k-i' + (c ? ' ' + c : '') + '" aria-hidden="true"><use href="#ph-' + n + '"/></svg>'; }

  /* ---- the header ---- */
  function head(o) {
    var tech = root.dataset.view === 'technical';
    var theme = function (t, label) {
      return '<button class="k-menu__item" role="menuitemradio" data-shell-theme="' + t + '" aria-checked="' + (root.dataset.theme === t) + '"><span class="k-menu__lead">' + I('check', 'k-menu__check') + '</span><span class="k-menu__label">' + label + '</span></button>';
    };
    return '<header class="k-topbar s-home-head">' +
      '<div class="k-topbar__left">' +
        (o.back ? '<button class="k-iconbtn" aria-label="Home" data-tip="Home" data-go="' + o.back + '">' + I('caret-left') + '</button>' : '') +
        '<a class="s-home-wordmark" href="home.html">Studio</a>' +
      '</div><span></span>' +
      '<div class="k-topbar__right">' +
        '<div class="k-seg k-seg--sm k-topbar__detail" role="group" aria-label="Detail" data-tip="Simple or Technical" data-tip-kbd="⇧⌘T">' +
          '<button class="k-seg__item" data-detail="simple" aria-pressed="' + !tech + '">Simple</button>' +
          '<button class="k-seg__item" data-detail="technical" aria-pressed="' + tech + '">Technical</button></div>' +
        '<div class="k-menu-anchor"><button class="k-topbar__avatar" data-menu-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Account">AR</button>' +
          '<div class="k-menu k-menu--end" role="menu" aria-label="Account">' +
            (o.here === 'settings' ? '' : '<button class="k-menu__item" role="menuitem" data-go="settings.html">' + I('gear-six') + '<span class="k-menu__label">Settings</span></button><div class="k-menu__sep" role="separator"></div>') +
            '<div class="k-menu__section" aria-hidden="true">Theme</div>' + theme('dark', 'Dark') + theme('light', 'Light') +
            '<div class="k-menu__sep" role="separator"></div>' +
            '<button class="k-menu__item" role="menuitem" data-go="signin.html">' + I('sign-out') + '<span class="k-menu__label">Sign out</span></button>' +
          '</div></div>' +
      '</div></header>';
  }
  document.querySelectorAll('[data-page-head]').forEach(function (el) { el.outerHTML = head(JSON.parse(el.getAttribute('data-page-head') || '{}')); });

  /* ---- the account menu: opens from the pointer with Kiln's motion, from the keyboard instantly ---- */
  var anchor = document.querySelector('.s-home-head .k-menu-anchor');
  if (anchor) {
    var trig = anchor.querySelector('[data-menu-trigger]'), menu = anchor.querySelector('.k-menu');
    var items = function () { return [].slice.call(menu.querySelectorAll('.k-menu__item')); };
    var open = function (kbd) {
      menu.querySelectorAll('[data-shell-theme]').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-shell-theme') === root.dataset.theme)); });
      menu.style.setProperty('--k-origin', (menu.offsetWidth - 12) + 'px 0');
      menu.toggleAttribute('data-instant', !!kbd); menu.setAttribute('data-open', ''); trig.setAttribute('aria-expanded', 'true');
      if (kbd) items()[0].focus({ preventScroll: true });
    };
    var close = function (kbd, ret) {
      if (!menu.hasAttribute('data-open')) return;
      menu.toggleAttribute('data-instant', !!kbd); menu.removeAttribute('data-open'); trig.setAttribute('aria-expanded', 'false');
      if (ret) trig.focus();
    };
    trig.addEventListener('click', function (e) { if (menu.hasAttribute('data-open')) close(e.detail === 0); else open(e.detail === 0); });
    menu.addEventListener('click', function (e) {
      var it = e.target.closest('.k-menu__item'); if (!it) return;
      if (it.hasAttribute('data-shell-theme')) menu.querySelectorAll('[data-shell-theme]').forEach(function (b) { b.setAttribute('aria-checked', String(b === it)); });
      close(e.detail === 0, true);
    });
    anchor.addEventListener('keydown', function (e) {
      var l = items(), i = l.indexOf(document.activeElement);
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target === trig && !menu.hasAttribute('data-open')) { e.preventDefault(); open(true); return; }
      if (!menu.hasAttribute('data-open')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); l[(i + 1) % l.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); l[i <= 0 ? l.length - 1 : i - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true, true); }
      else if (e.key === 'Tab') close(true);
    });
    document.addEventListener('pointerdown', function (e) { if (!anchor.contains(e.target)) close(false); });
  }

  /* ---- Technical: the raw status behind each badge ---- */
  function techTips() {
    var tech = root.dataset.view === 'technical';
    document.querySelectorAll('.k-status[data-status]').forEach(function (b) { if (tech) b.setAttribute('data-tip', b.getAttribute('data-status')); else b.removeAttribute('data-tip'); });
  }
  document.addEventListener('shell:view', techTips);

  /* ---- toasts (Kiln Toast): newest at the bottom, at most three, paused while hovered ---- */
  function toast(text, kind) {
    var stack = document.querySelector('.k-toast-stack');
    if (!stack) { stack = document.createElement('div'); stack.className = 'k-toast-stack s-home-toasts'; stack.setAttribute('aria-live', 'polite'); document.body.appendChild(stack); }
    var t = document.createElement('div');
    t.className = 'k-toast'; t.setAttribute('role', 'status'); t.setAttribute('data-kind', kind || 'neutral'); t.setAttribute('data-enter', '');
    t.innerHTML = (kind === 'success' ? I('check-circle', 'k-toast__glyph') : '') + '<span class="k-toast__text"></span>';
    t.querySelector('.k-toast__text').textContent = text;
    stack.appendChild(t);
    while (stack.children.length > 3) stack.firstChild.remove();
    requestAnimationFrame(function () { requestAnimationFrame(function () { t.removeAttribute('data-enter'); }); });
    (function leave() {
      setTimeout(function () {
        if (t.matches(':hover, :focus-within')) return leave();
        t.setAttribute('data-exit', ''); setTimeout(function () { t.remove(); }, 180);
      }, 4000);
    })();
  }

  /* ---- Home's composer (Kiln HomeStart): ideas fill it, App/Website and depth toggle, ↵ or Start calls start(text, kind).
     onIdea(button) runs after an idea fills the composer ---- */
  function homeStart(start, onIdea) {
    var hs = document.querySelector('.k-hstart'); if (!hs) return;
    var c = hs.querySelector('.k-composer'), ta = c.querySelector('textarea'), send = c.querySelector('.k-send');
    var go = function () { var v = ta.value.trim(); if (v && !ta.readOnly) start(v, c.querySelector('[data-kind][aria-pressed="true"]').getAttribute('data-kind')); };
    ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
    hs.addEventListener('click', function (e) {
      var idea = e.target.closest('[data-idea]');
      if (idea) {
        ta.value = idea.getAttribute('data-idea'); ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
        c.querySelectorAll('[data-kind]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === idea.getAttribute('data-kind'))); });
        if (onIdea) onIdea(idea);
        return;
      }
      var seg = e.target.closest('.k-composer .k-seg__item');
      if (seg) { seg.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === seg)); }); return; }
      if (e.target.closest('.k-send')) go();
    });
    send.disabled = !ta.value.trim();
  }

  window.Page = { toast: toast, techTips: techTips, homeStart: homeStart };
})();
