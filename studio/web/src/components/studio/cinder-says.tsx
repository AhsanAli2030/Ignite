'use client';

/**
 * What Cinder says: a few words in a tag beside it, about the screen (what just changed, what the person can do, where things stand). Studio's own words are in
 * the conversation; Cinder's are never a sentence of the interview. The tag, its timing and its place are Kiln's (`Kiln.cinder.live().say`, see
 * studio/design/kiln/project/components/Cinder/README.md); these two calls are how the product reaches it.
 */
import { useEffect } from 'react';
import { cinderNow } from '@/hooks/use-cinder';

/** Cinder says `text` for `ms` (a hint: `once`, one time ever on this browser; `asked`: a click on Cinder, said at once). A page with no Cinder says nothing. */
export const say = (text: string, opts: { ms?: number; once?: string; asked?: boolean } = {}) => cinderNow()?.say(text, opts);
/** Cinder stops talking (the page it was talking about is gone). */
export const hush = () => cinderNow()?.hush();

/** Mounted once with the frame: Cinder stops talking when the page that mounted it goes. The tag and its region are the runtime's own. */
export function CinderSays() {
  useEffect(() => hush, []);
  return null;
}
