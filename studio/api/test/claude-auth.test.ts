import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crawlEnv } from '../src/studio/jobs/worker.service';
import { anthropicKey, claudeAuth, claudeChildEnv, claudeProblem, dotenv } from '../src/studio/paths';
import { childEnv } from '../src/studio/proc';

/** How a Claude child is signed in, by STUDIO_CLAUDE_AUTH: `interview-key` puts only the interviewer on the API key. */
const saved = { ...process.env };
const savedFile = dotenv.file;
/** The .env the paths fall back to is a folder of this test's own, empty unless a test writes one: what is on the machine running the tests decides nothing. */
let dir = '';
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'studio-env-')); dotenv.file = path.join(dir, '.env'); });
afterEach(() => {
  dotenv.file = savedFile;
  rmSync(dir, { recursive: true, force: true });
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
});
const mode = (auth: string, key?: string) => {
  process.env.STUDIO_CLAUDE_AUTH = auth;
  if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key;
};

test('in interview-key an interviewer child carries the key and is told api-key, so the builder picks the Claude API', () => {
  mode('interview-key', 'sk-test');
  expect(claudeAuth()).toBe('interview-key');
  expect(claudeChildEnv(true)).toEqual({ STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: 'sk-test' });
});

test('in interview-key every other child has the key blanked and runs on the subscription', () => {
  mode('interview-key', 'sk-test');
  const subscription = { STUDIO_CLAUDE_AUTH: 'subscription', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' };
  expect(claudeChildEnv()).toEqual(subscription);
  expect(claudeChildEnv(false)).toEqual(subscription);
});

test('the other two modes do not care who the child is', () => {
  mode('api-key', 'sk-test');
  expect(claudeChildEnv()).toEqual({ STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: 'sk-test' });
  expect(claudeChildEnv(true)).toEqual(claudeChildEnv());
  mode('subscription', 'sk-test');
  expect(claudeChildEnv(true)).toEqual({ STUDIO_CLAUDE_AUTH: 'subscription', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' });
  expect(claudeChildEnv()).toEqual(claudeChildEnv(true));
  mode('something-else', 'sk-test');
  expect(claudeAuth()).toBe('subscription');
});

test('a missing key in interview-key stops the interview and nothing else', () => {
  mode('interview-key');
  expect(claudeProblem(true)).toBe('STUDIO_CLAUDE_AUTH is interview-key but ANTHROPIC_API_KEY is missing from studio/api/.env.');
  expect(claudeProblem()).toBeNull();
  mode('interview-key', 'sk-test');
  expect(claudeProblem(true)).toBeNull();
});

test('a missing key in api-key stops every run, as before; the subscription needs none', () => {
  mode('api-key');
  expect(claudeProblem()).toBe('STUDIO_CLAUDE_AUTH is api-key but ANTHROPIC_API_KEY is missing from studio/api/.env.');
  expect(claudeProblem(true)).toBe(claudeProblem());
  mode('subscription');
  expect(claudeProblem(true)).toBeNull();
  expect(claudeProblem()).toBeNull();
});

test('the mode and the key fall back to studio/api/.env when the environment has none, and the environment wins', () => {
  delete process.env.STUDIO_CLAUDE_AUTH;
  delete process.env.ANTHROPIC_API_KEY;
  writeFileSync(dotenv.file, 'STUDIO_CLAUDE_AUTH="interview-key"\nANTHROPIC_API_KEY=sk-file\n');
  expect(claudeAuth()).toBe('interview-key');
  expect(anthropicKey()).toBe('sk-file');
  expect(claudeProblem(true)).toBeNull();
  expect(claudeChildEnv(true)).toEqual({ STUDIO_CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: 'sk-file' });
  mode('api-key', 'sk-env');
  expect(anthropicKey()).toBe('sk-env');
  expect(claudeAuth()).toBe('api-key');
});

test('a machine’s own .env decides nothing here: no file, and a key that is only blank in it, are both a missing key', () => {
  mode('api-key');
  expect(anthropicKey()).toBeUndefined();
  writeFileSync(dotenv.file, 'ANTHROPIC_API_KEY=\n');
  expect(anthropicKey()).toBeUndefined();
  expect(claudeProblem()).toContain('ANTHROPIC_API_KEY is missing');
});

test('the key reaches only the interviewer once the child’s environment is built, and a build child never has it', () => {
  mode('interview-key', 'sk-test');
  expect(childEnv(claudeChildEnv(true)).ANTHROPIC_API_KEY).toBe('sk-test');
  expect(childEnv(claudeChildEnv()).ANTHROPIC_API_KEY).toBe('');
});

test('the QA crawl, which never calls Claude, has no key in any mode, whatever this process holds', () => {
  for (const auth of ['subscription', 'api-key', 'interview-key']) {
    mode(auth, 'sk-test');
    process.env.ANTHROPIC_AUTH_TOKEN = 'token-test';
    for (const env of [crawlEnv(), crawlEnv('/opt/playwright/index.mjs'), childEnv(crawlEnv())]) {
      expect(env.ANTHROPIC_API_KEY, auth).toBe('');
      expect(env.ANTHROPIC_AUTH_TOKEN, auth).toBe('');
    }
  }
  expect(crawlEnv('/opt/playwright/index.mjs').EDGE_PLAYWRIGHT).toBe('/opt/playwright/index.mjs');   // what it needs is still there
  expect(crawlEnv().PATH).toBe(process.env.PATH);
});
