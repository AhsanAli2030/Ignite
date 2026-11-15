/**
 * The model studio: a 3D model looked at the way the site will show it. One headless Chrome (SwiftShader WebGL) runs a
 * page (model-studio-page.ts, bundled here with the kit's own three.js and core) that loads a GLB and:
 *   - lists what it is made of: materials, meshes, triangles, its own variants, its size;
 *   - renders it from the fixed views (and its poster), with a grid for placing hotspots by eye;
 *   - lights each material in turn (which part is the upper, which the sole), and shows each variant and look;
 *   - turns a point picked on a render into the point on its surface.
 *
 *   bun studio/builder/src/site/model-studio.ts <file.glb> [outDir]    renders it all into outDir
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelView } from 'studio-shared';
import { chromium, type Browser, type Page } from 'playwright-core';
import { CHROME } from '../shoot.ts';
import { KIT_DIR } from './common.ts';

/** The few Bun APIs used here (the builder runs on Bun; its types aren't installed). */
type BunPlugin = { name: string; setup(b: { onResolve(o: { filter: RegExp }, f: (a: { path: string }) => { path: string }): void }): void };
declare const Bun: {
  build(o: { entrypoints: string[]; target: 'browser'; minify: boolean; plugins: BunPlugin[] }): Promise<{ success: boolean; logs: unknown[]; outputs: { text(): Promise<string> }[] }>;
  serve(o: { port: number; hostname: string; fetch(req: Request): Response }): { port: number; stop(force?: boolean): void };
  file(p: string): Blob;
};
const HERE = path.dirname(fileURLToPath(import.meta.url));

export type ModelInfo = { materials: string[]; meshes: number; triangles: number; variants: string[]; size: [number, number, number]; radius: number };
export type Paint = Record<string, { color?: string; finish?: string }>;

const THREE_DIR = path.join(KIT_DIR, 'node_modules', 'three');
let bundle: Promise<string> | null = null;

/** The page's script: built once per process, three.js resolved from the kit (the builder has none of its own). */
function script(): Promise<string> {
  bundle ??= (async () => {
    const out = await Bun.build({
      entrypoints: [path.join(HERE, 'model-studio-page.ts')],
      target: 'browser',
      minify: false,
      plugins: [{
        name: 'kit-three',
        setup(b) {
          b.onResolve({ filter: /^three(\/.*)?$/ }, (a: { path: string }) => {
            const rest = a.path.slice('three'.length);
            if (!rest) return { path: path.join(THREE_DIR, 'build', 'three.module.js') };
            return { path: path.join(THREE_DIR, rest.slice(1)) };
          });
        },
      }],
    });
    if (!out.success) throw new Error(`model studio page didn't build: ${out.logs.map((l) => String(l)).join('; ').slice(0, 400)}`);
    return out.outputs[0].text();
  })();
  return bundle;
}

let server: ReturnType<typeof Bun.serve> | null = null;
/** Files the page may load, by token: nothing else on disk is served. */
const files = new Map<string, string>();

async function serve() {
  if (server) return server;
  const js = await script();
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === '/') return new Response('<!doctype html><meta charset="utf-8"><body style="margin:0;background:transparent"><script type="module" src="/page.js"></script>', { headers: { 'Content-Type': 'text/html' } });
      if (u.pathname === '/page.js') return new Response(js, { headers: { 'Content-Type': 'text/javascript' } });
      const f = files.get(u.pathname.slice(1));
      if (f) return new Response(Bun.file(f));
      // the finishes' detail maps, for a painted look
      const fin = /^\/media\/finishes\/([a-z-]+)\/normal\.jpg$/.exec(u.pathname);
      if (fin) return new Response(Bun.file(path.join(KIT_DIR, 'public', 'media', 'finishes', fin[1], 'normal.jpg')));
      return new Response('not here', { status: 404 });
    },
  });
  return server;
}

let browser: Promise<Browser> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let open = 0;

function chrome(): Promise<Browser> {
  browser ??= chromium.launch({
    executablePath: CHROME, headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  return browser;
}

/** Shuts Chrome and the little server once nothing has used them for a while. */
function release() {
  open = Math.max(0, open - 1);
  if (idle) clearTimeout(idle);
  if (open) return;
  idle = setTimeout(async () => {
    if (open) return;
    const b = browser;
    browser = null;
    server?.stop(true);
    server = null;
    await (await b)?.close().catch(() => {});
  }, 30_000);
  idle.unref?.();
}

export interface ModelStudio {
  info: ModelInfo;
  /** Every view (webp) and the poster (png), as bytes. */
  views(size?: number): Promise<Record<string, Buffer>>;
  grids(size?: number): Promise<Record<string, Buffer>>;
  masks(size?: number): Promise<{ name: string; image: Buffer }[]>;
  variants(size?: number): Promise<{ name: string; image: Buffer }[]>;
  look(look: { variant?: string; paint?: Paint }, size?: number): Promise<Buffer>;
  /** Keeps a look on the model for what is drawn next (the parts, the turn); null for its own colours. */
  wear(look: { variant?: string; paint?: Paint } | null): Promise<void>;
  resolve(points: { view: ModelView; x: number; y: number }[]): Promise<({ point: [number, number, number]; normal: [number, number, number] } | null)[]>;
  dots(view: ModelView, points: { n: number; point: [number, number, number] }[], size?: number): Promise<Buffer>;
  /** The model as parts, each rendered alone from one camera: see model-studio-page.ts `parts`. */
  parts(size?: number, view?: ModelView, max?: number): Promise<{ whole: Buffer; parts: (Omit<CutPart, 'file'> & { image: Buffer })[] }>;
  /** A full turn, `frames` stills on nothing. */
  turn(frames?: number, size?: number): Promise<Buffer[]>;
  close(): Promise<void>;
}

/** One part of a model taken apart (written into models/<key>/cut/parts.json). */
export interface CutPart {
  file: string;
  meshes: string[];
  materials: string[];
  /** Its box on the frame, 0 to 1: [x, y, w, h]. */
  box: [number, number, number, number];
  /** Where a leader line starts on it, 0 to 1 of the frame. */
  anchor: [number, number];
  /** Where it goes when the model comes apart: across and down the frame (fractions of it), and towards the camera (of the model's radius). */
  out: [number, number, number];
  near: number;
}

const bytes = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

/** Opens a GLB in the studio. Close it when done. */
export async function openModel(glb: string, size = 1024): Promise<ModelStudio> {
  const s = await serve();
  open++;
  if (idle) clearTimeout(idle);
  let page: Page | null = null;
  const token = `${crypto.randomUUID()}.glb`;
  files.set(token, glb);
  try {
    const ctx = await (await chrome()).newContext({ viewport: { width: 800, height: 800 } });
    page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${s.port}/`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 }).catch(() => { throw new Error(`model studio didn't start: ${errors.join('; ').slice(0, 300)}`); });
    const p = page;
    const info = (await p.evaluate(([url, n]) => (window as never as { studio: { load: (u: string, n: number) => Promise<ModelInfo> } }).studio.load(url as string, n as number), [`/${token}`, size] as const)) as ModelInfo;
    const call = <T>(fn: string, ...args: unknown[]) => p.evaluate(([f, a]) => ((window as never as { studio: Record<string, (...x: unknown[]) => unknown> }).studio[f as string](...(a as unknown[]))), [fn, args] as const) as Promise<T>;
    const toBytes = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, bytes(v)]));
    return {
      info,
      views: async (n = size) => toBytes(await call<Record<string, string>>('views', n)),
      grids: async (n = 768) => toBytes(await call<Record<string, string>>('grids', n)),
      masks: async (n = 384) => (await call<{ name: string; image: string }[]>('masks', n)).map((m) => ({ name: m.name, image: bytes(m.image) })),
      variants: async (n = 384) => (await call<{ name: string; image: string }[]>('variants', n)).map((m) => ({ name: m.name, image: bytes(m.image) })),
      look: async (look, n = 384) => bytes(await call<string>('look', look, n, '/media/finishes')),
      wear: async (look) => { await call<boolean>('wear', look, '/media/finishes'); },
      resolve: (points) => call('resolve', points),
      dots: async (view, points, n = 640) => bytes(await call<string>('dots', view, points, n)),
      parts: async (n = 1200, view = 'three-quarter', max = 8) => {
        const r = await call<{ whole: string; parts: (Omit<CutPart, 'file'> & { image: string })[] }>('parts', n, view, max);
        return { whole: bytes(r.whole), parts: r.parts.map((p) => ({ ...p, image: bytes(p.image) })) };
      },
      turn: async (frames = 48, n = 900) => (await call<string[]>('turn', frames, n)).map(bytes),
      close: async () => {
        files.delete(token);
        await ctx.close().catch(() => {});
        release();
      },
    };
  } catch (e) {
    files.delete(token);
    await page?.context().close().catch(() => {});
    release();
    throw e;
  }
}

/** Writes a model's views and poster into `dir`: views/<view>.webp and poster.png. Returns their file names. */
export async function renderInto(studio: ModelStudio, dir: string): Promise<{ poster: string; views: Record<string, string> }> {
  const shots = await studio.views();
  mkdirSync(path.join(dir, 'views'), { recursive: true });
  const views: Record<string, string> = {};
  for (const [k, v] of Object.entries(shots)) {
    if (k === 'poster') continue;
    writeFileSync(path.join(dir, 'views', `${k}.webp`), v);
    views[k] = `views/${k}.webp`;
  }
  writeFileSync(path.join(dir, 'poster.png'), shots.poster);
  return { poster: 'poster.png', views };
}

/**
 * Writes a model taken apart into `dir`/cut: whole.webp, parts/<n>.webp and parts.json (farthest part first). For a
 * 3D parallax page, which has no WebGL: the parts are pictures moved in CSS depth.
 */
export async function renderCut(studio: ModelStudio, dir: string, size = 1200): Promise<CutPart[]> {
  const { whole, parts } = await studio.parts(size);
  const out = path.join(dir, 'cut');
  mkdirSync(path.join(out, 'parts'), { recursive: true });
  writeFileSync(path.join(out, 'whole.webp'), whole);
  const list: CutPart[] = parts.map(({ image, ...p }, i) => {
    writeFileSync(path.join(out, 'parts', `${i}.webp`), image);
    return { file: `parts/${i}.webp`, ...p };
  });
  writeFileSync(path.join(out, 'parts.json'), JSON.stringify(list, null, 2));
  return list;
}

/** Writes a full turn into `dir`/turn: <n>.webp at full size, and m<n>.webp at half for phones. */
export async function renderTurn(studio: ModelStudio, dir: string, frames = 48, size = 960): Promise<{ frames: number; size: number }> {
  const out = path.join(dir, 'turn');
  mkdirSync(out, { recursive: true });
  const big = await studio.turn(frames, size);
  big.forEach((b, i) => writeFileSync(path.join(out, `${i}.webp`), b));
  const small = await studio.turn(frames, Math.round(size / 2));
  small.forEach((b, i) => writeFileSync(path.join(out, `m${i}.webp`), b));
  return { frames, size };
}

if (import.meta.main) {
  const [glb, out = path.join(process.cwd(), 'model-studio-out')] = process.argv.slice(2);
  if (!glb) throw new Error('usage: model-studio.ts <file.glb> [outDir]');
  readFileSync(glb);
  const t = Date.now();
  const st = await openModel(path.resolve(glb));
  console.log(JSON.stringify(st.info));
  await renderInto(st, out);
  for (const [k, v] of Object.entries(await st.grids())) writeFileSync(path.join(out, `grid-${k}.webp`), v);
  for (const m of await st.masks()) writeFileSync(path.join(out, `mask-${m.name.replace(/[^\w-]+/g, '_')}.webp`), m.image);
  for (const m of await st.variants()) writeFileSync(path.join(out, `variant-${m.name.replace(/[^\w-]+/g, '_')}.webp`), m.image);
  const hits = await st.resolve([{ view: 'side', x: 0.5, y: 0.5 }, { view: 'front', x: 0.02, y: 0.02 }]);
  console.log('resolve', JSON.stringify(hits));
  const ok = hits.flatMap((h, i) => (h ? [{ n: i + 1, point: h.point }] : []));
  writeFileSync(path.join(out, 'dots-side.webp'), await st.dots('side', ok));
  const cut = await renderCut(st, out);
  console.log('parts', JSON.stringify(cut.map((p) => ({ meshes: p.meshes.length, out: p.out, anchor: p.anchor }))));
  console.log('turn', JSON.stringify(await renderTurn(st, out, 24, 640)));
  await st.close();
  console.log(`done in ${Date.now() - t} ms → ${out}`);
  process.exit(0);
}
