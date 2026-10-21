/**
 * The everyday change loop, timed on a running project: information.md §9's
 * "edit the def → module:gen → restart the API", then the same change with
 * the `prisma db push` that loop leaves out.
 *
 *   bun tools/modctl/test/edge/assembly/loop.ts
 *
 * Uses the one-entity `edgeloop` fixture. Cleans up only its own project,
 * database, server and template file.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModuleDef } from '../../../src/gen/def';
import { Session } from '../api/smoke';
import { GEN_PROJECTS, OUT, REPO, TEMPLATE_MODULES } from '../lib/env';
import { loadFixture } from '../lib/fixtures';
import { forget, record } from '../lib/ledger';
import { dropDb } from '../lib/mysql';
import { portFree, run, startServer, waitForHttp, type Server } from '../lib/proc';

const proj = 'edge-loop';
const root = join(GEN_PROJECTS, proj);
const db = 'edge_loop_db';
const api = 'http://localhost:3601/apis/v1';
const out = join(OUT, 'assembly', 'loop');
mkdirSync(out, { recursive: true });
const defPath = join(TEMPLATE_MODULES, 'edgeloop.def.ts');
const result: Record<string, unknown> = { startedAt: new Date().toISOString() };
const secs = (t0: number) => Math.round((Date.now() - t0) / 100) / 10;

function writeDef(def: ModuleDef) {
  writeFileSync(defPath, `import type { ModuleDef } from '../../tools/modctl/src/gen/def';\nexport const edgeloop: ModuleDef = ${JSON.stringify(def, null, 2)};\n`);
  record({ kind: 'template', path: defPath, sha: '' });
}

let server: Server | undefined;
async function start(label: string) {
  const t0 = Date.now();
  server = startServer(['bun', '--cwd', root, 'dev'], { cwd: REPO, env: { TZ: 'America/New_York' }, logPath: join(out, `dev-${label}.log`) });
  record({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
  const up = await waitForHttp(`${api}/health`, 300_000, (s) => s === 200);
  return { up, seconds: secs(t0) };
}
async function stop() {
  if (!server) return;
  await server.stop();
  forget({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
  server = undefined;
}
async function probe(admin: Session, title: string) {
  await admin.login();
  const list = await admin.call('GET', '/edgeloop/loop-items');
  const create = await admin.call('POST', '/edgeloop/loop-items', { title, qty: 2, note: 'hello' });
  const body = (r: { body?: unknown }) => JSON.stringify(r.body ?? '').slice(0, 160);
  return { list: list.status, create: create.status, createBody: body(create), listBody: list.status === 200 ? undefined : body(list) };
}

try {
  for (const p of [3600, 3601]) if (!(await portFree(p))) throw new Error(`port ${p} is busy`);
  if (existsSync(root) || existsSync(defPath)) throw new Error('edge-loop or edgeloop.def.ts already exists');
  const base = (await loadFixture('edgeloop')).def;
  writeDef(base);
  record({ kind: 'project', path: root });
  record({ kind: 'db', name: db });

  let t0 = Date.now();
  const create = await run(['bun', 'run', 'project:create', proj, '--modules=edgeloop', '--web-port=3600', '--api-port=3601'], { cwd: REPO, timeoutMs: 900_000 });
  result.create = { code: create.code, seconds: secs(t0) };
  result.boot = await start('first');
  const admin = new Session('ADMIN', api, 'admin@codecraft.dev', 'admin123');
  result.before = await probe(admin, 'before');

  // The documented loop: edit the def → module:gen → restart.
  const changed = structuredClone(base);
  changed.entities[0].fields.note = 'string?';
  changed.entities[0].ui!.list!.push('note');
  changed.entities[0].ui!.form!.push('note');
  writeDef(changed);
  t0 = Date.now();
  const gen = await run(['bun', 'run', 'module:gen', 'edgeloop', `--root=gen-projects/${proj}`], { cwd: REPO, timeoutMs: 300_000 });
  result.gen = { code: gen.code, seconds: secs(t0), summary: gen.out.split('\n').filter((l) => /✓|written|!/.test(l)).slice(0, 4) };
  await stop();
  result.restart = await start('after-gen');
  result.afterDocumentedLoop = await probe(admin, 'after gen');

  // The step the loop leaves out.
  t0 = Date.now();
  const push = await run(['bun', 'run', 'prisma:push'], { cwd: join(root, 'api'), timeoutMs: 300_000 });
  result.push = { code: push.code, seconds: secs(t0), tail: push.out.split('\n').filter((l) => /sync|error|Error|column/.test(l)).slice(0, 4) };
  result.afterPush = await probe(admin, 'after push');
} catch (e) {
  result.error = (e as Error).stack ?? String(e);
} finally {
  await stop();
  if (root.startsWith(`${GEN_PROJECTS}/edge-`) && existsSync(root)) rmSync(root, { recursive: true, force: true });
  forget({ kind: 'project', path: root });
  await dropDb(db).catch(() => {});
  forget({ kind: 'db', name: db });
  rmSync(defPath, { force: true });
  forget({ kind: 'template', path: defPath, sha: '' });
  result.finishedAt = new Date().toISOString();
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}
