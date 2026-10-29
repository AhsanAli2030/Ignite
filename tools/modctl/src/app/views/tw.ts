/**
 * Joining class strings at generation time, the way the kit's `cn()` does at run time: with tailwind-merge, so a
 * later class wins over an earlier one of the same utility ("py-10" then "py-12" → "py-12"). Used wherever the
 * compiler puts two class strings together — a named style and the classes beside it, a design preset and a use's
 * own classes, the page container and a page's `class` — so the result never depends on stylesheet order.
 *
 * tailwind-merge is resolved from the chassis web app the generated projects copy (bun's isolated installs don't
 * hoist it to the repo root); without it the strings are joined as they are.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REPO } from '../../manifests';

let merge: ((...classes: string[]) => string) | null | undefined;

function twMerge(): ((...classes: string[]) => string) | null {
  if (merge === undefined) {
    merge = null;
    for (const base of ['apps/web', 'template/web', '.']) {
      try {
        merge = (createRequire(join(REPO, base, 'package.json'))('tailwind-merge') as { twMerge: (...c: string[]) => string }).twMerge;
        break;
      } catch {
        /* try the next workspace */
      }
    }
  }
  return merge;
}

/** Class strings joined, later ones winning where they clash. */
export function twJoin(...classes: (string | undefined | false)[]): string {
  const xs = classes.filter((c): c is string => typeof c === 'string' && c.trim() !== '');
  if (xs.length <= 1) return xs[0]?.trim() ?? '';
  const m = twMerge();
  return m ? m(...xs) : xs.join(' ');
}
