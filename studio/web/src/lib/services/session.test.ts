import { expect, test } from 'bun:test';
import { returnPath, signInHref } from './session';

test('a return path stays inside Studio', () => {
  expect(returnPath('/p/harbour?view=plan')).toBe('/p/harbour?view=plan');
  expect(returnPath('/settings')).toBe('/settings');
  for (const bad of [null, undefined, '', 'p/harbour', '//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', '/login', '/login?next=/x', '/login/']) expect(returnPath(bad)).toBeNull();
  expect(returnPath('/loginfo')).toBe('/loginfo');
});

test('sign-in links carry the page they came from, except Home', () => {
  expect(signInHref('/p/harbour?view=plan&ask=a b')).toBe('/login?next=%2Fp%2Fharbour%3Fview%3Dplan%26ask%3Da%20b');
  expect(signInHref('/')).toBe('/login');
  expect(signInHref('/login')).toBe('/login');
});
