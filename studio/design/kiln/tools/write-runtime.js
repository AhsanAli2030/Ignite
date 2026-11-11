  /* ---------------- Kiln.write: the brief, written in place (BriefPiece text, Mention, MentionMenu, the Add row) ---------------- No editor and no Save: each sentence is text
     you click into. ↵ starts a new sentence (splitting at the caret), ⌫ at the start joins it to the one above, ↑ ↓ cross between
     sentences, Esc leaves, @ names a person, page or record. Leaving a changed sentence links the words Studio knows, then calls o.leave.
     Kiln.write(doc, o) → { link, render, plain }; Kiln.write.render(text) and Kiln.write.plain(text) need no mount.
       o.things   [{ ref, name, kind: 'person'|'page'|'record', icon, tech, words: [lower-case words that name it] }]
                  pages link by their exact name, and only when no person or record shares it
       o.make(lines)  markup for a new, empty sentence piece in a section's list (the screen's: its id, its label)
       o.leave(piece, was, linked)  a changed sentence was left (was: its markup before, '' when new; linked: the mentions Studio just made)
       o.removed(lines)     a sentence emptied and went; lines is the section's list
       o.name(text)         the name as it is typed
       o.picked(ref)        a mention was just placed
     Sentences: .k-briefpiece > .k-briefpiece__text[contenteditable]; data-single on the name and the one line (↵ moves on, no breaks).
     A section's list carries data-brief-lines; a .k-briefadd button right after it adds a sentence at its end.
     In text, '[[shown words|ref]]' is a mention (render). A ref starting 'new:' is something the app doesn't have yet. */
  var kWrite = (function () {
    var KIND = { person: 'People', page: 'Pages', record: 'Records' };
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function mention(ref, html) { return '<span class="k-mention' + (ref.indexOf('new:') === 0 ? ' k-mention--new' : '') + '" contenteditable="false" data-ref="' + esc(ref) + '">' + html + '</span>'; }
    function render(s) { return esc(s).replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, function (_, t, r) { return mention(r, t); }); }
    function plain(s) { return String(s).replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1'); }
    function node(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
    function settle(els) { els.forEach(function (m) { m.classList.add('is-hot'); }); requestAnimationFrame(function () { requestAnimationFrame(function () { els.forEach(function (m) { m.classList.remove('is-hot'); }); }); }); }   // named or linked just now: it comes in hot and cools to ink

    function mount(doc, o) {
      var things = o.things, sel = getSelection(), menu = null, mq = null, lastX = null;
      doc.setAttribute('data-brief-doc', '');
      var $$ = function (s, el) { return [].slice.call((el || doc).querySelectorAll(s)); };
      function texts() { return $$('.k-briefpiece__text[contenteditable]'); }
      function pieceOf(p) { return p.closest('.k-briefpiece'); }
      function single(p) { return p.hasAttribute('data-single'); }
      function sig(p) { return p.innerHTML.replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+is-lit\b/g, '').replace(/\s+/g, ' ').trim(); }   // the host lights a mention (is-lit) as the pointer or focus names it: that is not the person's change
      function empty(p) { return !p.textContent.replace(/\u00a0/g, ' ').trim() && !p.querySelector('.k-mention'); }
      function put(r) { sel.removeAllRanges(); sel.addRange(r); }
      function caret(p, end) { p.focus({ preventScroll: true }); var r = document.createRange(); r.selectNodeContents(p); r.collapse(!end); put(r); p.scrollIntoView({ block: 'nearest' }); }
      function here() { return sel.rangeCount ? sel.getRangeAt(0) : null; }
      function before(p, r) { var b = document.createRange(); b.selectNodeContents(p); b.setEnd(r.startContainer, r.startOffset); return b; }
      function atStart(p) { var r = here(); if (!r || !r.collapsed) return false; var b = before(p, r); return !b.toString().replace(/​/g, '').length && !b.cloneContents().querySelector('.k-mention'); }
      function lineHeight(p) { return parseFloat(getComputedStyle(p).lineHeight) || 20; }
      function caretRect() { var r = here(); if (!r) return null; var q = r.getClientRects(); return q.length ? q[q.length - 1] : null; }
      function atEdgeLine(p, top) {   // is the caret on the sentence's first (top) or last line?
        var c = caretRect(); if (!c) return true;
        var b = p.getBoundingClientRect(), lh = lineHeight(p);
        return top ? c.top - b.top < lh : b.bottom - c.bottom < lh;
      }
      function tidy(p) {   // what typing leaves behind: a lone <br>, no-break spaces between words
        if (empty(p)) { if (p.innerHTML) p.innerHTML = ''; return; }
        var w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), n; while ((n = w.nextNode())) if (n.data.indexOf('\u00a0') >= 0) n.data = n.data.replace(/\u00a0/g, ' ');
        $$('br', p).forEach(function (b) { b.remove(); });
      }

      /* ---- new, split, joined, removed. ⌘Z undoes these until you type again; typing has the browser's own undo ---- */
      var undo = [], typedAt = 0;
      function remember(op) { op.at = Date.now(); undo.push(op); if (undo.length > 50) undo.shift(); }
      function back() {
        var op = undo[undo.length - 1]; if (!op || op.at < typedAt) return false;
        undo.pop();
        if (op.kind === 'split') {   // the new sentence goes back onto the end of the first
          var at = document.createRange(); at.selectNodeContents(op.p); at.collapse(false);
          if (op.lead) op.p.appendChild(document.createTextNode(op.lead));   // the space the split took
          while (op.np.firstChild) op.p.appendChild(op.np.firstChild);
          pieceOf(op.np).remove(); op.p.focus({ preventScroll: true }); put(at);
        } else if (op.kind === 'join') {   // the sentence comes back, with its own id, notes and Technical row
          var moved = [].slice.call(op.q.childNodes, op.count + (op.space ? 1 : 0));
          if (op.space) op.q.childNodes[op.count].remove();
          moved.forEach(function (n) { op.p.appendChild(n); });
          pieceOf(op.q).after(op.piece); caret(op.p, false);
        } else if (op.kind === 'remove') {
          if (op.next && op.next.parentNode === op.lines) op.lines.insertBefore(op.piece, op.next); else op.lines.appendChild(op.piece);
          caret(op.piece.querySelector('.k-briefpiece__text'), true);
        }
        return true;
      }
      function add(after, lines) {   // a new empty sentence after a piece (or at the end of a section's list)
        var piece = node(o.make(lines || after.parentNode)), p = piece.querySelector('.k-briefpiece__text');
        if (after) after.after(piece); else lines.appendChild(piece);
        p._was = ''; return p;
      }
      function split(p) {
        var r = here(); if (!r) return; r.deleteContents();
        var tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(p, p.childNodes.length);
        var frag = tail.extractContents(), np = add(pieceOf(p));
        np.appendChild(frag);
        var f = np.firstChild, lead = ''; if (f && f.nodeType === 3) { lead = f.data.match(/^[\s\u00a0]*/)[0]; f.data = f.data.slice(lead.length); }
        tidy(np); if (empty(p)) p.innerHTML = '';
        remember({ kind: 'split', p: p, np: np, lead: lead });
        caret(np, false);
      }
      function remove(p, keep) { var piece = pieceOf(p), lines = piece.parentNode; if (keep) remember({ kind: 'remove', piece: piece, lines: lines, next: piece.nextElementSibling }); piece.remove(); if (o.removed) o.removed(lines); }
      function join(p) {   // ⌫ at the start: into the sentence above, in the same section; an empty one just goes
        var piece = pieceOf(p), prev = piece.previousElementSibling, q = prev && prev.querySelector('.k-briefpiece__text[contenteditable]');
        if (!q) {
          if (!empty(p)) return false;
          var all = texts(), i = all.indexOf(p), up = all[i - 1];
          if (!up || single(up)) return false;
          remove(p, true); caret(up, true); return true;
        }
        if (q._was == null) q._was = sig(q);
        tidy(q);
        var count = q.childNodes.length, space = !empty(p) && !empty(q) && !/\s$/.test(q.textContent) && !/^\s/.test(p.textContent);
        if (space) q.appendChild(document.createTextNode(' '));
        var at = document.createRange(); at.selectNodeContents(q); at.collapse(false);
        while (p.firstChild) q.appendChild(p.firstChild);
        p._was = null; piece.remove();
        remember({ kind: 'join', q: q, p: p, piece: piece, count: count, space: space });
        q.focus({ preventScroll: true }); put(at); return true;
      }
      function moveTo(p, x, top) {   // ↑ ↓ across sentences, keeping the caret's column
        p.scrollIntoView({ block: 'nearest' }); p.focus({ preventScroll: true });
        var b = p.getBoundingClientRect(), lh = lineHeight(p), y = top ? b.top + 4 + lh / 2 : b.bottom - 4 - lh / 2;
        var r = null, cp = document.caretPositionFromPoint && document.caretPositionFromPoint(x, y);
        if (cp) { r = document.createRange(); r.setStart(cp.offsetNode, cp.offset); } else if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
        if (r && p.contains(r.startContainer)) put(r); else caret(p, !top);
      }

      /* ---- Studio reads a sentence it knows the words of: people, records and the pages no one else shares a name with ---- */
      var WORDS = null;
      function words() {
        if (WORDS) return WORDS;
        var taken = {}; things.forEach(function (t) { if (t.kind !== 'page') (t.words || []).forEach(function (w) { taken[w] = 1; }); });
        WORDS = [];
        things.forEach(function (t) {
          if (t.kind === 'page') { if (!taken[t.name.toLowerCase()] && !taken[t.name.toLowerCase().replace(/s$/, '')]) WORDS.push({ w: t.name, t: t, re: new RegExp('(^|[^\\p{L}])(' + escRe(t.name) + ')(?![\\p{L}])', 'u') }); }
          else (t.words || []).forEach(function (w) { WORDS.push({ w: w, t: t, re: new RegExp('(^|[^\\p{L}])(' + escRe(w) + ')(?![\\p{L}])', 'iu') }); });
        });
        WORDS.sort(function (a, b) { return b.w.length - a.w.length; });
        return WORDS;
      }
      function link(p) {
        if (pieceOf(p).classList.contains('k-briefpiece--name')) return [];
        var w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode.closest('.k-mention') ? 2 : 1; } }), list = [], made = [];
        while (w.nextNode()) list.push(w.currentNode);
        list.forEach(function (n) {
          while (n && n.data) {
            var best = null;
            words().forEach(function (x) { var m = x.re.exec(n.data); if (m) { var i = m.index + m[1].length; if (!best || i < best.i) best = { i: i, len: m[2].length, t: x.t }; } });
            if (!best) break;
            var mid = n.splitText(best.i), rest = mid.splitText(best.len), el = node(mention(best.t.ref, esc(mid.data)));
            mid.replaceWith(el); made.push(el); n = rest;
          }
        });
        settle(made); return made;
      }

      /* ---- @: the menu at the caret ---- */
      function find(q) {
        var l = q.toLowerCase().replace(/\u00a0/g, ' ').trim();
        var hits = things.filter(function (t) {
          if (!l) return true;
          var n = t.name.toLowerCase();
          return n.indexOf(l) === 0 || n.indexOf(' ' + l) >= 0 || (t.words || []).some(function (w) { return w.indexOf(l) === 0; }) || (l.length > 1 && t.tech && t.tech.toLowerCase().indexOf(l) >= 0);
        });
        var order = ['person', 'page', 'record'];
        hits.sort(function (a, b) { return order.indexOf(a.kind) - order.indexOf(b.kind); });
        var items = hits.map(function (t) { return { t: t }; });
        if (l.length > 1 && !hits.length) items.push({ add: q.replace(/\u00a0/g, ' ').trim() });   // nothing by that name: it can be new
        return { items: items, hits: hits.length };
      }
      function trigger(p) {
        var r = here(); if (!r || !r.collapsed) return close();
        var n = r.startContainer, off = r.startOffset;
        if (n.nodeType !== 3 || !p.contains(n) || n.parentNode.closest('.k-mention')) return close();
        var m = n.data.slice(0, off).match(/(^|[\s\u00a0(“"'‘])@([^@\s\u00a0]{0,24}(?:[\s\u00a0][^@\s\u00a0]{1,24}){0,2})$/);
        if (!m) return close();
        var q = m[2], f = find(q);
        if (!f.hits && /[\s\u00a0]/.test(q)) return close();   // a space and nothing matches: they are just writing
        open(p, n, off - q.length - 1, off, q, f.items);
      }
      function open(p, n, start, end, q, items) {
        var keep = mq && mq.p === p && mq.q === q ? mq.i : 0;
        mq = { p: p, node: n, start: start, end: end, q: q, items: items, i: Math.min(keep, items.length - 1) };
        if (!menu) {
          menu = node('<div class="k-mentionmenu" id="k-mentionmenu" role="listbox" aria-label="Mention"></div>');
          document.body.appendChild(menu);
          menu.addEventListener('mousedown', function (e) { e.preventDefault(); });   // the sentence keeps the caret
          menu.addEventListener('click', function (e) { var it = e.target.closest('[data-i]'); if (it && mq) pick(+it.dataset.i); });
          menu.addEventListener('pointermove', function (e) { var it = e.target.closest('[data-i]'); if (it && mq && +it.dataset.i !== mq.i) { mq.i = +it.dataset.i; mark(); } });
        }
        var tech = document.documentElement.dataset.view === 'technical', last = null, html = '';
        items.forEach(function (it, i) {
          var kind = it.add ? 'add' : it.t.kind;
          if (kind !== last) { html += kind === 'add' ? (last ? '<div class="k-menu__sep" role="separator"></div>' : '') : '<div class="k-menu__section" role="presentation">' + KIND[kind] + '</div>'; last = kind; }
          html += '<div class="k-menu__item" role="option" id="k-mm-' + i + '" data-i="' + i + '">' + icon(it.add ? 'plus' : it.t.icon) +
            '<span class="k-menu__label">' + (it.add ? 'Add “' + esc(it.add) + '”' : esc(it.t.name)) + '</span>' +
            (!it.add && tech && it.t.tech ? '<span class="k-menu__end k-mentionmenu__tech">' + esc(it.t.tech) + '</span>' : '') + '</div>';
        });
        menu.innerHTML = html; menu.setAttribute('data-open', ''); mark(); place();
        p.setAttribute('aria-expanded', 'true'); p.setAttribute('aria-controls', 'k-mentionmenu');
      }
      function mark() {
        $$('[data-i]', menu).forEach(function (el) { el.setAttribute('aria-selected', String(+el.dataset.i === mq.i)); });
        var a = menu.querySelector('[aria-selected="true"]'); if (a) { a.scrollIntoView({ block: 'nearest' }); mq.p.setAttribute('aria-activedescendant', a.id); }
      }
      function place() {
        var r = document.createRange(); r.setStart(mq.node, mq.start); r.setEnd(mq.node, Math.min(mq.start + 1, mq.node.length));
        var c = r.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight, room = innerHeight - 48;
        menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, c.left - 10)) + 'px';
        menu.style.top = (c.bottom + 6 + h < room || c.top - 6 - h < 8 ? c.bottom + 6 : c.top - 6 - h) + 'px';
      }
      function close() {
        if (!mq) return;
        mq.p.removeAttribute('aria-expanded'); mq.p.removeAttribute('aria-activedescendant'); mq.p.removeAttribute('aria-controls');
        mq = null; if (menu) menu.removeAttribute('data-open');
      }
      function pick(i) {
        var it = mq.items[i], p = mq.p; if (!it) return;
        var r = document.createRange(); r.setStart(mq.node, mq.start); r.setEnd(mq.node, mq.end); r.deleteContents();
        var lead = before(p, r).toString(), first = !lead.trim() || /[.!?:]\s*$/.test(lead);
        var ref = it.add ? 'new:' + it.add : it.t.ref, words = it.add ? it.add : it.t.kind === 'page' || first ? it.t.name : it.t.name.toLowerCase();
        if (first && it.add) words = words.charAt(0).toUpperCase() + words.slice(1);
        var m = node(mention(ref, esc(words))), sp = document.createTextNode('\u00a0');
        r.insertNode(sp); r.insertNode(m);
        var c = document.createRange(); c.setStart(sp, 1); c.collapse(true); put(c);
        close(); settle([m]);
        if (o.picked) o.picked(ref);
      }

      /* ---- events ---- */
      doc.addEventListener('focusin', function (e) {
        var p = e.target.closest && e.target.closest('.k-briefpiece__text'); if (!p) return;
        if (p._was == null) { p._was = sig(p); p._html = p.innerHTML; }
      });
      doc.addEventListener('focusout', function (e) {
        var p = e.target.closest && e.target.closest('.k-briefpiece__text'); if (!p) return;
        close();
        setTimeout(function () {   // once focus has landed
          if (!p.isConnected || document.activeElement === p || p._was == null) return;
          var was = p._was; p._was = null;
          if (empty(p)) {
            if (single(p)) { p.innerHTML = p._html; if (o.name && pieceOf(p).classList.contains('k-briefpiece--name')) o.name(p.textContent.trim()); return; }   // a name can't be empty: it goes back
            remove(p); return;
          }
          tidy(p);
          if (sig(p) === was) return;
          var made = link(p);
          if (o.leave) o.leave(pieceOf(p), was, made);
        }, 0);
      });
      doc.addEventListener('input', function (e) {
        var p = e.target.closest && e.target.closest('.k-briefpiece__text'); if (!p) return;
        if (empty(p) && p.innerHTML) { p.innerHTML = ''; caret(p, false); }   // so the placeholder can show
        typedAt = Date.now();
        if (o.name && pieceOf(p).classList.contains('k-briefpiece--name')) o.name(p.textContent.trim());
        trigger(p);
      });
      document.addEventListener('selectionchange', function () { if (mq && document.activeElement === mq.p) trigger(mq.p); });
      doc.addEventListener('keydown', function (e) {
        var p = e.target.closest && e.target.closest('.k-briefpiece__text'); if (!p) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') lastX = null;
        if (mq) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mq.i = (mq.i + (e.key === 'ArrowDown' ? 1 : -1) + mq.items.length) % mq.items.length; mark(); return; }
          if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing && !e.shiftKey) { e.preventDefault(); pick(mq.i); return; }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
        }
        if (e.isComposing) return;
        if ((e.metaKey || e.ctrlKey) && /^[biu]$/i.test(e.key)) { e.preventDefault(); return; }   // words only: no bold, italics or underline
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && back()) { e.preventDefault(); return; }
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          if (!single(p)) { split(p); return; }
          var all = texts(), nx = all[all.indexOf(p) + 1];
          if (nx && single(nx)) caret(nx, true); else p.blur();
          return;
        }
        if (e.key === 'Backspace' && atStart(p)) { if (join(p)) e.preventDefault(); return; }
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.metaKey && atEdgeLine(p, e.key === 'ArrowUp')) {
          var list = texts(), to = list[list.indexOf(p) + (e.key === 'ArrowUp' ? -1 : 1)];
          if (!to) return;
          e.preventDefault(); var cr = caretRect(); if (lastX == null) lastX = cr ? cr.left : p.getBoundingClientRect().left;
          moveTo(to, lastX, e.key === 'ArrowDown'); return;
        }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); p.blur(); }
      });
      doc.addEventListener('paste', function (e) {   // words only; each line pasted becomes its own sentence
        var p = e.target.closest && e.target.closest('.k-briefpiece__text'); if (!p) return;
        e.preventDefault();
        var t = (e.clipboardData.getData('text/plain') || '').replace(/\r/g, '');
        var lines = single(p) ? [t.replace(/\s+/g, ' ').trim()] : t.split(/\n+/).map(function (s, i) { s = s.replace(/[ \t\u00a0]+/g, ' '); return i ? s.trim() : s.replace(/\s+$/, ''); }).filter(function (s) { return s.trim(); });
        if (!lines.length) return;
        typedAt = Date.now(); document.execCommand('insertText', false, lines[0]);
        var cur = p, made = [];
        lines.slice(1).forEach(function (l) { var np = add(pieceOf(cur)); np.textContent = l; made.push(np); cur = np; });
        made.slice(0, -1).forEach(function (np) { np._was = null; var l = link(np); if (o.leave) o.leave(pieceOf(np), '', l); });   // the ones in between are read now
        if (made.length) caret(cur, true);
      });
      doc.addEventListener('drop', function (e) { if (e.target.closest && e.target.closest('.k-briefpiece__text')) e.preventDefault(); });
      doc.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('.k-briefadd'); if (!b) return;
        var lines = b.previousElementSibling, pieces = $$(':scope > .k-briefpiece', lines), last = pieces[pieces.length - 1];
        var lp = last && last.querySelector('.k-briefpiece__text');
        caret(lp && empty(lp) ? lp : add(last || null, lines), true);
      });
      doc.addEventListener('mousedown', function (e) {   // a click on a mention puts the caret beside it, not in it
        var m = e.target.closest && e.target.closest('.k-briefpiece__text .k-mention'); if (!m) return;
        e.preventDefault();
        var p = m.closest('.k-briefpiece__text'), r = document.createRange(), b = m.getBoundingClientRect();
        if (e.clientX > b.left + b.width / 2) r.setStartAfter(m); else r.setStartBefore(m);
        r.collapse(true); p.focus({ preventScroll: true }); put(r);
      });

      return { link: link, render: render, plain: plain, things: things };
    }
    mount.render = render; mount.plain = plain;
    return mount;
  })();
