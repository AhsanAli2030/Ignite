// The end-to-end QA deck, from data.json (data.py) and the campaign's screenshots.
//   cd <scratch with pptxgenjs> && node <repo>/docs/superpowers/qa/2026-11-29-e2e/deck.js
const P = require('pptxgenjs');
const fs = require('fs');
const path = require('path');
const HERE = __dirname;
const ROOT = path.resolve(HERE, '../../../..');
const C_DIR = path.join(ROOT, 'studio-data/campaign/2026-11-29-e2e');
const D = JSON.parse(fs.readFileSync(path.join(HERE, 'data.json')));
let applyTheme = null;
try { ({ applyTheme } = require('/Users/ahsanali/.claude/skills/synced/e16f8f85-4d23-4991-9895-e599e8189808_4a9acc4a-9854-4754-8aeb-f0d123c59209/pptx/scripts/apply_theme.js')); } catch { /* the theme step is optional */ }
const THEME = { name: 'QA report', headFontFace: 'Cambria', bodyFontFace: 'Calibri', colors: { dk1: '1A2030', lt1: 'FFFFFF', dk2: '14213D', lt2: 'EEF1F6', accent1: 'B3261E', accent2: 'C25E00', accent3: '5F6B7A', accent4: '1F6F54', accent5: '2F5D9F', accent6: 'F2B84B', hlink: '2F5D9F', folHlink: '5F6B7A' } };

const p = new P();
p.layout = 'LAYOUT_WIDE';
p.theme = { headFontFace: 'Cambria', bodyFontFace: 'Calibri' };
const COL = { red: 'B3261E', orange: 'C25E00', grey: '5F6B7A', green: '1F6F54', blue: '2F5D9F', navy: '14213D', ink: '1A2030', pale: 'EEF1F6', gold: 'F2B84B', white: 'FFFFFF' };
const SEV = { critical: COL.red, major: COL.orange, minor: COL.grey, cosmetic: COL.grey };
const STC = { fixed: COL.green, 'fixed-pending-verify': COL.orange, open: COL.red };
const STW = { fixed: 'FIXED + VERIFIED', 'fixed-pending-verify': 'FIXED, NOT YET RE-CHECKED', open: 'OPEN' };
const foot = { text: { text: 'End-to-end QA of Studio-generated apps and websites  ·  29 Nov 2026', options: { x: 0.55, y: 7.05, w: 9, h: 0.3, fontSize: 10, color: COL.grey, margin: 0 } } };
p.defineSlideMaster({ title: 'Cover', background: { color: COL.navy }, objects: [] });
p.defineSlideMaster({ title: 'Content', background: { color: COL.white }, objects: [foot], slideNumber: { x: 12.3, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: COL.grey } });
let sec;
const section = (t) => { sec = t; p.addSection({ title: t }); };
const slide = (t, m = 'Content') => { const s = p.addSlide({ masterName: m, sectionTitle: sec }); if (m === 'Content') s.addText(t, { x: 0.55, y: 0.3, w: 12.2, h: 0.75, fontSize: 28, bold: true, color: COL.navy, fontFace: 'Cambria', margin: 0, valign: 'middle' }); return s; };
const tx = (s, t, x, y, w, h, o = {}) => s.addText(t, { x, y, w, h, isTextBox: true, margin: 0, valign: 'top', fontSize: 14, color: COL.ink, ...o });
const box = (s, x, y, w, h, fill = COL.pale) => s.addShape(p.ShapeType.rect, { x, y, w, h, fill: { color: fill }, line: { type: 'none' } });
const bullets = (s, list, x, y, w, h, o = {}) => s.addText(list.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < list.length - 1 } })), { x, y, w, h, isTextBox: true, margin: 0, valign: 'top', fontSize: 14, color: COL.ink, paraSpaceAfter: 6, ...o });
const table = (s, rows, colW, y, o = {}) => {
  const body = rows.map((r, i) => r.map((c) => { const cell = typeof c === 'object' && c !== null ? c : { text: String(c ?? '') }; const base = i === 0 ? { bold: true, color: COL.white, fill: { color: COL.navy } } : { fill: { color: i % 2 ? COL.white : COL.pale } }; return { text: cell.text, options: { ...base, ...(cell.options || {}) } }; }));
  s.addTable(body, { x: 0.55, y, w: colW.reduce((a, b) => a + b, 0), colW, fontSize: 11, color: COL.ink, valign: 'middle', border: { type: 'solid', pt: 0.5, color: 'D5DAE3' }, margin: 0.05, autoPage: false, ...o });
};
const sevCell = (v) => ({ text: String(v).toUpperCase(), options: { bold: true, color: SEV[v] || COL.ink } });
const stCell = (v) => ({ text: STW[v] || v, options: { bold: true, color: STC[v] || COL.ink, fontSize: 9 } });
const pngSize = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const img = (rel) => { const f = path.join(C_DIR, rel); return fs.existsSync(f) ? f : null; };

const probs = D.problems;
const n = (pred) => probs.filter(pred).length;
const crit = n((q) => q.severity === 'critical');
const fixedV = n((q) => q.status === 'fixed');
const pend = n((q) => q.status === 'fixed-pending-verify');
const open = n((q) => q.status === 'open');
const appsBuilt = D.apps.filter((a) => a.build === 'PASSED').length;
const sitesBuilt = D.sites.filter((s) => s.build === 'PASSED').length;
const agentN = Object.values(D.agent).reduce((a, v) => a + v.n, 0);

// ───────────── Summary ─────────────
section('Summary');
let s = slide('', 'Cover');
tx(s, 'Studio-generated apps and websites, tested end to end', 0.9, 2.0, 11.5, 1.6, { fontSize: 40, bold: true, color: COL.white, fontFace: 'Cambria' });
tx(s, 'What was tested, what broke, what is fixed and verified, and what is still open', 0.9, 3.75, 11, 0.5, { fontSize: 20, color: COL.gold });
tx(s, `29 November 2026  ·  ${D.apps.length} apps and ${D.sites.length} websites built through Studio  ·  123 app elements and the website kit checked one by one`, 0.9, 4.4, 11.5, 0.5, { fontSize: 15, color: COL.white });

s = slide('The short version');
[[`${probs.length}`, 'confirmed problems, each traced to its cause (reproduced by hand, or by a failing check plus the code)', COL.blue], [`${crit}`, 'of them critical: wrong or lost data, a leak between customers, a build that fails', COL.red], [`${fixedV}`, `fixed and re-checked on a rebuilt app or site (${pend} more fixed, not yet re-checked)`, COL.green], [`${open}`, 'left open, each with the reason', COL.orange]].forEach((k, i) => { const x = 0.55 + i * 3.1; box(s, x, 1.3, 2.9, 2.1); tx(s, k[0], x + 0.2, 1.42, 2.5, 0.85, { fontSize: 44, bold: true, color: k[2], fontFace: 'Cambria' }); tx(s, k[1], x + 0.2, 2.32, 2.55, 1.0, { fontSize: 13 }); });
bullets(s, [
  `App elements: ${D.elements.pass} of 123 shown working end to end (used in the browser, saved, read back from the API, kept after reload); ${D.elements.untested} not reached, named in the coverage table; none failing.`,
  `Studio builds: ${appsBuilt} of ${D.apps.length} apps and ${sitesBuilt} of ${D.sites.length} websites built in the end (not counting the 2 held-out websites: one built later and passes its checks, one did not finish). The failures traced to Studio itself (a design wait, a preview, a silent media wait, a time zone) are fixed and their sites/apps now build.`,
  `Two customer-data leaks: a client could read and approve other clients' projects; a new starter could read other starters' requests. A new blocking check now stops such an app from being built.`,
  `${agentN} further findings came from agents using the apps and sites in Chrome; each is triaged in the workbook (fixed, not a bug, or open with the reason).`,
  'Not guaranteed: content a writer gets wrong (prices that disagree between pages, a requested 3D tour not delivered) still needs a check after the writers; see the open items.',
], 0.55, 3.75, 12.2, 3.2, { fontSize: 15 });

s = slide('How it was tested');
table(s, [
  ['Layer', 'What was done', 'Tools'],
  ['App elements (123)', 'The element gallery app (95 pages) and keelhouse (accounts, workspaces): every element on every page used as a person would — typed into, pressed, dragged — then the saved record read back from the API field by field, and the page reloaded', 'new: exercise/elements.ts (elements pass), elements-ledger.ts; core.readBack'],
  ['Every Studio app', 'App checks, API proof suite, render at 3 widths, sign-in, every control, every form (empty, invalid, valid, hostile, double submit) with read-back, every workflow action, the elements pass, crawl in dark and phone, quality measures', 'exercise/run-all.sh (now with the elements pass and read-back)'],
  ['Website kit', 'Every interactive piece of the kit gallery (13 pages) and each built site, desktop and phone: links, phone menu, carousel, accordion, tabs, lightbox, slider, video, 3D canvas, countdown, forms (empty, bad, good → outbox), no-JS', 'new: studio/builder/src/site/kit-act.ts'],
  ['People in Chrome', 'Agents drove a real Chrome window step by step as owner, staff, customer and visitor, on 2 apps, the element gallery and 3 sites + the kit', 'new: exercise/browse.ts (the Chrome extension was not connected)'],
  ['Confirmation', 'A finding is counted once reproduced by hand, or shown by a failing check with its cause found in the code; tester mistakes found on the way were fixed in the testers, not reported', 'manual/ screenshots, confirmed.jsonl'],
  ['Fix → verify', 'Each fix made at the source (generator, runtime, kit, builder, Studio API), then the app regenerated or the site rebuilt in Studio and the failing step repeated', 'verified.jsonl'],
], [2.2, 7.0, 3.0], 1.3, { fontSize: 11 });

// ───────────── Coverage ─────────────
section('Coverage');
s = slide('App elements: 123, one by one');
const rows = D.elements.rows;
const cols = 4, per = Math.ceil(rows.length / cols);
for (let c = 0; c < cols; c++) {
  const chunk = rows.slice(c * per, (c + 1) * per);
  tx(s, chunk.map((r) => ({ text: `${r.status === 'pass' ? '✓' : r.status === 'fail' ? '✗' : '○'} ${r.el}`, options: { breakLine: true, color: r.status === 'pass' ? COL.green : r.status === 'fail' ? COL.red : COL.orange } })), 0.55 + c * 3.1, 1.25, 3.0, 5.6, { fontSize: 8.5 });
}
tx(s, `✓ ${D.elements.pass} working end to end   ○ ${D.elements.untested} not reached   ✗ ${D.elements.fail} failing.   The reason for each ○ is in the workbook (App elements).`, 0.55, 6.75, 12.2, 0.3, { fontSize: 12, bold: true, color: COL.navy });

s = slide('Studio builds and their tests');
const tested = (r) => (r.pass + r.fail > 0 ? [r.pass, r.fail] : ['not tested', '']);
table(s, [['App', 'Spec', 'Build', 'Rating', 'Pass', 'Flags*'], ...D.apps.map((a) => [a.slug || a.case, a.spec || '', a.build || '', a.rating ?? '', ...tested(a)])], [2.2, 0.8, 0.8, 0.6, 0.9, 0.6], 1.25, { fontSize: 9.5 });
table(s, [['Website', 'Build', 'Rating', 'Pass', 'Flags*'], ...D.sites.map((x) => [x.slug || x.case, x.build || '', x.rating ?? '', ...tested(x)])], [2.4, 0.8, 0.6, 1.0, 0.7], 1.25, { x: 7.25, fontSize: 9.5 });
tx(s, '* flags are automated candidates, not bugs: many repeat per role and screen size, many are tester errors, and NOT every one was checked by hand (the later apps were only triaged by group). Ratings are Studio\'s own AI rater (out of 10). Apps with no checks were not tested; held-out apps had form and action checks only.', 0.55, 6.6, 12.2, 0.4, { fontSize: 10, color: COL.grey });

// ───────────── Problems ─────────────
section('Problems');
const order = { critical: 0, major: 1, minor: 2, cosmetic: 3 };
const sorted = [...probs].sort((a, b) => order[a.severity] - order[b.severity] || a.id.localeCompare(b.id));
for (let i = 0; i < sorted.length; i += 12) {
  s = slide(i ? 'Every confirmed problem (continued)' : 'Every confirmed problem');
  table(s, [['Id', 'Severity', 'Status', 'What went wrong'], ...sorted.slice(i, i + 12).map((q) => [q.id, sevCell(q.severity), stCell(q.status), q.title || q.what.slice(0, 200)])], [0.6, 1.0, 1.6, 9.0], 1.2, { fontSize: 9 });
}

section('Evidence');
const evidence = (title, before, after, what, cause, fix) => {
  const s2 = slide(title);
  const pics = [before, after].filter(Boolean).map(img).filter(Boolean);
  const W = pics.length === 2 ? 3.9 : 7.6;
  pics.forEach((f, k) => { const [iw, ih] = pngSize(f); let w = W, h = W * ih / iw; if (h > 5.3) { h = 5.3; w = 5.3 * iw / ih; } s2.addImage({ path: f, x: 0.55 + k * (W + 0.15), y: 1.3, w, h }); tx(s2, k === 0 && pics.length === 2 ? 'before' : pics.length === 2 ? 'after' : '', 0.55 + k * (W + 0.15), 1.05, 2, 0.25, { fontSize: 11, color: COL.grey }); });
  box(s2, 8.6, 1.3, 4.2, 5.4);
  tx(s2, 'What happened', 8.8, 1.45, 3.8, 0.3, { bold: true, fontSize: 14, color: COL.navy }); tx(s2, what, 8.8, 1.8, 3.85, 1.8, { fontSize: 12 });
  tx(s2, 'Cause', 8.8, 3.65, 3.8, 0.3, { bold: true, fontSize: 14, color: COL.navy }); tx(s2, cause, 8.8, 4.0, 3.85, 1.0, { fontSize: 12 });
  tx(s2, 'Fix', 8.8, 5.05, 3.8, 0.3, { bold: true, fontSize: 14, color: COL.green }); tx(s2, fix, 8.8, 5.4, 3.85, 1.25, { fontSize: 12 });
};
evidence('Floor plan: tables piled up, zoom covered, no table could be added', 'manual/kit/064-error.png', 'manual/kit/085-plan_seeded.png', 'A restaurant\'s floor plan opened with every table on top of the others; the minimap hid the zoom buttons; "Add a Round" was refused with a raw validation message.', 'Demo data left table positions at 0 or tiny numbers; minimap and zoom bar shared a corner; a new table was sent without its required name.', 'Plan rows laid on a grid; minimap moved; a new item gets a first name ("Round table 13"). Re-checked after regeneration.');
evidence('Clinic: the open tab is an empty pill', 'manual/kit/091-physio_appt.png', null, 'In the physio app\'s tab bar the open tab showed no word: text and pill were the same teal.', 'The look set the open tab\'s text to primary; the floating bar fills the open tab with primary.', 'The bar drops a text colour that comes without a background; text made for another fill takes the readable one (header links too). Re-checked: white on teal.');
evidence('Booking: Continue said nothing; links invisible; names run together', 'manual/kit/103-book_empty_continue.png', null, 'Pressing Continue with no therapist did nothing; the top links were white on pale; "Jonas KhanNeurological".', 'A choice had no field error or id; the header kept the look\'s white text on a repainted pale bar; JSX joins elements with no space.', 'Choices show their error and take focus; mismatched text colours corrected; a space between inline words. Re-checked on the regenerated app.');
evidence('Website ready in Studio, but the home page was never written', 'site-test/torquecyclesstudio2/act/shots/0001-_desktop_load.png', null, 'A bike shop site whose sections the type check refused again and again (writers gave the video band "dark", 0.5, "left").', 'The kit took only four exact words for a video veil and three for alignment; before the type check (now on) such sections shipped and broke the production build.', 'The kit accepts the words writers use; every written file is type-checked in the writer\'s own call (fast mode too).');

section('Held-out and not covered');
s = slide('Held-out builds (briefs not used while fixing)');
bullets(s, [
  'Two new apps (dog groomer, community garden) built and passed Studio (ratings 5.5 and 4 out of 10). Form and action checks only.',
  'Their 11 form flags were all “submitting does nothing and says nothing”. Checked by hand: sign-up creates the account and says “Check your inbox”; settings Save says “Saved” and survives a reload. The flags are tester errors (invalid test input, and it read the wrong panel for the message).',
  'Two new websites: a bookshop built (rated 6/10) and passes all 49 website checks. Its Plan took 36 minutes and the whole run 84. The retreat site has no finished build (its Plan ran 55 minutes, W09, open), so it is untested.',
], 0.55, 1.3, 12.2, 2.9, { fontSize: 15 });
tx(s, 'Not covered', 0.55, 4.45, 12.2, 0.35, { fontSize: 16, bold: true, color: COL.navy });
bullets(s, [
  'The full test was stopped part-way to finish this report: onboarding (render, part of controls) and club (up to forms) are partial; the jobs and budget apps were not tested.',
  'A24 (edit-form photo preview) is fixed but not re-checked in a browser; other items marked “not yet re-checked” are the same.',
  'No result here can promise that every future brief builds without a bug; the new testers stay in the repo to check each later build.',
], 0.55, 4.9, 12.2, 1.9, { fontSize: 14 });

// ───────────── Open + environment ─────────────
section('Open items and notes');
s = slide('Still open, and why');
const openRows = probs.filter((q) => q.status === 'open');
table(s, [['Id', 'Severity', 'What', 'Why it is open'], ...openRows.map((q) => [q.id, sevCell(q.severity), q.title || q.what.slice(0, 200), (q.fix || q.cause || '').slice(0, 160)])], [0.6, 1.0, 6.4, 4.2], 1.25, { fontSize: 10 });
bullets(s, ['Agent findings marked "open (spec)" in the workbook are choices made in that one app\'s spec by Studio\'s agents (a missing comment box, a list without a scope, demo data); they need Studio\'s writers or checks, not generator code.', 'Interactive calendars and schedules still lay out times by the browser clock (A12 covers every text date and time).'], 0.55, 5.4, 12.2, 1.4, { fontSize: 12 });

s = slide('Notes on the test environment');
bullets(s, [
  'The machine was heavily loaded (Studio, two test lanes, several builds, other sessions): pages took 5–10 s; several automated flags were timing, confirmed false by hand, and the testers were fixed to wait properly.',
  'MySQL reached its connection limit (152 of 151) while four Studio APIs and many app APIs ran; the limit was raised to 600 (runtime setting, nothing stopped).',
  'An early edit to studio/shared restarted Studio\'s API and stopped the running builds; those cases were rebuilt. Studio API edits were then held until builds were idle.',
  'The first website test queue built inside Studio\'s own site folders and disturbed a live preview (one site rated 3/10 on a broken preview); the queue now builds a copy.',
  'Claude\'s answers stalled for long stretches several times; the 12-minute watchdog read silent media work as such a stall — fixed (W04) and verified on three sites.',
  'The Claude in Chrome extension was not connected: the agents drove a real Chrome window through a small driver instead (browse.ts).',
], 0.55, 1.3, 12.2, 5.4, { fontSize: 14 });

s = slide('What changed in the code');
table(s, [
  ['Area', 'Files'],
  ['App generator', 'src/app/emit/api.ts (update schema), src/app/model.ts + derived.ts (time zone, computed checks), src/app/autoseed.ts (plan layout), src/app/behaviour-lint-access.ts (unscoped party records), src/app/views/compile.ts (choice error, inline spacing, centred page)'],
  ['App runtime', 'runtime/api/platform/protect.ts, workflow.ts; runtime/web/format.ts, view-hooks.tsx (business time zone), el-plan.tsx, el-frame.tsx, el-kit.tsx (legible), el-price.tsx, el-colorpicker.tsx, el-activity.tsx, el-row-actions.tsx'],
  ['Studio', 'shared/src/brief.ts (time zone), api/src/studio/site/site-worker.ts (late preview), builder/src/site/build-run.ts (type check in fast mode, waits), plan-run.ts (heartbeats, weekdays), checker.ts (wide tables, weekdays), spec-run.ts (blocking rule)'],
  ['Website kit', 'sitekit/src/kit: depth/ShutterReveal.tsx, SiteHeader.tsx, internal/video.ts + 5 video pieces, VideoBand.tsx, form-rules.ts; app/globals.css'],
  ['Testers (new)', 'test/app/exercise/elements.ts, browse.ts, elements-ledger.ts; studio/builder/src/site/kit-act.ts; read-back in exercise/core.ts; run-all.sh (elements pass, system Chrome, CAMPAIGN_OUT)'],
], [2.0, 10.2], 1.3, { fontSize: 11 });

const OUT = path.join(HERE, 'e2e-report.pptx');
p.writeFile({ fileName: OUT }).then(() => (applyTheme ? applyTheme(OUT, THEME) : null)).then(() => console.log('ok', OUT)).catch((e) => { console.error(e); process.exit(1); });
