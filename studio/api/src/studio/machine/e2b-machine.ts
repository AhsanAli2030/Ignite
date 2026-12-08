/**
 * A project's E2B sandbox as a Machine (machine.ts). The sandbox holds a copy of this repo at SANDBOX_REPO (the template,
 * studio/api/scripts/e2b-template.ts); a job's files are kept in step both ways:
 *
 *   push   before each process starts: what this computer changed under the job's paths since the last push (the job's
 *          folder, the spec Studio edits) — never node_modules, .next, or the app's database folder
 *   pull   every few seconds while a job runs, after each process ends, and once at the job's end: what the sandbox
 *          changed under the same paths, plus where the builders write pictures and saved designs — so every file the API
 *          reads is where it reads it. A file the sandbox removed from the job's own folders is removed here too (a page
 *          the generator replaced would otherwise stay beside its successor). What this computer sent and the sandbox left as it was never comes back (a log
 *          being written here would be overwritten by its older copy)
 *
 * Paths, the working folder and environment values that name this computer's repo are rewritten to the sandbox's.
 */
import { execFile } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
/** What a pull leaves there (`*.tmp`: a builder's file on its way to its name). */
const SKIP = [...NEVER.map((n) => `! -path '*/${n}/*'`), `! -name '*.tmp'`].join(' ');

const quote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

export class E2BMachine implements Machine {
  readonly kind = 'e2b' as const;
  private lastPush = 0;
  /** Files this computer got from the sandbox, with the time they were written here: never sent back. */
  private pulled = new Map<string, number>();
  private pulling: Promise<void> | null = null;
  private pushing: Promise<unknown> = Promise.resolve();
  /** Folders the sandbox has not had yet: sent whole at the next push, however old their files are. */
  private unsent = new Set<string>();
  private chrome = '';
  /** Paused or about to be: nothing more is sent or asked (a call could wake it). */
  closed = false;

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

  /** One more folder kept in step (a job that joins the machine). */
  add(rel: string) {
    if (this.paths.has(rel)) return;
    this.paths.add(rel);
    this.unsent.add(rel);
  }

  async init(fresh: boolean): Promise<void> {
    await this.sbx.commands.run('touch /tmp/.sent', { timeoutMs: 20_000 });
    const r = await this.sbx.commands.run('ls -d $HOME/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort | tail -1', { timeoutMs: 20_000 }).catch(() => null);
    this.chrome = r?.stdout.trim() ?? '';
    if (fresh) {
      // everything the project has so far, its database folder included (a change to an app keeps its data)
      await this.send([...this.paths].filter((p) => existsSync(path.join(REPO, p))), { withData: true });
      // what the template already holds (the saved designs) is not the sandbox's work: only what changes from here comes back
      await this.sbx.commands.run('touch /tmp/.pull-stamp', { timeoutMs: 20_000 });
    } else {
      // a resumed one has none of what changed here while it was paused (its database stays as it is)
      await this.send([...this.paths].filter((p) => existsSync(path.join(REPO, p))), { withData: false });
    }
    // (a resumed one keeps the list from its last pull)
    await this.sbx.commands.run(`cd ${SANDBOX_REPO}; [ -f /tmp/own.last ] || ${this.listOwn()} > /tmp/own.last`, { timeoutMs: 60_000 });
    this.lastPush = Date.now();
  }

  /** The shell that lists the files of the job's own folders (what a removal is judged against). */
  private listOwn(): string {
    return `{ find ${[...this.paths].map(quote).join(' ')} -type f ${SKIP} 2>/dev/null | LC_ALL=C sort; }`;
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
    const ran = (async () => {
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
    // what it wrote last is here before anyone reads it (its result files)
    const done = ran.then(async (code) => {
      await this.pull().catch((e) => console.warn(`[machine] ${this.slug}: pull after a process: ${(e as Error).message}`));
      return code;
    });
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

  /** One at a time: a process must not start while the files it reads are still on their way. */
  push(): Promise<void> {
    const turn = this.pushing.then(() => this.pushOnce());
    this.pushing = turn.catch(() => undefined);
    return turn;
  }

  private async pushOnce(): Promise<void> {
    if (this.closed) return;
    const since = this.lastPush;
    const started = Date.now();
    const whole = [...this.unsent];
    const files: string[] = [];
    for (const p of this.paths) this.changedHere(p, whole.includes(p) ? 0 : since - 1000, files);
    if (files.length) await this.send(files, { withData: false });
    this.lastPush = started;
    for (const p of whole) this.unsent.delete(p);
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
      // each file as it arrived (time, size) is noted there: unchanged, it is not pulled back
      await this.sbx.commands.run(
        `cd ${SANDBOX_REPO} && tar -xzf ${remote} --warning=no-unknown-keyword || exit 1
tar -tzf ${remote} | grep -v '/$' | tr '\\n' '\\0' | xargs -0 -r stat -c '%Y %s %n' 2>/dev/null >> /tmp/.sent; rm -f ${remote}`,
        { timeoutMs: 120_000 },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  async pull(): Promise<void> {
    // one at a time: a later pull waits for the one in progress, then takes what came after it
    while (this.pulling) await this.pulling.catch(() => undefined);
    if (this.closed) return;
    this.pulling = this.pullOnce().finally(() => (this.pulling = null));
    return this.pulling;
  }

  private async pullOnce(): Promise<void> {
    const paths = [...this.paths, ...this.pullOnly].map(quote).join(' ');
    // the new stamp is taken first (what changes while this runs comes next time) and kept only once the files are here
    const script = [
      `cd ${SANDBOX_REPO}`,
      'touch /tmp/.pull-next',
      `NEWER=$([ -f /tmp/.pull-stamp ] && echo "-newer /tmp/.pull-stamp")`,
      `${this.listOwn()} > /tmp/own.now; touch /tmp/own.last`,
      `LC_ALL=C comm -23 /tmp/own.last /tmp/own.now > /tmp/pull.gone`,
      // changed since the last pull, or new to the list (a file put back with its old time)
      `{ find ${paths} -type f $NEWER ${SKIP} -printf '%T@ %s %p\\n' 2>/dev/null | sed -E 's/^([0-9]+)\\.[0-9]+ /\\1 /'`,
      `  LC_ALL=C comm -13 /tmp/own.last /tmp/own.now | tr '\\n' '\\0' | xargs -0 -r stat -c '%Y %s %n' 2>/dev/null; } | LC_ALL=C sort -u > /tmp/pull.all`,
      'grep -vxF -f /tmp/.sent /tmp/pull.all | cut -d" " -f3- > /tmp/pull.names',
      'if [ -s /tmp/pull.names ]; then',
      // a file that goes or grows while tar reads it (1) is no failure
      '  tar -czf /tmp/pull.tgz --ignore-failed-read --warning=no-file-changed --warning=no-file-removed -T /tmp/pull.names; [ $? -le 1 ] || exit 2',
      'fi',
      `sed 's/^/-/' /tmp/pull.gone; sed 's/^/+/' /tmp/pull.names`,
    ].join('\n');
    const r = await this.sbx.commands.run(script, { timeoutMs: 120_000 });
    const lines = r.stdout.split('\n').filter(Boolean);
    const files = lines.filter((l) => l.startsWith('+')).map((l) => l.slice(1));
    for (const l of lines) {
      if (l.startsWith('-')) rmSync(path.join(REPO, l.slice(1)), { force: true });
    }
    if (files.length) {
      await this.take('/tmp/pull.tgz', async (from) => {
        for (const f of files) {
          const src = path.join(from, f);
          if (!existsSync(src)) continue; // gone before tar read it
          const dst = path.join(REPO, f);
          mkdirSync(path.dirname(dst), { recursive: true });
          cpSync(src, dst, { preserveTimestamps: true });
          this.pulled.set(f, statSync(dst).mtimeMs);
        }
      });
    }
    await this.sbx.commands.run('mv /tmp/.pull-next /tmp/.pull-stamp; mv /tmp/own.now /tmp/own.last', { timeoutMs: 20_000 });
  }

  /** An archive of the sandbox's, unpacked in a folder of its own for `use`. */
  private async take(remote: string, use: (dir: string) => Promise<void> | void) {
    const bytes = await this.sbx.files.read(remote, { format: 'bytes' });
    const dir = mkdtempSync(path.join(tmpdir(), 'studio-pull-'));
    try {
      const tgz = path.join(dir, 'a.tgz');
      const out = path.join(dir, 'x');
      writeFileSync(tgz, bytes);
      mkdirSync(out);
      await run('tar', ['-xzf', tgz, '-C', out]);
      await use(out);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** A whole folder of the sandbox's, in place of this computer's: what a pull leaves out (a build's output). */
  async bring(rel: string): Promise<void> {
    const tgz = `/tmp/bring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tgz`;   // (two may run at once)
    await this.sbx.commands.run(`tar -czf ${tgz} -C ${SANDBOX_REPO} ${quote(rel)}`, { timeoutMs: 120_000 });
    await this.take(tgz, (from) => {
      const dst = path.join(REPO, rel);
      rmSync(dst, { recursive: true, force: true });
      mkdirSync(path.dirname(dst), { recursive: true });
      cpSync(path.join(from, rel), dst, { recursive: true, preserveTimestamps: true });
    });
  }

  /** Every process still running there is ended (dev servers outlive their job, and a paused sandbox keeps them). */
  async stopAll(): Promise<void> {
    // (by name: node's processes are listed as `MainThread` on Linux; this shell and the sandbox's own services are not matched)
    const kill = (sig: string) => `pgrep -u user 'node|bun|next|chrome|headless|esbuild|MainThread' | xargs -r kill -${sig} 2>/dev/null`;
    // (time to finish what they are writing — an app's database is a folder of files — before the ones left are forced)
    await this.sbx.commands.run(`${kill('TERM')}; for i in 1 2 3 4 5 6; do pgrep -u user 'node|bun|next|chrome|headless|esbuild|MainThread' >/dev/null || break; sleep 0.5; done; ${kill('KILL')}; true`, { timeoutMs: 30_000 });
  }
}
