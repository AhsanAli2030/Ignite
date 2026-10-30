# Design — calm academic navy

Serious, clear and quiet. Navy ink on a cool near-white canvas, generous whitespace, a serif for headings and
one restrained gold for actions. It should feel like a well-kept registry office, not a dashboard toy.

## Tokens (`frontend.design.colors`)

| Token | Light | Dark | Use |
|---|---|---|---|
| background | `#F7F8FB` | `#0D1424` | Canvas (brief) — dark is deep navy, not black |
| foreground | `#14213D` | `#E6E9F0` | Ink (brief) |
| card | `#FFFFFF` | `#131C31` | Panels and tables |
| muted / mutedForeground | `#EEF1F6` / `#566079` | `#1A243D` / `#9AA4BA` | Quiet fills, secondary text (AA on card) |
| primary / primaryForeground | `#8E6A1F` / `#FFFFFF` | `#D9AE55` / `#0F172A` | Buttons, links, active menu |
| accent | `#8E6A1F` | `#D9AE55` | Eyebrows, focus rings, first chart series |
| border | `#DCE1EB` | `#26314C` | Hairlines |

The brief's gold `#B8862B` is 3.0:1 on the canvas, so light mode uses a deeper bronze-gold, `#8E6A1F`
(about 4.7:1 on the canvas, 5.0:1 under white text). Dark mode lifts it to `#D9AE55` (about 8:1 on navy).
Gold is the **only** accent. Workflow states use the kit's semantic tones: warning for waiting, success for
confirmed, info for closed, primary for graded or completed, muted for withdrawn or draft.

## Type

- Headings: **Libre Baskerville** 400, normal tracking (the closest compiler font to the brief's Source
  Serif 4; see `elements.md` §D2). Page titles are `text-3xl`; panel titles use `@panelTitle`.
- Body: **Inter**. Labels stay in sentence case (`labels: normal`), with no shouting capitals.
- Numbers in KPIs and meters are tabular.

## Shape and density

- Rounded corners (`radius: lg`), rounded buttons, soft shadows.
- `spacing: comfortable`: this is a desk people use all day, but it shouldn't feel cramped.
- Console: sidebar, **dark** (navy) with gold active items.
- Page widths: `wide` = `max-w-7xl`, padded `px-10` on desktop; `narrow` (inbox) = `max-w-3xl`.

## Named styles (`design.styles`)

| Style | For |
|---|---|
| `@panel`, `@panelHead`, `@panelTitle` | Every side panel: card, header row, serif title |
| `@kpis`, `@split`, `@stack` | Four-up KPI row; 1.5 : 1 two-column body; stacked column |
| `@row` | A list row with a hairline below |
| `@muted`, `@tiny`, `@link`, `@code` | Secondary text, captions, gold text links, references |
| `@authShell`, `@authPhoto`, `@authCopy`, `@authPane`, `@authCol` | The three sign-in/sign-up pages (fragment `authPhoto`) |
| `@btnPrimary`, `@btnSmall` | Form submit (44px) and card actions (40px) |

## Element presets (`design.elements`)

pageHeader (gold eyebrow, `text-3xl` title) · dataTable `lined` · card `stacked` · emptyState `dashed` ·
tabs `underline` · meter `sm` · facts `tiles`.

## Page patterns

- **Queue dashboard** (Enrolment requests): header → 4 KPIs → queue (left, 1.5) beside course fill meters
  (right). The first thing Margaret sees is what's waiting and which courses are nearly full.
- **List** (Enrolments, Students, Courses): header with lead → state tabs → search and facets → dense table
  with status chips and row actions.
- **Record** (Enrolment, Course, Student): record header with state and four key facts (8 cols) beside the
  actions panel (4 cols) → related table → history full width.
- **Role home** (My courses, My studies): greeting header → KPIs or facts → two panels → full-width grades.
- **Sign-in pages**: campus photograph with navy gradient and a serif line on the left; a narrow form on the
  right. Phones get the form only.

## Phone

Tables hide secondary columns (`hide: sm/md`). KPI rows collapse to one column, then two. Buttons on cards are
at least 40px tall. The console sidebar becomes a sheet.
