import type { PlanSection, SectionKind, SiteBrief, SiteForm, SiteLook, SitePlan } from 'studio-shared';
import type { MapData, MapEdge, MapLook, MapNode, MapRecord, MapSection, RecordCol, RecordRow, SecKind } from '@/components/studio/map/types';
import { areasOf, cap, paletteLook } from './from-brief';
import { pageIcon } from './icons';

/** A website's map: the home page on top, its pages in a row under it, what it collects (its forms) in the band below. No roles, no journey. */
const SITE_SEC: Record<Exclude<SectionKind, 'contact'>, SecKind> = {
  hero: 'hero', intro: 'text', features: 'cards', services: 'cards', gallery: 'cards', stats: 'nums', story: 'story', timeline: 'list', team: 'cards',
  testimonials: 'cards', logos: 'ticker', pricing: 'shop', faq: 'list', cta: 'band', map: 'map', events: 'list', news: 'list', custom: 'text',
};
const SAMPLE = 'I wrote these without facts from you';
const word = (i: unknown) => (typeof i === 'string' ? i : i && typeof i === 'object' ? (i as Record<string, string>).title ?? '' : '');

function secOf(s: PlanSection): MapSection {
  const form = typeof s.copy.form === 'string' ? s.copy.form : undefined;
  const kind: SecKind = s.kind === 'contact' ? (form ? 'form' : 'text') : SITE_SEC[s.kind];
  const items = Array.isArray(s.copy.items) ? s.copy.items : [], cta = typeof s.copy.cta === 'string' ? s.copy.cta : '';
  return {
    id: s.id, kind, label: [s.heading && s.heading.length <= 20 ? s.heading : cap(s.id.replace(/-/g, ' ')), s.id],
    ...(items.length && (kind === 'cards' || kind === 'shop' || kind === 'list') ? { n: items.length } : {}),
    ...(kind === 'nums' ? { nums: items.map(word) } : {}),
    tip: [[s.heading, cta].filter(Boolean).join(' · ') || s.intent || s.id, `${s.kind} · ${s.motion.join(', ') || 'still'}`],
    uses: form ? [form] : [],
    ...(s.samples.length ? { flag: SAMPLE } : {}),
  };
}

const recordOf = (f: SiteForm, col: number): MapRecord => ({
  id: f.key, col, name: f.title, table: f.key, n: f.fields.length, unit: f.fields.length === 1 ? 'field' : 'fields', ...(f.sendTo ? { tip: `Sends to ${f.sendTo}` } : {}),
  rows: f.fields.map((x): RecordRow => ['', x.label, x.required ? 'required' : 'optional']),
  cols: f.fields.map((x): RecordCol => [x.key, x.type === 'select' ? `select · ${x.options?.length ?? 0}` : x.type]),
});

/** A site's look as the map's pages wear it: its light palette, its two typefaces (catalog keys, `dm-sans` → `Dm Sans`). */
export function lookFromSite(l: SiteLook): MapLook | undefined {
  const p = l.palette.light, face = (k: string) => k.split('-').map(cap).join(' ');
  return paletteLook({ ...p, on: p.accentInk }, face(l.type.heading), face(l.type.body));
}

/** `plan` null: the brief's pages as names only (the sections come with the plan). */
export function mapFromSite(b: SiteBrief, plan: SitePlan | null = null, look?: MapLook): MapData {
  const pages = (plan?.pages ?? b.pages.map((p) => ({ ...p, sections: [] as PlanSection[] }))).map((p) => ({ key: p.key, title: p.title, path: p.path, sub: b.pages.find((o) => o.key === p.key)?.purpose ?? '', sections: p.sections as PlanSection[] }));
  const home = Math.max(0, pages.findIndex((p) => p.path === '/'));
  let idx = 0;
  const nodes = pages.map((p, i): MapNode => {
    const secs = p.sections.map(secOf), areas = areasOf(secs);
    return { id: p.key, ...(i === home ? { depth: 0 as const } : { depth: 1 as const, idx: idx++ }), name: p.title, icon: pageIcon(p.key, p.title), route: p.path, ...(p.sub ? { sub: p.sub } : {}), ...(areas ? { areas } : {}), secs };
  });
  const edges = nodes.filter((n) => n.depth === 1).map((n, i): MapEdge => ({ id: `t${i + 1}`, a: nodes[home].id, b: n.id }));
  return {
    name: b.site.name, cols: 1, lanes: [], keeps: ['What it collects', 'forms'], layout: 'tree', nodes,
    records: (plan?.forms ?? b.contact.forms).map(recordOf), edges, verbs: [], ...(look ? { look } : {}),
  };
}
