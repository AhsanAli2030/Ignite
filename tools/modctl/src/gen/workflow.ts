/**
 * Workflow defs — the second, optional input to the generator: a state
 * machine per subject entity, authored as JSON at
 * `template/modules/<name>.workflow.json` (one file per module, holding one
 * or more workflows). See
 * docs/superpowers/specs/2026-07-30-workflow-codegen-design.md.
 *
 * Deliberately JSON (not a `.def.ts`): machine-writable by other tools, and
 * the shape carries no code — only states, transitions, roles, and the
 * natural-language guard/effect annotations the scaffold emitter turns into
 * typed `[owned]` stubs.
 *
 * Mirrors `./def.ts`'s structure: a zod strictObject meta-schema for the
 * authored shape, then cross-field checks zod can't express (graph
 * reachability, subject-vs-def coherence), throwing on the first hard error
 * with the offending path in the message. `validateWorkflows` additionally
 * RETURNS a list of warnings (dead-end states, unknown roles) — ridden back
 * on `generate()`'s existing `warned` channel rather than failing the run.
 *
 * `loadWorkflows` is the only filesystem touch; everything else is pure.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { EntityDef, ModuleDef, NormalizedField } from './def';
import { normalizeField } from './fields';

// ---------------------------------------------------------------------------
// Shared type contract — the emitters (prisma/api/web/scaffold) consume the
// normalized `Workflow` shape; the `*Def` shapes mirror the authored JSON.
// ---------------------------------------------------------------------------

/**
 * Zero-expression rule keys — the deterministic half of a transition's
 * behaviour (spec: 2026-08-04 declarative-rules). Every key takes model,
 * field and state NAMES plus literals; nothing else. No paths, no operators,
 * no field-to-field comparisons: a rule needing any of those stays English
 * and keeps its `[owned]` guard. A new key is promoted only on its third
 * repeat across the catalog.
 *
 * Compiled by `emit/api.ts`'s `emitWorkflowRules` into a `[gen]`
 * `workflows/<wf>.rules.ts`, and dispatched around the English seams:
 *   preRules -> guards -> state write + history -> postRules -> effects
 */
export interface RangeRule {
  field: string;
  min?: number;
  max?: number;
  message?: string;
}

export interface RelatedStateRule {
  /** A relation field on the subject; its target must live in this def. */
  relation: string;
  /** Legal states of the related row — its workflow `state`, or its
   *  authored `status` enum when it has no workflow. */
  in: string[];
  message?: string;
}

export interface PreRules {
  /** `true` for the derived message, or the message to throw. */
  requireNote?: string | true;
  /** Subject fields that must be non-null, non-undefined and non-empty. */
  requireFields?: string[];
  range?: RangeRule[];
  relatedState?: RelatedStateRule[];
}

/**
 * Bulk-settle related rows after the transition commits.
 *
 * When the target entity is itself a workflow subject, `action` is REQUIRED
 * and the matching history rows are written too — `validateCascade` proves
 * the `(from -> to, action)` triple is a legal transition of that other
 * machine. That is the point of the key: settling another workflow's rows
 * without recording why is exactly the audit hole the workflow exists to
 * close, and here it is unrepresentable rather than merely discouraged.
 */
export interface CascadeRule {
  entity: string;
  from: string[];
  to: string;
  /** Required when `entity` is a workflow subject; forbidden otherwise. */
  action?: string;
  /** Column to write when `entity` has NO workflow. Defaults to `status`. */
  field?: string;
  /** The target's relation field pointing back at the subject. Derived when
   *  the target has exactly one; required when it has several. */
  via?: string;
  /** History-row note. `{note}` and `{subject}` are the only placeholders. */
  note?: string;
}

export interface PostRules {
  /** `datetime` fields on the subject to set to now. */
  stamp?: string[];
  cascade?: CascadeRule[];
}

export interface WorkflowTransitionDef {
  action: string;
  /** Source state(s) — a single state or several sharing one action/target. */
  from: string | string[];
  to: string;
  /** `'|'`-joined role names, exactly the def DSL's `Access` convention
   *  (`'ADMIN|USER'`). `'public'` is rejected — a transition needs an actor
   *  for the history row's `actorId`. */
  roles: string;
  /** Deterministic preconditions — compiled, not implemented by hand. */
  pre?: PreRules;
  /** Deterministic postconditions — compiled, not implemented by hand. */
  post?: PostRules;
  /** Natural-language guard contract — becomes a typed `[owned]` stub that
   *  vetoes the transition by throwing; runs inside the apply $transaction.
   *  Only for what `pre` cannot express; the two compose, `pre` first. */
  guard?: string;
  /** Natural-language effect contract — a typed `[owned]` stub run after the
   *  state update + history insert, still inside the $transaction. Only for
   *  what `post` cannot express; the two compose, `post` first. */
  effect?: string;
}

export interface WorkflowDefJson {
  /** camelCase identifier — drives every generated name (`leaveApproval` ->
   *  `leave-approval.*` files, `LeaveApprovalTransition` model, ...). */
  name: string;
  /** A model of the SAME module's def, `expose !== 'none'` — gains the
   *  generated `state` column. */
  subject: string;
  initial: string;
  states: string[];
  /** Terminal states — dead-end-warning exemption + diagram styling only;
   *  nothing stops an author adding an outgoing transition later. */
  final?: string[];
  transitions: WorkflowTransitionDef[];
}

/** Per-role override of an entity's columns/form fields (spec:
 *  2026-07-31-role-views-design.md, Layer 2). First-declared variant whose
 *  roles intersect the signed-in user's wins; the def's `ui` is the fallback. */
export interface UiVariantDef {
  entity: string;
  /** `'|'`-joined role names, the workflow-roles convention. */
  roles: string;
  /** Data columns only — the state badge / workflow menu / actions column
   *  still auto-append. Naming `state` is an error (generator-owned). */
  list?: string[];
  /** Fields to SHOW; hidden fields submit their toForm defaults, so the
   *  write contract never changes. */
  form?: string[];
}

/** One block of a view variant (Layer 3). `stats`/`diagram` reference a
 *  workflow of this doc; `table` and `cards` reference an exposed entity of
 *  the def (`cards` renders the same rows as a card grid instead of a
 *  DataTable). */
export interface ViewBlockDef {
  /** `custom` is the hybrid seam: the generator scaffolds the slot and an
   *  [owned] component file; the component's body is bespoke (hand- or
   *  LLM-authored) and consumes the module's generated hooks/schemas. */
  type: 'stats' | 'table' | 'diagram' | 'cards' | 'custom' | 'kpi' | 'chart' | 'queue';
  workflow?: string;
  entity?: string;
  /** custom — PascalCase component name, owned at
   *  `web/src/modules/<name>/custom/<kebab>.tsx`. */
  component?: string;
  title?: string;
  /** table/cards/queue — field subset (same vocabulary as a ui variant's `list`). */
  fields?: string[];
  /** cards/queue — the field used as each item's heading (defaults to the
   *  entity's name/title/first-string field). */
  titleField?: string;
  /** table/cards/queue — a real `?state=` query param, not a client-side pass. */
  filter?: { state?: string[] };
  /** table/cards/queue — only rows the signed-in user created (entity must be audited). */
  scope?: 'own';
  /**
   * Width on the view's 12-column grid; defaults to 12 (full width). This is
   * the whole layout vocabulary — no nested rows, no explicit row breaks.
   * Blocks flow, and a row is however many spans fit in 12.
   */
  span?: number;
  /**
   * kpi/chart — which `/summary` number to show:
   *   `total`               the row count
   *   `by.<field>`          the whole tally (charts only — a chart needs a series)
   *   `by.<field>.<value>`  one bucket of it (kpi only — a tile needs one number)
   *   `sum.<field>` / `avg.<field>`   over a money or int column
   */
  metric?: string;
  /** kpi/chart — the `/summary` window. Defaults to `all`. */
  period?: 'today' | '7d' | '30d' | 'all';
  /** chart — which of the hand-rolled chart components renders the series. */
  kind?: 'donut' | 'bar' | 'column' | 'gauge' | 'progress' | 'split';
  /** queue — render each row's legal workflow transitions inline. Requires the
   *  entity to be a workflow subject; without one there is nothing to offer. */
  actions?: boolean;
}

export interface ViewVariantDef {
  roles: string;
  blocks: ViewBlockDef[];
}

/** A generated route (`/(app)/<module>/<route>`) whose content is the first
 *  variant matching the signed-in user's roles. */
export interface ViewDef {
  route: string;
  nav?: { label: string };
  variants: ViewVariantDef[];
}

/** Per-role row ownership (spec: 2026-08-03 roadmap, Phase B/C). Declares
 *  that a role only ever sees rows reachable from ITS OWN principal record —
 *  a marketplace vendor seeing only their products and orders. Enforced in
 *  the generated services on every surface: list, detail, create (the owner
 *  is stamped, never trusted from the payload), update, delete, and workflow
 *  transitions. Roles NOT named here are unaffected. */
export interface ScopeDef {
  /** The role this scoping applies to; must be declared in `roles`. */
  role: string;
  /** The entity that represents the caller — e.g. `Vendor`. */
  principal: string;
  /** The principal's relation field pointing at the chassis `User`, giving
   *  the FK the resolver matches the signed-in account against. */
  userField: string;
  /** Which entities are scoped, and the relation on each that leads to the
   *  principal (`Product.vendor` -> `vendorId`). */
  entities: { entity: string; via: string }[];
}

/**
 * The public storefront, described as a ROLE MAPPING rather than a block
 * vocabulary: catalog -> detail -> cart -> checkout is one canonical shape, so
 * a def says which of its entities PLAY those roles instead of composing an
 * arrangement that never varies.
 *
 * Nothing here is inferred. Getting `price` wrong would render a date where a
 * price belongs, so every name is checked against the entity AND its type.
 */
export interface StorefrontDef {
  product: {
    entity: string;
    title: string;
    slug: string;
    image?: string;
    category?: string;
    description?: string;
  };
  variant: { entity: string; price: string; stock?: string; label?: string };
  /** Where a placed order lands — the same nested-write path an admin uses. */
  checkout: { order: string; line: string; quantity: string; unitPrice: string };
}

/**
 * Declarative column labels — the web-side analogue of the rule keys.
 *
 * A field maps to either a STRUCTURED rule (compiled inline into the `[gen]`
 * columns file, no seam involved) or an ENGLISH string (scaffolded as an
 * `[owned]` seam, exactly as before). Same ladder as guards: names and
 * literals only; anything needing a cross-field expression stays English.
 *
 * Replaces the `<field>Label` seam-naming convention, whose failure mode was
 * silent — a misnamed seam simply never got a call site while doctor still
 * reported the module shippable. A rule here names a real field or validation
 * fails.
 */
export interface LabelBand {
  /** Upper bound, exclusive. The final band omits it and is the fallback. */
  lt?: number;
  /** `{value}` is the only placeholder. */
  text: string;
  tone: 'default' | 'secondary' | 'destructive' | 'outline';
}

export interface LabelRule {
  /** enum/state field: value -> Badge tone. `*` is the fallback. */
  tone?: Record<string, string>;
  /** enum/state field: value -> display text, overriding humanization. */
  text?: Record<string, string>;
  /** int/money field: ordered bands, first match wins. */
  bands?: LabelBand[];
  /** money field: symbol and decimal places. */
  money?: { currency?: string; precision?: number };
}

/** entity -> field -> rule (structured) or intent (English -> owned seam). */
export type LabelsDoc = Record<string, Record<string, LabelRule | string>>;

export interface WorkflowDoc {
  /** Roles this module introduces (`["VENDOR"]`) — added to the chassis
   *  `Role` enum by the install's roles pin, so `@Roles('VENDOR')` and the
   *  JSON's role references become real. */
  roles?: string[];
  scopes?: ScopeDef[];
  workflows?: WorkflowDefJson[];
  ui?: UiVariantDef[];
  views?: ViewDef[];
  storefront?: StorefrontDef;
  labels?: LabelsDoc;
}

/** A transition after normalization: `from` always an array, `roles` split. */
export interface WorkflowTransition {
  action: string;
  from: string[];
  to: string;
  roles: string[];
  pre?: PreRules;
  /** Same as the authored shape, except every cascade's `from` is an array. */
  post?: PostRules;
  guard?: string;
  effect?: string;
}

/**
 * The fields a transition's own dialog must collect — derived, never authored.
 *
 * `pre.requireFields` already says what the transition will reject you for; the
 * dialog that asks for those values and the rule that demands them are then one
 * source, and the dialog cannot drift into asking for the wrong thing. Without
 * this the only dialog was a note box, so every `requireFields` transition was
 * a dead end: the API 400'd and the UI offered no way to satisfy it.
 *
 * A relation is named by its RELATION field (`driver`), matching how
 * `renderRequireFields` compiles it and checks the FK — so the control is a
 * picker and the patch key is `driverId`.
 */
export function transitionFormFields(t: WorkflowTransition, subjectFields: NormalizedField[]): NormalizedField[] {
  const want = new Set(t.pre?.requireFields ?? []);
  return subjectFields.filter((nf) => want.has(nf.name));
}

/** The min/max a `pre.range` puts on one of those fields, if any. */
export function transitionFieldRange(t: WorkflowTransition, field: string): RangeRule | undefined {
  return (t.pre?.range ?? []).find((r) => r.field === field);
}

/**
 * `ui.form` entries the generator refuses to render, because the machine — not
 * the user — writes them.
 *
 * The source is a transition's `post.stamp`: the workflow sets that column, so
 * a control for it offers an edit the next transition silently overwrites
 * (delivery's `pickedUpAt` and todo's `completedAt` are both in `ui.form`
 * today, both stamped).
 *
 * A scope's owner FK is deliberately NOT here, though it is also stamped: it is
 * stamped only for the SCOPED role. Every other role creates rows for someone
 * else and must be able to pick — an ADMIN assigning a review has to choose the
 * reviewer. That is a per-role fieldset, which `ui.variants` already expresses.
 *
 * A field that is REQUIRED and undefaulted is never dropped: removing it would
 * make the form unsubmittable. That case gets a warning instead — the def has a
 * genuine conflict only its author can settle.
 */
export function machineWrittenFormFields(
  def: ModuleDef,
  workflows: Workflow[],
): { dropped: Map<string, Set<string>>; warnings: string[] } {
  const dropped = new Map<string, Set<string>>();
  const warnings: string[] = [];

  const consider = (model: string, field: string, why: string) => {
    const entity = def.entities.find((e) => e.model === model);
    const raw = entity?.fields[field];
    if (!entity || raw === undefined || !(entity.ui?.form ?? []).includes(field)) return;
    const nf = normalizeField(field, raw);
    if (!nf.optional && nf.default === undefined) {
      warnings.push(
        `${model}.${field} is in ui.form but ${why} — it is required and undefaulted, so it is ` +
          `left on the form rather than dropped (make it optional, give it a default, or take it out of ui.form)`,
      );
      return;
    }
    const set = dropped.get(model) ?? new Set<string>();
    set.add(field);
    dropped.set(model, set);
    warnings.push(`${model}.${field} dropped from the form — ${why}`);
  };

  for (const wf of workflows) {
    for (const t of wf.transitions) {
      for (const field of t.post?.stamp ?? []) {
        consider(wf.subject, field, `${wf.name}'s "${t.action}" stamps it`);
      }
    }
  }

  return { dropped, warnings };
}

/** The shape every emitter consumes (the `NormalizedField` analogue). */
export interface Workflow {
  name: string;
  subject: string;
  initial: string;
  states: string[];
  final: string[];
  transitions: WorkflowTransition[];
}

/** Normalized ui variant — `roles` split into an array. */
export interface UiVariant {
  entity: string;
  roles: string[];
  list?: string[];
  form?: string[];
}

export interface ViewVariant {
  roles: string[];
  blocks: ViewBlockDef[];
}

export interface View {
  route: string;
  nav?: { label: string };
  variants: ViewVariant[];
}

/** Normalized scope: the resolved principal + the entities it owns. */
export interface Scope {
  role: string;
  principal: string;
  /** FK column on the principal pointing at User (`userField` + 'Id'). */
  userFk: string;
  entities: { entity: string; via: string; fk: string }[];
}

/** The doc's presentation half, consumed by the web emitter only. */
export interface ModulePresentation {
  ui: UiVariant[];
  views: View[];
  /** The public storefront, when the doc declares one. Passed through
   *  unchanged — it is a mapping, not a shape needing normalization. */
  storefront?: StorefrontDef;
  /** Declarative column labels, entity -> field -> rule. Passed through
   *  unchanged for the same reason as `storefront`. */
  labels?: LabelsDoc;
}

// ---------------------------------------------------------------------------
// zod meta-schema — mirrors the authored shapes above.
// ---------------------------------------------------------------------------

const RangeRuleSchema = z
  .strictObject({
    field: z.string().min(1),
    min: z.number().optional(),
    max: z.number().optional(),
    message: z.string().min(1).optional(),
  })
  .refine((r) => r.min !== undefined || r.max !== undefined, {
    message: 'range needs at least one of min/max',
  });

const RelatedStateRuleSchema = z.strictObject({
  relation: z.string().min(1),
  in: z.array(z.string().min(1)).min(1),
  message: z.string().min(1).optional(),
});

const PreRulesSchema = z.strictObject({
  requireNote: z.union([z.literal(true), z.string().min(1)]).optional(),
  requireFields: z.array(z.string().min(1)).min(1).optional(),
  range: z.array(RangeRuleSchema).min(1).optional(),
  relatedState: z.array(RelatedStateRuleSchema).min(1).optional(),
});

const CascadeRuleSchema = z.strictObject({
  entity: z.string().min(1),
  // Always an array, unlike a transition's own `from`: one shape means no
  // normalization pass and no authored/normalized type split for one key.
  from: z.array(z.string().min(1)).min(1),
  to: z.string().min(1),
  action: z.string().min(1).optional(),
  field: z.string().min(1).optional(),
  via: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
});

const PostRulesSchema = z.strictObject({
  stamp: z.array(z.string().min(1)).min(1).optional(),
  cascade: z.array(CascadeRuleSchema).min(1).optional(),
});

const WorkflowTransitionSchema = z.strictObject({
  action: z.string().min(1),
  from: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  to: z.string().min(1),
  roles: z.string().min(1),
  pre: PreRulesSchema.optional(),
  post: PostRulesSchema.optional(),
  guard: z.string().min(1).optional(),
  effect: z.string().min(1).optional(),
});

const WorkflowDefSchema = z.strictObject({
  name: z.string().min(1),
  subject: z.string().min(1),
  initial: z.string().min(1),
  states: z.array(z.string().min(1)).min(1),
  final: z.array(z.string().min(1)).optional(),
  transitions: z.array(WorkflowTransitionSchema).min(1),
});

const UiVariantSchema = z.strictObject({
  entity: z.string().min(1),
  roles: z.string().min(1),
  list: z.array(z.string().min(1)).min(1).optional(),
  form: z.array(z.string().min(1)).min(1).optional(),
});

const ViewBlockSchema = z.strictObject({
  type: z.enum(['stats', 'table', 'diagram', 'cards', 'custom', 'kpi', 'chart', 'queue']),
  workflow: z.string().min(1).optional(),
  entity: z.string().min(1).optional(),
  component: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  fields: z.array(z.string().min(1)).min(1).optional(),
  titleField: z.string().min(1).optional(),
  filter: z.strictObject({ state: z.array(z.string().min(1)).min(1).optional() }).optional(),
  scope: z.literal('own').optional(),
  span: z.number().int().min(1).max(12).optional(),
  metric: z.string().min(1).optional(),
  period: z.enum(['today', '7d', '30d', 'all']).optional(),
  kind: z.enum(['donut', 'bar', 'column', 'gauge', 'progress', 'split']).optional(),
  actions: z.boolean().optional(),
});

const ViewVariantSchema = z.strictObject({
  roles: z.string().min(1),
  blocks: z.array(ViewBlockSchema).min(1),
});

const ViewSchema = z.strictObject({
  route: z.string().min(1),
  nav: z.strictObject({ label: z.string().min(1) }).optional(),
  variants: z.array(ViewVariantSchema).min(1),
});

const ScopeSchema = z.strictObject({
  role: z.string().min(1),
  principal: z.string().min(1),
  userField: z.string().min(1),
  entities: z
    .array(z.strictObject({ entity: z.string().min(1), via: z.string().min(1) }))
    .min(1),
});

const StorefrontSchema = z.strictObject({
  product: z.strictObject({
    entity: z.string().min(1),
    title: z.string().min(1),
    slug: z.string().min(1),
    image: z.string().min(1).optional(),
    category: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
  }),
  variant: z.strictObject({
    entity: z.string().min(1),
    price: z.string().min(1),
    stock: z.string().min(1).optional(),
    label: z.string().min(1).optional(),
  }),
  checkout: z.strictObject({
    order: z.string().min(1),
    line: z.string().min(1),
    quantity: z.string().min(1),
    unitPrice: z.string().min(1),
  }),
});

const TONE_SCHEMA = z.enum(['default', 'secondary', 'destructive', 'outline']);

const LabelBandSchema = z.strictObject({
  lt: z.number().optional(),
  text: z.string().min(1),
  tone: TONE_SCHEMA,
});

const LabelRuleSchema = z.union([
  z.string().min(1),
  z.strictObject({
    tone: z.record(z.string(), TONE_SCHEMA).optional(),
    text: z.record(z.string(), z.string().min(1)).optional(),
    bands: z.array(LabelBandSchema).min(1).optional(),
    money: z
      .strictObject({
        currency: z.string().min(1).optional(),
        precision: z.number().int().min(0).max(4).optional(),
      })
      .optional(),
  }),
]);

export const WorkflowDocSchema = z.strictObject({
  roles: z.array(z.string().min(1)).min(1).optional(),
  scopes: z.array(ScopeSchema).min(1).optional(),
  workflows: z.array(WorkflowDefSchema).min(1).optional(),
  ui: z.array(UiVariantSchema).min(1).optional(),
  views: z.array(ViewSchema).min(1).optional(),
  storefront: StorefrontSchema.optional(),
  labels: z.record(z.string(), z.record(z.string(), LabelRuleSchema)).optional(),
});

// ---------------------------------------------------------------------------
// loadWorkflows — reads the JSON next to the def; null when absent.
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/gen
const REPO = join(HERE, '..', '..', '..', '..');
const TEMPLATE_MODULES = join(REPO, 'template', 'modules');

/** `template/modules/<name>.workflow.json`, parsed but not yet validated —
 *  `null` when the module has no workflow file (the common case). Throws,
 *  naming the path, on unreadable/invalid JSON. */
export function loadWorkflows(name: string): WorkflowDoc | null {
  const path = join(TEMPLATE_MODULES, `${name}.workflow.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as WorkflowDoc;
  } catch (err) {
    throw new Error(`template/modules/${name}.workflow.json is not valid JSON: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// validateWorkflows — structural parse + cross-field/graph checks.
// ---------------------------------------------------------------------------

function formatZodError(error: z.ZodError): string {
  const [first, ...rest] = error.issues;
  const path = first?.path?.length ? first.path.join('.') : '(root)';
  const more = rest.length ? ` (+${rest.length} more issue${rest.length === 1 ? '' : 's'})` : '';
  return `workflow doc invalid at ${path}: ${first?.message ?? error.message}${more}`;
}

/** Workflow + action names become file/class/const names. */
const IDENT_RE = /^[a-z][A-Za-z0-9]*$/;
/** States become Prisma enum members (convention: SCREAMING_SNAKE). */
const STATE_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

/** The chassis `Role` enum's members (apps/api/prisma/schema/auth.prisma).
 *  A module may introduce more via its JSON's top-level `roles` — those are
 *  added to the enum by the install's roles pin, so they count as known.
 *  Anything else only WARNS: the guard tests `roles.includes(user.role)`, so
 *  a typo'd role silently never matches rather than erroring. */
const CHASSIS_ROLES = ['ADMIN', 'USER'];

/** Prisma enum members: SCREAMING_SNAKE by convention here. */
const ROLE_RE = /^[A-Z][A-Z0-9_]*$/;

function normalizeTransition(t: WorkflowTransitionDef): WorkflowTransition {
  const out: WorkflowTransition = {
    action: t.action,
    from: Array.isArray(t.from) ? t.from : [t.from],
    to: t.to,
    roles: t.roles
      .split('|')
      .map((r) => r.trim())
      .filter(Boolean),
  };
  // `pre`/`post` need no normalization — every key is already in its final
  // shape (cascade's `from` is authored as an array; see CascadeRuleSchema).
  if (t.pre !== undefined) out.pre = t.pre;
  if (t.post !== undefined) out.post = t.post;
  if (t.guard !== undefined) out.guard = t.guard;
  if (t.effect !== undefined) out.effect = t.effect;
  return out;
}

export function normalizeWorkflows(doc: WorkflowDoc): Workflow[] {
  return (doc.workflows ?? []).map((wf) => ({
    name: wf.name,
    subject: wf.subject,
    initial: wf.initial,
    states: wf.states,
    final: wf.final ?? [],
    transitions: wf.transitions.map(normalizeTransition),
  }));
}

/** The doc's presentation half (`ui` + `views`) with roles split — what
 *  `emitWeb` consumes alongside the normalized workflows. */
export function normalizeScopes(doc: WorkflowDoc): Scope[] {
  return (doc.scopes ?? []).map((s) => ({
    role: s.role,
    principal: s.principal,
    userFk: `${s.userField}Id`,
    entities: s.entities.map((e) => ({ entity: e.entity, via: e.via, fk: `${e.via}Id` })),
  }));
}

export function normalizePresentation(doc: WorkflowDoc): ModulePresentation {
  return {
    ...(doc.storefront ? { storefront: doc.storefront } : {}),
    ...(doc.labels ? { labels: doc.labels } : {}),
    ui: (doc.ui ?? []).map((v) => ({
      entity: v.entity,
      roles: splitRoles(v.roles),
      ...(v.list ? { list: v.list } : {}),
      ...(v.form ? { form: v.form } : {}),
    })),
    views: (doc.views ?? []).map((view) => ({
      route: view.route,
      ...(view.nav ? { nav: view.nav } : {}),
      variants: view.variants.map((variant) => ({ roles: splitRoles(variant.roles), blocks: variant.blocks })),
    })),
  };
}

/** camelCase -> PascalCase, same rules as `./fields.ts`'s `pascalCase`
 *  (duplicated — small helper, per-file convention). */
function pascal(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** PascalCase -> kebab route segment, the emitters' shared convention. */
function kebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** An authored field's enum members, or null if it isn't an enum. Reads the
 *  RAW def shape rather than importing `normalizeField` — this validator runs
 *  over the JSON doc and only needs to tell three field kinds apart. */
function enumValuesOf(raw: unknown): string[] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const values = (raw as { values?: unknown }).values;
  return Array.isArray(values) ? (values as string[]) : null;
}

/** Is this authored field a `money`/`int` column, i.e. summable? */
function isNumericField(raw: unknown): boolean {
  return typeof raw === 'string' && /^(money|int)\b/.test(raw);
}

/**
 * Resolves a `kpi`/`chart` `metric` against the entity, or throws.
 *
 * The point is that `/summary`'s vocabulary is CLOSED: a metric names a field
 * the endpoint actually groups or aggregates, and a bucket that field actually
 * has. Getting this wrong would otherwise surface as a tile reading 0 forever
 * — the most expensive kind of bug, because it looks like data.
 */
function checkMetric(
  metric: string,
  blockType: 'kpi' | 'chart',
  entity: { fields: Record<string, unknown> },
  workflow: WorkflowDefJson | undefined,
  at: string,
): void {
  if (metric === 'total') {
    if (blockType === 'chart') throw new Error(`${at}: "total" is a single number — a chart needs "by.<field>"`);
    return;
  }

  const [head, field, value, ...rest] = metric.split('.');
  if (!field || rest.length > 0) {
    throw new Error(`${at}: "${metric}" must be "total", "by.<field>[.<value>]", "sum.<field>" or "avg.<field>"`);
  }

  if (head === 'sum' || head === 'avg') {
    if (value !== undefined) throw new Error(`${at}: "${head}.<field>" takes no third segment`);
    if (blockType === 'chart') throw new Error(`${at}: "${head}" is a single number — a chart needs "by.<field>"`);
    if (!isNumericField(entity.fields[field])) {
      throw new Error(`${at}: "${field}" is not a money/int field — nothing to ${head}`);
    }
    return;
  }

  if (head !== 'by') {
    throw new Error(`${at}: "${metric}" must be "total", "by.<field>[.<value>]", "sum.<field>" or "avg.<field>"`);
  }

  // `state` is not a declared field — the workflow generates that column.
  const members = field === 'state' ? (workflow ? workflow.states : null) : enumValuesOf(entity.fields[field]);
  if (!members) {
    throw new Error(
      field === 'state'
        ? `${at}: "state" needs this entity to be a workflow subject`
        : `${at}: "${field}" is not an enum field — /summary only tallies enums and state`,
    );
  }

  if (blockType === 'chart') {
    if (value !== undefined) throw new Error(`${at}: a chart takes the whole tally — drop ".${value}"`);
    return;
  }
  // kpi: a tile shows ONE number, so it must name a bucket.
  if (value === undefined) {
    throw new Error(`${at}: a kpi needs one bucket — "by.${field}.<value>", not the whole tally`);
  }
  if (!members.includes(value)) {
    throw new Error(`${at}: "${value}" is not a value of "${field}" (${members.join(', ')})`);
  }
}

function splitRoles(raw: string): string[] {
  return raw
    .split('|')
    .map((r) => r.trim())
    .filter(Boolean);
}

/** Parses + checks a `'|'`-joined roles string: throws on `'public'` or an
 *  empty list, WARNS (into `warnings`) on a role outside the chassis enum. */
function checkRoles(raw: string, at: string, warnings: string[], known: string[]): string[] {
  const roles = splitRoles(raw);
  if (roles.length === 0) throw new Error(`${at}: no role names in "${raw}"`);
  for (const r of roles) {
    if (r === 'public') throw new Error(`${at}: 'public' is not allowed — role-gated surfaces need a signed-in role`);
    if (!known.includes(r)) {
      warnings.push(`${at}: role "${r}" is not a known role (${known.join(', ')}) — declare it in the doc's "roles" or it will never match`);
    }
  }
  return roles;
}

/**
 * `WorkflowDocSchema.parse` (structural) plus everything the schema can't
 * express: identifier shapes, uniqueness, state-reference coherence, the
 * subject's coherence with `def`, and BFS reachability from `initial`.
 *
 * Throws `Error` naming the offending path on the first hard failure; RETURNS
 * the (possibly empty) list of warnings. Pure — never writes anything.
 */
/**
 * Cross-checks the storefront role mapping against the def.
 *
 * Every rule is an ERROR, never a warning. A mis-mapped role does not crash —
 * it renders a shop that quietly shows the wrong thing: a date where a price
 * belongs, a stock count that is really a weight. That is worse than a build
 * failure, so nothing here is inferred or forgiven.
 */
function validateStorefront(def: ModuleDef, sf: StorefrontDef): void {
  const entityOf = (model: string, at: string): EntityDef => {
    const found = def.entities.find((e) => e.model === model);
    if (!found) throw new Error(`storefront.${at}.entity: "${model}" is not a model of this def`);
    return found;
  };

  /** Checks a named field exists on the entity and suits the role it plays. */
  const field = (entity: EntityDef, name: string, at: string, expect?: string[]): void => {
    const raw = entity.fields[name];
    if (raw === undefined) {
      throw new Error(`storefront.${at}: "${name}" is not a field of ${entity.model}`);
    }
    if (!expect) return;
    const nf = normalizeField(name, raw);
    if (!expect.includes(nf.type)) {
      throw new Error(
        `storefront.${at}: "${name}" is ${nf.type}, but a ${at.split('.').pop()} must be ${expect.join(' or ')}`,
      );
    }
  };

  const product = entityOf(sf.product.entity, 'product');
  field(product, sf.product.title, 'product.title', ['string']);
  field(product, sf.product.slug, 'product.slug', ['string']);
  if (sf.product.image) field(product, sf.product.image, 'product.image', ['image']);
  if (sf.product.description) field(product, sf.product.description, 'product.description', ['string', 'text']);
  if (sf.product.category) field(product, sf.product.category, 'product.category', ['relation']);

  const variant = entityOf(sf.variant.entity, 'variant');
  field(variant, sf.variant.price, 'variant.price', ['money']);
  if (sf.variant.stock) field(variant, sf.variant.stock, 'variant.stock', ['int']);
  if (sf.variant.label) field(variant, sf.variant.label, 'variant.label', ['string']);

  // A variant must be reachable FROM a product — the detail page lists a
  // product's variants, and without this edge there is nothing to list.
  const variantToProduct = Object.entries(variant.fields).some(
    ([, f]) => typeof f === 'object' && f !== null && (f as { relation?: string }).relation === product.model,
  );
  if (!variantToProduct) {
    throw new Error(
      `storefront.variant: ${variant.model} has no relation to ${product.model} — ` +
        `a product detail page has no way to find its variants`,
    );
  }

  const order = entityOf(sf.checkout.order, 'checkout.order');
  const line = entityOf(sf.checkout.line, 'checkout.line');
  field(line, sf.checkout.quantity, 'checkout.quantity', ['int']);
  field(line, sf.checkout.unitPrice, 'checkout.unitPrice', ['money']);

  // Checkout writes through the nested-write path, so the line must actually
  // BE a declared child of the order — not merely related to it.
  const isChild = (order.children ?? []).some((c) => (typeof c === 'string' ? c : c.entity) === line.model);
  if (!isChild) {
    throw new Error(
      `storefront.checkout: ${line.model} is not declared in ${order.model}.children — ` +
        `checkout writes the order and its lines in one transaction through that path`,
    );
  }
}

export function validateWorkflows(def: ModuleDef, doc: WorkflowDoc): string[] {
  try {
    WorkflowDocSchema.parse(doc);
  } catch (err) {
    if (err instanceof z.ZodError) throw new Error(formatZodError(err));
    throw err;
  }

  if (!doc.workflows && !doc.ui && !doc.views && !doc.storefront) {
    throw new Error('workflow doc must declare at least one of "workflows", "ui", "views", "storefront"');
  }

  const warnings: string[] = [];
  // Chassis roles plus the ones this module introduces (its roles pin adds
  // them to the enum on install), validated first so later role references
  // can be checked against the full set.
  (doc.roles ?? []).forEach((r, i) => {
    if (!ROLE_RE.test(r)) throw new Error(`roles[${i}]: "${r}" must be a Prisma enum member (${ROLE_RE})`);
    if (CHASSIS_ROLES.includes(r)) throw new Error(`roles[${i}]: "${r}" is already a chassis role — remove it`);
    if ((doc.roles ?? []).indexOf(r) !== i) throw new Error(`roles[${i}]: duplicate role "${r}"`);
  });
  const knownRoles = [...CHASSIS_ROLES, ...(doc.roles ?? [])];
  const modelNames = new Set(def.entities.map((e) => e.model));
  const wfNames = new Set<string>();
  const subjects = new Set<string>();

  (doc.workflows ?? []).forEach((wf, wfIndex) => {
    const wfPath = `workflows[${wfIndex}]`;

    if (!IDENT_RE.test(wf.name)) {
      throw new Error(`${wfPath}.name: "${wf.name}" must be a camelCase identifier (${IDENT_RE})`);
    }
    if (wfNames.has(wf.name)) throw new Error(`${wfPath}.name: duplicate workflow name "${wf.name}"`);
    wfNames.add(wf.name);

    // subject coherence with the def
    const entity = def.entities.find((e) => e.model === wf.subject);
    if (!entity) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" is not a model of this def ` +
          `(known models: ${[...modelNames].join(', ')})`,
      );
    }
    if (entity.expose === 'none') {
      throw new Error(`${wfPath}.subject: "${wf.subject}" is expose:'none' — a workflow subject needs endpoints`);
    }
    if (Object.keys(entity.fields).includes('state')) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" already authors a "state" field — the workflow owns that column ` +
          `(remove the authored field, or rename it)`,
      );
    }
    if (subjects.has(wf.subject)) {
      throw new Error(
        `${wfPath}.subject: "${wf.subject}" already drives another workflow — one workflow per subject ` +
          `(the state column name is fixed to "state"; a stateField key would be the upgrade path)`,
      );
    }
    subjects.add(wf.subject);

    const transitionModel = `${pascal(wf.name)}Transition`;
    if (modelNames.has(transitionModel)) {
      throw new Error(
        `${wfPath}.name: generated history model "${transitionModel}" collides with a def model — rename the workflow`,
      );
    }

    // states
    const states = new Set<string>();
    wf.states.forEach((s, i) => {
      if (!STATE_RE.test(s)) {
        throw new Error(`${wfPath}.states[${i}]: "${s}" is not a Prisma-enum-legal identifier (${STATE_RE})`);
      }
      if (states.has(s)) throw new Error(`${wfPath}.states[${i}]: duplicate state "${s}"`);
      states.add(s);
    });
    if (!states.has(wf.initial)) {
      throw new Error(`${wfPath}.initial: "${wf.initial}" is not one of states`);
    }
    (wf.final ?? []).forEach((s, i) => {
      if (!states.has(s)) throw new Error(`${wfPath}.final[${i}]: "${s}" is not one of states`);
    });

    // transitions
    const actions = new Set<string>();
    wf.transitions.forEach((t, ti) => {
      const tPath = `${wfPath}.transitions[${ti}]`;
      if (!IDENT_RE.test(t.action)) {
        throw new Error(`${tPath}.action: "${t.action}" must be a camelCase identifier (${IDENT_RE})`);
      }
      if (actions.has(t.action)) throw new Error(`${tPath}.action: duplicate action "${t.action}"`);
      actions.add(t.action);

      const from = Array.isArray(t.from) ? t.from : [t.from];
      from.forEach((s, fi) => {
        if (!states.has(s)) throw new Error(`${tPath}.from[${fi}]: "${s}" is not one of states`);
      });
      if (!states.has(t.to)) throw new Error(`${tPath}.to: "${t.to}" is not one of states`);

      const roles = t.roles
        .split('|')
        .map((r) => r.trim())
        .filter(Boolean);
      if (roles.length === 0) throw new Error(`${tPath}.roles: no role names in "${t.roles}"`);
      roles.forEach((r) => {
        if (r === 'public') {
          throw new Error(`${tPath}.roles: 'public' is not allowed — a transition needs an actor for actorId`);
        }
        if (!knownRoles.includes(r)) {
          warnings.push(
            `${wf.name}: transition "${t.action}" names role "${r}" outside the chassis Role enum ` +
              `(${knownRoles.join(', ')}) — declare it in the doc's "roles" or it will never match`,
          );
        }
      });
    });

    // graph: BFS from initial; unreachable state = error, dead-end non-final = warning
    const outgoing = new Map<string, string[]>();
    for (const s of states) outgoing.set(s, []);
    for (const t of wf.transitions) {
      const from = Array.isArray(t.from) ? t.from : [t.from];
      for (const s of from) outgoing.get(s)!.push(t.to);
    }
    const reachable = new Set<string>([wf.initial]);
    const queue = [wf.initial];
    while (queue.length > 0) {
      const s = queue.shift()!;
      for (const next of outgoing.get(s)!) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const s of wf.states) {
      if (!reachable.has(s)) {
        throw new Error(`${wfPath}.states: state "${s}" is unreachable from initial "${wf.initial}"`);
      }
    }
    const finals = new Set(wf.final ?? []);
    for (const s of wf.states) {
      if (outgoing.get(s)!.length === 0 && !finals.has(s)) {
        warnings.push(`${wf.name}: state ${s} has no outgoing transitions and is not final`);
      }
    }
  });

  // --- ui variants (Layer 2) ---
  const entityByModel = new Map<string, EntityDef>(def.entities.map((e) => [e.model, e]));
  const uiRolesSeen = new Map<string, Set<string>>();
  (doc.ui ?? []).forEach((v, i) => {
    const at = `ui[${i}]`;
    const entity = entityByModel.get(v.entity);
    if (!entity) {
      throw new Error(`${at}.entity: "${v.entity}" is not a model of this def (known models: ${[...modelNames].join(', ')})`);
    }
    if (entity.expose === 'none') {
      throw new Error(`${at}.entity: "${v.entity}" is expose:'none' — it has no generated UI to vary`);
    }
    if (!v.list && !v.form) throw new Error(`${at}: declares neither "list" nor "form" — nothing to override`);
    const roles = checkRoles(v.roles, `${at}.roles`, warnings, knownRoles);
    const seen = uiRolesSeen.get(v.entity) ?? new Set<string>();
    for (const r of roles) {
      if (seen.has(r)) {
        throw new Error(`${at}.roles: role "${r}" already matches an earlier ui variant for "${v.entity}" — one variant per role per entity`);
      }
      seen.add(r);
    }
    uiRolesSeen.set(v.entity, seen);

    const fieldNames = new Set(Object.keys(entity.fields));
    for (const key of ['list', 'form'] as const) {
      (v[key] ?? []).forEach((f, fi) => {
        if (f === 'state') {
          throw new Error(`${at}.${key}[${fi}]: "state" is generator-owned (workflow state) and auto-appended — remove it`);
        }
        if (!fieldNames.has(f)) {
          throw new Error(`${at}.${key}[${fi}]: "${f}" is not a field of "${v.entity}" (known fields: ${[...fieldNames].join(', ')})`);
        }
      });
    }

    // A form variant hiding a required, defaultless field breaks create for a
    // role that can create — warn (spec's named ceiling: role inference for
    // hidden required relations is deliberately not built).
    if (v.form) {
      const createAccess = entity.api?.create;
      const canCreate =
        createAccess === 'public' ||
        (createAccess !== undefined && splitRoles(createAccess).some((r) => roles.includes(r)));
      if (canCreate) {
        const shown = new Set(v.form);
        // A scoped entity's owner relation is stamped from the caller's
        // identity — hiding it from that role's form is required, not a bug.
        for (const s of doc.scopes ?? []) {
          if (!roles.includes(s.role)) continue;
          for (const e of s.entities) if (e.entity === v.entity) shown.add(e.via);
        }
        for (const [name, raw] of Object.entries(entity.fields)) {
          const nf = normalizeField(name, raw);
          if (!nf.optional && nf.default === undefined && !shown.has(name)) {
            warnings.push(
              `${at}.form: hides required field "${name}" of "${v.entity}" — creates by ${roles.join('/')} will fail without it`,
            );
          }
        }
      }
    }
  });

  // --- views (Layer 3) ---
  const ROUTE_RE = /^[a-z][a-z0-9-]*$/;
  const routes = new Set<string>();
  const reservedRoutes = new Set<string>([
    'workflows',
    // The generated data-model page lives at <module>/system/erd.
    'system',
    ...def.entities.filter((e) => e.expose !== 'none').map((e) => kebab(e.model)),
  ]);
  const workflowNames = new Set((doc.workflows ?? []).map((wf) => wf.name));
  (doc.views ?? []).forEach((view, vi) => {
    const at = `views[${vi}]`;
    if (!ROUTE_RE.test(view.route)) throw new Error(`${at}.route: "${view.route}" must match ${ROUTE_RE}`);
    if (routes.has(view.route)) throw new Error(`${at}.route: duplicate route "${view.route}"`);
    if (reservedRoutes.has(view.route)) {
      throw new Error(`${at}.route: "${view.route}" collides with a generated entity/workflow route`);
    }
    routes.add(view.route);

    view.variants.forEach((variant, vvi) => {
      const vAt = `${at}.variants[${vvi}]`;
      const variantRoles = checkRoles(variant.roles, `${vAt}.roles`, warnings, knownRoles);
      variant.blocks.forEach((block, bi) => {
        const bAt = `${vAt}.blocks[${bi}]`;
        if (block.type === 'custom') {
          if (!block.component) throw new Error(`${bAt}: a custom block requires "component"`);
          if (!/^[A-Z][A-Za-z0-9]*$/.test(block.component)) {
            throw new Error(`${bAt}.component: "${block.component}" must be a PascalCase component name`);
          }
          if (block.entity || block.workflow || block.fields || block.filter || block.scope || block.titleField) {
            throw new Error(`${bAt}: a custom block only takes "component" and "title"`);
          }
          return;
        }
        if (block.component) throw new Error(`${bAt}.component: only a custom block takes a component`);

        // Keys that belong to exactly one block type. Caught here rather than
        // ignored silently, so a `kind` on a kpi block is an error at generate
        // time and not a chart that never appears.
        if (block.metric !== undefined && block.type !== 'kpi' && block.type !== 'chart') {
          throw new Error(`${bAt}.metric: only a kpi or chart block takes a metric`);
        }
        if (block.period !== undefined && block.type !== 'kpi' && block.type !== 'chart') {
          throw new Error(`${bAt}.period: only a kpi or chart block takes a period`);
        }
        if (block.kind !== undefined && block.type !== 'chart') {
          throw new Error(`${bAt}.kind: only a chart block takes a kind`);
        }
        if (block.actions !== undefined && block.type !== 'queue') {
          throw new Error(`${bAt}.actions: only a queue block takes actions`);
        }

        if (block.type === 'kpi' || block.type === 'chart') {
          if (!block.entity) throw new Error(`${bAt}: a ${block.type} block requires "entity"`);
          if (!block.metric) throw new Error(`${bAt}: a ${block.type} block requires "metric"`);
          if (block.type === 'chart' && !block.kind) throw new Error(`${bAt}: a chart block requires "kind"`);
          if (block.workflow || block.fields || block.filter || block.scope || block.titleField) {
            const takes = block.type === 'chart' ? '"entity", "metric", "kind"' : '"entity", "metric"';
            throw new Error(`${bAt}: a ${block.type} block only takes ${takes}, "period", "span" and "title"`);
          }
          const entity = entityByModel.get(block.entity);
          if (!entity) throw new Error(`${bAt}.entity: "${block.entity}" is not a model of this def`);
          if (entity.api?.list === undefined) {
            throw new Error(`${bAt}.entity: "${block.entity}" declares no list op — /summary rides on it`);
          }
          const wf = (doc.workflows ?? []).find((w) => w.subject === block.entity);
          checkMetric(block.metric, block.type, entity, wf, `${bAt}.metric`);
          return;
        }

        if (block.type === 'stats' || block.type === 'diagram') {
          if (!block.workflow) throw new Error(`${bAt}: a ${block.type} block requires "workflow"`);
          if (!workflowNames.has(block.workflow)) {
            throw new Error(`${bAt}.workflow: "${block.workflow}" is not a workflow of this doc`);
          }
          if (block.entity || block.fields || block.filter || block.scope || block.titleField) {
            throw new Error(`${bAt}: a ${block.type} block only takes "workflow" and "title"`);
          }
          return;
        }
        // table / cards / queue — same entity-backed checks
        if (!block.entity) throw new Error(`${bAt}: a ${block.type} block requires "entity"`);
        if (block.workflow) throw new Error(`${bAt}: a ${block.type} block takes "entity", not "workflow"`);
        if (block.titleField && block.type !== 'cards' && block.type !== 'queue') {
          throw new Error(`${bAt}.titleField: only a cards or queue block takes a titleField`);
        }
        if (block.actions && !(doc.workflows ?? []).some((w) => w.subject === block.entity)) {
          throw new Error(
            `${bAt}.actions: "${block.entity}" is not a workflow subject — there are no transitions to render`,
          );
        }
        const entity = entityByModel.get(block.entity);
        if (!entity) throw new Error(`${bAt}.entity: "${block.entity}" is not a model of this def`);
        if (entity.expose === 'none') throw new Error(`${bAt}.entity: "${block.entity}" is expose:'none' — no list endpoint`);
        const listAccess = entity.api?.list;
        if (listAccess === undefined) {
          throw new Error(`${bAt}.entity: "${block.entity}" declares no list op — a table block needs one`);
        }
        if (listAccess !== 'public' && !splitRoles(listAccess).some((r) => variantRoles.includes(r))) {
          warnings.push(
            `${bAt}: none of this variant's roles (${variantRoles.join('/')}) can call "${block.entity}"'s list op ` +
              `(${listAccess}) — the table will always 403`,
          );
        }
        const fieldNames = new Set(Object.keys(entity.fields));
        (block.fields ?? []).forEach((f, fi) => {
          if (f === 'state') throw new Error(`${bAt}.fields[${fi}]: "state" is auto-appended — remove it`);
          if (!fieldNames.has(f)) throw new Error(`${bAt}.fields[${fi}]: "${f}" is not a field of "${block.entity}"`);
        });
        if (block.titleField && !fieldNames.has(block.titleField)) {
          throw new Error(`${bAt}.titleField: "${block.titleField}" is not a field of "${block.entity}"`);
        }
        if (block.filter?.state) {
          const wf = (doc.workflows ?? []).find((w) => w.subject === block.entity);
          if (!wf) throw new Error(`${bAt}.filter.state: "${block.entity}" is not a workflow subject — no state to filter`);
          const states = new Set(wf.states);
          block.filter.state.forEach((s, si) => {
            if (!states.has(s)) throw new Error(`${bAt}.filter.state[${si}]: "${s}" is not a state of the "${wf.name}" workflow`);
          });
        }
        if (block.scope === 'own' && !entity.audit) {
          throw new Error(`${bAt}.scope: "own" needs audit:true on "${block.entity}" (createdById is the owner column)`);
        }
      });
    });
  });

  // --- scopes (per-role row ownership) ---
  const scopedPairs = new Set<string>();
  (doc.scopes ?? []).forEach((s, si) => {
    const at = `scopes[${si}]`;
    if (!(doc.roles ?? []).includes(s.role)) {
      throw new Error(
        `${at}.role: "${s.role}" must be declared in this doc's "roles" — scoping a chassis or ` +
          `undeclared role would silently never match`,
      );
    }
    const principal = entityByModel.get(s.principal);
    if (!principal) throw new Error(`${at}.principal: "${s.principal}" is not a model of this def`);
    const userRel = principal.fields[s.userField];
    if (userRel === undefined) {
      throw new Error(`${at}.userField: "${s.userField}" is not a field of "${s.principal}"`);
    }
    if (typeof userRel !== 'object' || (userRel as { relation?: unknown }).relation !== 'User') {
      throw new Error(
        `${at}.userField: "${s.principal}.${s.userField}" must be a relation to User — it is what ` +
          `links a signed-in account to its ${s.principal} record`,
      );
    }
    s.entities.forEach((e, ei) => {
      const eAt = `${at}.entities[${ei}]`;
      const entity = entityByModel.get(e.entity);
      if (!entity) throw new Error(`${eAt}.entity: "${e.entity}" is not a model of this def`);
      if (entity.expose === 'none') throw new Error(`${eAt}.entity: "${e.entity}" is expose:'none' — nothing to scope`);
      const via = entity.fields[e.via];
      if (via === undefined) throw new Error(`${eAt}.via: "${e.via}" is not a field of "${e.entity}"`);
      if (typeof via !== 'object' || (via as { relation?: unknown }).relation !== s.principal) {
        throw new Error(`${eAt}.via: "${e.entity}.${e.via}" must be a relation to "${s.principal}"`);
      }
      if ((via as { optional?: unknown }).optional === true) {
        throw new Error(
          `${eAt}.via: "${e.entity}.${e.via}" is optional — an ownerless row would be invisible to ` +
            `every scoped role and unreachable`,
        );
      }
      const key = `${s.role}:${e.entity}`;
      if (scopedPairs.has(key)) throw new Error(`${eAt}: "${e.entity}" is already scoped for role "${s.role}"`);
      scopedPairs.add(key);
      // A scoped entity must actually be reachable by the role, or the scope
      // is dead configuration.
      const listAccess = entity.api?.list;
      if (listAccess !== undefined && listAccess !== 'public' && !splitRoles(listAccess).includes(s.role)) {
        warnings.push(
          `${eAt}: "${e.entity}" is scoped for ${s.role} but its list op (${listAccess}) excludes that role`,
        );
      }
    });
  });

  if (doc.storefront) validateStorefront(def, doc.storefront);

  warnings.push(...validateRules(def, normalizeWorkflows(doc)));
  if (doc.labels) validateLabels(def, doc.labels, normalizeWorkflows(doc));

  return warnings;
}

// ---------------------------------------------------------------------------
// Rule-key validation (spec: 2026-08-04 declarative-rules)
// ---------------------------------------------------------------------------

/**
 * The state vocabulary of a model: its workflow's states when it is a
 * subject, otherwise the values of its authored `status` enum. Empty when it
 * has neither, which makes every state reference against it an error — right,
 * because there is nothing for a rule to legally name.
 */
function stateValuesOf(entity: EntityDef, subjects: Map<string, Workflow>): string[] {
  const wf = subjects.get(entity.model);
  if (wf) return wf.states;
  const raw = entity.fields['status'];
  if (raw === undefined) return [];
  return normalizeField('status', raw).values ?? [];
}

/**
 * Cross-checks one cascade against the def AND against the target's own
 * machine.
 *
 * The load-bearing rule: if the target is a workflow subject, `action` is
 * mandatory and `(from -> to, action)` must be a transition that workflow
 * actually declares. Settling another workflow's rows without recording the
 * history is the audit hole the workflow exists to close — here it cannot be
 * expressed, rather than being merely discouraged by a comment.
 */
function validateCascade(
  def: ModuleDef,
  wf: Workflow,
  action: string,
  c: CascadeRule,
  subjects: Map<string, Workflow>,
): void {
  const at = `${wf.name}.${action}.post.cascade`;
  const target = def.entities.find((e) => e.model === c.entity);
  if (!target) throw new Error(`${at}: "${c.entity}" is not a model of this def`);

  // The FK back to the subject — derived when the target has exactly one.
  const backRefs = Object.entries(target.fields)
    .map(([name, raw]) => ({ name, nf: normalizeField(name, raw) }))
    .filter((f) => f.nf.type === 'relation' && f.nf.relation === wf.subject && !f.nf.external);
  if (backRefs.length === 0) {
    throw new Error(`${at}: ${c.entity} has no relation to ${wf.subject}`);
  }
  if (backRefs.length > 1 && !c.via) {
    throw new Error(
      `${at}: ${c.entity} has ${backRefs.length} relations to ${wf.subject} — name one with "via"`,
    );
  }
  if (c.via && !backRefs.some((f) => f.name === c.via)) {
    throw new Error(`${at}.via: "${c.via}" is not a relation from ${c.entity} to ${wf.subject}`);
  }

  const targetWf = subjects.get(c.entity);
  const legal = stateValuesOf(target, subjects);
  for (const s of [...c.from, c.to]) {
    if (!legal.includes(s)) {
      throw new Error(
        `${at}: "${s}" is not a state of ${c.entity}${legal.length ? ` (${legal.join(', ')})` : ' — it has no workflow and no status enum'}`,
      );
    }
  }

  if (targetWf) {
    if (!c.action) {
      throw new Error(
        `${at}: ${c.entity} is the subject of workflow "${targetWf.name}" — ` +
          `set "action" so the transition history is recorded`,
      );
    }
    const legalMove = targetWf.transitions.find(
      (tt) => tt.action === c.action && tt.to === c.to && c.from.every((f) => tt.from.includes(f)),
    );
    if (!legalMove) {
      throw new Error(
        `${at}: "${c.action}" ${c.from.join('|')} -> ${c.to} is not a transition of "${targetWf.name}"`,
      );
    }
    if (c.field) {
      throw new Error(`${at}.field: ${c.entity} is a workflow subject — its column is always "state"`);
    }
  } else {
    const col = c.field ?? 'status';
    if (target.fields[col] === undefined) {
      throw new Error(`${at}.field: "${col}" is not a field of ${c.entity}`);
    }
    if (c.action) {
      throw new Error(`${at}.action: ${c.entity} has no workflow — there is no history to write`);
    }
  }
}

/**
 * Every rule key, checked against the def in `validateDef`'s fail-fast style:
 * a key that names a field, relation or state that does not exist fails
 * `module:gen` loudly rather than emitting code that cannot compile.
 */
function validateRules(def: ModuleDef, wfs: Workflow[]): string[] {
  const warnings: string[] = [];
  const subjects = new Map(wfs.map((w) => [w.subject, w]));

  for (const wf of wfs) {
    const subject = def.entities.find((e) => e.model === wf.subject);
    if (!subject) continue; // already reported by the subject check above
    const fieldOf = (n: string) =>
      subject.fields[n] === undefined ? undefined : normalizeField(n, subject.fields[n]!);

    for (const t of wf.transitions) {
      const at = `${wf.name}.${t.action}`;

      for (const name of t.pre?.requireFields ?? []) {
        if (!fieldOf(name)) {
          throw new Error(`${at}.pre.requireFields: "${name}" is not a field of ${wf.subject}`);
        }
      }

      for (const r of t.pre?.range ?? []) {
        const nf = fieldOf(r.field);
        if (!nf) throw new Error(`${at}.pre.range: "${r.field}" is not a field of ${wf.subject}`);
        if (nf.type !== 'int' && nf.type !== 'money') {
          throw new Error(`${at}.pre.range: "${r.field}" is ${nf.type} — range needs int or money`);
        }
        if (r.min !== undefined && r.max !== undefined && r.min > r.max) {
          throw new Error(`${at}.pre.range: "${r.field}" has min ${r.min} above max ${r.max}`);
        }
      }

      for (const r of t.pre?.relatedState ?? []) {
        const nf = fieldOf(r.relation);
        if (!nf || nf.type !== 'relation') {
          throw new Error(`${at}.pre.relatedState: "${r.relation}" is not a relation on ${wf.subject}`);
        }
        if (nf.external) {
          throw new Error(
            `${at}.pre.relatedState: "${r.relation}" targets another module's model — use an English guard`,
          );
        }
        const target = def.entities.find((e) => e.model === nf.relation);
        if (!target) throw new Error(`${at}.pre.relatedState: unknown target "${nf.relation}"`);
        const legal = stateValuesOf(target, subjects);
        for (const v of r.in) {
          if (!legal.includes(v)) {
            throw new Error(
              `${at}.pre.relatedState: "${v}" is not a state of ${target.model}` +
                `${legal.length ? ` (${legal.join(', ')})` : ' — it has no workflow and no status enum'}`,
            );
          }
        }
      }

      for (const name of t.post?.stamp ?? []) {
        const nf = fieldOf(name);
        if (!nf) throw new Error(`${at}.post.stamp: "${name}" is not a field of ${wf.subject}`);
        if (nf.type !== 'datetime') {
          throw new Error(`${at}.post.stamp: "${name}" is ${nf.type} — stamp needs datetime`);
        }
      }

      for (const c of t.post?.cascade ?? []) {
        validateCascade(def, wf, t.action, c, subjects);
      }
    }
  }

  return warnings;
}

/**
 * Every label rule must name a real entity + field, and the rule KIND must
 * suit that field's type — a `bands` rule on a string column would render
 * nothing, silently. This is the check the old `<field>Label` seam-naming
 * convention never had.
 */
function validateLabels(def: ModuleDef, labels: LabelsDoc, wfs: Workflow[]): void {
  for (const [model, byField] of Object.entries(labels)) {
    const entity = def.entities.find((e) => e.model === model);
    if (!entity) throw new Error(`labels: "${model}" is not a model of this def`);
    const isSubject = wfs.some((w) => w.subject === model);

    for (const [fieldName, rule] of Object.entries(byField)) {
      const at = `labels.${model}.${fieldName}`;
      // The generated `state` column is not an authored field but is labellable.
      const generatedState = fieldName === 'state' && isSubject;
      const raw = entity.fields[fieldName];
      if (raw === undefined && !generatedState) {
        throw new Error(`${at}: "${fieldName}" is not a field of ${model}`);
      }
      if (typeof rule === 'string') continue; // English -> owned seam

      const nf = generatedState ? undefined : normalizeField(fieldName, raw!);
      const type = generatedState ? 'enum' : nf!.type;
      const values = generatedState ? wfs.find((w) => w.subject === model)!.states : (nf!.values ?? []);

      if (rule.tone || rule.text) {
        if (type !== 'enum') throw new Error(`${at}.tone: "${fieldName}" is ${type} — tone needs an enum or state field`);
        for (const key of [...Object.keys(rule.tone ?? {}), ...Object.keys(rule.text ?? {})]) {
          if (key !== '*' && !values.includes(key)) {
            throw new Error(`${at}: "${key}" is not a value of ${fieldName} (${values.join(', ')})`);
          }
        }
      }
      if (rule.bands && type !== 'int' && type !== 'money') {
        throw new Error(`${at}.bands: "${fieldName}" is ${type} — bands need int or money`);
      }
      if (rule.money && type !== 'money') {
        throw new Error(`${at}.money: "${fieldName}" is ${type} — money needs a money field`);
      }
      if (!rule.tone && !rule.text && !rule.bands && !rule.money) {
        throw new Error(`${at}: empty rule — declare tone, text, bands or money, or use an English string`);
      }
    }
  }
}

/**
 * Plain-English one-liners for a transition's compiled rule keys, computed at
 * generate time so the diagram never has to re-derive them client-side (and
 * cannot drift from what `rules.ts` actually enforces).
 *
 * Deliberately terse and uniform — this is the machine's contract as a reader
 * scanning the diagram needs it, not the thrown message.
 */
export function ruleSummary(t: WorkflowTransition): string[] {
  const out: string[] = [];
  const pre = t.pre;
  if (pre?.requireNote) out.push('Requires a note');
  for (const f of pre?.requireFields ?? []) out.push(`${f} must be set`);
  for (const r of pre?.range ?? []) {
    const bound =
      r.min !== undefined && r.max !== undefined
        ? `between ${r.min} and ${r.max}`
        : r.min !== undefined
          ? `at least ${r.min}`
          : `at most ${r.max}`;
    out.push(`${r.field} ${bound}`);
  }
  for (const r of pre?.relatedState ?? []) out.push(`${r.relation} must be ${r.in.join(' or ')}`);

  const post = t.post;
  for (const f of post?.stamp ?? []) out.push(`Stamps ${f}`);
  for (const c of post?.cascade ?? []) {
    const history = c.action ? `, recording "${c.action}" on each` : '';
    out.push(`Settles ${c.entity} ${c.from.join('/')} to ${c.to}${history}`);
  }
  return out;
}
