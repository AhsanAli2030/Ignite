import { readFileSync } from 'node:fs';
import { browser, as, anon, go, api, SHOTS } from './app.mjs';
const { made } = JSON.parse(readFileSync('made.json', 'utf8'));
const qz = made.find((m) => m.title.startsWith('Triage'));
const A = await as('janetachterberg'), I = await as('rafaeldelacroix'), C = await as('shirinnwosu'), L = await as('alinavarga');
const coh = (await api(I, 'GET', '/opsgrade/cohorts?limit=5')).body.data[0];
const metrics = async (p) => p.evaluate(() => ({ svgIcons: document.querySelectorAll('svg').length, imgs: [...document.images].filter((i) => i.naturalWidth > 0).length, broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length, hscroll: document.documentElement.scrollWidth > window.innerWidth + 2, h1: document.querySelectorAll('h1').length }));
for (const [pg, path, name] of [[A, '/admin', 'd-admin-home'], [I, `/teach/cohorts/${coh.id}`, 'd-teach-cohort'], [C, `/studio/quizzes/${qz.id}`, 'd-studio-quiz'], [C, '/studio', 'd-studio-board'], [L, '/learn', 'd-learn-home'], [L, '/learn/quizzes', 'd-learn-quizzes'], [L, '/learn/plans', 'd-learn-plans']]) { const r = await go(pg, path, name + '.png', false); console.log(name, r.ms + 'ms', JSON.stringify(await metrics(pg))); }
// phone
const P = await as('alinavarga', { width: 390, height: 844 });
for (const [path, name] of [['/learn', 'm-learn-home'], ['/learn/quizzes', 'm-learn-quizzes'], [`/learn/quizzes/${qz.id}`, 'm-quiz']]) { const r = await go(P, path, name + '.png', false); console.log(name, r.ms + 'ms', JSON.stringify(await metrics(P))); }
const pub = await anon({ width: 390, height: 844 }); for (const [path, name] of [['/', 'm-home'], ['/pricing', 'm-pricing']]) { await go(pub, path, name + '.png', false); console.log(name, JSON.stringify(await metrics(pub))); }
// dark mode: the theme switch in the header
await go(L, '/learn'); const sw = L.locator('header button').last(); await sw.click().catch(() => {}); await L.waitForTimeout(600);
console.log('dark class:', await L.evaluate(() => document.documentElement.className + ' | ' + getComputedStyle(document.body).backgroundColor));
await L.screenshot({ path: SHOTS + 'd-learn-dark.png' });
// public pathway page + learner pathway isolation in the page
const pa = await anon(); const r = await go(pa, '/pathways/cloud-operations-foundations', 'd-pathway.png', false); console.log('pathway page', r.ms + 'ms', JSON.stringify(await metrics(pa)), r.text.slice(0, 260).replace(/\n/g, ' / '));
const ql = await go(L, '/learn/quizzes'); console.log('learner quiz page lists other pathways\' quizzes:', /Marigold Quiz/.test(ql.text), '| count of "Bookmark" buttons', (ql.text.match(/Bookmark/g) ?? []).length);
await browser.close();
