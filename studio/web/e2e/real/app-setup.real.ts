import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUT, answerRounds, frames, signedIn } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R: one small app (`STUDIO_REAL_KIND=SITE`: a website), from its one-liner to a brief ready to approve, through the API (the same calls the screens make).
 * An app's interview is plan mode: Studio reads the line, asks at most two rounds of questions (each answered as the card sends it: the first question's first
 * answer picked, Studio's picks kept on the rest) and ends with the brief written. A website's is one question a turn: answers by pick (the previewed effects
 * apply) and by typed words, until the brief is ready. Writes `out/real-app.json` with the slug for the specs that follow. A Claude run per read (a website: per answer).
 */
const KIND = process.env.STUDIO_REAL_KIND === 'SITE' ? 'SITE' : 'APP';
const LINE = KIND === 'SITE'
  ? 'A website for a neighbourhood bakery: the menu, opening hours, and a form for collection orders'
  : 'A shared prep checklist for a small bakery: bakers tick off the morning jobs, and the owner sees what is left';
type Msg = { id: string; role: string; text: string; suggestions: string[]; effects: ({ path: string }[] | null)[] | null };
type Brief = { left: number | null; coverage: number; approvedAt: string | null; lint: { level: string }[] };

test('an app from one line to a brief ready to approve', async ({ request }) => {
  test.setTimeout(20 * 60_000);
  await signedIn(request);
  const api = `${REAL_API}/apis/v1/studio/projects`;
  const made = await request.post(api, { data: { line: LINE, depth: 'quick', kind: KIND } });
  expect(made.status()).toBe(201);
  const p = (await made.json()) as { slug: string; thinking: boolean };
  expect(p.thinking).toBe(true);
  for (let i = 0; i < 120; i++) {
    if (!((await (await request.get(`${api}/${p.slug}`)).json()) as { thinking: boolean }).thinking) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const msgs = async () => (await (await request.get(`${api}/${p.slug}/messages`)).json()) as Msg[];
  const brief = async () => (await (await request.get(`${api}/${p.slug}/brief`)).json()) as Brief;
  writeFileSync(path.join(OUT, KIND === 'SITE' ? 'real-site.json' : 'real-app.json'), JSON.stringify({ slug: p.slug }));
  if (KIND === 'APP') {
    // plan mode: the read, then each round answered (no question at all when the line said everything), and the interview done with the brief ready
    const { rounds, end } = await answerRounds(request, api, p.slug, 'first');
    const b = await brief();
    console.log(`done after ${rounds.length} round(s), ${rounds.reduce((n, r) => n + r.questions.length, 0)} question(s): coverage ${b.coverage}, blocking ${b.lint.filter((l) => l.level === 'blocking').length}`);
    expect(end.interview).toBe('done');
    expect(end.briefReady).toBe(true);
    expect(b.lint.filter((l) => l.level === 'blocking')).toEqual([]);
    return;
  }
  let usedPick = false;
  for (let turn = 0; turn < 8; turn++) {
    const b = await brief();
    if (b.left === 0) break;
    const open = (await msgs()).filter((m) => m.role === 'STUDIO').at(-1)!;
    const at = open.effects?.findIndex((e) => e && e.length) ?? -1;
    // "Review the brief" is no answer: the page opens the brief for it and sends nothing (NOT_ANSWERS in the thread's line.ts)
    const answers = open.suggestions.filter((s) => s !== 'Review the brief');
    const body = at >= 0 && !usedPick ? { text: open.suggestions[at], pick: { message: open.id, option: at } } : { text: answers[0] ?? 'Decide for me' };
    if ('pick' in body) usedPick = true;
    const res = await request.post(`${api}/${p.slug}/messages`, { data: body });
    expect(res.status()).toBe(200);
    const events = frames(await res.text());
    console.log(`turn ${turn + 1}${'pick' in body ? ' (a pick)' : ''}: ${events.filter((e) => e.type === 'brief.patch').length} patches, ${events.some((e) => e.type === 'question.done') ? 'question' : 'NO QUESTION'}`);
    expect(events.some((e) => e.type === 'error')).toBe(false);
  }
  // a website's missing facts are settled on its Brief page (they block the approval until they are): the one the order form needs
  if (KIND === 'SITE' && (await brief()).lint.some((l) => l.level === 'blocking')) {
    const put = await request.patch(`${api}/${p.slug}/brief`, { data: { patches: [{ path: 'contact.forms.0.sendTo', value: 'orders@hearthandcrumb.example' }, { path: 'contact.email', value: 'hello@hearthandcrumb.example' }] } });
    expect(put.status()).toBe(200);
  }
  const b = await brief();
  console.log(`ready: left ${b.left}, coverage ${b.coverage}, blocking ${b.lint.filter((l) => l.level === 'blocking').length}, pick used ${usedPick}`);
  expect(b.left).toBe(0);
  expect(b.lint.filter((l) => l.level === 'blocking')).toEqual([]);
});
