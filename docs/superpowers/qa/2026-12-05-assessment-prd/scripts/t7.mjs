import { readFileSync } from 'node:fs';
import { browser, as, go, text, api, SHOTS } from './app.mjs';
const { made } = JSON.parse(readFileSync('made.json', 'utf8'));
const content = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/docs/superpowers/qa/2026-12-05-assessment-prd/content-quizzes.json', 'utf8')).quizzes;
const m = made.find((x) => x.title.startsWith('Reading a p99')); const q = content.find((x) => x.title === m.title);
const L = await as('alinavarga');
await go(L, '/learn/quizzes/' + m.id);
const reqs = []; L.on('response', async (r) => { if (r.request().method() === 'POST' && r.url().includes('/attempts')) reqs.push(r.status() + ' ' + (await r.text().catch(() => '')).slice(0, 260)); });
await L.getByRole('button', { name: 'Start' }).click().catch((e) => console.log('start', e.message.slice(0, 80)));
// keyboard only for question 1 (R7.13): focus the first radio, arrow to the right one, Enter for next
for (const [i, qu] of q.questions.entries()) {
  // deliberately miss question 2 so the review shows a wrong answer
  const ans = i === 1 ? 'Every request became slightly slower' : qu.answer;
  if (qu.kind === 'choice') { if (i === 0) { await L.getByRole('radio').first().focus(); await L.keyboard.press('Space'); } else await L.getByLabel(ans, { exact: true }).check(); }
  else if (qu.kind === 'choices') for (const a of ans) await L.getByLabel(a, { exact: true }).check();
  else if (qu.kind === 'number') await L.locator('main input[type=number], main input[inputmode=decimal], main input[inputmode=numeric]').first().fill(String(ans));
  else if (qu.kind === 'yesNo') await L.getByLabel(ans ? 'Yes' : 'No', { exact: true }).check();
  await L.waitForTimeout(250);
  if (i === 2) await L.screenshot({ path: SHOTS + 'quiz-step3.png' });
  const last = i === q.questions.length - 1;
  if (i === 0) await L.keyboard.press('Enter'); else await L.getByRole('button', { name: last ? /send|submit|finish/i : 'Next' }).last().click();
  await L.waitForTimeout(500);
}
await L.waitForTimeout(2500);
await L.screenshot({ path: SHOTS + 'quiz-result.png', fullPage: true });
const t = await text(L); const at = t.indexOf('Reading a p99', 400);
console.log('POSTs', JSON.stringify(reqs)); console.log(t.slice(t.indexOf('QUESTIONS')).slice(0, 1800).replace(/\n/g, ' / '));
// the attempt's own page afterwards
const mine = (await api(L, 'GET', '/opsgrade/attempts?limit=1')).body.data[0];
const r = await go(L, '/learn/attempts/' + mine.id, 'attempt-review.png', true);
console.log('ATTEMPT PAGE', r.text.slice(r.text.indexOf('Opsgrade')).slice(0, 1500).replace(/\n/g, ' / '));
await browser.close();
