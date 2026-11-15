# SPEC — Ashcombe University Management System

## 1. Product summary

A staff-and-student desk for one university. The **registry** admits students to degree programmes, sets up
each term's courses and decides enrolment requests against capacity. **Lecturers** see the courses they
teach and record marks; the grade follows from the mark. **Students** request places from the catalogue and
follow their timetable, requests and grades. Every change goes through a workflow with history and in-app
notifications.

## 2. Principles

1. **Capacity is a hard limit.** No path approves a place on a full course: the queue, *Add a student* and the
   API all go through the same `approve` guard.
2. **The record explains itself.** Every enrolment, course and student shows its state, who moved it, when,
   and why (decision notes on rejections).
3. **Each role sees what needs it now.** Registrars land on the queue, lecturers on their marks, students on
   their term.
4. **Students see only their own.** Scopes enforce it in the API, not just in the UI.
5. **Calm, not busy.** Comfortable spacing, one gold accent for actions, navy ink, serif headings.

## 3. Roles and personas

| Role | Key | Who | Lands on |
|---|---|---|---|
| Registrar | `REGISTRAR` (+ `ADMIN` via group `REGISTRY`) | Registry staff | Enrolment requests |
| Lecturer | `LECTURER` | Teaching staff; scoped to their own courses | My courses |
| Student | `STUDENT` | Admitted students; scoped to their own enrolments | My studies |

| Persona | Story in the seed |
|---|---|
| Margaret Okafor (Registrar) | 14 Autumn requests waiting; 2 of them are for CS204 Databases, which has 2 places left. |
| Dr Tomás Reyes (Lecturer) | Teaches CS204 (Closed, 38/40), CS210 (Open) and CS220 (Spring draft). 29 marks entered, 9 to go. |
| Aisha Rahman (Student) | Year 2 BSc CS. Requested CS204 nine days ago; on CS201; A in CS102 (74%), B in CS110 (64%). |
| Liam Chen (Student) | Year 1 BSc Business Management. BM101, BM102, BM110 approved; withdrew from PS101. |

## 4. Glossary

| Term | Meaning |
|---|---|
| Programme | A degree (BSc Computer Science). A student is admitted to one. |
| Course | One offering of a module in a term and academic year (CS204, Autumn 2026/27). |
| Enrolment | A student's place (or request for a place) on a course, with its mark and grade. |
| Admission | The registry confirming a student's account and linking their programme. |
| Places left | Capacity minus approved and graded enrolments. |
| Marks to enter | Approved enrolments without a grade yet. |

## 5. Module map

| # | Module | Screens |
|---|---|---|
| 01 | [Shell and sign-in](modules/01-shell-auth.md) | Sign in, student sign-up, staff sign-up, inbox, menu |
| 02 | [Enrolment desk](modules/02-enrolment-desk.md) | Enrolment requests, Enrolments, Enrolment record |
| 03 | [Courses](modules/03-courses.md) | Courses (registry), course catalogue (student), Course record |
| 04 | [People and programmes](modules/04-people-programmes.md) | Students, Student record, Programmes, Lecturers |
| 05 | [Teaching](modules/05-teaching.md) | My courses |
| 06 | [Studies](modules/06-studies.md) | My timetable and grades |

## 6. Lifecycles

### 6.1 Enrolment (`enrolment`)

```mermaid
stateDiagram-v2
  [*] --> REQUESTED: student requests / registry adds
  REQUESTED --> APPROVED: approve (place left)
  REQUESTED --> REJECTED: reject (note)
  REQUESTED --> WITHDRAWN: withdraw
  APPROVED --> WITHDRAWN: withdraw
  APPROVED --> GRADED: grade (mark, course Closed)
  REJECTED --> [*]
  WITHDRAWN --> [*]
  GRADED --> [*]
```

| Move | From → To | Who | Guard | Effects |
|---|---|---|---|---|
| approve | REQUESTED → APPROVED | Registry, system | Course Open or Closed; enrolled < capacity | decidedAt, recount, notify student |
| reject | REQUESTED → REJECTED | Registry | Note required | decisionNote = note, recount, notify student with the note |
| withdraw | REQUESTED, APPROVED → WITHDRAWN | Student (own), Registry | Course not Completed | recount |
| grade | APPROVED → GRADED | Lecturer (own courses), system | Mark 0–100 entered; course Closed | mark, grade from mark, gradedAt, recount, notify student |

### 6.2 Course (`course`)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> OPEN: open (lecturer + capacity)
  OPEN --> CLOSED: close
  CLOSED --> OPEN: reopen
  CLOSED --> COMPLETED: complete (all graded)
  COMPLETED --> [*]
```

| Move | From → To | Who | Guard | Effects |
|---|---|---|---|---|
| open | DRAFT → OPEN | Registry | Lecturer and capacity set; capacity ≥ 1 | notify lecturer |
| close | OPEN → CLOSED | Registry | — | notify lecturer: marks can be entered |
| reopen | CLOSED → OPEN | Registry | — | — |
| complete | CLOSED → COMPLETED | Registry | No APPROVED (ungraded) and no REQUESTED enrolments | notify lecturer |

Procedures on a course: **requestEnrolment** (Student, Open), **addStudent** (Registry, Open/Closed: by student
number, creates the request and approves it in one go), **recordMark** (Lecturer, Closed: by student number).

### 6.3 Student record (`studentRecord`)

```mermaid
stateDiagram-v2
  [*] --> PENDING: student signs up
  PENDING --> ADMITTED: admit (programme, year)
  PENDING --> DECLINED: decline (note)
  ADMITTED --> SUSPENDED: suspend (note)
  SUSPENDED --> ADMITTED: reinstate
  DECLINED --> [*]
```

| Move | From → To | Who | Effects |
|---|---|---|---|
| admit | PENDING → ADMITTED | Registry, system | programme, yearOfStudy, admittedAt; programme head-count; notify student |
| decline | PENDING → DECLINED | Registry (note) | notify student with the note |
| suspend | ADMITTED → SUSPENDED | Registry (note) | programme head-count |
| reinstate | SUSPENDED → ADMITTED | Registry | programme head-count |

Procedure on a programme: **admitStudent** (Registry: by student number and year of study).

## 7. Business rules

1. An enrolment is approved only while the course's approved + graded enrolments are fewer than its capacity
   (`approve` pre; `requestEnrolment` also refuses a full course).
2. A student can't request a course they already have a REQUESTED, APPROVED or GRADED enrolment on. After a
   rejection or withdrawal they may ask again (`requestEnrolment` notExists; `addStudent` assert).
3. Grade from mark: 70+ A, 60–69 B, 50–59 C, 40–49 D, below 40 F (`grade` effect).
4. Lecturers grade only enrolments on courses they teach: enrolments copy the course's lecturer and are scoped
   to it, and the Course `afterWrite` hook keeps the copy right if the registry changes the lecturer.
5. Students see only their own enrolments and grades (scope `STUDENT → Enrolment.student`).
6. Students request only Open courses (`requestEnrolment.when = OPEN`); the catalogue lists Open and Closed
   courses only, so drafts are not shown.
7. Marks are entered only while the course is Closed (`grade` pre). Completing a course needs every approved
   enrolment graded and no request left open.
8. Only admitted students can request or be added to courses.
9. A course carries 5–60 credits and 1–500 places, and capacity can't drop below the number already enrolled.
10. Lecturer accounts need the staff code `ASHCOMBE-STAFF-2026`.

## 8. Notifications

| When | To | Title |
|---|---|---|
| A student requests a place | all Registrars | "New enrolment request for CS204" |
| An enrolment is approved | the student | "Your place on CS204 is confirmed" |
| An enrolment is rejected | the student | "Your request for CS201 wasn't approved" + the note |
| A grade is recorded | the student | "Grade recorded for CS204" + the mark |
| A student account is created | all Registrars; the student | "New student account: …" / "Welcome, …" |
| A student is admitted / declined | the student | "Welcome to Ashcombe — your admission is confirmed" / the note |
| A course opens, closes, completes | its lecturer | "CS204 is open for enrolment" … |

## 9. Non-goals

Fees and payments, timetabling clashes and room booking, attendance registers, transcripts as PDFs, email or
SMS (notifications are in-app), prerequisites enforced by the system (the registry judges them), waiting lists,
multiple universities.

## 10. Decisions

1. **One console for all roles.** Student pages share the shell with staff so course and enrolment records are
   one page each; every block carries `roles`.
2. **Students sign up themselves, then the registry admits them.** The compiler can't seed logins for catalog
   rows, and registration can't set a relation. So the student enters the number from their offer letter, and
   *Admit* links the programme and year. `Student.programme` is optional until then.
3. **Lecturers sign up with a staff code**, compared as a literal, because `$settings` isn't available in
   registration steps (D20).
4. **Course.lecturer stays required**, as in the brief. The "Lecturer and capacity are set" guard on `open` is
   kept as `requireFields` plus capacity ≥ 1.
5. **Course offerings carry an academic year** (`2026/27`) as well as the term, so last term's grades and this
   term's courses can sit side by side. Code + academic year is unique.
6. **Lecturer scope on Course and Enrolment.** Lecturers see only their own courses (catalogue browsing is not
   in their brief). Enrolments copy `lecturer` from the course for the scope.
7. **Enrolment copies schedule, room, credits, term and year** from the course. The student timetable can read
   them without a second relation hop, and they stay as they were when the student enrolled.
8. **Grading is one action with the mark as input** (*Record grade*), so "mark is entered" is enforced by the
   required input. Lecturers can also record marks in bulk from the course page by student number.
9. **The registry's *Add a student*** creates a request and approves it in one transaction through the same
   guard, so capacity is never bypassed.
10. **Completing a course also needs open requests decided**, so no request is left dangling on a finished
    course.
11. **Requests stay decidable after a course closes** — Aisha's CS204 request came in while it was open, and
    the registry can still approve it while places remain.
12. **Grade letters carry no colour.** The letter is the data; colour is kept for workflow states, so a table of
    grades never turns into a rainbow.
13. **Heading face:** Source Serif 4 isn't in the compiler's font list; Libre Baskerville (a transitional text
    serif) is the closest match.
14. **Gold accent darkened to #8E6A1F** in light mode, so links and button text pass AA on white. The brief's
    #B8862B is close to the dark-mode gold (#D9AE55).

## 11. Open questions

1. Should prerequisites (CS102 before CS201) be enforced by the system rather than judged by the registry?
2. Should a full course offer a waiting list instead of refusing requests?
3. Should students' year of study advance automatically each September?
4. Is a per-student admission code wanted, rather than trusting the typed student number until the registry
   admits?
