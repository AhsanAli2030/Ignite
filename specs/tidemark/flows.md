# TIDEMARK — flows

These are end-to-end journeys through the generated app. Each one names the workflow step or procedure that does the
work, so it can be traced in `workflows/`. The demo people are invented (README).

## 1. Joining the team
```mermaid
sequenceDiagram
  actor N as New employee
  participant W as /join
  participant A as API
  N->>W: name, email, password, invite code
  W->>A: register employeeSignup
  alt code ≠ tidemark-2026
    A-->>W: 409 "That invite code isn't valid"
  else valid
    A->>A: create User (EMPLOYEE) + Employee (probation, committed 480 min)
    A-->>N: signed in, lands on Home, "Welcome" in the inbox
  end
```
The admin then confirms them (`confirmEmployee`), adds skills on Expertise and adds them to project teams.
*(The reference app has admins create accounts and hand over a first password; that path is gap D15.)*

## 2. A working day (employee)
```mermaid
flowchart LR
  A[Home: "Record today"] --> B[recordDay: office / home / break minutes, or a leave kind]
  B -->|locked| X[409: account locked, ask an admin]
  B --> C[Time: logTime on an item]
  C -->|no day yet| Y[409: record the day first]
  C -->|minutes > attended − logged| Z[409: more than you attended]
  C --> D[Item remaining −= minutes; Employee and AttendanceDay totals updated]
  D --> E[Daily progress: recordProgress on owned epics / features / stories]
  E -->|below full, no reason| W[409: say why]
```
Hooks keep three running totals in step: attended and logged minutes on the day, worked minutes on the employee, and the
balance (worked − required + adjustments − paid).

## 3. An item's life (team)
```mermaid
sequenceDiagram
  actor M as Maya (engineer)
  actor O as Omar (QA)
  actor H as Admin
  H->>H: createItem Story under a Feature (kind ladder checked)
  H->>H: addToSprint (the assignee is notified)
  M->>M: start → ACTIVE
  M->>M: block "waiting on API keys" (the parent's owner is notified)
  M->>M: unblock → ACTIVE, then sendToQa → READY_FOR_QA
  O->>O: startQa → QA_IN_PROGRESS
  alt fails
    O->>M: reopen "totals off by one" (Maya is notified) → REOPENED
    M->>M: start … sendToQa again
  else passes
    O->>O: passQa → READY_TO_MERGE
  end
  M->>M: complete
  Note over M: refused (409) while a mandatory checklist item is open
  M->>M: tick the checklist, complete → DONE (remaining 0, completedAt set)
  H->>H: readyForRelease → release → RELEASED
```
Off the main path, `remove` (with a note) sends an item to the Bin, and only an admin can `restore` it, as NEW.

## 4. Planning (admin)
```mermaid
flowchart LR
  R[Requested] --> D[Discovery] --> S[Spec gathering] --> F[Finalization] --> RD[Ready]
  RD -->|tagForSprint| T[Tagged for a sprint: tentative]
  T -->|addToSprint| P[In the sprint: firm]
  P --> B[Board: items flow through the lifecycle]
```
- Epics and features move through the stages with `moveStage` on the Pipeline page.
- Sprints start and close on their dates (timers), or early by an admin.
- Capacity lanes (C5), drag scheduling on a Gantt (C3) and the auto-scheduler (D22) are gaps. The sprint page shows meters and a
  dated table instead.

## 5. Risks
```mermaid
stateDiagram-v2
  [*] --> OPEN: raiseRisk on an item (addressee notified)
  OPEN --> AVOIDED: avoid
  OPEN --> LANDED: land (note required)
```

## 6. Ledger and pay (admin)
```mermaid
flowchart LR
  AD[AttendanceDay saved] -->|hook| E[Employee.workedMinutes, requiredMinutes]
  PO[Payout recorded] -->|hook| E2[Employee.paidMinutes]
  AJ[Adjustment recorded] -->|hook| E3[Employee.adjustedMinutes]
  E & E2 & E3 --> BAL[balance = worked − required + adjusted − paid]
  BAL --> L[Ledger page: admin] & ST[Settings "Your standing": that employee]
```

## 7. Lock and unlock
An admin locks someone who stopped logging (`lockAccount`, which notifies them). While locked, `recordDay` and `logTime`
are refused. Once they catch up through the admin (`recordDayFor`), the admin unlocks them (`unlockAccount`).
The reference app's automatic sweep after N uncovered days is gap D17.

## 8. Asking
An employee starts a conversation from a starter on Ask (`startConversation`) and adds follow-ups (`askFollowUp`).
Messages are stored and scoped to them. With no AI provider (gap D10), the answer pane shows links to the pages that
hold the answer: Time, Attendance, Board.
