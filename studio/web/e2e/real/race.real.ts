import { test, expect } from '@playwright/test';
import { draftSlug, signedIn } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R: the two-writer `Brief.rev` race against MySQL. Several writers PATCH the same unapproved brief at once: each either lands (200)
 * or is refused cleanly (503 in a sentence, never a 500), and every landed sentence is in the brief afterwards: no lost words.
 * (The approval's own refusal, a 409 when a write landed in between, is not raced here: an approval that wins queues a Plan, which costs money;
 * it is covered by the unit tests of `approveBrief`.) The project is `STUDIO_REAL_DRAFT` (an app with an unapproved brief).
 */
const SLUG = draftSlug();
const base = `${REAL_API}/apis/v1/studio/projects/${SLUG}`;

test('six writers at once: each lands or is refused in a sentence, and no landed word is lost', async ({ request }) => {
  await signedIn(request);
  const before = (await (await request.get(`${base}/brief`)).json()) as { data: { rules: { text: string }[] } };
  const words = Array.from({ length: 6 }, (_, i) => `Race rule ${Date.now()} writer ${i}`);
  const res = await Promise.all(words.map((text) => request.patch(`${base}/brief`, { data: { patches: [{ path: 'rules.-', value: { text, kind: 'validation' } }] } })));
  const outcome = await Promise.all(res.map(async (r) => ({ status: r.status(), body: await r.json().catch(() => null) })));
  console.log(outcome.map((o) => o.status).join(' '));
  for (const o of outcome) {
    expect([200, 503]).toContain(o.status);
    if (o.status === 503) expect((o.body as { message: string }).message).toBe('Studio is changing this brief right now. Try again in a moment.');
  }
  const after = (await (await request.get(`${base}/brief`)).json()) as { data: { rules: { text: string }[] } };
  const has = new Set(after.data.rules.map((r) => r.text));
  outcome.forEach((o, i) => { if (o.status === 200) expect(has.has(words[i])).toBe(true); else expect(has.has(words[i])).toBe(false); });
  expect(after.data.rules.length).toBe(before.data.rules.length + outcome.filter((o) => o.status === 200).length);
});

test('twenty writers at once still leave nothing half written', async ({ request }) => {
  await signedIn(request);
  const words = Array.from({ length: 20 }, (_, i) => `Burst rule ${Date.now()} writer ${i}`);
  const res = await Promise.all(words.map((text) => request.patch(`${base}/brief`, { data: { patches: [{ path: 'rules.-', value: { text, kind: 'validation' } }] } })));
  const statuses = res.map((r) => r.status());
  console.log(statuses.join(' '));
  expect(statuses.every((s) => s === 200 || s === 503)).toBe(true);
  const after = (await (await request.get(`${base}/brief`)).json()) as { data: { rules: { text: string }[] } };
  const has = new Set(after.data.rules.map((r) => r.text));
  statuses.forEach((s, i) => expect(has.has(words[i])).toBe(s === 200));
});
