# 05 — Teaching

## My courses — `/desk/teaching` (Lecturer landing)

**Purpose:** what I teach, how full each course is, and the marks still to enter.

| Part | Content | Kit |
|---|---|---|
| Header | Eyebrow = the lecturer's department; "My courses"; action "My students" | `pageHeader` |
| KPIs | Courses · Marks to enter (APPROVED) · Grades recorded · Requests pending — all scoped to own courses | `kpi` ×4 |
| Courses I teach (left) | One card per course: "CS204 · Databases", "Autumn 2026/27", schedule, state; meter "38 of 40 places", "9 marks to enter"; card → course | `each` + `card` + `meter` |
| Marks to enter (right) | APPROVED enrolments by student number: student, number, course → enrolment record (Record grade) | `dataTable` |

- No courses: "No courses assigned yet — the registry assigns courses to lecturers."
- Nothing to mark: "Every approved student has a grade. Nothing to enter."
- Marks can only be recorded while a course is Closed. On an Open course, *Record grade* shows that reason.
- Bulk entry: Course page › **Record a mark** (student number + mark).
