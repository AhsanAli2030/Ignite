# The Brief's skeleton and two deterministic generators

## Why
After **Approve**, the Spec stage used to have two Sonnet agents spend minutes designing the data model and then the workflows. Each worked one tool call per table or file, from a skeleton read out of the Brief.

The person waited through all of it. Every judgment those agents made was also something the interview already knew, or could decide.

Now the Brief carries those decisions as a compact, checked **skeleton**. Two pure generators turn it into the real manifest entities and workflow files. Approve has the schema and workflows ready at once: about 0.7 s, including a short "Preparing your schema…" reveal.

## Approaches considered
1. **Pre-build with the same agents while the person reads the Brief.** Same quality, but it only moves the wait and spends agent runs on Briefs that change or are abandoned. The user turned it down.
2. **The interviewer writes the full generator JSON into the Brief.** Too verbose for the interviewer to write in every round.
3. **Chosen: a minimal skeleton plus deterministic generators plus a checker.** The skeleton holds the judgment calls (a profile per self-sign-up role, how a row is named, what is part of what, what is worked out, who may act, who hears, what happens by itself). The generators do the routine expansion the agents used to do by hand, with raw generator steps as an escape hatch so nothing is out of reach.

## The pieces
- **The skeleton** (studio/shared/src/brief.ts): optional keys on fields, records, lifecycle moves, plus `actions`, `chat` and `skeleton: 1`. Older Briefs are unchanged.
- **Generator 1, data model** (studio/shared/src/skeleton/schema.ts, `compileSchema`). It produces entities, `api`, `label`, `system` fields, numbering, stamps per state, the note field, profiles with the `user` link (and the sign-up email), computed fields and aggregates, the no-double-booking hook, invariants, attachments, chat and shared rows.
- **Generator 2, workflows** (studio/shared/src/skeleton/workflows.ts, `compileWorkflows`):
  - one state machine per lifecycle: stamps, notes, `onlyBy` guards (other roles still pass), `requires`, inputs, creates, raw steps, notifications to roles or to the person on a relation, and timed moves;
  - procedures from `actions`;
  - a registration per self-sign-up role with a profile;
  - `|system` added to every move another workflow fires.
- **The checker**, in two parts:
  - `checkSkeleton` (studio/shared/src/skeleton/check.ts) checks in the Brief's own words. It is part of `lint()` as blocking "Data model" items, so it covers the Brief page, the patch endpoint, Approve and the interviewer.
  - `compileBrief` (studio/builder/src/skeleton-check.ts) holds the compiled output to the app generator's own `EntitySchema` and `WorkflowFileSchema`. The interviewer's `update_brief` and `finish` report it.
  - If the interviewer can't get its skeleton clean after its retries, it sets `skeleton: 0`, and that Brief goes through the agents as before.
- **The Spec stage** (spec-run.ts `fromSkeleton`):
  - a Brief with `skeleton: 1` that compiles and passes `checkEntity` / `checkWorkflow` skips the schema and workflows agents;
  - the look, the planner, the screens, seed and check run as before;
  - fix rounds go to the editor agent, which is shown the whole spec;
  - anything unusable falls back to the agents.
- **The Brief page** (studio/web/src/components/studio/brief/skeleton.tsx) compiles the skeleton in the browser and draws it with the Spec page's own ERD and workflow viewers, base tables included.

## Measured
WalkiesNearby's real Studio Brief, rewritten as a skeleton (scratch test, `specs/skelwalkies`), was compared with the agent-made `specs/walkiesnearby`:

| | compiled | agents |
|---|---|---|
| entities | 7 | 7 |
| fields | 61 | 60 |
| transitions | 10 | 10 |
| procedures | 2 | 4 |
| notify steps | 10 | 11 |
| numbering | 2 | 2 |
| registrations | 2 | 2 |
| `app:check --scope=data` | 0 errors, 5 warnings | 1 error |

In the Spec stage, the compiled path took 658–732 ms. The full Spec run then passed its check (0 errors), loaded 93 demo rows and planned 46 pages.

The real interviewer, run through the interview bench on two cases (`walkers` and `plumbing`), wrote skeletons. `app:check` found two gaps that the checker now catches or the generator now handles: `{ref}` in a notification title, and a text input stored into an address field. After those fixes, both pass `app:check --strict-behaviour` with 0 errors.

Proving the rules against the live API found these generator bugs, all fixed:
- the overlap rule ran only on direct edits, so it now runs on every write, workflow moves included;
- owners couldn't list the walkers they book, so a role now sees what its records point at and what its actions ask it to pick;
- an action didn't return the row its steps created;
- the overlap claim couldn't set `updatedAt`, so the claimed row now gets a `last<Model>At` stamp.

Two additions came out of the same runs:
- a `rows` key in the skeleton, for per-role row filters;
- a fix in the generator's test harness (tools/modctl `scenarios.ts` and the runtime `test-hooks`): a fresh sign-up in a role that confirms its email now confirms it, then signs in. Before this, every such test failed with a 401, whatever wrote the spec.

After all that, 17 of 38 cases pass. All 10 generic checks pass. Every remaining failure traces to an assumption in the agent-written test cases: list filters that aren't declared, approval setting a rate, the seeded demo walker being approved, and one malformed target. Those are listed for the person and don't block the app.

## Left for later
- Mapping the built-in capabilities (`checkout`, `stay`, `dispatch`, `charge`) from the skeleton. Today they are written as raw `does` steps, or the Brief takes the agent path.
- A Brief-page entry in the table of contents.
- Skeleton edits in the Brief's form editors. The keys are kept on save, but only the interviewer writes them today.

## Round 2: the look and the demo data in the Brief, and the Spec's errors at their root

**The look** keeps today's quality and mechanism: a saved design is reused when it fits 7/10 or better (`matchAppLook`), otherwise it is tailored or designed new by the look agent, with the same distinctness and contrast checks. What changes is when it runs: as soon as the interview is done.
- **LOOK job:** a new job kind. It runs `spec-run --mode prelook` and the worker saves the result into the Brief as `brief.look` (theme, brand, design, art, direction, tokens, and `key = lookKey(brief)`).
- **Approve:** the Spec takes the look as it is while its key still matches the Brief, with the look lane done at once ("From your brief"). If the look job is still running, the Spec waits for it. A Brief edit that changes what the look is made from queues a new look job.
- **Brief page:** the Design section shows the Brief's look, or "Designing your look…" while the job runs.

**The demo data:**
- The interviewer writes `demo.names` (record → field → the business's own values), and the checker holds it to real text fields.
- The Spec writes them to `seed/names.json` and skips the namer agent. `app:autoseed` makes everything else deterministically, and `app:data` loads it.

**The Spec's errors** (from the dailycatchmarket run). Each fixed where it came from, none in the data model:
- **403 on every business read:** the test runner acted as the built-in ADMIN in an app run by an OWNER. Business reads and the default actor now use the app's own manager (`auth.admin`); the test hooks keep ADMIN.
- **"bad target seed-order-3":** a demo row's own id is now accepted.
- **Tests that moved demo rows other tests had already moved:** a new behaviour rule, `shared-demo-row`. It warns in an ordinary check; under `--strict-behaviour`, which is what the Spec stage runs, it goes back to the test writer, whose prompt now says it up front.
- **The wasted fix round:** on the compiled path, findings that don't block the app are listed straight away and never sent back to rework the Brief's data model.
- **A new skeleton key, `needs`:** a move that requires a child list ("confirming an order needs lines") becomes `pre.exists`.

**Measured on a copy of dailycatchmarket's Brief:**
- the look was designed in 112 s before Approve (no saved design fit, so a new one was made);
- the Spec then had the look at once, compiled the schema and workflows in 0.45 s, seeded from the Brief's names with no namer, checked clean, loaded 71 rows and ran no fix round;
- rule proofs: 15 of 19, against 9 of 20 before. The remaining 4 were demo-row cases, which the new rule now sends back.

## Round 3: the look and the full demo data prepared together in the Brief

**One job, two halves in parallel.** When the interview is done, the same job (`spec-run --mode prelook`) runs:
- **the look:** today's path, a saved design at ≥7/10 or a new one;
- **the demo data:** the data model compiled from the skeleton, then `mergeNeeds` and `closeCreateBypasses`, then the real `seed()`: the Brief's names, `app:autoseed`, and the namer for any field still on the generic lists.

Both halves work in the job's own folder, so nothing is written to `specs/` before Approve. The worker saves `brief.look` and `brief.demo.seed`: the catalog, users and names, the counts, the logins, a `key = seedKey(model, demo)` and a `briefKey = demoKey(brief)`. On Approve, the Spec writes the rows into `seed/` and loads them, as long as the data model's `seedKey` is unchanged; there is no generator and no namer. A Brief edit that changes either half queues the job again.

**Proved in the running Studio** (project "pawfectgroom", dog grooming, a real interview):
- the interview ended at 283 s and the prep job ran for 113 s: a reused saved design and 85 rows for 10 people, both in the Brief;
- after Approve, the Spec's lanes read "From your brief · a saved design", "6 tables · ready from your brief", "4 workflows · ready from your brief" and "85 rows · 10 people · from your brief". There was no look agent, namer or autoseed;
- the Spec passed in 301 s, spent on the screens agent and the rule tests.

**What that run's tests found:**
- **Wrong access default:** `ownedBy` named a staff role for a customer's dog. The default access now lets a person outside the team keep the rows that can't be without their own profile, and the checker refuses an `ownedBy` the record doesn't belong to.
- **An app-generator bug:** a computed value that opens with a bracket (`($row.price * 25) / 100`) was emitted as a literal string. `derived.ts` now compiles arithmetic as arithmetic.

Proven rules went from 13 to 26 of 31. The rest are rule details the Brief didn't state (no bookings in the past, the exact 24-hour refund boundary).
