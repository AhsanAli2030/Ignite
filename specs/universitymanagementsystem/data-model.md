# Data model

Five entities, plus the chassis `User`. Every row also has `id`, `createdAt` and `updatedAt`; workflow subjects
have `state`.

```mermaid
erDiagram
  User ||--o| Student : "logs in as"
  User ||--o| Lecturer : "logs in as"
  Programme ||--o{ Student : admits
  Lecturer ||--o{ Course : teaches
  Course ||--o{ Enrolment : has
  Student ||--o{ Enrolment : holds
  Lecturer ||--o{ Enrolment : "grades (copy)"
```

## Programme

| Field | Type | Why |
|---|---|---|
| code | string, unique | Natural key (`BSC-CS`), used by *Admit a student* and the seed |
| name | string | "BSc Computer Science" — the label |
| level | UNDERGRADUATE · POSTGRADUATE | Brief |
| durationYears | int (1–7) | Brief |
| school | string | Who runs it; groups programmes in the list |
| description | text? | Shown in the edit form |
| studentCount | int, system | Admitted students, recomputed on admit / suspend / reinstate |

## Lecturer (principal of `LECTURER`)

| Field | Type | Why |
|---|---|---|
| user | → User, unique, cascade | The login (set by `lecturerSignup`) |
| email | string, unique | Registration email; seed lookups |
| fullName | string | The label |
| department | string | Brief |
| jobTitle, office | string? | Shown in the list; editable by the registry |
| inviteCode | string?, system | Staff code checked at sign-up, then cleared |
| courseCount | int, system | Courses taught, recomputed by the Course hook |

## Student (principal of `STUDENT`, subject of `studentRecord`)

| Field | Type | Why |
|---|---|---|
| user | → User, unique, cascade | The login (set by `studentSignup`) |
| email | string, unique | Registration email |
| studentNumber | string, unique | From the offer letter; the key every registry tool uses |
| fullName | string | The label |
| programme | → Programme?, restrict | Set by *Admit*; optional until then (decision 2) |
| yearOfStudy | int (1–7), default 1 | Set by *Admit*, editable |
| dateOfBirth | date? | Brief |
| admittedAt | datetime?, system | When the registry admitted them |
| creditsEnrolled, creditsEarned, gradedCount | int, system | Approved credits; credits passed (A–D); courses graded |
| averageMark | int?, system | Mean of graded marks |

## Course (subject of `course`)

| Field | Type | Why |
|---|---|---|
| code | string | "CS204"; unique together with academicYear |
| title | string | Label is `code title` |
| credits | int (5–60) | Copied onto enrolments |
| lecturer | → Lecturer, restrict | Required (brief); its change is copied to enrolments by the hook |
| capacity | int (1–500, ≥ enrolled) | The approval limit |
| term | AUTUMN · SPRING · SUMMER | Brief |
| academicYear | string, default `2026/27` | Separates offerings across years (decision 5) |
| schedule, room | string? | Timetable lines, copied onto enrolments |
| description | text? | Catalogue text |
| enrolledCount, requestedCount, toGradeCount, placesLeft | int, system | Kept by the `recount` fragment; placesLeft also by the `afterWrite` hook |

## Enrolment (subject of `enrolment`; every field system-owned)

| Field | Type | Why |
|---|---|---|
| ref | string | `<studentNumber>-<code>` — readable reference and seed key |
| student | → Student, cascade | Owner for the student scope |
| course | → Course, restrict | Courses with enrolments can't be deleted |
| lecturer | → Lecturer, restrict | Copy of the course's lecturer, for the lecturer scope |
| studentNumber | string | Copy, for search and the *Record a mark* lookup |
| credits, term, academicYear, schedule, room | copies | Timetable and grade tables without a second hop |
| mark | int? (0–100) | Set by *Record grade* |
| grade | A–F? | Computed from mark |
| requestedAt, decidedAt, gradedAt | datetime | When each step happened |
| decisionNote | text? | The rejection reason the student sees |

## Counters — where they are kept

The `recount` fragment (`workflows/fragments.workflow.json`) runs after every enrolment move and request. It
recomputes the course's enrolled, requested and to-grade counts and its places left, and the student's
credits, average and graded count, with `aggregate` over `Enrolment.course` / `Enrolment.student`.
