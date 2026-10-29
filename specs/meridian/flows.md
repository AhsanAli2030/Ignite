# MERIDIAN — flows

## 1. A founder applies to Launchpad

```mermaid
sequenceDiagram
  actor F as Founder
  participant S as Site
  participant API
  actor P as Programmes team
  F->>S: Home → Explore → Startup → Launchpad
  S-->>F: Programme page (open, deadline countdown)
  F->>S: Apply now
  S-->>F: Wizard step 1: Your account
  F->>API: register (applicantSignup)
  F->>S: Steps 2–5: startup, idea, founder, declarations
  F->>API: applyToProgramme(launchpad, …)
  API->>API: open? no live duplicate? all declarations?
  API-->>F: "Application SA-1004 received…"
  API-->>P: notify: New application SA-1004
  P->>API: startScreening → shortlist → invite (interviewAt)
  API-->>F: notify each step (My requests shows the progress)
  P->>API: accept (or decline with a note)
  API-->>F: "Welcome to Launchpad" / the decision note
```

## 2. A company applies for space

```mermaid
flowchart LR
  A[R&D space page] --> B[Apply: 6 steps] --> C{Split = 100%?\nNo live application?}
  C -- no --> B
  C -- yes --> D[SUBMITTED CA-1002] --> E[REVIEW] --> F[SITE_VISIT\nsiteVisitAt] --> G[OFFERED\noffer sq ft + note]
  G -- applicant accepts --> H[APPROVED]
  D & E & F & G -- facilities decline --> X[DECLINED]
  D & E & F -- applicant withdraws --> W[WITHDRAWN]
```

## 3. A school books a campus visit

```mermaid
flowchart LR
  V[Visit page] --> W[Book: account → visit → date & slot]
  W --> R{7+ days ahead?\nsize fits kind?\nno visit that day?}
  R -- yes --> Q[REQUESTED VR-1003] --> C[CONFIRMED\nguide named] --> D[COMPLETED]
  C --> N[NO_SHOW]
  Q & C -- cancel --> X[CANCELLED]
```

## 4. A venue request

```mermaid
flowchart LR
  A[Venue page] --> B[Request: event → when] --> C{fits capacity?\nno clash?\n2+ days ahead?}
  C -- yes --> D[REQUESTED VB-1002] --> E[CONFIRMED\nquote] -->|1 h after the end, timer| F[COMPLETED]
  D -- decline with note --> X[DECLINED]
  D & E -- cancel --> Y[CANCELLED]
```

## 5. A resident company posts a job

```mermaid
sequenceDiagram
  actor R as Representative
  actor O as Outreach
  participant API
  R->>API: register (tenantSignup) at /company/join
  O->>API: link the company (Tenant.rep = R)
  R->>API: postJob(title, …, closesAt)
  API-->>O: notify: New job to review
  O->>API: approve (postedAt = now) → PUBLISHED
  Note over API: /jobs lists it; /residents/[slug] shows it under "Open roles"
  API->>API: at closesAt the timer fires expire → EXPIRED
  API-->>R: notify: has expired
```

## 6. Publishing a story

DRAFT (created in the console) → **publish** (sets `publishedAt` unless it was set) → PUBLISHED: on `/news`, on the
home rail, and at `/news/[slug]` → **archive** → ARCHIVED (off the site).

## 7. An enquiry

Contact → account → topic, subject, message → NEW EQ-1005 → OUTREACH **reply** (the reply text is stored and shown in
My requests; the applicant is notified) → ANSWERED → **close** → CLOSED.
