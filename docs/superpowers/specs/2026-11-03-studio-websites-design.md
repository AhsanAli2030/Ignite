# STUDIO Websites — design spec

**Update 2026-11-22:** a website from the interview is now planned and built in one run, with its design made before
Approve and the needed facts asked in the interview: `2026-11-22-studio-website-one-run-design.md`. The two approvals below
remain for a site read from an address.

**Status:** UI approved 2026-11-04; API and data model final (§8, §16, §17). Being implemented. Extends `2026-10-30-studio-design.md` (Studio) and
`2026-11-03-studio-workspace-design.md` (the Preview workspace). The session plan is
`~/.claude/plans/well-i-wanted-that-noble-bunny.md`.

## 1. What it is
Studio builds full-stack apps. **Websites** are a second project kind: public-facing, richly designed and animated
sites that present a business, a university department, a studio, an event or a person. They have pages and
information, and forms that send an email (an enquiry, a booking request, a newsletter), but no database, roles or
sign-in.

On the home page the person picks **App** (the existing track, unchanged) or **Website**. A website goes through its own
pipeline: interview → brief → **plan** (approved) → build → preview with changes. The output is a standalone Next.js
site in `gen-sites/<slug>` that uses the person's own logo and photos where they uploaded them.

Why not the existing generator: modctl always emits an API, a database and sign-in (`backend.entities.min(1)`,
`planApp` always emits platform/API/seed), its view pages render on the client (the copy is missing from the HTML, bad
for search), it has no motion vocabulary and no anonymous form or email path. Websites therefore get **their own kit
and writers that produce real TSX**. modctl is not touched.

## 2. Goals, non-goals, anti-goals
- **Goals:**
  - a site that looks made by a design studio: distinctive type and colour, purposeful motion, real photography;
  - correct for the public web: server-rendered pages, metadata per page, sitemap, robots, Open Graph, fast, accessible
    (AA contrast, keyboard, reduced motion honoured);
  - forms that really send email, checkable in Studio without credentials (the Inbox);
  - the person's own logo and photos used where they gave them;
  - the same Studio rhythm as apps: a brief you can read, a plan you approve, a build you can watch, a preview you can
    change by talking.
- **Non-goals (v1):** deploying or exporting sites, a CMS/blog with editable content, multiple languages, setting SMTP
  from Studio's UI, turning a site into an app.
- **Anti-goals:**
  - a template look (the same hero, the same three cards, the same gradient on every site);
  - motion for its own sake: animation that slows reading, ignores reduced motion or causes layout shift;
  - anything that changes the existing App track's behaviour.

## 3. Modules
| # | Module | Route(s) | Change for websites |
|---|---|---|---|
| 0 | Shell | — | Project frame tabs read **Interview · Brief · Plan · Build · Preview · Usage** for a website (Plan is the `/spec` route) |
| 1 | Projects | `/` | An **App / Website** choice above the composer; Website swaps the placeholder, starters, depth blurbs and the side steps. Website rows carry a small "Website" tag |
| 2 | Interview | `/p/[slug]` | The site interviewer and the site outline (8 dimensions); an **Add logo or photos** button by the composer |
| 3 | Brief | `/p/[slug]/brief` | The site brief: Overview, Audience & voice, Pages, Content, Contact & forms, Images, Look, Motion; lint; "Approve and plan the site" |
| 4 | Plan | `/p/[slug]/spec` | Sitemap (each page's sections as a wireframe), Content (the copy), Look (logo, palette, type, a live motion sample), Forms; live drafts; Edit in words, Try another look, Approve plan and build |
| 5 | Build | `/p/[slug]/build/[job]` | The real site live in a frame (by page, desktop or phone), phase timeline, page tiles listing their sections (writing → checking → fixing → ready, then screenshots), gates Types · Production build · Pages · Forms |
| 6 | Preview | `/p/[slug]/preview` | The same workspace: running site, chat (can attach images), Follow, Versions, Undo; no demo sign-ins; an **Inbox** of form messages |
| 7 | Usage | `/p/[slug]/usage` | Unchanged (Interview, Spec = Plan, Build, Change) |

## 4. The site Brief (`studio/shared/src/site/brief.ts`)
```ts
SiteBrief = {
  site: { name, slug, oneLiner, type: 'business'|'education'|'portfolio'|'hospitality'|'event'|'product'|'nonprofit'|'personal'|'other',
          audience, locale, primaryAction: { label, goal } },
  context: { persona, industry, today /* their current site or how people find them */, goals, depth, depthLocked },
  voice: { tone, avoid },
  pages: [{ key, title, path, purpose, sections: string[] /* short intents: "Hero with the studio's line" */ }],
  content: { story, offerings: [{ title, text, price? }], people: [{ name, role, bio? }], places: [{ name, address, hours? }],
             proof: [{ kind: 'testimonial'|'stat'|'award'|'logo'|'press', text, by? }], faqs: [{ q, a }] },
  contact: { email, phone, address, socials: [{ network, url }],
             forms: [{ key, title, purpose, fields: [{ key, label, type: 'text'|'email'|'phone'|'longText'|'select'|'date'|'number'|'checkbox', required, options? }],
                       sendTo, success }] },
  assets: [{ key, kind: 'logo'|'photo', label, alt, width?, height? }],
  design: { direction, palette: { canvas, ink, accent }, typeface: { heading, body }, corners, darkMode,
            imagery: 'photography'|'illustration'|'abstract'|'typographic', fromPerson },
  motion: { level: 'calm'|'lively'|'bold', ideas: string[] },
  seo: { title, description },
  openQuestions: string[],
}
```

### 4.1 Coverage (`site/coverage.ts`)
| Dimension | Weight | Full when |
|---|---|---|
| Purpose | 14 | name, one-liner, type, primary action |
| Audience | 8 | audience and goals |
| Pages | 16 | ≥ 3 pages incl. home, each with a purpose and ≥ 2 section intents |
| Content | 18 | story + ≥ 3 offerings + proof or people + ≥ 3 FAQs (any 3 of the 4 groups filled) |
| Contact | 12 | an email or phone, and ≥ 1 form with fields and a recipient |
| Look | 14 | direction, imagery; palette and typefaces when the person gave them |
| Motion | 10 | level and ≥ 1 idea |
| Voice | 8 | tone |

`SITE_APPROVE_AT = 80`. Stages: 1 the organisation · 2 audience and action · 3 pages · 4 content · 5 contact and forms ·
6 images, look and motion · 7 review.

### 4.2 Lint (`site/lint.ts`)
- **Blocking:** duplicate page keys or paths; no home page (`/`); a path that isn't `/` or `/kebab-segments`; a form with
  no fields or no recipient; an asset key referenced that doesn't exist; duplicate form keys.
- **Advisory:** no primary action; a page with no section intents; no page offers contact; a photo without alt text.

## 5. The Plan (`site/plan.ts`, `site/look.ts`) — what the Plan stage writes and the person approves
```ts
SitePlan = {
  nav: { links: [{ label, page }], cta?: { label, page } },
  footer: { columns: [{ title, links: [{ label, page?, href? }] }], note },
  pages: [{ key, path, title, seo: { title, description },
            sections: [{ id, kind, intent, heading, copy: Record<string, string | string[] | {…}[]>,
                         media: string[] /* 'unsplash:<id>' | 'asset:<key>' */, motion: string[] /* effect ids */ }] }],
  forms: [/* as in the brief, final */],
}
SiteLook = {
  v: 1, summary, character,
  palette: { light: { canvas, surface, ink, muted, accent, accentInk, rule }, dark?: { … } },
  type: { heading, body /* modctl font-catalog keys */, scale: 'calm'|'editorial'|'display' },
  shape: { radius /* 0–28 px */, buttons: 'square'|'rounded'|'pill' },
  motion: { personality: 'calm'|'editorial'|'kinetic', signature: string[], smoothScroll: boolean },
  logo: { asset?: string, mode: 'image'|'wordmark' },
  imagery: string,
}
```
- **Section kinds** (a guided vocabulary, not a closed list): hero, intro, features, services, gallery, stats,
  story, timeline, team, testimonials, logos, pricing, faq, cta, contact, map, events, news, custom.
- **Motion effect ids** = the kit's pieces: `reveal`, `stagger`, `split-text`, `image-reveal`, `parallax`,
  `sticky-steps`, `marquee`, `count-up`, `tilt`, `magnetic`, `scroll-progress`.
- **Checks:** schema; every nav, footer, form, page and asset reference resolves; home first; Unsplash ids well formed;
  copy within lengths; palette AA (ink on canvas and surface, accentInk on accent, muted on canvas ≥ 4.5:1); fonts in
  the catalog; the look distinct from recent sites (palette distance, font pair), and inside its design family.

## 6. Data model (Prisma, `studio_db`)
```prisma
enum ProjectKind { APP SITE }
model Project { … kind ProjectKind @default(APP) … }   // everything else unchanged
```
- Jobs reuse `JobKind` (`SPEC` = the Plan, `BUILD`, `CHANGE`), so status, the usage ledger, retry, cancel and SSE are
  unchanged. `Brief.data` holds a `SiteBrief` when the project is a SITE.
- Indexes: none new. `Project.kind` is only read with a project already in hand.
- `BuildJob.apiPort` is required by the schema: a website's job keeps the reserved pair and ignores the second port.
- `prisma db push` adds the column with its default, so no data changes and every existing project is an APP.
- On disk (final):
  - `site-specs/<slug>/`: `plan.json`, `look.json`, `brief.json` (a copy of the approved brief for the builders),
    `assets.json` (the uploads' list) and `assets/` (their files).
  - `gen-sites/<slug>/`: the site, git-ignored like `gen-projects/`. `.outbox/<time>-<form>.json` holds its messages:
    `{ id, form, formTitle, at, to, fields: [{ key, label, value }], delivered: 'smtp' | 'outbox' }`.
  - `studio-data/jobs/<id>/`: `brief.json`, `shots/`, `qa.json`, `before/` (a change's saved files) and `touched.json`.

## 7. Events (additive to `studio/shared/src/events.ts`)
| type | stored | data |
|---|---|---|
| `site.plan` | yes | the plan (snapshot) |
| `site.look` | yes | the look (snapshot) |
| `site.page` | yes | `{ path, title?, state: 'planned'\|'writing'\|'checked'\|'fixing'\|'failed'\|'visited', by?, error?, shot?, mobileShot? }` |
| `site.gate` | yes | `{ gate: 'types'|'bundle'|'pages'|'forms', ok, errors, detail? }` |

Phases: Plan job `queued → plan → design → check → done`; Build job `queued → scaffold → chrome → pages → check →
bundle → start → crawl → done`.

## 8. API (final)
All under `/apis/v1/studio`, cookie sessions and the chassis guards: a USER sees their own projects, an ADMIN all of them.
The routes an app uses keep their paths; the server sends a SITE project to the site services.

| Method and path | Website behaviour | Response |
|---|---|---|
| `POST /projects` | body `{ line, depth?, kind?: 'APP'\|'SITE' }`, default APP | `ProjectView` (with `kind`) |
| `GET /projects`, `GET /projects/:slug` | `kind` added; `briefReady` from site coverage and lint; `preview.logins` empty | `ProjectView` |
| `GET /projects/:slug/messages` | unchanged | `Message[]` |
| `POST /projects/:slug/messages` | site interviewer; same SSE `InterviewEvent`s, with site brief paths and site dimensions | SSE |
| `GET /projects/:slug/brief?version=` | the site Brief, with the project's current uploads in `data.assets` | `SiteBriefView` |
| `PATCH /projects/:slug/brief` | `{ patches } \| { data }`; anything sent for `assets` is ignored | `SiteBriefView` |
| `POST /projects/:slug/brief/approve` | site lint and `SITE_APPROVE_AT`; queues a SPEC job (the Plan) | `{ brief, job }` |
| `GET /projects/:slug/site` | plan and look (null before the Plan), pages, uploads | `SiteView` |
| `GET /projects/:slug/assets` | the project's images (an app's and a website's alike; moved here from `/site/assets*` by Task 20, item 3) | `AssetView[]` |
| `POST /projects/:slug/assets` | multipart `file`, `kind`, `label`, `alt`; §12 rules | `AssetView` |
| `PATCH /projects/:slug/assets/:key` | `{ label?, alt?, kind? }` | `AssetView` |
| `DELETE /projects/:slug/assets/:key` | removes the file and its list entry; 409 when the plan or the look uses it (was 400) | `{ ok: true }` |
| `GET /projects/:slug/assets/:key` | the image, with its content type | bytes |
| `GET /projects/:slug/site/outbox` | files in `gen-sites/<slug>/.outbox/`, newest first | `OutboxMessage[]` |
| `POST /projects/:slug/spec/edit` | `{ prompt }`; needs `plan.json`; a SPEC job that edits the plan | `Job` |
| `POST /projects/:slug/spec/look` | a SPEC job with `LOOK_REQUEST`: a new look only | `Job` |
| `POST /projects/:slug/spec/approve` | unchanged: the latest SPEC must have passed; queues BUILD | `{ spec, job }` |
| `POST /projects/:slug/changes` | `{ prompt, page? }`; a CHANGE job run by the site change agent | `Job` |
| `POST /projects/:slug/changes/:id/undo` | restores the files that change touched, without AI | `Job` |
| `POST /projects/:slug/preview/wake` | runs `gen-sites/<slug>`, waits for its web port only | `ProjectView` |
| `GET /jobs/:id`, `/events`, `/cancel`, `/retry`, `/projects/:slug/jobs`, `/usage`, `/thumb` | unchanged | as today |
| `GET /jobs/:id/shots/:file` | serves the crawl's page pictures (`site.page.shot`, `mobileShot`) | PNG |
| `GET /projects/:slug/spec/model` | answers `null` for a website (the UI reads `/site`) | `null` |

Response shapes are the zod schemas in `studio/web/src/lib/mock/studio/site/schemas.ts` and `…/schemas.ts`.
`AssetView.url` (studio-shared; it was `SiteAssetView`) is an API path (`/studio/projects/:slug/assets/:key`); the web turns it into a URL with `srcUrl`.

## 9. The pipeline
Reworked on 2026-11-04 for speed: the thinking lives in the Plan, and the Build only implements it, in parallel, checked as
it lands. Measured before the rework: 36 s Plan, about 7 minutes Build.
```
Interview (site interviewer, Sonnet 5.5) → Brief → approve
→ Plan (SPEC job), all overlapping and streaming to the Plan page:
    content agent (Sonnet 5.5): every page and its words
    art director (Opus 5.5, sees the logo and photos): the look, the design language, 2–4 signature pieces
      (real code, checked against the kit), the header and footer directions
    a composer per page (Opus 5.5), starting once its words and the language exist: each section's composition and tone
→ approve → Build (BUILD job):
    about 1 s, no model: the kit, the routes from the plan, a skeleton for every section, the pieces → the site starts now
    a writer per section, plus the header and footer (Opus 5.5, up to 8 at once, one cached prompt, low effort except the
      home hero, header, footer and anything without a composition): one tool, put_section, which answers with what is
      wrong in the same call: the checker, the live compiler (before the file lands), then the running site on desktop
      and phone (that section's overflow, broken pictures, errors naming it). Three tries, then the final pass
    final pass, all at once: tsc, next build, every page on desktop and phone (+ dark), every form. A failure gets a Sonnet
      fixer, and only that is checked again, up to gateRounds. Leftover visit issues: ready, with them listed. A leftover
      skeleton, type error or failed production build: the build fails. A retry keeps every finished part
→ Preview: a change in words (CHANGE job, Sonnet 5.5) edits the TSX; Next's hot reload refreshes the frame; Undo
  restores the files it touched.
```
Agents never run commands or write files themselves: they call typed tools; Studio checks each piece, writes it, and runs
`tsc`, `next build` and the page visits itself.

## 10. The site kit (`studio/sitekit/`)
A Next 16.2.6 / React 19.2.4 / Tailwind 4 template, a workspace package with a gallery page of its own. Every site is a
copy of it, with the kit's installed packages linked in (no install per site).
- **Kit-owned:** the root layout (fonts, tokens, `MotionConfig reducedMotion="user"`, smooth scroll, header/footer slots,
  the Studio preview bridge), globals, not-found, sitemap, robots, the forms route and mail.
- **Animation pieces:** `Reveal`, `Stagger`, `SplitText`, `ImageReveal`, `Parallax`, `StickySteps`, `ScrollProgress`,
  `Marquee`, `CountUp`, `TiltCard`, `Magnetic`; interactive `Carousel`, `Accordion`, `Tabs`, `Lightbox`; `Photo`,
  `Logo`, `Button`/`LinkButton`, `Section`/`Container`, `SiteForm`, `MapEmbed`, `Grain`.
- **Written by Studio per site:** `src/site/tokens.css`, `fonts.ts`, `config.ts`, `forms.ts`, `public/media/*`.
- **Written by agents:** `src/site/chrome/{header,footer}.tsx`, `src/app/(pages)/**/page.tsx`,
  `src/sections/<page>/<id>.tsx`, `src/components/*.tsx`.

## 11. Email
Forms post to the site's own `/api/forms/[form]`: zod validation built from the plan, a honeypot field, a per-IP rate
limit. Delivery is SMTP (`SMTP_URL`, `MAIL_FROM`, `MAIL_TO` in the site's `.env`; Gmail, Resend, SES… all speak it).
Every message is also written to `gen-sites/<slug>/.outbox/<time>-<form>.json`, which Studio's preview shows as the
**Inbox**, so forms can be checked with no credentials.

## 12. Uploads
PNG, JPG, WebP, AVIF; SVG only after a strict check (no scripts, no `on*` attributes, no `javascript:`); 8 MB.
Saved to `site-specs/<slug>/assets/`, recorded in `brief.assets` (a new brief version), copied to the site's
`public/media/` at build and when a change attaches one. The look agent sees them as images (an SVG logo as text) and
takes the palette from the brand.

## 13. Decisions from the design review (2026-11-03)
- **After the first build, the site's code is the source of truth; the plan is the approved record.** *(Studio's call.)*
  - Preview changes edit the TSX. Structural changes (pages, navigation, footer, forms, the look) also update
    `plan.json` / `look.json` through the change agent's `add_page`, `set_config` and `set_look` tools, because
    `config.ts`, `forms.ts` and `tokens.css` are generated from them. Words and layout inside sections live only in the TSX.
  - Once a site is built, the Plan page shows the approved plan with a note — "The site has changed since this plan:
    N changes in the Preview" — and its Edit in words / Try another look send the person to the Preview chat. A full
    rebuild from the plan is offered only with a warning that Preview edits would be lost.
- **Uploads belong to the project, not to a brief version.** *(Studio's call.)* They are kept in
  `site-specs/<slug>/assets/` with their list in `assets.json`; the API puts the current list into the brief it returns
  and gives the interviewer. Adding or removing an image never creates a brief version, so a live site never falls
  back to "drafting" because a photo was attached in the Preview. Brief patches to `assets` are refused; the asset
  endpoints edit them.
- **Samples.** A plan section lists in `samples` the copy keys Studio filled in without facts from the person (a quote,
  a figure, a name, a price). The Plan page marks them. See §16.
- **Email from Studio's previews never leaves the machine:** the preview writes every message to the outbox (the Inbox)
  and the crawl's test messages are never sent by SMTP; real delivery happens only when the site runs with `SMTP_URL`
  outside Studio. `MAIL_TO` overrides a form's `sendTo`.
- **Unsplash ids are checked to exist at plan time** (the crawl requires every image to load).

- **Writers' effort (implementation note, 2026-11-04):** every page writer runs at medium effort, not low for routine
  pages: on a marketing site every page is judged, and pages are few.
- **Forms' recipients stay on the server:** `src/site/forms.ts` (browser-safe) and `src/site/form-routes.ts` (server only).

### The interview's ending (2026-11-04)
A real interview reached 44 questions at 76% because the Brief page, the only place to add a missing address, stayed locked until the address existed, and content scoring asked for things many sites don't have. Now:
- One question per topic, counted in code (`siteStageOf(..., asked)`, the `ask` tool sends a repeat back). After it, a judgement is decided and a fact goes to `openQuestions`.
- The interview ends in code once every topic has been asked and coverage reaches `SITE_REVIEW_AT` (65): the model can only say so, and its only button is "Review the brief". Caps per depth: 5, 9, 18.
- `SITE_REVIEW_AT` opens the Brief page. `SITE_APPROVE_AT` (80) and no blocking items are still required to approve, and that page says what is missing.
- Content needs two kinds of real content, not three offerings and three FAQs; what is missing, the Plan writes as marked samples.
- A suggested answer can't be a template or a promise ("[name]", "I'll paste it now"): those are filtered in code.

### Design families (2026-11-04)
Six unrelated sites came out as one house style (blind reviewers: 4–5 out of 10 on being different). The prompts and the kit's
examples taught one skeleton, and the random direction only changed colours and fonts on top of it. So a site now has a
**design family** (`studio/builder/src/site/families.ts`, ten of them), and a family decides structure: alignment, how lists and
pictures are shown, how pages open and end, the header and the footer.
- **Choosing one:** a quick judge (Haiku 5.5, `prompt/site/plan-family.md`) rates every family 0–10 for this organisation.
  Families within 2 points of the best (and at least 6) make the shortlist, and whichever was used longest ago wins, counting
  every Studio on the machine (`allSpecRoots`). "Try another look" keeps the ratings and moves to another family.
- **Inside a family:** colours, type, opening, ending, header, footer and rhythm are drawn clear of the family's last sites.
- **Enforced, not suggested:** a family's `never` and `must` patterns refuse code in the checker, for writers and fixers alike;
  its tones, type scale, corners, buttons and motion moves are checked in the Plan. Preview changes aren't held to them: there,
  what the person asks for wins.
- **Cream is refused** as a page colour unless the family, a logo or the person asks for it.
- **Pictures are looked at:** the content agent recalls Unsplash ids from memory, which is often wrong, so `view_photos` shows
  it the picture, and an unseen one is refused. Fewer pictures that fit beat more that don't; `copy.alts` carries what each one
  shows to the composers and writers. Families with `photos: 'none'` draw what they need in code.
- **The idea:** the art director has to find one visual idea from this organisation's own world, and draw it as a signature piece.
- **A family for every site:** ten fixed families would still repeat, so an inventor (`invent.ts`, Opus 5.5 low, `prompt/site/plan-family-invent.md`) writes a new family for each site, in the same format, before the rest of the Plan. It declares a structural fingerprint on 9 axes (`axes.ts`). Code refuses one that differs from any earlier site on fewer than 4 axes, or repeats the alignment, pictures or opening of the last 2 sites (the person's own words win over that last rule); after 3 tries the furthest attempt stands. The code rules come from the fingerprint, never from the model. The fixed families remain as examples and as the fallback if the inventor fails, and the family is stored whole in `direction.json`.
- **Ports:** each Studio hands out its own run of preview ports, moved by as much as its API's port (:23201 gets 25100 and up).

- **A library of designs (2026-11-05):** interview sites reuse a saved design that rates 7/10 or more instead of inventing one, and save the ones they invent: `2026-11-05-studio-design-library-design.md`.

## 14. Design language
Studio's own (§8 of the Studio spec): editorial, warm paper, one accent, Newsreader / Geist / Geist Mono, hairline rules,
150–200 ms motion. The website screens follow it; the *sites Studio builds* do not — each gets its own look.

## 15. Open questions
1. Should the Inbox be able to forward a test message to the person's own address from Studio? (v1: no.)
2. Should a published site get a custom domain flow later (out of scope now)?

## 16. Decision on invented facts (the person's call, 2026-11-04)
"Decide for me" writes general copy freely, but **never invents facts a site states**: testimonials, quotes, names and
bios, figures, awards, press, prices, opening hours, addresses, phone numbers and email addresses.
- **Interviewer:** it leaves those parts of the brief empty unless the person gave them, and says so. So nothing invented
  can count towards coverage.
- **A site started from a URL:** a fact on that site or in the person's request counts as given (`2026-11-04-studio-website-from-url-design.md`).
- **Content agent:** when a section needs such a fact to work, it may write a plausible placeholder, and must list that
  copy key in the section's `samples`. The Plan page marks samples and counts them above the views.
- **Page writers** build them like any other copy; the site itself carries no marks. The Plan page's warning is the place
  the person sees them, before approving.

## 17. UI Contract: Websites
UI approved: 2026-11-04.

| Screen | Route | Key components |
|---|---|---|
| Projects | `/` | `KindChoice` (App / Website), composer, depth, starters, side steps, `Website` tag on rows |
| Interview | `/p/[slug]` | `SiteInterview`, `SiteBriefOutline`, `AttachButton`, `AssetChips` |
| Brief | `/p/[slug]/brief` | `SiteBriefPage` (`SiteSection`, views and editors), `AssetGrid`, `LintPanel`, approve |
| Plan | `/p/[slug]/spec` | `SitePlanPage`: `Sitemap` + `SectionSketch`, `Words` + `SampleMark`, `LookSpecimen`, `Forms`, `ChangeBox`, `AgentLanes` |
| Build | `/p/[slug]/build/[job]` | `SiteBuildJob`: `LiveFrame`, `Tile` per page with a `SectionRow` per section, `Gate` ×4, `PhaseTimeline`; `AgentLanes` only for builds from before the parallel writers |
| Preview | `/p/[slug]/preview` | the existing `Workspace` with site pages, `Inbox`, image attach in `Chat`, `SITE_SUGGESTIONS` |

### Data contracts
| Screen | Hook | Schema | Endpoint |
|---|---|---|---|
| Projects | `useProjects`, `useCreateProject` | `projectSchema` (`kind`) | `GET`, `POST /projects` |
| Interview | `useMessages`, `sendAnswer`, `useSiteBrief`, `useSite`, `useUploadAsset` | `messageSchema`, `siteBriefVersionSchema` + `SiteCoverage` + `LintItem[]`, `siteViewSchema`, `siteAssetViewSchema` | §8 |
| Brief | `useSiteBrief`, `usePatchSiteBrief`, `useApproveBrief`, `usePatchAsset`, `useRemoveAsset` | as above | §8 |
| Plan | `useSite`, `useJobs`, `subscribeJob`, `useEditSpec`, `useTryLook`, `useApproveSpec` | `siteViewSchema`, `jobSchema`, `JobEvent` (`site.plan`, `site.look`, `build.agent`, `spec.check`, `usage`, `done`) | §8 |
| Build | `useJob`, `subscribeJob`, `useJobAction` | `jobSchema`, `JobEvent` (`phase`, `site.page`, `site.gate`, `build.agent`, `note`, `usage`, `error`, `done`) | §8 |
| Preview | `useSite`, `useSiteOutbox`, `useRequestChange`, `useUndoChange`, `useWakePreview` | `siteViewSchema`, `outboxMessageSchema`, `jobSchema`, `JobEvent` (`step`, `say`, `live`, `change.shot`, `reply`, `usage`, `done`), live `change.thinking` | §8 |
