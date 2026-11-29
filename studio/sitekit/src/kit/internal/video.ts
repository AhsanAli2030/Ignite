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

/**
 * What a writer may give for the veil: the four strengths, or the words people reach for ('dark', 'light', 'heavy', an
 * opacity 0–1). A site whose writers kept guessing 'dark' or 0.5 was refused section after section and shipped a
 * placeholder home page (QA 2026-11-29); every such value now means one of the four.
 */
export type VideoOverlayInput = VideoOverlay | 'dark' | 'darker' | 'heavy' | 'deep' | 'light' | 'subtle' | 'medium' | 'gradient' | 'top' | 'off' | number | (string & {});
export function scrimOf(v: VideoOverlayInput | undefined, fallback: VideoOverlay = 'soft'): VideoOverlay {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'number') return v <= 0.05 ? 'none' : v < 0.45 ? 'soft' : 'strong';
  const w = String(v).toLowerCase();
  if (w === 'none' || w === 'off' || w === 'clear') return 'none';
  if (w === 'bottom' || w === 'gradient' || w === 'fade') return 'bottom';
  if (/strong|dark|heavy|deep|black/.test(w)) return 'strong';
  return 'soft';
}
