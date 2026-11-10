# CodeBlock

A code block shows one generated file or snippet in Technical view: its path, a Copy icon button, line numbers, a quiet syntax palette, and two special states, streaming while Studio writes and a diff against an earlier version.

## Anatomy
- **Header** (36px): a file-type icon, the path in mono (`code-sm`), and a Copy icon button (`k-iconbtn`, tooltip "Copy"). The icon and the extension say the language, so there is no language chip.
- **Path:** folders in `text-muted`, the file name in `text`. It truncates in the middle: the folders give way first, from the left (`…/workflows/appointment-reminders.workflow.json`), and only then the file name, at its end. While clipped it carries the full path in `data-tip`.
- **Body** on `surface-sunken` inside a `radius-lg` frame with a `line` ring. Code is mono 13/20; line numbers are 12px in `text-subtle`, in a sticky column so they stay put while you scroll sideways, and drawn by CSS so they are never copied.
- **Long lines scroll sideways** (`white-space: pre`, thin scrollbar). A line is never wrapped.
- **Palette**, tokens only: `ink` for `true`, `false`, `null`; `text-secondary` for keys; `success` for strings; `warning` for numbers; `text-muted` for punctuation; `ember-text` only for references Studio fills in (`"$row.patient.user"`).

## States
- **Copy:** rest, hover, pressed and focus follow IconButton. **Copied:** the icon crossfades with a 2px blur to a check and back after 1.6s; the tooltip says "Copied".
- **Streaming** (`data-streaming`): an ember dot and "Writing" in `ember-text` sit before Copy, and Copy is `aria-disabled` with the tooltip "Ready when the file is written". Each new line rises 4px and fades in over `dur-enter` while an `ember-soft` tint cools over `dur-highlight`; an ember caret breathes at the end of the last line. When Studio finishes, the caret and the status go.
- **Diff** (`k-code--diff`): two number columns (old, new), a sign column, added lines on `success-soft` with `+` in `success`, removed lines on `danger-soft` with `−` in `danger`, unchanged lines in `text-muted`. The sign and a hidden "added:" or "removed:" word carry it too. The header shows the totals (`+4 −4`), with the words in the tooltip.
- **Focus** on the scrolling body: the ring sits inside its edge (`outline-offset: -2px`).

## Motion
Streaming lines: **stagger** (about `dur-stream` × 2 apart), rise 4px, then **cool**. The caret breathes only while Studio writes. Copy: **crossfade** with a 2px blur. Reduced motion: lines fade without rising and the caret stays solid.

## Simple vs Technical
Technical only. In Simple, the same file is a sentence or a card, and "Show technical details" opens this block.

## Accessibility
The body is a focusable `role="region"` labelled with the file name, so the sideways scroll works from the keyboard. Copy has an `aria-label`. Line numbers and diff signs come from CSS. A streaming block is not a live region; "Writing" is plain text.

## Writing
Header paths are real paths. Streaming says "Writing". No captions, no language chip.

## Variants

- `k-code--flush`: no corners, for a file that fills a pane edge to edge (`k-code--bare` also drops the ring).
- `k-code--flush`: also fills a pane: the head is positioned (a SpecDoc pick, `k-specdoc__pick--head`, hangs from it) and the body flexes and scrolls inside it.


## Markup
```html
<figure class="k-code">
  <div class="k-code__head">
    <svg class="k-i"><use href="#ph-brackets-curly"/></svg>
    <span class="k-code__path" data-full="specs/harbour-clinics/workflows/appointment-reminders.workflow.json">
      <span class="k-code__dir" data-clip>specs/harbour-clinics/workflows/&lrm;</span><span class="k-code__file" data-clip>appointment-reminders.workflow.json</span>
    </span>
    <button class="k-iconbtn k-code__copy" aria-label="Copy" data-tip="Copy"><svg class="k-i"><use href="#ph-copy"/></svg></button>
  </div>
  <div class="k-code__scroll" tabindex="0" role="region" aria-label="appointment-reminders.workflow.json">
    <pre class="k-code__pre"><code class="k-code__code">
      <span class="k-code__line"><span class="k-code__ln" data-n="1"></span><span class="k-code__txt"><span class="k-code__pun">{</span></span></span>
    </code></pre>
  </div>
</figure>
```
The `&lrm;` after the last slash keeps it on the right while the folders truncate from the left. For a diff add `k-code--diff`, a second `k-code__ln`, a `k-code__sign data-s="+"` and `k-code__line--add`, `--rm` or `--ctx`.
