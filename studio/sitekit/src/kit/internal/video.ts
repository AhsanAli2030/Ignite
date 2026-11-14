import { videos } from '@/site/videos';
import type { SiteVideo } from '../types';

/** The clip a `video:<key>` names, or null. Nothing here throws. */
export function resolveVideo(src: unknown): SiteVideo | null {
  if (typeof src !== 'string' || !src.startsWith('video:')) return null;
  const key = src.slice('video:'.length);
  return Object.hasOwn(videos, key) ? videos[key] : null;
}

/** How dark the veil over a clip is: enough that the words on it read whatever the frame shows. */
export type VideoOverlay = 'none' | 'soft' | 'strong' | 'bottom';
