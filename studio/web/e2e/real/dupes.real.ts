import { test, expect } from '@playwright/test';
import { frames, signedIn } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R: the interviewer holds what it will ask later, never the question it asks now (the map would draw it twice). Three turns of a
 * real interview: after each, no open question is held under the label and subject of the question that is open. A Claude run per turn.
 */
type Msg = { role: string; label: string | null; about: string | null; suggestions: string[]; text: string };
type Brief = { data: { openQuestions: { text: string; label: string; about: string }[] } };

test('no held open question is the question being asked', async ({ request }) => {
  test.setTimeout(10 * 60_000);
  await signedIn(request);
  const api = `${REAL_API}/apis/v1/studio/projects`;
  const p = (await (await request.post(api, { data: { line: 'A tracker for a school bake sale: who baked what, what sold, and what is left', depth: 'standard' } })).json()) as { slug: string };
  for (let i = 0; i < 120; i++) {
    if (!((await (await request.get(`${api}/${p.slug}`)).json()) as { thinking: boolean }).thinking) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (let turn = 0; turn < 4; turn++) {
    const msgs = (await (await request.get(`${api}/${p.slug}/messages`)).json()) as Msg[];
    const open = msgs.filter((m) => m.role === 'STUDIO').at(-1)!;
    const held = ((await (await request.get(`${api}/${p.slug}/brief`)).json()) as Brief).data.openQuestions;
    console.log(`turn ${turn}: open “${open.label}” about ${open.about}; held ${JSON.stringify(held.map((q) => [q.label, q.about]))}`);
    for (const q of held) expect(!(q.label && q.label.trim().toLowerCase() === (open.label ?? '').trim().toLowerCase() && (q.about ?? '') === (open.about ?? ''))).toBe(true);
    const res = await request.post(`${api}/${p.slug}/messages`, { data: { text: open.suggestions[0] ?? 'Decide for me' } });
    frames(await res.text());
  }
});
