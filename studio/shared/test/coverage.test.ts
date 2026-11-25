import { expect, test } from 'bun:test';
import { briefReady, coverage, demoKey, emptyBrief, lint, lookKey, moduleProblems } from '../src';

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

test('the parts of the app (`modules`) change nothing that gates or prepares the build: coverage, the look’s key, the demo rows’ key; lint only advises', () => {
  const b = emptyBrief();
  b.roles = [{ key: 'desk', label: 'Front desk', description: 'Books the visits', staff: true }] as never;
  b.records = [{ key: 'visit', label: 'Visit', description: '', fields: [] }, { key: 'patient', label: 'Patient', description: '', fields: [] }] as never;
  b.lifecycles = [{ record: 'visit', states: [{ key: 'BOOKED', label: 'Booked' }, { key: 'DONE', label: 'Done', final: true }], moves: [{ key: 'finish', label: 'Finish', from: ['BOOKED'], to: 'DONE', roles: ['desk'] }] }] as never;
  // one part where 2 to 6 are told, naming a role the Brief doesn't have: two problems, both advice
  const told = { ...b, modules: [{ key: 'bookings', label: 'Bookings', summary: '', roles: ['desk', 'ghost'], records: ['visit'] }] };
  expect(coverage(told)).toEqual(coverage(b));
  expect(lookKey(told)).toBe(lookKey(b));
  expect(demoKey(told)).toBe(demoKey(b));
  expect(briefReady(told)).toBe(briefReady(b));
  expect(lint(told).filter((i) => i.section === 'Modules')).toEqual([
    { level: 'advisory', section: 'Modules', message: 'Split the app into 2 to 6 areas: it has 1' },
    { level: 'advisory', section: 'Modules', message: 'Bookings names an unknown role "ghost"' },
  ]);
  expect(moduleProblems(b)).toEqual([]);   // an older Brief names no parts: nothing to say (the film works them out)
  // the interviewer writes the parts before the people and records they name (the film's order): none of those is unknown yet
  const first = { ...emptyBrief(), modules: [{ key: 'bookings', label: 'Bookings', summary: '', roles: ['desk'], records: ['visit'] }, { key: 'billing', label: 'Billing', summary: '', roles: ['desk'], records: ['invoice'] }] };
  expect(moduleProblems(first)).toEqual([]);
});
