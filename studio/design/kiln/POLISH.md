# Kiln v3 polish pass: the brief

The person looked at every Kiln element. They like most of them, but they flagged amateur problems that make it feel like AI output. Your job is to polish a group of elements until each one is something a top product team (Linear, Raycast) would ship. Work with deep care, one element at a time.

`S=/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/09b685bb-008a-440a-b337-40d8bfd0c5a1/scratchpad`. Use absolute paths.

## The person's critique, in their words
1. "The first thing that gives AI-slop vibes is a lot of text, and a lot of text to explain everything. Some things might be self-explanatory or could be explained using an icon or tooltip or something, so we need to think clearly and polish each element."
2. "We have UI issues with the content: it could be popping out of its container, or congested, or something like that."

## 1. Cut text, hard
This applies to the components' own copy AND to the specimen pages.
- **Specimen labels** (`k-spec__label`, captions above examples) are 1–3 words: "Rest", "Running", "Phone". Never sentences that explain the demo ("Running: the floor glows and breathes, one piece is firing…"). The README explains; the specimen shows.
- **Component copy:** say it once, short.
  - No helper sentence under things that are self-evident.
  - No description line unless it changes a decision.
  - Prefer an icon with a tooltip (`data-tip`) over a visible explanation.
  - Prefer a number over a sentence ("18 of 36").
  - Prefer one word of status over a clause.
- **Empty states:** one short line, plus one action at most.
- **Errors, approvals and notices:** one sentence. Details go behind a disclosure.
- **Remove duplicated information.** If the badge says Live, the row doesn't also say "running".
- **Try-it controls** in specimens: one small row of buttons with short verbs ("Play", "Reset"). No instructions.
- Read every visible string and ask whether it can go, or whether an icon, a tooltip, layout or position could say it instead. Delete at least a third of the visible words in your group; most specimens can lose half.

## 2. Fix the layout
- Nothing pops out of its container. Check:
  - long names ("Northfield School of Architecture" as a project name, a 60-character page title, `appointment_reminder_sent_at`);
  - large numbers ("1,204");
  - long translations, so allow about 30% longer text.

  Truncate with an ellipsis and a `data-tip` holding the full text, or wrap where wrapping is correct.
- **No congestion:**
  - Groups have air between them and are tight inside.
  - Rows align on one grid.
  - Icons sit in one column.
  - Equal things have equal sizes.
  - Use the 4px grid only.
- Check each component at its natural width AND at a narrow width (the conversation column is 420px; the panel can be as small as about 560px).
- Card heights fit the content, with no clipped bottoms and no dead bands. Re-measure after cutting text: cards will get shorter.
- Check both themes in the screenshots, pane by pane.

## 3. Cinder belongs in the system now
Cinder is Studio's signature character: a coal in pixel art. Read `$S/kiln3/project/components/Cinder/README.md` and look at `$S/kiln3/project/components/Cinder/preview.html`. Markup:

```html
<span class="k-cinder" data-cinder="mark|portrait" data-mood="idle|listening|working|done|help|asleep" data-scale="1"></span>
```

The runtime animates it, makes its eyes follow the pointer, and plays a mood when you change `data-mood`.

Put Cinder ONLY where its README allows and where it helps. It replaces explanatory text or a generic icon in moments:
- an empty state;
- the stage footer while working (the mark, at the left of the narration, in place of the live dot there);
- the first finished build;
- a sleeping or failed preview;
- Home's first visit;
- the "needs help" error.

Never put it in buttons, menus or every message, and never twice in one view. It is decorative unless it carries `data-label`.

## Rules (unchanged)
Everything in `$S/kiln3/BRIEF.md` still applies:
- tokens only;
- states;
- motion rules (the approved motion stays exactly as it is);
- sentence case;
- the writing rules;
- Phosphor Light icons from `$S/kiln3/ICONS.txt`;
- the preview format;
- reduced motion.

Read BRIEF.md first. The brand book is `$S/kiln3/project/README.md`.

## Files you own (edit ONLY these)
- Your CSS file(s) in `$S/kiln3/parts/` (named in your task).
- Your component folders in `$S/kiln3/project/components/<Name>/`.
- Your generator script `$S/kiln3/gen_<batch>.py`, if one exists. Edit the generator, then regenerate; don't hand-edit the generated files and let them drift.

Other agents are polishing the other groups at the same time. Do NOT edit `bundle.js`, `bundle.css`, `tokens.json`, `README.md`, `00-core.css` (unless it is yours), `01-cinder.css`, or anyone else's files. If you need a change there, put it in your report.

## Check (required)
Render with:
`cd $S && node shot/harness.mjs <Name> ... --out=shot/p-<batch>`
`harness.mjs` loads the tokens, all of `parts/*.css` and the runtime. Look at every screenshot with Read: both themes, alignment, clipping, overflow, congestion, how much text remains. Also render each component at a narrow width. Either write a tiny Playwright script (the package is at `$S/shot/node_modules/playwright`) that sets a narrow viewport on the generated HTML in your out folder, or add a narrow example to the specimen. Any `pageerror` is a bug. Iterate until each element is excellent.

## Report back (short)
- Per component: what you cut, what you fixed, and where Cinder went.
- Requests for shared files (tokens, core, runtime), if any.
