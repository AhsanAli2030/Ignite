# Kbd

A key hint shows the key that does something, as a small keycap in the mono face.

## Anatomy
One key per cap; a combination is a `k-kbds` group with 2px between caps (⌘ K). Symbols for modifiers (⌘ ⇧ ⌥ ↵), words for named keys (Esc, Tab). 18px tall, `radius-xs`, 11/16 mono at 500 in `text-muted` on `surface`, with a `line-strong` edge and a heavier bottom edge.

## Variants
Inside a button or tooltip the cap takes the label's colour at reduced opacity and a `currentColor` edge, so it never competes with the label.

## Simple vs Technical
Mark hints `k-kbd--hint` or `k-kbds--hint`: they hide in the Simple view, and the keys still work.

## The keys
1–9 answer a question, ↵ sends and ⇧↵ adds a line, Esc stops Studio while the composer is focused, ⌘↵ approves, ⌘K opens the command menu.

## Writing
Show a hint only where the key is not obvious and the moment calls for it ("1–4 to answer" while a question waits). Never "↵ to send".

## Markup
```html
<span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span>
```
