# Panes

The workspace's panes (the conversation, and inside the panel things like the brief and the map) can be widened, narrowed and folded. Two parts do it: the **Splitter**, the edge between two panes, and the **PaneRail**, what a folded pane becomes.

## Anatomy
- **Splitter** `k-split`: `k-split--gap` fills the 8px canvas gutter between two surfaces; `k-split--line` is the 1px `line` hairline inside one surface. The grip reaches 4px past each side. A 2px line shows on it: `line-control` on hover (after 120ms, so passing over stays quiet), `text-muted` while dragging, `focus` when focused from the keyboard.
- **PaneRail** `k-rail`: 40px wide, the pane's 16px icon in a 32px box at the top (8px from the edge), the whole rail one button. On the canvas it has `radius-lg`; inside a surface (`k-rail--in`) it is square. `k-rail__foot` at the bottom is a seat for Cinder. A `k-live` dot on the icon means Studio is writing in the pane out of sight; it goes when the pane opens.

## Behaviour
- Drag a splitter to resize. One pane has the width, the other takes the rest; a pane never goes under its minimum (conversation 320, brief 280, map 320).
- Drag past half a pane's minimum and it folds into its rail; drag back out and it opens at its minimum. Folded during a drag, it opens later at the width it had before.
- Double-click a splitter: both panes back to their default widths.
- A rail opens its pane on click. Of two panes that share a splitter only one can fold; folding one opens the other.
- Too narrow for both minimums, the split folds one pane by itself (the map first) and opens it again when there is room. Opening it while there is still no room folds the other one.
- Widths and folds are remembered: the conversation's across every screen, the others per screen.
- The edge answers the press at once (it lights), moves nothing for 10px, then follows the pointer 1:1 keeping the grab offset. Past a pane's minimum it rubber-bands: the pane is cropped, never laid out narrower, so its words do not wrap. A pane that letting go would fold dims (`data-fold-ready`, .55).
- Letting go springs (`Kiln.motion`, critically damped): back to the minimum carrying the hand's speed, or, past half the minimum or on a flick whose projected end passes it, to the rail while the pane clears (`data-folding`, `dur-base`) and the rail fades in. A pane carries `data-pane`. Every spring is taken over from the width drawn: a press, a tap or a new target during one goes on from there, with its speed. A press during a fold brings the pane back up under the hand.
- Keys, the menu's keyboard route and Enter on the rail do not animate. A pane that opens from its rail or the menu springs open and fades in over 200ms with a 2px blur.
- Reduced motion: the hand still moves the edge but it clamps at the minimum (no band); a fold fades the pane out over `dur-base` (`data-folding`) and then changes, the other pane taking the room while it is invisible; an opening pane changes and then fades in with no blur. Nothing springs, nothing slides.
- Cinder leaves a pane that folds. With the conversation folded, its home is the rail's foot.
- Phones have no splitters or rails: the conversation and the panel are tabs.

## Keyboard
A splitter is a focusable `separator` (the window-splitter pattern): ← → move it 16px (⇧ 64px), ↵ folds or opens its pane. The Layout menu in the top bar lists the panes that can fold as checkable items, then Swap sides (⌘\) and Reset layout.

## Writing
No labels on rails: the icon and its tooltip name the pane (Conversation, Brief, Map). The menu uses the same names.

## Variants

- On phones (760px and under) a split's edge (`k-split`) and the rail of a folded pane (`k-rail`) inside `[data-split]` are not drawn: the panes are two tabs there.

## Markup
```html
<div class="k-split k-split--gap" role="separator" aria-orientation="vertical" aria-label="Resize the conversation" tabindex="0"></div>
<button class="k-rail" aria-label="Conversation"><span class="k-rail__icon" data-tip="Conversation"><svg class="k-i" aria-hidden="true"><use href="#ph-chat-circle"/></svg></span><span class="k-rail__foot"></span></button>
<button class="k-rail k-rail--in" aria-label="Map"><span class="k-rail__icon" data-tip="Map"><svg class="k-i" aria-hidden="true"><use href="#ph-flow-arrow"/></svg><span class="k-live" aria-hidden="true"></span></span></button>
```
