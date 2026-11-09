# Dialog

A dialog stops the person to confirm something that matters, and nothing else: restoring an earlier version, deleting a project. It is not a place for forms, settings or news. If the action is small and reversible, do it and offer Undo in a toast.

## Variants
- **Confirm:** the title asks the question ("Restore to before this change?"), one or two short sentences say what changes and what stays, then Cancel and the primary, right-aligned. The primary is a verb for the action ("Restore").
- **Type to confirm:** for deleting an app. One line says what is lost, with real numbers ("Deletes 312 patients, 1,204 appointments and every version."). The field's label asks for the slug in mono; a `k-input--mono` takes it. The `k-btn--danger` button stays `aria-disabled` with the tooltip "Type the name first" until the text matches exactly, then enables with no animation.
- **Phone sheet (`k-dialog--sheet`):** below 640px the dialog is a sheet at the bottom: `radius-2xl` top corners, full width, 16px padding plus the safe area, `control-lg` buttons stacked full width.

## Anatomy
- **Backdrop:** `backdrop`, `layer-dialog`. A click closes the dialog.
- **Panel:** `surface-raised`, `radius-xl`, `shadow-overlay`, 440px (the window minus 32px at most), 24px padding. Title, 8px, body, 16px, field, 24px, actions 8px apart.
- **Title** 20/26 `ink`; it wraps rather than truncates. **Body** 14/20 `text-secondary`. Machine names in `code` (mono, `surface-sunken`).

## States
- **Primary** is `k-btn--primary`; a destructive confirm is `k-btn--danger`. The opener ("Delete project…") is an ordinary menu row: never red first.
- **Locked confirm:** `aria-disabled="true"`, `surface-active`, `text-disabled`; the tooltip says what unlocks it.
- **Focus:** the primary for a reversible confirm (Enter confirms), the input for type-to-confirm. Rings are the 2px `focus`.

## Motion
- **Enter:** the backdrop fades in over `dur-base`; the panel fades and scales from .96 to 1 over `dur-base` with `ease-out`. Opened with the pointer it grows from the point that was pressed: the app sets `--k-px` and `--k-py` (viewport pixels) on the panel and its `transform-origin` is that point on the centred panel; without them, from its centre. It stays centred (a 4% scale from a far point is a drift of a few pixels toward what opened it, not a slide). Opened or closed from the keyboard (`data-instant` on `.k-dialog`) it shows no motion.
- **Exit:** the same, faster (`dur-hover`).
- **Sheet:** slides up over `dur-base` with `ease-drawer`, down over `dur-hover`: a dialog is in within 200ms and out faster.
- **Reduced motion:** the scale and the slide go; the fades stay.

## Simple vs Technical
The same in both: confirmations never change.

## Accessibility
- `role="alertdialog"`, `aria-modal="true"`, a label matching the title, the body as `aria-describedby`.
- **Focus trap:** Tab and Shift Tab cycle inside; the page behind is inert. Esc closes. Enter in the field confirms once it matches.
- **Focus return:** closing returns focus to the opener, confirmed or not.
- A locked button stays focusable (`aria-disabled`) so its reason is read.

## Writing
- The title is the question and names the thing ("Delete Harbour Clinics?"). Never "Are you sure?".
- Body: one or two short sentences, real numbers, what is lost and what stays. No exclamation marks.
- Buttons: "Cancel", then a verb for the action ("Restore", "Delete project").

## Markup
```html
<div class="k-dialog" data-open>
  <div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-label="Delete Harbour Clinics">
    <h2 class="k-dialog__title">Delete Harbour Clinics?</h2>
    <p class="k-dialog__body">Deletes 312 patients, 1,204 appointments and every version.</p>
    <label class="k-field k-dialog__field"><span class="k-field__label">Type <code>harbour-clinics</code> to confirm</span><input class="k-input k-input--mono"></label>
    <div class="k-dialog__actions">
      <button class="k-btn k-btn--secondary"><span class="k-btn__label">Cancel</span></button>
      <button class="k-btn k-btn--danger" aria-disabled="true" data-tip="Type the name first"><span class="k-btn__label">Delete project</span></button>
    </div>
  </div>
</div>
<!-- phone: class="k-dialog k-dialog--sheet", and k-btn--lg on the buttons -->
```
