# BriefPiece

A brief piece is one editable part of the brief, through its whole life: not discussed yet, asked, written, then changed in place.

## The life of a piece
1. **Raw:** a dashed `line-strong` box (`radius-lg`, 36px) with what is missing in `text-muted`: "Not discussed yet", or the question itself. The next action is a 24px icon button on the right (`chat-circle`, tooltip "Ask me about it"). No other words.
2. **Asking:** the edge goes to `line-control`, the text to `text-secondary`, and the icon button looks pressed (`surface-active`, `ink`).
3. **Writing:** the edge turns solid `ember`, the text goes to `text` and the button goes. The section's live dot says the rest; screen readers hear "Writing".
4. **Written:** the slot fades out (`dur-exit`), the content enters (`dur-base`, 4px rise) on an `ember-soft` tint that fades over `dur-highlight`.
5. **Rest:** plain content. Hover fills `surface-hover` and shows a pencil.

## Editing in place
Click a piece (or focus it and press Enter): it becomes an input (one line) or a textarea (a sentence) with Save and Cancel. ↵ saves, Esc cancels, ⇧↵ adds a line. In Technical the keys show inside the buttons; Simple hides them.
- **Saving:** Save shows its spinner; the field goes read-only.
- **Saved:** the new value lands with the same tint.
- **Unchanged:** Save just closes the editor.
- **Empty:** the field turns `danger` with one line: "Write something, or press Esc to undo". Nothing is lost.
- Focus returns to the piece after Save or Cancel.

## Motion
- **Crossfade** of the slot's edge and text colour over `dur-base`; the icon button fades out over `dur-exit`.
- **Press feedback** at 0.985.
- The tint is an overlay whose opacity alone changes, so nothing reflows. Only the piece being made animates.
- Reduced motion: no rise; the fades and the tint stay.

## Simple vs Technical
The same, except a rule shows its kind in mono after the text and the editor shows key hints.

## Accessibility
The written piece is a `<button>` named "Edit rule: …". The icon button has an `aria-label`. Errors use `aria-invalid`. Announce a landed piece once with `aria-live="polite"` on the section.

## Writing
The raw slot says "Not discussed yet" or the question. Nothing else. Saved words are the person's own.

## Markup
```html
<div class="k-briefpiece" data-state="raw" data-ask="next" data-label="Rule">
  <div class="k-briefpiece__raw"><span class="k-briefpiece__what">Not discussed yet</span>
    <button type="button" class="k-iconbtn k-iconbtn--xs k-briefpiece__ask" aria-label="Ask me about it" data-tip="Ask me about it"><svg class="k-i">…</svg></button>
    <span class="k-briefpiece__writing k-sr">Writing</span></div>
</div>
<div class="k-briefpiece" data-state="written" data-edit="textarea" data-label="Rule">
  <button type="button" class="k-briefpiece__body"><span class="k-sr">Edit rule: </span><span class="k-briefpiece__text">Patients get a reminder the day before</span><svg class="k-i k-i--sm k-briefpiece__hint">…</svg></button>
</div>
<!-- data-state: raw | firing | written | editing; data-ask: next | now -->
```
