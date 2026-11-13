import { afterEach, expect, test } from 'bun:test';
import { claudeAuth, claudeChildEnv, claudeProblem } from '../src/studio/paths';
import { childEnv } from '../src/studio/proc';

/** How a Claude child is signed in, by STUDIO_CLAUDE_AUTH: `interview-key` puts only the interviewer on the API key. */
const saved = { ...process.env };
afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });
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

test('the key reaches only the interviewer once the child’s environment is built, and a build child never has it', () => {
  mode('interview-key', 'sk-test');
  expect(childEnv(claudeChildEnv(true)).ANTHROPIC_API_KEY).toBe('sk-test');
  expect(childEnv(claudeChildEnv()).ANTHROPIC_API_KEY).toBe('');
});
