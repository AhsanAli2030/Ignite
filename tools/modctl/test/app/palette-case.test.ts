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

test.each([
  ['a side', 'border-b-mutedForeground border-x-primaryForeground', 'border-b-muted-foreground border-x-primary-foreground'],
  ['an offset', 'ring-offset-primaryForeground ring-mutedForeground', 'ring-offset-primary-foreground ring-muted-foreground'],
  ['another colour utility', 'accent-primaryForeground fill-mutedForeground divide-cardForeground', 'accent-primary-foreground fill-muted-foreground divide-card-foreground'],
  ['an important mark before', '!text-primaryForeground md:!bg-mutedForeground', '!text-primary-foreground md:!bg-muted-foreground'],
  ['an important mark after', 'text-primaryForeground! hover:text-mutedForeground/80!', 'text-primary-foreground! hover:text-muted-foreground/80!'],
  ['an arbitrary variant', '[&_svg]:text-primaryForeground [&>*]:text-mutedForeground', '[&_svg]:text-primary-foreground [&>*]:text-muted-foreground'],
  ['an arbitrary variant with a colon in it', '[&:hover]:text-primaryForeground has-[:checked]:bg-mutedForeground', '[&:hover]:text-primary-foreground has-[:checked]:bg-muted-foreground'],
  ['a data variant', 'data-[state=on]:text-primaryForeground data-[state=selected]:text-mutedForeground', 'data-[state=on]:text-primary-foreground data-[state=selected]:text-muted-foreground'],
  ['stacked variants', 'dark:md:group-hover:data-[state=on]:text-primaryForeground', 'dark:md:group-hover:data-[state=on]:text-primary-foreground'],
  ['an arbitrary opacity', 'text-primaryForeground/[.8] bg-mutedForeground/[0.5] text-cardForeground/(--o)', 'text-primary-foreground/[.8] bg-muted-foreground/[0.5] text-card-foreground/(--o)'],
  ['every form at once', '[&_svg]:!border-t-mutedForeground/[.8]!', '[&_svg]:!border-t-muted-foreground/[.8]!'],
])('%s is spelled as the utility is', (_, from, to) => {
  expect(paletteCase(from)).toBe(to);
});

test('what only looks like a camelCase foreground is not rewritten', () => {
  const same = [
    'text-xForegroundy', 'myForeground', 'text-sidebarPrimaryForeground', 'text-fooBarForeground', 'text-mutedForeground-x',
    'bg-[url(Foreground)]', 'bg-[url(/img/xForeground.png)]', 'content-["text-xForeground"]', '"text-primaryForeground"',
    '[color:var(--primaryForeground)]', '[--mutedForeground:red]', 'grid-cols-primaryForeground', 'peer-primaryForeground',
    'data-[x=text-primaryForeground]:flex', '[&_.text-primaryForeground]:flex', 'size-mutedForeground', 'text-Foreground', 'text-',
  ].join(' ');
  expect(paletteCase(same)).toBe(same);
});

test('whitespace between classes is kept exactly', () => {
  expect(paletteCase('text-primaryForeground\n  bg-primary\ttext-mutedForeground')).toBe('text-primary-foreground\n  bg-primary\ttext-muted-foreground');
});
