# Question

A question asks one thing about the person's business and offers two to five answers they can tap, with typing always available in the composer below.

## Anatomy
- **Meta line:** the part of the brief it fills and a count ("Rules · 6 of about 10"), 12/16 at 500 in `text-muted`.
- **The question:** 20/26 at 500 in `ink`, about the business, never the stack ("Who will use it?", not "Which auth provider?").
- **Answers:** a title and one line that says what the answer will change ("I'll add it to their next invoice."). Long answers wrap; nothing truncates. The last is usually "Decide for me".
- **Skip for now:** a small ghost button, only when the question is optional.

## States
- **Hover:** `surface-hover` with a `line-strong` edge (`dur-hover`).
- **Pressed:** scales to 0.985 (press feedback); wide targets need a smaller press.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Answered:** the choice takes a 1.5px `ink` edge and a check; the others step back to 45% opacity while Studio writes it into the brief.
- **Collapsed:** the question leaves (fade and 4px rise, `dur-exit`) and a `k-answered` line takes its place: the question on one line in `text-muted` (truncated, full text in the tooltip) and the answer below. Click it to change the answer.

## Variants
- `k-answered--full` on the `k-answered` line: the question is shown whole, up to two lines, and cut after the second (not after one). For a question that has no short form of its own.

## Motion
Choosing never animates: keys and clicks land at once. The next question's answers enter staggered 35ms apart (`dur-enter`, `ease-out`).

## Simple vs Technical
The number keys hide in Simple; the keys still work.

## Accessibility
Answers are buttons with `aria-pressed`. 1–9 pick an answer while focus is not in a text field.

## Writing
One question, one sentence, ending in a question mark. Answer titles are a few words; the line under each says what Studio will do, in the first person.

## Markup
```html
<button class="k-option" aria-pressed="false"><span class="k-kbd k-kbd--hint">1</span><span><span class="k-option__title">Charge a no-show fee</span><span class="k-option__desc">I'll add it to their next invoice.</span></span><svg class="k-i k-option__tick" aria-hidden="true"><use href="#ph-check"/></svg></button>
```
