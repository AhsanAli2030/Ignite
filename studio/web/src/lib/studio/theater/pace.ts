/**
 * The build film's pace, one set for apps and websites (2026-11-27 motion design §3.6): the board of pages revealed as the site map lands, the pages that
 * turned ready together shown ready one after another, the launch, the end card; and the stage's crossfade between its two places (an app's canvas and
 * its Pages Studio, a website's design and its board: views/stage-swap.tsx). The app's schedule (schedule.ts `introOf`) and the website's
 * (site-director.ts `siteSchedule`) read these; nothing else times the board.
 *
 * All in ms. The board: its areas draw in (`AREA_IN` before the first tile, `AREA_STEP` apart), then its tiles one after another in reading order,
 * `TILE_STEP` apart (closer for a long board, never under `TILE_MIN`, the whole reveal within `REVEAL_MAX`), each one Drafted for `TILE_DRAFT` before it says
 * where it is; the board held whole a moment (`REVEAL_HOLD`) before what the build did meanwhile plays on it. Pages finished meanwhile turn ready `RELEASE`
 * apart; the launch comes `LAUNCH_IN` after the last of them, the end card at least `END_IN` after the launch.
 */
export const AREA_IN = 480;
export const AREA_STEP = 160;
export const TILE_STEP = 140;
export const TILE_MIN = 60;
export const TILE_DRAFT = 320;
export const REVEAL_MAX = 4000;
export const REVEAL_HOLD = 720;
export const RELEASE = 240;
export const LAUNCH_IN = 800;
export const END_IN = 1400;

/**
 * A website's build film (site-director.ts) when its design and site map were made before Approve (the person saw the design on the Brief, the pages are
 * planned): no design scene, the board's cards in quickly (`SITE_WARM`), real from the first moment, and the crew out as soon as the first agent works. A
 * website whose design is made after Approve plays its design for `DESIGN_SPAN` (at least `DESIGN_MIN` before the board, while the site map comes), its
 * board revealed as an app's, then held only `SITE_HOLD`.
 */
export const SITE_WARM = { AREA_IN: 160, TILE_STEP: 90, REVEAL_MAX: 900, HOLD: 240 } as const;
export const SITE_HOLD = 360;
export const DESIGN_SPAN = 4200;

/** The stage changing place (the canvas or the design giving way to the board, and back): how long the crossfade takes, and under reduced motion (a fade). */
export const CROSS_MS = 640;
export const CROSS_STILL_MS = 240;
