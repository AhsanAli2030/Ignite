import { expect, mock, test } from 'bun:test';

/** The session probe on load gives up after 15 s, like sign-in: a server that holds the connection and never replies must not keep the loader up for ever. */
const calls: { path: string; options: unknown }[] = [];
mock.module('./api-client', () => ({
  apiClient: {
    get: async (path: string, options: unknown) => { calls.push({ path, options }); return { user: { id: 'u1', email: 'a@b.co', firstName: 'A', lastName: 'B', fullName: 'A B', roles: ['ADMIN'] } }; },
    post: async () => ({}),
  },
}));

test('getProfile asks /auth/me without a redirect and with a wait of 15 s', async () => {
  const { authService } = await import('./auth.service');
  await authService.getProfile();
  expect(calls).toEqual([{ path: '/auth/me', options: { noRedirect: true, timeoutMs: 15_000 } }]);
});
