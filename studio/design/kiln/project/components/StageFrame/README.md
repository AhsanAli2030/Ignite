# StageFrame

The stage frame is the dark panel where the plan and the build take shape: a header, the board, a floor that glows while anything runs, and a footer where Cinder and one line of narration say what is happening. Use it for the Plan and Build views.

## Anatomy

- **Header** (44px): the title ("Plan" or "Build", `subheading`), the elapsed time ("1m 12s", tabular figures, `stage-muted`, hidden before the first run) and small segmented tabs on the right. The tab being made carries an ember `k-live` dot.
- **Board:** the pieces (`k-stagepiece`) on a grid with their links (`k-stagelinks`) over them, or page tiles (`k-pagesketch`) in Build. It scrolls if the content is taller than the panel.
- **Floor:** a radial ember glow behind the bottom of the board (60% by 280px, ember at 11%).
- **Footer** (56px): the Cinder mark at scale 2 (32×24, the smallest that reads its mood), one line of narration, and the counters (`k-stagecounter`) on the right.
- `stage` with a 1px `stage-line` edge and `radius-2xl`, dark in both themes. Batch-1 parts inside it keep their own rules: the frame re-points the surface and text tokens at the stage tokens.

## Layout

The frame is a size container (`k-stage`). The board sets its arrangement as grid areas:

- **Wide** (950px and up): `--k-areas` on three 272px columns, 42px apart; pieces marked `data-low` sit 40px lower (the stagger).
- **Narrow** (below 950px, down to the 560px panel): `--k-areas-narrow` on four columns of at most 128px, 16px apart, so a piece spans two. The three-piece plan becomes `". a a ." "p p c c"`: Appointments above the two pieces it points at. Links re-route.
- Build tiles fill as many columns of 240px or more as fit.
- The narration ends in an ellipsis when it does not fit, with the full line as a tooltip.

## States

Set `data-state` on `.k-stageframe`. Pieces carry their own state; the frame owns the clock, Cinder, the floor and the counters' colour.

| State | Cinder | Narration | Floor | Counters |
|---|---|---|---|---|
| planned | idle | Starts when you approve the brief | off | `stage-muted` zeros |
| running | working | what is being made ("Adding example appointments") | lit, breathing | ticking |
| done | idle | The plan is ready | cooled | still |
| stopped | idle | Stopped. Everything made is kept | out | still |
| failed | help | I couldn't finish Appointments. Nothing is lost | out | still |

- **Planned:** loaded but not lit. Pieces are raw; Look and Screens are `aria-disabled` with a tooltip saying what unlocks them.
- **Failed:** the last good state stays on the board and the failed piece says why. The way forward (Fix it for me, Try again) lives in the conversation.
- Only running shows heat: an ember dot, a flowing link, a breathing glow, a working Cinder.

## Motion

- **Light:** the floor fades in over two `dur-enter`, then breathes (60% to 100% over `dur-breathe`, `ease-in-out`).
- **Cool:** when the work ends the floor fades over `dur-cool` with `ease-cool`; on stop or failure it goes out in two `dur-exit`. The breath is paused, not removed.
- **Narration:** a **crossfade** with a 2px blur, 120ms out and 180ms in. Counters use the **number ticker**.
- **Cinder:** its mood changes at once; its own ticker draws it (see Cinder).
- Switching tabs never animates. Nothing animates on first paint.
- **Reduced motion:** the floor stays lit without breathing; Cinder holds still in its mood.

## Simple vs Technical

Tab labels, piece contents and counter labels follow `data-view` on any ancestor. The narration, the clock, Cinder and the heat never change.

## Accessibility

- `<section aria-label="Plan">`. The narration is `aria-live="polite"`; counters and the clock are not live. Cinder is decorative: the narration says the same in words.
- The tabs are a segmented group. Disabled tabs use `aria-disabled` so the tooltip can say what unlocks them.
- Heat is never the only signal: the narration and the pieces' meta say the same thing.

## Writing

- One short line. Narrate the outcome being made ("Adding example appointments"), never "Thinking…".
- Stopped and failed say what happened and that nothing is lost. No apology, no exclamation mark.
- The clock is a time only ("1m 12s"); the narration carries the verb.

## Markup

```html
<section class="k-stageframe" data-state="running" aria-label="Plan">
  <header class="k-stageframe__head">
    <h3 class="k-stageframe__title">Plan</h3><span class="k-stageframe__clock k-num">1m 12s</span>
    <div class="k-seg k-stageframe__tabs" role="group" aria-label="Plan view">…</div>
  </header>
  <div class="k-stageframe__floor" aria-hidden="true"></div>
  <div class="k-stageframe__board">
    <div class="k-stageframe__canvas" style="--k-areas:'p a c';--k-areas-narrow:'. a a .' 'p p c c'">links, then pieces with grid-area p, a, c</div>
  </div>
  <footer class="k-stageframe__foot">
    <p class="k-stageframe__now" aria-live="polite"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="working"></span><span class="k-stageframe__say">Adding example appointments</span></p>
    <div class="k-stageframe__counts">three k-stagecounter</div>
  </footer>
</section>
```
