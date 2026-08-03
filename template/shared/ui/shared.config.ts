import type { SharedManifest } from '../../../tools/modctl/src/types';

/**
 * `chart.tsx` is excluded, finishing a drop that was only half-done.
 *
 * It was removed from the `charts` lib on 2026-08-03 (see that config) because
 * no consumer imported it and every app taking the lib inherited `recharts`
 * plus ~10 tsc errors — the file is written for recharts 2 and the repo pins
 * 3.8.0. But it lives under `components/ui/`, so this lib's `**` kept handing
 * it out anyway: `apps/web` deleted its copy and `ensureShared` promptly
 * restored one in every generated project.
 *
 * `template/web` still has its own copy and still needs it — its showcase
 * pages genuinely use recharts. It just isn't this lib's to distribute.
 */
export const manifest: SharedManifest = {
  name: 'ui',
  deps: [],
  files: ['web/src/components/ui/**', '!web/src/components/ui/chart.tsx'],
};
