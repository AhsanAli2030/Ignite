# 04 — People and programmes (Registrar)

## Students — `/desk/students`

Header lead: students create their own account; admit them here. Action → Programmes.
`table` block on Student: student number, full name, programme, year, state, credits earned. Tabs: All · Awaiting
admission · Admitted · Suspended · Declined. Search number/name/email; facet programme; sorted by number.
Row actions: **Admit** (programme picker, year of study), **Decline** (note), **Suspend** (note), **Reinstate**.
Empty: "No students match. New accounts appear under Awaiting admission."

## Student — `/desk/students/[id]`

| Part | Content | Kit |
|---|---|---|
| Record (8) | Header name, number, state; facts year · credits this term · credits earned · average mark. Sections Studies (programme, year, admitted, courses graded) and Contact (email, date of birth). **Edit**: name, number, programme, year, date of birth | `record` |
| Admission (4) | Admit / Decline / Suspend / Reinstate | `workflowActions` |
| Enrolments | course, term, year, state, mark, grade → enrolment | `related` |
| Admission history | state moves with notes | `timeline` |

## Programmes — `/desk/programmes`

`crud` on Programme: code, name, level, duration, school, students. Search; facet level; create, edit, delete
(delete fails while students are linked: Restrict). Row action **Admit a student**: student number + year of
study → finds the PENDING account and runs *Admit* with this programme. Errors: "No student account has that
number yet", "That student has already been admitted or declined".

## Lecturers — `/desk/lecturers`

`crud` on Lecturer (no create: staff sign up with the staff code): full name, job title, department, email,
courses. Edit full name, job title, department, office. Search name/email/department.
