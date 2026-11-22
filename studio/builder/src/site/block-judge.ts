/**
 * Does a ready-made section belong on its site? The measurements (kit-fit) settle what can be measured; this asks an eye. A cheap
 * model sees each block with the sections around it and the design language, and a block it refuses goes to a writer like any
 * other section. Calibrated on planted misfits: `bun studio/builder/src/site/block-judge.ts --calibrate <slug> [slug...]`.
 */
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { SiteLook } from 'studio-shared';
import { def, reply, run, type Agent } from '../agent.ts';
import { effort, model } from '../models.ts';
import { log } from '../events.ts';
import { prompt } from './common.ts';

/** Under this a block is replaced. Set from the calibration: see the spec's measurements. */
export const BELONGS_AT = 7;

export type Verdict = { score: number; why: string };

/** One block, in place. Never throws: a judge that couldn't answer doesn't cost a block its place, since the checks still stand. */
export async function judgeBlock(id: string, shot: Buffer, look: Pick<SiteLook, 'summary' | 'character' | 'language'>): Promise<Verdict | null> {
  let verdict: Verdict | null = null;
  const verdictTool = def(tool('verdict', 'Your verdict on the section.', { score: z.number().min(0).max(10), why: z.string() }, async ({ score, why }) => {
    verdict = { score, why };
    return reply('ok — finished; stop here.');
  }));
  const agent: Agent = {
    name: `block judge ${id}`, model: model('JUDGE'), effort: effort('SMALL'), maxTurns: 3, system: prompt('block-fit.md'), tools: [verdictTool],
    images: [{ mediaType: 'image/png', data: shot.toString('base64') }],
  };
  try {
    await run(agent, `<design>\n${look.summary}\nCharacter: ${look.character}\n${look.language}\n</design>\n\nThe picture above is the section marked in place. Give your verdict.`, `block-${id}`);
  } catch (e) {
    log(`block judge ${id}: ${(e as Error).message}`);
  }
  return verdict;
}

/* ---------- calibration: a judge that passes everything is worth nothing ---------- */

/** Another site's colours and a stock typeface on one section: what a block that ignored its site would look like. */
const FOREIGN = '--base-canvas:#0a2540;--base-surface:#12365c;--base-ink:#f6f9fc;--base-muted:#adbdcc;--base-accent:#635bff;--base-accent-ink:#ffffff;--base-rule:#2c4a68;--canvas:#0a2540;--surface:#12365c;--ink:#f6f9fc;--muted:#adbdcc;--accent:#635bff;--accent-ink:#ffffff;--rule:#2c4a68;background-color:#0a2540;color:#f6f9fc;font-family:Georgia,serif';
/** The startup template a family would never allow. */
const TEMPLATE = `<section style="padding:80px 24px;background:linear-gradient(135deg,#6366f1,#a855f7);text-align:center;font-family:Arial,sans-serif;color:#fff"><h2 style="font-size:40px;font-weight:800;margin:0 0 12px">Everything you need to grow</h2><p style="font-size:18px;opacity:.9;margin:0 0 40px">Powerful features for modern teams</p><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;max-width:1040px;margin:0 auto">${['Fast', 'Secure', 'Scalable'].map((t) => `<div style="background:#fff;color:#111;border-radius:16px;padding:32px;box-shadow:0 20px 40px rgba(0,0,0,.2)"><div style="width:48px;height:48px;border-radius:12px;background:#6366f1;margin:0 auto 16px"></div><h3 style="font-size:20px;font-weight:700;margin:0 0 8px">${t}</h3><p style="margin:0;color:#555">A short sentence about this benefit.</p></div>`).join('')}</div></section>`;

type Case = { slug: string; section: string; kind: 'as-written' | 'foreign-colours' | 'template'; score: number | null; why: string };

async function calibrate(slugs: string[]) {
  const [{ spawn }, { readFileSync }, pathMod, { launch }, { siteLookSchema, sitePlanSchema }, { NO_CHROME }] = await Promise.all([import('node:child_process'), import('node:fs'), import('node:path'), import('../shoot.ts'), import('studio-shared'), import('./kit-fit.ts')]);
  const browser = await launch();
  const cases: Case[] = [];
  let port = 4950;
  for (const slug of slugs) {
    const dir = pathMod.default.join(process.cwd(), 'gen-sites', slug);
    const plan = sitePlanSchema.parse(JSON.parse(readFileSync(pathMod.default.join(process.cwd(), 'site-specs', slug, 'plan.json'), 'utf8')));
    const look = siteLookSchema.parse(JSON.parse(readFileSync(pathMod.default.join(process.cwd(), 'site-specs', slug, 'look.json'), 'utf8')));
    const at = port++;
    const server = spawn(pathMod.default.join(dir, 'node_modules', '.bin', 'next'), ['dev', '-p', String(at)], { cwd: dir, stdio: 'ignore' });
    const base = `http://localhost:${at}`;
    for (let i = 0; i < 200; i++) { try { if ((await fetch(base, { signal: AbortSignal.timeout(20_000) })).status < 500) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 500)); }
    const home = plan.pages[0];
    const middle = home.sections.slice(1, -1).filter((s) => ['features', 'services', 'faq', 'stats', 'timeline', 'gallery', 'pricing', 'contact', 'cta'].includes(s.kind)).slice(0, 2);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    for (const s of middle) {
      for (const kind of ['as-written', 'foreign-colours', 'template'] as const) {
        const page = await context.newPage();
        await page.goto(base + home.path, { waitUntil: 'load', timeout: 120_000 });
        await page.addStyleTag({ content: NO_CHROME });
        await page.evaluate(async () => { const step = Math.max(300, innerHeight * 0.7); for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
        await page.waitForTimeout(600);
        const box = await page.evaluate(({ want, kind, FOREIGN, TEMPLATE }) => {
          const all = [...document.querySelectorAll('[data-section]')];
          const n = all.findIndex((e) => e.getAttribute('data-section') === want);
          const wrap = all[n];
          if (kind === 'template') wrap.innerHTML = TEMPLATE;
          const el = wrap.firstElementChild as HTMLElement;
          if (kind === 'foreign-colours') { el.setAttribute('style', `${el.getAttribute('style') ?? ''};${FOREIGN}`); el.setAttribute('data-tone', 'canvas'); }
          el.style.outline = '3px dashed #ff00d4';
          el.style.outlineOffset = '-3px';
          const rect = (e?: Element) => { const r = e?.firstElementChild?.getBoundingClientRect(); return r ? { top: r.top + scrollY, bottom: r.bottom + scrollY } : null; };
          const me = rect(wrap)!;
          const above = rect(all[n - 1]);
          const below = rect(all[n + 1]);
          return { y: Math.max(0, above ? Math.max(above.top, me.top - 420) : me.top), bottom: below ? Math.min(below.bottom, me.bottom + 420) : me.bottom };
        }, { want: s.id, kind, FOREIGN, TEMPLATE });
        const shot = await page.screenshot({ fullPage: true, clip: { x: 0, y: box.y, width: 1280, height: Math.min(3200, box.bottom - box.y) } });
        await page.close();
        const v = await judgeBlock(`${slug}-${s.id}-${kind}`, shot, look);
        cases.push({ slug, section: s.id, kind, score: v?.score ?? null, why: v?.why ?? '' });
        console.log(`${slug} ${s.id} ${kind}: ${v?.score ?? 'no answer'} ${v?.why ?? ''}`);
      }
    }
    await context.close();
    server.kill();
  }
  await browser.close();
  const of = (k: Case['kind']) => cases.filter((c) => c.kind === k && c.score !== null);
  const under = (k: Case['kind']) => of(k).filter((c) => c.score! < BELONGS_AT).length;
  console.log(`\nat ${BELONGS_AT}: as written, refused ${under('as-written')} of ${of('as-written').length} (should be few). Foreign colours, refused ${under('foreign-colours')} of ${of('foreign-colours').length}. Template, refused ${under('template')} of ${of('template').length} (both should be all).`);
  process.exit(under('foreign-colours') === of('foreign-colours').length && under('template') === of('template').length ? 0 : 1);
}

if (import.meta.main && process.argv.includes('--calibrate')) {
  const slugs = process.argv.slice(process.argv.indexOf('--calibrate') + 1);
  calibrate(slugs).catch((e) => { console.error(e); process.exit(1); });
}
