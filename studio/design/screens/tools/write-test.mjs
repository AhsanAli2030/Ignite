// The brief written in place: node shot/write-test.mjs [theme] [view]
import { chromium } from './node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const theme = process.argv[2] || 'dark', view = process.argv[3] || 'simple', OUT = 'shot/write'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(([t, v]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); sessionStorage.setItem('s', 1); } }, [theme, view]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto('file://' + path.resolve('screens/interview-v2.html')); await p.waitForTimeout(1200);
const log = (...a) => console.log(...a), shot = n => p.screenshot({ path: `${OUT}/${theme}-${view}-${n}.png` });
const txt = l => p.$eval(`[data-line="${l}"] .k-briefpiece__text`, e => e.textContent.trim()).catch(() => null);
const html = l => p.$eval(`[data-line="${l}"] .k-briefpiece__text`, e => e.innerHTML).catch(() => null);
const active = () => p.evaluate(() => { const a = document.activeElement; const pc = a.closest && a.closest('.k-briefpiece'); return (pc && pc.dataset.line) || a.className; });
// 1 click at the end of a sentence and type: no editor, no Save
const tw = await p.$('[data-line="24h"] .k-briefpiece__text'); const r = await tw.boundingBox();
await p.mouse.click(r.x + r.width - 12, r.y + r.height - 10); await p.keyboard.type(' Twice a year');
log('1 typed:', await txt('24h'), '| save buttons:', await p.$$eval('[data-act="save"], .k-briefpiece__editor', e => e.length));
// 2 @ menu
await p.keyboard.press('Enter'); log('2 new sentence focused:', await active());
await p.keyboard.type('The @ph'); await p.waitForTimeout(100);
log('  menu open:', await p.$eval('.k-mentionmenu', e => e.hasAttribute('data-open')), 'items:', await p.$$eval('.k-mentionmenu [data-i]', e => e.map(x => x.textContent.trim())));
await shot('2-menu');
await p.keyboard.press('Enter'); await p.keyboard.type('can see two patients at once for group sessions.');
log('  mention placed:', await p.evaluate(() => [...document.querySelectorAll('.s-iv2-doc .k-mention[data-ref="role:physio"]')].length));
// 3 leave it: Studio reads, links, and notes the clash
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
const own = await p.evaluate(() => [...document.querySelectorAll('.s-iv2-doc [data-line^="own"]')].map(e => e.dataset.line));
log('3 own lines:', own, '| note:', await p.$eval(`[data-line="${own[0]}"] .k-lintnote`, e => e.dataset.kind + ' / ' + e.textContent.trim()).catch(() => 'none'));
log('  24h stays one sentence:', await txt('24h'));
await shot('3-clash');
// 4 Ask me about it: queued after the open question; the count goes up
const before = await p.$eval('[data-left]', e => e.textContent);
await p.click(`[data-line="${own[0]}"] .k-lintnote__act`); await p.waitForTimeout(300);
log('4 count', before, '->', await p.$eval('[data-left]', e => e.textContent), '| act:', await p.$eval(`[data-line="${own[0]}"] .k-lintnote__act`, e => e.getAttribute('aria-disabled') + ' ' + e.dataset.tip));
// 5 a new person via @Add, in People, from the Add row
await p.hover('[data-group="people"]'); await p.click('[data-group="people"] .k-briefadd'); await p.waitForTimeout(100);
log('5 add row focused new:', await active());
await p.keyboard.type('A @Receptionist'); await p.waitForTimeout(80);
log('  items:', await p.$$eval('.k-mentionmenu [data-i]', e => e.map(x => x.textContent.trim())));
await p.keyboard.press('Enter'); await p.keyboard.type('answers the phone.');
await p.mouse.click(1100, 150); await p.waitForTimeout(400);
const own2 = await p.evaluate(() => [...document.querySelectorAll('[data-group="people"] [data-line^="own"]')].map(e => e.dataset.line));
log('  note:', await p.$eval(`[data-line="${own2[0]}"] .k-lintnote`, e => e.dataset.kind + ' / ' + e.textContent.trim()).catch(() => 'none'), '| dashed:', await p.$$eval('.k-mention--new', e => e.length));
await shot('5-new');
// 6 answer the open question with the fee, then the queued clash question
await p.keyboard.press('1'); await p.waitForTimeout(1600);
log('6 next question:', await p.$eval('.s-iv2-ask .k-question__title', e => e.textContent).catch(() => 'none'));
log('  rule:', await p.$eval('.s-iv2-rule', e => e.textContent.trim()));
await p.keyboard.press('1'); await p.waitForTimeout(1600);
log('  twice now:', await txt('twice'), '| clash note gone:', !(await p.$(`[data-line="${own[0]}"] .k-lintnote`)));
log('  next:', await p.$eval('.s-iv2-ask .k-question__title', e => e.textContent).catch(() => 'none'));
// 7 change the fee in words: the map follows
const fee = await p.$('[data-line="missed"] .k-briefpiece__text'); const fr = await fee.boundingBox();
await p.mouse.click(fr.x + 8, fr.y + 10); await p.keyboard.press('End');
const t0 = await txt('missed'); await p.evaluate(() => { const t = document.querySelector('[data-line="missed"] .k-briefpiece__text'); const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.includes('£20')) { const r = document.createRange(); const i = n.data.indexOf('£20'); r.setStart(n, i + 1); r.setEnd(n, i + 3); getSelection().removeAllRanges(); getSelection().addRange(r); } });
await p.keyboard.type('25'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
log('7 fee', t0, '->', await txt('missed'), '| rule:', await p.$eval('.s-iv2-rule', e => e.textContent.trim()));
await shot('7-fee');
// 8 backspace joins, empty goes
const a2 = await p.$('[data-line="twice"] .k-briefpiece__text'); const ar = await a2.boundingBox();
await p.mouse.click(ar.x + 6, ar.y + 10); await p.keyboard.press('Home');
const n0 = await p.$$eval('[data-group="how"] .k-briefpiece', e => e.length); await p.keyboard.press('Backspace');
log('8 joined:', n0, '->', await p.$$eval('[data-group="how"] .k-briefpiece', e => e.length), '| caret in', await active());
await p.keyboard.press('Control+z'); log('  undo join:', await p.$$eval('[data-group="how"] .k-briefpiece', e => e.length), '| twice back:', await txt('twice'), '| tech kept:', !!(await p.$('[data-line="twice"] .s-iv2-tech')));
await p.keyboard.press('End'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Enter'); const n1 = await p.$$eval('[data-group="how"] .k-briefpiece', e => e.length);
await p.keyboard.press('Control+z'); log('  split then undo:', n1, '->', await p.$$eval('[data-group="how"] .k-briefpiece', e => e.length), '|', await txt('twice'));
await p.keyboard.press('Escape');
// 9 arrows cross sentences
await p.click('[data-line="today"] .k-briefpiece__text'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp');
log('9 up from today ->', await active());
// 10 the name: live in the top bar, Enter goes to the line, empty comes back
await p.click('.k-briefpiece--name .k-briefpiece__text'); await p.keyboard.press('End'); await p.keyboard.type(' Group');
log('10 topbar:', await p.$eval('.k-topbar__name', e => e.textContent));
await p.keyboard.press('Enter'); log('  enter ->', await p.evaluate(() => document.activeElement.closest('.k-briefpiece').className));
await p.click('.k-briefpiece--name .k-briefpiece__text'); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace'); await p.mouse.click(1100, 150); await p.waitForTimeout(100);
log('  emptied name back to:', await p.$eval('.k-briefpiece--name .k-briefpiece__text', e => e.textContent));
// 11 paste three lines
await p.click('[data-line="look"] .k-briefpiece__text'); await p.keyboard.press('End');
await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', ' Calm.\nLarge type on Today.\nNo stock photos.'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
log('11 look group:', await p.$$eval('[data-group="look"] .k-briefpiece__text', e => e.map(x => x.textContent.trim())), '| Today linked:', await p.$$eval('[data-group="look"] .k-mention', e => e.map(x => x.dataset.ref)));
// 12 hover a mention: the map lights
await p.hover('[data-line="roles"] .k-mention[data-ref="role:desk"]'); await p.waitForTimeout(150);
log('12 lit on map:', await p.$$eval('.s-iv2-board .is-lit', e => e.map(x => x.dataset.node || 'lane' + x.dataset.lane)), '| mentions lit:', await p.$$eval('.s-iv2-doc .k-mention.is-lit', e => e.length));
await shot('12-hover');
log('errors', JSON.stringify(errs)); await b.close();
