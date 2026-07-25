import type { SharedManifest } from '../../../tools/modctl/src/types';

export const manifest: SharedManifest = {
  name: 'common',
  deps: ['ui'],
  files: ['web/src/components/common/**'],
};
