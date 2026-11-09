# LogView

LogView is the build's log stream in Technical view: monospace lines on the dark stage, each with a time and its message, a glyph only for warnings and errors, quiet dividers for the build's phases, a level filter, Follow, and Copy.

## Anatomy
- **The stage:** `stage` ground with a `stage-line` hairline, text in `stage-text`, times and phase names in `stage-muted`, `radius-xl`. The stage is dark in both themes, so the root carries `data-theme="dark"` and everything inside keeps its dark values on a light page.
- **Bar** (44px, one row): a small segmented filter (All, Warnings and Errors, each a count; Warnings and Errors are a glyph plus the count, with the word as a tooltip and hidden text), then, while the build runs, an ember dot with "Running" in `ember-text`, then two icon buttons: Follow (`arrow-line-down`, `aria-pressed`) and Copy ("Copy for a developer").
- **Lines:** a grid of time (`HH:MM:SS`, 60px), a 14px level column and the message, in mono 12/18. Info lines leave the level column empty, so warnings and errors stand out and every message starts on the same edge.
- **Long lines wrap** under the message column (`pre-wrap`, `overflow-wrap: anywhere`), never under the time; the log never scrolls sideways.
- **Levels never rely on colour:** warning is the `warning` triangle in `warning`, error is `x-circle` in `danger` on a `danger-soft` line with the message in `stage-ink`. Each glyph carries a hidden word.
- **Phase dividers:** the phase name (12/16 at 500, `stage-muted`), a `stage-line` hairline and, once the phase is done, its duration (`k-num`). They are separators, not headings.

## States
- **Following:** the newest line stays in view. **Scrolling up pauses it** (Follow turns off) and a button rises at the bottom: "Latest", or the number of new lines ("3 new"). Scrolling back down, Follow, or the button resumes.
- **Filtered:** only lines of that level show and the dividers hide; with none, "No errors" or "No warnings" with a `check-circle`.
- **Finished:** the dot and "Running" go, so a finished log has no heat. Follow becomes `aria-disabled` with the tooltip "The build has finished". The jump button is not offered.
- **Empty** (no build yet): the frame holds Cinder (portrait, idle, scale 2) over "No builds yet" in `stage-muted`. No bar.
- **Line hover:** `stage-raised` (fine pointers only). The scrolling body takes the focus ring inside its edge.

## Motion
- **The newest line flashes:** an `ember-soft` tint **cools** over `dur-highlight` with `ease-cool`. Lines do not slide. Scrolling to follow is instant.
- **The jump button** rises 4px and fades in over `dur-base` and leaves faster (`dur-exit`); it presses to 0.97.
- Copy: the icon **crossfades** with a 2px blur to a check and back.
- Filtering and Follow do not animate. Reduced motion: the flash stays and the button only fades.

## Simple vs Technical
Technical only. In Simple, the same moment is Studio's sentence in the conversation, and on failure what did not happen, why, and that nothing is lost; the raw log is behind "Show technical details".

## Accessibility
The body is `role="log"` with `aria-live="off"` (too fast to announce) and is focusable so it scrolls with the keys. The filter is a group of toggle buttons (`aria-pressed`) whose glyphs carry hidden words. Follow and Copy have `aria-label`s. Copy produces plain text: `10:43:17 ERROR path:line message`, with phases as `--- Crawling phone ---`.

## Writing
Messages are the machine's words, unchanged. Studio's own words are few: "Running", "Latest", "3 new", "No errors", "No builds yet". Phase names say what is happening: "Checking", "Seeding", "Building", "Crawling desktop".

## Variants

- `k-log--flush`: no corners; it fills what is left of a column and scrolls inside.

## Markup
```html
<section class="k-log" data-theme="dark" data-filter="all" data-follow="on" data-live aria-label="Build log">
  <header class="k-log__bar">…filter, Running, Follow, Copy…</header>
  <div class="k-log__body" role="log" aria-live="off" tabindex="0">
    <div class="k-log__phase" role="separator"><span>Checking</span><span class="k-log__rule"></span><span class="k-num">12.4s</span></div>
    <div class="k-log__line" data-level="info"><time class="k-log__time">10:42:11</time><span class="k-log__lvl"></span><span class="k-log__msg">Checked 214 files, no type errors</span></div>
    <div class="k-log__line" data-level="warn"><time class="k-log__time">10:42:17</time>
      <span class="k-log__lvl"><svg class="k-i k-i--sm"><use href="#ph-warning"/></svg><span class="k-sr">Warning</span></span>
      <span class="k-log__msg">apps/web/src/app/today/page.tsx:3  Badge is imported but never used</span></div>
  </div>
  <div class="k-log__jump"><button class="k-btn k-btn--secondary k-btn--sm">…Latest</button></div>
</section>
```
Set `data-filter="warn"` or `"error"` to filter, and `data-follow="off"` to offer the jump.
