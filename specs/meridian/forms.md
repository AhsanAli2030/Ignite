# MERIDIAN — forms

For each form this file gives what the reference site asks (*observed* / *from code*) and how MERIDIAN asks it: as a
wizard, with its steps, the procedure each step runs, the rules and the messages.

**Common to every MERIDIAN form**
- **Step 1, "Your account"**, is skipped when signed in. It asks for email, password (8+), first name, last name and
  phone, and runs `register` (the `applicantSignup` registration, role APPLICANT). The reference site's space and
  accelerator forms already open with username / password / repeat password (*observed*). MERIDIAN extends that to
  every form, because the generator has no anonymous writes (elements.md §D-1).
- Phone numbers look like `0300-1234567`. The reference site masks them as you type (*from code:* strips non-digits,
  caps at 11, inserts a dash after 4). MERIDIAN validates the pattern `^0\d{3}-?\d{7}$`. The mask is a kit gap
  (`maskedInput`).
- The last step runs the procedure. Success shows the procedure's message with the reference number and opens My
  requests. A refused rule shows in the form's error line, and the person stays on the step.
- There is no captcha (the reference site uses one on every form; elements.md §D-2).

---

## 1. Programme application (Launchpad, Orbit, Shield, …) — `applyToProgramme`

**Reference site.** Three separate forms:
- **Pre-incubation, 28 fields** (*from code*), in four groups:
  - startup information: name, thematic area (8 sectors + Other with free text), stage (Idea / Prototype / MVP / Seed,
    each with a one-line definition), start date, and three essays (problem, solution, competitive advantage);
  - founder information: full name, email, contact number, alternate contact, current city, studying? → university and
    semester;
  - 10 declarations + accept terms;
  - captcha.
- **Accelerator, 67 fields:** the company-space form (§2) plus innovation, purpose, "can afford rent", "meets the
  innovation requirement", "prior programme participation".
- **Defence cohort:**
  - first and last name, contact, email, startup name, technology categories (multi-select of 10: AI, ML, Robotics,
    Space Technologies, Drones and Autonomous Systems, Data Science, Aerospace, Cybersecurity, Quantum Computing,
    Other);
  - university institute, national ID, region (5 provinces + Other with a text box), address, city, team size, brief,
    defence use case, stage, IP status (Not started / Under development / Filed / Registered-Granted), expectations,
    one declaration.

  The whole form is disabled when the cohort is closed.

**MERIDIAN.** One procedure on the `Programme` (`/programmes/[slug]/apply`). The steps adapt to the programme's
kind:

| Step | Fields | Notes |
|---|---|---|
| 1 Your account | email, password, firstName, lastName, phone | skip when signed in; runs `register` |
| 2 The startup | startupName, sector, stage, startedOn, teamSize, ipStatus | sector and stage as pill choices; stage hints carry the reference site's definitions |
| 3 The idea | problem, solution, advantage, traction (accelerator, "optional" otherwise), defenceUseCase (cohort only) | text areas with counters in the hint |
| 4 The founder | founderName (prefilled from the account), founderPhone, altPhone, city, region, isStudent, university, semester, linkedinUrl, deckUrl | university and semester are labelled "if you're a student". There are no conditional fields: a kit gap (elements.md §B, `field.when`). |
| 5 Declarations | declAccurate, declSoleProgramme, declDataConsent, declAttendance, declConduct, declBoardDecision, acceptTerms | switches; the server needs all 7 |

**Rules.**
- The programme is open: "Applications for this cohort are closed."
- No live application to this programme from this applicant: "Your application has already been received."
- Every declaration is ticked: "Please confirm every declaration to apply."
- The phone pattern.
- The essays are 30–1500 characters.

**On success:** "Application SA-1004 received. We review every application and reply within three weeks." It notifies
INTAKE.

**The 11 declarations seen, merged into 7:**
1. information is accurate;
2. legal disclosure → merged into 1;
3. no concurrent incubation programme;
4. consent to data processing;
5. attendance commitment;
6. professional conduct;
7. accepts probing questions → merged into 9;
8. accepts the board's decision;
9. no attempt to influence the jury → merged into 8;
10. understands the consequences → merged into 1;
11. terms.

## 2. Space for companies — `applyForSpace`

**Reference site** (*from code*, 61 fields on one page):
- **account:** username, password, repeat;
- **applicant:** name, company email, mobile, phone;
- **point of contact:** "same as the applicant?" → name, email, phone, landline;
- **founder profile:** name, designation, contact, email, address, nationality, dual nationality, LinkedIn, brief profile,
  university alumnus?, university employee?;
- **company:** headquarters, year established, employees, registration number;
- **sector:** 8 radios + Other;
- **rental:** space sq ft, needed within 1–6 months;
- **resources:** management / engineering / sales %, predominant area;
- **engineering staff:** PhD / MS / BS, each with expertise + count;
- **R&D:** research areas, `;`-separated;
- **patents:** yes/no → offices;
- **products:** names, websites, `;`-separated;
- **collaboration:** one of 17 university schools, plans to use labs.

**MERIDIAN** (`/space/apply`, collection procedure):

| Step | Fields |
|---|---|
| 1 Your account | as above |
| 2 The company | companyName, website, headquarters, registrationNo, yearFounded, employees, sector |
| 3 Space | spaceSqft, moveIn, labAccess, collaborate |
| 4 Your team | mgmtPct, engPct, salesPct, phdCount, msCount, bsCount, researchAreas |
| 5 Products & IP | products, hasPatents, patentOffices, about |
| 6 Contact | contactName, contactRole, contactPhone, nationality, isAlumnus |

**Rules.**
- The three percentages add up to 100: "Management, engineering and sales should add up to 100%."
- One live space application per applicant.
- Each count is 0–5000. Space is 100–100,000 sq ft. The founding year is 1900–this year.

**On success:** "Space application CA-1002 received. Our facilities team will call within five working days." It
notifies ESTATE.

## 3. Campus visit — `requestVisit`

**Reference site** (*from code*): visit type (Individual, Group, Educational; group size for group and educational),
name, email, phone, organisation, visit date, a time slot of four, purpose, and "special requirements or accessibility
needs?" → details.

**MERIDIAN** (`/visit/book`):

| Step | Fields |
|---|---|
| 1 Your account | as above |
| 2 Your visit | kind (cards: Individual / Group / Educational / Delegation), groupSize, organisation |
| 3 Date & time | visitDate, slot (pills with the four times), purpose, requirements |

**Rules.**
- At least 7 days ahead: "Please book at least 7 days ahead so we can arrange your guide."
- Group size 1–60, and individual visits at most 5: "An individual visit is for up to 5 people — choose Group for more."
- One live request for the same date: "You already have a visit requested for that day."

**On success:** "Visit VR-1003 requested for 12 Nov, 11:00–12:30. We'll confirm within two working days."

## 4. Venue booking — `requestVenue`

**Reference site:** none. The venues page only describes the rooms (*observed*). MERIDIAN adds the request.

**MERIDIAN** (`/venues/[slug]/book`):

| Step | Fields |
|---|---|
| 1 Your account | as above |
| 2 The event | eventTitle, eventKind, attendees, organisation |
| 3 When | startsAt, endsAt, needs |

**Rules.**
- `endsAt` after `startsAt`.
- Starts at least 2 days ahead.
- Attendees ≤ the venue's capacity: "{venue} seats up to {n} — choose a larger venue."
- No overlap with a requested or confirmed booking of the same venue.

**On success:** "Request VB-1002 sent. The events team will confirm and send a quote."

## 5. Contact — `sendEnquiry`

**Reference site:** full name, email, subject, message, sent through a third-party form mailer (*from code*).

**MERIDIAN** (`/contact`, inline beside the contact details): step 1 account; step 2 topic (pills), subject,
message (20–3000 characters).

**On success:** "Thanks — enquiry EQ-1005 is with our team."

## 6. Programme details (lead capture)

**Reference site:** "Get programme details": name (optional) and email, and the brochure is e-mailed (*from code*).

**MERIDIAN:** a public **Download the brochure** link (`Resource` of kind BROCHURE linked to the programme). Capturing
anonymous leads is a gap (`leadCapture` + anonymous procedures, elements.md).

## 7. Company area

**Post a job** (`postJob`, TENANT; `/company/jobs/new`): title, type, level, workMode, skills, summary, description,
responsibilities, requirements, benefits, salary min and max, applyUrl or applyEmail (one needed), closesAt.
- Rules: the account is linked to a company; closes 3–90 days from now; salary min ≤ max.
- On success: "Job sent for review — it goes live once our team approves it." It notifies CONTENT.

**Edit company profile** (`editProfile` on their Tenant): tagline, about, website, email, headcount, office.

## 8. Company access — `tenantSignup` (registration)

`/company/join`: email, password, firstName, lastName, phone, jobTitle, companyName. It creates a TenantRep with no
company. Staff link the company in the console (Representatives → edit → company). The rep sees a "waiting to be
linked" notice until then.

## 9. Console forms (staff)

| Action | Input |
|---|---|
| Start screening | note (optional) |
| Shortlist | screeningNote |
| Invite to pitch | interviewAt (datetime) |
| Accept / Decline | decisionNote (decline requires a note) |
| Schedule site visit | siteVisitAt |
| Make offer | offeredSqft, offerNote |
| Confirm visit | guide |
| Confirm venue | quoteCents, staffNote |
| Decline venue / cancel visit | note required |
| Approve job / Reject job | – / note required |
| Reply to enquiry | reply (required) |
| Publish / archive article | – |
