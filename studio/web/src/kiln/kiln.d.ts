/** `window.Kiln`, from public/kiln/bundle.js (loaded before hydration by <KilnScript/>). Reference: studio/design/kiln/project/README.md. */

type CinderMood = 'idle' | 'listening' | 'working' | 'done' | 'help' | 'asleep';

interface KilnCinderLive {
  /** Hop onto el's top edge and work there; resolves when it lands (false if a newer trip replaced it). */
  work(el: Element, opts?: { mood?: CinderMood }): Promise<boolean>;
  /** Go back home and stop following. */
  home(): Promise<boolean>;
  /** Already sitting on el, no hop. */
  sit(el: Element): void;
  /** Keep perching on the current match; follow(null) stops. */
  follow(target: string | Element | (() => Element | null) | null, opts?: { mood?: CinderMood }): void;
  mood(mood: CinderMood): void;
  /** Resolves when the reaction is finished. */
  react(kind: 'nod' | 'delight' | 'startle' | 'done'): Promise<boolean>;
  attend(el: Element, ms?: number): void;
  dozeAfter: number;
  state(): { x: number; y: number; mode: string; mood: CinderMood; pose: string; perch: Element | null; work: Element | null; shown: boolean; busy: boolean; hover: boolean };
}

interface KilnThing {
  ref: string;
  name: string;
  kind: 'person' | 'page' | 'record';
  icon?: string;
  tech?: string;
  /** Lower-case words that name it. */
  words: string[];
}

interface KilnWriteOptions {
  things: KilnThing[];
  /** Markup for a new, empty sentence piece in a section's list. */
  make(lines: HTMLElement): string;
  /** A changed sentence was left (was: its markup before, '' when new; linked: the mentions Studio just made). */
  leave?(piece: HTMLElement, was: string, linked: HTMLElement[]): void;
  removed?(lines: HTMLElement): void;
  name?(text: string): void;
  picked?(ref: string): void;
}

interface KilnWrite {
  (doc: HTMLElement, options: KilnWriteOptions): { link: (...args: unknown[]) => unknown; render: (text: string) => string; plain: (text: string) => string; things: KilnThing[] };
  /** '[[shown words|ref]]' becomes a mention. Needs no mount. */
  render(text: string): string;
  plain(text: string): string;
}

interface KilnRuntime {
  version: 3;
  icons: string[];
  /** Markup of an icon, for strings built in script. */
  icon(name: string, className?: string): string;
  sprite(): void;
  /** In-place state swap on a button (Approve to Approved). */
  swap(button: Element, html: string): void;
  /** Light copy of a specimen's dark pane. */
  spec(): void;
  /** Binds the [data-tip] tooltips; the runtime already did at boot. */
  tooltips(): void;
  write: KilnWrite;
  cinder: {
    mount(el: Element): unknown;
    all(root?: Element): void;
    settle(el: Element): void;
    live(options?: { home?: string; scale?: 2 | 3; dozeAfter?: number }): KilnCinderLive;
  };
}

interface Window {
  Kiln: KilnRuntime;
}
