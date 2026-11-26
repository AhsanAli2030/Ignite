/**
 * A change on the canvas is shown where it happens, by the character too (the Brief view's acts and the Build view's, views/brief-canvas.tsx `useDirector`):
 * as the change plays, its spark is thrown at the changed piece (thread/play.ts `throwSpark`: the spark the interview throws at a piece Studio writes), and
 * as it lands the character stands there: a workflow's state or move from the top of its workflow's card, beside what is being read; the interview film's
 * app on its card's top edge; anything else on the piece. Each view puts it there its own way (`stand`). Under reduced motion nothing is thrown and it is put there at once.
 */
import type { CinderApi } from '@/hooks/use-cinder';
import { readCharacter } from '@/lib/studio/character';
import { midOf, throwSpark } from '@/components/studio/thread/play';

/** The piece drawn for a key (a move: its label, not its line); a key ending in ':' is the first piece of its kind. */
export const pieceEl = (root: Element | null | undefined, key: string) =>
  root?.querySelector<HTMLElement>(key.endsWith(':') ? `[data-key^="${CSS.escape(key)}"]:not(g)` : `[data-key="${CSS.escape(key)}"]:not(g)`) ?? null;
/** The element the character stands on for a key: the piece's own perch (a node's head, a table's card), else the piece. */
export const perchEl = (root: Element | null | undefined, key: string) => {
  const el = pieceEl(root, key);
  return el ? (el.matches('[data-cinder-perch]') ? el : el.querySelector<HTMLElement>('[data-cinder-perch]') ?? el) : null;
};
/**
 * Where the character stands to show a change to `key`: a workflow's state or move on its workflow's card; a part of the app's scene of the interview's film
 * (its name, its line, a chip, its story: `intro:<part>`, no piece of their own) on the app, on its card's top edge; anything else on the piece (a part's card, a person's,
 * a lane's head: each its own perch).
 */
export const standOf = (key: string) => (/^(state|move):/.test(key) ? `flow:${key.split(':')[1]}` : /^intro(:|$)/.test(key) ? 'intro' : key);
/** Whether `el` is in the canvas's pane (`root`): the camera shows it. */
export const inPane = (el: Element, root: Element) => {
  const r = el.getBoundingClientRect(), p = root.getBoundingClientRect();
  return r.width > 0 && r.right > p.left && r.left < p.right && r.bottom > p.top && r.top < p.bottom;
};

/** The spark leaves the character for `piece` and `stand` runs as it lands (at once under reduced motion). */
export function showOn(c: CinderApi, piece: Element, stand: () => void) {
  const s = c.state();
  throwSpark(c.top?.() ?? [s.x, s.y - 40], () => (piece.isConnected ? midOf(piece) : null), stand, readCharacter(), piece);
}
