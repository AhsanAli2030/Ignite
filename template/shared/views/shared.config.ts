import type { SharedManifest } from '../../../tools/modctl/src/types';

/**
 * `components/views/**` — the block components a generated view page renders.
 *
 * These used to be built by string concatenation inside
 * `emit/web.ts`'s `renderViewVariant` (`lines.push('<div className=…')`),
 * which meant the design of every generated dashboard lived somewhere tsc,
 * prettier, eslint and human review all skipped. They are ordinary reviewed
 * `.tsx` here; the emitter's job shrank to picking a component and passing
 * props.
 *
 * `deps: ['charts']` — `ChartBlock` is an adapter onto the hand-rolled
 * CSS/SVG charts and draws nothing itself, so it is worthless without them.
 */
export const manifest: SharedManifest = {
  name: 'views',
  deps: ['ui', 'charts'],
  files: ['web/src/components/views/**'],
};
