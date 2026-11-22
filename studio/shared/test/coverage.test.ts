import { expect, test } from 'bun:test';
import { coverage, emptyBrief } from '../src';

test('a skeleton Brief: a choice that is not a state asks for no lifecycle', () => {
  const b = emptyBrief();
  const rec = (key: string, fields: { key: string; type: string }[]) => ({ key, label: key, description: '', fields: fields.map((f) => ({ ...f, label: f.key, required: false })) });
  b.records = [rec('repair', [{ key: 'title', type: 'text' }]), rec('contractor', [{ key: 'trade', type: 'enum' }])] as never;
  b.lifecycles = [{ record: 'repair', states: [{ key: 'OPEN', label: 'Open' }, { key: 'DONE', label: 'Done' }], moves: [{ key: 'finish', label: 'Finish', from: ['OPEN'], to: 'DONE', roles: [] }] }] as never;
  expect(coverage({ ...b, skeleton: 0 }).byDimension.lifecycles).toBe(100);   // the older rule: one record with a choice, one lifecycle
  b.records[0].fields.push({ key: 'urgency', label: 'Urgency', type: 'enum', required: false } as never);
  expect(coverage({ ...b, skeleton: 0 }).byDimension.lifecycles).toBe(50);    // two records with a choice, one lifecycle
  expect(coverage({ ...b, skeleton: 1 }).byDimension.lifecycles).toBe(100);   // with the skeleton only the repair changes state
});
