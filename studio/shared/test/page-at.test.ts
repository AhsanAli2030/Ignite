import { expect, test } from 'bun:test';
import { pageAt } from '../src';

const pages = ['/', '/orders', '/orders/[id]', '/orders/new'].map((path) => ({ path }));

test('an address finds its page: exact first, then [name] segments with their decoded values', () => {
  expect(pageAt(pages, '/orders/')).toEqual({ page: pages[1], params: {} });
  expect(pageAt(pages, '/orders/A%2F1?tab=x')).toEqual({ page: pages[2], params: { id: 'A/1' } });
  expect(pageAt(pages, '/orders/new#top')).toEqual({ page: pages[3], params: {} });
  expect(pageAt(pages, '/nope')).toBeNull();
  expect(pageAt(pages, '/')).toEqual({ page: pages[0], params: {} });
});

test('a page with no string path is skipped, not thrown on', () => {
  const mixed = [{ id: 'a' }, { path: 7 }, { path: null }, null, ...pages] as { path: string }[];
  expect(pageAt(mixed, '/orders/new')).toEqual({ page: pages[3], params: {} });
  expect(pageAt(mixed, '/nope')).toBeNull();
});
