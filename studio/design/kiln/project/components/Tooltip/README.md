# Tooltip

A tooltip names an icon-only control, shows its shortcut, or says why something is off, in a few words, after the pointer rests on it.

## Content
The control's name ("Swap sides"), its shortcut (`data-tip-kbd`), or the reason it is off ("Approve the plan first"). Never instructions, and never anything someone needs to act on.

## Motion
- **Origin-aware:** opacity and a scale from 0.97, `dur-tip` with `ease-out`, growing from the side nearest its trigger.
- The first tooltip waits 500ms. While one is open, or just after, neighbours open at once with no animation, so moving along a toolbar feels instant. The one being left disappears at once.
- A scroll that moves the trigger (the page, or anything the trigger is in) takes the tooltip away, open or still waiting. A scroll somewhere else does not: the conversation following what Studio writes leaves a tooltip on the plan alone.
- Reduced motion keeps the fade and drops the scale.

## Look
`tooltip` fill, `on-tooltip` text, `radius-sm`, 12/16 at 500, `shadow-overlay`, at most 240px wide. Above the trigger, or below when there is no room.

## Accessibility
Add `data-tip` to any element and Kiln's runtime handles it: keyboard focus shows it, Esc hides it, and it is linked with `aria-describedby`. Touch shows nothing, so nothing essential lives only in a tooltip.

## Writing
Two to five words, sentence case, no full stop.

## Markup
```html
<button class="k-iconbtn" aria-label="Command menu" data-tip="Command menu" data-tip-kbd="⌘K">…</button>
```
- **Truncated text:** add `data-trunc` to anything that may be cut off with an ellipsis, on one line or by a line clamp. While it is actually cut (wider or taller than its box), hovering or focusing it shows the full text as a tooltip; when it fits, nothing appears.
