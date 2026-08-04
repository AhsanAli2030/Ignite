# Declarative Rules Vocabulary (Phase 3a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Six zero-expression keys in `<name>.workflow.json` compile deterministically into a `[gen]` `workflows/<wf>.rules.ts`, removing ~49 of the 80 hand-written guard/effect functions. Whatever the keys can't say stays English and keeps its `[owned]` seam.

**Architecture:** Keys sit in `pre`/`post` objects on a transition, beside the existing `guard`/`effect` English. A new emitter renders one named function per rule into `workflows/<wf>.rules.ts` — regenerated every run, never hand-edited. The service gains two dispatch maps (`preRules`, `postRules`) around the two it already has, in a fixed order. Seam files are renamed `<wf>.guards.ts` and only scaffolded for transitions that still carry English.

**Tech Stack:** TypeScript under Bun; zod for the meta-schema; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-08-04-declarative-rules-and-module-layout-design.md` — "The vocabulary".

**Prerequisites (both landed):** Phase 1 stale-output removal (`71a44a4`) — this phase deletes seam files, which requires it. Phase 2 four-zone layout (`264bf78`) — `rules.ts` lands in `workflows/`, `guards.ts` in `seams/`.

## Global Constraints

- **Zero-expression rule, absolute.** Every key takes model/field/state names and literals only. No paths, no operators, no field-to-field comparisons. A rule needing any of those stays English. A new key is promoted only on its **third** catalog repeat.
- **`rules.ts` is `[gen]`** — regenerated every run, never hand-edited, never contains custom logic. `seams/<wf>.guards.ts` is `[owned]`.
- **Fixed execution order, not configurable**, all inside the existing single `$transaction`:
  `preRules[action]` → `guards[action]` → state write + history row → `postRules[action]` → `effects[action]`
- **A transition may carry both** structured keys and English. Structured always runs first.
- **Migration never regenerates surviving English.** Existing hand-written bodies encode schema knowledge (`@db.Date` midnight-UTC semantics, `exactOptionalPropertyTypes` nullability). Delete the replaced functions; move the rest **verbatim**.
- **Verification per project:** `bun run prisma:generate` in `<proj>/api` **before** `tsc`, sequentially — gen-projects share one hoisted client. TS2307 means a real path break; property/export errors mean the client is stale.
- Regen must stay byte-stable: a module with no keys emits `rules.ts` with empty maps and is otherwise unchanged.
- Commit style: Conventional Commits, subject ≤ 50 chars.

## The six keys (authoritative reference for every task)

```jsonc
{ "action": "accept", "from": "REQUESTED", "to": "ACCEPTED", "roles": "ADMIN",
  "pre": {
    "requireNote": "A note explaining the decision is required",
    "requireFields": ["driverId", "actualFareCents"],
    "range": [{ "field": "rating", "min": 1, "max": 5 }],
    "relatedState": [{ "relation": "driver", "in": ["ACTIVE"] }]
  },
  "post": {
    "stamp": ["startedAt"],
    "cascade": [{ "entity": "Booking", "from": ["BOOKED"], "to": "NO_SHOW",
                  "action": "markNoShow", "note": "Auto-marked when {subject} completed." }]
  },
  "guard": "residual English → seams/<wf>.guards.ts",
  "effect": "residual English → seams/<wf>.guards.ts" }
```

| Key | Emits |
|---|---|
| `requireNote` | throws `BadRequestException` when `ctx.note?.trim()` is empty |
| `requireFields` | throws when a subject field is null/undefined/`''` |
| `range` | throws when an `int`/`money` field falls outside `min`/`max` |
| `relatedState` | loads the related row via its FK through `ctx.tx`, throws unless its `state`/`status` ∈ `in` |
| `stamp` | sets `datetime?` fields to `new Date()` on the subject |
| `cascade` | `updateMany` on related rows `from`→`to`; when the target is a workflow subject, also `createMany` the matching history rows |

---

### Task 1: Vocabulary types, zod schemas, normalization

**Files:**
- Modify: `tools/modctl/src/gen/workflow.ts`

**Interfaces:**
- Produces: `interface PreRules { requireNote?: string | true; requireFields?: string[]; range?: RangeRule[]; relatedState?: RelatedStateRule[] }`; `interface PostRules { stamp?: string[]; cascade?: CascadeRule[] }`; `RangeRule = { field: string; min?: number; max?: number; message?: string }`; `RelatedStateRule = { relation: string; in: string[]; message?: string }`; `CascadeRule = { entity: string; from: string[]; to: string; action?: string; field?: string; via?: string; note?: string; message?: string }`. `WorkflowTransition` gains optional `pre?: PreRules` and `post?: PostRules` (normalized: `from` always an array). Tasks 2–7 import these.

- [ ] **Step 1: Add the authored + normalized types**

Beside `WorkflowTransitionDef` in `workflow.ts`:

```ts
/** Zero-expression precondition keys. Names and literals only — a rule needing
 *  an operator or a field-to-field comparison stays English (see the spec's
 *  ratchet cap). */
export interface RangeRule { field: string; min?: number; max?: number; message?: string }
export interface RelatedStateRule { relation: string; in: string[]; message?: string }
export interface PreRules {
  requireNote?: string | true;
  requireFields?: string[];
  range?: RangeRule[];
  relatedState?: RelatedStateRule[];
}
/** Bulk-settle related rows. When the target entity is a workflow subject the
 *  matching history rows are written too — see validateCascade, which makes
 *  `action` mandatory in that case and proves the triple is a legal transition
 *  of the target's own machine. */
export interface CascadeRule {
  entity: string;
  from: string[];
  to: string;
  action?: string;
  /** Column to write when the target is NOT a workflow subject. Default `status`. */
  field?: string;
  /** The target's relation field pointing back at the subject. Derived when
   *  unambiguous; required when the target has several. */
  via?: string;
  /** History-row note. `{note}` and `{subject}` are the only placeholders. */
  note?: string;
}
export interface PostRules { stamp?: string[]; cascade?: CascadeRule[] }
```

Add `pre?: PreRules` and `post?: PostRules` to both `WorkflowTransitionDef` (authored; `from` may be string) and `WorkflowTransition` (normalized).

- [ ] **Step 2: Add the zod schemas**

```ts
const RangeRuleSchema = z.strictObject({
  field: z.string().min(1),
  min: z.number().optional(),
  max: z.number().optional(),
  message: z.string().min(1).optional(),
}).refine((r) => r.min !== undefined || r.max !== undefined, {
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
  from: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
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
```

Add `pre: PreRulesSchema.optional()` and `post: PostRulesSchema.optional()` to `WorkflowTransitionSchema`.

- [ ] **Step 3: Normalize in `normalizeTransition`**

After the existing `guard`/`effect` lines (~line 407):

```ts
  if (t.pre !== undefined) out.pre = t.pre;
  if (t.post !== undefined) {
    out.post = {
      ...t.post,
      ...(t.post.cascade
        ? { cascade: t.post.cascade.map((c) => ({ ...c, from: Array.isArray(c.from) ? c.from : [c.from] })) }
        : {}),
    };
  }
```

- [ ] **Step 4: Typecheck**

Run: `cd tools/modctl && bunx tsc --noEmit --target esnext --module esnext --moduleResolution bundler --strict --skipLibCheck src/gen/workflow.ts > /tmp/t.out 2>&1; echo "exit=$?"; cat /tmp/t.out`
Expected: `exit=0`.

- [ ] **Step 5: Commit**

```bash
git add tools/modctl/src/gen/workflow.ts
git commit -m "feat(gen): rule vocabulary types + schemas"
```

---

### Task 2: Validation

**Files:**
- Modify: `tools/modctl/src/gen/workflow.ts` (inside `validateWorkflows`, ~line 636)

**Interfaces:**
- Consumes: the types from Task 1; `normalizeEntityFields`, `normalizeField` from `./fields`; `ModuleDef`/`EntityDef` from `./def`.
- Produces: `validateRules(def, doc)` called from `validateWorkflows`; throws on error, returns warning strings.

- [ ] **Step 1: Write the validator**

Every check names the offending path so a bad key fails loudly at `module:gen`, in `validateDef`'s existing fail-fast style:

```ts
/** Cross-checks the rule keys against the def and the other workflows.
 *  Throws on anything unresolvable; returns warnings. */
function validateRules(def: ModuleDef, wfs: Workflow[]): string[] {
  const warns: string[] = [];
  const entityOf = (model: string) => def.entities.find((e) => e.model === model);
  // Every model that is some workflow's subject, with its machine.
  const subjects = new Map(wfs.map((w) => [w.subject, w]));

  for (const wf of wfs) {
    const subject = entityOf(wf.subject)!;
    const fields = normalizeEntityFields(subject, resolveRelationLabels(def));
    const fieldOf = (n: string) => fields.find((f) => f.name === n);

    for (const t of wf.transitions) {
      const at = `${wf.name}.${t.action}`;

      for (const name of t.pre?.requireFields ?? []) {
        if (!fieldOf(name)) throw new Error(`${at}.pre.requireFields: "${name}" is not a field of ${wf.subject}`);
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
          throw new Error(`${at}.pre.relatedState: "${r.relation}" targets another module — use English`);
        }
        const target = entityOf(nf.relation!);
        if (!target) throw new Error(`${at}.pre.relatedState: unknown target ${nf.relation}`);
        const legal = stateValuesOf(def, target, subjects);
        for (const v of r.in) {
          if (!legal.includes(v)) {
            throw new Error(`${at}.pre.relatedState: "${v}" is not a state of ${target.model} (${legal.join(', ')})`);
          }
        }
      }
      for (const name of t.post?.stamp ?? []) {
        const nf = fieldOf(name);
        if (!nf) throw new Error(`${at}.post.stamp: "${name}" is not a field of ${wf.subject}`);
        if (nf.type !== 'datetime') throw new Error(`${at}.post.stamp: "${name}" is ${nf.type} — stamp needs datetime`);
      }
      for (const c of t.post?.cascade ?? []) {
        validateCascade(def, wf, t.action, c, subjects);
      }
    }
  }
  return warns;
}
```

- [ ] **Step 2: Write `stateValuesOf` and `validateCascade`**

`validateCascade` is where the correctness win lives — it makes the dropped-history-row bug unrepresentable:

```ts
/** The state vocabulary of a model: its workflow's states when it is a
 *  subject, else the values of its authored `status` enum. */
function stateValuesOf(def: ModuleDef, entity: EntityDef, subjects: Map<string, Workflow>): string[] {
  const wf = subjects.get(entity.model);
  if (wf) return wf.states;
  const raw = entity.fields['status'];
  if (raw === undefined) return [];
  return normalizeField('status', raw).values ?? [];
}

function validateCascade(
  def: ModuleDef, wf: Workflow, action: string, c: CascadeRule, subjects: Map<string, Workflow>,
): void {
  const at = `${wf.name}.${action}.post.cascade`;
  const target = def.entities.find((e) => e.model === c.entity);
  if (!target) throw new Error(`${at}: "${c.entity}" is not a model of this def`);

  // The FK back to the subject, derived when unambiguous.
  const targetFields = normalizeEntityFields(target, resolveRelationLabels(def));
  const backRefs = targetFields.filter((f) => f.type === 'relation' && f.relation === wf.subject);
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
  const legal = stateValuesOf(def, target, subjects);
  for (const s of [...c.from, c.to]) {
    if (!legal.includes(s)) throw new Error(`${at}: "${s}" is not a state of ${c.entity} (${legal.join(', ')})`);
  }

  if (targetWf) {
    // Writing another workflow's state MUST record history, and MUST be a move
    // that workflow actually allows — otherwise a row's state moves with
    // nothing on record explaining it, which is the audit hole the workflow
    // exists to close.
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
    if (c.field) throw new Error(`${at}.field: ${c.entity} is a workflow subject — its column is always "state"`);
  } else {
    const col = c.field ?? 'status';
    if (!targetFields.some((f) => f.name === col)) {
      throw new Error(`${at}.field: "${col}" is not a field of ${c.entity}`);
    }
    if (c.action) throw new Error(`${at}.action: ${c.entity} has no workflow — there is no history to write`);
  }
}
```

- [ ] **Step 3: Call it from `validateWorkflows`**

At the end of `validateWorkflows`, alongside the existing storefront call:

```ts
  warnings.push(...validateRules(def, normalizeWorkflows(doc)));
```

- [ ] **Step 4: Prove the validator rejects a bad cascade**

Temporarily add to `template/modules/gym.workflow.json`, on `classSchedule`'s `complete` transition:

```jsonc
"post": { "cascade": [{ "entity": "Booking", "from": ["BOOKED"], "to": "NO_SHOW" }] }
```

Run: `cd tools/modctl && bun src/cli.ts gen gym --check --root=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym`
Expected: fails with `classSchedule.complete.post.cascade: Booking is the subject of workflow "bookingFlow" — set "action" so the transition history is recorded`.

Now add `"action": "markNoShow"` — expected: passes. Change it to `"action": "attend"` — expected: fails with `"attend" BOOKED -> NO_SHOW is not a transition of "bookingFlow"`. Revert the JSON to its committed state afterwards (`git checkout template/modules/gym.workflow.json`).

- [ ] **Step 5: Commit**

```bash
git add tools/modctl/src/gen/workflow.ts
git commit -m "feat(gen): validate rule keys against def"
```

---

### Task 3: `rules.ts` emitter + service dispatch (`requireNote` only)

Deliberately one key: this task changes the service's execution path, which is the riskiest edit in the phase. Proving it with the simplest rule keeps the blast radius small. Task 4 adds the other five as pure additions.

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts`

**Interfaces:**
- Produces: `emitWorkflowRules(def, wf): EmitFile` at `api/src/<mod>/workflows/<wf>.rules.ts`, exporting `preRules` and `postRules` — both `Partial<Record<<Wf>Action, (ctx: <Wf>Ctx) => Promise<void>>>`. `emitWorkflowService` imports and dispatches them.

- [ ] **Step 1: Write the emitter**

```ts
/** `[gen]` compiled pre/postconditions. Never hand-edited, never contains
 *  custom logic — the English half lives in seams/<wf>.guards.ts. Emitted for
 *  every workflow, with empty maps when the JSON declares no keys, so the
 *  service's shape never varies. */
function emitWorkflowRules(def: ModuleDef, wf: Workflow): EmitFile {
  const wfPascal = pascalCase(wf.name);
  const wfKebab = kebabCase(wfPascal);
  const machineVar = `${wf.name}Machine`;

  const preBodies: string[] = [];
  const postBodies: string[] = [];
  for (const t of wf.transitions) {
    const lines = [...renderRequireNote(t)];
    if (lines.length > 0) {
      preBodies.push(
        `  ${t.action}: async (ctx: ${wfPascal}Ctx): Promise<void> => {\n${lines.join('\n')}\n  },`,
      );
    }
  }

  const needsBadRequest = preBodies.length > 0;
  const dispatchType = `Partial<Record<${wfPascal}Action, (ctx: ${wfPascal}Ctx) => Promise<void>>>`;
  const map = (entries: string[]) => (entries.length > 0 ? `{\n${entries.join('\n')}\n}` : '{}');

  const contents =
    (needsBadRequest ? `import { BadRequestException } from '@nestjs/common';\n` : '') +
    `import type { ${wfPascal}Action, ${wfPascal}Ctx } from './${wfKebab}.machine';\n\n` +
    `/** Compiled from the "pre"/"post" keys in template/modules/${def.name}.workflow.json.\n` +
    ` *  Regenerated every run — put hand-written logic in ../seams/${wfKebab}.guards.ts. */\n` +
    `export const preRules: ${dispatchType} = ${map(preBodies)};\n\n` +
    `export const postRules: ${dispatchType} = ${map(postBodies)};\n`;

  return { path: `api/src/${def.name}/workflows/${wfKebab}.rules.ts`, contents };
}

/** `requireNote` — 21 uses across the catalog, the single most repeated rule. */
function renderRequireNote(t: WorkflowTransition): string[] {
  const rule = t.pre?.requireNote;
  if (rule === undefined) return [];
  const message = typeof rule === 'string' ? rule : `A note is required to ${t.action} this record`;
  return [
    `    if (!ctx.note?.trim()) {`,
    `      throw new BadRequestException(${JSON.stringify(message)});`,
    `    }`,
  ];
}
```

`machineVar` is unused for now — omit the binding until Task 4's `cascade` needs it, so this compiles clean.

- [ ] **Step 2: Register it in `emitApi`**

Find where `emitWorkflowMachine`/`emitWorkflowController`/`emitWorkflowService` are pushed for each workflow and add `emitWorkflowRules(def, wf)` alongside.

- [ ] **Step 3: Wire the dispatch into `emitWorkflowService`**

Add to `importLines`:

```ts
    `import { preRules, postRules } from './${wfKebab}.rules';`,
```

Then change the apply body — the two new lines bracket the existing guard/effect calls:

```ts
// before                                  // after
`      await guards[action]?.(ctx);\n`     `      await preRules[action]?.(ctx);\n` +
                                           `      await guards[action]?.(ctx);\n`
`      await effects[action]?.({ ...ctx, row: updated });\n`
                                        →  `      await postRules[action]?.({ ...ctx, row: updated });\n` +
                                           `      await effects[action]?.({ ...ctx, row: updated });\n`
```

The final re-read must now also trigger when a post-rule ran, since `stamp`/`cascade` write to the subject:

```ts
// before: `return effects[action] ? (await tx.${accessor}.findUnique({ where: { id } }))! : updated;`
// after:
`      return postRules[action] || effects[action]\n` +
`        ? (await tx.${accessor}.findUnique({ where: { id } }))!\n` +
`        : updated;\n`
```

- [ ] **Step 4: Pilot on workforce — add the key**

In `template/modules/workforce.workflow.json`, on `leaveApproval`'s `reject` transition, add `pre` and **delete** its `guard` string (the English is now fully expressed by the key):

```jsonc
{ "action": "reject", "from": "SUBMITTED", "to": "REJECTED", "roles": "ADMIN",
  "pre": { "requireNote": "A note explaining the rejection is required" } }
```

Delete `guardReject` from `template/modules/workforce.defaults/api/src/workforce/seams/leave-approval.seams.ts`, keeping `guardSubmit` and `effectApprove`.

- [ ] **Step 5: Verify**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
bun src/cli.ts gen workforce
rm -f /Volumes/dev/chi/CodeCraftStarter/apps/api/src/workforce/seams/leave-approval.seams.ts
bun src/cli.ts gen workforce
cd /Volumes/dev/chi/CodeCraftStarter/apps/api && bun run prisma:generate >/dev/null && bunx tsc --noEmit
```
Expected: `tsc` exit 0. Then read `apps/api/src/workforce/workflows/leave-approval.rules.ts` and confirm `preRules.reject` throws the authored message, and that `leave-approval.service.ts` calls `preRules[action]?.(ctx)` immediately before `guards[action]?.(ctx)`.

- [ ] **Step 6: Commit**

```bash
git add tools/modctl/src/gen/emit/api.ts template/modules apps/
git commit -m "feat(gen): rules.ts emitter + requireNote"
```

---

### Task 4: The remaining five keys

**Files:**
- Modify: `tools/modctl/src/gen/emit/api.ts`

**Interfaces:**
- Consumes: Task 3's `emitWorkflowRules` shape; `normalizeEntityFields`/`resolveRelationLabels` from `../fields`.
- Produces: `renderRequireFields`, `renderRange`, `renderRelatedState` (pre); `renderStamp`, `renderCascade` (post) — each `(def, wf, t) => string[]`.

- [ ] **Step 1: Extend the body builder**

```ts
    const preLines = [
      ...renderRequireNote(t),
      ...renderRequireFields(def, wf, t),
      ...renderRange(def, wf, t),
      ...renderRelatedState(def, wf, t),   // DB reads last — cheap checks first
    ];
    const postLines = [...renderStamp(wf, t), ...renderCascade(def, wf, t)];
```

- [ ] **Step 2: The two remaining precondition renderers**

```ts
function renderRequireFields(def: ModuleDef, wf: Workflow, t: WorkflowTransition): string[] {
  const out: string[] = [];
  for (const name of t.pre?.requireFields ?? []) {
    const msg = `${label(name)} is required before you can ${t.action} this ${labelOf(wf.subject)}`;
    out.push(
      `    if (ctx.row.${name} === null || ctx.row.${name} === undefined || ctx.row.${name} === '') {`,
      `      throw new BadRequestException(${JSON.stringify(msg)});`,
      `    }`,
    );
  }
  return out;
}

function renderRange(def: ModuleDef, wf: Workflow, t: WorkflowTransition): string[] {
  const out: string[] = [];
  for (const r of t.pre?.range ?? []) {
    const bounds: string[] = [];
    if (r.min !== undefined) bounds.push(`ctx.row.${r.field} < ${r.min}`);
    if (r.max !== undefined) bounds.push(`ctx.row.${r.field} > ${r.max}`);
    const range = r.min !== undefined && r.max !== undefined
      ? `between ${r.min} and ${r.max}`
      : r.min !== undefined ? `at least ${r.min}` : `at most ${r.max}`;
    const msg = r.message ?? `${label(r.field)} must be ${range}`;
    out.push(
      `    if (${bounds.join(' || ')}) {`,
      `      throw new BadRequestException(${JSON.stringify(msg)});`,
      `    }`,
    );
  }
  return out;
}
```

- [ ] **Step 3: `relatedState` — the one that reads the DB**

It selects the target's `labelFields` so the generated message names the row, matching the quality of the hand-written messages it replaces:

```ts
function renderRelatedState(def: ModuleDef, wf: Workflow, t: WorkflowTransition): string[] {
  const out: string[] = [];
  const fields = normalizeEntityFields(subjectEntityOf(def, wf), resolveRelationLabels(def));
  for (const r of t.pre?.relatedState ?? []) {
    const nf = fields.find((f) => f.name === r.relation)!;
    const target = def.entities.find((e) => e.model === nf.relation)!;
    const accessor = lowerFirst(target.model);
    const col = isWorkflowSubject(def, target.model) ? 'state' : 'status';
    const labels = labelFieldsOf(nf);
    const select = [...labels, col].map((f) => `${f}: true`).join(', ');
    const naming = labels.map((f) => `\${related.${f}}`).join(' ');
    const fallback = `${label(r.relation)} is \${related.${col}}`;
    const msg = r.message
      ? JSON.stringify(r.message)
      : `\`${naming ? `${naming} is \${related.${col}}` : fallback} — must be ${r.in.join(' or ')}\``;
    out.push(
      `    {`,
      `      const related = ctx.row.${r.relation}Id`,
      `        ? await ctx.tx.${accessor}.findUnique({ where: { id: ctx.row.${r.relation}Id }, select: { ${select} } })`,
      `        : null;`,
      `      if (!related) {`,
      `        throw new BadRequestException(${JSON.stringify(`This record has no ${label(r.relation).toLowerCase()}`)});`,
      `      }`,
      `      if (!${JSON.stringify(r.in)}.includes(related.${col})) {`,
      `        throw new ConflictException(${msg});`,
      `      }`,
      `    }`,
    );
  }
  return out;
}
```

Track which exception classes the file uses and emit only those imports (`BadRequestException`, `ConflictException`), matching how `emitService` builds `importLines` conditionally.

- [ ] **Step 4: The two postcondition renderers**

```ts
function renderStamp(wf: Workflow, t: WorkflowTransition): string[] {
  const names = t.post?.stamp ?? [];
  if (names.length === 0) return [];
  const data = names.map((n) => `${n}: new Date()`).join(', ');
  return [
    `    await ctx.tx.${lowerFirst(wf.subject)}.update({ where: { id: ctx.row.id }, data: { ${data} } });`,
  ];
}

function renderCascade(def: ModuleDef, wf: Workflow, t: WorkflowTransition): string[] {
  const out: string[] = [];
  for (const c of t.post?.cascade ?? []) {
    const target = def.entities.find((e) => e.model === c.entity)!;
    const targetWf = workflowOf(def, c.entity);           // the other machine, or undefined
    const accessor = lowerFirst(target.model);
    const fk = `${c.via ?? lowerFirst(wf.subject)}Id`;
    const col = targetWf ? 'state' : (c.field ?? 'status');
    const where = `{ ${fk}: ctx.row.id, ${col}: { in: ${JSON.stringify(c.from)} } }`;

    if (!targetWf) {
      out.push(`    await ctx.tx.${accessor}.updateMany({ where: ${where}, data: { ${col}: ${JSON.stringify(c.to)} } });`);
      continue;
    }
    // Workflow subject: settle in bulk AND write the history rows. A nested
    // apply() would open a second transaction and re-check guards that do not
    // apply to a bulk settle, so the rows are inserted directly here.
    const historyAccessor = lowerFirst(`${pascalCase(targetWf.name)}Transition`);
    const note = c.note
      ? '`' + c.note.replace(/\{note\}/g, '${ctx.note?.trim() ?? ""}').replace(/\{subject\}/g, '${ctx.action}') + '`'
      : 'null';
    out.push(
      `    {`,
      `      const settled = await ctx.tx.${accessor}.findMany({ where: ${where}, select: { id: true, ${col}: true } });`,
      `      if (settled.length > 0) {`,
      `        await ctx.tx.${accessor}.updateMany({ where: ${where}, data: { ${col}: ${JSON.stringify(c.to)} } });`,
      `        await ctx.tx.${historyAccessor}.createMany({`,
      `          data: settled.map((row) => ({`,
      `            ${lowerFirst(target.model)}Id: row.id,`,
      `            from: row.${col},`,
      `            to: ${JSON.stringify(c.to)},`,
      `            action: ${JSON.stringify(c.action)},`,
      `            actorId: ctx.actor.id,`,
      `            note: ${note},`,
      `          })),`,
      `        });`,
      `      }`,
      `    }`,
    );
  }
  return out;
}
```

- [ ] **Step 5: Pilot on gym — the hardest case**

Replace `class-schedule.seams.ts`'s `guardCancel`, `effectComplete` and `effectCancel` with keys in `template/modules/gym.workflow.json`:

```jsonc
{ "action": "complete", "from": "IN_PROGRESS", "to": "COMPLETED", "roles": "ADMIN",
  "post": { "cascade": [{ "entity": "Booking", "from": ["BOOKED"], "to": "NO_SHOW",
                          "action": "markNoShow", "note": "Auto-marked when the class was completed." }] } },
{ "action": "cancel", "from": ["SCHEDULED", "IN_PROGRESS"], "to": "CANCELLED", "roles": "ADMIN",
  "pre": { "requireNote": "A note with the reason the class is off is required" },
  "post": { "cascade": [{ "entity": "Booking", "from": ["BOOKED"], "to": "CANCELLED",
                          "action": "cancel", "note": "Class cancelled: {note}" }] } }
```

Keep `guardBegin` (a time window — English, no key covers it) and its `guard` string.

- [ ] **Step 6: Verify**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
G=/Volumes/dev/chi/CodeCraftStarter/gen-projects/gym
bun src/cli.ts gen gym --root=$G
rm -f $G/api/src/gym/seams/class-schedule.seams.ts && bun src/cli.ts gen gym --root=$G
cd $G/api && bun run prisma:generate >/dev/null && bunx tsc --noEmit
```
Expected: exit 0. Read `$G/api/src/gym/workflows/class-schedule.rules.ts` and confirm the cancel cascade writes both the `booking.updateMany` and the `bookingFlowTransition.createMany`, with `from: row.state` (the real prior state, not a literal).

- [ ] **Step 7: Commit**

```bash
git add tools/modctl/src/gen/emit/api.ts template/modules
git commit -m "feat(gen): range, relatedState, stamp, cascade rules"
```

---

### Task 5: `labels` vocabulary (web)

**Files:**
- Modify: `tools/modctl/src/gen/workflow.ts` (schema + validation)
- Modify: `tools/modctl/src/gen/emit/web.ts` (`emitColumns`, ~line 918)

**Interfaces:**
- Produces: top-level `labels?: Record<string, Record<string, LabelRule | string>>` on `WorkflowDoc`, where `LabelRule = { tone?: Record<string, string>; bands?: Band[]; money?: { currency?: string; precision?: number } }` and `Band = { lt?: number; text: string; tone: string }`. `ModulePresentation` gains `labels`.

- [ ] **Step 1: Schema + validation**

```ts
const BandSchema = z.strictObject({
  lt: z.number().optional(),
  text: z.string().min(1),
  tone: z.enum(['default', 'secondary', 'destructive', 'outline']),
});
const LabelRuleSchema = z.union([
  z.string().min(1),                                    // English → [owned] seam
  z.strictObject({
    tone: z.record(z.string(), z.enum(['default', 'secondary', 'destructive', 'outline'])).optional(),
    text: z.record(z.string(), z.string()).optional(),
    bands: z.array(BandSchema).min(1).optional(),
    money: z.strictObject({ currency: z.string().min(1).optional(), precision: z.number().int().min(0).max(4).optional() }).optional(),
  }),
]);
```

Add `labels: z.record(z.string(), z.record(z.string(), LabelRuleSchema)).optional()` to `WorkflowDocSchema`. Validation: the entity is a model of the def; the field exists on it; `tone` only on an `enum` field (or the generated `state` column); `bands` only on `int`/`money`; `money` only on `money`; every `tone` key is a real enum value (`*` allowed as the fallback).

- [ ] **Step 2: Emit into the columns file**

In `emitColumns`, where a seam-labelled column is currently rendered, a structured rule renders inline instead — no seam import, no `[owned]` file. Enum text humanizes `SCREAMING_SNAKE` → `Title Case` unless `text` overrides it:

```tsx
// tone rule, emitted inline into the columns file
cell: ({ row }) => {
  const value = row.original.status;
  const TONES: Record<string, string> = { ACTIVE: 'default', SUSPENDED: 'destructive' };
  const TEXT: Record<string, string> = {};
  const text = TEXT[value] ?? value.toLowerCase().split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return <Badge variant={(TONES[value] ?? 'secondary') as 'default'}>{text}</Badge>;
},
```

For `bands`, emit the ordered `lt` chain with `{value}` interpolated into `text`; the final entry (no `lt`) is the fallback. A **string** rule keeps today's behavior exactly: import the named seam from `../seams/<mod>.seams` and call it with `row.original`.

- [ ] **Step 3: Pilot + verify**

Add to `template/modules/storemarket.workflow.json`:

```jsonc
"labels": {
  "Listing": { "stock": { "bands": [
    { "lt": 1,  "text": "Out of stock",      "tone": "destructive" },
    { "lt": 10, "text": "Low · {value}",     "tone": "secondary" },
    {           "text": "{value} in stock",  "tone": "default" }
  ] } }
}
```

Delete `stockLabel` from `template/modules/storemarket.defaults/web/src/modules/storemarket/seams/storemarket.seams.ts` (it becomes an empty file — that is fine and expected; Task 6 stops emitting it).

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
M=/Volumes/dev/chi/CodeCraftStarter/gen-projects/market
bun src/cli.ts gen storemarket --root=$M
rm -f $M/web/src/modules/storemarket/seams/storemarket.seams.ts && bun src/cli.ts gen storemarket --root=$M
cd $M/web && bunx tsc --noEmit
```
Expected: exit 0, and `listing.columns.tsx` renders the bands inline with no seam import.

- [ ] **Step 4: Commit**

```bash
git add tools/modctl/src/gen/workflow.ts tools/modctl/src/gen/emit/web.ts template/modules
git commit -m "feat(gen): declarative label rules"
```

---

### Task 6: Scaffold only what English still needs

**Files:**
- Modify: `tools/modctl/src/gen/emit/scaffold.ts`
- Modify: `tools/modctl/src/commands/doctor.ts`
- Modify: `tools/modctl/src/gen/emit/api.ts` (seams import name)

- [ ] **Step 1: Rename the workflow seam file to `<wf>.guards.ts`**

In `scaffold.ts`: `seams/${wfKebab}.seams.ts` → `seams/${wfKebab}.guards.ts`. In `emitWorkflowService`: `'../seams/${wfKebab}.seams'` → `'../seams/${wfKebab}.guards'`. The name now says what the file holds, and distinguishes it from `rules.ts` at a glance.

- [ ] **Step 2: Only scaffold for transitions that still carry English**

The stub list already derives from `t.guard`/`t.effect`; confirm a transition whose English was deleted in favour of keys contributes no stub, and that a workflow with **no** English emits no `guards.ts` at all.

- [ ] **Step 3: Retire `*.seams.contract.md`**

Stop emitting both the api and web contract files — the English now lives verbatim above each stub and in the machine const, and a third copy can only disagree. Delete the two emitter functions and their `files.push` calls, and remove the contract references from the seam file headers.

- [ ] **Step 4: Doctor**

Point the seams check at `seams/<wf>.guards.ts`. Add to the shippable checklist: every transition is either fully structured or has English with an implementation.

- [ ] **Step 5: Verify + commit**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl && bun src/cli.ts doctor gym && bun src/cli.ts doctor workforce
git add tools/modctl/src template/modules
git commit -m "refactor(gen): guards.ts naming, drop contract md"
```

---

### Task 7: Migrate the catalog

**Files:**
- Modify: all 15 `template/modules/*.workflow.json`
- Modify: `template/modules/*.defaults/**/seams/*`

- [ ] **Step 1: Migrate module by module**

For each of the 15 workflow docs, using the catalogued taxonomy: convert every guard/effect matching one of the six keys, **delete** the corresponding function from the defaults seam file, and leave everything else untouched — both the English string in the JSON and the function body, moved verbatim, never regenerated.

Expected conversions: `requireNote` ×21, `requireFields` ×5, `range` ×3, `relatedState` ×6, `stamp` ×7, `cascade` ×14. Known residue that must stay English: time windows (gym `guardBegin`, realty `guardExpire`, storeb2b `guardSubmit`), count-vs-limit (school capacity, restaurant has-lines, b2b has-quotes, storemarket open-orders), workforce's overlap query, restaurant's `effectSettle` aggregate, uber's counter increment, storemarket's email regex, and all of amazonstore's checkout/compute seams.

- [ ] **Step 2: Sweep, sequentially**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
R=/Volumes/dev/chi/CodeCraftStarter/gen-projects
for pair in airbnb:airbnb b2b:storeb2b clinic:clinic cloud:cloud delivery:delivery ecommerce:ecommerce \
            events:events gym:gym market:storemarket realty:realty restaurant:restaurant school:school \
            shop:amazonstore uber:uber; do
  p="${pair%%:*}"; m="${pair##*:}"
  bun src/cli.ts gen "$m" --root="$R/$p" >/dev/null 2>&1
  find "$R/$p/api/src/$m/seams" "$R/$p/web/src/modules/$m/seams" -name "*.seams.ts" -o -name "*.contract.md" 2>/dev/null | xargs rm -f
  bun src/cli.ts gen "$m" --root="$R/$p" >/dev/null 2>&1
  printf "%-11s %s\n" "$p" "$(bun src/cli.ts gen "$m" --check --root=$R/$p 2>&1 | grep -oE '^[0-9]+ file.*warning\(s\)\.')"
done
```
Expected: every line `0 file(s) would change; 0 would be removed`.

- [ ] **Step 3: Typecheck both sides of every project, sequentially**

```bash
R=/Volumes/dev/chi/CodeCraftStarter/gen-projects
for pair in airbnb:airbnb b2b:storeb2b clinic:clinic cloud:cloud delivery:delivery ecommerce:ecommerce \
            events:events gym:gym market:storemarket realty:realty restaurant:restaurant school:school \
            shop:amazonstore uber:uber; do
  p="${pair%%:*}"
  cd "$R/$p/api" && bun run prisma:generate >/dev/null 2>&1 && bunx tsc --noEmit > /tmp/a.out 2>&1; ac=$?
  cd "$R/$p/web" && bunx tsc --noEmit > /tmp/w.out 2>&1; wc_=$?
  printf "%-11s api=%d web=%d TS2307=%s\n" "$p" $ac $wc_ \
    "$(( $(grep -c TS2307 /tmp/a.out) + $(grep -c TS2307 /tmp/w.out) ))"
done
```
Expected: every project `api=0 web=0 TS2307=0`.

- [ ] **Step 4: `apps/` + doctor + proof suite**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
for m in factory todo workforce; do bun src/cli.ts gen $m >/dev/null 2>&1; done
cd /Volumes/dev/chi/CodeCraftStarter/apps/api && bun run prisma:generate >/dev/null && bunx tsc --noEmit && cd ../web && bunx tsc --noEmit
cd /Volumes/dev/chi/CodeCraftStarter/tools/modctl
for m in airbnb amazonstore clinic cloud delivery ecommerce events factory gym realty restaurant school storeb2b storemarket todo uber workforce; do
  printf "%-12s %s\n" "$m" "$(bun src/cli.ts doctor $m 2>&1 | tail -1)"
done
for t in roundtrip roundtrip-prisma dispatch shared removal; do printf "%-18s exit=%s\n" "$t" "$(bun test/$t.ts >/dev/null 2>&1; echo $?)"; done
```
Expected: both `apps/` sides exit 0, all 17 doctors `OK`, all 5 proof scripts exit 0.

- [ ] **Step 5: Count what actually happened**

```bash
cd /Volumes/dev/chi/CodeCraftStarter/template/modules
echo "remaining guard/effect fns: $(grep -h '^export async function' */api/src/*/seams/*.guards.ts 2>/dev/null | wc -l)"
echo "seam files left:            $(ls */api/src/*/seams/*.guards.ts 2>/dev/null | wc -l)"
echo "modules with zero seams:    $(comm -23 <(ls -d *.defaults | sed 's/.defaults//' | sort) <(ls */api/src/*/seams/*.guards.ts 2>/dev/null | cut -d. -f1 | sort -u) | tr '\n' ' ')"
```
Record the real numbers in the execution record — do not restate the spec's estimate as if it were measured.

- [ ] **Step 6: Commit**

```bash
cd /Volumes/dev/chi/CodeCraftStarter
git add template/modules && git commit -m "refactor(modules): migrate guards to rule keys"
git add -A apps/ && git commit -m "chore(apps): regen with compiled rules"
```

---

## Execution record (2026-08-04)

Executed inline, Tasks 1–4, 6, 7. **Task 5 (`labels`) was NOT done** — see
"Not done" below. Tasks were reordered T6 → T7 → T5 so the seam rename landed
before the catalog migration, avoiding renaming the same files twice.

Commits: `d825bd5` (types+schemas), `616522f` (validation), `1e413b4`
(rules.ts + requireNote), `155f669` (five remaining keys), `a9f57d7`
(guards.ts naming, contract.md retired), `ba438be` (21 note guards),
`7d40486` (migration), plus `fix(gen): requireFields names the relation`.

**Green:** 14 gen-projects × both sides + `apps/` = 30 `tsc` runs, all exit 0,
zero errors. All 17 modules `doctor` OK. All 5 proof scripts exit 0. Every
project's second `--check`: `0 would change; 0 would be removed`.

**Measured, not estimated** — rule keys now in the JSONs:

| key | uses |
|---|---:|
| `requireNote` | 23 |
| `stamp` | 3 |
| `cascade` | 2 |
| `requireFields` | 1 |
| `relatedState` | 1 |
| **total keys** | **30** |
| English `guard` remaining | 37 |
| English `effect` remaining | 23 |

Hand-written guard/effect functions: **85 → 60**. gym's `class-schedule`
guards went 91 → 29 lines, keeping only the time-window guard.

**The spec's "~49 of 80" estimate was optimistic.** 30 conversions landed, not
49. The gap is that many catalog guards *combine* a key-expressible check with
something else in one function (a note check plus a count, a stamp plus a
counter increment), and a partially-convertible function has to stay English
until the whole body is covered. Converting those means splitting bodies by
hand — real work, deliberately not rushed at the end of a long session.

**Two findings:**

1. **`requireFields` must name the RELATION, not the FK.** The validator
   caught `driverId` is not a field of `Trip` — `driver` is. The emitter now
   maps a relation to its FK column (`ctx.row.driverId`) while the author
   writes `driver`. Found because the validator did its job.
2. **Retired `contract.md` files are `[owned]`,** so the removal pass reports
   them and refuses to delete — same hand-deletion step the Phase 2 seams
   move needed. Cleared across all projects.

**Verified by construction, not just by eye:** seven adversarial cases against
`validateCascade` all produce precise errors and exit 1 — missing `action` on a
workflow subject, an action that isn't a legal transition of the target
machine, an unknown state, `field` on a workflow subject, an unrelated entity,
and a non-datetime `stamp` target. The generated gym cascade writes both the
`updateMany` and the `bookingFlowTransition.createMany`, with
`from: settledRow.state` reading the real prior state.

### Task 5 (`labels`) — done in a follow-up pass

Commits: `1ce85a7` (vocabulary), `refactor(modules): enum label seams to tone rules`.

`labels` is a top-level doc key, `entity -> field -> rule | English`. Three
structured forms — `tone` (enum/state value → Badge tone, with optional `text`
overrides and a `*` fallback), `bands` (ordered `lt` thresholds for int/money,
`{value}` the only placeholder), `money` (currency symbol + precision) — are
compiled straight into the `[gen]` columns file with **no seam import**. An
English string keeps the old seam path unchanged. A structured rule for a field
deletes that field's seam entry, so a seam can never sit there with no call site.

`validateLabels` closes the footgun the `<field>Label` naming convention had:
the entity and field must exist, the rule kind must suit the field's type
(`bands` on a string is an error), and every `tone`/`text` key must be a real
enum value. Previously a misnamed seam silently never ran while doctor still
reported the module shippable.

Converted: storemarket `stockLabel` → `bands`; gym, restaurant and clinic
enum labels → `tone`. **All four of those web seam files were deleted
outright** — the modules now declare no web seams at all.

| | before | after |
|---|---:|---:|
| web seam files | 14 | **10** |
| label functions | 25 | **20** |

**Not done (carry-forward):**

- **~20 label seams still hand-written.** Roughly half are convertible with
  the shipped vocabulary (the remaining `statusLabel` family, more money
  fields) and were left only for lack of session budget — each needs its tone
  map read from the existing code rather than guessed. The rest genuinely
  cannot be: airbnb's `ratingLabel` (star glyph repetition) and delivery's
  `ratingTenthsLabel` (divide-by-10) need arithmetic; cloud's `typeLabel`
  needs string splitting; `publicAccessLabel` is a boolean, not an enum;
  factory's `completedQtyLabel`, todo's `dueDateLabel` and airbnb's
  `checkOutDateLabel` are cross-field. All correctly stay English.
- **The remaining 60 guard/effect functions**, of which a meaningful minority
  are partially key-expressible and need their bodies split by hand.
- **Phase 3b** — `modctl fill`, the adversarial gate, and the diagram
  rendering the keys.

## Self-review record

- **Spec coverage:** all six keys ✓ (Tasks 1–4); `pre`/`post` grouping ✓; fixed dispatch order ✓ (Task 3 Step 3); `rules.ts` `[gen]` / `guards.ts` `[owned]` split ✓ (Tasks 3, 6); cascade history mandatory for workflow subjects, proven legal against the target machine ✓ (Task 2 Step 2 — the phase's correctness win); derived messages interpolating `labelFields` ✓ (Task 4 Step 3); `labels` tone/bands/money ✓ (Task 5); contract.md retired ✓ (Task 6 Step 3); residue moved verbatim, never regenerated ✓ (Task 7 Step 1).
- **Not in this plan, by design:** `modctl fill` and the adversarial gate are Phase 3b; the diagram rendering the keys is deferred with them (the machine const carries them from Task 3, so the diagram change is additive and needs no rework).
- **Type consistency:** `PreRules`/`PostRules`/`CascadeRule`/`RangeRule`/`RelatedStateRule` and the `render*` signatures `(def, wf, t) => string[]` are used identically in Tasks 1–4.
- **Known risk, accepted:** `renderRelatedState` assumes the FK column is `<relation>Id`, which matches every relation the generator emits today. A relation whose FK is named otherwise would fail `tsc` loudly at Task 7's sweep rather than silently — acceptable, and the sweep is where it would surface.
