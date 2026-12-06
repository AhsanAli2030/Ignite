import { readFileSync } from 'node:fs';
import { browser, as, anon, api, go, API } from './app.mjs';
const { cloud, made } = JSON.parse(readFileSync('made.json', 'utf8'));
const s = (r, n = 200) => r.status + ' ' + JSON.stringify(r.body).slice(0, n);
const A = await as('janetachterberg'), L = await as('alinavarga'), I = await as('rafaeldelacroix'), C = await as('shirinnwosu');
const qz = made.find((m) => m.title.startsWith('Triage'));
// bookmark, note, problem report
console.log('bookmark →', s(await api(L, 'POST', `/opsgrade/quizes/${qz.id}/actions/bookmark-quiz`, {}), 90), '| twice →', s(await api(L, 'POST', `/opsgrade/quizes/${qz.id}/actions/bookmark-quiz`, {}), 110));
console.log('note →', s(await api(L, 'POST', `/opsgrade/quizes/${qz.id}/actions/add-note`, { body: 'QA note: revise incident roles before Friday.' }), 90));
const inotes = (await api(I, 'GET', '/opsgrade/quiz-notes?limit=50')).body;
console.log('R12.2 instructor reads that note:', (inotes.data ?? []).some((n) => /QA note/.test(n.body)), '| content admin reads notes →', s(await api(C, 'GET', '/opsgrade/quiz-notes?limit=1'), 70));
const rep = await api(L, 'POST', `/opsgrade/quizes/${qz.id}/actions/report-problem`, { questionRef: 'Question 4', details: 'QA: two of the choices could both be right.' });
console.log('R6.5 report a problem →', s(rep, 100));
const reports = (await api(C, 'GET', '/opsgrade/problem-reports?limit=50')).body.data; const mine = reports.find((r) => /QA: two/.test(r.details));
console.log('R15.1 triage sees it:', !!mine, mine?.state, '| start review →', s(await api(C, 'POST', `/opsgrade/problem-reports/${mine.id}/transition/startReview`, {}), 60), '| fix without note →', s(await api(C, 'POST', `/opsgrade/problem-reports/${mine.id}/transition/markFixed`, {}), 120), '| fix with note →', s(await api(C, 'POST', `/opsgrade/problem-reports/${mine.id}/transition/markFixed`, { note: 'Reworded choice C.' }), 70));
console.log('learner told:', JSON.stringify((await api(L, 'GET', '/notifications?limit=5')).body).slice(0, 260));
// assignments
const coh = (await api(I, 'GET', '/opsgrade/cohorts?limit=5')).body.data[0];
const before = (await api(I, 'GET', '/opsgrade/assignments?limit=1')).body.total;
const asg = await api(I, 'POST', `/opsgrade/cohorts/${coh.id}/actions/assign-quiz`, { quiz: qz.id, dueAt: new Date(Date.now() + 5 * 864e5).toISOString() });
const after = (await api(I, 'GET', '/opsgrade/assignments?limit=1')).body.total;
console.log('R12.4 assign to cohort', coh.name, 'members', coh.memberCount, '→', s(asg, 80), '| assignments', before, '→', after);
const la = (await api(L, 'GET', '/opsgrade/assignments?limit=50')).body.data.find((a) => a.quizId === qz.id && a.state === 'OPEN');
console.log('learner has it:', !!la, '| mark done →', s(await api(L, 'POST', `/opsgrade/assignments/${la?.id}/transition/markDone`, {}), 70), '| instructor closes →', s(await api(I, 'POST', `/opsgrade/assignments/${la?.id}/transition/close`, {}), 70));
const otherCoh = (await api(A, 'GET', '/opsgrade/cohorts?limit=10')).body.data.find((c) => c.id !== coh.id);
console.log('instructor assigns in another instructor\'s cohort →', s(await api(I, 'POST', `/opsgrade/cohorts/${otherCoh.id}/actions/assign-quiz`, { quiz: qz.id, dueAt: new Date().toISOString() }), 100));
// grant access with a plan, extend
const learners = (await api(A, 'GET', '/opsgrade/learner-profiles?limit=50')).body.data; const plans = (await api(A, 'GET', '/opsgrade/plans?limit=10')).body.data;
const t = learners.find((l) => !l.accessActive);
const g = await api(A, 'POST', '/opsgrade/actions/grant-access', { learner: t.id, plan: plans[0].id, reason: 'QA grant with plan' });
console.log('R4.8 admin grant with a plan, no length →', s(g, 120), '| instructor grants for a learner outside their cohort →', s(await api(I, 'POST', '/opsgrade/actions/grant-access', { learner: learners.find((l) => l.cohortId !== coh.id).id, plan: plans[0].id, reason: 'x' }), 110));
// audit log, export, search
for (const p of ['/audit?limit=3', '/audit-log?limit=3', '/platform/audit?limit=3', '/opsgrade/audit?limit=3']) { const r = await api(A, 'GET', p); if (r.status === 200) { console.log('R17.2 audit', p, JSON.stringify(r.body).slice(0, 420)); break; } }
const csv = await A.evaluate(async (Api) => { const r = await fetch(Api + '/export/Attempt?format=csv', { credentials: 'include' }); const t = await r.text(); return r.status + ' rows ' + (t.split('\n').length - 1) + ' | ' + t.split('\n')[0].slice(0, 160); }, API);
const csvL = await L.evaluate(async (Api) => { const r = await fetch(Api + '/export/Attempt?format=csv', { credentials: 'include' }); const t = await r.text(); return r.status + ' rows ' + (t.split('\n').length - 1); }, API);
const csvI = await I.evaluate(async (Api) => { const r = await fetch(Api + '/export/LearnerProfile?format=csv', { credentials: 'include' }); const t = await r.text(); return r.status + ' rows ' + (t.split('\n').length - 1); }, API);
const csvP = await L.evaluate(async (Api) => { const r = await fetch(Api + '/export/Payment?format=csv', { credentials: 'include' }); const t = await r.text(); return r.status + ' rows ' + (t.split('\n').length - 1) + ' / LearnerProfile ' + (await (await fetch(Api + '/export/LearnerProfile?format=csv', { credentials: 'include' })).text()).split('\n').length; }, API);
console.log('R15.5 export attempts: admin', csv, '| learner (own only)', csvL, '| instructor learners', csvI, '| learner payments', csvP);
console.log('search "latency" as learner →', JSON.stringify((await api(L, 'GET', '/search?q=latency')).body).slice(0, 300));
console.log('search "Alina" as instructor →', JSON.stringify((await api(I, 'GET', '/search?q=Alina')).body).slice(0, 200), '| as learner →', JSON.stringify((await api(L, 'GET', '/search?q=Spring')).body).slice(0, 160));
// pages that must exist
for (const [pg, who, name] of [[A, '/admin/audit-log', 'admin-audit'], [C, '/studio/domains/import', 'studio-import'], [C, '/studio', 'studio-board'], [A, '/admin', 'admin-home'], [I, '/teach', 'teach-home'], [I, `/teach/cohorts/${coh.id}`, 'teach-cohort'], [C, `/studio/quizzes/${qz.id}`, 'studio-quiz'], [A, '/admin/people', 'admin-people']]) { const r = await go(pg, who, name + '.png', true); console.log('PAGE', who, r.ms + 'ms', '|', r.text.slice(r.text.indexOf('Opsgrade')).slice(0, 330).replace(/\n/g, ' / ')); }
await browser.close();
