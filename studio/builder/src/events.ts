/**
 * The Builder's stdout protocol: one JSON object per line. Everything else goes to stderr.
 * Lines are studio-shared JobEvents (stored), LiveJobEvents (relayed, never stored), plus
 * { type: 'session', id } once the agent session is known.
 */
import type { JobEvent, LiveJobEvent } from 'studio-shared';

/** `site.scaffolded`: a website's folder is ready, so the worker starts its dev server now, while it is written. */
export type BuilderEvent = JobEvent | LiveJobEvent | { type: 'session'; id: string } | { type: 'site.scaffolded' };

export function emit(e: BuilderEvent) {
  // the library commands print their own tables: they switch the job protocol off
  if (process.env.STUDIO_EVENTS === 'off') return;
  process.stdout.write(`${JSON.stringify(e)}\n`);
}

export const log = (...xs: unknown[]) => process.stderr.write(`${xs.map(String).join(' ')}\n`);

/** Text out of whatever shape the Bash tool response has (string, {stdout, stderr}, content blocks). */
export function responseText(r: unknown): string {
  if (typeof r === 'string') return r;
  if (!r || typeof r !== 'object') return '';
  const o = r as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of ['stdout', 'stderr', 'output', 'content', 'text']) {
    const v = o[k];
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) for (const b of v) parts.push(responseText(b));
  }
  return parts.length ? parts.join('\n') : JSON.stringify(r);
}

/** `bun run app:check` → the summary line "✓|✗ <Title>: … — N error(s), M warning(s)". */
export function parseCheck(out: string): { ok: boolean; errors: number; warnings: number; detail?: string } | null {
  const m = /([✓✗])\s.+?—\s*(\d+)\s+error\(s\),\s*(\d+)\s+warning\(s\)/.exec(out);
  if (m) {
    const errors = Number(m[2]);
    const lines = out.split('\n').filter((l) => !/error\(s\)/.test(l));
    const marked = lines.filter((l) => /^\s*✗\s/.test(l));
    const firstErrors = (marked.length ? marked : lines.filter((l) => /\berror\b/i.test(l))).slice(0, 3).map((l) => l.trim().replace(/^✗\s*/, '').slice(0, 160));
    return { ok: m[1] === '✓' && errors === 0, errors, warnings: Number(m[3]), detail: errors ? firstErrors.join(' · ') || undefined : undefined };
  }
  // No model at all (the manifest didn't parse): count the reported errors.
  const errs = out.split('\n').filter((l) => /^\s*✗\s/.test(l) || /^\s*error\b/i.test(l));
  if (errs.length) return { ok: false, errors: errs.length, warnings: 0, detail: errs.slice(0, 3).map((l) => l.trim().replace(/^✗\s*/, '').slice(0, 160)).join(' · ') };
  return null;
}

/** `bun run app:create|app:gen` → did it generate and seed, and how many scenarios replayed. */
export function parseSeed(out: string, cmd: 'app:create' | 'app:gen'): { ok: boolean; detail: string } {
  const scenarios = [...out.matchAll(/✓\s+(.+?)\s+\((\d+) steps?, \d+ ms\)/g)];
  const steps = scenarios.reduce((n, m) => n + Number(m[2]), 0);
  const skipped = /scenarios: (\d+) of (\d+) already in this database/.exec(out);
  const failure = out.split('\n').find((l) => /^\s*✗\s/.test(l));
  const generated = cmd === 'app:create' ? /✓ .+ ready → gen-projects\//.test(out) : /restart the dev servers to pick up the changes/.test(out);
  const ok = generated && !failure;
  const parts: string[] = [];
  if (scenarios.length) parts.push(`${scenarios.length} scenario${scenarios.length === 1 ? '' : 's'} · ${steps} steps replayed`);
  if (skipped) parts.push(`${skipped[1]} of ${skipped[2]} already replayed`);
  if (failure) parts.push(failure.replace(/^\s*✗\s*/, '').slice(0, 220));
  if (!parts.length) parts.push(ok ? 'generated' : 'did not finish');
  return { ok, detail: parts.join(' · ') };
}

/** The first sentence of an assistant reply, for a readable `note`. */
export function firstSentence(text: string, max = 160): string | null {
  const t = text.replace(/[#*`_>]+/g, '').replace(/\s+/g, ' ').trim();
  if (t.length < 12) return null;
  const s = /^(.+?[.!?])(\s|$)/.exec(t)?.[1] ?? t;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
