'use client';

import { useEffect } from 'react';
import { onCharacter, readCharacter } from '@/lib/studio/character';
import { applyPalette, PALETTE_OF } from '@/lib/studio/palette';

/**
 * Keeps <html data-palette> the character's after the page's head script has set the first one: a choice made in another tab arrives here (a choice made on this
 * page has already asked for its room, with the cross-fade, so this finds nothing to do). Not `useCharacter`: while hydrating that is Gather, which would flash
 * Gather's room for a person who chose someone else.
 */
export function PaletteSync(): null {
  useEffect(() => onCharacter(() => applyPalette(PALETTE_OF[readCharacter()])), []);
  return null;
}
