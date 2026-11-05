# Kiln v3: brief for building one batch of components

You are building a batch of components for **Kiln**, the design system of **Studio**. In Studio a person describes an app or website. Studio interviews them, plans it and builds it in front of them, and they keep changing it by talking. Your work goes into a claude.ai design-system artifact as static HTML specimens plus CSS. Later, the real React app ports these specimens exactly. Your specimens are the reference, so every pixel, state and motion matters. The person asked for "each element made with deep care" and for no AI-slop look.

All paths below are relative to `S=/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/09b685bb-008a-440a-b337-40d8bfd0c5a1/scratchpad`. Use absolute paths.

## Read first, in this order
1. `$S/kiln3/project/README.md`: the brand book. It is the law: principles, the four views, Simple and Technical, voice, colour, type, shape, motion, states, errors.
2. `$S/kiln3/project/tokens.json`: every token. Use only these as CSS variables (`var(--surface)`, `var(--radius-xl)`, `var(--dur-enter)`, `var(--ease-out)`, `var(--font-sans)`, `var(--font-mono)` …). Do not invent tokens. If you need one, put the request in your report.
3. `$S/kiln3/project/components/bundle.css`: batch 1 (Button, IconButton, Segmented, Kbd, Tooltip, TextField, Switch, Checkbox, Composer, Question). This is the quality bar and the house style: how states are written, forced-state classes, motion, reduced motion. Reuse these components inside yours (for example `k-btn`, `k-iconbtn`, `k-seg`, `k-kbd`, `k-live`, `k-spinner`, `k-chip`). Never restyle them.
4. `$S/kiln3/gen_batch1.py`: how batch 1's previews and READMEs were generated. Copy its pattern, including the `spec()` wrapper.
5. `$S/kiln/studio-proto.html`: the approved, clickable workspace prototype. Its look and motion were approved. Reuse its real behaviour and copy (the brief, the stage, steps, approval cards, toasts, ⌘K, swap sides).
6. The real product, read only what your batch needs:
   - the design doc: `/home/festerduck/dev/chi/CodeCraftStarter-studio/docs/superpowers/specs/2026-11-05-studio-redesign-design.md`
   - the data shapes: `/home/festerduck/dev/chi/CodeCraftStarter-studio/studio/web/src/lib/mock/studio/schemas.ts` and `fixtures.ts`
   - today's screens: `/home/festerduck/dev/chi/CodeCraftStarter-studio/studio/web/src/components/studio/`. They show what exists, not how it should look.

## What you write (and nothing else)
- For each component assigned to you: `$S/kiln3/project/components/<Name>/preview.html` and `$S/kiln3/project/components/<Name>/README.md`.
- All of your CSS goes in ONE file: `$S/kiln3/parts/<batch>.css`.
- Optionally a generator script: `$S/kiln3/gen_<batch>.py`.
- Do NOT edit `bundle.css`, `bundle.js`, `tokens.json`, `README.md`, or any other component folder. Other agents are working in parallel on the other batches.

## CSS rules
- Prefix every class with `k-<your component slug>`, BEM-ish: `.k-step`, `.k-step__icon`, `.k-step--live`. Prefix keyframes the same way: `@keyframes k-step-...`. No generic utility classes. No bare element selectors outside your own class scope.
- Values come only from tokens. Spacing sits on the 4px grid. Radii come from the radius tokens, and a nested radius is the outer one minus the inset.
- Write every state: rest, hover (inside `@media (hover: hover) and (pointer: fine)`, plus a forced `.is-hover`), pressed (`:active` plus `.is-active`), focus (`:focus-visible` plus `.is-focus`, the 2px `--focus` ring at a 2px offset), disabled (prefer `aria-disabled="true"` plus a `data-tip` saying why), loading, live, empty and error, wherever each applies.
- Motion rules (README, Motion):
  - Animate only `transform`, `opacity`, `filter` (2px blur max) and colours.
  - Name the transitioned properties; never `transition: all`. Never `ease-in`.
  - UI motion stays under 300ms. Exits are faster than entrances.
  - Nothing animates on first paint except the piece being made.
  - Frequent actions (switching, keys) never animate.
  - Use transitions, not keyframes, for anything that can be interrupted. WAAPI is fine in preview scripts.
- Add a `@media (prefers-reduced-motion: reduce)` block: movement goes, fades stay.
- Simple and Technical: `[data-view="simple"]` or `[data-view="technical"]` on any ancestor. Show the Simple and Technical versions side by side in your specimen where they differ.
- Themes: `[data-theme="dark"]` is the default and `[data-theme="light"]` is the second. The stage tokens (`--stage*`) are dark in both themes. Check that your colours read in both.

## Icons
Phosphor Light only, through the sprite that the runtime injects: `<svg class="k-i" aria-hidden="true"><use href="#ph-NAME"/></svg>` (`k-i--sm` 14px, `k-i--lg` 24px). Available names are in `$S/kiln3/ICONS.txt`. Use only those. If you need another, check it exists at `$S/shot/node_modules/@phosphor-icons/core/assets/light/<name>-light.svg` and list it in your report. Never emoji. Never sparkles, wands or robots.

## Runtime helpers (from bundle.js, already loaded in previews)
- `Kiln.spec()` adds the light copy of your dark pane. It strips ids and suffixes `name` attributes.
- `Kiln.icon(name, cls)` returns icon markup.
- `Kiln.swap(button, html)` swaps a label in place with a blur.
- Any element with `data-tip="…"` (and optionally `data-tip-kbd`) gets a tooltip.

## Preview format (strict)
- Line 1: `<!-- @dsCard group="<Group>" height=<px> subtitle="<what it shows>" -->`. Add `width=1000` (or more) for wide specimens, and stack the themes with `k-spec--stack`. Set the height so nothing is cut off and there is no large empty band. Measure it from your screenshot.
- Then exactly ONE root element and ONE `<script>`. The root is `<div class="k-spec">` with one `<section data-theme="dark">` holding `<div class="k-spec__theme">Dark</div>` and your content. The script starts with `Kiln.spec();`.
- Helper classes you can use: `k-spec__grid` (88px label column), `k-spec__states` (a row of 6 states), `k-spec__row`, `k-spec__col` (420px column), `k-spec__label`, `k-spec__panel`.
- Interactive where it teaches something (click to answer, toggle, expand, play a stream). Keep scripts small and robust. Both panes exist, so scope listeners per pane or use delegation.
- Real, plausible content from Studio's world: the Harbour Clinics project (six physiotherapy clinics; front desk, physio, operations manager; patients, appointments, clinics, invoices). Fixtures have Tidemark, Fieldnote and websites like Marrow & Grain too. No lorem ipsum, no "John Doe", no `[X]`.

## Writing (copy is design)
- Sentence case everywhere, including labels above lists. Never all caps or tracked labels.
- No exclamation marks and no emoji. No hype ("magic", "seamless", "supercharge"). No greeting headlines.
- Buttons start with a verb and keep the same name through the flow ("Approve the brief" → "Brief approved").
- Studio speaks in the first person, plainly. Errors say what happened, what happens next, and whether anything was lost. They never apologise.
- Short strings take no trailing full stop. Paragraphs do.
- `k-num` (tabular figures) goes on counters and timers only, never on prose: in Schibsted it widens `.` and `,`.

## README.md for each component
- Its first sentence is the summary: what it is and when to use it.
- Then short sections:
  - Anatomy or variants.
  - States: each state and what it looks like, naming the tokens.
  - Motion: each motion named with the motion vocabulary (stagger, crossfade, breathe, cool, layout animation, origin-aware, press feedback) and its tokens.
  - Simple vs Technical, if they differ.
  - Accessibility: roles, labels, keys.
  - Writing: the copy rules for this component.
  - A short markup example.
- Plain, specific, no filler.

## Check your work (required)
Render with:
`cd $S && node shot/harness.mjs <Name> <Name2> --out=shot/k3-<batch>`
Screenshots land in `$S/shot/k3-<batch>/<Name>.png`. Look at every screenshot with your Read tool and fix what you see. Check:
- both themes;
- alignment on the grid;
- that nothing is clipped;
- no overflow;
- no visual noise;
- the forced states really differ from rest;
- the card height fits.

Any `pageerror` printed is a bug: fix it. Iterate until each component is something you would ship.

## Report back
- The components built, each with a one-line summary.
- Any icons, tokens or batch-1 changes you need (do not make them yourself).
- Anything in the brand book you had to interpret.
- Keep it short.
