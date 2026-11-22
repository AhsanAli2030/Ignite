# Kit charts

`Chart.tsx` draws charts from `chartory/`, vendored source from Chartory's free Hearth set (https://usechartory.com, MIT, see
`../vendor/LICENSES.md`). They are drawn on the server: no chart package is installed and no site installs anything.

`chart.css` bridges Chartory's tokens to the site's, on `[data-tone]`, so a chart takes the look of the Section it sits in.

## What differs from upstream
Keep this list when updating `chartory/` from the registry. Every change is marked `kit patch` in the code.
- `core/shell.ts`: `SIZES` has no padding (the plot widths are unchanged), so a chart lines up with the site's grid. `onData` marks a
  label on any mark as `on/<token>@<opacity>`, whatever the mark's opacity or the label's token.
- `core/render.tsx`: `onMark` turns that into black or white, whichever the contrast formula says reads on the mark as drawn. Centred and
  right-aligned text uses `text-anchor`, so it stays aligned in any face (upstream positions it from Geist's widths). One-radius rects
  are real `<rect>`s with `rx: min(var(--radius-site-value), Npx)`; other shapes clamp to the site's corner (`setSiteCorner`). Status
  colours as words use `--chartory-label-*`, stricter than the same colour as a mark.
- `core/text.ts`: widths are measured 12% wider than Geist, leaving room for the site's face.
- `core/kit.ts`: legends keep the words as given, not capitals.
- `core/geist-metrics.ts`: `Label/Caps` is 11 px with no tracking, which every design family allows.
- `chart-view.tsx`: the hidden data table sits in a hidden wrapper: a `<table>` ignores width and overflow, and pushed phones sideways.
- `plots/milestones.ts`: no "REACHED" when names take two rows: they overlapped.
- `plots/sankey.ts`: ribbons at 0.2, not 0.32, so labels over them read. A sankey's labels still can't read on the accent tone: the catalog refuses that pairing.

The token and motion CSS is copied from `chartory.css`, without its palette, themes and dashboard rules.

`adapters.ts` is ours: a plain table of strings (what a Plan can hold) into each type's own data shape. Studio's builder runs it at plan time.

## Vendoring more
Only MIT or Apache-2.0, noted in `../vendor/LICENSES.md`, and read before it goes in. Tokens only: `globals.css` maps shadcn's names to the site's, but
`bg-accent`, `bg-muted` and `text-accent-foreground` mean something else here, so rewrite them to `bg-surface` and `text-ink`. Then `bun run kit:fit`.
