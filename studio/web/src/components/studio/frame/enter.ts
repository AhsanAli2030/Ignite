'use client';

import { reducedMotion } from '@/lib/reduced-motion';
/**
 * The way into a project from Home (2026-11-25; 2026-11-27, docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3): Start lifts the composer
 * at once (home/forming.css `[data-lift]`); once the project is made, and its conversation and brief are in the cache (api.ts `useCreateProject`), the page changes
 * inside a view transition (`document.startViewTransition` around the navigation), so the composer glides to the conversation's composer, the words in it to the
 * thread's first message (the person's idea), and the workspace comes in around them: the conversation first, then the canvas, a short fade as it settles from
 * 98.5% (frame.css, `html[data-enter]`). The page is not painted while a view transition waits for its update, so the wait is for the workspace's composer only
 * (the rest of the workspace is drawn with it: what it reads is in the cache), never more than `WAIT_MS`: a route that is not ready by then (a dev server
 * compiling it) leaves Home as it was, the composer lifted with the words in it, until it is. Where there are no view transitions the workspace fades and grows
 * in over 300 ms; with reduced motion it is a plain crossfade.
 */
const WAIT_MS = 1500;
const NAMES = { composer: 's-vt-composer', words: 's-vt-words', panel: 's-vt-panel' } as const;

const named: HTMLElement[] = [];
function name(el: Element | null | undefined, n: string) {
  if (!(el instanceof HTMLElement)) return;
  el.style.setProperty('view-transition-name', n);
  named.push(el);
}
function unname() { for (const el of named.splice(0)) el.style.removeProperty('view-transition-name'); }

/** The workspace's composer, once the project's page is drawn. */
const composerIn = () => (location.pathname.startsWith('/p/') ? document.querySelector('.s-convo .s-composer .k-composer') : null);

/**
 * Resolves once the workspace is drawn (its composer), or after `WAIT_MS`. It polls on timers, not animation frames: the page is not painted while a view
 * transition waits for its update.
 */
function landed(): Promise<boolean> {
  return new Promise((done) => {
    const t0 = performance.now();
    const look = () => {
      if (composerIn()) done(true);
      else if (performance.now() - t0 > WAIT_MS) done(false);
      else window.setTimeout(look, 16);
    };
    look();
  });
}

const reduced = () => reducedMotion();

/**
 * Opens the project (`go`: the navigation) from Home's composer `from`, as the header says. Resolves once the new page is drawn, or the wait is over (`false`:
 * the page has not changed yet).
 */
export async function enterProject(go: () => void, from: Element | null): Promise<boolean> {
  const html = document.documentElement;
  const end = () => { unname(); delete html.dataset.enter; };
  if (typeof document.startViewTransition !== 'function') {
    html.dataset.enter = 'fallback';   // (frame.css: the workspace fades and grows in as it is drawn)
    go();
    const ok = await landed();
    window.setTimeout(end, 450);
    return ok;
  }
  const glide = !reduced();
  html.dataset.enter = glide ? 'glide' : 'fade';
  if (glide && from) {
    if (document.activeElement instanceof HTMLElement && from.contains(document.activeElement)) document.activeElement.blur();   // (the words fly without the text cursor in them)
    name(from, NAMES.composer);
    name(from.querySelector('.s-fr-field'), NAMES.words);
  }
  let ok = false;
  try {
    const t = document.startViewTransition(async () => {
      unname();   // Home's snapshot is taken: its names go, so no name is on two elements in the new page
      go();
      ok = await landed();
      if (!glide || !ok) return;
      name(composerIn(), NAMES.composer);
      name(document.querySelector('.s-thread .k-trail__first, .s-thread .k-msg--you'), NAMES.words);
      name(document.querySelector('.s-body > .s-panel'), NAMES.panel);
    });
    await t.updateCallbackDone.catch(() => {});
    void t.finished.catch(() => {}).finally(end);
  } catch {
    end();
    go();
  }
  return ok;
}
