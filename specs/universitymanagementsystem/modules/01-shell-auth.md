# 01 — Shell and sign-in

## Surfaces

| Surface | Layout | Access | Base | Home |
|---|---|---|---|---|
| `site` | storefront (no chrome is shown: every page is `layout: auth`) | public | `/` | Sign in |
| `desk` | console, dark navy sidebar | `@EVERYONE` | `/desk` | Inbox |

Landing after sign-in: Registrar/Admin → Enrolment requests · Lecturer → My courses · Student → My studies.

## Menu (`menus.desk`)

| Section | Items (roles) |
|---|---|
| Registry | Enrolment requests (badge: REQUESTED) · Enrolments · Courses · Students (badge: PENDING) · Programmes · Lecturers — `@REGISTRY` |
| Teaching | My courses · My students (badge: APPROVED = marks to enter) — `LECTURER` |
| Studies | My studies · Course catalogue — `STUDENT` |
| Updates | Inbox (badge: unread) — everyone |

## Sign in — `/`

- Left: campus photograph under a navy gradient with "A quieter way to run the academic year." (fragment `authPhoto`;
  hidden on phones).
- Right: eyebrow, serif "Sign in", email + password fields, error line, gold submit (44px).
- Demo accounts: one button per persona (label and story), signing in with one click.
- Links to student sign-up and lecturer sign-up.
- Error state: the API's message in the form's `error`.

## Create your student account — `/join`

Fields: full name, student number (hint: from the offer letter), email, password (8+), date of birth. Submits
`studentSignup`; on success it goes to My studies, which shows the "admission is being confirmed" banner. Duplicate
email or student number → the form error.

## Set up your lecturer account — `/staff/join`

Fields: full name, email, password, department, job title, staff code. A wrong code → 403 "That staff code isn't
valid". Success → My courses (empty state until the registry assigns courses).

## Inbox — `/desk`

`notifications` block, 30 newest, under a narrow page header. Empty: the kit's "You're all caught up".
