'use client';

import { cn } from './cn';
import { ClipPoster, ClipVideo, useClipsAllowed } from './cinema/clip';
import { resolveVideo, scrimOf, type VideoOverlayInput } from './internal/video';

export interface BackgroundVideoProps {
  /** `video:<key>`: a clip the plan chose. */
  src: string;
  /** The veil over it, so words on it read: soft (default), strong, bottom (dark towards the foot), none (no words on it). */
  overlay?: VideoOverlayInput;
  /** CSS object-position, e.g. 'center 30%'. By default the clip's own subject. */
  position?: string;
  /** The hero's clip: its poster loads first. */
  priority?: boolean;
  className?: string;
}

/**
 * A muted, looping clip that fills its nearest positioned parent, behind the words. Its poster (with a blurred
 * placeholder under it) is in the page's HTML, so without JavaScript, under reduced motion or with data saving on, the
 * still is what shows. The clip plays only while on screen and the tab is visible, AV1 where the browser can, framed
 * upright on phones, and fades in on its first real frame. The page gets one "pause the video" switch.
 */
export function BackgroundVideo({ src, overlay = 'soft', position, priority, className }: BackgroundVideoProps) {
  const clip = resolveVideo(src);
  const { allowed } = useClipsAllowed();
  return (
    <div data-video="" aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {clip ? <ClipPoster clip={clip} position={position} priority={priority} /> : <span className="absolute inset-0 bg-surface" />}
      {allowed && clip && <ClipVideo clip={clip} position={position} loop />}
      {scrimOf(overlay) !== 'none' && <span className="kit-video-scrim" data-strength={scrimOf(overlay)} />}
    </div>
  );
}
