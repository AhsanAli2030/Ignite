/**
 * The browser runtime's engine (docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md, Phase 2):
 * a generated app (web + API + file database) or website runs in a WebContainer in this tab, on this computer.
 *
 *   1. the project's kit (its packages, as WebContainer snapshots) — built once per set of packages on the server, then
 *      kept in the browser's Cache Storage, so the next visit downloads nothing
 *   2. the project's own files (an app's web source and built API; a website's source)
 *   3. an app's database, as the last saved file (PGlite's dump), restored when the API starts
 *   4. the servers started: the API on :3001, the web on :3000 (its /apis calls go to the API inside the container)
 *
 * Saving asks the API for a dump of its database (a request file it watches) and uploads it.
 */
import { WebContainer, type WebContainerProcess } from '@webcontainer/api';
import { renewSession } from '@/lib/services/session';
import { apiUrl } from '@/lib/studio/api';

export type Manifest = {
  kind: 'app' | 'site';
  unsupported: string | null;
  kit: string;
  chunks: Record<string, { file: string; bytes: number; gz: number }[]> | null;
  building: boolean;
  buildError: string | null;
  hasSave: boolean;
  /** Its web side built for production on the server for this version (`next start`, nothing compiled here); `prebuilding`: that build under way. */
  prebuilt?: boolean;
  prebuilding?: boolean;
};

type Tree = { [name: string]: { directory: Tree } | { file: { contents: string } | { b64: string } } };
type MountTree = { [name: string]: { directory: MountTree } | { file: { contents: string | Uint8Array } } };

const CACHE = 'studio-runtime-kits-v1';
const API_PORT = 3001;
const WEB_PORT = 3000;
/** Next's compiler for WebAssembly, installed in the kit (a WebContainer can't load the native one, and the download fails often). */
const NEXT_WASM = { NEXT_TEST_WASM: '1', NEXT_TEST_WASM_DIR: 'node_modules/@next/swc-wasm-nodejs', NEXT_TELEMETRY_DISABLED: '1' };

const get = async (path: string, init?: RequestInit) => {
  const sentAt = Date.now();
  let res = await fetch(apiUrl(path), { credentials: 'include', cache: 'no-store', ...init });
  // the session lapses while a kit builds (minutes): renewed once, as everywhere in Studio (session.ts)
  if (res.status === 401 && (await renewSession(sentAt)) === 'renewed') res = await fetch(apiUrl(path), { credentials: 'include', cache: 'no-store', ...init });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error((body as { message?: string } | null)?.message ?? `Studio answered ${res.status}`);
  }
  return res;
};

export const fetchManifest = async (slug: string): Promise<Manifest> => (await get(`/studio/runtime/${slug}`)).json();
/** The app the sandbox still serves: its database as it is this moment becomes the newest save (what the browser copy loads). */
export const snapshot = async (slug: string) => (await get(`/studio/runtime/${slug}/snapshot`, { method: 'POST' })).json() as Promise<{ saved: string | null }>;
/** The browser copy runs now: the sandbox that served the app stops. */
export const handover = async (slug: string) => (await get(`/studio/runtime/${slug}/handover`, { method: 'POST' })).json() as Promise<{ stopped: boolean }>;
export const buildKit = async (slug: string): Promise<Manifest> => (await get(`/studio/runtime/${slug}/kit`, { method: 'POST' })).json();
/** A tab still shows the sandbox's app: the sandbox is not paused under it. */
export const hold = (slug: string) => get(`/studio/runtime/${slug}/hold`, { method: 'POST' }).then(() => undefined, () => undefined);
type Chunks = NonNullable<Manifest['chunks']>;
type Kit = { kind: 'app' | 'site'; kit: string; chunks: Chunks | null };

/** One WebContainer per tab (the API allows no more): booted once, kept. */
let booting: Promise<WebContainer> | null = null;
/**
 * This tab's own name for its container's folder, kept for the tab's life (a reload keeps it, and so the app's address and who is signed
 * in there). The app's address is made from it: with one name for all, two tabs running the same project (the App tab and "Open in a new
 * tab") answered at one address, and a page of one reached the other's servers (a person signed in there was signed out here).
 */
function tabName(): string {
  try {
    let id = sessionStorage.getItem('studio-run-tab');
    if (!id) sessionStorage.setItem('studio-run-tab', (id = Math.random().toString(36).slice(2, 8)));
    return `project-${id}`;
  } catch {
    return `project-${Math.random().toString(36).slice(2, 8)}`;
  }
}
const boot = () => (booting ??= WebContainer.boot({ coep: 'credentialless', workdirName: tabName() }));
/** The container booted ahead (it takes seconds), while what it will run is still being asked for. */
export const warmUp = () => { void boot().catch(() => undefined); };

/** A kit chunk, from the browser's cache when it is there (chunks are named by content: never stale). */
async function chunk(kit: string, file: string): Promise<Uint8Array> {
  const url = apiUrl(`/studio/runtime/kits/${kit}/${file}`);
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  // (kept once, in Cache Storage above: the HTTP cache keeping a second copy of every chunk failed on the large ones, `net::ERR_CACHE_WRITE_FAILURE`, and the
  // download failed with it)
  const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
  if (!res.ok) throw new Error(`A package file could not be downloaded (${res.status})`);
  await cache?.put(url, res.clone()).catch(() => undefined);
  return new Uint8Array(await res.arrayBuffer());
}

function toMount(t: Tree): MountTree {
  const out: MountTree = {};
  for (const [name, v] of Object.entries(t)) {
    if ('directory' in v) out[name] = { directory: toMount(v.directory) };
    else out[name] = { file: { contents: 'b64' in v.file ? Uint8Array.from(atob(v.file.b64), (c) => c.charCodeAt(0)) : v.file.contents } };
  }
  return out;
}

export interface Running {
  url: string;
  save: () => Promise<{ savedAt: string; bytes: number }>;
  stop: () => void;
}

/** What runs in this tab's container now: stopped before another start (one container per tab, its ports reused). */
let current: Running | null = null;

/** The packages mounted in this tab's container (a kit's, by its name), and a mount under way. */
let mounted: string | null = null;
let mounting: Promise<void> | null = null;
const foldersOf = (kind: 'app' | 'site') => (kind === 'app' ? ['web', 'api'] : ['site']);

/** A kit's packages fetched (the browser's cache when they are there) and mounted, once: `said` hears each chunk arrive. */
function mountKit(kind: 'app' | 'site', kit: string, chunks: Chunks, said?: (done: number, total: number) => void): Promise<void> {
  if (mounted === kit) return Promise.resolve();
  const before = mounting ?? Promise.resolve();
  const p = before.catch(() => undefined).then(async () => {
    if (mounted === kit) return;
    const folders = foldersOf(kind);
    const total = folders.reduce((n, d) => n + (chunks[d]?.length ?? 0), 0);
    let done = 0;
    said?.(0, total);
    const parts: Record<string, Uint8Array[]> = {};
    const [wc] = await Promise.all([
      boot(),
      Promise.all(folders.map(async (d) => {
        parts[d] = await Promise.all((chunks[d] ?? []).map(async (c) => {
          const b = await chunk(kit, c.file);
          said?.(++done, total);
          return b;
        }));
      })),
    ]);
    mounted = null;
    // (another kind's, or an older kit's, packages go first)
    for (const d of ['web', 'api', 'site']) await wc.fs.rm(`${d}/node_modules`, { recursive: true, force: true }).catch(() => undefined);
    for (const d of folders) {
      await wc.fs.mkdir(`${d}/node_modules`, { recursive: true }); // a snapshot mounts into a folder that exists
      for (const part of parts[d]) await wc.mount(part, { mountPoint: `${d}/node_modules` });
    }
    mounted = kit;
  });
  mounting = p.finally(() => { if (mounting === p) mounting = null; });
  return p;
}

/**
 * Gets this tab ready to run a project before the project is ready to run (its first build still going): the container booted, its
 * kind's packages fetched and mounted. Starting it then only takes its own files and its servers. Quiet: nothing to show, nothing thrown.
 */
export async function warm(slug: string): Promise<void> {
  try {
    void boot().catch(() => undefined);
    const k = (await (await get(`/studio/runtime/${slug}/kit`)).json()) as Kit | null;
    if (k?.chunks) await mountKit(k.kind, k.kit, k.chunks);
  } catch { /* it is mounted when the project starts */ }
}

/**
 * Start the project in this tab. `say` reports each step; `logs` gets the servers' output lines. `beforeData`: run before an app's data
 * is fetched (the hand-over takes the running sandbox's data then, so it is as fresh as it can be): its website starts first, meanwhile.
 */
export async function start(slug: string, m: Manifest, say: (step: string) => void, logs: (line: string) => void, o: { beforeData?: () => Promise<unknown> } = {}): Promise<Running> {
  if (current) {
    current.stop();
    current = null;
    await new Promise((r) => setTimeout(r, 500));   // (its ports let go)
  }
  if (!m.chunks) throw new Error('The packages are not ready yet');
  const folders = foldersOf(m.kind);
  // the container and its packages (mounted already when the tab was warmed, or ran this kind before), and the project's own files
  const [wc, tree] = await Promise.all([
    boot(),
    get(`/studio/runtime/${slug}/tree`).then((r) => r.json() as Promise<Tree>),
    mountKit(m.kind, m.kit, m.chunks, (done, total) => say(`Loading packages (${done} of ${total})`)),
  ]);
  say('Loading the project');
  // (a project started in this tab before: its files go, its packages stay)
  for (const d of ['web', 'api', 'site']) {
    if (!folders.includes(d)) { await wc.fs.rm(d, { recursive: true, force: true }).catch(() => undefined); continue; }
    for (const e of await wc.fs.readdir(d).catch(() => [] as string[])) if (e !== 'node_modules') await wc.fs.rm(`${d}/${e}`, { recursive: true, force: true }).catch(() => undefined);
  }
  // (each folder's files beside its packages: mounted into the folder, as the packages' chunks are, so what is there stays)
  const own: Record<string, Tree> = m.kind === 'app' ? Object.fromEntries(Object.entries(tree).map(([d, v]) => [d, 'directory' in v ? v.directory : {}])) : { site: tree };
  for (const [d, files] of Object.entries(own)) {
    await wc.fs.mkdir(d, { recursive: true });
    await wc.mount(toMount(files), { mountPoint: d });
  }

  const procs: WebContainerProcess[] = [];
  const pipe = (p: WebContainerProcess, tag: string) =>
    p.output.pipeTo(new WritableStream({ write: (s) => { for (const l of String(s).split('\n')) if (l.trim()) logs(`[${tag}] ${l}`); } })).catch(() => undefined);
  const ready = new Promise<string>((resolve) => wc.on('server-ready', (port, url) => { if (port === WEB_PORT) resolve(url); }));
  // an app is running when its API answers too (its website alone answers every call with an error until then)
  const apiUp = new Promise<void>((resolve) => wc.on('server-ready', (port) => { if (port === API_PORT) resolve(); }));

  // the address Studio is opened by: the app's bridge answers only it (a website built for the browser on the server has it already)
  const studio = { NEXT_PUBLIC_STUDIO_ORIGIN: window.location.origin };
  if (m.kind === 'app') {
    // its website first (it waits for nothing), its API once its data is here
    say('Starting the website');
    // (built for production on the server: started, nothing compiled here; else compiled here as each page is opened)
    const web = await wc.spawn('node', ['node_modules/next/dist/bin/next', ...(m.prebuilt ? ['start'] : ['dev', '--webpack']), '-p', String(WEB_PORT)], {
      cwd: 'web',
      env: { ...NEXT_WASM, ...studio, NEXT_PUBLIC_API_URL: '', APP_API_PROXY: `http://localhost:${API_PORT}` },
    });
    pipe(web, 'web');
    procs.push(web);
    await o.beforeData?.().catch(() => undefined);
    say('Restoring the data');
    const data = new Uint8Array(await (await get(`/studio/runtime/${slug}/data`)).arrayBuffer());
    await wc.fs.mkdir('api/.runtime', { recursive: true });
    await wc.fs.writeFile('api/.runtime/load.tar.gz', data);
    say('Starting the API');
    const api = await wc.spawn('node', ['dist/main'], {
      cwd: 'api',
      env: { PORT: String(API_PORT), DATABASE_URL: 'pglite:./pgdata', PGLITE_LOAD: '.runtime/load.tar.gz', RUNTIME_DUMP_DIR: '.runtime', APP_RATE: 'off' },
    });
    pipe(api, 'api');
    procs.push(api);
  } else {
    say('Starting the website');
    const site = await wc.spawn('node', ['node_modules/next/dist/bin/next', ...(m.prebuilt ? ['start'] : ['dev', '--webpack']), '-p', String(WEB_PORT)], { cwd: 'site', env: { ...NEXT_WASM, ...studio, STUDIO_PREVIEW: '1' } });
    pipe(site, 'site');
    procs.push(site);
  }
  const url = await ready;
  if (m.kind === 'app') {
    say('Starting the API');
    await Promise.race([apiUp, new Promise((r) => setTimeout(r, 90_000))]);
  }
  say('Running');

  const save = async () => {
    if (m.kind !== 'app') throw new Error('A website has no data to save');
    await wc.fs.rm('api/.runtime/dump.done', { force: true });
    await wc.fs.writeFile('api/.runtime/dump.request', '1');
    let state = '';
    for (let i = 0; i < 120 && !state; i++) {
      state = await wc.fs.readFile('api/.runtime/dump.done', 'utf-8').catch(() => '');
      if (!state) await new Promise((r) => setTimeout(r, 250));
    }
    if (!state) throw new Error('The app did not answer the save');
    if (state.startsWith('error')) throw new Error(state);
    const bytes = await wc.fs.readFile('api/.runtime/dump.tar.gz');
    return (await get(`/studio/runtime/${slug}/data`, { method: 'PUT', body: new Blob([bytes as BlobPart]), headers: { 'Content-Type': 'application/gzip' } })).json();
  };
  const running: Running = { url, save, stop: () => { procs.forEach((p) => p.kill()); if (current === running) current = null; } };
  current = running;
  return running;
}
