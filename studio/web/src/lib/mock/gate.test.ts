import { afterEach, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import nextConfig from '../../../next.config';

const was = process.env.NEXT_PUBLIC_STUDIO_MOCK;
afterEach(() => {
  if (was === undefined) delete process.env.NEXT_PUBLIC_STUDIO_MOCK;
  else process.env.NEXT_PUBLIC_STUDIO_MOCK = was;
});

const rewrites = () => nextConfig.rewrites!();

test('outside mock mode the whole /api/mock folder is rewritten, before any route file, to a path that is not there', async () => {
  for (const flag of [undefined, '', '0', 'true']) {
    if (flag === undefined) delete process.env.NEXT_PUBLIC_STUDIO_MOCK;
    else process.env.NEXT_PUBLIC_STUDIO_MOCK = flag;
    expect(await rewrites()).toEqual({ beforeFiles: [{ source: '/api/mock/:path*', destination: '/not-here' }], afterFiles: [], fallback: [] });
  }
});

test('in mock mode nothing is rewritten: the mock routes answer as they are', async () => {
  process.env.NEXT_PUBLIC_STUDIO_MOCK = '1';
  expect(await rewrites()).toEqual([]);
});

// The gate itself: every handler under /api/mock, run for real (not a copy of the rule).
const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'HEAD', 'OPTIONS'] as const;
const root = path.join(import.meta.dir, '../../app/api/mock');
const routes = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? routes(path.join(dir, e.name)) : /^route\.[cm]?[jt]sx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
type Handler = (req: Request, ctx: { params: Promise<Record<string, unknown>> }) => Response | Promise<Response>;
// whatever params a dynamic segment asks for ('x'; a catch-all gets an array, which is also a string-like for the handlers' purposes)
const params = () => Promise.resolve(new Proxy({}, { get: (_, key) => (key === 'then' ? undefined : ['x']) }) as Record<string, unknown>);
const handlersOf = async (file: string) => {
  const mod = (await import(file)) as Record<string, unknown>;
  return METHODS.filter((m) => m in mod).map((m) => [m, mod[m] as Handler] as const);
};

test('outside mock mode every handler under /api/mock answers a plain 404 and does nothing else, whatever the request path', async () => {
  const files = routes(root);
  expect(files.length).toBeGreaterThanOrEqual(35);
  let handlers = 0;
  for (const flag of [undefined, '', '0', 'true']) {
    if (flag === undefined) delete process.env.NEXT_PUBLIC_STUDIO_MOCK;
    else process.env.NEXT_PUBLIC_STUDIO_MOCK = flag;
    for (const file of files) {
      const found = await handlersOf(file);
      expect(found.length, `${path.relative(root, file)} exports an HTTP method`).toBeGreaterThan(0);
      for (const [method, handler] of found) {
        // the encoded spelling a client could send: the handler cannot depend on how the path was written
        const req = new Request('http://localhost/api/%6Dock/studio/anything?path=SPEC.md', { method, ...(method === 'GET' || method === 'HEAD' ? {} : { body: '{}', headers: { 'content-type': 'application/json' } }) });
        const res = await handler(req, { params: params() });
        expect(res.status, `${method} ${path.relative(root, file)} with the flag ${JSON.stringify(flag)}`).toBe(404);
        expect(await res.text(), `${method} ${path.relative(root, file)} body`).toBe('');
        handlers++;
      }
    }
  }
  expect(handlers).toBeGreaterThanOrEqual(44 * 4);
});

test('in mock mode the same handlers run: a list answers, a bad body is refused, a missing file name is asked for', async () => {
  process.env.NEXT_PUBLIC_STUDIO_MOCK = '1';
  const ask = async (rel: string, method: string, body?: string, search = '') => {
    const handler = (await handlersOf(path.join(root, rel))).find(([m]) => m === method)![1];
    return handler(new Request(`http://localhost/api/mock/studio${search}`, { method, body, headers: body ? { 'content-type': 'application/json' } : undefined }), { params: Promise.resolve({ slug: 'tidemark' }) });
  };
  expect((await ask('studio/projects/route.ts', 'GET')).status).toBe(200);
  expect((await ask('studio/%5Fscenario/route.ts', 'POST', '{}')).status).toBe(400);
  expect((await ask('studio/projects/[slug]/spec/file/route.ts', 'GET')).status).toBe(400);
});
