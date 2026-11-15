/** What the checker needs to know of a site's style: which pieces it has, and its chosen clips or models. */
import { styleOf, type SiteBrief } from 'studio-shared';
import type { CheckOptions } from './checker.ts';
import { readModels } from './model-source.ts';
import { readVideos } from './video-source.ts';
import { readPictures } from './picture-source.ts';

export function checkOptions(slug: string, brief: Pick<SiteBrief, 'experience'> | null | undefined): CheckOptions {
  const style = styleOf(brief);
  return {
    style,
    ...(style === 'cinematic' ? { videoKeys: readVideos(slug).map((v) => v.key) } : {}),
    ...(style === 'webgl' || style === 'depth' ? { modelKeys: readModels(slug).map((m) => m.key) } : {}),
    ...(style === 'depth' ? { sceneKeys: readPictures(slug).map((p) => p.key) } : {}),
  };
}
