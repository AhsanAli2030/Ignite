# SpecDoc

SpecDoc is the reading view for one generated markdown file in Technical view: a comfortable column of prose, tables, code spans and diagrams, with a version picker and a Compare toggle in its header.

## Anatomy
- **Header** (`topbar-height`, 44px): the file icon, the path in mono (folders in `text-muted`, the file in `text`; it truncates in the middle like CodeBlock's and carries the full path in `data-tip` while clipped), a version picker (small secondary button) and a Compare icon button (`git-diff`, tooltip "Compare with version 1").
- **Reading column:** `max-width: 68ch`, centred, 15/23 in `text`, with `text-wrap: pretty`. The file title in `display` (32/38), section headings in `title` (20/26), sub-sections in `heading` (15/22 at 600), all in `ink`.
- **Code spans:** mono 12/18 on `surface-sunken` with a `line` ring and `radius-xs`; they never wrap.
- **Tables** sit in a `radius-lg` frame with a `line` ring: a `surface-sunken` header row, 13/18 cells, hairlines between rows. Below 440px they scroll sideways inside their frame; the page never widens.
- **Diagram figure:** a frame on `surface-sunken` with a 32px bar (icon, title, and an icon button that shows the source as a bare CodeBlock). The state diagram is an SVG drawn with tokens only: nodes on `surface` with a `line-strong` edge and `ink` labels, edges in `text-subtle`, transition names in mono `text-muted`. It keeps its natural size (labels stay 12px) and scrolls sideways in a narrow panel instead of shrinking.
- **Narrow** (the panel under 560px): the body padding drops from 32px to 20px, by container query.

## States
- **Version picker:** the list is `surface-raised` with `shadow-overlay` and `radius-xl`; items are `radius-md` (12 minus the 4px inset): a check on the one you are viewing, "Version 3", the time on the right in `text-muted`, and what changed in a few words under it.
- **Compare** (`aria-pressed`): the icon button takes `surface-active` and `ink`; a note bar appears under the header with the totals, `+3` in `success` and `−1` in `danger`, "since version 1". Added text goes on `success-soft`, removed text on `danger-soft` and struck through, and an added table row gets a `+` in `success`. Added and removed text carry a hidden "Added:" word. Picking version 1 turns Compare off and makes it `aria-disabled`, with the tooltip "Nothing earlier to compare with".
- **Empty:** before the plan is approved there is no spec. The frame holds Cinder (portrait, idle, scale 2) over "No spec yet" in `text-muted`. Nothing else.
- **Focus, hover, pressed:** as Button and IconButton. Menu items hover to `surface-hover` and press to `surface-active`.

## Motion
- **The version list** opens origin-aware from the top right: opacity and `scale(.97)` to 1 over `dur-base` with `ease-out`; it leaves faster (`dur-exit`).
- **Compare** fades the note bar in (`dur-base`); the highlights appear at once.
- Switching between the diagram and its source never animates. Reduced motion: the list only fades.

## Simple vs Technical
Technical only. In Simple the person reads the plan in words; "Show technical details" opens this document.

## Accessibility
The picker is a button with `aria-haspopup="listbox"` and `aria-expanded`; items are `role="option"` with `aria-selected`; Up and Down move, Enter picks, Esc closes and returns focus. Compare is a toggle with `aria-pressed` and an `aria-label`; the note bar is `role="status"`. The diagram has `role="img"` and a sentence as its label. Cinder is decorative; "No spec yet" is the text.

## Writing
Version rows: "Version 2", a time, and what changed in a few words ("Added the 24 hour rule"), never "v2" or a hash. The empty state is three words.

## Variants

- `k-specdoc--flush`: no corners, for a document that fills a pane edge to edge.
- `k-specdoc--pane`: for a document in a pane of its own height. The body scrolls; a table fits the column (its cells wrap; one too wide even so scrolls in its own frame).
- `k-specdoc__pick--head`: its list opens under the whole head from the head's right edge, wherever its button sits (a narrow pane would otherwise cut it). The head must be positioned: `k-specdoc__head` is, and `k-code--flush`'s head is.
- `k-specdoc__menu--scroll`: a long list scrolls inside itself (up to 420px). `k-specdoc__menu--wide`: 304px wide and up to 560px tall, for file names (`data-trunc` on `k-specdoc__opt-t` cuts a name before the note beside it).
- `aria-disabled="true"` on `k-specdoc__opt`: listed but not there to open; no hover ground, `text-disabled`, a not-allowed cursor.
- `data-instant` on `k-specdoc__menu`: opened or closed from the keyboard, with no motion.


## Markup
```html
<div class="k-specdoc">
  <header class="k-specdoc__head">…path, version picker, compare…</header>
  <div class="k-specdoc__note" role="status">…</div>
  <div class="k-specdoc__body"><article class="k-specdoc__doc">
    <h1 class="k-specdoc__h1">Appointments</h1>
    <p class="k-specdoc__p">…<code class="k-specdoc__c">starts_at</code>…</p>
    <figure class="k-specdoc__fig"><div class="k-specdoc__figbar">…</div><div class="k-specdoc__canvas"><svg class="k-specdoc__diagram">…</svg></div></figure>
  </article></div>
</div>
<div class="k-specdoc"><div class="k-specdoc__empty"><span class="k-cinder" data-cinder="portrait" data-scale="2" data-mood="idle"></span><span>No spec yet</span></div></div>
```
Add `data-compare` to `.k-specdoc` to show `ins.k-specdoc__add`, `del.k-specdoc__rm` and `tr.k-specdoc__add-row`.
