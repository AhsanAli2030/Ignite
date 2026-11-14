/**
 * The words beside the creature: Cinder's say tag (design/kiln/tools/cinder-runtime.js, "what it says"), with the same rules. One line at a
 * time, the newest waiting line wins, `asked` is said at once, nothing over typing, a hint is said once ever, a line that cannot be
 * shown within 3 s is stale. The tag is `.k-cinder-says` (kiln.css) inside one `role="status"` region, outside the aria-hidden layer.
 * A spoken line (`voice`) takes the tag too, and its words appear as they are spoken.
 */
export interface SayOpts { ms?: number; once?: string; asked?: boolean }
export interface Voice {
  /** How much of the line has been spoken, 0 to 1: the words up to there are on. */
  progress(p: number): void;
  /** The line is over (it was cut off: it goes at once; else it stays a moment, then goes). */
  end(cut: boolean): void;
}
export interface TagPlace {
  /** Where the middle of the body is. */
  x: number;
  y: number;
  /** Half its width, and the right-hand limit of the pane it is in. */
  half: number;
  lim: number;
  /** The creature is in the air, in a hand or out of sight: the tag steps out (opacity only). */
  out: boolean;
}

const SAID = 'kiln-cinder-said', BREATH = 500, GAP = 6, WAIT = 3000, LINGER = 1400;

export function createSays(deps: { /** There is someone to see it: the layer is up and the tab is visible. */ audience(): boolean; /** A text field with something in it has the focus. */ typing(): boolean }) {
  const region = document.createElement('div');
  region.className = 'k-cinder-says-region'; region.setAttribute('role', 'status');   // there before the first line, so a line that arrives is announced
  document.body.appendChild(region);
  let tag: HTMLElement | null = null, tagW = 0, tagH = 0, tagTimer: ReturnType<typeof setTimeout> | undefined, at: TagPlace | null = null;
  let next: { text: string; ms?: number; once?: string } | null = null, start: { ms: number; once?: string; until: number } | null = null, words: HTMLElement[] = [], spoken = false;

  const said = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SAID) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const out = (t: HTMLElement | null) => { if (t) { t.setAttribute('data-shown', 'no'); t.removeAttribute('data-cinder-says'); setTimeout(() => t.remove(), 160); } };   // out over 120 ms (kiln.css), then gone

  function place() {
    if (!tag || !at) return;
    if (at.out) { if (tag.getAttribute('data-shown') !== 'no') tag.setAttribute('data-shown', 'no'); return; }
    if (start && Date.now() >= start.until) { end(true); return; }   // it waited too long to be shown: dropped, never said, no hint used
    const right = at.x + at.half + GAP + tagW <= at.lim - 8;
    tag.setAttribute('data-side', right ? 'right' : 'left');
    tag.style.transform = `translate3d(${Math.round(right ? at.x + at.half + GAP : at.x - at.half - GAP - tagW)}px,${Math.round(at.y - tagH / 2)}px,0)`;
    if (tag.getAttribute('data-shown') !== '') tag.setAttribute('data-shown', '');
    if (start) {   // the first time it is shown: a hint counts as said, and the line's time begins
      const go = start; start = null;
      if (go.once) try { localStorage.setItem(SAID, JSON.stringify(said().concat(go.once))); } catch { /* said again next time: no harm */ }
      clearTimeout(tagTimer);
      tagTimer = setTimeout(() => end(false), go.ms);
    }
  }

  /** The line has been said (it goes out and the one that waited comes after a breath), or, stale: it was never shown, so it is simply gone and the next starts at once. */
  function end(stale: boolean) {
    clearTimeout(tagTimer);
    if (!tag) return;
    const t = tag, waiting = next; tag = null; next = null; start = null; words = []; spoken = false;
    if (stale) t.remove(); else out(t);
    if (waiting) tagTimer = setTimeout(() => say(waiting.text, { ms: waiting.ms, once: waiting.once }), stale ? 0 : BREATH);
  }

  function make(): HTMLElement {
    clearTimeout(tagTimer);
    tag?.remove();
    const t = document.createElement('div');
    t.className = 'k-cinder-says'; t.setAttribute('data-cinder-says', ''); t.setAttribute('data-shown', 'no');
    return t;
  }
  function show(t: HTMLElement) { tag = t; region.appendChild(t); tagW = t.offsetWidth; tagH = t.offsetHeight; }

  function say(text: string, o: SayOpts = {}) {
    if (!deps.audience() || (deps.typing() && !o.asked)) return;
    if (o.once && said().includes(o.once)) return;
    if (tag && !o.asked) { next = { text, ms: o.ms, once: o.once }; return; }
    if (o.asked) next = null;
    const t = make(); t.textContent = text; words = []; spoken = false;
    show(t);
    start = { ms: o.ms ?? Math.max(2600, 1400 + text.length * 70), once: o.once, until: Date.now() + WAIT };   // about 14 characters a second, after a beat to find it
    tagTimer = setTimeout(() => end(true), WAIT);
    place();
  }

  /** A spoken line takes the tag at once. Every word is in it from the start (the tag has its whole size, and assistive technology reads the line), and each appears as it is said. */
  function voice(text: string): Voice | null {
    if (!deps.audience()) return null;
    next = null; start = null;
    const t = make();
    words = text.split(/\s+/).filter(Boolean).map((w, i, all) => {
      const s = document.createElement('span'); s.className = 'k-creature__w'; s.setAttribute('data-off', ''); s.textContent = w;
      t.append(s); if (i < all.length - 1) t.append(' ');
      return s;
    });
    spoken = true;
    show(t);
    const mine = t, weights = words.map((w) => w.textContent!.length + 2 + (/[.,;:!?]$/.test(w.textContent!) ? 4 : 0)), total = weights.reduce((a, b) => a + b, 0);
    place();
    return {
      progress(p) {
        let acc = 0;
        words.forEach((w, i) => { const on = acc < p * total; acc += weights[i]; if (on) w.removeAttribute('data-off'); else w.setAttribute('data-off', ''); });
      },
      end(cut) {
        if (tag !== mine) return;
        clearTimeout(tagTimer);
        if (cut) { end(false); return; }
        words.forEach((w) => w.removeAttribute('data-off'));
        tagTimer = setTimeout(() => { if (tag === mine) end(false); }, LINGER);
      },
    };
  }

  return {
    say, voice,
    /** The page it talked about is gone: the line is out and nothing waits. */
    hush() { clearTimeout(tagTimer); next = null; start = null; words = []; spoken = false; const t = tag; tag = null; out(t); },
    /** Called in the frame that places the body, so the tag is never a frame behind. */
    place(p: TagPlace) { at = p; place(); },
    /** A line is up (said or spoken). */
    get up() { return !!tag; },
    get spoken() { return spoken; },
    dispose() { clearTimeout(tagTimer); tag?.remove(); region.remove(); },
  };
}
export type Says = ReturnType<typeof createSays>;
