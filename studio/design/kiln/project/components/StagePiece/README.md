# StagePiece

A stage piece is one planned thing on the stage (a table, in an app): it starts as a dashed outline, glows while Studio makes it, and cools to a solid card with the person's own data in it.

## Anatomy

- **Head:** the name (`heading`, 15/22 at 600) and a meta word on the right (`label-sm`). A long name ends in an ellipsis and carries the full name as a tooltip; the meta never shrinks.
- **Body:** Simple shows example records (24px avatar with initials on a soft colour, the name, a right-aligned detail). Technical shows columns in `code-sm` mono: name left, type right, relations as `→ patients`. Long names and column names end in an ellipsis with a tooltip.
- **Sketch:** three quiet bars in `stage-line`, shown while the piece is raw, and under the rows a stop left.
- **Glow:** a layer outside the edge that carries `shadow-heat`.
- **Compact** (`k-stagepiece--compact`): the head only, for link diagrams and dense boards. Its fired meta is "Made".
- Width comes from its board cell (272px by default, `--k-piece-w`).

## States

Set `data-state` on `.k-stagepiece`.

- **raw:** 1.5px dashed `stage-line-strong` edge, no fill, name in `stage-muted`. No visible meta: the dashed outline says planned ("Planned" is read to screen readers only).
- **firing:** solid `ember` edge on `stage-raised`, the glow lit, name in `stage-ink`, "Making" in `amber`. Rows stream in; the newest (`is-new`) has a 13% ember tint and an `amber` name.
- **fired:** solid `stage-line` edge on `stage-raised` with `shadow-stage`. The meta is the count: "12 examples" (Technical "12 rows").
- **failed:** solid `stage-danger` edge, a warning glyph and "Didn't finish", then one line of why. The last good rows stay below. Technical spells the why in mono with the file and line; cut text shows in full as a tooltip.
- **stopped:** dashed again, "Stopped", the rows already made kept, and the sketch for the rest.
- A piece that arrives with the plan (`is-entering`, `--k-i` for its place in line) fades in 6px low, staggered.

`stage-danger` is the only status colour on the stage. Status words stay `stage-text`; the glyph carries the colour.

## Motion

- **Breathe:** the glow's inner layer goes 40% to 100% opacity over `dur-breathe`, `ease-in-out`.
- **Cool:** on the way to fired, border and shadow change over `dur-cool` with `ease-cool`, and the glow's outer layer fades over the same time. The breath is paused, not removed, so the cool starts from the brightness it had.
- **Stream:** each row enters over `dur-base`, `ease-out`, 6px low, `dur-stream` after the one before.
- **Highlight:** the newest row's tint fades over `dur-highlight` when the next row lands.
- **Crossfade** with a 2px blur between the meta's spellings: `dur-exit` out, `dur-base` in.
- Nothing animates on first paint except a piece being made.
- **Reduced motion:** the glow stays lit without breathing; rows and arrivals fade without moving.

## Simple vs Technical

`data-view` on any ancestor. Simple shows records and the plain name; Technical shows columns, the mono table name, "rows" in the count and the machine reason.

## Accessibility

- `role="group"` with `aria-label` set to the name. Only the current meta is exposed; the others carry `aria-hidden="true"`, switched with `data-state`.
- State is never colour alone: the edge style, plus "Making", a count, "Didn't finish" with a glyph, or "Stopped".
- Avatars are decorative; the name carries the meaning.

## Writing

- Name the thing in plain words ("Patients"). Machine names only in Technical, in mono.
- Meta is one word or one count: "Making", "12 examples", "Didn't finish", "Stopped".
- The reason is one short line that says what went wrong. No apology.

## Markup

```html
<div class="k-stagepiece" data-state="fired" role="group" aria-label="Patients">
  <span class="k-stagepiece__glow" aria-hidden="true"></span>
  <div class="k-stagepiece__head">
    <h4 class="k-stagepiece__title"><span class="k-stagepiece__s">Patients</span><span class="k-stagepiece__t">patients</span></h4>
    <span class="k-stagepiece__meta"><span class="k-stagepiece__m k-stagepiece__m--fired">…</span><!-- raw, firing, failed, stopped: aria-hidden --></span>
  </div>
  <p class="k-stagepiece__reason">…</p>
  <div class="k-stagepiece__body">
    <div class="k-stagepiece__recs">
      <div class="k-stagepiece__rec"><span class="k-stagepiece__av" style="--k-av:#c9b8f0">AY</span><span class="k-stagepiece__name">Amina Yusuf</span><span class="k-stagepiece__x">Since 2023</span></div>
    </div>
    <div class="k-stagepiece__cols">
      <div class="k-stagepiece__col"><span class="k-stagepiece__cn">patient_id</span><span class="k-stagepiece__ct">→ patients</span></div>
    </div>
  </div>
  <div class="k-stagepiece__sketch"><i class="k-stagepiece__bar" style="width:80%"></i></div>
</div>
```
