# MERIDIAN Science & Technology Park — spec folder

**What it is.** A complete spec, plus the generator inputs, for the public website and back office of a national science
and technology park:
- incubation and acceleration programmes;
- R&D office space for companies;
- a directory of resident companies and their jobs;
- a newsroom;
- meeting and event venues;
- campus visits;
- the people behind the park.

It was written from a deep, look-only exploration of an existing park's public website ("the reference site"). MERIDIAN
offers the same capabilities with a cleaner version of the same visual identity (black, lime, outlined display type), and
fixes the reference site's weak spots.

**Status.** Spec, manifest, workflows and seed are written. The compiler generates the app (`gen-projects/meridian`).
Nothing in `tools/modctl` was changed for it: what the kit lacks is listed in [elements.md](elements.md), with the
fallback used today.

**Verified (29 Oct 2026).**
- `app:check` reports 0 errors. Three known warnings each point at a kit gap: D11 (twice) and D14.
- The seed replays 9 scenarios, about 70 steps, through the real workflows.
- The crawl visits 254 pages × desktop, phone and dark with 0 errors. An intermittent pool timeout under parallel load is logged as D15.
- Browser journeys pass:
  - sign up inside the visit wizard and book a visit;
  - apply to Launchpad; the server refuses a missing declaration;
  - the programmes team starts screening from the dashboard queue;
  - a company edits its profile and posts a job; outreach approves it and it shows on `/jobs`;
  - a tenant editing another company gets a 403;
  - the contact form, signed in.

## How to read it

| File | What it holds |
|---|---|
| [SPEC.md](SPEC.md) | The master spec. It covers the product, audiences and roles, glossary, module map, state machines, business rules, notifications, non-goals and open questions. |
| [pages.md](pages.md) | Every public page, section by section. For each section: its content, where its data comes from, the element that draws it, and how it behaves on phones. Also the reference site's problems and how MERIDIAN fixes them. |
| [forms.md](forms.md) | All the forms, field by field: type, rules, options, conditional fields, wizard steps, and the success and duplicate messages. |
| [data-model.md](data-model.md) | Every entity, field, enum and relation. |
| [access.md](access.md) | The roles, plus two matrices: role × page and role × action. |
| [flows.md](flows.md) | End-to-end journeys (Mermaid). |
| [design.md](design.md) | The visual language and how it maps to `frontend.design`. Includes wireframes per page type. |
| [elements.md](elements.md) | **The kit-gap list.** It covers kit elements reused as they are and existing elements that need variants. It lists new reusable elements to build, each with a simple and a professional tier. It also lists the compiler gaps, and the fallback each one uses in this spec today. |
| [meridian.manifest.json](meridian.manifest.json) | The app: `app`, `backend` and `frontend`. |
| [workflows/](workflows/) | The state machines, procedures and registrations. |
| [seed/](seed/) | Demo users, the content catalog, and scenarios replayed through the real workflows. |

## Running it

```bash
bun run app:check meridian          # validate (writes nothing)
bun run app:create meridian         # first time: generate, create meridian_db, seed
bun run app:gen meridian --seed     # after a spec change
bun --cwd gen-projects/meridian dev # web http://localhost:4600 · API http://localhost:4601
```

Demo logins (password `meridian123` for every account):

| Who | Email | Lands on |
|---|---|---|
| Admin | `admin@meridian.dev` | Console dashboard |
| Programmes team | `programmes@meridian.dev` | Startup applications |
| Facilities team | `facilities@meridian.dev` | Space, visits, venues |
| Outreach team | `outreach@meridian.dev` | News, jobs, enquiries |
| Resident company | `hiring@quarkline.dev` | Company area (profile and jobs) |
| Applicant | `sana@example.com` | My requests |

## Conventions

- **Evidence markers.** Each fact carries one of these:
  - *observed* means seen on the reference site;
  - *(from code)* means read from its front-end bundle (form payloads, option lists, endpoints, validation);
  - *(inferred)* means the back office behind a form, which is private and was not explored.
- **No real data.** Every company, person, article, job, partner and number in this folder is invented. The reference
  site's brand, host university, staff, tenants, partners and contact details never appear.
- **Neutral naming.** The reference product is "the reference site". MERIDIAN's names, programmes, colours and wording
  are its own.

## Sources

The exploration ran on 29 Oct 2026 against the public site only. Every page was opened in a headless browser that
aborted every non-GET request, so no form was ever submitted.
- **Pages:** 18 routes, rendered at desktop and phone width, about 200 screenshots.
- **Interactions:** menus, tabs, FAQs, quick-view modals and every application form were opened, but nothing was submitted.
- **Data shapes:** the public JSON endpoints for jobs, articles and tenants, read for their structure.
- **Rules:** the front-end bundle, for routes, option lists, form payloads and validation.

The private back office (`/portal`) was not visited.

Raw notes, screenshots and inventories stay outside the repo, in the session scratchpad.
