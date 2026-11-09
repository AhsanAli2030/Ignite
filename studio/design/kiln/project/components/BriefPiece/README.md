# BriefPiece

A brief piece is one editable part of the brief, through its whole life: not discussed yet, asked, written, then changed in place.

## The life of a piece
1. **Raw:** a dashed `line-strong` box (`radius-lg`, 36px) with what is missing in `text-muted`: "Not discussed yet", or the question itself. The next action is a 24px icon button on the right (`chat-circle`, tooltip "Ask me about it"). No other words.
2. **Asking:** the edge goes to `line-control`, the text to `text-secondary`, and the icon button looks pressed (`surface-active`, `ink`).
3. **Writing:** the edge turns solid `ember`, the text goes to `text` and the button goes. The section's live dot says the rest; screen readers hear "Writing".
4. **Written:** the slot fades out (`dur-exit`), the content enters (`dur-base`, 4px rise) on an `ember-soft` tint that fades over `dur-highlight`.
5. **Rest:** plain content. Hover fills `surface-hover` and shows a pencil.

## Writing in place
A brief is a document, not a form. A written piece is text: click anywhere in it and the caret lands there. There is no editor, no Save and no Cancel. The runtime is `Kiln.write(doc, { things, make, leave })`.
- **Type:** prose at 400 in `text-secondary`; the people, pages and records it names in `ink` at 600 (Mention). Section headings 600 13/20 in `text`, notes under a sentence 13/20 in `text-secondary`, Technical rows in mono with the key quieter than the value, the Add row and the placeholder in `text-subtle`.
- **Hover** lays a quiet ground, `surface-hover`. **The sentence you write in** keeps that ground and comes up to `text`; while you write, the others don't react to the pointer. No pencil, no ring around the words.
- **↵** starts a new sentence below, splitting at the caret. **⌫** at the start joins a sentence to the one above, and an empty one goes. **↑ ↓** cross between sentences, keeping the caret's column. **Esc** leaves. **⌘Z** undoes typing, and also a join, a split or a removal until you type again. Paste keeps words only; each pasted line becomes a sentence.
- **@** names a person, page or record (see Mention). Words Studio knows are linked for you when you leave the sentence: their hairline fades in.
- **New:** an empty sentence shows its placeholder, "Write a detail, or @ to mention", in `text-subtle`. An emptied sentence goes when you leave it. The name and the one line hold one line each (`data-single`): ↵ moves on, and an emptied name comes back.
- **Leaving a changed sentence** hands it to Studio. Your own words get no tint and no flourish: what Studio did is the feedback. Words it linked come in hot and cool to ink, what it changed on the map fires and cools, anything it can't settle becomes a LintNote under it, and Cinder nods only when one of those happened. The `ember-soft` tint is kept for sentences Studio writes.
- **Add a detail:** a quiet row (`k-briefadd`, `text-subtle`) under a section, shown on hover or while you write there, adds a sentence at its end.

## Motion
- **Crossfade** of the slot's edge and text colour over `dur-base`; the icon button fades out over `dur-exit`.
- **Press feedback** at 0.985.
- The tint is an overlay whose opacity alone changes, so nothing reflows. Only the piece being made animates.
- Reduced motion: no rise; the fades and the tint stay.

## Simple vs Technical
The same, except a rule shows its kind in mono after the words (not editable).

## Accessibility
A written piece is a `textbox` (`contenteditable`, `aria-multiline`) labelled by its section. While @ is open the textbox has `aria-expanded`, `aria-controls` and `aria-activedescendant` on the menu's options. The icon button has an `aria-label`. Announce what Studio writes once, in a polite live region outside the editable text.

## Writing
The raw slot says "Not discussed yet" or the question. Nothing else. Written words are the person's own; Studio never rewrites them without asking.

## Variants

- A sentence with `aria-readonly="true"` (contenteditable stays "false") reads as text: no hover or focus ground, the default cursor.

## Markup
```html
<div class="k-briefpiece" data-state="raw" data-ask="next" data-label="Rule">
  <div class="k-briefpiece__raw"><span class="k-briefpiece__what">Not discussed yet</span>
    <button type="button" class="k-iconbtn k-iconbtn--xs k-briefpiece__ask" aria-label="Ask me about it" data-tip="Ask me about it"><svg class="k-i">…</svg></button>
    <span class="k-briefpiece__writing k-sr">Writing</span></div>
</div>
<div class="k-briefpiece" data-state="written" data-label="Rule">
  <p class="k-briefpiece__text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Rules" data-placeholder="Write a detail, or @ to mention">
    <span class="k-mention" contenteditable="false" data-ref="role:patient">Patients</span> get a reminder the day before</p>
</div>
<div data-brief-lines>…pieces…</div><button type="button" class="k-briefadd"><svg class="k-i k-i--sm">…</svg><span>Add a detail</span></button>
<!-- data-state: raw | firing | written | editing; data-ask: next | now -->
```
