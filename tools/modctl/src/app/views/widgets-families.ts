/**
 * The element families kept in their own files (widgets-<family>.ts), joined into the one WIDGETS table. Each family
 * file exports a `Record<string, WidgetSpec>`, written with the helpers in widgets-kit.ts.
 *
 *   capture   signaturePad, sketch, colorPicker, codeEditor, scanner, emojiPicker, reactions
 *   media     mediaPlayer, pdfViewer, stories, feed, qrCode, barcode, labels
 *   spatial   plan, whiteboard, tree, bracket, leaderboard, timer
 *   booking   slotPicker, availabilityGrid, sortableList, formBuilder, formRenderer, recurrence
 *   frame     tabBar, breadcrumbs, launcher, dualSide
 */
import type { WidgetSpec } from './widgets-kit';
import { BOOKING_WIDGETS } from './widgets-booking';
import { CAPTURE_WIDGETS } from './widgets-capture';
import { FRAME_WIDGETS } from './widgets-frame';
import { MEDIA_WIDGETS } from './widgets-media';
import { SPATIAL_WIDGETS } from './widgets-spatial';

export const FAMILY_WIDGETS = {
  ...CAPTURE_WIDGETS,
  ...MEDIA_WIDGETS,
  ...SPATIAL_WIDGETS,
  ...BOOKING_WIDGETS,
  ...FRAME_WIDGETS,
} satisfies Record<string, WidgetSpec>;
