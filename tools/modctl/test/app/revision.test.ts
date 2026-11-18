import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadApp } from '../../src/app/model';

/** The revision an app carries as `data-studio-rev` is the one Studio works out from the same file: the sha1 of the manifest as parsed and written again as JSON, 12 hex digits (the API and the website builder pin the same rule at a fixed value). */
test('the revision of a golden spec is the sha1 of its manifest file as parsed and written again', () => {
  const file = readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', 'booking', 'booking.manifest.json'), 'utf8');
  const loaded = loadApp('booking');
  if (!('model' in loaded)) throw new Error('booking does not load');
  expect(loaded.model.revision).toBe(createHash('sha1').update(JSON.stringify(JSON.parse(file))).digest('hex').slice(0, 12));
  expect(loaded.model.revision).toMatch(/^[0-9a-f]{12}$/);
});
