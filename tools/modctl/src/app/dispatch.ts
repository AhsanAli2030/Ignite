/**
 * The `dispatch` capability, on the compiler's side: checks that its mapping names real things, describes the reads it
 * adds (so a view's references to their rows are checked like any other), and frees the "what I'm on now" links when a
 * request ends, so a spec can't forget one and leave someone stuck.
 */
import type { Diagnostics } from './diagnostics';
import { suggest } from './diagnostics';
import type { AppModel, EntityModel, FieldModel, FieldType, ReadModel } from './model';
import type { EntitySpec, Step } from './schema';

/** A read's rows as a pretend entity: nothing is stored, but a view can reference them exactly as it references a table. */
function rowsEntity(name: string, fields: { name: string; type: FieldType; values?: string[] }[], roles: string[], label: string[]): EntityModel {
  const fm: FieldModel[] = fields.map((f) => ({ ...f, optional: true, unique: false, system: false }));
  return {
    name,
    delegate: '',
    plural: name,
    path: '',
    expose: 'none',
    audit: false,
    auditLog: false,
    version: false,
    fields: fm,
    field: new Map(fm.map((f) => [f.name, f])),
    inverses: [],
    label,
    system: new Set(),
    unique: [],
    indexes: [],
    fulltext: [],
    rows: new Map(),
    api: { list: roles, detail: [], create: [], update: [], delete: [] },
    ui: { list: [], form: [], search: [], public: [], filters: {} },
    detailInclude: {},
    invariants: [],
    acyclic: [],
    hooks: { afterWrite: [], afterDelete: [], onCreate: [], onUpdate: [], onDelete: [], onChange: {} },
    scopes: new Map(),
    spec: {} as EntitySpec,
    where: name,
  };
}

export function applyDispatch(model: AppModel, d: Diagnostics): void {
  const c = model.dispatch;
  if (!c) return;
  const W = `${c.where}#`;
  const need = (name: string, where: string): EntityModel | undefined => {
    const e = model.entity.get(name);
    if (!e) d.error(`${W}/${where}`, `unknown entity "${name}"${suggest(name, model.entity.keys())}`);
    return e;
  };
  const field = (e: EntityModel | undefined, name: string | undefined, where: string, types?: FieldType[]) => {
    if (!e || !name) return;
    const f = e.field.get(name);
    if (!f) d.error(`${W}/${where}`, `${e.name} has no field "${name}"${suggest(name, e.field.keys())}`);
    else if (types && !types.includes(f.type)) d.error(`${W}/${where}`, `${e.name}.${name} must be ${types.join(' or ')} (it is ${f.type})`);
  };
  const relation = (e: EntityModel | undefined, name: string | undefined, target: string, where: string) => {
    if (!e || !name) return;
    field(e, name, where, ['relation']);
    const f = e.field.get(name);
    if (f?.type === 'relation' && f.target !== target) d.error(`${W}/${where}`, `${e.name}.${name} must link to ${target} (it links to ${f.target})`);
  };
  const R = need(c.request.entity, 'request/entity');
  const P = need(c.provider.entity, 'provider/entity');
  const O = need(c.offer.entity, 'offer/entity');
  const T = need(c.tier.entity, 'tier/entity');
  if (!R || !P || !O || !T) return;
  const ints: FieldType[] = ['int'];
  const times: FieldType[] = ['datetime'];
  field(R, c.request.pickup[0], 'request/pickup/0', ints);
  field(R, c.request.pickup[1], 'request/pickup/1', ints);
  field(R, c.request.dropoff[0], 'request/dropoff/0', ints);
  field(R, c.request.dropoff[1], 'request/dropoff/1', ints);
  field(R, c.request.since, 'request/since', times);
  relation(R, c.request.provider, P.name, 'request/provider');
  relation(R, c.request.tier, T.name, 'request/tier');
  field(P, c.provider.position.lat, 'provider/position/lat', ints);
  field(P, c.provider.position.lng, 'provider/position/lng', ints);
  field(P, c.provider.position.seenAt, 'provider/position/seenAt', times);
  field(P, c.provider.position.heading, 'provider/position/heading', ints);
  relation(P, c.provider.slot, R.name, 'provider/slot');
  relation(P, c.provider.tier, T.name, 'provider/tier');
  field(P, c.provider.simulated, 'provider/simulated', ['boolean']);
  relation(O, c.offer.request, R.name, 'offer/request');
  relation(O, c.offer.provider, P.name, 'offer/provider');
  field(O, c.offer.expiresAt, 'offer/expiresAt', times);
  for (const [to, from] of Object.entries(c.offer.copy ?? {})) {
    field(O, to, `offer/copy/${to}`);
    field(R, from, `offer/copy/${to}`);
  }
  if (!O.unique.some((u) => u.length === 2 && u.includes(c.offer.request) && u.includes(c.offer.provider))) {
    d.error(`${W}/offer`, `${O.name} needs "unique": [["${c.offer.request}", "${c.offer.provider}"]], so a provider is never offered the same request twice`);
  }
  for (const k of ['base', 'perKm', 'perMin', 'minimum'] as const) field(T, c.tier[k], `tier/${k}`, ['money']);
  field(T, c.tier.active, 'tier/active', ['boolean']);
  const requester = c.request.requester ? need(c.request.requester.entity, 'request/requester/entity') : undefined;
  if (c.request.requester) relation(requester, c.request.requester.slot, R.name, 'request/requester/slot');

  const flow = model.workflows.find((w) => w.subject === R.name);
  const offerFlow = model.workflows.find((w) => w.subject === O.name);
  const providerFlow = model.workflows.find((w) => w.subject === P.name);
  if (!flow) return d.error(`${W}/request/entity`, `${R.name} needs a state machine`);
  if (!offerFlow) return d.error(`${W}/offer/entity`, `${O.name} needs a state machine`);
  if (!providerFlow) return d.error(`${W}/provider/entity`, `${P.name} needs a state machine: its states say who is available`);
  if (!flow.states.includes(c.request.searching)) d.error(`${W}/request/searching`, `"${c.request.searching}" is not a ${R.name} state${suggest(c.request.searching, flow.states)}`);
  for (const s of c.request.onboard ?? []) if (!flow.states.includes(s)) d.error(`${W}/request/onboard`, `"${s}" is not a ${R.name} state${suggest(s, flow.states)}`);
  for (const s of c.provider.states) if (!providerFlow.states.includes(s)) d.error(`${W}/provider/states`, `"${s}" is not a ${P.name} state${suggest(s, providerFlow.states)}`);
  if (!offerFlow.states.includes(c.offer.pending)) d.error(`${W}/offer/pending`, `"${c.offer.pending}" is not an ${O.name} state${suggest(c.offer.pending, offerFlow.states)}`);
  const system = (w: typeof flow, action: string, where: string) => {
    const t = w.transition.get(action);
    if (!t) d.error(`${W}/${where}`, `${w.name} has no transition "${action}"${suggest(action, w.transition.keys())}`);
    else if (!t.system) d.error(`${W}/${where}`, `${w.name}.${action} runs automatically, so its roles must include "system"`);
  };
  system(flow, c.request.noneFound, 'request/noneFound');
  system(offerFlow, c.offer.expire, 'offer/expire');
  if (c.simulate) {
    system(offerFlow, c.simulate.accept, 'simulate/accept');
    for (const k of ['arrive', 'start', 'complete'] as const) system(flow, c.simulate[k], `simulate/${k}`);
  }

  // who is carrying a request lets go of it when it ends; so does whoever asked for it
  const free = (entity: string, slot: string): Step => ({ update: entity, where: { [slot]: '$row.id' }, set: { [slot]: null } });
  for (const t of flow.transitions) {
    const ended = flow.final.includes(t.to);
    if (ended || t.to === c.request.searching) t.effects.push(free(P.name, c.provider.slot));
    if (ended && c.request.requester) t.effects.push(free(c.request.requester.entity, c.request.requester.slot));
  }

  const scalars = T.fields.filter((f) => f.type !== 'relation').map((f) => ({ name: f.name, type: f.type, values: f.values }));
  const quote: ReadModel = {
    name: 'dispatch.quote',
    public: true,
    roles: [],
    input: { pickupLat: { type: 'int', required: true }, pickupLng: { type: 'int', required: true }, dropoffLat: { type: 'int', required: true }, dropoffLng: { type: 'int', required: true } },
    rows: rowsEntity('dispatch.quote', [...scalars, { name: 'fareCents', type: 'money' }, { name: 'distanceM', type: 'int' }, { name: 'durationS', type: 'int' }, { name: 'km', type: 'int' }, { name: 'minutes', type: 'int' }, { name: 'etaS', type: 'int' }, { name: 'etaMin', type: 'int' }], [], T.label),
    identifies: T.name,
  };
  const track: ReadModel = {
    name: 'dispatch.track',
    public: false,
    roles: R.api.detail,
    input: { request: { type: 'string', required: true } },
    rows: rowsEntity(
      'dispatch.track',
      [
        { name: 'kind', type: 'string' },
        { name: 'lat', type: 'int' },
        { name: 'lng', type: 'int' },
        { name: 'heading', type: 'int' },
        { name: 'ageS', type: 'int' },
        { name: 'etaS', type: 'int' },
        { name: 'etaMin', type: 'int' },
        { name: 'label', type: 'string' },
      ],
      R.api.detail,
      ['label'],
    ),
  };
  const riders = c.request.requester ? [...new Set([...(model.scopes ?? []).filter((x) => x.principal === c.request.requester!.entity).map((x) => x.role), ...model.registrations.filter((r) => r.principal === c.request.requester!.entity).map((r) => r.role)])] : [];
  const nearby: ReadModel = {
    name: 'dispatch.nearby',
    public: false,
    roles: riders,
    input: {},
    rows: rowsEntity('dispatch.nearby', [{ name: 'kind', type: 'string' }, { name: 'lat', type: 'int' }, { name: 'lng', type: 'int' }, { name: 'heading', type: 'int' }], riders, ['kind']),
  };
  model.reads.set(nearby.name, nearby);
  model.reads.set(quote.name, quote);
  model.reads.set(track.name, track);
}
