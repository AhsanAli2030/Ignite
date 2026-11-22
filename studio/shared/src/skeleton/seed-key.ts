/**
 * The demo data's key: what the demo rows were made from — the data model (entities, workflows, roles) and the Brief's
 * demo wishes (people, volume, names). Rows made for one key are loaded as they are only while the key is the same.
 */
import type { Brief } from '../brief';

/** JSON with every object's keys in order, so the same value always reads the same. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

const hash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(36)}-${text.length.toString(36)}`;
};

/**
 * The parts of a Brief its demo rows come from (who, what is kept and how it moves, the demo wishes): when these change,
 * the rows are made again. Cheap to compare anywhere (the API decides with it whether to prepare the Brief again).
 */
export function demoKey(b: Brief): string {
  const { seed: _seed, ...demo } = b.demo;
  return hash(stable({ roles: b.roles, access: b.access, records: b.records, lifecycles: b.lifecycles, actions: b.actions, chat: b.chat ?? null, skeleton: b.skeleton ?? null, demo, currency: b.app.currency, timezone: b.app.timezone }));
}

export function seedKey(model: { entities: unknown[]; workflows: unknown[]; roles: unknown[]; admin?: boolean }, demo: Pick<Brief['demo'], 'personas' | 'volume' | 'names'>): string {
  return hash(stable({ model, demo: { personas: demo.personas, volume: demo.volume, names: demo.names ?? {} } }));
}
