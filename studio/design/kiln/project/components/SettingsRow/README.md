# SettingsRow

A settings row is one setting on an admin page: its name on the left, with a short hint only when the name does not say enough, and its control on the right, in a group with the settings that belong with it.

## Layout
- **Page:** the title (`title`), then a 188px section nav on the left (`k-snav`) and the groups on the right, 48px apart. The nav is sticky. Under 640px of page width the nav becomes a scrolling row above the groups, and each row's control drops under its text.
- **Group** (`k-sgroup`): a `heading` title, an optional one-line `body-sm` description in `text-muted`, then a `surface` card with a `line` edge and `radius-xl`. Groups are `space-8` apart. Rows are divided by hairlines.
- **Row** (`k-srow`, at least 56px, 16px side padding): the label (`label`, `ink`) on the left, the control on the right. A hint (`body-sm`, `text-muted`) appears only when it changes the decision ("Sets who is billed", "More wait in a queue"); a number's unit, a status badge or the control itself say the rest.
- **Section nav item** (`k-snav__item`, 32px, `radius-sm`): `text-secondary` at rest; hover `surface-hover` and `text`; the current section `surface-active` and `ink`. Pressed scales to 0.97. Focus is the 2px ring at a 2px offset.

## Controls
- **Switch** (batch 1): on or off. Applies at once.
- **Select** (`k-srow__select`): a real `<select>` styled as a `k-input`, with a `caret-up-down` icon. Applies at once. A choice of a few numbers (builds at once, 1 to 4) is a segmented control instead.
- **Text field** (`k-input`, mono for machine values such as an image tag, 264px and never wider than its row): applies on Save.
- **Number with a unit** (`k-srow__num`): an 88px right-aligned `k-input` with tabular figures and no spinner arrows, then the unit in `text-muted` ("USD", "minutes"; nothing when the label already names it, as with Turns). Applies on Save. A value that is empty or not above zero turns the field's edge `danger`, shows "Enter a number above zero." under the label, and keeps Save disabled.
- **Secret** (`k-srow__secret`): the value masked in a `surface-sunken` mono field with only its first and last characters showing; Copy copies without showing (its icon swaps to a check for 1.4 seconds, tooltip "Copied"); Show (`aria-pressed`) reveals it on purpose and hides it again after 12 seconds. A present key needs no badge: the masked value shows it is there. A missing key shows `Missing` in `danger` beside the label, one hint ("Builds wait until a key is added"), an empty field and `Add key`, which waits for text.

## Applying changes
- **At once:** switches, selects and segmented choices save as they change. Studio confirms with a toast; the specimen shows a quiet `Saved` with a check beside the control, fading in over `dur-enter` and out over `dur-exit`.
- **On Save:** text and number fields wait. The group's footer has Save, disabled (`aria-disabled`, tooltip "Nothing to save yet") until something changes. Then Discard appears to its left, so Save never moves (fade and a 4px slide over `dur-enter`; out over `dur-exit`). Save crossfades with a 2px blur to `Saved` with a check, then back to `Save changes` after 1.8 seconds. If a field is invalid, the tooltip says "Fix the highlighted field first".
- Each group with fields has its own footer, so saving Limits never touches the Builder image.

## Running previews
The project's name, and on the right its status with the time (`Running · 42m`, `Idle · 12m`) and Stop. Stop shows a spinner, then the badge crossfades to `Stopped` and Stop turns off, with the tooltip "Opening the project starts it again". The button keeps its name, so the row never says Stopped twice. Stopping loses nothing, so it asks no confirmation.

## Motion
- **Press feedback** on nav items and buttons; switch and segment motion from batch 1.
- **Crossfade with a 2px blur:** Save to Saved, a secret's mask to its value, a status to Stopped.
- **Inline confirmation** fades; nothing slides except Discard's 4px.
- Reduced motion: Discard keeps its fade and loses the slide; presses do not scale.

## Simple vs Technical
Technical adds each setting's key in mono after its label (`limits.costUsd`, `STUDIO_CLAUDE_AUTH`, `ANTHROPIC_API_KEY`), the command that rebuilds the image, and each preview's ports. The settings themselves are the same in both.

## Accessibility
- Every control has a label: the row's `<label>` for text, number and select, `aria-label` for a switch, a segmented group and icon buttons. A hint is linked with `aria-describedby`.
- A switch is `role="switch"` with `aria-checked`. The saved confirmation is `role="status"`.
- Disabled Save and Stop use `aria-disabled` so their tooltips can open and say why. Discard is `inert` while hidden.
- Settings are for admins: anyone else sees an empty state that says so, and the backend refuses the requests anyway.

## Writing
- Labels name the setting ("Turns", "Cost", "Builds at once"); a verb only where the setting is an action ("Check the look after each build").
- A hint is a fragment of at most six words, no full stop. A group description is one short sentence.
- Units are real and sit beside the number. Buttons: Save changes, Saved, Discard, Add key, Stop.
- Never "Click here to", never "Are you sure?".

## Markup
```html
<section class="k-sgroup" data-form>
  <header class="k-sgroup__head"><h2 class="k-sgroup__title">Limits per build</h2><p class="k-sgroup__desc">At a limit, a build stops and keeps its work.</p></header>
  <div class="k-sgroup__card">
    <div class="k-srow">
      <div class="k-srow__text"><label class="k-srow__label" for="cost">Cost<span class="k-srow__key">limits.costUsd</span></label></div>
      <div class="k-srow__control"><span class="k-srow__num"><input class="k-input" id="cost" type="number" min="1" value="12"><span class="k-srow__unit">USD</span></span></div>
    </div>
    <footer class="k-sgroup__foot">
      <button class="k-btn k-btn--ghost k-sgroup__discard" inert><span class="k-btn__label">Discard</span></button>
      <button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Nothing to save yet"><span class="k-btn__label">Save changes</span></button>
    </footer>
  </div>
</section>
```
