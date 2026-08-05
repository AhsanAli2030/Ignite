# Declarative rules, module layout & `modctl fill` — design

Approved 2026-08-04. Three sequenced changes to the generator
(`tools/modctl/src/gen/`): the writer learns to **remove** stale output, the
generated module tree gets a **four-zone layout**, and the workflow JSON gains
a **zero-expression rule vocabulary** whose residue stays English and is
LLM-filled once by `modctl fill`, committed as `[owned]` source. Together they
make "regenerate a module from its definitions" literal: def + JSON (+ an
authored seed) are the only hand-written artifacts for most modules.

## Decisions (user-approved)

1. **Goal: zero hand-written seams where possible.** The `.defaults/` seam
   files stop being hand-written source — structured keys replace the
   repeated ~60%, `fill` writes the English residue. Seeds stay authored;
   no seed-driven verification.
2. **English is the authoring surface for custom logic.** Structured keys for
   the repeated shapes (deterministic, no LLM); English strings for the rest
   (LLM-compiled once, committed). Both live on the same transition.
3. **Vocabulary bucket: zero-expression + cascade** — names and literals
   only; no operators, no paths, no field-to-field comparisons. `pattern`
   and `counter` were considered and dropped (one catalog use each — below
   the repo's third-repeat bar). Honest coverage: ~49 of 80 guard/effect
   functions, ~15 of 25 web labels. No module reaches zero English.
4. **`fill` is deterministic and provider-agnostic** (corrected 2026-08-05;
   originally specified as an API-calling step with an adversarial second
   call). It computes the missing implementations and emits briefs; the agent
   invoking it supplies the model. Gate = exit code, then the existing tsc +
   doctor + drift checks.
5. **Web labels: seam names die.** `EntityDef.seams: string[]` is retired;
   per-field label rules live in the JSON. Kills the `<field>Label`
   misnaming footgun (a rule names a real field or validation fails).
6. **Four zones** per module side: `crud/` `workflows/` (regenerated),
   `seams/` (scaffolded once, tracked), `custom/` (never touched).
7. **Sequencing: removal → restructure → vocabulary + fill.** Both later
   phases delete files; the deleter is built once, first.
8. **Two-file rule split**: `[gen]` `<wf>.rules.ts` holds compiled
   deterministic pre/postconditions; `[owned]` `seams/<wf>.guards.ts` holds
   the English-derived ones. Fixed dispatch order, not configurable.
9. **`custom/` is wired, not tolerated**: every module ships
   `custom/<mod>.custom.module.ts` (`[owned]`, initially empty),
   **unconditionally** imported by the `[gen]` module file. (Fixes the
   `factory-ops/` orphan pattern: bespoke API code previously had no home
   inside the namespace — see `factory.def.ts`'s header.) Web side: the
   `custom/` dir exists by convention only, unwired until the roadmap's
   custom view block lands.

## The vocabulary

Keys sit on the transition as `pre` / `post` objects, beside the existing
`guard` / `effect` English (which stays for the residue):

```jsonc
{ "action": "accept", "from": "REQUESTED", "to": "ACCEPTED", "roles": "ADMIN",
  "pre":  { "requireFields": ["driverId"],
            "relatedState": { "relation": "driver", "in": ["ACTIVE"] } },
  "post": { "stamp": ["startedAt"] },
  "guard": "residual English, if any — compiled by fill into seams/" }
```

Preconditions (`pre`), checked in this order — no-DB before DB:

| Key | Shape | Meaning / validation |
|---|---|---|
| `requireNote` | `true \| "message"` | Trimmed note non-empty. |
| `requireFields` | `["field", …]` | Subject fields non-null / non-empty / true. Fields must exist on the subject. |
| `range` | `{ field, min?, max?, message? }` | `int`/`money` field within bounds; ≥ 1 bound required. |
| `relatedState` | `{ relation, in: [...], message? }` | Related row's workflow `state` (or authored `status` enum) ∈ set. Relation must exist on the subject; every member of `in` must be a real value. Null FK or missing row fails with its own clear message. |

Postconditions (`post`), applied after the state write + history insert:

| Key | Shape | Meaning / validation |
|---|---|---|
| `stamp` | `["field", …]` | Set `datetime?` fields to now. |
| `cascade` | `{ entity, from: [...], to, action?, field?, note? }` | Bulk-settle related rows (`updateMany` where state ∈ `from`). If the target **is a workflow subject**: `action` required, the `(from→to, action)` triple must be a legal transition of that workflow (validator proves it against the other machine), and matching history rows are written — the audit hole the hand-written versions guard by comment becomes impossible. If not a subject: plain `updateMany` on `field` (default `status`). The FK path is derived like `children.via`; ambiguity requires `via`. `note` allows `{note}` and `{subject}` placeholders only. |

Every key takes an optional `message`; the derived default interpolates
deterministically from what the key already knows (`relatedState` selects the
target's `labelFields`, so "Marcus Bell is SUSPENDED — …" needs no LLM).

Web labels, top-level `labels` in the doc (role-independent, so not inside
`ui` variants):

```jsonc
"labels": {
  "Courier": {
    "status": { "tone": { "ONLINE": "default", "ON_DELIVERY": "secondary",
                          "SUSPENDED": "destructive", "*": "outline" } },
    "stock":  { "bands": [ { "lt": 1,  "text": "Out of stock",     "tone": "destructive" },
                           { "lt": 10, "text": "Low · {value}",     "tone": "secondary" },
                           {           "text": "{value} in stock",  "tone": "default" } ] }
  }
}
```

`tone` maps an enum (text auto-humanized, per-value `text` override, `*`
fallback); `bands` is ordered literal thresholds for `int`/`money`, `{value}`
the only placeholder. Emitted straight into the `[gen]` columns file. Anything
richer (per-row currency, relative dates, cross-field arithmetic) is an English
string per field, filled into `[owned]` `seams/<mod>.labels.ts`.

**The ratchet cap:** no operators, no paths, no field-to-field comparisons —
a rule needing any of those stays English. A new key is only promoted on its
third catalog repeat (first candidate: count-vs-limit, 4 residual uses today).

## Backend layout (per module) — Phase 2

```
api/src/<mod>/
  <mod>.module.ts                        [gen]    pin target (path unchanged); always imports the custom module
  <mod>.schema.ts                        [gen]    zod DTOs — shared type surface
  crud/<entity>.{controller,service}.ts  [gen]    plus checkout.* when a storefront is declared
  workflows/<wf>.machine.ts              [gen]    data: states, transitions, keys + English
  workflows/<wf>.rules.ts                [gen]    compiled pre/post rules — never custom, always emitted per workflow
  workflows/<wf>.{controller,service}.ts [gen]
  seams/<wf>.guards.ts                   [owned]  English-derived guard<Action>/effect<Action> (fill)
  seams/<mod>.compute.ts                 [owned]  computed-field + storefront functions
  custom/<mod>.custom.module.ts          [owned]  empty NestJS module — the wired home for bespoke code
```

Flat inside zones; empty zones are not emitted (`custom/` always is — its
module file is load-bearing). The web tree mirrors it:
`web/src/modules/<mod>/` keeps `<mod>.{api,hooks,schema,nav,erd}.ts` at root,
`crud/` (forms/lists/columns), `workflows/` (machine/actions/dialogs),
`seams/<mod>.labels.ts`, `custom/`. Route files under `app/(app)/<mod>/` do
not move — they are the URLs.

Invariants:

- **`crud/` is closed under the def**: its only owned imports are the
  dispatch points the def declares (`computed`, storefront). A def declaring
  neither has a `crud/` with zero owned imports — doctor checks this.
- **Import treaty** (one-directional): `crud/`+`workflows/` → `seams/`
  (declared names only) + schema; `seams/` → machine types + schema;
  `custom/` → anything; nothing imports `custom/` except the module file's
  one unconditional line.
- **`gen/paths.ts`** is the single authority for every emitted path and every
  cross-file import — the emitters stop knowing paths. (This is what makes
  the restructure safe: `emit/api.ts` + `emit/web.ts` hold hundreds of inline
  path strings today.)

Service dispatch order, fixed, all inside the one `$transaction`:

```
preRules[action] → guards[action] → race-proof state write + history row
→ postRules[action] → effects[action]
```

A module needing custom logic *before* a deterministic post-rule doesn't get
an ordering vocabulary — it skips the key and writes English.

The diagram inspector renders structured keys alongside the English
(deterministic phrasing: "Requires a note", "driver must be ACTIVE") — the
machine's full contract stays visible where people read it.

## `modctl fill <module>` — Phase 3b

**Corrected 2026-08-05.** The original design had `fill` call a model directly
(SDK dependency, API key, adversarial second pass as a second call). That was
wrong: the agentic tool invoking `modctl fill` **already has a model** — it is
the thing reading the output. Embedding an SDK would hard-code one vendor into
a tool whose only job is to describe work, and would make the command unusable
in any other harness.

`fill` is therefore deterministic, offline, and provider-agnostic. It names no
model, imports no SDK, and needs no credentials. It answers one question and
gates on the answer:

- **Computes the expected set** from the same three authored sources the
  emitters read: transitions still carrying English `guard`/`effect`, `labels`
  entries authored as English rather than a rule, and `computed` fields. A name
  it reports is therefore always a name the generated code actually imports.
- **Diffs against what the `seams/` files export**, and emits a self-contained
  brief per gap: the exact file, the exact signature, the English intent
  verbatim, and the notes an implementer needs (transaction semantics, that it
  runs *after* the compiled rules so it must not duplicate them, which Badge
  variants exist).
- **Exit code is the gate** — 0 when complete, 1 when anything is missing —
  so the same command works in a script, in CI, or as the loop condition of an
  agent that writes the files and re-runs it. `--json` emits the briefs
  machine-readably; `--check` lists names only.

Whoever writes the implementation — an agent, a person — is out of scope. The
verification that follows is the existing `tsc` + `doctor` + drift check, not a
second model call.

**Acceptance test:** `fill` over the whole catalog is a no-op. Verified
2026-08-05 — 16 modules, 63 expected implementations, 0 missing.

**Drift detection:** the `[gen]` machine carries the current sentence; the
stamp carries the implemented one; doctor diffs them and flags stale
functions. This replaces `*.seams.contract.md`, which is retired — a third
copy of the sentence that can only disagree.

**Acceptance test for the whole phase:** after migration, `fill` over the
entire catalog is a **no-op** (every residual function already exists,
moved verbatim).

## Stale-output removal (Phase 1)

Scan-based, matching modctl's ledgerless philosophy: within the module's own
namespace dirs (`api/src/<mod>`, `web/src/modules/<mod>`,
`web/src/app/(app)/<mod>`, its prisma schema file), delete any file whose
banner is exactly `[gen]`-with-this-module's-name that the current emit set
no longer contains. `[owned]` files are never auto-deleted — a stale one
(its transition or annotation is gone) is reported by doctor. `[shared]`
files are untouchable. Lives in `writer.ts`, so `module:gen` and gen-projects
get it identically.

## Migration (Phase 3a, after 1 & 2)

Per module, sequentially (gen-projects share one Prisma client — never
verify concurrently): add `pre`/`post`/`labels` to the JSON; delete the ~49
replaced functions from the defaults seam files; **move the residue verbatim**
into the new `seams/` filenames — existing bodies encode schema knowledge
(`@db.Date` expiry semantics, `exactOptionalPropertyTypes` nullability) that
must not be re-rolled by an LLM. Defs drop `seams:[]`; contract.md files are
deleted by the migration (they're `[owned]`, so removal won't). Regen +
`tsc` per module before the next.

Regen stability guarantee, restated for the new world: the restructure is one
large reviewed diff; from then on, regen is byte-stable run-over-run, and a
JSON without keys emits `rules.ts` with empty maps (uniform service shape).

## Honest coverage after migration

| Modules | Residual English functions |
|---|---|
| uber | 1 (trip counter increment) |
| todo, events, clinic, airbnb, school, cloud, workforce | 1–3 each (count-vs-limit, time windows, overlap query, bulk field sets) |
| gym, realty, restaurant, delivery, storeb2b, storemarket | 2–4 each (time windows, rival-accept check, aggregate recompute) |
| amazonstore, factory | substantial (checkout/register glue, ops reporting) — real seams, kept |

## Risks & ceilings

- **Vocabulary creep** is the standing risk; the ratchet cap (no expressions,
  third-repeat promotion) is the fence. Revisit only when it hurts.
- **The adversarial gate is best-effort semantics** — it catches
  wrong-field/dropped-clause drift, not domain misunderstandings neither
  model can see. The committed diff remains the final review surface.
- **Phase 2 churn** is contained by `paths.ts`, but it rewrites both big
  emitters' import strings and moves 21 defaults trees + 14 gen-projects in
  one pass — it must land alone, as pure moves, before any behavior change.
- Unchanged ceilings: one workflow per subject, no timers/system actor, no
  runtime rule engine (keys compile to explicit code, never interpret).
