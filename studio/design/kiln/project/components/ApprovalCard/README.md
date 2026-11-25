# ApprovalCard

A card in the thread that stops Studio until the person decides: approve the brief before it plans, the plan before it builds, or an irreversible change to real data. It is the only thing in the thread with a raised shadow, so it reads as waiting for you.

## Anatomy
- **Title** `heading` 15/22 in `ink`: the situation or the exact change, not a question.
- **Facts** `k-approval__meta` 13/18 `text-muted`: one line, the numbers that decide it ("88% covered · nothing blocking · version 2"). Never a paragraph; if a fact does not change the decision, it is not on the card.
- **Actions** 32px, 8px apart, wrapping in a narrow column: the primary (or danger) and a secondary that keeps things as they are.
- The card: `surface`, 1px `line-strong` edge, `shadow-raised`, `radius-xl`, 16px padding.
- **Body** `k-approval__body` (an app's brief, plan mode), between the facts and the actions, 12px apart, and folded away with the card: `k-approval__summary` 14/20 in `text` (what will be built, two plain sentences); `k-approval__decided`, a small heading `k-approval__h` ("Studio decided", 12/16 `text-muted`) over a `k-approval__list` of at most six lines (13/18 `text-secondary`, a 4px dot each: what Studio decided that the person may want to check, how people get in among them); `k-approval__ready`, the heading "Ready for the build" over a StepList (Data model, Workflows, Look, Demo data), its marks in line with the words above. A part still being made is a step to come (`next`, "Being designed"), never a live one: a live step in the thread reads as Studio at work. A card with a body has room for it when it is tall (`max-height` 2400px on its full layer).

## Variants
- **Brief:** Approve the brief (⌘↵) and Keep refining.
- **Plan:** Approve the plan and build (⌘↵) and Try another look.
- **Irreversible** (`data-kind="risk"`): the facts line opens with `k-approval__risk`, a `danger` octagon and "Can't be undone", then the count and the one consequence that matters ("412 numbers · text reminders stop"). The button is `k-btn--danger` with a specific verb. No key shortcut: a chord must never be one slip from deleting data.

## States
Set with `data-state`.
- **waiting:** as above.
- **approving:** the primary swaps to a check and "Approved" with `Kiln.swap` and holds for a beat.
- **done:** the card folds to one `k-answered` line ("Plan approved · 6 screens") that opens what was approved. Ground, edge and shadow fade out. A long line truncates with an ellipsis.
- Two **done** cards in a row read as one list, not as two turns: the second sits 4px under the first (`margin-top: -16px` against the thread's 20px between turns).
- Buttons take the Button states; the card adds none.

## Motion
- **Card arriving** (`k-approval--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- **Crossfade:** Approve to Approved is `Kiln.swap` (2px blur, `dur-base`).
- **Layout animation:** resolving folds the card (`grid-template-rows` 1fr 0fr to 0fr 1fr) over `dur-enter` while the two layers crossfade over `dur-base`; the hidden layer becomes `visibility: hidden`.
- Reduced motion: the card fades without rising; the fold becomes a fade.

## Simple vs Technical
The words and buttons are the same in both, as the brand book requires of approvals. Technical adds the key hint on the primary and one mono gate line in the machine's terms (`spec v3 · 4 tables · 27 columns · $0.84`). The danger variant never shows a key hint.

## Accessibility
- `role="group"` with `aria-labelledby` on the title. Move focus to the card only if the person is not typing.
- ⌘↵ (Ctrl+↵) approves the waiting card, except the danger variant. The first waiting card to listen takes it; a card drawn as a specimen beside others (the gallery) leaves it to them (`chord={false}` on the React component) and keeps its key hint.
- After approving, announce the line ("Plan approved") in an `aria-live="polite"` region.
- The danger variant has a glyph, the words "Can't be undone" and a named verb, so colour is never the only cue.

## Writing
- The primary keeps its name: "Approve the brief", then "Approved", then "Brief approved".
- Never "Confirm", "OK", "Yes" or "Are you sure?". The danger button is a verb and its object.
- Counts, coverage and versions are counters (`k-num`).

## Markup
```html
<div class="k-approval" data-state="waiting" data-kind="brief" role="group">
  <div class="k-approval__full"><div class="k-approval__in">
    <div class="k-approval__head"><h3 class="k-approval__title">The brief is ready to plan</h3><p class="k-approval__meta">88% covered · nothing blocking · version 2</p></div>
    <div class="k-approval__acts">…Approve the brief (primary, key hint)…Keep refining (secondary)…</div>
  </div></div>
  <div class="k-approval__done"><button class="k-answered k-approval__line">…check…<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version 2</span></span></span></button></div>
</div>
```
