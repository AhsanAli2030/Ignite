import type { ModuleManifest } from '../../tools/modctl/src/types';

/**
 * The chassis (module zero). Its files are installed by the ground-zero rebuild
 * (template/modules/chassis.md), not by modctl — so `files`/`pins` are empty.
 * This manifest exists so the chassis's `uses` counts in shared-library GC:
 * `ui`, `data-table`, and `common` (the shell + Users built-in) are never collectible.
 */
export const manifest: ModuleManifest = {
  name: 'chassis',
  description: 'Host frame: auth + rich shell + Admin/Users built-in.',
  uses: ['ui', 'data-table', 'common'],
  files: [],
  pins: {},
};
