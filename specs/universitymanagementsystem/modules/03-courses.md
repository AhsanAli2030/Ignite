# 03 — Courses

## Courses — `/desk/courses` (Registrar view)

`crud` block on Course: code, title, term, academic year, lecturer, enrolled, capacity, places left, state.
Tabs: All · Draft · Open · Closed · Completed. Search code/title; facets term and lecturer; sorted by code.
**New course** and **Edit** dialogs use `ui.form` (code, title, credits, lecturer, capacity, term, academic year,
schedule, room, description). Row actions: Open for enrolment, Close enrolment, Reopen, Mark completed.
Invariants answer in the dialog: credits 5–60, capacity 1–500 and not below enrolled; code + year unique.

## Course catalogue — same page, Student view

- Header "Choose your courses", lead on how places are confirmed.
- `tabs` Autumn · Spring · Summer (URL param `term`). Each tab is the `catalogue` fragment: Open and Closed courses
  for that term as `card`s: "CS204 · Databases", lecturer, "20 credits · 2026/27", status in student words
  ("Enrolment closed"), a meter "2 places left", **Course details** link and **Request a place** button.
- The button is offered only on Open courses. A refusal (not admitted, already requested, full) shows the reason.
- Empty term: "Nothing open this term yet — courses appear here once the registry opens them."
- Drafts never appear (filter Open/Closed).

## Course — `/desk/courses/[id]`

| Part | Registrar | Lecturer (own) | Student |
|---|---|---|---|
| Record (8) | Header title, code, state, facts credits · enrolled · capacity · places left; sections Teaching, Enrolment (requests, marks to enter), About; **Edit** | same, read-only, no Enrolment section | same as lecturer |
| Actions (4) | Course moves + **Add a student** (student number) | **Record a mark** (student number, mark) while Closed | **Request a place** while Open |
| Students | All enrolments: student, number, state, mark, grade; row actions | own course's enrolments; Record grade per row | — |
| Your enrolment | — | — | their own enrolment on this course, or "You haven't asked for a place on this course." |
| History | course timeline | course timeline | — |
