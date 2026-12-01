/**
 * The E2B template Studio's builds run in (docs/studio-e2b-guide.md): this repo's code and packages, Node 24, Bun, ffmpeg
 * and Chromium, on 4 vCPU / 8 GB. A build sandbox starts from it in about a second.
 *
 *   bun run e2b:template            (from the repo root; E2B_API_KEY from studio/api/.env)
 *
 * Only the files git knows (tracked, or new and not ignored) are uploaded, never project data (specs, gen-projects,
 * gen-sites, site-specs, studio-data) or research folders: each sandbox gets its project's files when a job starts.
 * Rebuild when the builders, the generator, the kits or the packages change.
 */
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultBuildLogger, Template } from 'e2b';
import { CODE_FILE, codeVersion } from '../src/studio/machine/code-version';

export const TEMPLATE = process.env.STUDIO_E2B_TEMPLATE || 'studio-builder';
const REPO = path.resolve(__dirname, '..', '..', '..');
const SKIP = /^(gen-projects|gen-sites|specs|site-specs|studio-data|site-research|template)\//;
const BUN = '1.3.14';

function stage(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2b-'));
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: REPO, maxBuffer: 64 * 1048576 })
    .toString()
    .split('\n')
    .filter((f) => f && !SKIP.test(f) && fs.existsSync(path.join(REPO, f)) && fs.statSync(path.join(REPO, f)).isFile());
  const list = path.join(dir, '.files');
  fs.writeFileSync(list, files.join('\n'));
  fs.mkdirSync(path.join(dir, 'studio'));
  execFileSync('rsync', ['-a', `--files-from=${list}`, `${REPO}/`, path.join(dir, 'studio')]);
  fs.rmSync(list);
  console.log(`staged ${files.length} files`);
  return dir;
}

async function main() {
  if (!process.env.E2B_API_KEY) throw new Error('E2B_API_KEY is not set (studio/api/.env)');
  const ctx = stage();
  try {
    const template = Template({ fileContextPath: ctx })
      .fromNodeImage('24')
      .aptInstall(['git', 'ffmpeg', 'unzip', 'xz-utils', 'python3', 'rsync', 'ca-certificates'])
      .runCmd(`npm install -g bun@${BUN}`, { user: 'root' })
      .copy('studio', '/home/user/studio', { user: 'user' })
      // the folder itself is made by root: the user must own all of it to install into it
      .runCmd('chown -R user:user /home/user/studio', { user: 'root' })
      .setWorkdir('/home/user/studio')
      .setUser('user')
      // the workspace's packages, built for this machine (Linux): the generator, the builders, the app and site kits
      .runCmd('bun install || bun install')
      // Chromium for the build checks (screenshots, crawls), and the libraries it needs
      .runCmd('cd studio/builder && ./node_modules/.bin/playwright-core install chromium')
      .runCmd('cd /home/user/studio/studio/builder && ./node_modules/.bin/playwright-core install-deps chromium', { user: 'root' })
      // which code this is: Studio replaces a project's paused sandbox made from other code (machines.service.ts)
      .runCmd(`echo ${codeVersion(REPO)} > ${CODE_FILE}`)
      .setEnvs({ STUDIO_IN_SANDBOX: '1', NODE_OPTIONS: '--max-old-space-size=6144' });

    const t0 = Date.now();
    const info = await Template.build(template, {
      alias: TEMPLATE,
      cpuCount: Number(process.env.STUDIO_E2B_CPU) || 4,
      memoryMB: Number(process.env.STUDIO_E2B_MEMORY_MB) || 8192,
      onBuildLogs: defaultBuildLogger({ minLevel: 'info' }),
    });
    console.log(`template ${TEMPLATE} built in ${((Date.now() - t0) / 1000).toFixed(0)} s`, JSON.stringify(info));
  } finally {
    fs.rmSync(ctx, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error('template build failed:', (e as Error).message);
  process.exit(1);
});
