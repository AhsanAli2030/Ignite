# Segmented

A segmented control switches between a few views of the same thing: the project's views (Brief · Plan · Build · App), Simple and Technical, the stage's tabs, the preview's device.

## States
- **Selected** sits on `surface-raised` with a `line-strong` edge and `shadow-control`, on a `surface-sunken` track. Items are `radius-sm` inside a `radius-md` track (8 minus the 2px inset).
- **Hover** lifts an unselected label to `text`.
- **Live:** a view where Studio is working carries an ember `k-live` dot before its label, and loses it the moment the work ends.
- **Locked:** `aria-disabled="true"` plus a tooltip saying what unlocks it ("Approve the plan first"). Never hide a view because it is locked.

## Variants
Default (24px items), `k-seg--sm` (20px) for tabs inside a panel, and icon-only items, which carry `aria-label` and `data-tip`.

## Motion
People switch views dozens of times a day, so the new view appears at once; the control answers the press, and only the control moves. The selected item's raised surface is one element, the pill (`.k-seg__thumb`, added by `Kiln.seg`, which React's `Seg` renders itself): it slides to the item that becomes selected on `transform` alone over `dur-press`, `ease-out`, taking the new item's width as it goes (a scale from the old width), and an interrupted slide goes on from where the pill is drawn. From the keyboard (arrow keys) the pill is simply there. Under reduced motion it fades onto the next item. A group without a pill draws the selection on the item itself, as before. The hover colour fades (`dur-hover`); pressing an item scales it to 0.97.

## Accessibility
`role="group"` with an `aria-label`; items are buttons with `aria-pressed`. Tab reaches the group; arrow keys move between items.

## Writing
One or two words per item. Two to five items; more than that is a menu.

## Markup
```html
<div class="k-seg" role="group" aria-label="Detail"><button class="k-seg__item" aria-pressed="true">Simple</button><button class="k-seg__item">Technical</button></div>
```
