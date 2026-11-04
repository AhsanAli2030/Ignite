import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The kit's type sizes and radii are custom. Without this, tailwind-merge reads `text-display` as a colour and
// drops it beside `text-ink`, and treats `rounded-site` as unrelated to `rounded-button`.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['display', 'title', 'lede'],
      radius: ['site', 'button'],
    },
  },
});

/** Joins class names; of two conflicting Tailwind classes, the later one wins. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
