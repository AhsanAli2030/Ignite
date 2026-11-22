/**
 * The checks every app with a `dispatch` capability gets, whatever it calls things. Nobody writes these per app, so they
 * can't be bent to fit a build: they find the app's own request action, sign-ups and transitions from the spec and then
 * hold it to what dispatch promises. Each check works far from the others, so they can't offer each other's drivers.
 */
import type { AppModel, EntityModel, ProcedureModel, TransitionModel, WorkflowModel } from './model';
import type { Step } from './schema';
import type { TestCase, TestKit } from './test-runner';
import { ok, type Session } from './client';

function makesRequest(steps: readonly Step[], entity: string): boolean {
  return steps.some((s) => ('create' in s && s.create === entity) || ('if' in s && (makesRequest(s.then, entity) || makesRequest(s.else ?? [], entity))));
}

/** The transitions that take a provider from where they start to being able to get work. */
function pathToAvailable(flow: WorkflowModel, goal: string[], from = flow.initial): TransitionModel[] | undefined {
  const seen = new Set([from]);
  const queue: { state: string; path: TransitionModel[] }[] = [{ state: from, path: [] }];
  while (queue.length) {
    const { state, path } = queue.shift()!;
    if (goal.includes(state)) return path;
    for (const t of flow.transitions) {
      if (!t.http || !t.from.includes(state) || seen.has(t.to)) continue;
      seen.add(t.to);
      queue.push({ state: t.to, path: [...path, t] });
    }
  }
  return undefined;
}

interface Driver {
  session: Session;
  email: string;
  id: string;
}

/** Everything found once per run, in the app's own terms. */
function plan(model: AppModel) {
  const c = model.dispatch!;
  const request = model.procedures.find((p) => !p.subject && makesRequest(p.steps, c.request.entity)) as ProcedureModel | undefined;
  const providerSignUp = model.registrations.find((r) => r.principal === c.provider.entity);
  const requesterSignUp = model.registrations.find((r) => r.role === request?.roles[0]);
  const providerFlow = model.workflows.find((w) => w.subject === c.provider.entity)!;
  const offerFlow = model.workflows.find((w) => w.subject === c.offer.entity)!;
  const route = pathToAvailable(providerFlow, c.provider.states);
  const take = offerFlow.transitions.find((t) => t.from.includes(c.offer.pending) && t.http && t.effects.some((s) => 'transition' in s));
  if (!request || !providerSignUp || !requesterSignUp || !route || !take) return undefined;
  return { c, request, providerSignUp, requesterSignUp, route, take, provider: model.entity.get(c.provider.entity)!, offer: model.entity.get(c.offer.entity)!, requestEntity: model.entity.get(c.request.entity)! };
}

export function dispatchChecks(model: AppModel): TestCase[] {
  const p = model.dispatch ? plan(model) : undefined;
  if (!p) return [];
  const app = `/${model.name}`;
  const E = (e: EntityModel) => `${app}/${e.path}`;
  const area = (n: number) => ({ lat: 40 + n * 0.6, lng: -3 });
  let tier: { id: string } | undefined;

  const firstTier = async (t: TestKit) => {
    if (tier) return tier;
    const rows = ok(await t.admin.get(`${app}/${model.entity.get(p.c.tier.entity)!.path}?limit=100`), 'tiers').data as (Record<string, unknown> & { id: string })[];
    tier = p.c.tier.active ? rows.find((r) => r[p.c.tier.active!]) : rows[0];
    t.assert(tier, `${p.c.tier.entity} has no rows on sale, so nothing can be priced`);
    return tier;
  };

  const sample = async (t: TestKit, input: Record<string, { type: string; entity?: string; required?: boolean; values?: string[] }>, tierId?: string) => {
    const out: Record<string, unknown> = {};
    for (const [k, i] of Object.entries(input)) {
      if (i.required === false) continue;
      if (i.type === 'ref') {
        if (i.entity === p.c.tier.entity) out[k] = tierId ?? (await firstTier(t)).id;
        else out[k] = ok(await t.admin.get(`${app}/${model.entity.get(i.entity!)!.path}?limit=1`), `a ${i.entity}`).data[0]?.id;
      } else if (i.type === 'int' || i.type === 'money') out[k] = 1;
      else if (i.type === 'enum') out[k] = i.values?.[0];
      else if (i.type === 'string' || i.type === 'text') out[k] = 'Test';
    }
    return out;
  };

  /** A provider signed up, approved, available and placed. */
  const provider = async (t: TestKit, at: { lat: number; lng: number }): Promise<Driver> => {
    const made = await t.register({}, p.providerSignUp === model.registration ? undefined : p.providerSignUp.name);
    const me = ok(await made.session.get(ownRow), 'own profile') as { id: string };
    await bringToWork(t, made.session, me.id, p.route, at);
    return { session: made.session, email: made.email, id: me.id };
  };

  const ownRow = `${app}/me/${p.provider.path.replace(/s$/, '')}`;

  /** The provider's own procedures that set a field this move requires, when no earlier move would have. */
  const readiness = (tr: TransitionModel): ProcedureModel[] => {
    const tests = ((tr.pre as { where?: { test?: Record<string, unknown> }[] }).where ?? []).flatMap((w) => Object.entries(w.test ?? {}));
    const wanted = tests.filter(([k, v]) => /^\$row\.\w+$/.test(k) && (v as { isNull?: boolean })?.isNull === false).map(([k]) => k.slice('$row.'.length));
    const stamped = (steps: readonly Step[]) => steps.flatMap((s) => ('set' in s ? Object.keys(s.set as object) : []));
    const already = new Set(p.route.slice(0, p.route.indexOf(tr)).flatMap((x) => stamped(x.effects)));
    return wanted
      .filter((f) => !already.has(f))
      .map((f) => model.procedures.find((x) => x.subject === p.c.provider.entity && x.roles.includes(p.providerSignUp.role) && stamped(x.steps).includes(f)))
      .filter((x): x is ProcedureModel => !!x);
  };

  /** Makes the moves that bring a provider to work, by whoever may make each, and puts them on the map. */
  const bringToWork = async (t: TestKit, session: Session, id: string, route: TransitionModel[], at: { lat: number; lng: number }, tierId?: string) => {
    for (const tr of route) {
      // what a move insists is already there: filled in the app's own way, by the procedure that sets it
      for (const proc of readiness(tr)) ok(await session.post(`${E(p.provider)}/${id}/actions/${proc.kebab}`, await sample(t, proc.input as never, tierId)), proc.name);
      const who = tr.roles.includes(p.providerSignUp.role) ? session : t.admin;
      // the fields a move asks to have filled in: they go in with it, each by its type
      const fields = Object.fromEntries(tr.requireFields.map((f) => [f, ['int', 'money'].includes(p.provider.field.get(f)?.type ?? '') ? 1 : 'Test']));
      ok(await who.post(`${E(p.provider)}/${id}/transition/${tr.action}`, { note: 'test', input: await sample(t, tr.input as never, tierId), fields }), `${tr.action}`);
    }
    ok(await session.post(`${app}/dispatch/position`, { ...at, heading: 0 }), 'position');
  };

  const requesterFor = (t: TestKit) => t.register({}, p.requesterSignUp === model.registration ? undefined : p.requesterSignUp.name);

  const ask = async (t: TestKit, session: Session, at: { lat: number; lng: number }, tierId?: string): Promise<string> => {
    const body = await sample(t, p.request.input as never, tierId);
    const named = (x: unknown) => String(x).replace('$input.', '');
    const q = walkQuote(p.request.steps);
    if (q) {
      body[named(q.pickupLat)] = Math.round(at.lat * 1e6);
      body[named(q.pickupLng)] = Math.round(at.lng * 1e6);
      body[named(q.dropoffLat)] = Math.round((at.lat + 0.02) * 1e6);
      body[named(q.dropoffLng)] = Math.round(at.lng * 1e6);
    }
    const r = ok(await session.post(`${app}/actions/${p.request.kebab}`, body), 'request') as Record<string, unknown>;
    const id = (r.id ?? Object.values(r).find((x) => typeof x === 'string')) as string;
    t.assert(id, `${p.request.name} didn't say which request it made (add "id" to its returns)`);
    return id;
  };

  const offersOf = async (d: Driver) => ok(await d.session.get(`${E(p.offer)}?state=${p.c.offer.pending}&limit=10`), 'offers').data as { id: string }[];

  return [
    {
      id: 'DP1',
      name: 'dispatch: the nearest free provider is offered first, and one far away is not',
      run: async (t) => {
        const at = area(1);
        const near = await provider(t, { lat: at.lat + 0.001, lng: at.lng });
        const far = await provider(t, { lat: at.lat + 0.03, lng: at.lng });
        await ask(t, (await requesterFor(t)).session, at);
        await t.timers();
        t.eq((await offersOf(near)).length, 1, 'offers to the nearest provider');
        if (p.c.match?.batch === undefined || p.c.match.batch === 1) t.eq((await offersOf(far)).length, 0, 'offers to the further provider');
      },
    },
    {
      id: 'DP2',
      name: 'dispatch: an offer runs out, and taking it then is refused',
      run: async (t) => {
        const at = area(2);
        const a = await provider(t, at);
        await ask(t, (await requesterFor(t)).session, at);
        await t.timers();
        const [o] = await offersOf(a);
        t.assert(o, 'no offer was made');
        await t.r.moveClock('+5m');
        ok(await a.session.post(`${app}/dispatch/position`, { ...at, heading: 0 }), 'position');
        const res = await a.session.post(`${E(p.offer)}/${o.id}/transition/${p.take.action}`, {});
        t.assert(res.status >= 400 && res.status < 500, `taking a run-out offer answered ${res.status}`);
      },
    },
    {
      id: 'DP3',
      name: 'dispatch: a provider cannot take an offer made to someone else',
      run: async (t) => {
        const at = area(3);
        const a = await provider(t, at);
        const other = await provider(t, { lat: at.lat + 5, lng: at.lng });
        await ask(t, (await requesterFor(t)).session, at);
        await t.timers();
        const [o] = await offersOf(a);
        t.assert(o, 'no offer was made');
        const res = await other.session.post(`${E(p.offer)}/${o.id}/transition/${p.take.action}`, {});
        t.assert(res.status === 403 || res.status === 404, `someone else took the offer: ${res.status}`);
      },
    },
    {
      id: 'DP4',
      name: 'dispatch: pressing accept twice at once takes the request once',
      run: async (t) => {
        const at = area(4);
        const a = await provider(t, at);
        await ask(t, (await requesterFor(t)).session, at);
        await t.timers();
        const [o] = await offersOf(a);
        t.assert(o, 'no offer was made');
        const results = await Promise.all([1, 2].map(() => a.session.post(`${E(p.offer)}/${o.id}/transition/${p.take.action}`, {})));
        t.eq(results.filter((r) => r.status >= 200 && r.status < 300).length, 1, `accepts that succeeded (statuses ${results.map((r) => r.status).join(', ')})`);
        t.assert(results.every((r) => r.status < 500), 'one of the accepts crashed');
      },
    },
    {
      id: 'DP5',
      name: 'dispatch: only the people on a request can see where the provider is',
      run: async (t) => {
        const at = area(5);
        const a = await provider(t, at);
        const asker = await requesterFor(t);
        const id = await ask(t, asker.session, at);
        await t.timers();
        const [o] = await offersOf(a);
        t.assert(o, 'no offer was made');
        ok(await a.session.post(`${E(p.offer)}/${o.id}/transition/${p.take.action}`, {}), 'accept');
        const stranger = await requesterFor(t);
        ok(await asker.session.get(`${app}/reads/dispatch.track?request=${id}`), 'the requester reads the track');
        const res = await stranger.session.get(`${app}/reads/dispatch.track?request=${id}`);
        t.assert(res.status === 403 || res.status === 404, `a stranger read the track: ${res.status}`);
      },
    },
    {
      id: 'DP7',
      name: 'dispatch: a provider deciding on one offer is not asked about another',
      run: async (t) => {
        const at = area(7);
        const a = await provider(t, at);
        await ask(t, (await requesterFor(t)).session, at);
        await ask(t, (await requesterFor(t)).session, at);
        await t.timers();
        t.eq((await offersOf(a)).length, 1, 'offers open at once');
      },
    },
    {
      id: 'DP8',
      name: 'dispatch: the demo account of a provider can really take a job',
      run: async (t) => {
        const demo = (model.seed.users?.users ?? []).find((u) => u.role === p.providerSignUp.role);
        if (!demo) return;
        const at = area(8);
        const session = await t.session(demo.email);
        const me = ok(await session.get(ownRow), 'own profile') as Record<string, string> & { id: string; state: string };
        const route = pathToAvailable(model.workflows.find((w) => w.subject === p.c.provider.entity)!, p.c.provider.states, me.state);
        t.assert(route, `the demo ${p.c.provider.entity} starts as ${me.state}, and from there they can never get to work`);
        const tierId = p.c.provider.tier ? (me[`${p.c.provider.tier}Id`] ?? undefined) : undefined;
        await bringToWork(t, session, me.id, route!, at, tierId);
        await ask(t, (await requesterFor(t)).session, at, tierId);
        await t.timers();
        const [o] = (await session.get(`${E(p.offer)}?state=${p.c.offer.pending}&limit=10`)).body.data as { id: string }[];
        t.assert(o, `the demo ${p.c.provider.entity} was never offered the job`);
        const res = await session.post(`${E(p.offer)}/${o.id}/transition/${p.take.action}`, {});
        t.assert(res.status < 300, `the demo ${p.c.provider.entity} can't take a job: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
      },
    },
    {
      id: 'DP6',
      name: 'dispatch: a request nobody takes ends by itself',
      run: async (t) => {
        const at = area(6);
        const asker = await requesterFor(t);
        const id = await ask(t, asker.session, at);
        await t.r.moveClock('+1h');
        await t.timers();
        const row = ok(await asker.session.get(`${E(p.requestEntity)}/${id}`), 'read request') as { state: string };
        t.assert(row.state !== p.c.request.searching, `the request is still "${row.state}" an hour later`);
      },
    },
  ];
}

function walkQuote(steps: readonly Step[]): { pickupLat: unknown; pickupLng: unknown; dropoffLat: unknown; dropoffLng: unknown } | undefined {
  for (const s of steps) if ('dispatch' in s) return s.dispatch.quote;
  return undefined;
}
