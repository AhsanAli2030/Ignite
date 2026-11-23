import { describe, expect, test } from 'bun:test';
import { entityTable } from 'studio-shared';
import { columnWords, shownColumns, tableSize } from './erd-model';

const booking = entityTable({ model: 'Booking', fields: { owner: { relation: 'OwnerProfile' }, dog: { relation: 'Dog' }, startsAt: 'datetime', dateOfBirth: 'date?', status: { values: ['BOOKED', 'NO_SHOW'] } }, audit: true }, true).table;

describe('Simple: a table shows its fields in words', () => {
  test('a field’s name in words: a link is the thing it links to', () => {
    expect(columnWords('ownerId')).toBe('Owner');
    expect(columnWords('owner')).toBe('Owner');
    expect(columnWords('dateOfBirth')).toBe('Date of birth');
    expect(columnWords('startsAt')).toBe('Starts at');
    expect(columnWords('FRONT_DESK')).toBe('Front desk');
    expect(columnWords('paid_on')).toBe('Paid on');
  });

  test('no id and nothing the system keeps; Technical shows every column', () => {
    expect(shownColumns(booking, 'words').map((c) => columnWords(c.name))).toEqual(['Owner', 'Dog', 'Starts at', 'Date of birth', 'Status']);
    expect(shownColumns(booking, 'all').map((c) => c.name)).toEqual(['id', 'ownerId', 'dogId', 'startsAt', 'dateOfBirth', 'status', 'state', 'createdById', 'updatedById', 'createdAt', 'updatedAt']);
  });

  test('its size follows what it shows', () => {
    expect(tableSize(booking, 'all').height).toBeGreaterThan(tableSize(booking, 'words').height);
  });
});
