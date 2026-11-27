/**
 * What the scripted Studio clients share (studio-e2e.ts for apps, site-e2e.ts for websites): signing in, calling the
 * API with the session cookie, waiting for jobs, running a job again when the network dropped, and finding the Build
 * that a one-run Approve starts beside its Spec.
 */
import { existsSync, readdirSync, readFileSync, statfsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const flag = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
export const API = flag('api') ?? 'http://localhost:3201/apis/v1';
export const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the Studio API ---------- */

let cookie = '';
export async function signIn() {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.STUDIO_BENCH_EMAIL ?? 'admin@studio.dev', password: process.env.STUDIO_BENCH_PASSWORD ?? 'admin123' }) });
  if (!r.ok) throw new Error(`sign-in failed: ${r.status}`);
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
export async function api<T = any>(p: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const method = init.method ?? 'GET';
  // a read that meets a busy server (a 5xx, a dropped connection) is asked again: it changes nothing. A write is
  // never repeated, so nothing is approved or created twice
  for (let attempt = 0; ; attempt++) {
    const again = method === 'GET' && attempt < 3;
    let r: Response;
    try {
      r = await fetch(`${API}${p}`, { method, headers: { 'content-type': 'application/json', cookie }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch (e) {
      if (again) { await sleep(3000 * (attempt + 1)); continue; }
      throw e;
    }
    if (r.status === 401 && retry) { await signIn(); return api(p, init, false); }
    const t = await r.text();
    if (r.status >= 500 && again) { await sleep(3000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${t.slice(0, 300)}`);
    return (t ? JSON.parse(t) : null) as T;
  }
}
export async function until(jobId: string, label: string) {
  const t0 = Date.now();
  for (;;) {
    const j = await api(`/studio/jobs/${jobId}`);
    if (!['QUEUED', 'RUNNING'].includes(j.status)) return { ...j, seconds: Math.round((Date.now() - t0) / 1000) };
    if (Date.now() - t0 > 60 * 60_000) throw new Error(`${label} still running after an hour`);
    await sleep(5000);
  }
}
/** Did a job stop because the network dropped (the model or the package registry out of reach)? */
export function networkStopped(jobId: string, error: string | null | undefined): boolean {
  const dir = path.join(ROOT, 'studio-data', 'jobs', jobId);
  const logs = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.log')).map((f) => readFileSync(path.join(dir, f), 'utf8').slice(-200_000)).join('\n') : '';
  return /ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|Can't reach the API server|socket hang up/i.test(`${error ?? ''}\n${logs}`) || /Cannot find module '[^']+'/.test(error ?? '');
}

/** Waits until the model API and the package registry answer again (a dropped connection comes back). */
export async function networkBack() {
  for (let i = 0; i < 120; i++) {
    const ok = await Promise.all(['https://api.anthropic.com/', 'https://registry.npmjs.org/'].map((u) => fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(8000) }).then(() => true, () => false)));
    if (ok.every(Boolean)) return;
    if (i % 6 === 0) log('  waiting for the network to come back…');
    await sleep(10_000);
  }
}

/** A job that stopped on a dropped connection runs again (a build continues from what it wrote), at most twice. */
export async function settle(jobId: string, label: string, slug: string): Promise<any> {
  let job = await until(jobId, label);
  for (let attempt = 0; attempt < 2 && job.status === 'FAILED' && networkStopped(job.id, job.error); attempt++) {
    log(`  ${slug}: ${label} stopped on a dropped connection — running it again`);
    await networkBack();
    const again = label === 'build'
      ? await api(`/studio/jobs/${job.id}/continue`, { method: 'POST' }).catch(() => api(`/studio/jobs/${job.id}/retry`, { method: 'POST' }))
      : await api(`/studio/jobs/${job.id}/retry`, { method: 'POST' });
    job = { ...(await until(again.id, label)), retried: attempt + 1 };
  }
  return job;
}

export async function eventsOf(jobId: string): Promise<any[]> {
  const r = await fetch(`${API}/studio/jobs/${jobId}/events`, { headers: { cookie } });
  const text = await r.text();
  return text.split('\n\n').map((f) => f.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('')).filter(Boolean).map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
}

/**
 * The Build of an approved Spec. A one-run Approve (the default for apps and interview websites) starts the Build
 * beside the Spec, linked by `ref`; the two-step path (a website from a URL, an old Brief) waits for the Spec and asks
 * for the Build with `spec/approve`. Returns the Build's job id, or null when the Spec failed before one existed.
 */
export async function buildJobOf(slug: string, specId: string): Promise<string | null> {
  const companion = async () => (await api<any[]>(`/studio/projects/${slug}/jobs`)).find((j) => j.kind === 'BUILD' && j.ref === specId)?.id as string | undefined;
  for (;;) {
    const found = await companion();
    if (found) return found;
    const spec = await api(`/studio/jobs/${specId}`);
    if (!['QUEUED', 'RUNNING'].includes(spec.status)) {
      // the companion may have been created as the Spec ended: one more look before asking for it
      const late = await companion();
      if (late) return late;
      if (spec.status !== 'PASSED') return null;
      return (await api(`/studio/projects/${slug}/spec/approve`, { method: 'POST' })).job.id;
    }
    await sleep(5000);
  }
}

/** Free space on the disk the apps are built on, in GB. */
export const freeGb = () => { const f = statfsSync(ROOT); return (f.bavail * f.bsize) / 1e9; };
