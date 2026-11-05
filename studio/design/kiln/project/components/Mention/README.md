# Mention

A mention is a person, page or record named in the brief's own words. The words stay prose; the things the app is made of stand out by weight, `ink` at 600 against prose at 400 in `text-secondary`, and the map shows exactly what they name. Colour comes only when Studio acts on them. People write naturally: Studio links the words it knows when they leave a sentence. **@** is the way to name something on purpose, or something new.

## Anatomy
- **Mention** `k-mention`: the words as written ("physios", "Today"), `ink` at 600, no underline. Hover tints it `surface-active` (2px either side, nothing moves). It is one unit (`contenteditable="false"`): ⌫ removes it whole, a click puts the caret beside it. It never breaks across lines.
- **New** `k-mention--new`: a dashed underline in `line-control`, like everything undecided. Studio notes it under the sentence ("“Receptionist” isn’t in the app yet") and can ask about it.
- **MentionMenu** `k-mentionmenu`: 272px, `surface-raised`, `shadow-overlay`, `radius-xl`, opened under the caret. Menu rows (`k-menu__item`) in sections People, Pages, Records, each with its icon (`user`, the page's own icon, `table`). Technical adds the key in mono on the right (`role · physio`, `/my-day`, `Appointment`). When nothing matches, one row: plus, Add “…”.

## Behaviour
- Typing **@** at the start of a word opens the menu at the caret; what follows filters it (up to three words, so "front desk" works). ↑ ↓ move, ↵ or Tab places the mention, Esc closes and keeps the text. A space with nothing matching closes it: you were just writing.
- Placed mid-sentence, people and records are lower case ("the physio"); at the start of a sentence, and for pages, they keep their capitals. A space follows.
- Hovering a mention lights every place the brief names the same thing, and what it is on the map: a role's lane and screens, a page's screen, the screens that show a record. Hovering a screen on the map lights the mentions of it.
- Placed with @, or linked by Studio when you leave a sentence, a mention comes in hot (`ember-text`) and cools to `ink` over `dur-cool`: the heat language, on the words Studio just understood. Nothing else in a mention ever takes colour.

## Motion
The menu has none: it is typed, and it must keep up (Raycast-fast). A new link cools from `ember-text` to `ink` over `dur-cool` (`ease-cool`); hover tints change over `dur-hover`. Reduced motion: it is ink at once.

## Simple vs Technical
The same words. Technical shows each thing's key in the menu.

## Accessibility
The sentence is the combobox: `aria-expanded`, `aria-controls` the listbox, `aria-activedescendant` the active option. Options are `role="option"` with `aria-selected`. A mention reads as its words.

## Writing
Names come from the app: the role, page or record as the plan calls it. "Add “…”" is the only row with words of its own.

## Markup
```html
<p class="k-briefpiece__text" contenteditable="true" role="textbox">A <span class="k-mention" contenteditable="false" data-ref="role:physio">physio</span> is never booked twice at once.</p>
<span class="k-mention k-mention--new" contenteditable="false" data-ref="new:Receptionist">Receptionist</span>
<div class="k-mentionmenu" role="listbox" data-open>
  <div class="k-menu__section" role="presentation">People</div>
  <div class="k-menu__item" role="option" aria-selected="true"><svg class="k-i">…</svg><span class="k-menu__label">Physio</span><span class="k-menu__end k-mentionmenu__tech">role · physio</span></div>
</div>
```
In text, the runtime writes and reads mentions as `[[shown words|ref]]`: `Kiln.write.render()` and `Kiln.write.plain()`.
