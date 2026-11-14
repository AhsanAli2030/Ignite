import type { SiteVideos } from '@/kit';

// The kit's own sample, for its gallery (drawn by ffmpeg: video-source.ts --sample). A site's file is written by Studio
// from the clips its plan chose, and is empty on a site that isn't cinematic.
export const videos: SiteVideos = {
  sample: { mp4: '/media/video/sample/clip.mp4', mobile: '/media/video/sample/mobile.mp4', scrub: '/media/video/sample/scrub.mp4', poster: '/media/video/sample/poster.jpg', width: 1280, height: 720, duration: 10, alt: 'Slow drifting colour' },
};
