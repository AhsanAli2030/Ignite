import type { SharedManifest } from '../../../tools/modctl/src/types';

export const manifest: SharedManifest = {
  name: 'charts',
  deps: ['ui'],
  files: ['web/src/components/ui/chart.tsx', 'web/src/components/charts/**'],
};
