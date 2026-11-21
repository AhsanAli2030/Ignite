'use client';

/**
 * What the website theater draws: the design board (where the design came from, its colours popping in, its type set
 * in its own fonts, its idea typed), the navigation in the site's own colours, and a card for every page — the Brief's
 * intents first, then the page's real headings as its writer lands them, each section tinted once it is laid out and
 * ticked as it is written, until the page's own picture takes the card.
 */
import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { Check } from 'lucide-react';
import { create } from 'zustand';
import type { SiteLook } from 'studio-shared';
import { familyOf } from '@/components/studio/site/fonts';
import { Dots } from '@/components/studio/primitives';
import { srcUrl } from '@/lib/studio/api';
import type { SiteFrame, SitePageView, SiteRun } from '@/lib/studio/theater/site';
import { cn } from '@/lib/utils';

type SiteStage = { run: SiteRun | null; frame: SiteFrame | null; name: string; focus: string | null };
export const useSiteStage = create<SiteStage>(() => ({ run: null, frame: null, name: '', focus: null }));

const KIND_LABEL: Record<string, string> = { hero: 'Opening', intro: 'Intro', features: 'Features', services: 'Services', gallery: 'Gallery', stats: 'Figures', story: 'Story', timeline: 'Timeline', team: 'People', testimonials: 'Words from others', logos: 'Logos', pricing: 'Prices', faq: 'Questions', cta: 'Call to action', contact: 'Contact', map: 'Map', events: 'Events', news: 'News', custom: 'Section' };

const toneOf = (look: SiteLook | null, tone: string) => {
  const c = look?.palette.light;
  if (!c) return undefined;
  return tone === 'ink' ? { bg: c.ink, fg: c.canvas } : tone === 'accent' ? { bg: c.accent, fg: c.accentInk } : tone === 'surface' ? { bg: c.surface, fg: c.ink } : { bg: c.canvas, fg: c.ink };
};

/* ---------- the design ---------- */

export const SiteDesignNode = memo(function SiteDesignNode() {
  const run = useSiteStage((s) => s.run);
  const k = useSiteStage((s) => s.frame?.designK ?? 0);
  const name = useSiteStage((s) => s.name);
  const look = run?.look ?? null;
  if (!run?.design || !look) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card/50">
        <p className="flex items-center gap-2 text-[22px] text-muted-foreground"><Dots className="text-primary" /> Designing the look</p>
      </div>
    );
  }
  const c = look.palette.light;
  const heading = familyOf(look.type.heading);
  const body = familyOf(look.type.body);
  const swatches = [['Canvas', c.canvas], ['Surface', c.surface], ['Ink', c.ink], ['Muted', c.muted], ['Accent', c.accent]] as const;
  const idea = look.language.trim().split(/(?<=[.!?])\s/)[0] ?? '';
  const world = look.motion.signature.slice(0, 4);
  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-border-strong shadow-[var(--shadow-md)]" style={{ background: c.canvas, color: c.ink }}>
      {k > 0.05 && <div className="world-wash absolute inset-0" style={{ background: c.canvas }} aria-hidden />}
      <div className="relative grid h-full grid-cols-[1.25fr_1fr] gap-10 p-12">
        <div className="flex min-w-0 flex-col">
          {k > 0.02 && <p className="world-fade text-[18px]" style={{ color: c.muted, fontFamily: `"${body}"` }}>{run.design.from === 'library' ? `From the design library${run.design.score ? ` · ${run.design.score}/10` : ''}` : 'A new design family'}</p>}
          {k > 0.08 && <h3 className="world-type mt-3 text-[64px] leading-[1.02]" style={{ fontFamily: `"${heading}"` }}>{name}</h3>}
          {k > 0.16 && <p className="world-fade mt-4 text-[22px]" style={{ fontFamily: `"${body}"`, color: c.muted }}>{run.design.name}</p>}
          {k > 0.5 && idea && <p className="world-type mt-auto max-w-[34ch] text-[26px] leading-snug" style={{ fontFamily: `"${heading}"` }}>{idea}</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid grid-cols-5 gap-3">
            {swatches.map(([label, hex], i) => k > 0.22 + i * 0.04 && (
              <div key={label} className="world-pop space-y-2" style={{ animationDelay: `${i * 40}ms` }}>
                <span className="block aspect-square rounded-xl border border-black/10 shadow-sm" style={{ background: hex }} />
                <span className="block text-[13px]" style={{ color: c.muted }}>{label}</span>
              </div>
            ))}
          </div>
          {k > 0.42 && (
            <div className="world-fade rounded-xl border p-5" style={{ borderColor: c.rule }}>
              <p className="text-[48px] leading-none" style={{ fontFamily: `"${heading}"` }}>Aa</p>
              <p className="mt-2 text-[15px]" style={{ fontFamily: `"${body}"`, color: c.muted }}>{heading} for headings · {body} for words</p>
            </div>
          )}
          {k > 0.7 && (
            <div className="world-fade flex flex-wrap gap-2">
              {world.map((x) => <span key={x} className="rounded-full px-3 py-1 text-[14px]" style={{ background: c.surface, color: c.ink }}>{x.replace(/-/g, ' ')}</span>)}
              <span className="rounded-full px-3 py-1 text-[14px]" style={{ background: c.accent, color: c.accentInk }}>{look.motion.personality} motion</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/* ---------- the navigation ---------- */

export const SiteNavNode = memo(function SiteNavNode() {
  const run = useSiteStage((s) => s.run);
  const k = useSiteStage((s) => s.frame?.shellK ?? 0);
  const name = useSiteStage((s) => s.name);
  const look = run?.look ?? null;
  if (!run?.plan || k <= 0) return null;
  const c = look?.palette.light;
  const links = run.plan.nav.links;
  return (
    <div className="world-wash flex h-full w-full items-center justify-between rounded-xl border border-border px-8 shadow-[var(--shadow-sm)]" style={c ? { background: c.canvas, color: c.ink } : undefined}>
      <span className="text-[28px]" style={look ? { fontFamily: `"${familyOf(look.type.heading)}"` } : undefined}>{name}</span>
      <span className="flex items-center gap-7 text-[18px]">
        {links.map((l, i) => k > 0.1 + i * 0.08 && <span key={l.label} className="world-fade">{l.label}</span>)}
        {run.plan.nav.cta && k > 0.6 && <span className="world-pop rounded-full px-4 py-2 text-[16px]" style={c ? { background: c.accent, color: c.accentInk } : undefined}>{run.plan.nav.cta.label}</span>}
      </span>
    </div>
  );
});

/* ---------- a page ---------- */

const DOT: Record<string, string> = { planned: 'bg-faint', queued: 'bg-muted-foreground', writing: 'bg-[color:var(--theater-accent)] motion-safe:animate-pulse', checking: 'bg-[color:var(--theater-accent)]', fixing: 'bg-warning', ready: 'bg-success', failed: 'bg-danger' };

function PageCard({ p, look, focus }: { p: SitePageView; look: SiteLook | null; focus: boolean }) {
  const written = p.sections.length && p.sections.every((s) => s.state === 'ready');
  const rows = p.sections.length ? p.sections : p.intents.map((x, i) => ({ id: `i${i}`, kind: '', heading: x, tone: 'canvas', composed: false, samples: false, state: 'planned' as const }));
  return (
    <div className={cn('flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-sm)] transition-shadow', focus ? 'border-[color:var(--theater-accent)] shadow-[var(--shadow-md)]' : 'border-border')}>
      <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <span className="flex gap-1" aria-hidden><span className="size-2 rounded-full bg-border-strong" /><span className="size-2 rounded-full bg-border-strong" /><span className="size-2 rounded-full bg-border-strong" /></span>
        <span className="studio-num min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{p.path}</span>
        {written ? <Check className="size-4 text-success" aria-label="Written" /> : p.writingAt !== null ? <Dots className="text-[color:var(--theater-accent)]" /> : null}
      </div>
      {p.shot ? (
        // the page as the running site shows it, once all of it is written
        // eslint-disable-next-line @next/next/no-img-element
        <img src={srcUrl(p.shot)} alt={`${p.title}, as the site shows it`} className="world-fade min-h-0 w-full flex-1 object-cover object-top" />
      ) : (
        <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden p-4">
          <p className="mb-2 text-[22px] leading-tight text-foreground" style={look ? { fontFamily: `"${familyOf(look.type.heading)}"` } : undefined}>{p.title}</p>
          {rows.slice(0, 7).map((s) => {
            const tint = s.composed ? toneOf(look, s.tone) : undefined;
            return (
              <div key={s.id} className={cn('flex items-center gap-2.5 rounded-md px-2.5 py-1.5 transition-colors duration-700', s.heading && p.wordsAt !== null && 'world-fill')} style={tint ? { background: tint.bg, color: tint.fg } : undefined}>
                <span className={cn('size-2 shrink-0 rounded-full', DOT[s.state] ?? 'bg-faint')} aria-hidden />
                {s.kind && <span className="shrink-0 text-[11px] uppercase tracking-wide opacity-60">{KIND_LABEL[s.kind] ?? s.kind}</span>}
                <span className={cn('min-w-0 truncate text-[14px]', !s.kind && 'text-muted-foreground')}>{s.heading || '…'}</span>
              </div>
            );
          })}
          {rows.length > 7 && <p className="px-2.5 text-[12px] text-muted-foreground">+{rows.length - 7} more</p>}
        </div>
      )}
    </div>
  );
}

export const SitePageNode = memo(function SitePageNode({ data }: NodeProps) {
  const key = (data as { key: string }).key;
  const p = useSiteStage((s) => s.run?.pages.find((x) => x.key === key) ?? null);
  const look = useSiteStage((s) => s.run?.look ?? null);
  const shown = useSiteStage((s) => (s.frame?.shellK ?? 0) > 0.15 || s.frame?.scene === 'pages' || s.frame?.scene === 'launch');
  const focus = useSiteStage((s) => s.focus === key);
  if (!p || !shown) return null;
  return <div className="world-grow h-full w-full"><PageCard p={p} look={look} focus={focus} /></div>;
});

export const siteNodeTypes = { siteDesign: SiteDesignNode, siteNav: SiteNavNode, sitePage: SitePageNode };
export const siteEdgeTypes = {};
