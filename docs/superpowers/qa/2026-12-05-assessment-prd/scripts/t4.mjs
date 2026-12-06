import { readFileSync } from 'node:fs';
import { browser, as, api } from './app.mjs';
const content = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/docs/superpowers/qa/2026-12-05-assessment-prd/content-quizzes.json', 'utf8')).quizzes;
const { draft, made } = JSON.parse(readFileSync('made.json', 'utf8'));
const s = (r, n = 300) => r.status + ' ' + JSON.stringify(r.body).slice(0, n);
const L = await as('alinavarga');
const me = await api(L, 'GET', '/opsgrade/learner-profiles?limit=5');
console.log('learner sees profiles:', me.body.total, JSON.stringify(me.body.data?.[0]).slice(0, 420));
// R17.5 a draft is hidden from the learner
console.log('draft quiz as learner →', s(await api(L, 'GET', '/opsgrade/quizes/' + draft.id), 160));
// R11.5 the answer key never reaches the learner
const iam = made.find((m) => m.title.startsWith('Least-privilege')); const net2 = made.find((m) => m.title.startsWith('Right-sizing'));
const d = await api(L, 'GET', '/opsgrade/quizes/' + net2.id);
const raw = JSON.stringify(d.body);
console.log('quiz detail as learner', d.status, 'questions:', d.body.questions?.questions?.length, '| has "answer":', /"answer"/.test(raw), '| has points:', /"points"/.test(raw), '| explanation sent before attempt:', !!d.body.explanation);
const list = await api(L, 'GET', '/opsgrade/quizes?limit=50');
console.log('quiz list as learner', list.status, 'total', list.body.total, 'states', JSON.stringify((list.body.data ?? []).reduce((a, x) => (a[x.state] = (a[x.state] ?? 0) + 1, a), {})), '| answer in list:', /"answer"/.test(JSON.stringify(list.body)), '| pathways', JSON.stringify([...new Set((list.body.data ?? []).map((x) => x.pathway?.name ?? x.pathwayId))]));
// R8.1 scoring: right, wrong, part, over-selected, boundaries
const q = content.find((x) => x.title.startsWith('Right-sizing'));
const right = Object.fromEntries(q.questions.map((x) => [x.id, x.answer]));
const cases = {
  'all right': right,
  'all wrong': { q1: 'Do nothing: low use is always safe', q2: ['A full disk'], q3: false, q4: 9, q5: 'A shop\'s website during a sale' },
  'only q1 answered': { q1: right.q1 },
  'q2 over-selected (right two + a wrong one)': { ...right, q2: [...right.q2, 'A full disk'] },
  'q2 one of two': { ...right, q2: [right.q2[0]] },
  'number as text "2"': { ...right, q4: '2' },
  'number 2.0': { ...right, q4: 2.0 },
  'empty': {},
};
for (const [name, answers] of Object.entries(cases)) {
  const r = await api(L, 'POST', '/opsgrade/attempts', { quizId: net2.id, answers });
  console.log('attempt', name.padEnd(44), '→', r.status, 'score', r.body.score, '/', r.body.maxScore, 'percent', r.body.percent, r.status >= 300 ? JSON.stringify(r.body).slice(0, 200) : '');
}
// text answer: case and spaces
const qi = content.find((x) => x.title.startsWith('Least-privilege')); const ri = Object.fromEntries(qi.questions.map((x) => [x.id, x.answer]));
const t = await api(L, 'POST', '/opsgrade/attempts', { quizId: iam.id, answers: { ...ri, q5: '  mfa ' } });
console.log('text "  mfa " vs MFA →', t.status, 'score', t.body.score, '/', t.body.maxScore);
// R8.7 the learner cannot write their own score, or someone else as the learner
const cheat = await api(L, 'POST', '/opsgrade/attempts', { quizId: net2.id, answers: {}, score: 10, percent: 100, maxScore: 10 });
console.log('learner sends score:10 with empty answers →', cheat.status, 'score', cheat.body.score, JSON.stringify(cheat.body).slice(0, 160));
const mine = (await api(L, 'GET', '/opsgrade/attempts?limit=50')).body;
console.log('my attempts', mine.total, '| response to attempt includes key?', /"answer"/.test(JSON.stringify(t.body)));
console.log('edit attempt →', s(await api(L, 'PATCH', '/opsgrade/attempts/' + t.body.id, { answers: ri }), 120), '| delete →', s(await api(L, 'DELETE', '/opsgrade/attempts/' + t.body.id), 120));
// draft quiz attempt, and a quiz of another pathway
console.log('attempt on draft →', s(await api(L, 'POST', '/opsgrade/attempts', { quizId: draft.id, answers: {} }), 200));
// after the attempt: does the learner now get the key / explanation to review?
const after = await api(L, 'GET', '/opsgrade/attempts/' + t.body.id);
console.log('attempt detail keys', Object.keys(after.body).join(','));
await browser.close();
