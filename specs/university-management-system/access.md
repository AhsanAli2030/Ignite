# Access

## Roles, groups and scopes

| Name | Members |
|---|---|
| `REGISTRY` | REGISTRAR, ADMIN |
| `STAFF` | REGISTRAR, LECTURER, ADMIN |
| `EVERYONE` | REGISTRAR, LECTURER, STUDENT, ADMIN |

| Scope | Principal | Scoped entities |
|---|---|---|
| STUDENT | Student (`user`) | Enrolment via `student` |
| LECTURER | Lecturer (`user`) | Course via `lecturer`, Enrolment via `lecturer` |

A scoped role lists only its own rows and gets **404** for anyone else's.

## API per entity

| Entity | list / detail | create | update | delete |
|---|---|---|---|---|
| Programme | everyone | Registry | Registry | Registry |
| Lecturer | staff | — (sign-up) | Registry | — |
| Student | Registry | — (sign-up) | Registry | — |
| Course | everyone (lecturers: own) | Registry | Registry | Registry |
| Enrolment | everyone (students and lecturers: own) | — (procedures) | — | — |

## Role × page

| Page | Registrar | Lecturer | Student |
|---|---|---|---|
| Inbox | ✓ | ✓ | ✓ |
| Enrolment requests | ✓ (landing) | — | — |
| Enrolments | ✓ all | ✓ own courses ("My students") | — |
| Enrolment record | ✓ | ✓ own courses | ✓ own |
| Students, Student record | ✓ | — | — |
| Programmes, Lecturers | ✓ | — | — |
| Courses | ✓ registry table | — | ✓ catalogue |
| Course record | ✓ (edit) | ✓ own | ✓ read-only + own enrolment |
| My courses | — | ✓ (landing) | — |
| My studies | — | — | ✓ (landing) |

Every block on a restricted page carries `roles`, because console pages render for any signed-in role (D21).

## Role × action

| Action | Registrar | Lecturer | Student | system |
|---|---|---|---|---|
| enrolment.approve / reject | ✓ | — | — | approve only |
| enrolment.withdraw | ✓ | — | ✓ own | — |
| enrolment.grade | — | ✓ own courses | — | ✓ |
| course.open / close / reopen / complete | ✓ | — | — | — |
| requestEnrolment | — | — | ✓ admitted | — |
| addStudent | ✓ | — | — | — |
| recordMark | — | ✓ own courses | — | — |
| studentRecord.admit | ✓ | — | — | ✓ |
| studentRecord.decline / suspend / reinstate | ✓ | — | — | — |
| admitStudent | ✓ | — | — | — |

## Known limits

- Students can read Draft courses through the API; the catalogue hides them and `requestEnrolment` only runs on
  Open courses. The compiler has no role-specific row filter other than scopes (`elements.md` §D3).
- `app:check` warns that Programme and Course aren't in the student/lecturer scopes. That's intended: the
  catalogue and programme names are shared reference data.
