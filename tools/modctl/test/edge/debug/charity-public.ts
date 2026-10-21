/**
 * The charity idea module's hand-written public page, which the def-driven
 * smokes cannot see. Waits for the edge-idea-charity app (tier2/run.ts) to
 * answer on :3601, then:
 *   - GET /charity/public/campaigns anonymously, compared with ADMIN's view of
 *     every campaign (only ACTIVE, not past endsOn, may appear);
 *   - renders /campaigns in Chrome without signing in.
 *
 *   bun tools/modctl/test/edge/debug/charity-public.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHROME, OUT, PLAYWRIGHT } from '../lib/env';

const api = 'http://localhost:3601/apis/v1';
const web = 'http://localhost:3600';
const out = join(OUT, 'ideas');
mkdirSync(out, { recursive: true });
const report: Record<string, unknown> = {};

const until = Date.now() + 45 * 60_000;
let up = false;
while (Date.now() < until) {
  try {
    const r = await fetch(`${api}/charity/public/campaigns`, { signal: AbortSignal.timeout(5000) });
    if (r.status === 200) { up = true; break; }
  } catch {}
  await Bun.sleep(3000);
}
if (!up) {
  console.log('charity app never came up');
  process.exit(1);
}

const pub = (await (await fetch(`${api}/charity/public/campaigns`)).json()) as { id: string; title: string; raisedCents: number }[] | { data: unknown[] };
const publicRows = (Array.isArray(pub) ? pub : (pub.data as { id: string; title: string; raisedCents: number }[])) ?? [];
const login = await fetch(`${api}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@codecraft.dev', password: 'admin123' }) });
const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
const all = (await (await fetch(`${api}/charity/campaigns?limit=100`, { headers: { cookie } })).json()) as { data?: { id: string; title: string; state: string; endsOn: string }[] };
const today = new Date().toISOString().slice(0, 10);
const byId = new Map((all.data ?? []).map((c) => [c.id, c]));
report.api = {
  publicCount: publicRows.length,
  adminCount: all.data?.length,
  leaked: publicRows.map((p) => byId.get(p.id)).filter((c) => c && (c.state !== 'ACTIVE' || c.endsOn.slice(0, 10) < today)).map((c) => `${c!.title} (${c!.state}, ends ${c!.endsOn.slice(0, 10)})`),
  shown: publicRows.map((p) => p.title),
  keys: Object.keys(publicRows[0] ?? {}),
};

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, timeout: 90_000 });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${web}/campaigns`, { waitUntil: 'networkidle', timeout: 180_000 });
  const first = publicRows[0]?.title;
  const rendered = first ? await page.getByText(first).first().isVisible({ timeout: 20_000 }).catch(() => false) : null;
  await page.screenshot({ path: join(out, 'charity-public-campaigns.png'), fullPage: true });
  report.page = { url: page.url(), rendered, errors: errors.slice(0, 10), text: (await page.locator('body').innerText()).slice(0, 600) };
} finally {
  await browser.close();
}
writeFileSync(join(out, 'charity-public.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(0);
