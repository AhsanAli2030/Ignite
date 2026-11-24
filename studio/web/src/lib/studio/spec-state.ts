/**
 * The Spec page's state: a Spec job's events folded into one picture (the sign-in tables, the brief's
 * ghosts, every entity and workflow the agents committed, the four lanes, the demo data, the checker),
 * or the same picture read from the spec on disk when no run is streaming.
 */
import { baseTables, mentionsAdmin, workflowKey, type DesignTokens, type ErdDoc, type LaneKey, type LaneState, type RawEntity, type RawRole, type RawWorkflow, type ScreensPlan, type StoredJobEvent } from 'studio-shared';
import type { SpecModelView } from './api';

export type Lane = { state: LaneState; text?: string };
export type SpecIssue = { level: 'error' | 'warning'; where: string; message: string };
export type DemoUser = { email: string; password: string; role: string; firstName: string; lastName: string };

export type SpecState = {
  base: ErdDoc;
  roles: RawRole[];
  /** The brief's skeleton: drawn as ghosts until an agent commits the real thing. */
  plan: { entities: RawEntity[]; machines: RawWorkflow[] };
  entities: Record<string, RawEntity>;
  /** Model names in the order they were first committed (the manifest's order). */
  order: string[];
  workflows: Record<string, RawWorkflow>;
  wfOrder: string[];
  lanes: Record<LaneKey, Lane>;
  /** The look the look agent set (or the spec on disk has), and the direction it was drawn from. */
  look: { design: DesignTokens; direction: string; art?: { idea: string; language: string } } | null;
  /** "Try another look": the look the spec had before, shown until the new one is set. */
  previousLook: DesignTokens | null;
  /** The direction the look is drawn from, facet by facet (the person's own words first). */
  direction: { summary: string; fromPerson: boolean; facets: { key: string; text: string }[]; source?: { kind: 'reused' | 'new'; text: string } } | null;
  /** Every page and the way around them, as the screens agent planned them. */
  screens: ScreensPlan | null;
  /** Chat and the written pages (a spec on disk): with entities and workflows they decide which built-in tables show. */
  chat?: boolean;
  ui?: unknown;
  seed: { counts: Record<string, number>; rows: number; users: number; demo: DemoUser[]; skipped: Record<string, string>; final: boolean } | null;
  issues: SpecIssue[];
  check: { ok: boolean; errors: number; warnings: number; round: number } | null;
  /** What changed last, and when (ms), so the viewers can pulse it. */
  touched: Record<string, number>;
  usage: { turns: number; costUsd: number; pending?: number } | null;
  done: { ok: boolean; summary: string } | null;
  error: string | null;
  /** True while events are still arriving. */
  live: boolean;
  /** the data model was settled once (its lane done): the built-in tables join the diagram and stay */
  schemaSettled: boolean;
  /** A change or a new look: the run started from the plan as it was (`spec.snapshot`), so every part is the plan's from its first event. */
  snapshot?: boolean;
  /** Agents of their own beside the lanes (the site map's mappers), in the order they appeared. */
  agents: { id: string; label: string; model: string; state: LaneState; text?: string }[];
};

const LANES: LaneKey[] = ['schema', 'workflows', 'screens', 'look', 'seed', 'check'];

export function emptySpec(): SpecState {
  return {
    base: baseTables(),
    roles: [],
    plan: { entities: [], machines: [] },
    entities: {},
    order: [],
    workflows: {},
    wfOrder: [],
    lanes: Object.fromEntries(LANES.map((l) => [l, { state: 'waiting' as LaneState }])) as Record<LaneKey, Lane>,
    look: null,
    previousLook: null,
    direction: null,
    screens: null,
    seed: null,
    issues: [],
    check: null,
    touched: {},
    usage: null,
    done: null,
    error: null,
    live: false,
    schemaSettled: false,
    agents: [],
  };
}

/** The spec on disk, as a finished picture. */
export function fromModel(m: NonNullable<SpecModelView>): SpecState {
  const s = emptySpec();
  s.base = baseTables(m.roles.map((r) => r.name), mentionsAdmin(m.entities, m.workflows));
  s.chat = m.chat;
  s.ui = m.ui;
  s.roles = m.roles;
  for (const e of m.entities) { s.entities[e.model] = e; s.order.push(e.model); }
  for (const w of m.workflows) { const k = workflowKey(w); s.workflows[k] = w; s.wfOrder.push(k); }
  s.seed = { counts: m.seed.counts, rows: m.seed.rows, users: m.seed.users, demo: m.seed.demo, skipped: {}, final: true };
  for (const l of LANES) s.lanes[l] = { state: 'done' };
  s.schemaSettled = true;
  s.lanes.schema.text = `${m.entities.length} tables`;
  s.lanes.workflows.text = `${m.workflows.length} workflows`;
  s.lanes.seed.text = `${m.seed.rows} rows · ${m.seed.users} people`;
  s.lanes.check.text = 'Clean';
  // a spec from before the look moved here has none: the build chooses it
  s.look = m.look ? { design: m.look, direction: m.lookDirection ?? '' } : null;
  s.direction = m.direction ?? null;
  s.screens = m.screens ?? null;
  s.lanes.screens = m.screens
    ? { state: 'done', text: `${m.screens.pages.length} pages · ${Object.keys(m.screens.surfaces).length} areas` }
    : { state: 'waiting', text: 'Planned when it builds' };
  s.lanes.look = m.look
    ? { state: 'done', text: [m.look.fonts.headingFamily ?? m.look.fonts.heading, m.look.fonts.bodyFamily ?? m.look.fonts.body].filter(Boolean).join(' & ') || 'Set' }
    : { state: 'waiting', text: 'Chosen when it builds' };
  return s;
}

/** Folds a job's events (in seq order) into the picture. */
export function foldSpec(events: StoredJobEvent[]): SpecState {
  const s = emptySpec();
  s.live = true;
  let sealed = false; // a spec.check closes a round: the next issue starts a fresh list
  for (const e of events) {
    const at = Date.parse(e.at) || 0;
    switch (e.type) {
      case 'spec.base': s.base = e.erd; break;
      case 'spec.plan':
        s.plan = { entities: e.entities, machines: e.machines };
        s.roles = e.roles;
        break;
      case 'spec.snapshot':
        // a change or a new look starts from a data model that is already settled
        s.schemaSettled = true;
        s.snapshot = true;
        s.roles = e.roles;
        if (e.look) s.previousLook = e.look;
        if (e.look && !s.look) s.look = { design: e.look, direction: e.direction ?? '' };
        if (e.screens) s.screens = e.screens;
        for (const x of e.entities) { s.entities[x.model] = x; if (!s.order.includes(x.model)) s.order.push(x.model); }
        for (const w of e.workflows) { const k = workflowKey(w); s.workflows[k] = w; if (!s.wfOrder.includes(k)) s.wfOrder.push(k); }
        break;
      case 'spec.roles': s.roles = e.roles; break;
      case 'spec.entity':
        if (e.op === 'put' && e.entity) {
          s.entities[e.model] = e.entity;
          if (!s.order.includes(e.model)) s.order.push(e.model);
        } else if (e.op === 'remove') {
          delete s.entities[e.model];
          s.order = s.order.filter((x) => x !== e.model);
        }
        s.touched[`entity:${e.model}`] = at;
        break;
      case 'spec.workflow':
        if (e.op === 'put' && e.workflow) {
          s.workflows[e.key] = e.workflow;
          if (!s.wfOrder.includes(e.key)) s.wfOrder.push(e.key);
        } else if (e.op === 'remove') {
          delete s.workflows[e.key];
          s.wfOrder = s.wfOrder.filter((x) => x !== e.key);
        }
        s.touched[`workflow:${e.key}`] = at;
        break;
      case 'spec.look':
        s.look = { design: e.design, direction: e.direction, art: e.art };
        s.previousLook = null;
        s.touched.look = Date.parse(e.at) || 0;
        break;
      case 'spec.seed': s.seed = { counts: e.counts, rows: e.rows, users: e.users, demo: e.demo, skipped: e.skipped, final: e.final }; break;
      case 'spec.issue':
        if (sealed) { s.issues = []; sealed = false; }
        s.issues.push({ level: e.level, where: e.where, message: e.message });
        break;
      case 'spec.check':
        s.check = { ok: e.ok, errors: e.errors, warnings: e.warnings, round: e.round };
        if (!e.errors && !e.warnings) s.issues = [];
        sealed = true;
        break;
      case 'spec.screens':
        s.screens = e.plan;
        s.touched.screens = at;
        break;
      case 'spec.direction': s.direction = { summary: e.summary, fromPerson: e.fromPerson, facets: e.facets, source: e.source }; break;
      case 'lane':
        s.lanes[e.lane] = { state: e.state, text: e.text };
        if (e.lane === 'schema' && e.state === 'done') s.schemaSettled = true;
        break;
      case 'build.agent': {
        const a = { id: e.id, label: e.label, model: e.model, state: e.state, text: e.text };
        const i = s.agents.findIndex((x) => x.id === e.id);
        if (i < 0) s.agents.push(a);
        else s.agents[i] = a;
        break;
      }
      case 'usage': s.usage = { turns: e.turns, costUsd: e.costUsd, pending: e.pending }; break;
      case 'error': s.error = e.message; break;
      case 'done':
        s.done = { ok: e.ok, summary: e.summary };
        s.live = false;
        break;
    }
  }
  return s;
}

/** The model an issue points at (`<app>.manifest.json#/backend/entities/3/…` → the 4th entity). */
export function issueModel(s: SpecState, where: string): string | null {
  const m = /#\/backend\/entities\/(\d+)/.exec(where);
  return m ? s.order[Number(m[1])] ?? null : null;
}

/** The workflow an issue points at (`workflows/orderFlow.workflow.json#…` → orderFlow). */
export function issueWorkflow(where: string): string | null {
  const m = /^workflows\/(.+?)\.(?:workflow\.)?json/.exec(where);
  return m ? m[1] : null;
}
