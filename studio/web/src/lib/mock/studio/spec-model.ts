/**
 * What the Plan stage of an app writes, per project: Harbour Clinics has its own (harbour.ts, as the approved screens
 * draw it); any other app's is read off its Brief (records → entities, lifecycles → state machines, screens → pages).
 */
import type { Brief, BriefField, DesignTokens, RawEntity, RawField, RawWorkflow, ScreensPlan, Sketch, SpecModel } from 'studio-shared';
import { HARBOUR_DIRECTION, HARBOUR_LOOK, HARBOUR_SCREENS, HARBOUR_SEED, HARBOUR_SKETCH, harbourModel } from './harbour';
import { SAMPLES } from './samples';

export type PlanSeed = { counts: Record<string, number>; rows: number; users: number; demo: { email: string; password: string; role: string; firstName: string; lastName: string }[]; sample: Record<string, Record<string, unknown>[]> };
export type Plan = {
  model: SpecModel;
  screens: ScreensPlan;
  look: DesignTokens;
  direction: { summary: string; fromPerson: boolean; facets: { key: string; text: string }[] };
  seed: PlanSeed;
  /** Each page's sections, by page id, as the Build draws them. */
  sketches: Record<string, Sketch[]>;
};

const pascal = (s: string) => s.replace(/(^|[^A-Za-z0-9]+)(.)/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');
const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const SHORT: Partial<Record<BriefField['type'], string>> = { text: 'string', longText: 'text', number: 'int', money: 'money', date: 'date', datetime: 'datetime', boolean: 'boolean', email: 'string', phone: 'string', url: 'string', image: 'string' };

function fieldOf(f: BriefField, recordLabel: (key: string) => string): RawField {
  if (f.type === 'relation') return { relation: recordLabel(f.relation?.to ?? ''), onDelete: 'Restrict', optional: !f.required };
  if (f.type === 'enum') return { values: (f.options ?? []).map(snake), optional: !f.required };
  return `${SHORT[f.type] ?? 'string'}${f.required ? '' : '?'}`;
}

function modelOf(b: Brief): SpecModel {
  const name = (key: string) => pascal(b.records.find((r) => r.key === key)?.label ?? key);
  return {
    roles: b.roles.map((r) => ({ name: snake(r.key), label: r.label, staff: r.staff, description: r.description })),
    entities: b.records.map((r): RawEntity => ({ model: name(r.key), label: [r.fields[0]?.key ?? 'id'], fields: Object.fromEntries(r.fields.map((f) => [f.key, fieldOf(f, name)])) })),
    workflows: b.lifecycles.map((l): RawWorkflow => ({
      kind: 'stateMachine', name: `${l.record}Flow`, label: b.records.find((r) => r.key === l.record)?.label, subject: name(l.record), initial: l.states[0]?.key,
      states: l.states.map((s) => s.key), final: l.states.filter((s) => s.final).map((s) => s.key),
      transitions: l.moves.map((m) => ({ action: m.key, label: m.label, from: m.from.length === 1 ? m.from[0] : m.from, to: m.to, roles: m.roles.map(snake).join('|') || 'ADMIN' })),
    })),
  };
}

const KIND = { dashboard: 'dashboard', list: 'list', record: 'record', board: 'list', calendar: 'list', form: 'form', public: 'content' } as const;
const SECTIONS: Record<Brief['screens'][number]['kind'], (title: string) => Sketch[]> = {
  dashboard: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'kpis', n: 3 }, { k: 'list', n: 5 }],
  list: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'table', n: 4 }],
  record: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'facts', n: 4 }],
  board: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'board', n: 4 }],
  calendar: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'calendar' }],
  form: (t) => [{ k: 'nav' }, { k: 'hero', t }, { k: 'form', n: 4 }],
  public: (t) => [{ k: 'hero', t }, { k: 'form', n: 3 }],
};

/**
 * The pages as a real plan writes them: each page sits in an area, and the area says who it is for (`surfaces[area].access`, the
 * roles it names, or `public`); a page sets `roles` only to narrow its area's. Here an area is one set of roles, so a page's
 * lane on the map is read from its area, as a real plan's is.
 */
function screensOf(b: Brief): { screens: ScreensPlan; sketches: Record<string, Sketch[]> } {
  const sketches: Record<string, Sketch[]> = {};
  const surfaces: ScreensPlan['surfaces'] = {};
  const pages = b.screens.map((s) => {
    const id = kebab(s.key), area = s.roles.map(kebab).join('-') || 'site';
    sketches[id] = SECTIONS[s.kind](s.title);
    surfaces[area] ??= { layout: 'console', access: s.roles.map(snake).join('|') || 'public', basePath: '/', home: id };
    // a dashboard counts and lists what the app is mostly about: its first record
    const entity = s.kind === 'dashboard' && b.records[0] ? pascal(b.records[0].label) : undefined;
    return { id, surface: area, path: `/${id}`, title: s.title, kind: KIND[s.kind], about: s.purpose, ...(entity ? { entity } : {}) };
  });
  const home = pages[0]?.id ?? 'home';
  return {
    sketches,
    screens: {
      pages,
      surfaces,
      navbar: { links: [] }, menus: {},
      auth: { signInPage: home, landing: Object.fromEntries(b.roles.flatMap((r) => (r.landsOn ? [[snake(r.key), kebab(r.landsOn)]] : []))) },
    },
  };
}

/** The plan the Plan stage writes for this project (a fresh object each call: callers may change it). */
export function planOf(slug: string, b: Brief, version: 1 | 2 = 1): Plan {
  if (slug === 'harbour') {
    return structuredClone({ model: harbourModel(version), screens: HARBOUR_SCREENS, look: HARBOUR_LOOK, direction: HARBOUR_DIRECTION, seed: HARBOUR_SEED, sketches: HARBOUR_SKETCH });
  }
  const { screens, sketches } = screensOf(b);
  const model = modelOf(b);
  const own = SAMPLES[slug], counts = own?.counts ?? Object.fromEntries(model.entities.map((e) => [e.model, 12]));
  const demo = b.demo.personas.map((p) => ({ email: `${p.name.toLowerCase().replace(/[^a-z]+/g, '.')}@${b.app.slug}.dev`, password: `${b.app.slug}123`, role: snake(p.role), firstName: p.name.split(' ')[0], lastName: p.name.split(' ').slice(1).join(' ') }));
  const p = b.design.palette;
  return {
    model, screens, sketches, seed: { counts, rows: Object.values(counts).reduce((a, b) => a + b, 0), users: demo.length, demo, sample: own?.sample ?? {} },
    look: {
      colors: { background: p.canvas || '#FAFAF9', foreground: p.ink || '#18181B', primary: p.accent || '#3F51B5', 'primary-foreground': '#FFFFFF', card: '#FFFFFF', muted: '#F0EFEC', 'muted-foreground': '#6B655C', border: '#E4E2DD' },
      fonts: { heading: b.design.typeface.heading.toLowerCase() || 'geist', body: b.design.typeface.body.toLowerCase() || 'inter', headingFamily: b.design.typeface.heading || 'Geist', bodyFamily: b.design.typeface.body || 'Inter' },
      corners: b.design.corners, density: b.design.density,
    },
    direction: { summary: b.design.direction || 'Calm and focused', fromPerson: b.design.fromPerson, facets: [{ key: 'mood', text: b.design.direction || 'Calm and focused' }] },
  };
}
