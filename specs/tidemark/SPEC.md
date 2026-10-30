# TIDEMARK — master spec

## 1. Product summary
TIDEMARK is where a product team plans its work, records the days it worked, and logs time against the plan. It ties
three things together that teams usually keep apart:

1. **The plan:** projects, sprints, and a work-item hierarchy (Epic → Feature → Story → Task / Bug). It flows through a
   pre-sprint pipeline (stages) into sprints and across a board (lifecycle states).
2. **The day:** each person records one attendance day (office, home and break minutes, or a kind of leave). A ledger
   compares worked with required minutes, net of adjustments and paid-out hours.
3. **The link:** time is logged against items, **never more than was attended that day**, and owners record daily
   progress on the containers they own. So a plan's progress, a person's load and the attendance ledger all read from
   the same facts.

Around them sit:
- dashboards (Pulse, Presence, Workload, Analytics, Reports);
- notifications;
- an Ask page;
- AI-coding usage per machine;
- admin tools: employees, expertise, paid hours, adjustments, attendance lock, bin, import.

## 2. Principles
1. **One fact, many views.** Attendance, time and progress are each recorded once. Everything else is a view or a running total.
2. **Explicit lifecycles.** The reference app lets any state jump to any other. TIDEMARK names every move (Start, Ready for QA, Pass QA, Done, Release, Block, Reopen, Remove), records it with its note, and refuses the moves that break a rule.
3. **Calm by default.** One accent colour, white cards on an off-white canvas, a dark sidebar grouped by intent (My work / Plan / People & time / Insights / Admin), no module switching. Detail lives one click away, not in a modal stack.
4. **Personal data stays personal.** An employee sees their own days, time, standing and questions. Pay data (payouts, adjustments) and the team ledger are admin-only.
5. **Honest gaps.** Where the generator can't yet do what the reference app does (a Gantt, rich text, uploads, AI, imports, computed ledgers), TIDEMARK ships the closest fallback, and elements.md names the missing piece.

## 3. Roles and personas
| Role | Who | Lands on | Can |
|---|---|---|---|
| **ADMIN** | Engineering / operations manager | Home | Everything: plan and schedule, run sprints, pipeline, all attendance and pay, dashboards, employees, lock, bin |
| **EMPLOYEE** | Engineer, designer, QA, product | Home | Work any item (create, move, comment, raise risks); own attendance and time; own progress; Ask; settings and own standing |

There are two roles, as in the reference app *(from code)*. The reference app has no team-lead role; "leads" are admins.

**Personas:**
- **Maya, engineer:** starts tasks, logs time at the end of the day, records a half day of progress with a reason.
- **Omar, QA:** pulls Ready-for-QA cards, passes or reopens them with a note, raises a risk.
- **Hana, admin:** shapes the pipeline, adds work to sprints, watches Pulse and Workload, records payouts, unlocks someone who caught up.

## 4. Glossary
| Term | Meaning |
|---|---|
| Work item | An epic, feature, story, task or bug, numbered `TM-1001`… |
| State | Where an item is in its lifecycle (New … Released, Blocked, Paused, Reopened, Removed) |
| Stage | Where an epic or feature is in the pre-sprint pipeline (Requested → Discovery → Spec gathering → Finalization → Ready) |
| Tagged for | A tentative sprint chosen in the pipeline, before the item joins the sprint |
| Attendance day | One row per person per day: office, home and break minutes, or leave |
| Attended / required / logged | Office + home minutes; what the day asks (committed minutes, half for half leave, 0 for leave or holiday); minutes logged on items |
| Balance | Worked − required + adjustments − paid, in minutes |
| Daily progress | How much of a day a container moved: nothing, half, full, more. Below full needs a reason |
| Lock | An admin-set block on recording days and logging time for someone who stopped logging |

## 5. Module map
| # | Module | TIDEMARK pages | Workflows / procedures | Spec |
|---|---|---|---|---|
| 1 | Shell & home | login, join, home, inbox, settings | employeeSignup | [01](modules/01-shell-home.md) |
| 2 | Attendance | attendance, time (record a day) | recordDay, recordDayFor | [02](modules/02-attendance.md) |
| 3 | Ledger & leave | ledger, leave, payouts, adjustments | hooks keep the running totals | [03](modules/03-ledger-leave.md) |
| 4 | Calendar, quality, lock | calendar, quality, lock | lockAccount, unlockAccount | [04](modules/04-calendar-quality-lock.md) |
| 5 | People | employees, employee, expertise, settings | confirmEmployee | [05](modules/05-people-expertise-settings.md) |
| 6 | Projects & sprints | projects, sprints, sprint | sprint (timers) | [06](modules/06-projects-sprints.md) |
| 7 | Work items | items, item, item-new, backlog, bin | workItem, createItem, comment, raiseRisk, risk | [07](modules/07-work-items.md) |
| 8 | Board & pipeline | board, pipeline | moveStage, tagForSprint | [08](modules/08-board-pipeline.md) |
| 9 | Sprint planning | sprint, item (Add to sprint) | addToSprint | [09](modules/09-sprint-planning.md) |
| 10 | Timeline & scheduling | timeline | — (C3, D4) | [10](modules/10-gantt-scheduling.md) |
| 11 | Time & progress | time, progress | logTime, recordProgress | [11](modules/11-time-log-progress.md) |
| 12 | Insights | pulse, presence, workload, analytics, reports | — | [12](modules/12-insights.md) |
| 13 | Notifications & alerts | inbox, bell | notify effects | [13](modules/13-notifications-alerts.md) |
| 14 | Ask, AI usage, tokens, import | ask, conversation, ai-usage, settings, import | startConversation, askFollowUp | [14](modules/14-assistant-ai-usage-tokens.md) |

## 6. Lifecycles

```mermaid
stateDiagram-v2
  direction LR
  [*] --> NEW
  NEW --> ACTIVE: start
  PAUSED --> ACTIVE: start
  REOPENED --> ACTIVE: start
  ACTIVE --> PAUSED: pause
  ACTIVE --> READY_FOR_QA: ready for QA
  REOPENED --> READY_FOR_QA: ready for QA
  READY_FOR_QA --> QA_IN_PROGRESS: start QA
  QA_IN_PROGRESS --> READY_TO_MERGE: pass QA
  ACTIVE --> DONE: done
  QA_IN_PROGRESS --> DONE: done
  READY_TO_MERGE --> DONE: done
  DONE --> READY_FOR_RELEASE: ready for release
  READY_FOR_RELEASE --> RELEASED: release
  BLOCKED --> ACTIVE: unblock
  REMOVED --> NEW: restore (admin)
  RELEASED --> [*]
```

Three moves come from many states, so they are listed rather than drawn:
- **block** (note): from NEW, ACTIVE, PAUSED, REOPENED, READY_FOR_QA, QA_IN_PROGRESS → BLOCKED;
- **reopen** (note): from READY_FOR_QA, QA_IN_PROGRESS, READY_TO_MERGE, DONE, READY_FOR_RELEASE → REOPENED;
- **remove** (note): from NEW, ACTIVE, BLOCKED, PAUSED, REOPENED, READY_FOR_QA → REMOVED.

The full role × action table is in [access.md](access.md); journeys are in [flows.md](flows.md).

| Workflow | States | Notes |
|---|---|---|
| `workItem` | as above, 12 states, `RELEASED` final | Done needs every mandatory checklist item ticked. Block and Reopen need a note, which is stored in the history and notified. Done and Block notify the parent's owner. |
| `sprint` | PLANNED → ACTIVE → CLOSED | Starts and closes on its dates (timers); an admin can start or close early |
| `risk` | OPEN → AVOIDED / LANDED | Raised on an item, addressed to a person (notified); "It happened" needs a note |

## 7. Business rules
**Work items**
1. **Kind ladder.** A parent is one level up, in the same project and not in the bin. Epics have no parent (`createItem`). *(from code)*
2. **Dates.** The end date can't be before the start (an invariant). Containment inside the parent's window is a gap (D4).
3. **Completing** sets remaining to 0 and stamps `completedAt`. Reopening clears it.
4. **Removing** sends the item to the bin. Only an admin restores it, as New.
5. **Comments, risks and progress** are posted through procedures that notify the right person: the assignee, the addressee, or the parent's owner.

**Attendance and time**

6. **One attendance day per person per date.** Check-out must be after check-in. A bucket over 12 hours marks the day invalid (Data quality).
7. **Required minutes** are the person's committed minutes on a workday, half for half leave, and 0 for full leave, holiday or probation leave.
8. **Logging time needs the day recorded first.** Logged minutes for a day never exceed attended minutes. Removed items can't take time. Each log lowers the item's remaining estimate.
9. **Daily progress** can be recorded only by the item's owner, only on epics, features and stories, once per item per day, with a reason below a full day.
10. **Locked accounts** can't record days or log time until an admin unlocks them. *(The reference app locks automatically after N days without logged time; that sweep is gap D17.)*

**Ledger**

11. **Balance** = worked − required + adjustments − paid. It is kept by hooks on every day, payout and adjustment.
12. **Leave** is counted in full and half days. The 18-day entitlement and its accrual from confirmation are documented, but not computed (D1).

## 8. Notifications (in-app)
| Event | To |
|---|---|
| Item assigned at creation; added to a sprint | Assignee |
| Item blocked; item done | The parent item's owner |
| Item reopened; comment posted | Assignee |
| Risk addressed to someone | That person |
| Account locked / unlocked | That person |
| Welcome after sign-up | The new employee |

The reference app's daily-alerts sweep (blocked 30 days, missing plan, 3 unlogged days, with digests) is listed as
gap D17. See [modules/13](modules/13-notifications-alerts.md).

## 9. Non-goals in this build
- Gantt editing.
- The auto-scheduler.
- PPTX sprint decks.
- xlsx import and CSV/Excel export.
- Rich-text descriptions with images.
- File attachments.
- Live (SSE) updates.
- A real AI assistant.
- Telemetry ingest.
- Token issuing and the MCP server.

Each one has an entry in elements.md §C or §D.

## 10. Open questions
The module files end with their own questions. These change the model:
1. **Lock rule:** should a recorded attendance day or a leave day count as "covered", or only logged time (as the reference app's code does)?
2. **Attendance shape:** keep TIDEMARK's one row per day, or bring back free segments (needs D2 and D8)?
3. **Leave accrual:** which of the reference app's three live accrual rules is the true one?
4. **Visibility:** should employees see the team's blocked, overdue and risk lists on Home (the reference app does)?
5. **Ask:** is a store-and-route Ask useful before an AI provider exists (D10), or should it stay starter links only?
6. **Progress granularity:** half steps (the reference) or quarter steps?
