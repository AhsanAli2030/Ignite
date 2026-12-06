import { readFileSync } from 'node:fs';
import { browser, as, api, users } from './app.mjs';
const { cloud, made } = JSON.parse(readFileSync('made.json', 'utf8'));
const s = (r, n = 220) => r.status + ' ' + JSON.stringify(r.body).slice(0, n);
const A = await as('janetachterberg'), L = await as('alinavarga'), I = await as('rafaeldelacroix');
const all = async (page, path) => { const out = []; for (let p = 1; p < 12; p++) { const r = await api(page, 'GET', `${path}${path.includes('?') ? '&' : '?'}limit=50&page=${p}`); if (r.status !== 200) { console.log('LIST FAIL', path, s(r)); break; } out.push(...r.body.data); if (out.length >= r.body.total || !r.body.data.length) break; } return out; };
// ---- pathway and diagnostics rules on taking a quiz
const quizzes = await all(A, '/opsgrade/quizes?state=PUBLISHED');
const other = quizzes.find((q) => q.pathwayId !== cloud);
console.log('published quizzes (admin view)', quizzes.length, '| other-pathway quiz:', other?.title);
console.log('R3.4 attempt on another pathway\'s quiz →', s(await api(L, 'POST', '/opsgrade/attempts', { quizId: other.id, answers: {} })));
const diag = quizzes.find((q) => q.pathwayId === cloud && q.mode === 'DIAGNOSTIC');
console.log('R11.3 diagnostic quiz, plan without diagnostics →', diag ? s(await api(L, 'POST', '/opsgrade/attempts', { quizId: diag.id, answers: {} })) : 'no diagnostic quiz on the pathway');
// ---- a learner with no active access
const learners = await all(A, '/opsgrade/learner-profiles');
const noAccess = learners.filter((l) => !l.accessActive && l.pathwayId === cloud);
console.log('learners', learners.length, '| with access', learners.filter((l) => l.accessActive).length, '| cloud learners without access', noAccess.length);
const net = made.find((m) => m.state === 'PUBLISHED');
let N = null, nl = null;
for (const cand of noAccess) { const u = users.find((x) => x.email === cand.email); if (u) { nl = cand; N = await as(u.email); break; } }
if (N) {
  console.log('R4.4 no access, take a quiz →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: net.id, answers: {} })));
  // ---- buy a plan (demo payment), then the same quiz
  const plans = (await api(N, 'GET', '/opsgrade/plans?limit=20')).body.data;
  const plan = plans.find((p) => p.active);
  const before = (await api(N, 'GET', '/opsgrade/payments?limit=1')).body.total;
  const buy = await Promise.all([api(N, 'POST', '/opsgrade/actions/buy-plan', { plan: plan.id, cardLast4: '4242' }), api(N, 'POST', '/opsgrade/actions/buy-plan', { plan: plan.id, cardLast4: '4242' })]);
  console.log('buy plan', plan.name, plan.price, 'discount', plan.renewalDiscountPercent, '→', buy.map((b) => s(b, 140)).join(' || '));
  const pays = (await api(N, 'GET', '/opsgrade/payments?limit=20')).body;
  console.log('R4.11 payments before', before, 'after two clicks at once', pays.total, '| amounts', JSON.stringify((pays.data ?? []).map((p) => p.amount)), '| card stored:', JSON.stringify(pays.data[0]?.cardLast4));
  const grants = (await api(N, 'GET', '/opsgrade/access-grants?limit=5')).body;
  console.log('access records', grants.total, JSON.stringify(grants.data.map((g) => [g.state, g.source, g.periodDays, g.endsAt])).slice(0, 300));
  console.log('take a quiz after paying →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: net.id, answers: {} }), 120));
  // ---- admin revokes; access must stop
  const g = grants.data.find((x) => x.state === 'ACTIVE');
  console.log('admin revoke →', s(await api(A, 'POST', `/opsgrade/access-grants/${g.id}/transition/revoke`, { note: 'QA test' }), 160));
  console.log('take a quiz after revoke →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: net.id, answers: {} }), 160));
  console.log('admin grant access (no end date) →', s(await api(A, 'POST', '/opsgrade/actions/grant-access', { learner: nl.id, reason: 'QA: scholarship' }), 200));
  console.log('take a quiz after grant →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: net.id, answers: {} }), 100));
  const logs = await all(A, '/opsgrade/access-logs'); console.log('R4.12 access history rows', logs.length, JSON.stringify(logs.slice(0, 4).map((x) => x.change)));
} else console.log('no demo learner without access has a login');
// ---- instructor privacy
const iLearners = await all(I, '/opsgrade/learner-profiles'), iAtt = await all(I, '/opsgrade/attempts'), aAtt = await all(A, '/opsgrade/attempts'), iCoh = await all(I, '/opsgrade/cohorts'), aCoh = await all(A, '/opsgrade/cohorts');
const mineIds = new Set(iLearners.map((l) => l.id));
console.log('R12.1 instructor sees cohorts', iCoh.length, 'of', aCoh.length, '| learners', iLearners.length, 'of', learners.length, '| attempts', iAtt.length, 'of', aAtt.length, '| every attempt is of own learner:', iAtt.every((a) => mineIds.has(a.learnerId)), '| every learner in own cohort:', iLearners.every((l) => iCoh.some((c) => c.id === l.cohortId)));
const foreign = aAtt.find((a) => !mineIds.has(a.learnerId));
console.log('instructor opens another cohort\'s attempt →', s(await api(I, 'GET', '/opsgrade/attempts/' + foreign.id), 100), '| another cohort\'s learner →', s(await api(I, 'GET', '/opsgrade/learner-profiles/' + foreign.learnerId), 100));
const ownAtt = iAtt[0];
console.log('R12.6 instructor edits an attempt →', s(await api(I, 'PATCH', '/opsgrade/attempts/' + ownAtt?.id, { answers: {} }), 90), '| creates one →', s(await api(I, 'POST', '/opsgrade/attempts', { quizId: net.id, answers: {} }), 120));
const iq = await api(I, 'GET', '/opsgrade/quizes/' + net.id);
console.log('instructor reads a quiz', iq.status, '| answer key sent:', /"answer"/.test(JSON.stringify(iq.body)), '| edits it →', s(await api(I, 'PATCH', '/opsgrade/quizes/' + net.id, { title: 'x' }), 90));
console.log('instructor notes visible', (await all(I, '/opsgrade/quiz-notes')).length, '| payments →', s(await api(I, 'GET', '/opsgrade/payments?limit=1'), 80), '| problem reports →', s(await api(I, 'GET', '/opsgrade/problem-reports?limit=1'), 80));
// ---- learner cannot reach staff data
console.log('learner → cohorts', s(await api(L, 'GET', '/opsgrade/cohorts?limit=1'), 70), '| access-logs', s(await api(L, 'GET', '/opsgrade/access-logs?limit=1'), 70), '| other learner\'s attempt', s(await api(L, 'GET', '/opsgrade/attempts/' + foreign.id), 70), '| create plan', s(await api(L, 'POST', '/opsgrade/plans', { name: 'x', price: 1, lengthDays: 1 }), 70), '| grant self access', s(await api(L, 'POST', '/opsgrade/actions/grant-access', { learner: 'x', reason: 'x' }), 90));
await browser.close();
