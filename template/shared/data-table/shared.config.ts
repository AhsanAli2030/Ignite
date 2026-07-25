import type { SharedManifest } from '../../../tools/modctl/src/types';

export const manifest: SharedManifest = {
  name: 'data-table',
  deps: ['ui'],
  files: ['web/src/components/data-table/**', 'web/src/hooks/use-data-table.ts'],
};
