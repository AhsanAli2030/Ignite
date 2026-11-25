'use client';

/**
 * The way into a project from Home (2026-11-25): Start lifts the composer at once (home/forming.css `[data-lift]`); once the project is made the page changes
 * inside a view transition (`document.startViewTransition` around the navigation), so the composer glides to the conversation's composer, the words in it to
 * the thread's first message (the person's idea), and the workspace eases in around them: the conversation first, then the canvas out of a soft blur (frame.css,
 * `html[data-enter]`). The transition waits for the workspace to be drawn (its composer, and the first message when it comes quickly), never more than
 * `WAIT_MS`. Where there are no view transitions the workspace fades and grows in over 300 ms; with reduced motion it is a plain crossfade.
 */
const WAIT_MS = 1600;
/** How long the words wait for the first message once the workspace is drawn: they land on it when it comes in time, else they fade where they are. */
const FIRST_MS = 900;
const NAMES = { composer: 's-vt-composer', words: 's-vt-words', panel: 's-vt-panel' } as const;

const named: HTMLElement[] = [];
function name(el: Element | null | undefined, n: string) {
  if (!(el instanceof HTMLElement)) return;
  el.style.setProperty('view-transition-name', n);
  named.push(el);
}
function unname() { for (const el of named.splice(0)) el.style.removeProperty('view-transition-name'); }

/**
 * Resolves once the workspace is drawn (the conversation's composer), and a little after for its first message, or after `WAIT_MS`. It polls on timers, not
 * animation frames: the page is not painted while a view transition waits for its update.
 */
function landed(): Promise<void> {
  return new Promise((done) => {
    const t0 = performance.now();
    const look = () => {
      const dt = performance.now() - t0;
      const ready = location.pathname.startsWith('/p/') && !!document.querySelector('.s-convo .s-composer .k-composer');
      const first = !!document.querySelector('.s-thread .k-trail__first, .s-thread .k-msg--you');
      if ((ready && (first || dt > FIRST_MS)) || dt > WAIT_MS) done(); else window.setTimeout(look, 16);
    };
    look();
  });
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Opens the project (`go`: the navigation) from Home's composer `from`, as the header says. Resolves once the new page is drawn (or the wait is over). */
export async function enterProject(go: () => void, from: Element | null): Promise<void> {
  const html = document.documentElement;
  const end = () => { unname(); delete html.dataset.enter; };
  if (typeof document.startViewTransition !== 'function') {
    html.dataset.enter = 'fallback';   // (frame.css: the workspace fades and grows in as it is drawn)
    go();
    await landed();
    window.setTimeout(end, 450);
    return;
  }
  const glide = !reduced();
  html.dataset.enter = glide ? 'glide' : 'fade';
  if (glide && from) {
    if (document.activeElement instanceof HTMLElement && from.contains(document.activeElement)) document.activeElement.blur();   // (the words fly without the text cursor in them)
    name(from, NAMES.composer);
    name(from.querySelector('.s-fr-field'), NAMES.words);
  }
  try {
    const t = document.startViewTransition(async () => {
      unname();   // Home's snapshot is taken: its names go, so no name is on two elements in the new page
      go();
      await landed();
      if (!glide) return;
      name(document.querySelector('.s-convo .s-composer .k-composer'), NAMES.composer);
      name(document.querySelector('.s-thread .k-trail__first, .s-thread .k-msg--you'), NAMES.words);
      name(document.querySelector('.s-body > .s-panel'), NAMES.panel);
    });
    await t.updateCallbackDone.catch(() => {});
    void t.finished.catch(() => {}).finally(end);
  } catch {
    end();
    go();
  }
}
