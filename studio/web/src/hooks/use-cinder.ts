'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { CreatureLive } from '@/creature';
import type { CreatureName } from '@/creature/body';
import { onCharacter, readCharacter, type Character } from '@/lib/studio/character';
import { makeCharacter } from './character';

/** The page's character, with Kiln's live Cinder interface (window.Kiln.cinder.live): see studio/design/kiln/project/components/Cinder/README.md. */
export type CinderApi = KilnCinderLive;

/** `localStorage[BODY_KEY] = 'cinder'` keeps the creature off every page (the way back to Cinder, on a browser or in a test). */
export const BODY_KEY = 'studio-body';
/** What a click on the character lands on, whichever body it is in. */
export const LIVE_HIT = '.k-cinder-live__hit, .k-creature__hit';

let character: ReturnType<typeof makeCharacter> | null = null;
let cinder: KilnCinderLive | null = null;   // Kiln's one Cinder: the first body, and the fallback
let live: CinderApi | null = null;
let gaveUp = false;   // the creature cannot be drawn in this document (no WebGL, its code refused, or its context lost twice): not tried again until a reload
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
/** The page's live character right now, for what follows it from outside React's render (what it says). */
export const cinderNow = () => live;
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/**
 * Whether the page's live character is on screen. Kiln's rule: one Cinder per page, so while this is true the static marks (the
 * ErrorCard's, the first build's toast) are not drawn.
 */
export const liveCinderShown = () => !!document.querySelector('.k-cinder-layer:not([hidden]), .k-creature-layer:not([hidden])');
export const useLiveCinderShown = () => useSyncExternalStore(subscribe, liveCinderShown, () => false);

/** The person's character is Cinder (chosen on /characters, or the older `BODY_KEY` switch), or this page wants Cinder. */
const skipsCreature = (only?: 'cinder') => only === 'cinder' || readCharacter() === 'cinder';

/** The creature, once it has been made, and whose body it is wearing: a choice made on /characters (or in another tab) changes it in place. */
let creature: CreatureLive | null = null;
let wearing: Character = 'gather';
/** The creature wears the body of the character the person chose, in its own manner (components/studio/characters/body-of.ts, loaded with the creature). */
const dress = async (c: CreatureLive) => {
  const want = readCharacter();
  if (want === 'cinder' || want === wearing) return;
  const { bodyOf } = await import('@/components/studio/characters/body-of');
  if (await c.creature(bodyOf(want))) wearing = want;
  if (readCharacter() !== want) await dress(c);   // another was chosen while this body was being made: the last choice is the one worn
};
/**
 * The creature hears of a choice for as long as it lives, not only while a page shows it: /characters does not show it, and the person comes back from
 * there with no reload, to the body they chose and not the one it wore when they left.
 */
let following = false;
const follow = () => {
  if (following) return;
  following = true;
  onCharacter(() => { if (creature) void dress(creature).catch(() => {}); });
};

/**
 * Cinder's place held while the creature loads in another character's room (`useCinder`): not seen, and not grabbed. Its layer takes no pointer, but its hit target
 * asks for it in its own style (`auto`, the runtime's value), so the hit target is the one that is told. Not held: drawn and grabbable as it always was.
 */
const holdPlace = (k: KilnCinderLive, held: boolean) => {
  k.el.style.opacity = held ? '0' : '';
  character?.hold(held);
  const hit = k.el.querySelector<HTMLElement>('.k-cinder-live__hit');
  if (hit) hit.style.pointerEvents = held ? 'none' : 'auto';
};

/** The creature said it cannot be drawn any more: Cinder takes its place (hidden stays hidden: no page may be using it now). */
const backToCinder = () => {
  gaveUp = true;
  if (!character || !cinder) return;
  const hidden = character.current().el.hidden;
  character.swap(cinder);
  cinder.el.hidden = hidden;
  holdPlace(cinder, false);   // Cinder was holding a place hidden while the creature loaded (see `useCinder`): swap does nothing when Cinder is already the current body
  notify();
};

/**
 * The page's one live character, at home on `home` (a selector). Kiln keeps one per document, so a page that uses it shows it
 * and a page that leaves hides it; it mounts after the page's first commit, so it is already sitting at home on first paint.
 * Calling it again with another `home` (the next page's composer) moves home there; it fades in at it rather than cross the screen.
 * It starts as Cinder; once the creature (the 3D one, in a chunk of its own) is ready it takes Cinder's place, and Cinder is what
 * is there if the creature cannot be drawn. `only: 'cinder'` keeps the creature off this page.
 */
export function useCinder(home: string, opts?: { only?: 'cinder' }): CinderApi | null {
  const api = useSyncExternalStore(subscribe, () => live, () => null);
  const only = opts?.only;
  useLayoutEffect(() => {
    const k = cinder = window.Kiln.cinder.live({ home });
    const first = !character;
    const c = character ??= makeCharacter(k);
    live = c.api;
    const skip = skipsCreature(only);
    if (skip) { c.swap(k); holdPlace(k, false); }   // a page that wants Cinder takes it back from the creature (and from a stand-in's hold: swap does nothing when Cinder is already current)
    c.api.homeSelector = home;
    c.current().el.hidden = false;
    if (!first && c.current() === k && !k.state().perch?.isConnected) void k.home();   // back from another page: its old perch is gone (a perch a view just gave it stays)
    notify();
    let off = false, raf = 0, loading = false;
    const load = () => {
      if (loading) return;   // (a creature on its way, or one being handed the place, is not started again)
      loading = true;
      // Cinder holds the place while the creature loads, but not in view: this is another character's room, and an orange Cinder would flash in it. Opacity, not `hidden`: Cinder's loop shows a hidden layer again (hooks/character.ts).
      // `swap` clears it when the creature takes over; where the creature cannot be drawn, Cinder shows (below, and `backToCinder`).
      holdPlace(k, true);
      // the creature is made in the body of the character the person chose, from its first frame: it is not Gather first and dressed after
      const start = readCharacter();
      const startBody: CreatureName = start === 'cinder' ? 'gather' : start;   // (not Cinder here: it is not loaded for Cinder)
      Promise.all([import('@/creature'), import('@/components/studio/characters/body-of')]).then(([{ live: gather }, { bodyOf }]) => {
        const make = bodyOf(startBody);
        return gather({ home, creature: () => { wearing = startBody; return make(); }, onUnavailable: backToCinder });   // `wearing` when the body is made: a creature that is already there (or loading) keeps the body it has
      }).then(async (made) => {
        creature = made;
        follow();
        made.el.hidden = true;
        await dress(made).catch(() => {});   // (a body that cannot be made: it stays as it is)
        if (off) return;
        const hand = () => {   // it takes over when nothing has Cinder in its hand
          if (gaveUp || readCharacter() === 'cinder') { loading = false; return; }   // it was lost for good while Cinder was held: the dead creature is not swapped in; Cinder was chosen while it loaded: nor is it
          if (c.current().state().pressed) { raf = requestAnimationFrame(hand); return; }
          c.swap(made); loading = false; notify();
        };
        raf = requestAnimationFrame(hand);
      }, (e: unknown) => {   // it could not be drawn: Cinder stays
        gaveUp = true; loading = false;
        holdPlace(k, false);   // and shows
        if ((e as Error | null)?.name !== 'CreatureUnavailable') console.warn('The creature failed to start; Cinder stays.', e);   // not "no WebGL": a bug
      });
    };
    if (!skip && !gaveUp && c.current() === k) load();
    // the person chose Cinder (on /characters in another tab) while this page shows the creature: it gives way to Cinder. (Another body: `follow`.)
    // One who chose another while this page shows Cinder (it mounted with Cinder chosen): the creature loads, and takes Cinder's place.
    const chosen = onCharacter(() => {
      if (readCharacter() !== 'cinder') { if (only !== 'cinder' && !gaveUp && c.current() === k) load(); return; }
      if (c.current() !== k) c.swap(k);
      holdPlace(k, false);   // (Cinder is still the body while the creature loads: its place is held hidden, and now it is the one chosen)
      notify();
    });
    return () => {
      off = true; cancelAnimationFrame(raf); chosen();
      c.current().el.hidden = true;
      notify();
    };
  }, [home, only]);
  return api;
}
