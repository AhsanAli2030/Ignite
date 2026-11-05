# PageSketch

A page sketch is the Build view's unit: one page of the app as a tile that is written section by section, checked, fixed and cooled, then replaced by its screenshot.

## Anatomy

- **Head:** the page name (`heading`; Technical spells it as its route in mono, `/today`) and a status word on the right (`label-sm`).
- **Canvas:** a small page (160px tall, `radius-md`, `stage-sunken` with a `stage-line` edge) holding the sections in order, 4px apart. Each section has two layers in one box: the **sketch** (dashed edge, `stage-line` bars) and the **real section**, drawn small in the app's own palette (nav, hero, list, KPI cards, table).
- **Screenshot:** a third layer over the canvas, shown once the page is ready.
- **Foot** (Technical only): the checks in one `caption` line, with machine names in mono.
- `radius-xl`, 12px padding; it shares the piece's edge, glow and cooling. Drawn sections use the app's colours (`--k-app-*` on the canvas), never Kiln's.
- In a Build frame tiles fill as many columns of 240px or more as fit: three at 900px, two at 560px.

## States

Set `data-state` on `.k-pagesketch`; each section has its own `data-state`: `raw`, `firing` or `drawn`.

- **planned:** dashed `stage-line-strong` edge, name in `stage-muted`, every section raw. No visible status: the outline says it ("Planned" is read to screen readers).
- **writing:** ember edge and breathing glow. Sections go raw, firing (solid `ember` edge, 10% ember tint, a soft halo), drawn. "Writing" in `amber`. Technical foot: "Section 2 of 3".
- **checking:** every section drawn, still hot. "Checking" in `amber`. Technical: `tsc · eslint`.
- **fixing:** still hot, a warning glyph and "Fixing" in `amber`. Technical: "2 type errors · `page.tsx:41`".
- **ready:** cools to solid (`stage-line`, `shadow-stage`), a check in `stage-ink` and "Ready"; the screenshot fades in. Technical keeps what happened: "Fixed 2 type errors" or `tsc ok · eslint ok`.
- Heat is `amber`, not `warning`: a page being fixed is still being made. The glyph and the word carry the meaning.

## Motion

- **Fire one by one:** a section's edge lights over `dur-base`; when drawn, the sketch fades out and the real section fades in 4px low over `dur-enter` with `ease-out`, while the edge cools over `dur-cool` with `ease-cool`.
- **Breathe and cool** on the tile are the StagePiece's.
- **Crossfade** with a 2px blur for the status and foot (`dur-exit` out, `dur-base` in).
- **Screenshot:** fades in over `dur-enter`, one `dur-enter` after the tile starts to cool. It leaves faster.
- **Reduced motion:** the glow stays lit without breathing; sections fade without the rise.

## Simple vs Technical

Simple: the name and one status word. Technical: the route in mono and the checks in the foot. The heat is the same.

## Accessibility

- `<article aria-label="Today page">`. Only the current status and foot are exposed (`aria-hidden` on the rest, switched with `data-state`).
- Sketch, drawn sections and screenshot are decorative.
- Status is a word, plus a glyph for fixing and ready: never colour alone.

## Writing

- The page name as the person knows it ("Today").
- Status is one word: Writing, Checking, Fixing, Ready. The frame's narration says the rest.

## Markup

```html
<article class="k-pagesketch" data-state="writing" aria-label="Invoices page">
  <span class="k-pagesketch__glow" aria-hidden="true"></span>
  <header class="k-pagesketch__head">
    <h4 class="k-pagesketch__name"><span class="k-pagesketch__s">Invoices</span><span class="k-pagesketch__t">/invoices</span></h4>
    <span class="k-pagesketch__status"><span class="k-pagesketch__st k-pagesketch__st--writing">Writing</span>…</span>
  </header>
  <div class="k-pagesketch__canvas">
    <div class="k-pagesketch__sec" data-state="drawn" style="--k-h:20px">
      <div class="k-pagesketch__sk"><i style="width:36%"></i></div>
      <div class="k-pagesketch__real k-pagesketch__real--nav">…</div>
    </div>
    <div class="k-pagesketch__shot">…</div>
  </div>
  <div class="k-pagesketch__foot"><span class="k-pagesketch__f k-pagesketch__f--writing">Section 2 of 3</span>…</div>
</article>
```
