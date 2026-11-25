import { test, expect } from '@playwright/test';
import { MAX_ROUNDS, openRound, signedIn, untilInterview } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R, in plan mode: the interviewer holds what it will ask later, never a question it asks now (the brief would hold it twice), and a follow-up round never
 * asks again what the first round asked. A real app interview: after each read that asks, no open question the brief holds is under the header and subject of a
 * question in the round, and no question of the follow-up has a header of the first round's. Each round is answered with Studio's picks. A Claude run per read.
 */
type Brief = { data: { openQuestions: { text: string; label: string; about: string }[] } };
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

test('no held open question is a question being asked, and no follow-up asks again', async ({ request }) => {
  test.setTimeout(15 * 60_000);
  await signedIn(request);
  const api = `${REAL_API}/apis/v1/studio/projects`;
  const p = (await (await request.post(api, { data: { line: 'A tracker for a school bake sale: who baked what, what sold, and what is left', depth: 'standard' } })).json()) as { slug: string };
  const asked: string[] = [];
  for (let n = 1; ; n++) {
    const v = await untilInterview(request, api, p.slug);
    if (v.interview !== 'asking') { console.log(`the interview is ${v.interview} after ${n - 1} round(s)`); break; }
    expect(n, `no more than ${MAX_ROUNDS} rounds`).toBeLessThanOrEqual(MAX_ROUNDS);
    const round = (await openRound(request, api, p.slug))!;
    const held = ((await (await request.get(`${api}/${p.slug}/brief`)).json()) as Brief).data.openQuestions;
    console.log(`round ${round.batch}: ${JSON.stringify(round.questions.map((q) => [q.header, q.about]))}; held ${JSON.stringify(held.map((q) => [q.label, q.about]))}`);
    for (const q of round.questions) {
      for (const h of held) expect(!(h.label && same(h.label, q.header) && same(h.about, q.about)), `“${q.header}” is asked and held`).toBe(true);
      expect(asked.some((a) => same(a, q.header)), `“${q.header}” was asked in an earlier round`).toBe(false);
    }
    asked.push(...round.questions.map((q) => q.header));
    const res = await request.post(`${api}/${p.slug}/answers`, { data: { questionsId: round.id, answers: [], note: '' } });
    expect(res.status()).toBe(200);
  }
});
