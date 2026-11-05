# HomeStart

HomeStart is the leading block of Home: one line, the large composer and three starter ideas, so a person can start something at once; the project list sits beneath it, and on a first visit the block stands alone with Cinder.

## Anatomy
Left-aligned in one 800px column, centred on the page, with `space-16` (64px) above the line:
1. **The line** (`hero`, 44/48 at 500, `ink`, `-0.025em`): "Describe the app or site you want". It names the page's one job. No greeting, no name, no "how it works", no stat cards. `text-wrap: balance` so a narrow screen breaks it evenly.
2. **The composer** (`k-composer k-composer--lg`, from batch 1), `space-6` below the line. Its placeholder asks for the two things Studio needs: "Who is it for, and what should it do?". Its bar carries App or Website and Quick, Standard or Thorough as small segmented controls (defaults App and Standard; the depth's question counts are tooltips), then Start, disabled until there is text, with ↵ in its tooltip.
3. **Three starter ideas** (`k-hstart__idea`), one row, `space-3` below the composer, aligned with its edge. Each is a 28px chip: a 14px icon and two words (`label` 13/18, `text-secondary`, a `line` edge, `radius-lg`). No label above them and no helper line: the chips say what they are. Choosing one fills the composer with a full sentence, puts the caret at the end, switches App or Website to match and enables Start. It does not send.
4. **The list** (ProjectList), `space-12` (48px) below the ideas.

## The first visit
No projects yet: the same block without the list, with Cinder above the line. Cinder is the portrait at scale 3, `idle`, left-aligned with the line and `space-5` above it, and `data-cinder-listen=".k-composer"`, so it looks up while the person types and settles 1.2 seconds after. Cinder replaces any welcome or explanation: there is no copy beside it. It appears only here on Home; with projects, Home has no Cinder (a building row already shows its own heat).

## States
- **Idea:** rest `text-secondary` with a `text-muted` icon; hover `surface-hover` and `text`, over `dur-hover`; pressed scales to 0.97 (`dur-press`, `ease-out`); focus is the 2px `focus` ring at a 2px offset.
- **Composer:** batch 1's states. Its edge darkens to `line-control` while focused; it is focused most of the time, so there is no blue ring.
- **Start:** disabled (`surface-active`, `text-disabled`) while the text is empty.
- **Narrow:** the line wraps, the composer fills the width, the chips wrap to a second row, and ProjectList's rows drop to its narrow layouts.

## Motion
Nothing animates on first paint. Chip hover is a colour fade; pressing a chip or Start is press feedback (0.97 and 0.94). Filling the composer is instant. Cinder's motion is its own (see Cinder).

## Simple vs Technical
Identical.

## Accessibility
- The line is the page's `h1`. The composer's textarea is labelled "Describe what to build"; App or Website and the depth are `role="group"` toggle button sets with `aria-pressed`.
- The ideas are buttons in a `role="group"` named "Starter ideas"; their icons are `aria-hidden`. ↵ in the composer starts; ⇧↵ adds a line.
- Cinder is decorative (`aria-hidden`).
- Focus lands in the composer when Home opens, so a person can type at once.

## Writing
- The line is plain and specific: what to describe, nothing else. Sentence case, no full stop.
- Chips are two words naming a real, small thing, different from each other: one app, one app for a phone, one site. The sentence they put in the composer says who it is for and what it does.
- The Start button is named for the action: Start.

## Markup
```html
<div class="k-hstart k-hstart--first">
  <span class="k-cinder k-hstart__cinder" data-cinder="portrait" data-scale="3" data-mood="idle" data-cinder-listen=".k-composer"></span>
  <h1 class="k-hstart__hero">Describe the app or site you want</h1>
  <div class="k-composer k-composer--lg">…</div>
  <div class="k-hstart__ideas" role="group" aria-label="Starter ideas">
    <button class="k-hstart__idea" data-kind="app" data-idea="A booking tool for six physiotherapy clinics…"><svg class="k-i k-i--sm">…</svg>Clinic bookings</button>
  </div>
</div>
```
