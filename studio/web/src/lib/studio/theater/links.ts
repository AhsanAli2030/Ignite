/**
 * What a piece of the canvas is joined to, and what there is to know about it, read from the world (./world.ts) and the Spec: the pointer on a piece
 * lights it with what it is joined to (a state its moves, a move its two states, a table its links, the tables at their other ends and the workflow
 * about it, a page its area and the demo people who see it; of the interview's film, a part its lane and the people who work in it, a person the parts
 * they work in, a lane its part), and a press opens its facts in words (components/studio/theater/inspect.tsx). A piece is named by its `data-key` (a
 * table always `table:<id>`, the sign-in tables too).
 */
import { machineOf, manifestRole, workflowKey } from 'studio-shared';
import { columnWords, shownColumns } from '@/components/studio/spec/erd-model';
import type { SpecState } from '@/lib/studio/spec-state';
import { toneOf, type RoleBook } from './roles';
import type { World, WorldEdge, WorldNode } from './world';

/** A node's `data-key`. */
export const pieceKey = (n: WorldNode) => (n.type === 'table' ? `table:${n.data.table.id}` : n.type === 'region' ? `region:${n.data.region}` : 'key' in n.data ? n.data.key : n.id);
/** Two names of one role (`GROOMER`, `@groomer`, `groomer`). */
const sameRole = (a: string, b: string) => manifestRole(a.replace(/^@/, '')) === manifestRole(b.replace(/^@/, ''));
/** The workflows of the Spec that are state machines, by their key, with their record. */
const machines = (spec: SpecState) => spec.wfOrder.flatMap((k) => { const w = spec.workflows[k], m = w ? machineOf(w) : null; return w && m ? [{ key: workflowKey(w), m }] : []; });

/** The pieces `key` is joined to (not itself), as keys. */
export function linksOf(w: World, spec: SpecState, key: string): string[] {
  const keyOf = new Map(w.nodes.map((n) => [n.id, pieceKey(n)]));
  const out = new Set<string>();
  const ends = (e: WorldEdge) => [keyOf.get(e.source), keyOf.get(e.target)];
  const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  switch (kind) {
    case 'state': for (const e of w.edges) if (e.type === 'move' && (e.source === `s:${rest}` || e.target === `s:${rest}`)) out.add(e.data.key); break;
    case 'move': case 'rel': for (const e of w.edges) if (e.data.key === key) ends(e).forEach((k) => k && out.add(k)); break;
    case 'table': {
      for (const e of w.edges) if (e.type === 'relation' && (e.source === `t:${rest}` || e.target === `t:${rest}`)) { out.add(e.data.key); ends(e).forEach((k) => k && out.add(k)); }
      for (const x of machines(spec)) if (x.m.subject === rest) out.add(`flow:${x.key}`);
      break;
    }
    case 'flow': for (const x of machines(spec)) if (x.key === rest) out.add(`table:${x.m.subject}`); break;
    case 'demo': out.add(`table:${rest}`); break;
    case 'page': {
      const p = w.nodes.find((n) => n.type === 'page' && n.data.key === key);
      if (p?.type !== 'page') break;
      out.add(`area:${p.data.page.surface}`);
      for (const n of w.nodes) if (n.type === 'person' && p.data.roles.some((r) => sameRole(r, n.data.roleName))) out.add(n.data.key);
      break;
    }
    case 'area': for (const n of w.nodes) if (n.type === 'page' && `area:${n.data.page.surface}` === key) out.add(n.data.key); break;
    case 'person': {
      const p = w.nodes.find((n) => n.type === 'person' && n.data.key === key);
      if (p?.type !== 'person') break;
      for (const n of w.nodes) if ((n.type === 'area' && n.data.role && sameRole(n.data.role, p.data.roleName)) || (n.type === 'page' && n.data.roles.some((r) => sameRole(r, p.data.roleName)))) out.add(n.data.key);
      break;
    }
    // the interview's film: a part its lane and the cards of the people who work in it; a person the parts they work in; a lane its part
    case 'module': {
      const m = w.nodes.find((n) => n.type === 'module' && n.data.key === key);
      if (m?.type !== 'module') break;
      for (const n of w.nodes) {
        if (n.type === 'lane' && n.data.key === `lane:${m.data.module.key}`) out.add(n.data.key);
        else if (n.type === 'role' && m.data.module.roles.some((r) => sameRole(r, n.data.role.key))) out.add(n.data.key);
      }
      break;
    }
    case 'role': for (const n of w.nodes) if (n.type === 'module' && n.data.module.roles.some((r) => sameRole(r, rest))) out.add(n.data.key); break;
    case 'lane': for (const n of w.nodes) if (n.type === 'module' && n.data.key === `module:${rest}`) out.add(n.data.key); break;
  }
  out.delete(key);
  return [...out];
}

/** A line of a piece's facts: what it is about, and its words (a role, or a piece the pointer on it lights). */
export type Fact = { label: string; items: { text: string; key?: string; role?: string }[]; /** said between the items (none: a list) */ join?: string };
export type Facts = { kind: string; title: string; sub?: string; facts: Fact[]; page?: string };

/** What a move sets off, in words, where it is worth saying (every move changes its record). */
const EFFECT: Record<string, string> = { notify: 'Sends a notice', create: 'Makes a new record' };
const many = <T,>(xs: T[], n: number, more: (k: number) => T) => (xs.length > n ? [...xs.slice(0, n - 1), more(xs.length - n + 1)] : xs);

/** What there is to know about the piece `key`, in words; null for a piece that has none of its own (a region, the look's board). */
export function factsOf(w: World, spec: SpecState, book: RoleBook, key: string): Facts | null {
  const role = (r: string) => ({ text: toneOf(book, r)?.label ?? r.replace(/^@/, ''), role: r });
  const node = w.nodes.find((n) => pieceKey(n) === key);
  const edge = node ? null : w.edges.find((e) => e.data.key === key);
  if (edge?.type === 'move') {
    const t = edge.data.t, at = (id: string) => w.nodes.find((n) => n.id === id);
    const from = at(edge.source), to = at(edge.target);
    const state = (n: WorldNode | undefined) => (n?.type === 'state' ? [{ text: n.data.label, key: n.data.key }] : []);
    const does = [...new Set(t.effects.map((e) => EFFECT[e]).filter(Boolean))].map((text) => ({ text }));
    return {
      kind: 'Move', title: t.label,
      facts: [
        { label: 'Who makes it', items: t.system ? [{ text: 'It happens by itself' }] : t.roles.length ? t.roles.map(role) : [{ text: 'Anyone signed in' }] },
        { label: 'Where it goes', items: [...state(from), ...state(to)], join: 'to' },
        ...(t.guarded || t.timeout ? [{ label: 'It checks', items: [...(t.guarded ? [{ text: 'A rule, before it moves' }] : []), ...(t.timeout ? [{ text: `Waits ${t.timeout}` }] : [])] }] : []),
        ...(does.length ? [{ label: 'It does', items: does }] : []),
      ],
    };
  }
  if (!node) return null;
  switch (node.type) {
    case 'state': {
      const moves = (end: 'source' | 'target') => w.edges.flatMap((e) => (e.type === 'move' && e[end] === node.id ? [{ text: e.data.t.label, key: e.data.key }] : []));
      return {
        kind: node.data.initial ? 'Where it starts' : node.data.final ? 'Where it ends' : 'A step',
        title: node.data.label,
        facts: [{ label: 'Moves in', items: moves('target') }, { label: 'Moves out', items: moves('source') }].filter((f) => f.items.length),
      };
    }
    case 'table': {
      const t = node.data.table, fields = shownColumns(t, 'words').map((c) => ({ text: columnWords(c.name) }));
      const tableOf = (id: string) => { const n = w.nodes.find((x) => x.id === id); return n?.type === 'table' ? [{ text: n.data.table.label, key: pieceKey(n) }] : []; };
      const rels = w.edges.filter((e) => e.type === 'relation');
      const to = rels.filter((e) => e.source === node.id).flatMap((e) => tableOf(e.target)), from = rels.filter((e) => e.target === node.id).flatMap((e) => tableOf(e.source));
      const flows = machines(spec).filter((x) => x.m.subject === t.id).map((x) => ({ text: x.m.label, key: `flow:${x.key}` }));
      return {
        kind: node.data.base ? 'Every app has this' : t.kind === 'enum' ? 'Choices' : 'Table', title: t.label,
        facts: [
          { label: t.kind === 'enum' ? 'Its choices' : 'Its fields', items: many(fields, 8, (k) => ({ text: `and ${k} more` })) },
          { label: 'Points to', items: to }, { label: 'Pointed to by', items: from }, { label: 'Its workflow', items: flows },
        ].filter((f) => f.items.length),
      };
    }
    case 'page': {
      const p = node.data.page, parts = (p.map?.sections ?? []).map((s) => ({ text: s.title }));
      return {
        kind: 'Page', title: p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || p.id, sub: p.path || undefined, page: node.data.id,
        facts: [
          { label: 'Who sees it', items: node.data.roles.length ? node.data.roles.map(role) : node.data.who ? [{ text: node.data.who }] : [] },
          { label: 'Its parts', items: parts.length ? many(parts, 6, (k) => ({ text: `and ${k} more` })) : p.about ? [{ text: p.about }] : [] },
        ].filter((f) => f.items.length),
      };
    }
    case 'area': {
      const pages = w.nodes.flatMap((n) => (n.type === 'page' && n.data.page.surface === node.data.surface ? [{ text: n.data.page.title.replace(/\{[^}]*\}/g, '').trim() || n.data.id, key: n.data.key }] : []));
      return { kind: 'Area', title: node.data.title, sub: node.data.basePath || '/', facts: [{ label: 'Who', items: node.data.role ? [role(node.data.role)] : [{ text: node.data.access || 'Everyone' }] }, { label: 'Its pages', items: many(pages, 8, (k) => ({ text: `and ${k} more` })) }].filter((f) => f.items.length) };
    }
    case 'person': return { kind: 'Demo person', title: node.data.name, sub: node.data.email, facts: [{ label: 'Signs in as', items: [role(node.data.roleName)] }, ...(node.data.story ? [{ label: 'Their day', items: [{ text: node.data.story }] }] : [])] };
    case 'seedTable': return { kind: 'Demo rows', title: node.data.model.replace(/([a-z0-9])([A-Z])/g, '$1 $2'), facts: [{ label: 'Rows', items: [{ text: String(node.data.total) }] }, { label: 'Its table', items: [{ text: node.data.model, key: `table:${node.data.model}` }] }] };
    case 'machine': {
      const x = machines(spec).find((m) => `flow:${m.key}` === key);
      return { kind: 'Workflow', title: node.data.label, sub: node.data.summary, facts: [{ label: 'Who takes part', items: node.data.roles.map(role) }, ...(x ? [{ label: 'Its record', items: [{ text: x.m.subject, key: `table:${x.m.subject}` }] }] : [])].filter((f) => f.items.length) };
    }
    // the interview's film: a part of the app (what it keeps, who works in it, the workflows in its lane), a kind of person (how they get in, where they
    // start, what they can do). The app and a lane have no facts of their own: their words are on them
    case 'module': {
      const m = node.data.module, lane = w.nodes.find((n) => n.type === 'lane' && n.data.key === `lane:${m.key}`);
      const inLane = (n: WorldNode) => !!lane && n.position.x >= lane.position.x && n.position.x < lane.position.x + lane.width && n.position.y >= lane.position.y && n.position.y < lane.position.y + lane.height;
      const flows = w.nodes.flatMap((n) => (n.type === 'machine' && inLane(n) ? [{ text: n.data.label, key: n.data.key }] : []));
      return {
        kind: 'Part of the app', title: m.label,
        facts: [{ label: 'Keeps', items: m.things.map((text) => ({ text })) }, { label: 'Who', items: m.roles.map(role) }, { label: 'Workflows', items: flows }].filter((f) => f.items.length),
      };
    }
    case 'role': {
      const r = node.data.role;
      return {
        kind: 'Who uses it', title: r.label,
        facts: [
          { label: 'Gets in', items: r.getsWords ? [{ text: r.getsWords }] : [] }, { label: 'Starts on', items: r.landsOnTitle ? [{ text: r.landsOnTitle }] : [] },
          { label: 'Can', items: r.does.map((text) => ({ text })) },
        ].filter((f) => f.items.length),
      };
    }
    default: return null;
  }
}

/** Each workflow's moves (their key, words and roles) and each state's roles (of the moves in and out of it): what a role pressed on a card shows. */
export function roleIndex(w: World) {
  const moves: Record<string, { key: string; label: string; roles: string[] }[]> = {};
  const states: Record<string, string[]> = {};
  const keyOf = new Map(w.nodes.map((n) => [n.id, pieceKey(n)]));
  for (const e of w.edges) {
    if (e.type !== 'move') continue;
    (moves[e.data.machine] ??= []).push({ key: e.data.key, label: e.data.t.label, roles: e.data.t.roles });
    for (const id of [e.source, e.target]) { const k = keyOf.get(id); if (k) states[k] = [...new Set([...(states[k] ?? []), ...e.data.t.roles])]; }
  }
  return { moves, states };
}
