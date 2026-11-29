/**
 * A real Chrome window an agent drives one step at a time, for checking a generated app or website by hand.
 *
 *   bun browse.ts serve <ctl-port> [--width=1280] [--headless] [--out=dir]   start Chrome and wait for commands
 *   bun browse.ts <ctl-port> <command> [args…]                               one step; prints JSON
 *
 * Commands
 *   goto <url>                      open a page and wait for it to settle
 *   look                            the address, the visible words and a numbered list of what can be pressed or
 *                                   typed into (the numbers are used by the commands below), plus a screenshot
 *   click <n|"visible text">        press it
 *   fill <n> <value>                type a value (replaces what is there)
 *   select <n> <value|label>        choose an option of a <select>
 *   press <key>                     a key on whatever has focus (Enter, Escape, ArrowRight, Tab …)
 *   drag <n> <m|dx,dy>              drag item n onto item m, or by dx,dy pixels
 *   upload <n> [png|pdf|txt]        attach a small file to a file input
 *   scroll <down|up|bottom|top>     scroll the page
 *   width <px>                      resize the window (390 = a phone)
 *   shot [name]                     a screenshot; prints its path
 *   problems                        console errors, page crashes, failed requests and API answers of 400+ since the
 *                                   last call (then cleared)
 *   writes                          every POST/PATCH/PUT/DELETE since the last call, with what was sent and the answer
 *   api <GET|POST|…> <url> [json]   call the API from the page (cookies as the person), e.g. to read a record back
 *   wait <ms>
 *   quit
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const PLAYWRIGHT = process.env.EDGE_PLAYWRIGHT ?? path.resolve(import.meta.dir, '../../../../../studio/builder/node_modules/playwright-core/index.mjs');
const CHROME = process.env.BROWSE_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

if (argv[0] === 'serve') {
  const port = Number(argv[1]);
  const width = Number(argv.find((a) => a.startsWith('--width='))?.slice(8) ?? 1280);
  const out = path.resolve(argv.find((a) => a.startsWith('--out='))?.slice(6) ?? `studio-data/browse/${port}`);
  mkdirSync(out, { recursive: true });
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: argv.includes('--headless'), args: [`--window-size=${width},950`] });
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  let page = await ctx.newPage();
  const problems: string[] = [];
  const writes: any[] = [];
  let shots = 0;
  const attach = (p: any) => {
    p.on('console', (m: any) => { if (m.type() === 'error' && !/DevTools|\[HMR\]|Fast Refresh/.test(m.text())) problems.push(`console: ${m.text().slice(0, 300)}`); });
    p.on('pageerror', (e: Error) => problems.push(`crash: ${e.message.slice(0, 300)}`));
    p.on('requestfailed', (r: any) => { const why = r.failure()?.errorText ?? ''; if (!/ABORTED|cancel/i.test(why)) problems.push(`failed: ${r.method()} ${r.url().slice(0, 160)} ${why}`); });
    p.on('response', async (r: any) => {
      const req = r.request(); const m = req.method(); const u: string = r.url();
      if (r.status() >= 400 && !/favicon|\/auth\/(me|refresh)$/.test(u)) problems.push(`http ${r.status()}: ${m} ${u.slice(0, 160)} ${(await r.text().catch(() => '')).slice(0, 200)}`);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(m) && !/_next|__nextjs|\/auth\/refresh/.test(u)) writes.push({ method: m, url: u, status: r.status(), sent: req.postData()?.slice(0, 600) ?? null, answer: (await r.text().catch(() => '')).slice(0, 600) });
    });
  };
  attach(page);
  ctx.on('page', (p: any) => { page = p; attach(p); });
  const settle = async () => { await page.waitForLoadState('load', { timeout: 30_000 }).catch(() => undefined); await page.waitForTimeout(900); };
  const shot = async (name = 'step') => { const f = path.join(out, `${String(++shots).padStart(3, '0')}-${name.replace(/[^a-z0-9]+/gi, '_').slice(0, 50)}.png`); await page.screenshot({ path: f }).catch(() => undefined); return f; };
  const target = async (n: string) => {
    if (/^\d+$/.test(n)) return page.locator(`[data-b="${n}"]`).first();
    return page.getByText(n, { exact: false }).filter({ visible: true }).first();
  };
  const LOOK = () => {
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
    document.querySelectorAll('[data-b]').forEach((e) => e.removeAttribute('data-b'));
    let i = 0;
    const items: string[] = [];
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input:not([type=hidden]), textarea, select, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [role="menuitem"], [contenteditable="true"], [data-drag-id], summary, canvas'))) {
      if (!vis(e) && (e as HTMLInputElement).type !== 'file') continue;
      if (i >= 160) break;
      e.setAttribute('data-b', String(i));
      const tag = e.tagName.toLowerCase();
      const type = e.getAttribute('type') ?? e.getAttribute('role') ?? '';
      const lab = ((e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.textContent) || e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('placeholder') || e.getAttribute('name') || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 70);
      const val = 'value' in e && tag !== 'button' ? ` = "${String((e as HTMLInputElement).value).slice(0, 40)}"` : '';
      const st = [e.getAttribute('aria-expanded') === 'true' ? 'open' : '', e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true' || (e as HTMLInputElement).checked ? 'on' : '', (e as HTMLButtonElement).disabled ? 'disabled' : ''].filter(Boolean).join(',');
      const el = e.closest('[data-el]')?.getAttribute('data-el');
      const href = tag === 'a' ? ` → ${e.getAttribute('href')}` : '';
      items.push(`[${i++}] ${tag}${type ? `:${type}` : ''} "${lab}"${val}${href}${st ? ` (${st})` : ''}${el ? ` {${el}}` : ''}`);
    }
    const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
    const main = (dialog && vis(dialog) ? dialog : document.querySelector('main') ?? document.body) as HTMLElement;
    const toasts = Array.from(document.querySelectorAll('[data-sonner-toast], [role="status"], [role="alert"]')).map((t) => (t as HTMLElement).innerText.trim()).filter(Boolean);
    return { url: location.href, title: document.title, dialog: !!(dialog && vis(dialog)), toasts, text: main.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 3500), items };
  };
  const run = async (cmd: string, a: string[]): Promise<unknown> => {
    switch (cmd) {
      case 'goto': { const r = await page.goto(a[0], { waitUntil: 'domcontentloaded', timeout: 90_000 }); await settle(); return { status: r?.status(), url: page.url() }; }
      case 'look': { const l = await page.evaluate(LOOK); return { ...l, shot: await shot('look') }; }
      case 'click': { const t = await target(a[0]); await t.scrollIntoViewIfNeeded().catch(() => undefined); await t.click({ timeout: 5000 }); await page.waitForTimeout(1200); return { url: page.url(), shot: await shot(`click-${a[0]}`) }; }
      case 'fill': { const t = await target(a[0]); const ce = await t.getAttribute('contenteditable'); if (ce === 'true') { await t.click(); await page.keyboard.insertText(a.slice(1).join(' ')); } else await t.fill(a.slice(1).join(' '), { timeout: 5000 }); return { ok: true }; }
      case 'select': { const t = await target(a[0]); const v = a.slice(1).join(' '); await t.selectOption(v).catch(() => t.selectOption({ label: v })); await page.waitForTimeout(500); return { ok: true }; }
      case 'press': await page.keyboard.press(a[0]); await page.waitForTimeout(800); return { url: page.url() };
      case 'drag': {
        const s = await (await target(a[0])).boundingBox(); if (!s) throw new Error('nothing to drag');
        let tx: number, ty: number;
        if (/^-?\d+,-?\d+$/.test(a[1])) { const [dx, dy] = a[1].split(',').map(Number); tx = s.x + s.width / 2 + dx; ty = s.y + s.height / 2 + dy; }
        else { const d = await (await target(a[1])).boundingBox(); if (!d) throw new Error('nowhere to drop'); tx = d.x + d.width / 2; ty = d.y + Math.min(d.height / 2, 30); }
        const x = s.x + s.width / 2, y = s.y + s.height / 2;
        await page.mouse.move(x, y); await page.mouse.down();
        for (let i = 1; i <= 15; i++) await page.mouse.move(x + ((tx - x) * i) / 15, y + ((ty - y) * i) / 15);
        await page.mouse.up(); await page.waitForTimeout(1500);
        return { shot: await shot('drag') };
      }
      case 'upload': {
        const kind = a[1] ?? 'png';
        const file = kind === 'pdf' ? { name: 'test.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') }
          : kind === 'txt' ? { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('test notes') }
          : { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==', 'base64') };
        await (await target(a[0])).setInputFiles(file); await page.waitForTimeout(1500); return { ok: true };
      }
      case 'scroll': { await page.evaluate((d: string) => { if (d === 'bottom') window.scrollTo(0, document.body.scrollHeight); else if (d === 'top') window.scrollTo(0, 0); else window.scrollBy(0, d === 'up' ? -700 : 700); }, a[0] ?? 'down'); await page.waitForTimeout(700); return { y: await page.evaluate(() => window.scrollY) }; }
      case 'width': { const w = Number(a[0]); await page.setViewportSize({ width: w, height: w < 500 ? 844 : 860 }); await page.waitForTimeout(600); return { width: w }; }
      case 'shot': return { shot: await shot(a[0] ?? 'shot') };
      case 'problems': { const p = [...new Set(problems)]; problems.length = 0; return { problems: p }; }
      case 'writes': { const w = [...writes]; writes.length = 0; return { writes: w }; }
      case 'api': return page.evaluate(async ([m, u, b]: string[]) => { const r = await fetch(u, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b || undefined }); const t = await r.text(); return { status: r.status, body: t.slice(0, 3000) }; }, [a[0], a[1], a[2] ?? '']);
      case 'wait': await page.waitForTimeout(Number(a[0] ?? 1000)); return { ok: true };
      case 'quit': setTimeout(async () => { await browser.close(); process.exit(0); }, 100); return { bye: true };
      default: throw new Error(`unknown command ${cmd}`);
    }
  };
  let queue = Promise.resolve();
  Bun.serve({
    port,
    async fetch(req) {
      const { cmd, args } = await req.json();
      const res = new Promise<Response>((done) => { queue = queue.then(async () => { try { done(Response.json({ ok: true, result: await run(cmd, args) })); } catch (e) { done(Response.json({ ok: false, error: (e as Error).message.split('\n')[0], shot: await shot('error') })); } }); });
      return res;
    },
  });
  console.log(`browse: Chrome ready, commands on :${port}, screenshots in ${out}`);
} else {
  const [port, cmd, ...args] = argv;
  const r = await fetch(`http://localhost:${port}`, { method: 'POST', body: JSON.stringify({ cmd, args }) }).catch((e) => ({ json: async () => ({ ok: false, error: `no browser on :${port} (${e.message})` }) }) as any);
  const j = await r.json();
  if (cmd === 'look' && j.ok) { const l = j.result; console.log(`${l.url} — ${l.title}${l.dialog ? ' [dialog open]' : ''}\n${l.toasts.length ? `messages: ${l.toasts.join(' | ')}\n` : ''}---\n${l.text}\n---\n${l.items.join('\n')}\nshot: ${l.shot}`); }
  else console.log(JSON.stringify(j, null, 1));
}
