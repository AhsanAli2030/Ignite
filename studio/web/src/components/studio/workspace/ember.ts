/**
 * The ember the character throws at a note's pin: a small spark of Studio's own, drawn over the frame (the app draws only the pin), going from the character's
 * hand to where the pin will be. It lands where `to` says it is (asked every frame: the page may scroll under it; null when the frame or the pin's place is
 * gone), and `landed` is called as it touches, so the pin can come in at that moment. It lights `lit` (the app's frame) and moves nothing: the pin is the
 * app's. Each character throws it its own way (thread/fling.ts): Cinder as today; Gather after a wind-up, leaving a bead that cools on the pin; Bisque out of
 * its hatch (`from` stands in when its body cannot say where its mouth is), caught, and shot, leaving its mark and a bead. What it leaves on the pin lingers
 * about 2.3 s, and fades where it was if the frame goes. Reduced motion has no throw: the caller does not ask for one. Returns the way to stop it, which takes
 * it off the page.
 */
import { fling } from '@/components/studio/thread/fling';
import type { Character } from '@/lib/studio/character';

export function throwEmber(from: [number, number], to: () => [number, number] | null, landed: () => void, who: Character, lit?: readonly Element[]): () => void {
  return fling(who, { kind: 'ember', from, to, lit, landed });
}
