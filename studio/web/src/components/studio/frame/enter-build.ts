'use client';

import { reducedMotion } from '@/lib/reduced-motion';
import './enter-build.css';

/**
 * Approve → Build in one beat (2026-11-27 motion design §3.5). The change to the Build view (`go`: the view, the address and the conversation folded, made at
 * once) runs inside a view transition: the workspace's body, the conversation and the Brief's canvas as they were at Approve, dissolves into the Build stage
 * at its full width (the old picture fades over 240 ms, the new one fades in and settles from 0.985 over 360 ms; a plain crossfade under reduced motion). The
 * bar over the body stays where it is. The transition waits for the stage's frame (its head, and the canvas laid out: `ready`), never more than `WAIT_MS`, so
 * neither the Brief's canvas lingers nor a placeholder shows between them: the stage's canvas then fades in where it is framed (build-view.css).
 * Where there are no view transitions (or the page is hidden) the change is simply made.
 */
const WAIT_MS = 700;
const NAME = 's-vt-stage';

/** Resolves once `ready` says the stage is drawn, or after `WAIT_MS`. It polls on timers: the page is not painted while a view transition waits for its update. */
function drawn(ready: () => boolean): Promise<void> {
  return new Promise((done) => {
    const t0 = performance.now();
    const look = () => { if (ready() || performance.now() - t0 > WAIT_MS) done(); else window.setTimeout(look, 16); };
    look();
  });
}

/** Makes the change to the Build view (`go`, which flushes what it changes) inside the view transition; `ready`: the stage is drawn. */
export function enterStage(go: () => void, ready: () => boolean): void {
  const body = document.querySelector<HTMLElement>('.s-body');
  if (typeof document.startViewTransition !== 'function' || !body || document.hidden) { go(); return; }
  const html = document.documentElement;
  const end = () => { body.style.removeProperty('view-transition-name'); delete html.dataset.toBuild; };
  html.dataset.toBuild = reducedMotion() ? 'fade' : 'settle';
  body.style.setProperty('view-transition-name', NAME);
  try {
    const t = document.startViewTransition(async () => { go(); await drawn(ready); });
    void t.finished.catch(() => {}).finally(end);
  } catch {
    end();
    go();
  }
}
