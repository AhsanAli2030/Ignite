# TIDEMARK — access

There are two roles, as in the reference app *(from code)*: **ADMIN** and **EMPLOYEE** (staff). Every account is
one or the other. The backend is the boundary: each endpoint checks the role, scopes rows to the signed-in employee
where listed below, and returns 403 otherwise. The menu and page gating are courtesy only.

## 1. Principal and scopes
- **Principal.** An EMPLOYEE's principal is their `Employee` row, linked through `Employee.user`. It is created when
  they join at `/join` with the invite code (`employeeSignup`).
- **Scoped entities.** An employee reads and writes only their own rows; an admin sees every row.

| Entity | Scoped by | Effect for an employee |
|---|---|---|
| AttendanceDay | `employee` | Only their own days on Attendance, Data quality, Time |
| TimeEntry | `employee` | Only their own time log |
| Conversation, AskMessage | `employee` | Only their own Ask history |
| ApiToken | `employee` | Only their own tokens |

- **Not scoped:** work items, sprints, projects, comments, risks and daily progress are team-wide in the reference app
  and stay so. Any employee can read and work any item.
- **Admin-only:** Payout, Adjustment, Device, UsageDay. The team ledger (balances) is admin-only. An employee sees their
  own standing under Settings.

## 2. Role × page
`✓` full · `own` own rows only · `view` read-only · `—` hidden and refused.

| Group | Page | Path | Admin | Employee |
|---|---|---|---|---|
| — | Login, Join | `/`, `/join` | public | public |
| My work | Home | `/app` | ✓ | ✓ (own blocks) |
| | My items | `/app/my-items` | — | ✓ |
| | Time | `/app/time` | — | own |
| | Daily progress | `/app/progress` | — | ✓ |
| | Ask, Conversation | `/app/ask`, `/app/ask/[id]` | — | own |
| | Inbox | `/app/inbox` | ✓ | ✓ |
| | Settings | `/app/settings` | ✓ | ✓ + "Your standing" |
| Plan | Board | `/app/board` | ✓ | ✓ |
| | Work items, item, new item | `/app/items…` | ✓ | ✓ |
| | Backlog | `/app/backlog` | ✓ | ✓ |
| | Pipeline | `/app/pipeline` | ✓ | — |
| | Sprints, sprint | `/app/sprints…` | ✓ | view |
| | Timeline | `/app/timeline` | ✓ | view |
| | Projects | `/app/projects` | ✓ | — |
| People & time | Attendance | `/app/attendance` | ✓ (everyone, record for anyone) | own |
| | Ledger | `/app/ledger` | ✓ | — |
| | Leave | `/app/leave` | ✓ | — |
| | Data quality | `/app/quality` | ✓ | own |
| | Presence | `/app/presence` | ✓ | — |
| | Calendar | `/app/calendar` | ✓ (edit) | view |
| Insights | Pulse, Workload, Analytics, Reports | `/app/pulse…` | ✓ | — |
| Admin | Employees, employee, Expertise | `/app/employees…`, `/app/expertise` | ✓ | — |
| | Payouts, Adjustments | `/app/payouts`, `/app/adjustments` | ✓ | — |
| | Lock | `/app/lock` | ✓ | — |
| | AI usage, Import, Bin, Flows, Staff | `/app/ai-usage…` | ✓ | — |

Pages on the authenticated surface are not gated by `roles` at runtime (elements.md **D21**). So every block on an
admin page also carries the role, and an employee who types an admin URL sees an empty page. The API refuses the data
either way.

## 3. Role × action

### Work items (`workItem` workflow)
| Action | From | To | Admin | Employee | Guard |
|---|---|---|---|---|---|
| createItem | — | NEW | ✓ | ✓ | Kind ladder: a parent one level up, same project, not removed |
| start | NEW, PAUSED, REOPENED | ACTIVE | ✓ | ✓ | — |
| block | NEW … QA_IN_PROGRESS | BLOCKED | ✓ | ✓ | Note required; notifies the parent's owner |
| unblock | BLOCKED | ACTIVE | ✓ | ✓ | — |
| pause | ACTIVE | PAUSED | ✓ | ✓ | — |
| sendToQa | ACTIVE, REOPENED | READY_FOR_QA | ✓ | ✓ | — |
| startQa | READY_FOR_QA | QA_IN_PROGRESS | ✓ | ✓ | — |
| passQa | QA_IN_PROGRESS | READY_TO_MERGE | ✓ | ✓ | — |
| reopen | READY_FOR_QA … READY_FOR_RELEASE | REOPENED | ✓ | ✓ | Note required; clears `completedAt` |
| complete | ACTIVE, QA_IN_PROGRESS, READY_TO_MERGE | DONE | ✓ | ✓ | No open mandatory checklist item |
| readyForRelease | DONE | READY_FOR_RELEASE | ✓ | ✓ | — |
| release | READY_FOR_RELEASE | RELEASED (final) | ✓ | ✓ | — |
| remove | NEW … READY_FOR_QA | REMOVED | ✓ | ✓ | Note required |
| restore | REMOVED | NEW | ✓ | — | — |
| comment, raiseRisk | — | — | ✓ | ✓ | Notifies the assignee or addressee |
| logTime | — | — | — | ✓ | Day recorded; logged ≤ attended; item not removed; account not locked |
| recordProgress | — | — | — | ✓ | Owner only; epic, feature or story; once a day; reason below a full day |
| moveStage, tagForSprint, addToSprint | — | — | ✓ | — | Epics and features (stage); sprint in the same project |

### Other
| Action | Admin | Employee | Guard |
|---|---|---|---|
| Sprint begin / finish | ✓ (early) | — | Timers at `startsAt` / `endsAt` |
| Risk avoid / land | ✓ | ✓ | "Landed" needs a note |
| recordDay | — | ✓ | One per date; check-out after check-in; not locked |
| recordDayFor | ✓ | — | The same rules, for any employee |
| lockAccount, unlockAccount | ✓ | — | Notifies the person |
| confirmEmployee | ✓ | — | Ends probation |
| Payouts, adjustments (CRUD) | ✓ | — | Hooks recompute the employee's totals |
| Calendar days, expertise, projects, members (CRUD) | ✓ | view | — |
| Checklist items | ✓ | ✓ | — |
| API tokens | revoke any | create, revoke own | Issuing a real secret is gap D14 |

## 4. Known gaps
- **D19, field-level reads:** an employee can read `Employee` running totals (balance, paid minutes) through the
  employee list API, though no page shows them.
- **D21:** page `roles` aren't gated on the authenticated surface. Handled here by gating every block.
- **No team-lead role**, as in the reference app (SPEC §10, open question).
