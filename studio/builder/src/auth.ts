/**
 * How the Claude Code process behind the Agent SDK signs in.
 *
 * - `subscription` (default): no API credentials in its environment, so Claude Code uses the account
 *   logged in on this machine (`claude` → /login). Usage counts against that Claude plan's limits;
 *   nothing is billed to an API key. For the machine owner's own use.
 * - `api-key`: ANTHROPIC_API_KEY is passed through and every token is billed to that key.
 *
 * Set with STUDIO_CLAUDE_AUTH in studio/api/.env; the API passes it to every Builder/Interviewer run.
 */
export type ClaudeAuth = 'subscription' | 'api-key';

export const claudeAuth = (): ClaudeAuth => (process.env.STUDIO_CLAUDE_AUTH === 'api-key' ? 'api-key' : 'subscription');

/** The environment for the Claude Code process. On the subscription no API credential may leak in. */
export function claudeEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  if (claudeAuth() === 'subscription') {
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
  }
  return env;
}

/** A setup problem that stops a run before it starts, or null. */
export function authProblem(): string | null {
  if (claudeAuth() === 'api-key' && !process.env.ANTHROPIC_API_KEY) {
    return 'STUDIO_CLAUDE_AUTH is api-key but ANTHROPIC_API_KEY is not set. Put it in studio/api/.env, or use STUDIO_CLAUDE_AUTH=subscription.';
  }
  return null;
}
