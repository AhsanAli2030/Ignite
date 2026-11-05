# Button

A button starts an action, and its label says exactly what happens: a verb first, in sentence case ("Approve the brief", "Keep refining", "Delete app"), never "OK", "Submit" or "Yes".

## Variants
- **Primary**: one per view. Off-white in dark, ink in light. Continue, Approve the brief.
- **Secondary**: the alternative beside a primary (Keep refining, Undo).
- **Ghost**: low-stakes actions in toolbars and footers (Skip, Open the app).
- **Danger**: only for the confirming step of something irreversible (Delete app), never the first button someone meets.

## Sizes
`k-btn--sm` 28px in rows and conversation cards, default 32px, `k-btn--lg` 40px for Home's start and phone dialogs.

## States
- **Hover** shifts the fill one step (colour only, `dur-hover`), on fine pointers only.
- **Pressed** scales to 0.97 over `dur-press` with `ease-out` (press feedback).
- **Focus** is the 2px `focus` ring at a 2px offset.
- **Disabled** goes to `surface-active` and `text-disabled` and says why in a tooltip of a few words ("Answer the question first"). Use `aria-disabled="true"`, not `disabled`, so the tooltip can open.
- **Loading** (something the person started): the label keeps its width and blurs out, and a spinner in the text colour takes its place. Studio's own work never shows on a button; it shows as heat where the work is.
- **Swap** (Approve the brief to Brief approved, Save changes to Saved): `Kiln.swap(button, html)` crossfades the label with a 2px blur over `dur-base`, so it reads as one thing changing.

## Keys
A trailing `k-kbds--hint` shows the shortcut (⌘↵ approves). Hints hide in the Simple view; the keys still work.

## Accessibility
A real `<button>`. Busy buttons carry `aria-busy="true"`; the spinner is decorative.

## Writing
Verb first, two or three words, no full stop. The same action keeps its name through the flow.

## Markup
```html
<button class="k-btn k-btn--primary"><span class="k-btn__label">Continue</span></button>
<button class="k-btn k-btn--secondary" aria-busy="true"><span class="k-btn__label">Save changes</span><span class="k-spinner"></span></button>
<button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Answer the question first"><span class="k-btn__label">Continue</span></button>
```
