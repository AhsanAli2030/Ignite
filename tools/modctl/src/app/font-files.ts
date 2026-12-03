/**
 * A generated app's or website's Google fonts, downloaded by Studio and served by the app itself (`next/font/local`), not fetched by Next at compile time
 * (`next/font/google`).
 *
 * Why: Google sometimes serves a font from an address made on the fly (`fonts.gstatic.com/l/font?kit=…&skey=…&v=…`, a variable font asked for at fixed
 * weights, IBM Plex Sans on 2026-12-03). Turbopack's Google-font loader (Next 16.2.6) reads the font's address from a query string and splits it on `&`, so
 * the whole site answered 500 ("next/font/google queries have exactly one entry"), and stayed broken: the bad stylesheet was cached in `.next/dev`. Downloaded
 * here, any address is just a file.
 *
 *   prepareFonts(defs)    async: each font's latin files into the store (once per font, shared by every project on this machine)
 *   storedFonts(google)   sync: the stored files of a font, or null (then the generator writes `next/font/google`, as before)
 *   copyFonts(…)          sync: a font's files into a project, and the `src` list `next/font/local` takes
 *
 * The store: `node_modules/.cache/studio-fonts` at the repo's root (`STUDIO_FONT_STORE`), a `<Google_Name>.json` list and its `.woff2` files.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FontDef } from './fonts';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const FONT_STORE = process.env.STUDIO_FONT_STORE || path.join(REPO, 'node_modules', '.cache', 'studio-fonts');
/** A current Chrome: Google answers it with woff2 files. */
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT_MS = 20_000;

export type StoredFile = { file: string; weight: string; style: string };
type FontData = Record<string, { weights: string[]; styles: string[]; axes?: { tag: string; min: number; max: number }[] }>;

let fontData: FontData | null = null;
/** Next's own list of Google's fonts (their weights and axes): what `next/font/google` itself asks Google with. */
function dataOf(family: string) {
  if (!fontData) {
    // (next is a dependency of the apps and the kit, not of the repo's root: asked from where it is installed)
    for (const from of ['studio/sitekit', 'apps/web', 'template/web', 'studio/web', '.']) {
      try {
        const req = createRequire(path.join(REPO, from, 'package.json'));
        fontData = JSON.parse(readFileSync(req.resolve('next/dist/compiled/@next/font/dist/google/font-data.json'), 'utf8')) as FontData;
        break;
      } catch { /* the next place */ }
    }
    fontData ??= {};
  }
  return fontData[family];
}

const familyOf = (google: string) => google.replace(/_/g, ' ');
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_');

/** The stylesheet address `next/font/google` would ask for: its listed weights, else its whole weight range (a variable font), else the family alone. */
export function cssUrlOf(def: FontDef): string {
  const family = familyOf(def.google);
  const q = encodeURIComponent(family).replace(/%20/g, '+');
  const wght = dataOf(family)?.axes?.find((a) => a.tag === 'wght');
  const spec = def.weight?.length ? `:wght@${[...def.weight].sort((a, b) => Number(a) - Number(b)).join(';')}` : wght ? `:wght@${wght.min}..${wght.max}` : '';
  return `https://fonts.googleapis.com/css2?family=${q}${spec}&display=swap`;
}

/** The latin faces of a stylesheet: each one's weight (a range for a variable font), style, and file address (any shape). */
export function latinFaces(css: string): { weight: string; style: string; url: string }[] {
  const out: { weight: string; style: string; url: string }[] = [];
  const re = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (m[1] !== 'latin') continue;
    const body = m[2];
    const url = /src:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(body)?.[1];
    const weight = /font-weight:\s*([\d ]+);/.exec(body)?.[1].trim() ?? '400';
    const style = /font-style:\s*(\w+)/.exec(body)?.[1] ?? 'normal';
    if (url && !out.some((f) => f.weight === weight && f.style === style)) out.push({ weight, style, url });
  }
  // one file Google serves for several weights (a variable font asked for at fixed weights): kept once, for the range of them
  const merged: typeof out = [];
  for (const f of out) {
    const same = merged.find((m) => m.url === f.url && m.style === f.style);
    if (!same) { merged.push({ ...f }); continue; }
    const all = [...same.weight.split(' '), ...f.weight.split(' ')].map(Number);
    same.weight = `${Math.min(...all)} ${Math.max(...all)}`;
  }
  return merged;
}

const listOf = (google: string) => path.join(FONT_STORE, `${safe(google)}.json`);

/** A font's stored files (all of them there), or null. */
export function storedFonts(google: string): StoredFile[] | null {
  try {
    const list = JSON.parse(readFileSync(listOf(google), 'utf8')) as StoredFile[];
    return list.length && list.every((f) => existsSync(path.join(FONT_STORE, f.file))) ? list : null;
  } catch { return null; }
}

/** Downloads each font not stored yet (its latin files). A font that can't be had is left out: its project loads it from Google, as before. */
export async function prepareFonts(defs: (FontDef | undefined)[], log: (line: string) => void = () => {}): Promise<void> {
  const fonts = [...new Map(defs.filter((d): d is FontDef => !!d).map((d) => [d.google, d])).values()];
  await Promise.all(fonts.map(async (def) => {
    if (storedFonts(def.google)) return;
    try {
      const res = await fetch(cssUrlOf(def), { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`the stylesheet answered ${res.status}`);
      const faces = latinFaces(await res.text());
      if (!faces.length) throw new Error('no latin faces in its stylesheet');
      mkdirSync(FONT_STORE, { recursive: true });
      const list: StoredFile[] = [];
      for (const f of faces) {
        const r = await fetch(f.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!r.ok) throw new Error(`a font file answered ${r.status}`);
        const file = `${safe(def.google)}-${f.weight.replace(' ', '-')}-${f.style}.woff2`;
        writeFileSync(path.join(FONT_STORE, file), Buffer.from(await r.arrayBuffer()));
        list.push({ file, weight: f.weight, style: f.style });
      }
      writeFileSync(listOf(def.google), JSON.stringify(list, null, 2));
      log(`fonts: ${familyOf(def.google)} downloaded (${list.length} file${list.length === 1 ? '' : 's'})`);
    } catch (e) {
      log(`fonts: ${familyOf(def.google)} couldn't be downloaded (${(e as Error).message}); it loads from Google`);
    }
  }));
}

/**
 * A stored font's files copied into `dir` (a project's folder), and the `src` list `next/font/local` takes, its paths relative to the file that loads them
 * (`fromDir`). Null when the font isn't stored.
 */
export function copyFonts(google: string, dir: string, fromDir: string): { path: string; weight: string; style: string }[] | null {
  const list = storedFonts(google);
  if (!list) return null;
  mkdirSync(dir, { recursive: true });
  return list.map((f) => {
    const to = path.join(dir, f.file);
    if (!existsSync(to)) copyFileSync(path.join(FONT_STORE, f.file), to);
    const rel = path.relative(fromDir, to).split(path.sep).join('/');
    return { path: rel.startsWith('.') ? rel : `./${rel}`, weight: f.weight, style: f.style };
  });
}

/** One `next/font/local` declaration: the same variable and display as the Google one it replaces, its generic family as the fallback. */
export function localFontDecl(name: string, src: { path: string; weight: string; style: string }[], variable: string, generic: FontDef['generic'], exported: boolean): string {
  const files = src.map((f) => `{ path: '${f.path}', weight: '${f.weight}', style: '${f.style}' }`).join(', ');
  return `${exported ? 'export ' : ''}const ${name} = localFont({ src: [${files}], variable: '${variable}', display: 'swap', fallback: ['${generic === 'cursive' ? 'cursive' : generic}'] });\n`;
}
