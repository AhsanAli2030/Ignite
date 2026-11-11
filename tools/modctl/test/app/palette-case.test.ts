import { expect, test } from 'bun:test';
import { paletteCase } from '../../src/app/views/compile';

test('a camelCase palette foreground in a class is spelled as the utility is, variants and opacity kept', () => {
  expect(paletteCase('rounded-full bg-primary text-primaryForeground px-5')).toBe('rounded-full bg-primary text-primary-foreground px-5');
  expect(paletteCase('text-sm text-mutedForeground hover:text-accentForeground/80 md:border-cardForeground')).toBe('text-sm text-muted-foreground hover:text-accent-foreground/80 md:border-card-foreground');
});

test('classes that are already right, and words that only look alike, are left alone', () => {
  const same = 'text-muted-foreground bg-primary text-foreground myForeground "text-xForegroundy" sm:flex';
  expect(paletteCase(same)).toBe(same);
  expect(paletteCase('')).toBe('');
});
