/**
 * The generator's colour arithmetic (src/app/emit/colour.ts) gives the website kit's answers (studio/shared/src/site/look.ts), and
 * the status colours it makes readable are the ones the app template really sets.
 *
 *   bun tools/modctl/test/app/colour-parity.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as site from '../../../../studio/shared/src/site/look';
import * as here from '../../src/app/emit/colour';
import { STATUS_COLOURS } from '../../src/app/emit/web';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const hex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
let seed = 7;
const next = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
const palettes = Array.from({ length: 300 }, () => ({ canvas: hex(next()), surface: hex(next()), ink: hex(next()), muted: hex(next()), accent: hex(next()), accentInk: hex(next()), rule: hex(next()) }));
let bad = 0;
const same = (what: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log(`DIFFERS ${what}: ${JSON.stringify(a).slice(0, 200)} vs ${JSON.stringify(b).slice(0, 200)}`); } };
for (const p of palettes) {
  same('markTokens', here.markTokens(p), site.markTokens(p as never));
  same('contrast', here.contrast(p.ink, p.canvas), site.contrast(p.ink, p.canvas));
  same('mixColours', here.mixColours(p.accent, p.canvas, 37), site.mixColours(p.accent, p.canvas, 37));
  same('labDistance', here.labDistance(p.accent, p.rule), site.labDistance(p.accent, p.rule));
  same('readableColour', here.readableColour(p.accent, p.ink, [p.canvas, p.surface], 4.5), site.readableColour(p.accent, p.ink, [p.canvas, p.surface], 4.5));
}
const css = readFileSync(join(ROOT, 'apps/web/src/app/globals.css'), 'utf8');
const [light, dark] = [css.slice(css.indexOf(':root'), css.indexOf('.dark {')), css.slice(css.indexOf('.dark {'))];
for (const [mode, block] of [['light', light], ['dark', dark]] as const) {
  for (const [tone, [colour]] of Object.entries(STATUS_COLOURS[mode])) {
    const found = new RegExp(`--${tone}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
    same(`template --${tone} (${mode})`, found, colour);
  }
}
console.log(bad ? `${bad} differ` : `colour parity ok (${palettes.length} palettes)`);
process.exit(bad ? 1 : 0);
