/**
 * The words of the element families (text-defaults-<family>.ts), joined into TEXT_DEFAULTS. Like text-defaults.ts,
 * these files hold plain strings and import nothing but each other, so the generator and the kit can both load them.
 */
import { BOOKING_TEXT } from './text-defaults-booking';
import { CAPTURE_TEXT } from './text-defaults-capture';
import { FRAME_TEXT } from './text-defaults-frame';
import { MEDIA_TEXT } from './text-defaults-media';
import { SPATIAL_TEXT } from './text-defaults-spatial';

export const FAMILY_TEXT = {
  ...CAPTURE_TEXT,
  ...MEDIA_TEXT,
  ...SPATIAL_TEXT,
  ...BOOKING_TEXT,
  ...FRAME_TEXT,
} as const;
