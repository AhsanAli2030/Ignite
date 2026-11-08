import { afterEach, expect, test } from 'bun:test';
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
