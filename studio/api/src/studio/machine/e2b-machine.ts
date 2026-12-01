/**
 * A project's E2B sandbox as a Machine (machine.ts). The sandbox holds a copy of this repo at SANDBOX_REPO (the template,
 * studio/api/scripts/e2b-template.ts); a job's files are kept in step both ways:
 *
 *   push   before each process starts: what this computer changed under the job's paths since the last push (the job's
 *          folder, the spec Studio edits) — never node_modules, .next, or the app's database folder
 *   pull   every few seconds while a job runs, and once at its end: what the sandbox changed under the same paths, plus
 *          where the builders write pictures and saved designs — so every file the API reads is where it reads it
 *
 * Paths, the working folder and environment values that name this computer's repo are rewritten to the sandbox's.
 */
import { execFile } from 'node:child_process';
import { createWriteStream, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { CommandExitError, type CommandHandle, type Sandbox } from 'e2b';
import { REPO } from '../paths';
import type { Machine, RemoteProc } from './machine';

const run = promisify(execFile);
export const SANDBOX_REPO = '/home/user/studio';
/** What a sandbox process must not get from this computer: its paths and shell (the sandbox has its own). */
const LOCAL_ONLY = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'TERM', 'LANG', 'STUDIO_CHROME', 'NODE_OPTIONS']);
const NEVER = ['node_modules', '.next', 'pgdata', '.turbo', 'dist'];

const quote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

export class E2BMachine implements Machine {
  readonly kind = 'e2b' as const;
  private lastPush = 0;
  /** Files this computer got from the sandbox, with the time they were written here: never sent back. */
  private pulled = new Map<string, number>();
  private pulling: Promise<void> | null = null;
  private chrome = '';

  constructor(
    readonly sbx: Sandbox,
    readonly slug: string,
    /** Repo-relative folders kept in step both ways. */
    readonly paths: Set<string>,
    /** Repo-relative folders only brought back. */
    readonly pullOnly: Set<string>,
  ) {}

  /** Repo paths of this computer → the sandbox's (in a value that holds any). */
  toSandbox(v: string): string {
    return v.split(REPO).join(SANDBOX_REPO);
  }

  async init(fresh: boolean): Promise<void> {
    const r = await this.sbx.commands.run('ls -d $HOME/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort | tail -1', { timeoutMs: 20_000 }).catch(() => null);
    this.chrome = r?.stdout.trim() ?? '';
    if (fresh) {
      // everything the project has so far, its database folder included (a change to an app keeps its data)
      await this.send([...this.paths].filter((p) => existsSync(path.join(REPO, p))), { withData: true });
    }
    this.lastPush = Date.now();
  }

  url(port: number): string {
    return `https://${this.sbx.getHost(port)}`;
  }

  exec(cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv; log?: string; onLine?: (l: string) => void; onErrLine?: (l: string) => void }): Omit<RemoteProc, 'pid'> {
    const envs: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.env)) {
      if (v === undefined || LOCAL_ONLY.has(k) || k.startsWith('LC_')) continue;
      envs[k] = this.toSandbox(v);
    }
    if (this.chrome) envs.STUDIO_CHROME = this.chrome;
    // (a template's own environment applies only while it is built: what every sandbox process needs is set here)
    envs.STUDIO_IN_SANDBOX = '1';
    envs.NODE_OPTIONS = '--max-old-space-size=6144';
    const line = [cmd, ...args].map((a) => quote(this.toSandbox(a))).join(' ');
    const log = opts.log ? createWriteStream(opts.log, { flags: 'a' }) : null;
    const split = (fn?: (l: string) => void) => {
      let buf = '';
      return (chunk: string) => {
        log?.write(chunk);
        if (!fn) return;
        buf += chunk;
        let i: number;
        while ((i = buf.indexOf('\n')) !== -1) {
          const l = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (l) fn(l);
        }
      };
    };
    let handle: CommandHandle | null = null;
    let killed = false;
    let ended = false;
    const done = (async () => {
      try {
        await this.push();
        if (killed) return 143;
        handle = await this.sbx.commands.run(line, {
          background: true,
          cwd: this.toSandbox(opts.cwd),
          envs,
          timeoutMs: 0,
          onStdout: split(opts.onLine),
          onStderr: split(opts.onErrLine),
        });
        const res = await handle.wait();
        return res.exitCode;
      } catch (e) {
        if (e instanceof CommandExitError) return e.exitCode;
        log?.write(`\n[machine] ${(e as Error).message}\n`);
        return killed ? 143 : 1;
      } finally {
        ended = true;
        log?.end();
      }
    })();
    return {
      done,
      running: () => !ended,
      kill: async () => {
        killed = true;
        // the whole group the command started (its children too), then the command itself
        if (handle) {
          await this.sbx.commands.run(`pkill -TERM -P ${handle.pid} 2>/dev/null; true`, { timeoutMs: 15_000 }).catch(() => undefined);
          await handle.kill().catch(() => undefined);
        }
      },
    };
  }

  /** Files under `rel` changed here since the last push (and not ones that came from the sandbox). */
  private changedHere(rel: string, since: number, out: string[]) {
    const abs = path.join(REPO, rel);
    if (!existsSync(abs)) return;
    const st = statSync(abs);
    if (st.isFile()) {
      const got = this.pulled.get(rel);
      if (st.mtimeMs > since && got !== st.mtimeMs) out.push(rel);
      return;
    }
    if (!st.isDirectory()) return;
    for (const e of readdirSync(abs)) if (!NEVER.includes(e)) this.changedHere(path.join(rel, e), since, out);
  }

  async push(): Promise<void> {
    const since = this.lastPush;
    this.lastPush = Date.now();
    const files: string[] = [];
    for (const p of this.paths) this.changedHere(p, since - 1000, files);
    if (files.length) await this.send(files, { withData: false });
  }

  /** A tar of these repo-relative paths, unpacked in the sandbox's repo. */
  private async send(rels: string[], o: { withData: boolean }) {
    if (!rels.length) return;
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-push-'));
    try {
      const list = path.join(dir, 'list');
      writeFileSync(list, rels.join('\n'));
      const tgz = path.join(dir, 'push.tgz');
      const ex = (o.withData ? NEVER.filter((n) => n !== 'pgdata') : NEVER).flatMap((n) => ['--exclude', n]);
      // macOS's tar adds `._name` files holding its file attributes: Linux tools then read them as real files (Prisma as schemas)
      const mac = process.platform === 'darwin' ? ['--no-mac-metadata', '--no-xattrs'] : [];
      await run('tar', ['-czf', tgz, ...mac, ...ex, '--exclude', '._*', '-C', REPO, '-T', list], { maxBuffer: 64 * 1048576, env: { ...process.env, COPYFILE_DISABLE: '1' } });
      const bytes = await import('node:fs').then((fs) => fs.readFileSync(tgz));
      const remote = `/tmp/push-${Date.now()}.tgz`;
      await this.sbx.files.write(remote, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      await this.sbx.commands.run(`tar -xzf ${remote} -C ${SANDBOX_REPO} --warning=no-unknown-keyword && rm -f ${remote}`, { timeoutMs: 120_000 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  async pull(o: { final?: boolean } = {}): Promise<void> {
    // one at a time: a final pull waits for the one in progress, then takes what came after it
    while (this.pulling) await this.pulling;
    this.pulling = this.pullOnce(o).finally(() => (this.pulling = null));
    return this.pulling;
  }

  private async pullOnce(o: { final?: boolean }): Promise<void> {
    const paths = [...this.paths, ...this.pullOnly].map(quote).join(' ');
    const skip = NEVER.map((n) => `! -path '*/${n}/*'`).join(' ');
    // the stamp moves first: what changes while this runs is newer than it, and comes next time
    const script = [
      `cd ${SANDBOX_REPO}`,
      'touch /tmp/.pull-next',
      `NEWER=$([ -f /tmp/.pull-stamp ] && echo "-newer /tmp/.pull-stamp")`,
      `find ${paths} -type f $NEWER ${skip} -print0 2>/dev/null > /tmp/pull.list || true`,
      'mv /tmp/.pull-next /tmp/.pull-stamp',
      `if [ -s /tmp/pull.list ]; then tar --null -T /tmp/pull.list -czf /tmp/pull.tgz && tr '\\0' '\\n' < /tmp/pull.list; fi`,
    ].join('\n');
    const r = await this.sbx.commands.run(script, { timeoutMs: 120_000 });
    const files = r.stdout.split('\n').filter(Boolean);
    if (!files.length) return;
    const bytes = await this.sbx.files.read('/tmp/pull.tgz', { format: 'bytes' });
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-pull-'));
    try {
      const tgz = path.join(dir, 'pull.tgz');
      writeFileSync(tgz, bytes);
      await run('tar', ['-xzf', tgz, '-C', REPO]);
      for (const f of files) {
        try {
          this.pulled.set(f, statSync(path.join(REPO, f)).mtimeMs);
        } catch {
          /* gone again */
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    void o;
  }
}
