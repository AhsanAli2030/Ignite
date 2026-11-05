// Panes: drag, fold, rails, menu, swap, reset, persistence, Cinder. node shot/panes-test.mjs [theme]
import { chromium } from './node_modules/playwright/index.mjs';
import path from 'node:path';
const S = path.resolve('.'), theme = process.argv[2] || 'dark', OUT = 'shot/panes';
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(t => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); sessionStorage.setItem('seeded', 1); } }, theme);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const url = 'file://' + path.join(S, 'screens/interview-v2.html');
await p.goto(url); await p.waitForTimeout(1500);
const W = sel => p.$eval(sel, el => Math.round(el.getBoundingClientRect().width)).catch(() => null);
const vis = sel => p.$eval(sel, el => el.getClientRects().length > 0).catch(() => false);
const log = (...a) => console.log(...a);
const shot = n => p.screenshot({ path: `${OUT}/${theme}-${n}.png` });
const handles = await p.$$('.k-split'); log('handles', handles.length);
const hb = async i => (await p.$$('.k-split'))[i].boundingBox();
async function drag(i, dx, steps = 12) { const r = await hb(i); const x = r.x + r.width / 2, y = r.y + r.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y, { steps }); await p.mouse.up(); await p.waitForTimeout(250); }
log('start convo', await W('.s-convo'), 'brief', await W('.s-iv2-brief'), 'map', await W('.s-iv2-map'));
// 1 widen the conversation by 120
await drag(0, 120); log('convo +120 ->', await W('.s-convo'), 'brief', await W('.s-iv2-brief'), 'map', await W('.s-iv2-map'));
// 2 narrow it below min (but above half): holds at 320
await drag(0, -260); log('convo hold ->', await W('.s-convo'));
// 3 past half: folds to rail
await drag(0, -200); log('convo folded?', !(await vis('.s-convo')), 'rail', await vis('.s-body > .k-rail'), 'railW', await W('.s-body > .k-rail'));
await p.waitForTimeout(900); await shot('1-convo-folded');
const cin = await p.evaluate(() => { const c = document.querySelector('.k-cinder-live__body'), f = document.querySelector('.s-body > .k-rail .k-rail__foot'); if (!c || !f) return null; const a = c.getBoundingClientRect(), r = f.getBoundingClientRect(); return { cinder: [Math.round(a.left), Math.round(a.top), Math.round(a.width)], foot: [Math.round(r.left), Math.round(r.top), Math.round(r.width)], perch: (window.__iv2.cinder.state().perch || {}).className }; });
log('cinder at', JSON.stringify(cin));
// 4 open via rail
await p.click('.s-body > .k-rail'); await p.waitForTimeout(400); log('convo reopened', await vis('.s-convo'), await W('.s-convo'));
// 5 brief/map: drag the inner edge right 200 (brief wider)
await drag(1, 200); log('brief +200 ->', await W('.s-iv2-brief'), 'map', await W('.s-iv2-map'), 'orient', await p.$eval('.s-iv2-board', e => e.dataset.orient));
// 6 drag far right: map folds
await drag(1, 600); log('map folded?', !(await vis('.s-iv2-map')), 'map rail', await vis('.s-iv2-split > .k-rail'));
await shot('2-map-folded');
// 7 drag back left from the rail: map opens at min
await drag(1, -300); log('map back', await vis('.s-iv2-map'), await W('.s-iv2-map'));
// 8 fold the brief by dragging left
await drag(1, -900); log('brief folded?', !(await vis('.s-iv2-brief')), 'map', await W('.s-iv2-map'), 'orient', await p.$eval('.s-iv2-board', e => e.dataset.orient));
await p.waitForTimeout(600); await shot('3-brief-folded');
// 9 layout menu
await p.click('[data-shell-layout]'); await p.waitForTimeout(200);
log('menu items', await p.$$eval('.s-layout .k-menu__item', els => els.map(e => e.textContent.trim() + (e.getAttribute('aria-checked') ? ':' + e.getAttribute('aria-checked') : ''))));
await shot('4-menu');
await p.click('[data-pane-toggle="iv2:a"]'); await p.waitForTimeout(250); log('brief via menu', await vis('.s-iv2-brief'), 'menu still open', await vis('.s-layout[data-open]'));
await p.click('[data-pane-toggle="chat:a"]'); await p.waitForTimeout(250); log('convo via menu folded', !(await vis('.s-convo')));
await p.click('[data-pane-toggle="iv2:b"]'); await p.waitForTimeout(250); log('map via menu folded', !(await vis('.s-iv2-map')), 'checks', await p.$$eval('.s-layout [data-pane-toggle]', els => els.map(e => e.getAttribute('aria-checked'))));
await p.keyboard.press('Escape'); await p.waitForTimeout(150); log('menu closed', !(await vis('.s-layout[data-open]')));
await shot('5-convo-map-folded');
// 10 swap with the convo folded
await p.keyboard.press('Control+\\'); await p.waitForTimeout(500); await shot('6-swapped');
log('rail on right', await p.$eval('.s-body > .k-rail', e => Math.round(e.getBoundingClientRect().left)));
// 11 reload: remembered
await p.reload(); await p.waitForTimeout(1200); log('after reload convo folded', !(await vis('.s-convo')), 'map folded', !(await vis('.s-iv2-map')), 'swapped', await p.$eval('.s-body', e => e.classList.contains('is-swapped')));
// 12 reset
await p.click('[data-shell-layout]'); await p.click('[data-pane-reset]'); await p.waitForTimeout(400);
log('after reset', await W('.s-convo'), await W('.s-iv2-brief'), await W('.s-iv2-map'), 'menu closed', !(await vis('.s-layout[data-open]')));
await p.keyboard.press('Control+\\'); await p.waitForTimeout(500);
// 13 keyboard on the separator
await p.focus('.s-iv2-split > .k-split'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowRight'); log('brief after keys', await W('.s-iv2-brief'));
await shot('7-focus');
await p.keyboard.press('Enter'); log('Enter folds brief', !(await vis('.s-iv2-brief'))); await p.keyboard.press('Enter'); log('Enter opens', await vis('.s-iv2-brief'));
// 14 double-click resets the inner edge
await drag(1, 150); const r = await hb(1); await p.mouse.dblclick(r.x + r.width / 2, r.y + 300); await p.waitForTimeout(300); log('dblclick brief', await W('.s-iv2-brief'));
// 15 answer while map folded: rail gets a live dot
await p.click('[data-shell-layout]'); await p.click('[data-pane-toggle="iv2:b"]'); await p.keyboard.press('Escape');
await p.click('.s-iv2-ask .k-option >> nth=0'); await p.waitForTimeout(500); log('live dot on map rail', await vis('.s-iv2-split > .k-rail .k-live'));
await shot('8-live-dot');
await p.waitForTimeout(2500); log('dot after', await vis('.s-iv2-split > .k-rail .k-live'));
// 16 narrow window: auto fold
await p.setViewportSize({ width: 940, height: 800 }); await p.waitForTimeout(500);
await p.click('[data-shell-layout]'); await p.click('[data-pane-reset]'); await p.waitForTimeout(400);
log('940 widths', await W('.s-convo'), await W('.s-iv2-brief'), await W('.s-iv2-map'), 'overflow', await p.$eval('.s-body', e => e.scrollWidth > e.clientWidth));
await shot('9-940');
log('errors', JSON.stringify(errs)); await b.close();
