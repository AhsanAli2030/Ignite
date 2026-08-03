import type { SharedManifest } from '../../../tools/modctl/src/types';

/**
 * `components/charts/**` is hand-rolled CSS/SVG — the seven components import
 * `cn` and nothing else. shadcn's `ui/chart.tsx` (a recharts wrapper) used to
 * ride along here and was never imported by any consumer, so every app taking
 * this lib inherited `recharts` plus 10 tsc errors: that file is written for
 * recharts 2 and the repo pins 3.8.0. Dropped 2026-08-03.
 *
 * `template/web` keeps its own copy — its showcase pages genuinely use
 * recharts — it just isn't this lib's to hand out. Add it back the day a
 * module actually imports it, against a recharts-3 version of the file.
 */
export const manifest: SharedManifest = {
  name: 'charts',
  deps: ['ui'],
  files: ['web/src/components/charts/**'],
};
