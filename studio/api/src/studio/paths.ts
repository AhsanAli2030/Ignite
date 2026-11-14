/**
 * Where things live on disk. The repo root is the folder that holds specs/, gen-projects/ and
 * tools/modctl (two levels above studio/api); found by walking up so it works from src and dist.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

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
export const SPEC_ENTRY = path.join(BUILDER_DIR, 'src', 'spec-run.ts');
export const NAMER_ENTRY = path.join(BUILDER_DIR, 'src', 'namer.ts');
export const CRAWL = path.join(REPO, 'tools', 'modctl', 'test', 'app', 'crawl.ts');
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

/**
 * The Anthropic API key: the process env, else studio/api/.env read afresh, so a key added to the
 * file works without restarting the API. Never logged or sent to the browser.
 */
export function anthropicKey(): string | undefined {
  const fromEnv = process.env.ANTHROPIC_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const m = /^ANTHROPIC_API_KEY=["']?([^"'\s]+)["']?\s*$/m.exec(readFileSync(path.join(REPO, 'studio', 'api', '.env'), 'utf8'));
    return m?.[1] || undefined;
  } catch {
    return undefined;
  }
}

/**
 * How Claude Code (Builder and Interviewer, via the Agent SDK) signs in: STUDIO_CLAUDE_AUTH in the
 * env or studio/api/.env. `subscription` (default) runs on the Claude account logged in on this
 * machine and never passes an API key; `api-key` bills ANTHROPIC_API_KEY.
 */
export type ClaudeAuth = 'subscription' | 'api-key';
export function claudeAuth(): ClaudeAuth {
  let v = process.env.STUDIO_CLAUDE_AUTH?.trim();
  if (!v) {
    try {
      v = /^STUDIO_CLAUDE_AUTH=["']?([^"'\s]+)["']?\s*$/m.exec(readFileSync(path.join(REPO, 'studio', 'api', '.env'), 'utf8'))?.[1];
    } catch { /* no .env */ }
  }
  return v === 'api-key' ? 'api-key' : 'subscription';
}

/** A reason Claude can't run in the chosen mode, or null. */
export function claudeProblem(): string | null {
  if (claudeAuth() === 'api-key' && !anthropicKey()) return 'STUDIO_CLAUDE_AUTH is api-key but ANTHROPIC_API_KEY is missing from studio/api/.env.';
  return null;
}

/** The design library's and the kit blocks' settings, read from studio/api/.env: runners only inherit the shell basics, so they are passed on. */
const DESIGN_LIBRARY_SETTINGS = ['STUDIO_DESIGN_LIBRARY', 'STUDIO_DESIGN_MATCH_AT', 'STUDIO_DESIGN_REUSE_CAP', 'STUDIO_DESIGN_BUILTINS', 'STUDIO_KIT_BLOCKS', 'STUDIO_QUALITY'] as const;
export function designLibraryEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of DESIGN_LIBRARY_SETTINGS) if (process.env[k]) env[k] = process.env[k];
  return env;
}

/**
 * The two Build switches studio/api/.env can set: STUDIO_LIVE=off (no live app and page photographs while the pages are
 * written) and STUDIO_QUALITY=off (no rendered checks and polish round). The pages builder runs with a bare environment, so
 * they are passed on by name; nothing else of the design library's settings reaches it.
 */
export function buildSkipEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['STUDIO_LIVE', 'STUDIO_QUALITY'] as const) if (process.env[k]) env[k] = process.env[k];
  return env;
}

/**
 * The environment additions for a Claude Code child process. On the subscription the API credentials
 * are blanked (this process may have them from .env), so Claude Code uses the logged-in account.
 */
export function claudeChildEnv(): NodeJS.ProcessEnv {
  return claudeAuth() === 'api-key'
    ? { STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: anthropicKey() }
    : { STUDIO_CLAUDE_AUTH: 'subscription', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' };
}
