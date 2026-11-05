# StageCounter

A stage counter is one live number with its label, in the stage footer, ticking up as pieces are made ("27 details").

## Anatomy

- **Number:** the `stat` style (20/24 at 500, -0.01em) in `stage-ink`, with tabular figures (`k-num`) so it does not shift as it changes. Thousands take a comma ("1,204").
- **Label:** 12/16 in `stage-muted`, 6px to the right, on the same baseline. One or two words.
- Counters sit in a row, 24px apart. Three is the most a footer carries.

## States

- **Idle:** nothing made yet: the number is `stage-muted`. It turns `stage-ink` the moment it first counts.
- **Counting:** the number ticks to its new value.
- **Settled:** `stage-ink`, still.
- The frame sets idle for you in its planned state; outside a frame use `k-stagecounter--idle`.

## Motion

- **Number ticker:** the figure counts from the old value to the new one, ease-out cubic, about 260ms a bump. Bumps in a row retarget it. Nothing moves.
- Colour between idle and counting fades over `dur-base`.
- **Reduced motion:** the number changes at once.

## Simple vs Technical

| Simple | Technical |
|---|---|
| things | tables |
| details | columns |
| examples | rows |

Build counters read the same in both: "of 6 pages", "sections", "fixes".

## Accessibility

- A counter reads as its number and label ("27 details"). Do not announce ticks: leave counters out of live regions; the frame's narration (`aria-live="polite"`) speaks.
- A number is never shown without its label.

## Writing

- Labels are plural nouns, lower case after the number, no full stop.
- Real units, digits, a comma for thousands.

## Markup

```html
<span class="k-stagecounter">
  <b class="k-stagecounter__n k-num">27</b>
  <span class="k-stagecounter__label"><span class="k-stagecounter__s">details</span><span class="k-stagecounter__t">columns</span></span>
</span>
```
