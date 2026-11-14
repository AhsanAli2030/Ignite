import type { SiteModels } from '@/kit';

// The kit's own sample, for its gallery (Poly Haven's Arm Chair 01, CC0). A site's file is written by Studio from the
// models its plan chose, and is empty on a site that isn't 3D WebGL.
export const models: SiteModels = {
  sample: { glb: '/media/models/sample/model.glb', poster: '/media/models/sample/poster.png', alt: 'A vintage armchair', name: 'Arm Chair 01' },
};
