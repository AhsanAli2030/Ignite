import { expect, test } from 'bun:test';
import type { PageState } from '../../src';
import { nodeStateOf } from '../../src/map/build-states';

test('a page card is a node state: nothing written is raw, work in progress fires, ready is built', () => {
  const rows: [PageState, ReturnType<typeof nodeStateOf>][] = [
    ['planned', 'raw'], ['writing', 'firing'], ['checking', 'firing'], ['fixing', 'firing'], ['ready', 'built'], ['failed', 'failed'],
  ];
  for (const [s, n] of rows) expect(nodeStateOf(s)).toBe(n);
});
