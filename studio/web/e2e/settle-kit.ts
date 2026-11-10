import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * The moment a screenshot or a layout snapshot can be read: the pointer is off the page, no finite animation is running (a fade, a crossfade, a part landing),
 * and Cinder, where it is on the page, is at rest. What moves for ever (a spinner, a breathing glow) does not count. It waits on what the page does, never on a
 * time: a fixed sleep is too short on a loaded machine and too long on a quiet one.
 */
export async function settled(page: Page, timeout = 15_000) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    // (`live()` makes a Cinder when there is none: a page without one has none to wait for)
    const cinder = document.querySelector('.k-cinder-layer') && window.Kiln.cinder.live().state().mode !== 'rest' ? 1 : 0;
    return moving + cinder;
  }), { message: 'something is still moving: a finite animation, or Cinder away from rest', timeout }).toBe(0);
}
