/**
 * What an app must actually do, written down before anyone designs it (specs/<slug>/behaviours.json), the tests made from
 * that, and how far a brief needs any of it. The numbers are fixed here and checked by a program; the agents that build the
 * app can't touch them, and the agent that writes the tests sees action names, never the logic.
 */
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Brief } from 'studio-shared';
import { AcceptanceFileSchema } from '../../../tools/modctl/src/app/schema.ts';
import { def, doneTool, reply, zodWhy, type Agent, type AnyTool } from './agent.ts';
import { effort } from './models.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const prompt = (name: string) => readFileSync(path.join(HERE, '..', 'prompt', name), 'utf8').replace(/^<!--.*?-->\n/, '');

const ON_DEMAND = /\b(ride[- ]?hail\w*|ride[- ]?shar\w*|taxi|cab|chauffeur|rides? (app|booking|service)|book(ing)? a (ride|taxi|cab)|drivers? accept|courier|on[- ]?demand|dispatch|delivery drivers?|deliver(y|ies) (app|service))\b/i;

/** The kind of business a brief is, when there's a pack of what such a business needs. */
export function domainOf(brief: Brief): 'on-demand' | null {
  const words = [brief.app.oneLiner, brief.app.name, brief.context.industry, brief.context.goals, ...brief.records.map((r) => r.label), ...brief.roles.map((r) => r.label)].join(' ');
  return ON_DEMAND.test(words) ? 'on-demand' : null;
}

export type Tier = 'simple' | 'complex';

/** How much proof a build gets. Decided by a rule, so the same brief is always treated the same. */
export function tierOf(brief: Brief): Tier {
  if (domainOf(brief)) return 'complex';
  const money = brief.records.some((r) => r.fields.some((f) => f.type === 'money'));
  const sums = brief.rules.some((r) => r.kind === 'computation');
  return money && sums && brief.roles.length >= 2 ? 'complex' : 'simple';
}

export function domainNotes(domain: ReturnType<typeof domainOf>): string {
  return domain ? `<domain_notes>\n${prompt(`domains/${domain}.md`)}\n</domain_notes>` : '';
}

/* ---------- arithmetic, so a worked example can be checked by something that isn't a model ---------- */

/** Evaluates plain arithmetic over named numbers: + - * / and max, min, round, ceil, floor. */
export function evaluate(formula: string, vars: Record<string, number>): number {
  const tokens = formula.match(/\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/(),]/g) ?? [];
  if (tokens.join('') !== formula.replace(/\s+/g, '')) throw new Error(`"${formula}" isn't plain arithmetic`);
  let i = 0;
  const fns: Record<string, (...a: number[]) => number> = { max: Math.max, min: Math.min, round: (x) => Math.floor(x + 0.5), ceil: Math.ceil, floor: Math.floor };
  const atom = (): number => {
    const t = tokens[i++];
    if (t === undefined) throw new Error('the formula ends too soon');
    if (t === '-') return -atom();
    if (t === '(') {
      const v = sum();
      if (tokens[i++] !== ')') throw new Error('a bracket is left open');
      return v;
    }
    if (/^\d/.test(t)) return Number(t);
    if (tokens[i] === '(') {
      i++;
      const args = [sum()];
      while (tokens[i] === ',') {
        i++;
        args.push(sum());
      }
      if (tokens[i++] !== ')') throw new Error('a bracket is left open');
      const f = fns[t];
      if (!f) throw new Error(`"${t}" isn't a function here (max, min, round, ceil, floor)`);
      return f(...args);
    }
    if (!(t in vars)) throw new Error(`"${t}" has no value in this example`);
    return vars[t];
  };
  const product = (): number => {
    let v = atom();
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const out = sum();
  if (i !== tokens.length) throw new Error(`"${formula}" has something left over`);
  return out;
}

/* ---------- the plan ---------- */

export const BehavioursSchema = z.strictObject({
  rules: z.array(z.strictObject({ id: z.string().regex(/^R\d+$/), text: z.string().min(1), kind: z.enum(['validation', 'permission', 'computation', 'automation']), mechanism: z.enum(['capability', 'workflow', 'unsupported']), why: z.string().optional() })).min(1),
  calculations: z.array(z.strictObject({ id: z.string().regex(/^K\d+$/), name: z.string().min(1), formula: z.string().min(1), examples: z.array(z.strictObject({ given: z.record(z.string(), z.number()), expect: z.number() })).min(2) })),
  journeys: z.array(z.strictObject({ id: z.string().regex(/^J\d+$/), role: z.string().min(1), title: z.string().min(1), steps: z.array(z.string().min(1)).min(1), cases: z.array(z.string()) })).min(1),
  cases: z.array(z.strictObject({ id: z.string().regex(/^C\d+$/), title: z.string().min(1), rules: z.array(z.string()).min(1), kind: z.enum(['happy', 'refusal', 'edge']), expect: z.string().min(1) })).min(1),
});
export type Behaviours = z.infer<typeof BehavioursSchema>;

export function behaviourProblems(b: Behaviours): string[] {
  const out: string[] = [];
  const caseIds = new Set(b.cases.map((c) => c.id));
  const ruleIds = new Set(b.rules.map((r) => r.id));
  for (const k of b.calculations) {
    for (const [i, ex] of k.examples.entries()) {
      try {
        const got = evaluate(k.formula, ex.given);
        if (Math.abs(got - ex.expect) > 0.0001) out.push(`${k.id} example ${i + 1}: the formula gives ${got}, not ${ex.expect}`);
      } catch (err) {
        out.push(`${k.id} example ${i + 1}: ${(err as Error).message}`);
      }
    }
  }
  for (const c of b.cases) for (const r of c.rules) if (!ruleIds.has(r)) out.push(`${c.id} names a rule that doesn't exist: ${r}`);
  for (const j of b.journeys) for (const c of j.cases) if (!caseIds.has(c)) out.push(`${j.id} names a case that doesn't exist: ${c}`);
  const buildable = b.rules.filter((r) => r.mechanism !== 'unsupported');
  for (const r of buildable) if (!b.cases.some((c) => c.rules.includes(r.id))) out.push(`${r.id} has no case that proves it`);
  for (const r of b.rules) if (r.mechanism === 'unsupported' && !r.why) out.push(`${r.id} is unsupported: say why`);
  return out;
}

/**
 * The plan as models tend to write it, read as it was meant: a worked example's inputs and result under their other
 * names (input / output …), a journey's title under goal or name, a list written as one text, and keys the plan has
 * no place for left out. Every rejection makes the planner write the whole plan out again (minutes), so only what
 * can't be understood is refused. What is checked after this is unchanged.
 */
export function tidyExamples(raw: Record<string, unknown>): Record<string, unknown> {
  const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
  const first = (o: Record<string, unknown>, keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined);
  const number = (v: unknown) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.replace(/[,£$€]/g, ''))) ? Number(v.replace(/[,£$€]/g, '')) : v);
  const list = (v: unknown) => (typeof v === 'string' ? v.split(/\n|;/).map((x) => x.replace(/^\s*[-*\d.)]+\s*/, '').trim()).filter(Boolean) : v);
  const only = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  const each = (v: unknown, f: (o: Record<string, unknown>) => Record<string, unknown>) => (Array.isArray(v) ? v.map((x) => (obj(x) ? f(obj(x)!) : x)) : v);
  return {
    rules: each(raw.rules, (r) => only({ ...r, text: first(r, ['text', 'rule', 'description', 'statement']), kind: first(r, ['kind', 'type']) }, ['id', 'text', 'kind', 'mechanism', 'why'])),
    calculations: each(raw.calculations, (k) =>
      only(
        {
          ...k,
          name: first(k, ['name', 'title', 'label']),
          formula: first(k, ['formula', 'expression']),
          examples: each(k.examples, (e) => {
            const given = obj(first(e, ['given', 'input', 'inputs', 'values', 'vars', 'variables']));
            return { given: given ? Object.fromEntries(Object.entries(given).map(([n, v]) => [n, number(v)])) : given, expect: number(first(e, ['expect', 'expected', 'output', 'result', 'answer', 'total'])) };
          }),
        },
        ['id', 'name', 'formula', 'examples'],
      )),
    journeys: each(raw.journeys, (j) => only({ ...j, title: first(j, ['title', 'goal', 'name', 'summary']), steps: list(j.steps), cases: list(j.cases) ?? [] }, ['id', 'role', 'title', 'steps', 'cases'])),
    cases: each(raw.cases, (c) => only({ ...c, title: first(c, ['title', 'name', 'summary']), expect: first(c, ['expect', 'expected', 'outcome', 'result']), rules: list(c.rules), kind: first(c, ['kind', 'type']) }, ['id', 'title', 'rules', 'kind', 'expect'])),
  };
}

export function plannerAgent(model: string, onPlan: (b: Behaviours) => void, onDone: () => void, onDraft?: Agent['onDraft']): Agent {
  const tools: AnyTool[] = [
    def(tool(
      'put_behaviours',
      'Set the whole list: { rules, calculations, journeys, cases }. Returns what to fix, or ok.',
      { behaviours: z.record(z.string(), z.unknown()) },
      async ({ behaviours }) => {
        const r = BehavioursSchema.safeParse(tidyExamples(behaviours));
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}. Fix it and put it again.`, true);
        const problems = behaviourProblems(r.data);
        if (problems.length) return reply(`Not yet:\n${problems.map((x) => `- ${x}`).join('\n')}\nFix these and put it again.`, true);
        onPlan(r.data);
        return reply({ ok: true, rules: r.data.rules.length, cases: r.data.cases.length });
      },
    )),
    doneTool(onDone),
  ];
  return { name: 'behaviour planner', model, effort: effort('GENERATE'), maxTurns: 12, system: prompt('spec-behaviours.md'), tools, onDraft };
}

const CaseSchema = AcceptanceFileSchema.shape.cases.element;
export type AcceptanceCase = z.infer<typeof CaseSchema>;

/** Only cases the plan holds: the binder can't add a test of its own or change what one is about. */
export function binderAgent(model: string, known: Behaviours, onCase: (c: AcceptanceCase) => void, onDone: () => void): Agent {
  const ids = new Set(known.cases.map((c) => c.id));
  const tools: AnyTool[] = [
    def(tool(
      'put_case',
      'Add or replace one acceptance case: { id, title, rules, actors, steps }. The id and rules are the plan\'s. Returns what to fix, or ok.',
      { testCase: z.record(z.string(), z.unknown()) },
      async ({ testCase }) => {
        const r = CaseSchema.safeParse(testCase);
        if (!r.success) return reply(`Rejected: ${zodWhy(r.error)}. Fix it and put it again.`, true);
        if (!ids.has(r.data.id)) return reply(`${r.data.id} isn't one of the plan's cases (${[...ids].join(', ')}).`, true);
        onCase(r.data);
        return reply({ ok: true });
      },
    )),
    doneTool(onDone),
  ];
  return { name: 'test binder', model, maxTurns: 30, system: prompt('spec-binder.md'), tools };
}

/**
 * A few real, passing cases of another app, as the shape of a good one. Without an administrator in this app, the
 * example has none either: no shared admin actor, and none of the cases that use one.
 */
export function binderExample(root: string, withAdmin = true): string {
  try {
    const file = JSON.parse(readFileSync(path.join(root, 'specs/ridehail/acceptance.json'), 'utf8')) as { actors?: unknown; cases: { id: string }[] };
    const cases = file.cases.filter((c) => ['D3', 'D9', 'F1', 'S2'].includes(c.id));
    if (withAdmin) return JSON.stringify({ actors: file.actors, cases });
    return JSON.stringify({ cases: cases.filter((c) => !/"admin"/.test(JSON.stringify(c))) });
  } catch {
    return '';
  }
}

/** A few rows of each table the demo starts with, so a test can name real ones. */
export function demoDataSummary(catalog: Record<string, unknown>): string {
  const out: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(catalog)) {
    if (k === '$schema' || !Array.isArray(v)) continue;
    out[k] = (v as Record<string, unknown>[]).slice(0, 4).map((row) => Object.fromEntries(Object.entries(row).filter(([, x]) => (typeof x === 'number' || (typeof x === 'string' && String(x).length < 60 && !String(x).startsWith('now')))).slice(0, 8)));
  }
  return JSON.stringify(out);
}

/** What the binder may know about the app: what can be pressed, what can be read, how a search runs. Never what a move does. */
export interface BinderFacts {
  actions: string;
  roles: string[];
  fields: string;
  dispatch?: unknown;
  example?: string;
  demo?: string;
}

export function binderTask(b: Behaviours, f: BinderFacts): string {
  const block = (tag: string, body: string | undefined) => (body ? `<${tag}>\n${body}\n</${tag}>\n\n` : '');
  return `${block('demo_data', f.demo)}${block('cases', JSON.stringify(b.cases))}${block('calculations', JSON.stringify(b.calculations))}${block('app_actions', f.actions)}${block('fields', f.fields)}${block('dispatch_settings', f.dispatch ? JSON.stringify(f.dispatch) : undefined)}<roles>${f.roles.join(', ')}</roles>${f.example ? `\n\n<example_of_good_cases note="another app's: copy the shape, never the names">\n${f.example}\n</example_of_good_cases>` : ''}\n\nBind each case now, then call done.`;
}
