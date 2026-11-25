import type { FullConfig } from '@playwright/test';

/**
 * `next dev` compiles a route the first time it is asked for, and a first compile takes seconds: a test that happens to be the first to need a route
 * (Stop's `cancel`, the page Sign in goes to, the form's route) would wait on the compiler, and an expectation that has nothing to do with it would run out
 * of time. So every page and every mock route the specs use is asked for once, here, before any test starts. The answers do not matter (the posts go to
 * a project that is not there and are refused, so nothing in the store changes); that the route has been compiled does.
 */
const PAGES = [
  '/login', '/', '/settings', '/nowhere-at-all',
  '/p/harbour?view=brief', '/p/harbour?view=plan', '/p/harbour?view=build', '/p/harbour?view=app',
  '/p/marrowgrain?view=brief', '/p/lumenweddings?view=build', '/p/ateliertejo?view=app',
];
const MOCK = '/api/mock/studio';
const READS = [
  '/projects', '/projects/harbour', '/projects/harbour/brief', '/projects/harbour/messages', '/projects/harbour/interview/events', '/projects/harbour/jobs', '/projects/harbour/spec', '/projects/harbour/spec/model',
  '/projects/harbour/spec/file?path=README.md', '/projects/harbour/spec/closer?page=today', '/projects/harbour/assets', '/projects/harbour/usage', '/projects/marrowgrain/site', '/projects/ateliertejo/site/outbox',
  '/admin/settings', '/admin/containers', '/jobs/none', '/jobs/none/qa', '/jobs/none/events',
  '/app-preview/harbour', '/app-shot/harbour', '/site-preview/ateliertejo', '/site-shot/ateliertejo',
  '/projects/harbour/shots/today', '/_firstread',   // Home's tiles walk a built app's pages; the first read's pace is set before the first test of its spec
];
const WRITES: [string, string][] = [
  ['POST', '/jobs/none/cancel'], ['POST', '/jobs/none/continue'], ['POST', '/jobs/none/retry'],
  ['POST', '/projects/none/changes'], ['POST', '/projects/none/changes/none/undo'], ['POST', '/projects/none/assets'], ['DELETE', '/projects/none/assets/none'], ['PATCH', '/projects/none/assets/none'],
  ['POST', '/projects'], ['POST', '/projects/none/messages'], ['POST', '/projects/none/brief/approve'], ['POST', '/projects/none/brief/edits'], ['PATCH', '/projects/none/brief'],
  ['POST', '/projects/none/answers'], ['POST', '/projects/none/interview/retry'],   // an app's round and Try again (plan mode)
  ['POST', '/projects/none/spec/approve'], ['POST', '/projects/none/spec/edit'], ['POST', '/projects/none/spec/look'], ['POST', '/projects/none/preview/wake'],
  ['PATCH', '/projects/none'], ['POST', '/admin/containers/none/stop'], ['POST', '/site-preview/none/__forms/none'],
  ['POST', '/first-read'], ['POST', '/_firstread'], ['POST', '/_scenario'],   // (the last two are refused for want of what they are told, and change nothing)
];

export default async function warm(config: FullConfig) {
  const base = config.projects[0].use.baseURL ?? 'http://localhost:3220';
  // a run of the motion project alone starts no `next dev` (playwright.config.ts): there is nothing to warm
  const up = await fetch(base, { signal: AbortSignal.timeout(3_000) }).then(async (r) => { await r.body?.cancel(); return true; }, () => false);
  if (!up) return;
  const ask = async (method: string, path: string) => {
    try {
      const res = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}', signal: AbortSignal.timeout(120_000) });
      await res.body?.cancel();   // a stream is not read to its end
    } catch { /* a route that cannot be asked for is not warmed, and its tests will say so */ }
  };
  for (const p of PAGES) await ask('GET', p);
  for (const p of READS) await ask('GET', `${MOCK}${p}`);
  for (const [m, p] of WRITES) await ask(m, `${MOCK}${p}`);
}
