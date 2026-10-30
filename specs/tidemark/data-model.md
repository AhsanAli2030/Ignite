# TIDEMARK — data model

This is the reference app's 53 models, re-modelled for the CodeCraft generator. Each entity gets `id`, `createdAt` and
`updatedAt`; workflow subjects also get `state`. `?` marks an optional field, `!` a unique one, `=x` a default.
**Scope** means EMPLOYEE sees only their own rows.

**Why the model changes** (each change is noted in the tables below and in elements.md §D):

| Reference app *(from code)* | TIDEMARK | Why |
|---|---|---|
| Two id spaces (User, Employee) and no foreign keys; cascades done by hand | One principal (`Employee`, bound to its login) and declared relations | The generator owns relations and cascades |
| Many check-in/out segments per day; durations computed on read | **`AttendanceDay`**: one row per person per day, with office, home and break minutes, first-in and last-out | "Logged ≤ attended" becomes a stored check (D2, D8) |
| Ledger, balances, accrual and capacity computed on read | Running totals on `Employee` and `AttendanceDay`, kept by `aggregate` steps | No computed views yet (D1) |
| Free state changes guarded by target | An explicit work-item lifecycle with named transitions | Clearer and auditable (D3) |
| Soft delete in ITEM/SUBTREE modes, plus a bin | A `REMOVED` state with *Restore* | D5 |
| Primary sprint plus pinned sprints with split estimates | One sprint per item, plus a tentative `plannedSprint` | Pins are a tree/scheduling feature (D4) |
| 12 append-only audit tables | Workflow history (state changes with notes) | D7 |

```mermaid
erDiagram
  Employee ||--o{ AttendanceDay : days
  Employee ||--o{ TimeEntry : time
  Employee ||--o{ Payout : payouts
  Employee ||--o{ Adjustment : adjustments
  Employee ||--o{ EmployeeSkill : skills
  Expertise ||--o{ EmployeeSkill : people
  Project ||--o{ Sprint : sprints
  Project ||--o{ ProjectMember : members
  Project ||--o{ WorkItem : items
  Sprint ||--o{ WorkItem : items
  WorkItem ||--o{ WorkItem : children
  WorkItem ||--o{ Dependency : dependsOn
  WorkItem ||--o{ ChecklistItem : checklist
  WorkItem ||--o{ Comment : comments
  WorkItem ||--o{ Risk : risks
  WorkItem ||--o{ DayEntry : progress
  WorkItem ||--o{ TimeEntry : time
  AttendanceDay ||--o{ TimeEntry : logged
  Employee ||--o{ Conversation : asks
  Conversation ||--o{ AskMessage : messages
  Device ||--o{ UsageDay : usage
```

## People

### Employee — principal of EMPLOYEE (created by the `employeeSignup` registration)
| Field | Type | Notes |
|---|---|---|
| user | → User (unique) | The login |
| email | string! | |
| firstName, lastName | string | |
| title | string? | Job title |
| region | enum `PK` `UAE` `UK` `US` `EU` `OTHER` | "Team by region" *(observed)* |
| timezone | string=Asia/Karachi | IANA |
| employmentType | enum `SALARIED` `HOURLY` | |
| committedDailyMinutes | int=480 | |
| joinedOn | date? | |
| confirmedOn | date? | Empty means still on probation |
| onProbation | boolean=true | Set by admins (the reference derives it) |
| active | boolean=true | |
| photoUrl | string? | No uploads (D11) |
| locked | boolean=false | Attendance lock (simplified, D17) |
| lockedReason | string? | |
| inviteCode | string? | Checked at sign-up, then cleared |
| **Running totals** (system) | int | `workedMinutes`, `requiredMinutes`, `loggedMinutes`, `paidMinutes`, `adjustMinutes`, `balanceMinutes` (worked − required + adjustments − paid), `leaveFullDays`, `leaveHalfDays`, `openItems` |

### Expertise and EmployeeSkill
- **Expertise:** `name!`, `active`.
- **EmployeeSkill:** `employee`, `expertise`, unique pair.

## Attendance and pay

### AttendanceDay — scope `employee`
| Field | Type | Notes |
|---|---|---|
| employee | → Employee (`days`) | |
| date | date | Unique with employee |
| kind | enum `WORKDAY` `LEAVE_FULL` `LEAVE_HALF` `LEAVE_SHORT` `HOLIDAY` `PROBATION_LEAVE` | |
| firstIn, lastOut | datetime? | |
| officeMinutes, homeMinutes, breakMinutes | int=0 | |
| attendedMinutes | int (system) | office + home |
| requiredMinutes | int (system) | The person's committed minutes on a working day; half for half leave; 0 for full leave or a holiday |
| loggedMinutes | int=0 (system) | Σ time entries that day |
| invalid | boolean (system) | lastOut ≤ firstIn, or more than 12 h in one bucket *(from code)* |
| note | text? | |

### CalendarDay
`key!` (the ISO date), `date`, `isWorkingDay=true`, `expectedMinutes?`, `holidayName?`. Admin only.

### Payout, Adjustment
- **Payout:** `employee`, `paidOn` (date), `minutes` (≥ 1), `note?`.
- **Adjustment:** `employee`, `date`, `minutes` (signed), `reason`.

Both keep the employee's running totals through hooks.

## Work

### Project
`code!`, `name`, `description?`, `active`, `deadline?` (date), `originalDeadline?` (date, system; written once by a hook),
`color` enum (indigo, teal, amber, rose, violet, slate), `tags?` (comma-separated; D8 of MERIDIAN).

### ProjectMember
`project`, `employee`, unique pair. Membership gates risks and shared checklist items in the reference app *(from code)*.

### Sprint — workflow `sprint` (PLANNED → ACTIVE → CLOSED, on timers)
`key!` (e.g. `ATL-S12`), `project`, `name`, `startsAt` / `endsAt` (datetime, 09:00 and 18:00), `goal?`.

### WorkItem — workflow `workItem`
| Field | Type | Notes |
|---|---|---|
| ref | string! (system, numbered `TM-1001`…) | The "#412" in the reference app |
| project | → Project | |
| parent | → WorkItem? (`children`) | Kind ladder EPIC → FEATURE → STORY → TASK/BUG, checked by `createItem` (D4) |
| kind | enum `EPIC` `FEATURE` `STORY` `TASK` `BUG` | |
| title | string | |
| description | text? | Markdown typed by hand (D6) |
| sprint | → Sprint? | |
| plannedSprint | → Sprint? (`tagged`) | Tentative, from the pipeline |
| assignee | → Employee? (`assigned`) | |
| priority | enum `P1` … `P10` | Bands: P1–2 critical, P3–4 high, P5–6 medium, P7–10 low |
| risk | enum `NONE` `LOW` `MEDIUM` `HIGH` | |
| stage | enum `ARCHIVE` `REQUESTED` `DISCOVERY` `SPEC_GATHERING` `FINALIZATION` `READY` | Pipeline |
| startsOn, endsOn | date? | |
| estimateMinutes, remainingMinutes | int? | |
| loggedMinutes | int=0 (system) | Σ time entries |
| blockedReason | text? (system) | |
| completedAt | datetime? (system) | |
| tags | string? | |
| openChecks | int=0 (system) | Open mandatory checklist items |

### Dependency
`item` → WorkItem (`dependsOn`), `blocker` → WorkItem (`blocks`), unique pair (finish-to-start).

### ChecklistItem, Comment, Risk, DayEntry
| Entity | Fields |
|---|---|
| **ChecklistItem** | `item`, `text`, `mandatory` (gates *Done*), `done`, `sortOrder` |
| **Comment** | `item`, `authorName` (system), `body` (text), `role` (system) |
| **Risk** (workflow `risk`: OPEN → AVOIDED / LANDED) | `item`, `title`, `note?`, `daysAtRisk?`, `addressee` → Employee?, `outcomeNote?` |
| **DayEntry** | `item`, `employee`, `date`, `amount` enum (`NONE`, `HALF`, `FULL`, `EXTRA`), `reason?` (required below `FULL`), unique (item, date) |

### TimeEntry — scope `employee`
`item`, `employee`, `day` → AttendanceDay, `date`, `minutes`, `note?`. Created by `logTime`, which refuses when the
minutes exceed what was attended that day, or when the item is REMOVED.

## AI and integrations

| Entity | Fields | Notes |
|---|---|---|
| **Conversation** (scope `employee`) | `employee`, `title` | Ask history |
| **AskMessage** | `conversation`, `sender` (`USER`, `ASSISTANT`, `SYSTEM`), `body` | No model (D10). The `ask` procedure stores the question and posts a system reply pointing to the right dashboard. |
| **Device** | `key!`, `label`, `owner` → Employee?, `timezone`, `active`, `lastSeenAt?` | Seeded telemetry (D13) |
| **UsageDay** | `key!`, `device`, `date`, `model` enum, `effort` enum, `requests`, `sessions`, `inputTokens`, `outputTokens`, `costCents` money | |
| **ApiToken** (scope `employee`) | `employee`, `label`, `prefix` (system), `lastUsedAt?` | Listing and revoke only (D14) |

## Settings
| Key | Type | Value | Public |
|---|---|---|---|
| `inviteCode` | string | env `TIDEMARK_INVITE` | no |
| `lockThresholdDays` | int | 3 | yes |
| `leaveDaysPerYear` | int | 18 | yes |
| `blockedStaleDays` | int | 30 | no |
