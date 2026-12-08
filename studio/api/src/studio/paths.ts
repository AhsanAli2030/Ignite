/**
 * Where things live on disk. The repo root is the folder that holds specs/, gen-projects/ and
 * tools/modctl (two levels above studio/api); found by walking up so it works from src and dist.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { currentMachine } from './machine/machine';

function findRepo(): string {
  let dir = __dirname;
  for (;;) {
    if (existsSync(path.join(dir, 'tools', 'modctl')) && existsSync(path.join(dir, 'specs'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error('STUDIO could not find the repo root (a folder with specs/ and tools/modctl/)');
    dir = up;
  }
}

export const REPO = findRepo();
export const SPECS = path.join(REPO, 'specs');
export const GEN = path.join(REPO, 'gen-projects');
export const BUILDER_DIR = path.join(REPO, 'studio', 'builder');
export const BUILDER_ENTRY = path.join(BUILDER_DIR, 'src', 'builder.ts');
/** A build of an approved spec with its look: the page writers, the checker and the fixers. */
export const PAGES_ENTRY = path.join(BUILDER_DIR, 'src', 'pages-run.ts');
export const INTERVIEWER_ENTRY = path.join(BUILDER_DIR, 'src', 'interviewer.ts');
export const SNAP_ENTRY = path.join(BUILDER_DIR, 'src', 'snap.ts');
/** A generated app's API as a preview runs it: under Bun, started again as its source changes (preview-api.ts). */
export const PREVIEW_API_ENTRY = path.join(REPO, 'studio', 'api', 'src', 'studio', 'preview-api.ts');
export const SPEC_ENTRY = path.join(BUILDER_DIR, 'src', 'spec-run.ts');
export const NAMER_ENTRY = path.join(BUILDER_DIR, 'src', 'namer.ts');
export const FIRST_READ_ENTRY = path.join(BUILDER_DIR, 'src', 'first-read.ts');
export const CRAWL = path.join(REPO, 'tools', 'modctl', 'test', 'app', 'crawl.ts');
/** Every form and wizard that makes something, filled in and sent (nothing saved with --dry). */
export const FORMS_WALK = path.join(REPO, 'tools', 'modctl', 'test', 'app', 'forms.walk.ts');
/** Websites: what the Plan stage writes and the person uploads, and the generated sites. */
export const SITE_SPECS = path.join(REPO, 'site-specs');
export const GEN_SITES = path.join(REPO, 'gen-sites');
const SITE_BUILDER = path.join(BUILDER_DIR, 'src', 'site');
export const SITE_INTERVIEWER_ENTRY = path.join(SITE_BUILDER, 'interviewer.ts');
export const SITE_EXPLORE_ENTRY = path.join(SITE_BUILDER, 'explore-run.ts');
export const SITE_PLAN_ENTRY = path.join(SITE_BUILDER, 'plan-run.ts');
export const SITE_BUILD_ENTRY = path.join(SITE_BUILDER, 'build-run.ts');
export const SITE_CHANGE_ENTRY = path.join(SITE_BUILDER, 'change-run.ts');
/** Runtime state that is not source: job folders (brief, feedback, logs) and preview logs/pids. */
export const DATA = path.join(REPO, 'studio-data');
/** An app's uploads (a website's are in its site-specs folder): runtime state, never under specs/, so a spec version never holds one. */
export const APP_ASSETS = path.join(DATA, 'assets');

export const jobDir = (id: string) => ensure(path.join(DATA, 'jobs', id));
export const previewDir = () => ensure(path.join(DATA, 'previews'));
export const thumbsDir = () => ensure(path.join(DATA, 'thumbs'));
export const shotsDir = (slug: string, mode: 'desktop' | 'mobile' | 'dark') =>
  path.join(REPO, 'tools', 'modctl', 'test', 'app', '.out', slug, mode === 'desktop' ? 'shots' : `shots-${mode}`);

function ensure(dir: string) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** playwright-core's ESM entry for crawl.ts (EDGE_PLAYWRIGHT): the builder's copy, else the env. */
export function playwrightEntry(): string | undefined {
  for (const base of [BUILDER_DIR, REPO]) {
    try {
      const main = require.resolve('playwright-core', { paths: [base] });
      const mjs = path.join(path.dirname(main), 'index.mjs');
      return existsSync(mjs) ? mjs : main;
    } catch {
      /* try the next place */
    }
  }
  return process.env.EDGE_PLAYWRIGHT || undefined;
}

/** The file that STUDIO_CLAUDE_AUTH and ANTHROPIC_API_KEY fall back to (a field so a test can point it at a file of its own, or at none). */
export const dotenv = { file: path.join(REPO, 'studio', 'api', '.env') };

/**
 * The Anthropic API key: the process env, else studio/api/.env read afresh, so a key added to the
 * file works without restarting the API. Never logged or sent to the browser.
 */
export function anthropicKey(): string | undefined {
  const fromEnv = process.env.ANTHROPIC_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const m = /^ANTHROPIC_API_KEY=["']?([^"'\s]+)["']?\s*$/m.exec(readFileSync(dotenv.file, 'utf8'));
    return m?.[1] || undefined;
  } catch {
    return undefined;
  }
}

/**
 * How Claude is reached (Builder and Interviewer): STUDIO_CLAUDE_AUTH in the env or studio/api/.env. `subscription` (default)
 * runs everything on the Claude account logged in on this machine and never passes an API key; `api-key` bills every run to
 * ANTHROPIC_API_KEY; `interview-key` bills only the interview (its questions and brief edits, and Home's first read of the
 * words before it) to the key, on the Claude API, and runs everything else on the subscription.
 */
export type ClaudeAuth = 'subscription' | 'api-key' | 'interview-key';
export function claudeAuth(): ClaudeAuth {
  let v = process.env.STUDIO_CLAUDE_AUTH?.trim();
  if (!v) {
    try {
      v = /^STUDIO_CLAUDE_AUTH=["']?([^"'\s]+)["']?\s*$/m.exec(readFileSync(dotenv.file, 'utf8'))?.[1];
    } catch { /* no .env */ }
  }
  return v === 'api-key' || v === 'interview-key' ? v : 'subscription';
}

/** Whether a run is paid with the key: every run in `api-key`, only an interviewer's in `interview-key`. */
export const withKey = (forInterview: boolean) => claudeAuth() === 'api-key' || (forInterview && claudeAuth() === 'interview-key');

/** A reason Claude can't run in the chosen mode, or null. `forInterview`: asked for the interview, the only part that needs the key in `interview-key`. */
export function claudeProblem(forInterview = false): string | null {
  if (withKey(forInterview) && !anthropicKey()) return `STUDIO_CLAUDE_AUTH is ${claudeAuth()} but ANTHROPIC_API_KEY is missing from studio/api/.env.`;
  // a job in a sandbox has no Claude login of its own
  if (currentMachine() && !withKey(forInterview) && !process.env.CLAUDE_CODE_OAUTH_TOKEN) return 'Builds run in E2B sandboxes, which can’t use this computer’s Claude login: set CLAUDE_CODE_OAUTH_TOKEN (claude setup-token), or STUDIO_CLAUDE_AUTH=api-key with ANTHROPIC_API_KEY, in studio/api/.env.';
  return null;
}

/** The design library's and the kit blocks' settings, read from studio/api/.env: runners only inherit the shell basics, so they are passed on. */
const DESIGN_LIBRARY_SETTINGS = ['STUDIO_DESIGN_LIBRARY', 'STUDIO_DESIGN_MATCH_AT', 'STUDIO_DESIGN_REUSE_CAP', 'STUDIO_DESIGN_BUILTINS', 'STUDIO_KIT_BLOCKS', 'STUDIO_QUALITY', 'STUDIO_SITE_CHECKS', 'STUDIO_SITE_WRITERS', 'STUDIO_SITE_BUNDLE'] as const;
export function designLibraryEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of DESIGN_LIBRARY_SETTINGS) if (process.env[k]) env[k] = process.env[k];
  return env;
}

/**
 * The Build switches studio/api/.env can set: STUDIO_LIVE=off (no live app and page photographs while the pages are
 * written), STUDIO_QUALITY=off (no rendered checks and polish round) and STUDIO_TYPEWATCH (`build` | `late`: when the generated
 * web app's compiler starts; `late` by default on a machine of 16 GB or less) and STUDIO_WRITERS (how many page writers a build runs at once,
 * fewer on a small server). The pages builder runs with a bare environment, so
 * they are passed on by name; nothing else of the design library's settings reaches it.
 */
export function buildSkipEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['STUDIO_LIVE', 'STUDIO_QUALITY', 'STUDIO_TYPEWATCH', 'STUDIO_WRITERS'] as const) if (process.env[k]) env[k] = process.env[k];
  return env;
}

/**
 * The environment additions for a Claude Code child process. On the subscription the API credentials
 * are blanked (this process may have them from .env), so Claude Code uses the logged-in account. An interviewer child
 * (`forInterview`) in `interview-key` gets the key and is told `api-key`, which is what makes the builder pick the Claude API.
 */
export function claudeChildEnv(forInterview = false): NodeJS.ProcessEnv {
  return withKey(forInterview)
    ? { STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: anthropicKey() }
    : { STUDIO_CLAUDE_AUTH: 'subscription', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' };
}
