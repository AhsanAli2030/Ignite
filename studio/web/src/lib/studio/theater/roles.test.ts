import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROLE_COUNT, roleBook, roleColours, roleVars, toneOf } from './roles';

const brief = { roles: [
  { key: 'patient', label: 'Patient' }, { key: 'frontDesk', label: 'Front desk' }, { key: 'physio', label: 'Physio' }, { key: 'manager', label: 'Operations manager' },
] } as never;

describe('a role takes its colour from the Brief', () => {
  test('in the Brief’s order, by its name in the Spec, with the Brief’s words', () => {
    const book = roleBook(brief, [{ name: 'MANAGER', label: 'Manager', staff: true }, { name: 'PATIENT', label: 'Patient', staff: false }]);
    expect(Object.keys(book)).toEqual(['PATIENT', 'FRONT_DESK', 'PHYSIO', 'MANAGER']);
    expect(book.FRONT_DESK).toEqual({ i: 1, label: 'Front desk' });
    expect(book.MANAGER.label).toBe('Operations manager');
  });

  test('a role the Brief does not name comes after its roles, in the Spec’s order', () => {
    const book = roleBook(brief, [{ name: 'ADMIN', label: 'Administrator', staff: true }, { name: 'PHYSIO', label: 'Physio', staff: true }]);
    expect(book.ADMIN).toEqual({ i: 4, label: 'Administrator' });
    expect(toneOf(book, 'NOBODY')).toBeNull();
  });

  test('a seventh role takes the first colour again', () => {
    const seven = { roles: 'abcdefg'.split('').map((k) => ({ key: k, label: k })) } as never;
    const book = roleBook(seven);
    expect(book.G.i).toBe(6);
    expect(roleVars(book.G)).toEqual(roleVars(book.A));
    expect(roleVars(book.F).line).toBe('var(--role-6)');
  });

  test('a role is found however the canvas names it', () => {
    const book = roleBook(brief);
    expect(toneOf(book, 'FRONT_DESK')?.i).toBe(1);
    expect(toneOf(book, 'frontDesk')?.i).toBe(1);
    expect(toneOf(book, '@physio')?.i).toBe(2);
  });
});

describe('the colour tokens are the design’s table', () => {
  const css = readFileSync(join(import.meta.dir, '../../../app/globals.css'), 'utf8');
  // the role blocks: dark first (it is the default), then light
  const blocks = [...css.matchAll(/(:root,\s*\[data-theme='dark'\]|\[data-theme='light'\])\s*\{([^}]*--role-1:[^}]*)\}/g)];
  const tokens = (body: string) => Object.fromEntries([...body.matchAll(/--(role-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

  test('both themes define every role', () => {
    expect(blocks.map((b) => (b[1].includes('light') ? 'light' : 'dark'))).toEqual(['dark', 'light']);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`${theme}: line, chip and words as the table makes them`, () => {
      const t = tokens(blocks.find((b) => b[1].includes(theme === 'light' ? 'light' : 'dark'))![2]);
      for (let i = 0; i < ROLE_COUNT; i++) {
        const c = roleColours(i, theme);
        expect([t[`role-${i + 1}`], t[`role-${i + 1}-chip`], t[`role-${i + 1}-chip-ink`]]).toEqual([c.line, c.chip, c.ink]);
      }
    });
  }

  test('the values the person approved', () => {
    expect(roleColours(0, 'light')).toEqual({ line: 'hsl(262 64% 52%)', chip: 'hsl(262 64% 90%)', ink: 'hsl(262 60% 28%)' });
    expect(roleColours(2, 'light')).toEqual({ line: 'hsl(30 38% 52%)', chip: 'hsl(30 38% 90%)', ink: 'hsl(30 48% 28%)' });
    expect(roleColours(5, 'dark')).toEqual({ line: 'hsl(90 32% 62%)', chip: 'hsl(90 32% 22%)', ink: 'hsl(90 32% 85%)' });
  });
});
