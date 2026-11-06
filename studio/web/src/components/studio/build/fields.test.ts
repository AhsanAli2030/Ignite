import { describe, expect, test } from 'bun:test';
import type { MapRecord } from '@/components/studio/map/types';
import { withDetails } from '@/lib/studio/map/from-plan';
import { formFields } from './fields';

const rec = (o: Partial<MapRecord>): MapRecord => ({ id: 'order', col: 0, name: 'Orders', table: 'orders', n: 12, rows: [], cols: [['id', 'id'], ['cafe', 'text'], ['delivery_date', 'date'], ['notes', 'text'], ['created_at', 'datetime']], ...o });

describe('formFields', () => {
  test('a record with examples: its two details with their values, then its other columns empty', () => {
    expect(formFields(rec({ rows: [['QC', 'Quayside Café', 'Thu 6 Nov']], heads: ['Cafe', 'Delivery date'] }))).toEqual([
      ['Cafe', 'Quayside Café'], ['Delivery date', 'Thu 6 Nov'], ['Notes', ''],
    ]);
  });

  test('a record with no examples: its details are labels, never values (no "Name: cafe", no "text")', () => {
    const [r] = withDetails({ name: 'x', cols: 1, lanes: [], keeps: ['', ''], nodes: [], records: [rec({})], edges: [], verbs: [] }).records;
    expect(r.details).toBe(true);
    const fields = formFields(r);
    expect(fields).toEqual([['Cafe', ''], ['Delivery date', ''], ['Notes', '']]);
    expect(fields.flat()).not.toContain('text');
  });

  test('no record: a name and its details, empty', () => {
    expect(formFields(undefined)).toEqual([['Name', ''], ['Details', '']]);
  });
});
