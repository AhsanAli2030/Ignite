/**
 * W11 / F-41: does an SVG uploaded by a plain USER run script in the web
 * origin when an ADMIN opens its file URL? Point it at a RUNNING generated
 * project (seeded demo accounts):
 *   bun tools/modctl/test/edge/debug/svg-xss.ts --web=http://localhost:3600 --api=http://localhost:3601/apis/v1
 */
import { CHROME, PLAYWRIGHT } from '../lib/env';

const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d;
const WEB = arg('web', 'http://localhost:3600');
const API = arg('api', 'http://localhost:3601/apis/v1');

const login = async (email: string, password: string) => {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
};

const userCookie = await login('sam@codecraft.dev', 'user123');
const fd = new FormData();
fd.append('file', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>window.__edgeXss = "ran in " + location.origin;</script><rect width="10" height="10"/></svg>'], { type: 'image/svg+xml' }), 'avatar.svg');
const up = await fetch(`${API}/uploads?kind=image`, { method: 'POST', headers: { cookie: userCookie }, body: fd });
const body: any = await up.json();
console.log(`upload as USER: ${up.status} ${body.mime ?? JSON.stringify(body)}`);
if (!body.key) process.exit(1);
const proxied = await fetch(`${WEB}/api/files/${encodeURIComponent(body.key)}`, { headers: { cookie: userCookie } });
console.log(`web proxy: ${proxied.status} content-type=${proxied.headers.get('content-type')} disposition=${proxied.headers.get('content-disposition')} csp=${proxied.headers.get('content-security-policy')} nosniff=${proxied.headers.get('x-content-type-options')}`);

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const settle = <T>(p: Promise<T>) => Promise.race([p, new Promise<string>((r) => setTimeout(() => r('timeout'), 10_000))]);
try {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.evaluate(async (api: string) => (await fetch(`${api}/auth/login`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@codecraft.dev', password: 'admin123' }) })).status, API);
  await page.goto(`${WEB}/api/files/${encodeURIComponent(body.key)}`, { waitUntil: 'load', timeout: 60_000 });
  console.log(`ADMIN opens the file URL → script: ${JSON.stringify(await settle(page.evaluate(() => (window as any).__edgeXss ?? null)))}`);
  const users = await settle(page.evaluate(async (api: string) => String((await fetch(`${api}/users?limit=1`, { credentials: 'include' })).status), API));
  console.log(`from that page, admin-only GET /users → ${users}`);
} finally {
  await browser.close();
}
process.exit(0);
