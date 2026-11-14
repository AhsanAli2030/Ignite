export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

let rm: MediaQueryList | null = null;
/** The person asked for reduced motion. Read live: the setting can change while the page is open. */
export const reduced = () => (rm ??= matchMedia('(prefers-reduced-motion: reduce)')).matches;

/** Eases `c` toward `t` at `rate` per second: frame-rate independent and always from the live value, so a change mid-move just re-targets. Reduced motion: there at once. */
export const damp = (c: number, t: number, rate: number, dt: number) => (reduced() ? t : lerp(c, t, 1 - Math.exp(-rate * dt)));
