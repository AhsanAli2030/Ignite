import { readFileSync, writeFileSync } from 'node:fs';
import { browser, as, api } from './app.mjs';
const content = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/docs/superpowers/qa/2026-12-05-assessment-prd/content-quizzes.json', 'utf8')).quizzes;
const s = (r, n = 400) => r.status + ' ' + JSON.stringify(r.body).slice(0, n);
const ca = await as('shirinnwosu');
const paths = (await api(ca, 'GET', '/opsgrade/pathways?limit=50')).body.data;
const cloud = paths.find((p) => p.slug === 'cloud-operations-foundations');
const doms = (await api(ca, 'GET', '/opsgrade/domains?limit=100')).body.data;
console.log('cloud pathway', cloud?.id);
// R8.6: a quiz worth 0 points is refused
console.log('zero-point quiz →', s(await api(ca, 'POST', '/opsgrade/quizes', { title: 'Bad quiz', pathwayId: cloud.id, domainId: doms[0].id, mode: 'PRACTICE', difficulty: 'EASY', skill: 'IDENTIFY_EVIDENCE', timeLimitMinutes: 10, totalPoints: 0, questions: { questions: [] } }), 260));
const made = [];
for (const q of content) {
  const dom = doms.find((d) => d.name === q.domain);
  const body = { title: q.title, pathwayId: cloud.id, domainId: dom.id, mode: q.mode, difficulty: q.difficulty, skill: q.skill, timeLimitMinutes: q.timeLimitMinutes, totalPoints: q.totalPoints, explanation: q.explanation, questions: { title: q.title, questions: q.questions } };
  const r = await api(ca, 'POST', '/opsgrade/quizes', body);
  if (r.status >= 300) { console.log('CREATE FAIL', q.title, s(r, 500)); continue; }
  const id = r.body.id ?? r.body.data?.id;
  made.push({ id, title: q.title, mode: q.mode, state: r.body.state });
}
console.log('created', made.length, JSON.stringify(made[0]));
// the first one stays a draft for the "learner can't see drafts" test; the rest are published
const draft = made[0];
let pubRoute = null;
for (const m of made.slice(1)) {
  for (const route of pubRoute ? [pubRoute] : ['/opsgrade/quizes/ID/transition/publish', '/opsgrade/quizes/ID/transitions/publish', '/opsgrade/quizes/ID/publish']) {
    const r = await api(ca, 'POST', route.replace('ID', m.id), {});
    if (r.status < 300) { pubRoute = route; m.state = r.body.state ?? 'PUBLISHED'; break; } else if (!pubRoute) console.log('publish try', route, s(r, 200));
  }
}
console.log('publish route', pubRoute, 'published', made.filter((m) => m.state === 'PUBLISHED').length);
writeFileSync('made.json', JSON.stringify({ cloud: cloud.id, draft, made }, null, 1));
await browser.close();
