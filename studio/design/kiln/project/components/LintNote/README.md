# LintNote

A lint note is one sentence under the section it concerns: blocking when the plan can't be made from the brief as it is, advisory when something is probably missing.

## Variants
- **Blocking:** a `warning-octagon` in `danger` and the sentence in `text` on `danger-soft` (`radius-lg`, 36px), with "Ask me about it" (small secondary) on the right. Screen readers hear "Blocks planning:" first.
- **Advisory:** a `warning` in `warning` and the sentence in `text-muted`, no ground, with a 24px `chat-circle` icon button (tooltip "Ask me about it").
- The action asks the person in the conversation. Afterwards it reads "Asked" with a check, is `aria-disabled` and its tooltip says "Asked in the conversation". The note stays until the brief changes.

## The pairing with Approve the brief
Any blocking note switches "Approve the brief" off. The button uses `aria-disabled="true"` and the tooltip "Fix what blocks planning first". When the last blocking note goes, the button wakes up. Advisory notes never disable anything.

## Motion
A new note enters with a 4px rise over `dur-enter`. A resolved note fades over `dur-exit`. The section's flag glyph appears and goes with no animation.

## Simple vs Technical
The same sentence in both.

## Accessibility
`role="note"`. Blocking notes start with a hidden "Blocks planning:", advisory with "Advice:". The icon button has an `aria-label`.

## Writing
One sentence, in the business's words, without a full stop: "The app doesn't keep visits". No blame, no "Error". Details go to the conversation, not the note.

## Markup
```html
<div class="k-lintnote k-lintnote--blocking" role="note">
  <svg class="k-i">…</svg>
  <div class="k-lintnote__text"><span class="k-sr">Blocks planning: </span>The app doesn't keep visits</div>
  <button type="button" class="k-btn k-btn--secondary k-btn--sm k-lintnote__act"><span class="k-btn__label">Ask me about it</span></button>
</div>
```
