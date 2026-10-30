# Flows

## 1. A new student joins and is admitted

```mermaid
sequenceDiagram
  actor S as Student
  participant App
  actor R as Registrar
  S->>App: /join — name, student number, email, password
  App-->>S: Account created (PENDING) · "Welcome" notification
  App-->>R: "New student account: Rhys Llewellyn"
  R->>App: Students › Awaiting admission › Admit (programme, year)
  App-->>S: "Your admission is confirmed"
  S->>App: Course catalogue — Request a place now works
```

## 2. Requesting and approving a place

```mermaid
sequenceDiagram
  actor S as Aisha
  participant App
  actor R as Margaret
  S->>App: Catalogue › CS204 › Request a place
  App->>App: admitted? not already on it? places left?
  App-->>R: "New enrolment request for CS204"
  R->>App: Enrolment requests › Approve
  App->>App: enrolled < capacity? → APPROVED, recount
  App-->>S: "Your place on CS204 is confirmed"
  Note over R,App: Reject needs a note — the student sees it
```

## 3. Running a term

```mermaid
flowchart LR
  A[Registry creates course<br/>DRAFT] -->|open: lecturer + capacity| B[OPEN<br/>students request]
  B -->|close| C[CLOSED<br/>teaching · marks]
  C -->|reopen| B
  C -->|complete: all graded,<br/>no open requests| D[COMPLETED<br/>grades final]
```

## 4. Marking a course

```mermaid
sequenceDiagram
  actor L as Dr Reyes
  participant App
  actor S as Student
  L->>App: My courses › Marks to enter › enrolment › Record grade (mark)
  App->>App: course Closed? own course? → GRADED, grade from mark
  App-->>S: "Grade recorded for CS204 — your mark is 68%"
  L->>App: or Course › Record a mark (student number, mark)
  App-->>L: CS204: 9 marks to enter … 0
  Note over App: Registry can now Mark completed
```

## 5. A student changes their mind

```mermaid
sequenceDiagram
  actor S as Liam
  participant App
  S->>App: My studies › PS101 › Withdraw (confirm)
  App->>App: course not Completed → WITHDRAWN, places left +1
  App-->>S: PS101 moves to Requests as Withdrawn; credits this term drop by 15
```
