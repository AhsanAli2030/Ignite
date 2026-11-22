# 06 — Studies

## My timetable and grades — `/desk/studies` (Student landing)

**Purpose:** my term at a glance: where I need to be, what's still pending, and how I've done.

| Part | Content | Kit |
|---|---|---|
| Header | Eyebrow = student number; "Hello, *Aisha Rahman*"; action "Course catalogue" | `pageHeader` |
| Admission banner | Only while PENDING: "Your admission is being confirmed…" | `emptyState` (card) |
| Facts | Programme · Year of study · Credits this term · Credits earned · Average mark | `facts` (tiles) |
| My timetable (left) | APPROVED enrolments: course, when (schedule), room, credits → enrolment | `dataTable` |
| Requests (right) | REQUESTED / REJECTED / WITHDRAWN, newest first: course, status in student words ("Waiting for the registry"), "Asked 9 days ago" | `each` + `status` |
| Grades (full width) | GRADED enrolments, newest first: course, term + year, credits, mark %, grade | `dataTable` |

- Empty timetable: "No confirmed places yet. Request courses from the catalogue."
- Empty requests: "No open requests. Browse the catalogue to ask for a place."
- Empty grades: "No grades yet. They appear here as your lecturers record them."
- Withdraw: open the enrolment › **Withdraw** (confirm). Rejections show the registry's note on the record.
