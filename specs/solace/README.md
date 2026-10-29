# SOLACE Clinic — spec folder

**Status:** the specification only. No manifest, workflows or seed yet; those come next, generated from these
files. **What it is:** a complete, deep specification of a multi-clinic, AI-assisted outpatient platform
(practice management + EHR), written from a look-only exploration of an existing reference clinic platform, so
SOLACE can be rebuilt with **the same capabilities and a completely different, professional UI/UX**.

## How to read it
| File | What it holds |
|---|---|
| [SPEC.md](SPEC.md) | The master spec: product summary, principles, personas and roles, glossary, module map, state machines, business rules, notifications, integrations, AI features, non-functional requirements, API conventions, demo data, non-goals, open questions |
| [access.md](access.md) | Roles, the role × page matrix, the role × permission matrix, how permissions gate UI |
| [data-model.md](data-model.md) | Every entity, its fields, enums and relations (draft for the Prisma schema) |
| [flows.md](flows.md) | End-to-end journeys across roles (Mermaid), from booking to signed note to payment |
| [modules/](modules/) | One file per module: every screen, dialog, field, column, action, state, API call and rule |
| [elements.md](elements.md) | The UI elements: which kit elements are reused as they are, which get new variants, and the new reusable elements to build (generic, for other apps too) |
| [redesign.md](redesign.md) | The new UI/UX: principles, information architecture, role homes, visual language, interaction patterns, wireframes, and the reference app's pain points with their fixes |

## Conventions
- **Roles:** SA = super admin, RC = receptionist (front desk), MA = medical assistant / nurse, HP =
  healthcare provider. Other roles found in the system are listed in [access.md](access.md).
- **Evidence markers:** *observed* means seen in the running reference app; *(from code)* means read from its
  front-end code (validators, option lists, endpoints, permission checks); *(inferred)* means the result of an
  action that was deliberately not executed (the exploration never saved, sent, signed or deleted anything).
- **No real data:** formats are described, never values ("MRN like `AAA-0000000`"). Example people and clinics in
  this folder are invented.
- **Neutral naming:** the reference product is called "the reference app". SOLACE's names, colours and wording
  are its own.

## Sources
- The exploration ran on 28 Oct 2026 against the reference app's development environment. It used four built-in
  test roles and the clinic with the most data, through a guarded headless browser that blocked every write.
- The front-end code was read to recover rules the UI can't show. This covered:
  - the route table, permission checks and validators;
  - option lists, status names, endpoints and payloads.
- Working notes, screenshots and raw inventories stay outside the repo, in the session scratchpad.
