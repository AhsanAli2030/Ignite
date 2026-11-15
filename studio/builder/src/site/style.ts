/** What the checker needs to know of a site's styles: which pieces it has, and its chosen clips, models or photos. */
import { stylesOf, type SiteBrief } from 'studio-shared';
import type { CheckOptions } from './checker.ts';
import { readModels } from './model-source.ts';
import { readVideos } from './video-source.ts';
import { readPictures } from './picture-source.ts';

export function checkOptions(slug: string, brief: Pick<SiteBrief, 'experience'> | null | undefined): CheckOptions {
  const styles = stylesOf(brief);
  return {
    styles,
    ...(styles.includes('cinematic') ? { videoKeys: readVideos(slug).map((v) => v.key) } : {}),
    ...(styles.includes('webgl') || styles.includes('depth') ? { modelKeys: readModels(slug).map((m) => m.key) } : {}),
    ...(styles.includes('depth') ? { sceneKeys: readPictures(slug).map((p) => p.key) } : {}),
  };
}
