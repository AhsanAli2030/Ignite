import { readFileSync } from 'node:fs';
import { browser, as, api, go, users } from './app.mjs';
const { cloud, made } = JSON.parse(readFileSync('made.json', 'utf8'));
const s = (r, n = 160) => r.status + ' ' + JSON.stringify(r.body).slice(0, n);
const A = await as('janetachterberg'), I = await as('rafaeldelacroix'), C = await as('shirinnwosu');
const all = async (page, path) => { const out = []; for (let p = 1; p < 12; p++) { const r = await api(page, 'GET', `${path}${path.includes('?') ? '&' : '?'}limit=50&page=${p}`); if (r.status !== 200) break; out.push(...r.body.data); if (out.length >= r.body.total || !r.body.data.length) break; } return out; };
const learners = await all(A, '/opsgrade/learner-profiles'); const plans = (await api(A, 'GET', '/opsgrade/plans?limit=10')).body.data;
const qz = made.find((m) => m.title.startsWith('Triage'));
// 1. double purchase
const cand = learners.filter((l) => l.pathwayId === cloud && users.some((u) => u.email === l.email) && l.email !== 'alinavarga@opsgrade.dev')[0];
const N = await as(cand.email);
const b0 = (await api(N, 'GET', '/opsgrade/payments?limit=1')).body.total, g0 = (await api(N, 'GET', '/opsgrade/access-grants?limit=1')).body.total;
const buy = await Promise.all([1, 2, 3].map(() => api(N, 'POST', '/opsgrade/actions/buy-plan', { plan: plans[0].id, cardLast4: '4242' })));
const b1 = (await api(N, 'GET', '/opsgrade/payments?limit=1')).body.total, g1 = (await api(N, 'GET', '/opsgrade/access-grants?limit=1')).body.total;
console.log('1 three clicks at once →', buy.map((b) => b.status).join(','), '| payments', b0, '→', b1, '| access records', g0, '→', g1, '|', s(buy.find((b) => b.status >= 300) ?? buy[0], 140));
// 4. revoke one of several active records keeps access
const grants = (await api(N, 'GET', '/opsgrade/access-grants?limit=20')).body.data.filter((g) => g.state === 'ACTIVE');
console.log('4 active records', grants.length);
if (grants.length > 1) { await api(A, 'POST', `/opsgrade/access-grants/${grants[0].id}/transition/revoke`, { note: 'QA' }); console.log('  after revoking one of them, take a quiz →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: qz.id, answers: {} }), 60)); }
for (const g of grants.slice(1)) await api(A, 'POST', `/opsgrade/access-grants/${g.id}/transition/revoke`, { note: 'QA' });
console.log('  after revoking all, take a quiz →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: qz.id, answers: {} }), 110));
// 2. grant with no plan, no end date
const g = await api(A, 'POST', '/opsgrade/actions/grant-access', { learner: cand.id, reason: 'QA: open-ended access' });
const gr = (await api(A, 'GET', '/opsgrade/access-grants/' + g.body.id)).body;
console.log('2 grant with no plan →', s(g, 60), '| ends', gr.endsAt, 'state', gr.state, '| take a quiz →', s(await api(N, 'POST', '/opsgrade/attempts', { quizId: qz.id, answers: {} }), 50));
// 3. assign to a whole cohort, then to one learner
const coh = (await api(I, 'GET', '/opsgrade/cohorts?limit=5')).body.data[0]; const a0 = (await api(I, 'GET', '/opsgrade/assignments?limit=1')).body.total;
const asg = await api(I, 'POST', `/opsgrade/cohorts/${coh.id}/actions/assign-quiz`, { quiz: qz.id, dueAt: new Date(Date.now() + 5 * 864e5).toISOString() });
const a1 = (await api(I, 'GET', '/opsgrade/assignments?limit=1')).body.total;
console.log('3 assign to cohort of', coh.memberCount, '→', s(asg, 90), '| assignments', a0, '→', a1);
const il = (await api(I, 'GET', '/opsgrade/learner-profiles?limit=2')).body.data[0];
const one = await api(I, 'POST', `/opsgrade/cohorts/${coh.id}/actions/assign-quiz`, { quiz: qz.id, dueAt: new Date(Date.now() + 864e5).toISOString(), learner: il.id });
console.log('  assign to one learner →', s(one, 70), '| total', (await api(I, 'GET', '/opsgrade/assignments?limit=1')).body.total);
const L = await as('alinavarga'); const la = (await api(L, 'GET', '/opsgrade/assignments?limit=50')).body.data.find((x) => x.quizId === qz.id && x.state === 'OPEN');
console.log('  learner sees it:', !!la, '| mark done →', s(await api(L, 'POST', `/opsgrade/assignments/${la?.id}/transition/markDone`, {}), 50), '| instructor closes →', s(await api(I, 'POST', `/opsgrade/assignments/${la?.id}/transition/close`, {}), 50), '| learner closes another →', s(await api(L, 'POST', `/opsgrade/assignments/${la?.id}/transition/close`, {}), 70));
// 5. import page
const r = await go(C, '/studio/domains/import', 'studio-import.png', true);
console.log('5 import page:', r.text.slice(r.text.indexOf('Import domains')).slice(0, 380).replace(/\n/g, ' / '));
// audit log after the changes above
const au = await go(A, '/admin/audit-log', 'admin-audit.png', false);
console.log('audit page:', au.text.slice(au.text.indexOf('Audit log')).slice(0, 500).replace(/\n/g, ' / '));
await browser.close();
