# 02 — Enrolment desk

## Enrolment requests — `/desk/requests` (Registrar landing)

**Purpose:** clear the queue without overfilling a course.

| Part | Content | Kit |
|---|---|---|
| Header | "Registry · {weekday}", "Enrolment requests", lead on capacity; action "All enrolments" | `pageHeader` |
| KPIs | Requests waiting · Courses open · Places left on open courses · Awaiting admission (→ Students) | `kpi` ×4 in `@kpis` |
| Queue (left) | REQUESTED enrolments: student (title), course, student number, requested; inline **Approve** / **Reject** (note dialog); row → record | `queue` |
| Course fill (right) | Open + Closed courses, fewest places left first (8): code · title, state dot, meter "38 of 40 places", "2 requests waiting" | `each` + `meter` + `status` |

- Approving on a full course fails with "This course is full — there are no places left"; the row stays.
- Empty queue: "No requests waiting. New requests appear here the moment a student asks for a place."
- Empty fill panel: empty state with "Go to courses".

## Enrolments — `/desk/enrolments` (Registrar; Lecturer as "My students")

`table` block: reference, course, student, state, mark, grade, requested. Tabs: All · Requested · Approved · Graded ·
Withdrawn · Rejected. Search on reference and student number; facets grade and term; newest first, 25 per page.
Row actions: every transition the viewer may run (registrar: approve/reject/withdraw; lecturer: record grade).
Lecturers see only enrolments on their courses (scope). Empty: "No enrolments match. Try another tab or clear the
search."

## Enrolment — `/desk/enrolments/[id]` (all, scoped)

| Part | Content | Kit |
|---|---|---|
| Record (8) | Header: course, student, state; facts mark · grade · credits · requested. Sections: Student and course · Timetable (schedule, room) · Decision (decided, note, graded) | `record` |
| Next step (4) | Approve, Reject (note), Withdraw (confirm), Record grade (mark 0–100). Unavailable actions show the server's reason ("Marks can be entered once enrolment has closed…") | `workflowActions` |
| History | Every move with actor, time and note | `timeline` |

A student opening someone else's enrolment gets 404.
