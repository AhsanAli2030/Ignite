/**
 * A browser-runtime kit: the packages a generated app (web + api) or website needs, as WebContainer snapshots, so the
 * person's browser mounts them in seconds instead of installing for minutes
 * (docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md, Phase 2).
 *
 *   bun studio/builder/src/runtime/kit-build.ts --out <kit folder> --dir web=<package.json> [--dir api=<package.json> --omit-dev api]
 *
 * For each folder: a headless Chrome opens a page served here (cross-origin isolated), which boots a WebContainer, runs
 * `npm install` inside it (so every package is the build for that platform, WebAssembly where Node would use a native
 * one) and sends node_modules back as a tar made in the container. WebContainer's own export leaves files out (seen:
 * pglite.data, next's capsize-font-metrics.json), a tar keeps them all. Here the tar is unpacked, pruned of what nothing
 * reads (links, source maps, type declarations outside @types, readmes, native addons), cut into ~40 MB groups of
 * top-level packages (@webcontainer/snapshot holds a whole folder in memory) and each group written as a snapshot,
 * plus its gzip. `<out>/kit.json` lists the chunks; it is written last, so its presence means the kit is complete.
 */
import { snapshot } from '@webcontainer/snapshot';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const CHUNK = 40 * 1048576;
const WEBCONTAINER = 'https://cdn.jsdelivr.net/npm/@webcontainer/api@1.6.4/+esm';

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = opt('out');
const dirs = args.flatMap((a, i) => (a === '--dir' ? [args[i + 1]] : [])).map((s) => {
  const [name, pkg] = s.split('=');
  return { name, pkg };
});
const omitDev = new Set(args.flatMap((a, i) => (a === '--omit-dev' ? [args[i + 1]] : [])));
const chrome = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!out || !dirs.length) {
  console.error('usage: kit-build.ts --out <folder> --dir <name>=<package.json> [--dir …] [--omit-dev <name>]');
  process.exit(2);
}
const say = (m: string) => console.log(`[kit] ${m}`);

/** The page the headless Chrome opens: install one folder's packages in a WebContainer and send node_modules as a tar. */
const PAGE = `<!doctype html><meta charset="utf-8"><title>kit</title><script type="module">
import { WebContainer } from '${WEBCONTAINER}';
const q = new URLSearchParams(location.search);
const name = q.get('dir');
const send = (m) => fetch('/log', { method: 'POST', body: String(m) });
try {
  const pkg = await (await fetch('/package/' + name)).text();
  const wc = await WebContainer.boot();
  await wc.mount({ [name]: { directory: { 'package.json': { file: { contents: pkg } } } } });
  const extra = q.get('omitDev') === '1' ? ['--omit=dev', '--ignore-scripts'] : [];
  const install = await wc.spawn('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', '--legacy-peer-deps', ...extra], { cwd: name });
  install.output.pipeTo(new WritableStream({ write(d) { const l = String(d).trim(); if (/ERR|error|added \\d+/.test(l)) send(l.slice(0, 300)); } }));
  const code = await install.exit;
  if (code !== 0) throw new Error('npm install exited ' + code);
  await wc.fs.writeFile('pack.mjs', "import { create } from 'tar'; await create({ file: process.argv[2] + '.tar', cwd: process.argv[2], portable: true }, ['node_modules']);");
  const tool = await wc.spawn('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', '--no-save', 'tar@7']);
  if ((await tool.exit) !== 0) throw new Error('could not install tar');
  const pack = await wc.spawn('node', ['pack.mjs', name]);
  if ((await pack.exit) !== 0) throw new Error('packing failed');
  const tar = await wc.fs.readFile(name + '.tar');
  await fetch('/tar/' + name, { method: 'POST', body: tar });
  await fetch('/done/' + name, { method: 'POST' });
} catch (e) { await fetch('/fail/' + name, { method: 'POST', body: String(e && e.message) }); }
</script>`;

function size(p: string): number {
  const st = fs.lstatSync(p);
  if (!st.isDirectory()) return st.size;
  let n = 0;
  for (const e of fs.readdirSync(p)) n += size(path.join(p, e));
  return n;
}

async function main() {
  fs.mkdirSync(out!, { recursive: true });
  fs.rmSync(path.join(out!, 'kit.json'), { force: true });
  const work = path.join(out!, 'work');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  const status = new Map<string, 'done' | string>();
  const server = http.createServer((req, res) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    const url = req.url ?? '/';
    const body = (cb: (b: Buffer) => void) => {
      const parts: Buffer[] = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', () => cb(Buffer.concat(parts)));
    };
    let m: RegExpExecArray | null;
    if ((m = /^\/package\/(\w+)$/.exec(url))) {
      const d = dirs.find((x) => x.name === m![1]);
      if (!d) return void ((res.statusCode = 404), res.end());
      const pkg = JSON.parse(fs.readFileSync(d.pkg, 'utf8'));
      // Next's compiler for WebAssembly, installed with the rest (the runtime points Next at it: NEXT_TEST_WASM_DIR)
      if (pkg.dependencies?.next) pkg.dependencies['@next/swc-wasm-nodejs'] = pkg.dependencies.next.replace(/^[\^~]/, '');
      delete pkg.scripts;
      return void res.end(JSON.stringify(pkg));
    }
    // the tar arriving whole is the folder done: the page may not live past sending hundreds of MB
    if ((m = /^\/tar\/(\w+)$/.exec(url))) return body((b) => (fs.writeFileSync(path.join(work, `${m![1]}.tar`), b), status.set(m![1], 'done'), res.end('ok')));
    if ((m = /^\/done\/(\w+)$/.exec(url))) return void (status.set(m[1], 'done'), res.end('ok'));
    if ((m = /^\/fail\/(\w+)$/.exec(url))) return body((b) => (status.set(m![1], b.toString() || 'failed'), res.end('ok')));
    if (url === '/log') return body((b) => (say(b.toString()), res.end('ok')));
    res.setHeader('Content-Type', 'text/html');
    res.end(PAGE);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;

  const kit: Record<string, { file: string; bytes: number; gz: number }[]> = {};
  try {
    for (const d of dirs) {
      const t0 = Date.now();
      say(`${d.name}: installing in a WebContainer …`);
      // one folder per browser: a tar of node_modules is hundreds of MB in the page's memory
      const profile = path.join(work, `profile-${d.name}`);
      const ctx = await chromium.launchPersistentContext(profile, { headless: true, executablePath: chrome });
      try {
        const page = ctx.pages()[0] ?? (await ctx.newPage());
        await page.goto(`http://127.0.0.1:${port}/?dir=${d.name}&omitDev=${omitDev.has(d.name) ? 1 : 0}`);
        const until = Date.now() + 20 * 60_000;
        while (!status.has(d.name) && Date.now() < until) await new Promise((r) => setTimeout(r, 1000));
      } finally {
        await ctx.close();
        fs.rmSync(profile, { recursive: true, force: true });
      }
      const st = status.get(d.name);
      if (st !== 'done') throw new Error(`${d.name}: ${st ?? 'timed out'}`);
      say(`${d.name}: installed and packed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

      const root = path.join(work, `${d.name}-root`);
      fs.mkdirSync(root, { recursive: true });
      execFileSync('tar', ['-xf', path.join(work, `${d.name}.tar`), '-C', root]);
      fs.rmSync(path.join(work, `${d.name}.tar`));
      const nm = path.join(root, 'node_modules');
      execFileSync('find', [nm, '-type', 'l', '-delete']);
      // kept: @types/* and typescript's own lib (Next checks them at start and installs them again when they look missing)
      execFileSync('find', [nm, '-type', 'f', '-not', '-path', '*/@types/*', '-not', '-path', '*/typescript/lib/*', '(', '-name', '*.map', '-o', '-name', '*.d.ts', '-o', '-name', '*.d.mts', '-o', '-name', '*.d.cts', '-o', '-name', '*.md', '-o', '-name', '*.node', ')', '-delete']);
      const entries = fs.readdirSync(nm).map((e) => ({ e, n: size(path.join(nm, e)) })).sort((a, b) => b.n - a.n);
      const chunks: { n: number; items: string[] }[] = [];
      for (const it of entries) {
        let c = chunks.find((x) => x.n + it.n <= CHUNK);
        if (!c) chunks.push((c = { n: 0, items: [] }));
        c.items.push(it.e);
        c.n += it.n;
      }
      kit[d.name] = [];
      for (const [i, c] of chunks.entries()) {
        const dir = path.join(root, `chunk-${i}`);
        fs.mkdirSync(dir);
        for (const e of c.items) fs.renameSync(path.join(nm, e), path.join(dir, e));
        const buf = await snapshot(dir);
        const file = `${d.name}.${i}.bin`;
        fs.writeFileSync(path.join(out!, file), buf);
        const gz = gzipSync(buf, { level: 6 });
        fs.writeFileSync(path.join(out!, `${file}.gz`), gz);
        kit[d.name].push({ file, bytes: buf.length, gz: gz.length });
        fs.rmSync(dir, { recursive: true, force: true });
      }
      const mb = (n: number) => (n / 1048576).toFixed(1);
      say(`${d.name}: ${chunks.length} chunks, ${mb(kit[d.name].reduce((n, x) => n + x.bytes, 0))} MB (${mb(kit[d.name].reduce((n, x) => n + x.gz, 0))} MB gzipped)`);
    }
    fs.writeFileSync(path.join(out!, 'kit.json'), JSON.stringify({ createdAt: new Date().toISOString(), dirs: kit }, null, 1));
    say('kit ready');
  } finally {
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(`[kit] failed: ${(e as Error).message}`);
  process.exit(1);
});
