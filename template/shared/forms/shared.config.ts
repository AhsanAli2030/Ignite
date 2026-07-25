import type { SharedManifest } from '../../../tools/modctl/src/types';

export const manifest: SharedManifest = {
  name: 'forms',
  deps: ['ui'],
  files: ['web/src/components/form/**', 'web/src/lib/field-registry/**'],
};
