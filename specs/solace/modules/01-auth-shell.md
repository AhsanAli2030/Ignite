# Auth and app shell

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Group slug `auth-shell`. Sources: guarded browser runs for all four roles plus a no-session run (scripts in
> (working notes)), and the app's compiled code ((working notes)).
> Facts read from code are marked *(from code)*; things seen in the browser are *observed*; guesses are *(inferred)*.
> Role codes: **SA** Super Admin · **RC** Receptionist · **MA** Medical Assistant (`NURSE_RN`) · **HP** Healthcare Provider.

## Overview

**What this module is.** Everything a staff member touches before and around the actual work screens:

1. **Sign-in family** (public, no session): login with email or phone + password, an emailed/texted 6-digit second
   factor, "organization login" through an external OpenID Connect identity provider, forgot-password (send code → verify
   code → set new password), an *account activation* variant of the same flow, the OIDC callback page, and the
   Disclaimer and Terms of Use dialog that must be accepted before signing in.
2. **Clinic (tenant) context**: a clinic-selection page after login and a clinic switcher in the chrome. Every API call
   carries the selected clinic id and the clinic's time zone; all dates in the app are rendered in the clinic's zone.
3. **App shell** (every `/dashboard/**` page): a navigation bar that is either a **horizontal top bar** or a
   **vertical icon rail** (a per-user preference), permission-driven links, two dropdowns ("Visit notes", "More" — the
   latter a two-column *Clinical / Administration* mega-menu), icon shortcuts with live count badges (incoming faxes;
   Labs / Imaging / Medical Records severity shortcuts; the notification bell), the clinic switcher and the account
   menu (Profile, Preferences, Settings, Log out, app version and reload tools).
4. **Notification center**: an anchored inbox panel grouped by notification category, with live push, severity
   (critical / warning) for results, "Reviewed" per item and bulk clears; and the admin list of notification
   deliveries (`/dashboard/notification-deliveries-v2`).
5. **Messaging**: a persistent, draggable **Messaging dock** (bottom-right) for staff-to-staff direct chats and named
   "topics", with search, filters, attachments and speech-to-text; plus an older, separate full-page messages screen
   (`/dashboard/messages`) and a hard-coded video-call test page (`/dashboard/video-calls`).
6. **Personal preferences**: a "User Preferences" dialog (navbar style, visit-note form/preview ratio, consult panel
   layout, HPI format, orders view, SOAP card mode, screening default) and the super-admin "User Preference
   Defaults" (the same settings as product defaults, plus product-wide header and button colours).
7. **Global behaviours**: session-expiry warning (dock, then a critical dialog), cross-tab sign-out detection,
   new-version detection (indicator, banner, "Update Required" dialog), toasts, result dialogs, the confirm-dialog
   pattern, a full-screen route loader, HTTP error conventions (401/403, read-only auditor) and keyboard handling.

**Who uses it.** Every staff role. Patients are rejected here (they must use the separate patient portal).
The JWT/user object carries `roles` and a flat `permissions` list; the UI hides what a permission does not allow and
`SUPER_ADMIN` passes every non-"strict" permission check *(from code)*. Roles seen in the user directory: `SUPER_ADMIN`,
`HEALTHCARE_PROVIDER`, `SUPERVISING_PROVIDER`, `NURSE_RN`, `RECEPTIONIST`, `BILLING_ADMIN`, `HUB_ADMIN`, `AUDITOR`,
`SYSTEM` (plus `PATIENT`, `NOTE_CLOSER`, `ADMIN` in code).

**How it connects.** The shell hosts every other module's pages (`router-outlet`). Inbox items deep-link into the
visit note (SOAP) editor, the result viewer drawer of orders/results, the encounter (visit) form dialog, patient report
review and the settings catalog-review tabs. The bell/fax badges are fed by a socket.io connection that also drives
"live refresh" of other pages. Preferences feed the visit-note editor (form/preview split, consult layout, HPI mode,
orders view, cards mode, screening) and the shell (navbar orientation, header/button colours).

### Per-role navigation map and landing pages

The menu is one config tree with a permission list per item *(from code)*; an item shows when the user has **any**
of its permissions (SA bypasses all except `strict` items); a group shows only if at least one child is visible.

| # | Item (icon) | Route | Permission(s) — any of | SA | RC | MA | HP |
|---|---|---|---|---|---|---|---|
| 1 | Dashboard (grid) | `/dashboard/stat-dashboard` | `VIEW_DASHBOARD` | ✓ | ✓ | ✓ | – |
| 2 | Patient reports (description) | `/dashboard/patient-report-review` | `PATIENT_REPORT_REVIEW_OWN_ORDERS`, `PATIENT_REPORT_REVIEW_ALL_ORDERS` | ✓ | – | ✓ | ✓ |
| 3 | Appointments (calendar) | `/dashboard/schedule` | `VIEW_APPOINTMENTS` | ✓ | ✓ | ✓ | ✓ |
| 4 | Availability (calendar-clock) | `/dashboard/availability` | `VIEW_AVAILABILITY` | ✓ | ✓ | – | ✓ |
| 5 | Patients (group) | `/dashboard/patient/all` | `VIEW_PATIENTS` | ✓ | ✓ | ✓ | ✓ |
| 6 | Encounters (stethoscope) | `/dashboard/visits` | `VIEW_ENCOUNTERS` | ✓ | ✓ | ✓ | ✓ |
| 7 | Services (medical bag) | `/dashboard/service-instances` | `VIEW_SERVICES` | ✓ | ✓ | ✓ | ✓ |
| 8 | **Visit notes ▾** (assignment) | group | `VIEW_SOAP_NOTE_APPROVAL`, `VIEW_SOAP_NOTE_ADDENDUM`, `VIEW_SOAP_NOTE_SIGNED` | ✓ | – | – | ✓ |
| 8a | · Visit note approval (fact-check) | `/dashboard/visit-note-manual/approval` | `VIEW_SOAP_NOTE_APPROVAL` | ✓ | – | – | – |
| 8b | · Addendums (note-add) | `/dashboard/visit-note-manual/visit-note-addendums` | `VIEW_SOAP_NOTE_ADDENDUM` | ✓ | – | – | ✓ |
| 8c | · Completed visit notes (assignment-done) | `/dashboard/visit-note-manual/completed-visit-notes` | `VIEW_SOAP_NOTE_SIGNED` | ✓ | – | – | ✓ |
| 9 | **More ▾** (more) → mega-menu | group | union of all children below | ✓ | ✓ | ✓ | ✓ |
| 9.1 | *CLINICAL* column | | | | | | |
| | · Specimens (flask) | `/dashboard/specimens` | `SPECIMEN_READ` | ✓ | – | ✓ | ✓ |
| | · Order note (edit-note) | `/dashboard/order-notes` | `EDIT_ORDER_ONLY_NOTE`, `VIEW_ORDER_NOTE` | ✓ | – | – | ✓ |
| | · Official letter (mail) | `/dashboard/official-letters` | `VIEW_OFFICIAL_LETTER` | ✓ | ✓ | – | ✓ |
| | · Merge patients (merge) | `/dashboard/patient/merge` | `MERGE_PATIENTS` | ✓ | – | – | – |
| | · CPT pricing (payments) | `/dashboard/cpt-insurance-pricing` | `CPT_PRICING_ACTION_OPEN_PAGE` | ✓ | – | – | – |
| | · RPM (heart monitor) | `/dashboard/rpm-ai` | `RPM_AI_VIEW_DASHBOARD` (**strict**, no SA bypass) | – | – | – | – |
| 9.2 | *ADMINISTRATION* column | | | | | | |
| | · Hubs (hub) | `/dashboard/hubs` | `VIEW_HUBS` | ✓ | – | – | – |
| | · Clinics (hospital) | `/dashboard/clinics` | `VIEW_CLINICS` | ✓ | – | – | – |
| | · Insurances (shield) | `/dashboard/insurances` | `VIEW_INSURANCES` | ✓ | ✓ | ✓ | – |
| | · Staff (badge) | `/dashboard/staff` | `VIEW_STAFF` | ✓ | – | – | – |
| | · Departments (domain) | `/dashboard/departments` | `VIEW_DEPARTMENTS` | ✓ | ✓ | ✓ | – |
| | · States (map) | `/dashboard/states` | `VIEW_STATES` | ✓ | ✓ | ✓ | – |
| | · Cities (city) | `/dashboard/cities` | `VIEW_CITIES` | ✓ | ✓ | – | – |
| | · Services (add-box) — the service *catalog* | `/dashboard/service` | `VIEW_SERVICE_CATALOG` | ✓ | ✓ | ✓ | – |
| | · Payment devices (point-of-sale) | `/dashboard/payment-devices` | `VIEW_PAYMENT_DEVICES` | ✓ | ✓ | ✓ | – |
| | · Reports (bar chart) | `/dashboard/reports` | `VIEW_REPORTS` | ✓ | – | – | – |

Observed More menus: **SA** Clinical = Specimens, Order note, Official letter, Merge patients, CPT pricing;
Administration = Hubs, Clinics, Insurances, Staff, Departments, States, Cities, Services, Payment devices, Reports.
**RC** Clinical = Official letter; Administration = Insurances, Departments, States, Cities, Services, Payment devices.
**MA** Clinical = Specimens; Administration = Insurances, Departments, States, Services, Payment devices.
**HP** Clinical = Specimens, Order note, Official letter; no Administration column.

Chrome items outside the menu tree:

| Chrome item | Condition | SA | RC | MA | HP |
|---|---|---|---|---|---|
| Incoming faxes icon (fax) + unreviewed count → `/dashboard/inbound-fax` | `INCOMINGFAX_READ_RECORD` | ✓ (18) | ✓ (18) | ✓ (18) | – |
| Severity shortcuts Labs (flask) / Imaging (camera) / Medical Records (folder) | `SOAPNOTE_EDIT_PROVIDER_FIELDS` or `SOAPNOTE_ACTION_APPROVE_OWN` | ✓ (muted, 0) | – | – | ✓ (108 / 12 / 7) |
| Notification bell + count | always | ✓ (22) | ✓ (96–97) | ✓ (130) | ✓ (639) |
| Clinic switcher | user has ≥ 1 clinic | ✓ 57 clinics + "All Clinics" | ✓ 2 | ✓ 1 | ✓ 4 |
| Account menu → Settings item → `/dashboard/settings/roles` | `VIEW_SETTINGS` | ✓ | ✓ | ✓ | ✓ |
| Messaging dock | any staff, not on `/auth/**`, clinic selection, patient or email-action pages | ✓ | ✓ | ✓ | ✓ |

(Counts are this test environment's values on the observation day; they change live.)

**Landing page** after sign-in, after choosing a clinic, and when clicking the logo *(from code, observed)*: by role first —
`RECEPTIONIST` → `/dashboard/visits` (Encounters); `NURSE_RN` → `/dashboard/service-instances` (Services);
`HEALTHCARE_PROVIDER` → `/dashboard/service-instances`; `NOTE_CLOSER` → `/dashboard/visit-note-manual/approval`;
otherwise the first visible menu route (SA → `/dashboard/stat-dashboard`). Observed: SA → Dashboard, RC → Encounters,
MA → Services, HP → Services. A deep link opened while signed out goes to `/auth/login?returnUrl=…`, but the
`returnUrl` is **ignored** after sign-in (the user always lands on the landing page) *(from code)*.

**Read-only auditor mode** (`AUDIT_READ_ONLY_ACCESS`, strict) *(from code)*: Visit notes keeps only "Addendums";
More loses the Administration (and "Settings") groups and gains `VIEW_SOAP_NOTE`; every POST/PUT/PATCH/DELETE is
blocked in the browser with the dialog "This action is not available for auditors. {METHOD}:{url} operations are
restricted." (a short allow-list of read-only POST searches passes).

### Global UI patterns the new design must provide

| # | Pattern | What it must do (from the reference app) |
|---|---|---|
| G1 | App shell with two layouts | Top bar (56 px, white) **or** collapsible icon rail (72 px → 256 px on hover, pin to keep open); user preference with a product default; a third "immersive" state hides the nav during the consult step of the visit note and leaves a floating "Show navigation" button. |
| G2 | Permission-driven navigation | Items, groups, chrome icons and menu entries appear by permission; empty groups vanish; one "strict" item ignores the super-admin bypass. |
| G3 | Active-route highlighting | Longest-prefix match across all visible routes (`/x/all` also matches `/x`); a group is active when any child is; the Visit notes group also lights for `/dashboard/visit-note/**`. |
| G4 | Dropdown + mega-menu | "Visit notes" list dropdown; "More" two-column grouped sheet (headings CLINICAL / ADMINISTRATION, icon + label rows); open on hover (10 ms) or click/focus, close on leave (150 ms), Escape, outside click. |
| G5 | Tenant (clinic) context | Switcher with a two-letter mark, clinic name and "Clinic · {TZ} ({UTC±h})" meta line; "All Clinics" option only for all-clinic users and only on Dashboard / Staff; selection persisted per browser; every request sends clinic id + clinic time zone; all dates shown in clinic time. |
| G6 | Notification center | Bell with badge; anchored 320 px panel grouped by category with coloured count chips; expand/collapse all; per-item Reviewed; clear per category / all; critical & warning result styling; live push; focused channel shortcuts (Labs, Imaging, Medical Records) with severity tiers (muted / new / warning / critical-pulsing). |
| G7 | Counter shortcuts | Icon buttons with live count badges (incoming faxes). |
| G8 | Account menu | Avatar initials → name + e-mail header, Profile, Preferences, Settings (by permission), Log out (red), version line with "Needs Refresh" flag and three reload buttons. |
| G9 | Personal preferences with inheritance | Every setting offers "Default (current product value)" plus explicit choices; admins edit the product defaults, including product-wide header/button colour tokens. |
| G10 | Messaging dock | Persistent bottom-right messenger (minimized bar ↔ 860×540 window), draggable, unread total, connection state, conversation list with search/filters, composer with attachments and dictation; Esc closes the open chat. |
| G11 | Session lifecycle | Auto sign-out 30 s before token expiry; a draggable countdown bubble from 2:00, a red critical dialog from 0:20; cross-tab sign-out / account-switch detection with an explanatory notice on the login page. |
| G12 | Version awareness | Navbar refresh indicator, "Needs Refresh" in the account menu, a red full-width "new version" banner (socket push), and a blocking "Update Required" dialog when a lazy-loaded chunk fails. |
| G13 | Toasts | Success top-right 5 s; info top-right 3 s; warning top-right 4 s; error bottom-centre 5 s with a "Close" action; red error fill observed. |
| G14 | Result dialogs | Centred alert with tone icon badge (success / error / warning), title, message, one primary button ("Close") and an optional action button; used for account errors, HTTP errors and confirmations of completed actions. |
| G15 | Confirm dialog | Title + tone icon badge, plain message *or* a list of content items (icon, heading, description; a warning variant), optional footer note, Cancel / Confirm / optional third action; no backdrop close; result is a boolean or `{confirmed, action}`; presets: delete, save/discard, sign-out, warning. |
| G16 | Loading conventions | Full-screen logo + spinner during every route change; inline spinners inside panels; dashboard skeleton with a centred "Loading …" card; buttons show an inline spinner and disable while busy. |
| G17 | Empty / error conventions | One-line empty texts ("No notifications", "No active chats. Start a new conversation.", "No users found"), inline error strip with Retry (inbox), icon + title + text + action cards (clinic selection). |
| G18 | HTTP error conventions | 401 → "No session token. Please login again." (or the server message) then sign-out; 403 → a single error dialog at a time; auditor write → blocked message; LLM quota header → warning toast "Limit exhausted. Switched to: {model}". |
| G19 | Keyboard | Esc closes menus, panels, chat, rename; Enter sends a chat message (Shift+Enter = new line); arrows/Enter/Esc and per-item shortcuts in context menus; arrows move the preference ratio slider; focus trap in the critical session dialog. |
| G20 | Phone layout | Must provide a real navigation drawer, compact chrome, a full-screen notification sheet and a full-screen messenger (the reference app fails all four at 390 px — see "Phone layout"). |
| G21 | Account-state handling at sign-in | Inactive, deactivated and data-integrity accounts get specific dialogs; patient accounts are bounced to the patient portal with a toast; staff without a contact for 2FA get an inline message. |
| G22 | Read-only (auditor) mode | Trim navigation and block writes client-side with an explanation. |
| G23 | Theming tokens | Header colour and button (action) colour are design tokens set product-wide by an admin (4 navy presets + custom), with derived hover/soft/ink shades and an automatic readable foreground. |

## Screen inventory

| Screen / part | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Login | `/auth/login` (also `/`, `/auth`, any unknown URL) | public | public | public | public | page |
| · Role quick-login cards (non-production builds) | left panel of login | public | | | | panel |
| · Disclaimer and Terms of Use | "Disclaimer and Terms of Use" link on login | public | | | | dialog |
| · Second-factor (code) step | replaces the form after a password login that needs 2FA | public | | | | in-page step |
| · Account Inactive / Account Deactivated / Account Issue | after a refused login | public | | | | dialog |
| · Session-ended notice | login page after a cross-tab sign-out | public | | | | banner |
| · Patient-portal notice | `/auth/login?patientPortal=1` | public | | | | toast |
| Forgot password (send code) | "Forgot Password?" link → `/auth/forgot-password` | public | | | | page |
| Set password (activation) | `/auth/forgot-password?mode=activation&token=…` (invitation link) | public | | | | page |
| Verification (6-digit code) | after "SEND VERIFICATION CODE" → `/auth/verification` | public | | | | page |
| Reset password | after a verified code → `/auth/reset-password` | public | | | | page |
| · Reset Successful | after saving the new password | public | | | | dialog |
| OIDC callback | identity provider redirect → `/auth/callback?code&state` | public | | | | page |
| Organization login start | `/auth/oidc-start?returnUrl=` | public | | | | page (redirects away) |
| Clinic selection | after login with ≠ 1 clinic; any page when no clinic chosen → `/auth/clinic-selection` | ✓ | ✓ | (auto) | ✓ | page |
| App shell — top bar | every `/dashboard/**` page (default layout) | ✓ | ✓ | ✓ | ✓ | chrome |
| · Visit notes dropdown | hover/click "Visit notes" | ✓ | – | – | ✓ | menu |
| · More mega-menu | hover/click "More" | ✓ | ✓ | ✓ | ✓ | menu |
| · Clinic switcher menu | clinic button | ✓ | ✓ | ✓ | ✓ | menu |
| · Account menu | avatar initials | ✓ | ✓ | ✓ | ✓ | menu |
| · New-version indicator | top bar when the server says the front end is stale | ✓ | ✓ | ✓ | ✓ | icon button |
| App shell — vertical icon rail | when "Navbar style" = Vertical (observed for SA) | ✓ | ✓ | ✓ | ✓ | chrome |
| Immersive (hidden) navigation | consult step of the visit-note editor | ✓ | ✓ | ✓ | ✓ | chrome state |
| Phone layout + legacy side drawer | width < 768 px, "menu" button | ✓ | ✓ | ✓ | ✓ | chrome / drawer |
| Notification inbox panel | bell icon | ✓ | ✓ | ✓ | ✓ | popover panel |
| · Focused channel panel (Labs / Imaging / Medical Records) | severity icons | ✓ | – | – | ✓ | popover panel |
| · Document viewer | click a document notification | ✓ | ✓ | ✓ | ✓ | dialog |
| · Result (orderable value) drawer | click a lab/imaging/procedure/vaccination notification | ✓ | – | – | ✓ | drawer (other group) |
| · Encounter form | click a "Claim ready" notification | ✓ | ✓ | – | – | dialog (other group) |
| User preferences | account menu → Preferences; `/dashboard/user-settings` | ✓ | ✓ | ✓ | ✓ | dialog |
| User Preference Defaults | Settings → "User Preference Defaults" tab | ✓ | – | – | – | settings tab |
| Profile | account menu → Profile (`/profile` → `/dashboard/profile`) | ✓ | ✓ | ✓ | ✓ | dead link (bounces to landing) |
| Change password | no screen (service method only) | – | – | – | – | n/a |
| Notification deliveries V2 | `/dashboard/notification-deliveries-v2` (URL only); Settings → "Notification Deliveries" tab | ✓ | (URL) | (URL) | (URL) | page / settings tab |
| · Delivery retry chain | row menu → "View retry chain" | ✓ | | | | side drawer |
| Messaging dock (minimized / expanded) | bottom-right bar on every staff page | ✓ | ✓ | ✓ | ✓ | floating window |
| · New message (user picker) | "New chat" (+) in the dock | ✓ | ✓ | ✓ | ✓ | popover dialog |
| · Chat room (header, messages, composer) | select a conversation in the dock | ✓ | ✓ | ✓ | ✓ | pane |
| Messages (legacy page) | `/dashboard/messages` (URL only, no menu link) | ✓ | ✓ | ✓ | ✓ | page |
| · Start a new conversation | "+" on the legacy page | ✓ | ✓ | ✓ | ✓ | dialog |
| Video Calls Test | `/dashboard/video-calls` (URL only) | ✓ | ✓ | ✓ | ✓ | page (not opened — would start a call) |
| Session expiry dock / dialog | ≤ 2 min / ≤ 20 s before sign-out | ✓ | ✓ | ✓ | ✓ | floating bubble / alert dialog |
| Version update banner | socket "new version" push | ✓ | ✓ | ✓ | ✓ | top banner |
| Update Required | lazy chunk failed to load | ✓ | ✓ | ✓ | ✓ | dialog |
| Route loader | every navigation | ✓ | ✓ | ✓ | ✓ | full-screen overlay |
| Toasts / result dialogs / confirm dialog | app-wide | ✓ | ✓ | ✓ | ✓ | snackbar / dialog |

## Login (`/auth/login`)

- **Route / entry:** `/auth/login`; `/` and `/auth` redirect here; any unknown URL (`**`) redirects here; protected
  pages redirect here with `?returnUrl=<path>` when signed out; `?patientPortal=1` when a patient account reaches a
  staff page. If a valid staff session already exists the page immediately forwards to the landing page *(from code)*.
- **Roles:** public (no session). Rejects patient accounts after authentication.
- **Purpose:** authenticate a staff user with e-mail or phone + password (plus a second factor), or via the
  organization identity provider; accept the AI disclaimer.
- **Layout (desktop ≥ 1025 px):** two equal columns, full height.
  - *Left (brand panel, solid blue):* pill "⚡ AI-Powered Healthcare"; H1 "Transform Your Clinic with AI Intelligence";
    paragraph "Experience the future of healthcare management with our advanced AI platform that streamlines operations,
    enhances patient care, and drives better outcomes."; a 2×2 grid of four tiles; a row of three stats
    "500+ Clinics Using AI", "98% Efficiency Increase", "24/7 AI Support". Animated floating circles and gradient orbs
    in the background.
    - Tiles in **non-production builds** are **role quick-login buttons**: "🤖 Super Admin", "📊 Receptionist",
      "⚡ Medical Assistant", "🔒 Healthcare Provider" (disabled while a login is running). Each signs in with a
      test account whose credentials are compiled into the front-end bundle *(from code — not clicked)*; they also
      require the disclaimer checkbox ("Please accept the Disclaimer and Terms of Use to continue." toast otherwise),
      and in production they answer "Test login is not available in production.".
    - Tiles in **production builds** are static marketing tiles: "🤖 AI-Powered Patient Insights",
      "📊 Predictive Analytics Dashboard", "⚡ Automated Workflow Optimization", "🔒 Industry-Standard Security
      Protocols".
  - *Right (white):* a card (max 450 px) with the brand logo (72 px), H1 "Welcome Back", "Sign in to your clinic
    management dashboard"; [session-ended notice]; primary button **"Continue with organization login"** with the
    caption "Or sign in with email or phone below" (shown only when organization login is enabled and configured, and
    not during the code step); segmented tabs **Email | Phone No**; the fields; the disclaimer checkbox box; the submit
    button **"ACCESS DASHBOARD"** (spinner while busy); link "Forgot Password?"; a grey footer box
    "🔒 Your data is protected with industry-standard encryption during transmission."
  - ≤ 1024 px: single column, brand panel **first**, features in one column. At 390 px the brand panel fills the whole
    first screen and the sign-in card starts at y ≈ 818 px — below the fold *(observed)*.
- **Fields:**

| Label (placeholder) | Control | Required | Validation + exact message | Default | Shown when |
|---|---|---|---|---|---|
| Email Address | text input type=email, autocomplete email | yes | required → "Email is required"; e-mail format → "Please enter a valid email address" (after the field is touched) | empty | Email tab |
| Phone Number | input type=tel | yes | required (no message shown) | empty | Phone No tab |
| Password | password input, autocomplete current-password | yes | required + min length 8 — **no message**, the button just stays disabled | empty | always |
| "I agree to the [Disclaimer and Terms of Use] and accept full responsibility for any use of AI-assisted or system-generated content." | custom checkbox | yes (to submit) | "Please accept the Disclaimer and Terms of Use to continue." if submitted unchecked | unchecked (a stored "accepted" flag exists in code but is not used) | always |

  Switching tabs clears both forms, the error and any code step. Errors float as small red pills under the field.
- **Actions:**
  - **ACCESS DASHBOARD** (submit) — disabled while busy, while the active form is invalid, or while the disclaimer is
    unchecked; greyed differently when both are missing. Tooltip over the button: "Please fill in all fields and accept
    the Terms of Use" / "Please accept the Terms of Use" / "Please fill in all fields" / none *(observed + code)*.
    → `POST /apis/v1/auth/login` `{isEmail, credential, password, requireStaffMfa: true, timezone}` *(from code)*.
    Outcomes: (a) `{mfaRequired: true, otpId, maskedEmail?, maskedPhone?}` → code step; (b) `{accessToken, user,
    clinics}` → session stored, payer list preloaded (`GET /ezclaim/loadPayers`), UI preferences loaded, token monitor
    started → clinic selection or landing; (c) `{userCount, users}` (several accounts share the credential) → error toast
    "This account has a data-integrity issue. Please contact support."; (d) error `STAFF_MFA_NO_CONTACT` → inline
    "Add an email or phone number to your staff account before signing in." (or the server text); (e) inactive /
    deactivated / data-integrity error codes → dialogs below; (f) HTTP 400 → inline server message or
    "Invalid credentials, Try Again"; (g) anything else → error toast with the error text or "An error occurred. Please
    try again.". Typing in any field clears the inline error.
  - **Continue with organization login** → clears any local session, remembers the return URL, redirects the browser
    to the identity provider's authorize endpoint (authorization-code flow, scopes `openid profile email` + project
    roles, organization id; optional forced login prompt). Failure → "Could not start sign-in. Check <identity
    provider> environment settings." *(from code — not clicked)*. On page load, if the browser still holds an unexpired
    provider session, the page silently exchanges it ("Could not complete sign-in. Please try again." on failure).
  - **Disclaimer and Terms of Use** link → dialog (below). Accepting there ticks the checkbox.
  - **Forgot Password?** → `/auth/forgot-password`.
  - Role tiles → test sign-in (non-production only; never used).
- **States:** busy (spinner in the button, buttons disabled); inline error pill under the password field; session-ended
  notice; account dialogs; patient-portal toast.
- **API:** `POST /apis/v1/auth/login`, `POST /apis/v1/auth/mfa/verify-otp`, `POST /apis/v1/auth/mfa/resend-otp`,
  `POST /apis/v1/auth/exchange-oidc-token` (identity-provider token exchange, headers only), `GET
  /assets/build-info.json` (`{buildTime, version}`; version 1.7.4 observed) *(from code)*.
- **Rules:** a successful login stores the access token, user, user id and the user's clinics in browser storage and
  sets "clinic selection completed = false". If the user turns out not to be staff (has `PATIENT` and not
  `SUPER_ADMIN`) → toast "Patient accounts must sign in through the patient portal. Please use the patient portal URL
  provided by your clinic." and immediate sign-out. Exactly one clinic → it is auto-selected and the user goes to the
  landing page; otherwise → clinic selection. The browser time zone is sent with every login.
- **UX notes:** marketing copy and fake stats on a staff tool; test-account quick-login (with credentials shipped in
  the client bundle) visible on a reachable environment; the card is taller than a 900 px viewport and touches the top
  edge; password rules are invisible on this page; no show/hide password; no caps-lock hint; "ACCESS DASHBOARD" in caps;
  phone number has no format or country; the disclaimer must be re-accepted on every visit; on phones the form is
  below a full screen of marketing; `returnUrl` is ignored after sign-in.
- **Kit mapping:** page frame → **NEW: authLayout** (brand panel + form card, form-first on phones); Email/Phone
  switch → `tabs` (segmented); inputs → `field`; checkbox → `field` (switch/checkbox) with an inline link; submit →
  button in `field` form; org login → button; role tiles → `card` (compact) — dev-only; stats → `facts` (tiles);
  error pill → `field` error; notice → **NEW: banner** (danger tone).

### Disclaimer and Terms of Use (dialog)

- **Entry:** the underlined link inside the disclaimer checkbox text. Width 700 px (max 90 vw / 90 vh), closable by
  Escape or backdrop *(observed)*.
- **Content (verbatim headings, summarised body):** title with a warning icon "Disclaimer and Terms of Use" and a close
  (×) button. Para 1: the software incorporates **AI-assisted and system-automation mechanisms** to help generate
  visit notes, medical transcriptions and recommendations (diagnosis, treatment, advice, administrative flow); outputs
  are **solely decision-support tools**. Para 2: the user is not obliged to adopt **AI-assisted or system-generated
  content** and is solely responsible for reviewing and validating it. Heading "By using this software, the user
  expressly acknowledges and agrees that:" with a numbered list of four: (1) all such content is informational and
  must be reviewed, validated and approved by a licensed professional or authorized personnel; (2) no warranties on
  accuracy/completeness/suitability; (3) no liability for errors, omissions or adverse outcomes; (4) full and exclusive
  responsibility for decisions rests with the user. Bold notice: "Use of this software constitutes acceptance of the
  above terms."
- **Actions:** "✓ I Accept" (primary) → closes with *true* and ticks the checkbox; "Decline" (outlined) and × → close
  with *false* (checkbox unchanged). No server call; acceptance is not recorded anywhere *(from code)*.
- **UX notes:** acceptance is per page visit and unaudited — a regulated product should record who accepted which
  version and when.
- **Kit mapping:** `dialog` (modal, scrollable body) + `featureList`/ordered list; NEW **consentGate** idea: versioned
  terms with server-side acceptance record.

### Second-factor (code) step (inside the login card) *(from code)*

- **Entry:** a password login answers `mfaRequired` (staff logins always request it: `requireStaffMfa: true`).
- **Layout:** replaces the tabs/fields: hint "Enter the verification code sent to {masked e-mail} and {masked
  phone}." (whichever exist, joined by " and "); one text input (placeholder "6-digit code", numeric keyboard,
  one-time-code autofill, max 6 characters); inline error; button **"VERIFY CODE"** (spinner when busy); a row with two
  link buttons **"Resend in {n}s" / "Resend code"** and **"Back"**; the security footer box.
- **Field:** code — required, exactly 6 characters (min 6 / max 6); the button is disabled while invalid or busy.
- **Actions:** VERIFY CODE → `POST /apis/v1/auth/mfa/verify-otp {otpId, otp, timezone}` → same success path as a
  login; on error the input is cleared and the message shown: `OTP_INVALID` "Incorrect code.", `OTP_EXPIRED` "Code
  expired. Please request a new code.", `OTP_ATTEMPTS_EXCEEDED` "Too many incorrect attempts. Please request a new
  code.", `OTP_ALREADY_USED` "OTP has already been used. Please request a new code." (server text wins when present).
  Resend → `POST /apis/v1/auth/mfa/resend-otp {otpId}` → new challenge, success toast "A new verification code has been
  sent.", 60 s cooldown restarts; rate-limited (`OTP_SEND_RATE_LIMITED`) → message + cooldown of the server's
  `retryAfterSeconds`; other failure "Could not resend code. Please try again.". Back → returns to the password form.
- **Rules:** resend is disabled while busy or during the countdown (default 60 s, ticking each second).
- **Kit mapping:** **NEW: otpInput** (single or segmented, paste, autofill, resend countdown) + `countdown`.

### Account and session notices on the login page

| Trigger | Presentation | Exact text |
|---|---|---|
| Error code `USER_INACTIVE` (or a message containing "deactivated") during login, or any later API call answering so (stored, then shown after the redirect to login) | Result dialog, error tone, button "Close" | Title "Account Inactive" — body: server message or "You are marked as inactive, so you cannot login" |
| Same, message contains "deactivated" | Result dialog | Title "Account Deactivated" — body: the server message |
| Error code `DATA_INTEGRITY_MULTI_USER` | Result dialog | Title "Account Issue" — body: server message or "This account has a data-integrity issue. Please contact support." |
| Another tab signed in with a **different** account (shared browser storage changed user id) | Red notice box at the top of the card (role=alert) | "Another account signed in in this browser. For security, this tab was signed out." |
| Another tab signed out | Same notice box | "You were signed out because you logged out in another tab." |
| `?patientPortal=1` | Error toast, bottom-centre, "Close" | "Patient accounts must sign in through the patient portal. Please use the patient portal URL provided by your clinic." |

The notices are one-shot (read and removed from session storage) *(from code; all six reproduced client-side)*.

## Forgot password — send code (`/auth/forgot-password`)

- **Route / entry:** "Forgot Password?" on login. Query `?mode=activation&token=<invite token>` turns it into the
  **Set Password** (account activation) page; `?flow=booking` is read but has no visible effect *(from code)*.
- **Roles:** public.
- **Purpose:** request a one-time code by e-mail or SMS to reset (or first set) a password.
- **Layout:** a different visual language from login: full-screen dark teal gradient with blurred circles; a
  translucent "glass" card on the left (logo in a frosted box, H1 **"Forgot Password"** / **"Set Password"**,
  subtitle "Enter your email or phone to get a verification code." / "Enter your email or phone to set your
  password."), tabs **Email | Phone No**, one field, button **"SEND VERIFICATION CODE"**; a medical illustration on the
  right. **No link back to login** (only the browser's back button) *(observed)*.
- **Fields:**

| Label | Control | Required | Validation + message | Notes |
|---|---|---|---|---|
| Email Address | input type=email | yes | e-mail format → "Please enter a valid email address" (after touch) | Email tab |
| Phone Number | input type=tel | yes | digits only and ≥ 6 (error key only, no message); the button needs ≥ 10 characters | Phone No tab |

- **Actions:** SEND VERIFICATION CODE (disabled while busy or invalid) → `POST /apis/v1/auth/forgot-password/send-otp
  {credential, type: "email" | "phoneNumber", userId?}`; activation mode → `POST /apis/v1/auth/activation/forgot-password
  {credential, type, userId?, token}` *(from code — never sent)*. Success `{otpId, expiryTime, message}` → info toast
  with the server message → `/auth/verification`. Several accounts on one credential → "Multiple accounts found. Please
  contact support." (the staff app provides no account picker). Errors: `CREDENTIAL_MISMATCH` (activation) "That email
  or phone does not match this activation link. Use the contact on file for this invitation."; `OTP_SEND_RATE_LIMITED`
  server text or "A verification code was already sent. Please wait before requesting a new one."; HTTP 400 → field
  cleared + "Could not send verification code. Check the contact on file for this activation link." (activation) or the
  server text / "Could not send verification code. Please try again."; other → error toast. Activation links may carry
  a contact hint → "Enter the {email|phone number} on file ({masked}) for this activation link.".
- **UX notes:** inconsistent styling with login; no way back; phone rules invisible; the button enables at 10 digits
  but validation accepts 6.
- **Kit mapping:** **authLayout**, `tabs` (segmented), `field`, button; illustration → image slot.

## Verification (`/auth/verification`) *(from code; guarded)*

- **Entry:** only right after a code was sent (route guard requires a pending `otpId`, otherwise → `/auth/login`;
  observed redirect).
- **Layout:** same glass card: H1 "Verification", "Enter the code sent to your Email / Phone No."; **six single-digit
  boxes** with a separator after the third; inline error (red) or success text; button **"VERIFY"**; a countdown line
  "Check Your Email. / Phone. You can resend a code in m:ss"; "Didn't receive the verification code?" and a
  **"Resend Code"** button (tooltip "Please wait before requesting a new code" while disabled, "Click to resend
  verification code" when enabled).
- **Fields:** digit0–digit5, each required, pattern `^[0-9]$`; non-digits stripped; typing advances focus;
  Backspace on an empty box moves back; pasting fills all six; **the form submits automatically when all six are
  filled**.
- **Actions:** VERIFY → `POST /apis/v1/auth/forgot-password/verify-otp {otpId, isEmail, otp}` → stores `resetToken` →
  `/auth/reset-password` (or login when no reset token is returned and not in activation mode). Errors use the same OTP
  messages as the login code step; boxes are cleared; "require new code" errors stop the countdown and enable Resend.
  Resend → the same send-code endpoint with the stored credential → "A new verification code has been sent to your
  {email|phone}." and a new 60 s countdown; rate-limit restarts the countdown with the server's wait time.
- **Kit mapping:** **NEW: otpInput** (segmented variant), `countdown`.

## Reset password (`/auth/reset-password`) *(from code; guarded)*

- **Entry:** guard requires `otpId` + verified flag + `resetToken`, else → `/auth/login` (observed redirect).
- **Layout:** H1 "Reset Password", "Enter your new password and confirm it to reset."; label "New Password *"
  (placeholder "Enter new password"); label "Confirm New Password *" (placeholder "Confirm new password"); button
  **"RESET PASSWORD"**.
- **Fields:**

| Field | Required | Rules + messages (shown after touch) |
|---|---|---|
| New Password | yes | "Password is required"; ≥ 8 chars "Password must be at least 8 characters"; a–z "Password must contain a lowercase letter"; A–Z "Password must contain an uppercase letter"; 0–9 "Password must contain a digit"; one of `! @ # $ % & *` "Password must contain a special character" (all failing rules listed at once) |
| Confirm New Password | yes | "Passwords do not match" (only once the new password is valid) |

- **Actions:** RESET PASSWORD (disabled while invalid/busy) → `POST /apis/v1/auth/forgot-password/reset-password
  {newPassword, resetToken}`; activation → `POST /apis/v1/auth/activation/reset-password {token, newPassword}`. Success →
  **Reset Successful** dialog (500×300, not dismissible): heading "Reset Successful", check-circle image, "Password
  Updated!", "Please log in with your new credentials", button "Log in" → `/auth/login`. **Errors are swallowed** (the
  spinner just stops, no message) *(from code)*.
- **UX notes:** no show/hide toggle; the special-character set is narrower than users expect (e.g. `?` `_` `-` are not
  accepted as "special"); silent failure on error.
- **Kit mapping:** **NEW: passwordField** (rules checklist, strength, reveal); `dialog` (success variant).

## OIDC callback (`/auth/callback`) and organization login start (`/auth/oidc-start`) *(from code)*

- **Callback:** minimal page (centred column). Text "Completing sign-in…" while it exchanges the provider's code
  (`signinRedirectCallback` → `POST /apis/v1/auth/exchange-oidc-token` with the provider token as Bearer and the
  user-info token as an extra header) → stores the session (marks it as provider-backed) → clinic selection / landing.
  Errors: provider `?error=` → local session cleared → back to login; no `code` → "Missing authorization code. Start
  sign-in from the login page." + link "Back to login" *(observed with no parameters)*; provider not configured →
  "<identity provider> is not configured."; exception → server message / "Sign-in failed"; inactive account → login
  page dialog. Any page opened with `code=` and `state=` in its query string is redirected here.
- **Start page:** "Signing in…" then an immediate redirect to the identity provider, resuming an existing provider
  session (no forced login prompt), return URL default `/auth/clinic-selection`; errors "<identity provider> is not
  configured." / "Could not start sign-in. Please try again." with "Back to login". **Not opened** (it would leave
  the site).
- **Sign-out with a provider session** also ends the provider session (redirect to its end-session endpoint, then back
  to `/auth/login`).
- **Kit mapping:** `emptyState` (plain) with a spinner / error line and a link.

## Clinic selection (`/auth/clinic-selection`)

- **Route / entry:** after login when the user has 0 or ≥ 2 clinics; whenever a protected page is opened while
  "clinic selection completed" is not set; whenever an API call is about to go out with no clinic selected (the
  request is cancelled and the user is sent here). Guard: signed in and staff (else login, or
  `login?patientPortal=1`).
- **Roles:** all staff. A user with exactly one clinic never sees it (auto-selected; MA in this environment). SA
  (57 clinics) and HP (4) and RC (2) see it.
- **Layout (observed, RC):** light grey page; centred title **"Select a Clinic"** (blue) and "Choose a clinic to view
  its data and manage operations"; a filled **"Logout"** button at the top-right of the content; a responsive grid of
  clinic cards — each card: blue hospital icon tile, clinic name (bold), the clinic address when the record has one,
  and a full-width **"Select Clinic →"** button (the whole card is clickable). The Messaging dock is hidden here.
- **Data:** clinic list from the login response (stored), each `{id, name, timezone, …address}`; if the stored list
  lacks time zones it is re-fetched: all-clinic users `GET /clinic?page=1&per_page=1000`; others
  `GET /employee?filters={"user.userId":…}&per_page=1` → `GET /clinic?filters={"employeeId":…}&per_page=1000`, merged
  with doctor clinics `GET /doctors?filters={"user.userId":…}&per_page=1` → `GET /clinic?filters={"doctorId":…}&per_page=100`
  *(from code)*. The "All Clinics" pseudo-entry is **not** offered here (filtered out).
- **Actions:** select a card → selected clinic stored per browser, flag "clinic selection completed", the date
  helper switches to the clinic's time zone, then (100 ms later) navigate to the landing page. Errors: "Failed to
  select clinic. Please try again." / "Failed to navigate to dashboard. Please try again.". Logout → full sign-out
  (never clicked).
- **States:** loading spinner "Loading clinics..."; error card (error icon, "Error Loading Clinics", message, "Retry");
  empty card (hospital icon, "No Clinics Available", "You don't have access to any clinics. Please contact your
  administrator.", "Logout"); a user with zero clinics is also signed out with a toast "You do not have access to any
  clinics. Please contact your administrator to be assigned to a clinic." (8 s, "Dismiss").
- **UX notes:** no search/filter/sort for 57 clinics; no "last used" or favourites; no time-zone shown on cards;
  Logout is visually as strong as the primary action.
- **Kit mapping:** `pageHeader` (centred) + grid of `card` (compact, action footer) → better a `combobox`/searchable
  list for many clinics; `emptyState` for none/error.

## App shell — horizontal top bar (default layout)

- **Route / entry:** wraps every `/dashboard/**` page (the dashboard shell is the parent route; guard = signed-in staff
  with a chosen clinic). Default when the user's "Navbar style" resolves to *Horizontal (top bar)* (product default).
- **Roles:** all four; content differs by permission (see the navigation map). Observed: RC, MA, HP use it; SA's own
  preference is the vertical rail (the top bar was also rendered for SA by simulating the preference read-only).
- **Purpose:** global navigation, global status counters, tenant context and account access.
- **Layout (56 px, white, sticky, thin bottom border; left → right):**
  1. "menu" (hamburger) button — only below 768 px; opens the phone drawer (see Phone layout).
  2. Brand: logo mark + wordmark; click → landing page.
  3. Link row (scrolls horizontally if it overflows): plain text links for each visible item (no icons in this
     layout), the active one in a soft blue pill; then **"Visit notes ▾"** and **"More ▾"** dropdown triggers.
  4. Right cluster: Incoming faxes icon with red count badge (tooltip/aria "Incoming faxes"); the three severity
     shortcuts (flask "Labs", camera "Imaging", folder "Medical Records", each with a red count pill, tooltip below);
     the bell (aria/tooltip "Notifications", red badge); the **new-version indicator** (orange pulsing refresh icon
     with a red dot, tooltip "New version available - Perform a Hard Refresh to update") only when the server says the
     front end is stale; the **clinic switcher**; the **avatar** (green circle with the user's two initials, tooltip
     "Profile").
  Observed toolbar strings: RC "Dashboard · Appointments · Availability · Patients · Encounters · Services · More ▾ |
  fax 18 · bell 96 · CC Central Clinic Clinic · UTC+14 ▾ · initials"; HP "Patient reports · Appointments · Availability ·
  Patients · Encounters · Services · Visit notes ▾ · More ▾ | 108 · 12 · 7 · bell 639 · clinic · initials".
- **Data shown:** link labels; badge numbers (fax = count of inbound documents in status UNDER_REVIEW; severity = active
  notifications of that category; bell = unreviewed notifications). Badges hide at 0.
- **Actions:** link → route; Visit notes / More → dropdown (below); fax icon → `/dashboard/inbound-fax` (owned by the
  fax module); severity icon → inbox panel focused on that channel; bell → inbox panel; new-version icon → "force hard
  reload" (fetch `index.html` bypassing cache, then reload); clinic → switcher menu; avatar → account menu.
- **States:** collapsed (hidden) during immersive steps; vertical host mode; badges live-update via socket.
- **API (polled/live) *(from code)*:** `GET /apis/v1/version-check?frontendVersion=<v>` → `{backendVersion,
  shouldRefresh}` (on load); `GET /apis/v1/inbound-documents?page=1&per_page=1&filters={"status":"UNDER_REVIEW"|"REVIEWED"|"ARCHIVED"}`
  (three counts); `GET /apis/v1/notification-v2/inbox?per_page=500` + `GET /apis/v1/notification-v2/inbox/count`;
  `GET /apis/v1/user-ui-preference/me`; socket.io events `notification:inbox:new`, `inbound-fax:count:changed`,
  `live-refresh`, `app_version`.
- **UX notes:** text-only links with no icons make 8+ items hard to scan; the "Services" link (service instances) and
  the Administration "Services" (catalog) share a name; badges in the hundreds (639) are not triaged; the clinic
  switcher shows the time zone as "UTC+14" on every screen; the new-version icon is easy to miss.
- **Kit mapping:** `siteHeader` (bar variant: brand, links with `roles`, actions, account menu, `bell`) + **NEW:
  megaMenu** (grouped dropdown) + **NEW: iconBadgeButton / channelTrigger** (icon + count + severity tier) +
  **NEW: contextSwitcher** (clinic) + `avatar`.
   (simulated).

### Visit notes dropdown

- **Entry:** hover (opens after 10 ms), focus or click on "Visit notes ▾"; closes 150 ms after the pointer leaves, on
  Escape, on outside click or after choosing.
- **Items (icon + label):** "Visit note approval" (SA), "Addendums" (SA, HP), "Completed visit notes" (SA, HP). Active
  item highlighted in soft blue. Panel: white, 12 px radius, shadow, min 200 px.
- **Kit mapping:** **NEW: menu** (dropdown with icons, active item, hover/keyboard).

### More mega-menu (Clinical / Administration)

- **Entry:** hover/focus/click "More ▾". A white sheet (12 px radius, shadow) with one column per non-empty group:
  small uppercase blue heading (**CLINICAL**, **ADMINISTRATION**) then rows (18 px outline icon + label, 36 px tall,
  min column width 196 px). Active route row highlighted. Choosing a row closes the sheet and navigates.
- **Items:** see the navigation map (SA 5 + 10 items; RC 1 + 6; MA 1 + 5; HP 3 + 0).
- **Rules:** a group appears only if it has a visible leaf; in auditor mode Administration is removed.
- **UX notes:** "More" hides frequently used admin and clinical pages (Specimens, Order note) behind hover; no
  search; mixed catalog/admin semantics.
- **Kit mapping:** **NEW: megaMenu**.

### Clinic switcher

- **Entry:** clinic button in the top bar (or the rail's second row). Tooltip "Switch clinic".
- **Button content:** 32 px blue square with the clinic's initials (first letters of the first two words, or the
  first two letters), clinic name (bold, ellipsis), meta line **"Clinic · {zone abbreviation} ({UTC±h})"** or
  "Clinic · UTC+14" when the zone has no letter abbreviation, chevron. Below 768 px only the initials square shows.
- **Menu:** one row per accessible clinic (min 260 / max 320 px wide, scrolls), the selected row highlighted
  (soft blue, bold). **"All Clinics"** is the first row only for users with `CLINIC_ACCESS_ALL_CLINICS` (SA) **and**
  only on `/dashboard`, `/dashboard/stat-dashboard` and `/dashboard/staff`; elsewhere it is removed and, if it was
  selected, the first real clinic is selected automatically *(from code; observed 58 rows on Dashboard vs 57 on
  Appointments for SA; RC 2, MA 1, HP 4)*. Name label for no selection: "All Clinics" (all-clinic users) or "No Clinic
  Selected"; unknown id "Unknown Clinic".
- **Actions:** choose a row → selected clinic changes immediately (stored per browser), the date/time helper switches
  to that clinic's zone; pages react to the change (no reload, no confirmation) *(from code; not clicked)*.
- **API:** every subsequent request carries `x-clinic-id` and `X-Timezone` headers.
- **UX notes:** no search in a 57-item menu; no indication of what will reload; time zone always visible but rarely
  useful; switching while a form is dirty is not guarded.
- **Kit mapping:** **NEW: contextSwitcher** (searchable, grouped, with "All" scope rules) built on `combobox`.

### Account (avatar) menu

- **Entry:** the avatar button (horizontal) or the user row at the bottom of the rail (opens upward). Opening it also
  re-checks the version and asks the server to broadcast its version (`POST /version/broadcast`) *(from code)*.
- **Content (observed for all four roles):**
  1. Header (not clickable): 36 px green initials circle, full name, e-mail (ellipsis).
  2. "👤 Profile" → `/profile` → `/dashboard/profile`, which does not exist → bounces to the landing page
     *(observed for all roles — a dead link)*.
  3. "Preferences" (tune icon) → User Preferences dialog.
  4. "Settings" (gear) → `/dashboard/settings/roles` — only with `VIEW_SETTINGS` (all four roles have it).
  5. "Log out" (red icon and text) → immediate sign-out, **no confirmation** (a confirm preset "Sign Out / Are you
     sure you want to sign out? / Stay" exists in code but is not used here) — never clicked.
  6. Footer block (grey): "App Version: 1.7.4" and, when stale, red "Needs Refresh"; three icon buttons
     "Refresh Page" (reload), "Hard Reload Page" (reload with a cache-busting query), "Force Hard Reload"
     (re-fetch `index.html` with cache bypass then reload).
- **Sign-out effects *(from code)*:** server `POST /apis/v1/auth/logout {accessToken}` (fire-and-forget), chat backend
  sign-out, clears auth cookies and stored session (token, user, clinics, selection), clears per-user caches
  (favourites, preferences, stored provider filters), closes all dialogs, stops the expiry monitor, ends the identity
  provider session if the login came from it, then `/auth/login`.
- **Kit mapping:** `siteHeader` account menu (`account: "name"` in the rail) + `avatar`; version block → **NEW:
  appVersionInfo** (or a `facts` line + actions).
  Note: the code component named `app-avatar` is an AI talking-avatar video stream used by the visit-note module, not
  the user avatar; the user avatar here is a plain initials circle (fixed green, no photo).
   (simulated stale version).

## App shell — vertical icon rail (Navbar style = Vertical)

- **Entry:** user preference "Vertical (icon rail)" (or product default). Observed live for SA.
- **Layout:** fixed left rail, 72 px collapsed, light grey (#f7f8fa) with a right border; expands to **256 px** on
  hover with a smooth 0.42 s ease and a shadow, overlaying the page; page content is padded 72 px (or 256 px when
  pinned). Top → bottom:
  1. Logo mark (+ wordmark when expanded) → landing; **pin** button (keep icon; tooltip "Pin sidebar" / "Unpin
     sidebar", aria-pressed) visible when expanded — pinning keeps it open and pushes content.
  2. Clinic switcher (initials square; name + meta line when expanded).
  3. Link list: icon + label rows (labels/tooltips appear when expanded; tooltips on the right when collapsed);
     "Visit notes" and "More" rows have a chevron and open **fly-outs to the right** (Visit notes = list; More = the
     Clinical/Administration sheet).
  4. Footer: "Incoming faxes" row (fax icon with badge) when permitted; a section label **NOTIFICATIONS** with the
     three severity icons and the bell in one row; the user row (initials circle, full name, **role line**, chevron)
     opening the account menu upward.
- **Role line *(from code)*:** built from roles: HEALTHCARE_PROVIDER or SUPERVISING_PROVIDER → "Physician", NURSE_RN
  → "Nurse", RECEPTIONIST → "Receptionist", NOTE_CLOSER → "Note closer", BILLING_ADMIN → "Billing", AUDITOR →
  "Auditor", ADMIN or SUPER_ADMIN → "Admin", joined by " · ". SA shows "Admin".
- **Behaviour:** expands while the pointer is on the rail, while a fly-out or the account menu is open, or while the
  inbox panel is open (the panel anchors to the right of the rail); collapses when the pointer leaves everything.
  Observed: 72 → 256 → 72 px.
- **UX notes:** hover-expansion over content is jumpy for precise work; no keyboard way to expand; labels hidden by
  default; the notifications row crams four icons.
- **Kit mapping:** **NEW: navRail** (collapsible side navigation with pin, fly-out submenus, footer slots) — or a
  `siteHeader` "rail" variant.

### Immersive (hidden) navigation *(from code)*

- The visit-note editor switches the shell to *immersive* on certain steps (the consult interview): the navigation is
  hidden, rail pin and expansion are reset, and a 40 px floating **"Show navigation"** button (menu icon, fixed
  top-left) appears; hovering it "peeks" the rail as an overlay. Leaving the step restores the user's layout.
- **Kit mapping:** state of **navRail** / `siteHeader` ("hidden + peek").

## Phone layout (390 × 844)

- **Observed for RC, MA, HP:** the top bar keeps only: hamburger, logo mark, the right-cluster icons with badges (fax /
  severity icons / bell), the clinic initials square and the avatar; the link row is hidden (`md` breakpoint). The page
  itself reflows (no horizontal scroll at 390 px).
- **The hamburger opens a legacy side drawer** (over the page) titled "Admin Dashboard" (hidden under the toolbar)
  with only **"Doctor Calendar"** (→ `/dashboard/schedule`) and **"Inventory"** (→ `/dashboard/inventory`) —
  **none of the real menu items are reachable on a phone** *(observed, all roles)*.
- The inbox panel opens as the same 320 × 560 floating card (x≈62 px) *(observed)*.
- The Messaging dock keeps its desktop geometry: minimized it is a 280 × 48 bar at the bottom-right (covering
  content); expanded it is 540 px tall and 95 % wide with the 288 px list and the room squeezed side by side
  *(observed)*.
- The vertical rail at phone width was not checked live (SA) *(open question)*.
- **Must-fix for the redesign:** real drawer navigation with the full permission-driven tree, a full-screen
  notifications sheet, a full-screen messenger, and the clinic switcher in the drawer.

## Notification inbox panel (bell)

- **Route / entry:** the bell in the top bar or rail (also re-establishes the socket if it dropped). Toggle: a second
  click closes it. Opening always refreshes the data.
- **Roles:** all. Category "Catalog Additions" (`CUSTOM_CATALOG_REVIEW`) is visible **only to SA**; for everyone else
  it is excluded from the list and from the badge *(from code)*.
- **Purpose:** one place to see and dismiss everything the system pushed to the user: new results (with critical and
  warning flags), appointments booked/rescheduled, finalized plans, claims ready, patient-submitted reports,
  addendums, catalog additions awaiting review, and medical-record documents.
- **Layout (observed):** a dimmed backdrop (20 % black; click closes) and a fixed **320 px wide** card, max height
  min(80 vh, 560 px), 10 px radius. Placement: to the right of the trigger if there is room, else to its left, else
  below it, clamped to the viewport (desktop top bar: x≈856, y≈10).
  1. **Header** (teal #1a9a8a, white text): bell icon, title **"Inbox"**, white count chip (number of visible
     notifications), **"Expand All" / "Collapse All"** text button, close ×.
  2. Optional error strip (pink): "Couldn't load notifications." + "Retry".
  3. **Category list** — one collapsible row per category, in this fixed order, each with a coloured count chip,
     label, a **"Clear"** text button (only when count > 0; "Clearing..." while busy) and a chevron:

| Order | Category label | Icon | Chip colour | Reference types merged into it |
|---|---|---|---|---|
| 1 | Addendums | post_add | #7E57C2 purple | `ADDENDUM` |
| 2 | Lab Reports | science | #4CAF50 green | `LAB_REPORT`, `LAB_REPORT_WARNING`, `LAB_REPORT_CRITICAL` (flagged ones are re-filed by their `orderableType` → `<TYPE>_REPORT`) |
| 3 | Imaging Reports | radio_button_checked | #2196F3 blue | `IMAGING_REPORT` |
| 4 | Procedure Reports | medical_services | #FF9800 orange | `PROCEDURE_REPORT` |
| 5 | Vaccination Reports | vaccines | #9C27B0 purple | `VACCINATION_REPORT` |
| 6 | Medical Records | description | #607D8B grey | `GENERAL`, `DOCUMENT_DELETED` |
| 7 | Claim Alerts | monetization_on | #FF5722 deep orange | `CLAIM_READY` |
| 8 | Appointments | event_available | #009688 teal | `APPOINTMENT`, `APPOINTMENT_RESCHEDULE` |
| 9 | Patient Reports | upload_file | #00838F cyan | `PATIENT_REPORT_SUBMITTED` |
| 10 | Catalog Additions (SA only) | fact_check | #C2185B pink | `CUSTOM_CATALOG_REVIEW` |
| 11 | Plan Finalized | task_alt | #1565C0 blue | `SOAP_NOTE_PLAN_FINALIZED` |

  4. Expanded category → its items (spinner while loading; "No notifications" when empty).
  5. **Footer:** full-width "Clear All Notifications" (bold blue; "Clearing..." while busy; disabled when the list is
     empty or busy). Hidden in focused-channel mode.
- **Item layouts *(observed + code)*:**
  - *Result items* (lab/imaging/procedure/vaccination, documents, addendums, plans, claims, patient reports, catalog):
    optional red **"⚠ Critical"** or amber **"⚠ Warning"** label; **patient name** (bold) + **MRN** in grey
    parentheses (format `AAA-0000000`); the **test / item name** (teal); date-time ("MM/DD/YYYY, h:mm AM" in clinic
    time — for flagged results the report time, else the creation time); a message line: critical → server text or
    "Immediate review is required." (red), warning → server text or "Review when convenient." (amber). Critical rows
    have a pink background. Unread rows are styled as unread. Right side: teal **"Reviewed"** button.
  - *Appointment items*: bold title (e.g. "APPT. BOOKED …", "APPT. RESCHEDULED …"), body text, a source tag
    **"Online"** (teal) or **"System"** (indigo) and the date-time.
- **Item display name rule *(from code)*:** per type a key from `data` (e.g. `orderableName`, `itemName`,
  `documentName`, `message`) else the title/body.
- **Actions:**

| Action | Effect *(from code — not performed)* | API |
|---|---|---|
| Click an item | marks it read, then opens its target (below) | `PATCH /apis/v1/notification-v2/deliveries/{id}/read` |
| "Reviewed" | removes the item (soft delete), badge decreases | `PATCH /apis/v1/notification-v2/deliveries/{id}/delete` |
| "Clear" (category) | removes all items of the category, no confirmation | `POST /apis/v1/notification-v2/inbox/delete-selected {ids}` |
| "Clear All Notifications" | removes everything, **no confirmation** | `DELETE /apis/v1/notification-v2/inbox/delete-many` |
| Expand All / Collapse All, category header | local expand state | — |
| ×, backdrop | closes the panel | — |

- **Click targets by type *(from code)*:**

| Type | Opens |
|---|---|
| `LAB_REPORT`, `IMAGING_REPORT`, `PROCEDURE_REPORT`, `VACCINATION_REPORT` (incl. critical/warning) | the result (orderable value) form as a **read-only side drawer** over the page (fetched by `orderableValueId`); offers "Create order note" when the user has `EDIT_ORDER_ONLY_NOTE` and the result type can be linked |
| `CLAIM_READY` | the encounter (visit) form in a 95 vw × 95 vh dialog, edit mode (by `visitId`) |
| `SOAP_NOTE_PLAN_FINALIZED` | the visit-note editor (`/dashboard/visit-note`, note id passed through a navigation service) |
| `ADDENDUM` | the visit-note editor at section "consult complete" with the addendum history open |
| `PATIENT_REPORT_SUBMITTED` | `/dashboard/patient-report-review` (not the specific report) |
| `CUSTOM_CATALOG_REVIEW` | its `reviewPath` (`/settings/custom-medications` etc.) → redirected to `/dashboard/settings?tab=…` ("Custom Added Medications" or "Custom Added Lab Tests" tab) |
| `GENERAL` with a document id | the **document viewer** dialog (below) |
| `APPOINTMENT`, `APPOINTMENT_RESCHEDULE`, `GENERAL` without document, `DOCUMENT_DELETED` | nothing (only marked read) |

- **Badge rules *(from code)*:** badge = server `totalNonReviewed` (SA) or `totalNonReviewed − counts.CUSTOM_CATALOG_REVIEW`
  (others); a socket push (`notification:inbox:new`) prepends the item and adds 1; after a socket reconnect the list
  is re-fetched. The panel loads at most **500** items (`per_page=500`, no paging): observed HP badge **639** vs panel
  count **500** — a real defect.
- **Focused channel mode:** opened by the Labs / Imaging / Medical Records icons — title becomes the category
  ("Lab Reports 108", "Imaging Reports 12", "Medical Records 7"), only that category, pre-expanded, sorted critical →
  warning → others then newest first; no Expand All, no footer. The icon's **tier** is computed from active items:
  `critical` (any critical; the badge pulses, disabled for reduced-motion users), `warning`, `new`, `muted` (none).
  Observed HP: Labs critical 108, Imaging critical 12, Medical Records new 7; SA all muted.
- **API (reads):** `GET /apis/v1/notification-v2/inbox?per_page=500` → `{records: Notification[], meta{total, count,
  per_page, page, pages}}`; `GET /apis/v1/notification-v2/inbox/count` → `{counts: {<referenceType>: n}, totalNonReviewed}`.
- **States:** loading (24 px spinner in an expanded category), empty ("No notifications" per category), error strip with
  Retry, busy clear ("Clearing...").
- **UX notes:** "Inbox" mixes FYI events (appointments booked) with clinically urgent results — critical results are
  buried in a long list and only highlighted inside the Labs group; destructive bulk clears without confirmation;
  "Reviewed" deletes rather than records a review; 500-item cap with a larger badge; appointment notifications do
  nothing on click; the panel is a fixed 320 px card even on phones; case is inconsistent in titles ("Medication
  Pending Review" vs "MEDICATION PENDING REVIEW").
- **Kit mapping:** **NEW: notificationCenter** (anchored panel / side sheet / phone sheet; grouped, counted, coloured
  categories; severity sort; item templates; per-item and bulk actions; live push); `status` for Critical/Warning tags;
  `emptyState`; `avatar` not used.

### Notification types and payloads (`data` keys per reference type)

Observed through read-only GETs (values not kept). Every record: `notificationId, userId, title, body, referenceId,
referenceType, data{…}, read, readAt, deleted, deletedAt, createdAt, updatedAt`.

| referenceType | Seen for | Title pattern | `data` keys |
|---|---|---|---|
| `APPOINTMENT` | RC, HP | "APPT. BOOKED …" | date, source (`VISIT`, `ONLINE`), doctorId, patientId, isReschedule, appointmentId |
| `APPOINTMENT_RESCHEDULE` | RC, HP | "APPT. RESCHEDULED …" | same as APPOINTMENT |
| `SOAP_NOTE_PLAN_FINALIZED` | RC, MA | "Plan Finalized …" | clinicId, patientId, soapNoteId |
| `CLAIM_READY` | RC | "CLAIM READY …" | visitId, visitNumber |
| `PATIENT_REPORT_SUBMITTED` | MA, HP | "New patient report …" | entryMode, patientId, patientReportSubmissionId |
| `LAB_REPORT` / `IMAGING_REPORT` / `PROCEDURE_REPORT` / `VACCINATION_REPORT` | HP | "{patient name} ({MRN})" | mrn, patientId, patientName, reportStatus, orderableName, orderableType |
| `LAB_REPORT_WARNING` | HP | "{patient name} ({MRN})" | + isWarning, reportDateTime, warningMessage, orderableValueId |
| `LAB_REPORT_CRITICAL` | HP | "{patient name} ({MRN})" | + isCritical, reportDateTime, criticalMessage, orderableValueId, criticalAnalyteNames |
| `DOCUMENT_DELETED` | HP | "Notifications removed …" | documentDeleted |
| `CUSTOM_CATALOG_REVIEW` | SA | "Medication Pending Review …", "Lab Test Pending …" (mixed case) | code, kind (`MEDICATION`, lab), itemName, catalogId, reviewPath |
| `GENERAL` (document) | — (code) | — | documentId, documentName, pdfUrl, documentType, documentCategory, patientId, patientName |
| `ADDENDUM` | — (code) | — | soapNoteId, message |

Observed volumes (test data): SA 22 (all catalog); RC 97 (71 plan finalized, 13 claims, 13 appointments); MA 130
(70 plan finalized, 60 patient reports); HP 639 (428 appointment, 27 reschedule, 138 lab incl. 51 critical and 27
warning, 12 imaging, 8 procedure, 1 vaccination, 18 patient reports, 7 deleted-document).

### Document viewer (dialog) *(from code)*

- **Entry:** clicking a `GENERAL` notification with a document. 90 vw × 90 vh (max 1200 px).
- **Layout:** header with the document name and ×; body: the image or a PDF in a frame (no toolbar/side panes),
  loaded as an authenticated blob from the document URL; error state "⚠ Unable to preview this document"; footer:
  document category in words (e.g. "Medical Record"; "Soap Note" is renamed "Visit Note") and "Uploaded MM/dd/yyyy,
  h:mm a". A download action exists in code (no visible button in the template).
- **Kit mapping:** **NEW: documentViewer** (PDF/image viewer with metadata and download) in a `dialog` (full-screen).

## Incoming faxes shortcut

- Icon button (top bar) or "Incoming faxes" row (rail) with the count of inbound documents **under review**; click →
  `/dashboard/inbound-fax` (the fax/inbound-documents module, documented by its own group). The count refreshes on the
  socket event `inbound-fax:count:changed` and when the queue changes *(from code)*. Requires
  `INCOMINGFAX_READ_RECORD` (SA, RC, MA). Kit: **iconBadgeButton**.

## Notification deliveries V2 (`/dashboard/notification-deliveries-v2`)

- **Route / entry:** URL only (no menu link); the same table appears as Settings → **"Notification Deliveries"** tab
  (SA-only tab). The route itself has **no permission check** (any staff can open the URL; data access is up to the
  server) *(from code)*.
- **Roles:** SA (observed). Others: reachable by URL (not tested).
- **Purpose:** audit the notification engine's deliveries per recipient and channel, inspect retries and re-send
  failures.
- **Layout (observed):** shell + page title "Notification Deliveries V2"; the shared data table with a search box,
  column filter (filter_list icons on filterable columns), a refresh action, sortable "Created" column, an actions
  column; footer "Showing {n} of {total} records" with a "Per page" select (10 / 25 / 50 / 100; default 25) and ‹ ›
  paging; empty state "search_off — No Notification V2 deliveries found" (observed empty in this environment, both on
  the route and in the Settings tab).
- **Columns:** Event (event type, enum words), Reference (filterable), Occurred (date-time), Policy (policy key),
  Template version ("v{n}"), Audience rule, Plan Status (enum), Channel (filter: `INBOX`, `EMAIL`, `SMS`), Delivery
  Status (filter: `PENDING`, `SENT`, `FAILED` (red text), `SKIPPED`, `CANCELLED`, `SUPERSEDED`), Push ("{accepted}/{n}
  accepted", "0 devices" or "-"), Reason, Reason detail, Recipient type (filter: `PATIENT`, `PROVIDER`,
  `SUPERVISING_PROVIDER`, `RECEPTIONIST`, `BILLING_ADMIN`, `ADMIN`, `STAFF`, `SUPERVISOR`, `USER`, `OTP_RECIPIENT`,
  `UNKNOWN`), Recipient (e-mail/phone target; "-" for inbox), Attempt (number), Created (sortable, default desc),
  Actions.
- **Row menu:** "View retry chain" (timeline icon); for FAILED rows also a divider and "Resend" ("Resending…" while
  busy, disabled while another resend runs).
- **Retry chain drawer (right side sheet with backdrop):** eyebrow "Notification V2", title "Delivery retry chain",
  close ×; summary tiles Event / Policy / Template version / Audience; for FAILED rows a primary button
  "↻ Resend failed delivery"; "Loading retry chain…" then an ordered list of attempts: "Attempt {n}" + status (red
  when failed) and a definition list Channel / Recipient / Reason / Reason detail / Changed; when push was enabled a
  "Device deliveries" sub-list: "Device {first 8 chars}", outcome (Accepted by the push service / "Token invalid —
  device deactivated" / "Temporary error — retrying"), push error code, message id, Last attempted, First attempted
  (or "No device outcome recorded").
- **Actions *(from code)*:** View retry chain → `GET /apis/v1/notification-v2/deliveries/{id}/chain`; Resend → a
  **browser-native `confirm("Resend this failed delivery?")`** → `POST /apis/v1/notification-v2/deliveries/{id}/resend`
  → row becomes SUPERSEDED, toast "Delivery queued for resend.", list reloads; list → `GET
  /apis/v1/notification-v2/deliveries?page&per_page&searchString&sort&order&status&channel&referenceType`.
- **UX notes:** engineering-grade table (16 columns) exposed as a product page with "V2" in its title; native
  confirm dialog breaks the visual system; no link from a delivery to the notification or the patient.
- **Kit mapping:** `dataTable` + `filters` + `pagination` + `status` (delivery status tones) + `dialog` (side sheet) +
  **NEW: timeline** (attempt history with nested outcomes) + **NEW: menu** (row actions).

## User Preferences (dialog) — account menu → Preferences, or `/dashboard/user-settings`

- **Route / entry:** account menu "Preferences"; the URL `/dashboard/user-settings` opens the same dialog over the
  previous page and, when the dialog closes, goes back in history (or to `/dashboard`) *(observed: returns to the
  landing page)*. Only one instance can be open (fixed dialog id).
- **Roles:** all staff (no permission). Same content for every role; current values differ per user.
- **Purpose:** personal UI defaults for the shell and the visit-note editor. Every setting can follow the product
  default.
- **Layout (observed):** dialog 72 rem wide (max 96 vw / 90 vh); header bar with a "tune" icon and title **"User
  Preferences"** (teal) and a red ×; intro "Personal defaults for visit notes and orders. Header and button colors are
  set for everyone by a super admin. Choose **Default** to follow the product setting (shown in parentheses)."; two
  cards side by side:
  - **Display** (monitor icon) "How the visit note form looks on your screen" — Navbar style; Form / Preview ratio;
    Consult interview layout.
  - **Clinical Settings** (medical icon) "Orders & results view and SOAP form view follow you wherever you work. HPI
    format and screening apply to new visit notes (according to provider User Settings)." — HPI format; Orders &
    results view; SOAP Forms View; Include screening.
  - Footer: "Cancel" (text) and **"Save"** (filled; "Saving…" while busy; disabled while loading/saving).
- **Fields** (each a row of pill buttons, single choice, `role=listbox`; "Default (…)" shows the current product value):

| Label | Options (exact) | Product default observed | Hint text |
|---|---|---|---|
| Navbar style | "Default (Horizontal (top bar))", "Horizontal (top bar)", "Vertical (icon rail)" | Horizontal | "Horizontal = classic top bar. Vertical = thin left icon rail that expands on hover." |
| Form / Preview ratio | default chip "Default (No preview)"; stops "50/50", "60/40", "No preview" (keyboard slider: arrows move between stops; clicking the bar picks the nearest stop) | No preview (form 100 %) | legend "Form 50% / Preview 50%" or "Form 100% — No preview"; "Form left – Preview right"; "Pick a stop — Form + Preview always add up to 100% (or No preview)" |
| Consult interview layout | a live 2×2 preview "Questions / Differential / Physical exam / Problem list" with **draggable dividers** (each split clamped to 35–65 %, percent labels per panel) + a "Default" thumbnail that resets | 60/55/65 in code fallbacks; preview showed Questions 40 % / Differential 60 %, Physical exam 50 % / Problem list 50 % | "Drag dividers for Questions / Differential / Physical exam / Problem list. New consults use this layout." |
| HPI format on sick visit notes | "Default (Single field)", "Single field", "Multiple fields" | Single field | "Applies to new notes where you are the assigned provider. Existing notes keep their own setting." |
| Orders & results view | "Default (Timeline)", "Table", "Timeline", "Document" | Timeline | "Document falls back to Table for referral-only lists. Referral-only host lists ignore this setting and always opens in Table." |
| SOAP Forms View | "Default (Edit all)", "Edit all", "View all" | Edit all | — |
| Include screening on new Sick Visit Notes | "Default (No)", "Yes", "No" | No | same as HPI hint |

  Stored-but-hidden settings: `fontSize` (SMALL / MEDIUM / LARGE) exists in the model but has no control.
  Observed current values: RC and MA all Default; HP explicit 50/50, Single field, Table, Edit all, Yes.
- **Actions *(from code — Save never pressed)*:** Save → `PATCH /apis/v1/user-ui-preference/me` with each field or
  `null` for Default (formPercent snapped to 50/60/100; consult values rounded) → toast "User settings saved", the new
  consult layout is adopted immediately, other open tabs reload preferences (cross-tab signal via storage); errors →
  dialog "Failed to save settings"; load error → "Failed to load user preferences". Cancel / × → close without saving
  (disabled while saving). Navbar style takes effect on save (shell re-renders top bar ↔ rail).
- **States:** "Loading…" text while loading; Saving…; errors as above.
- **UX notes:** strong but jargon-heavy ("HPI", "SOAP Forms View"); display and clinical defaults mixed; no live
  preview of the navbar; font size planned but missing; no per-device scope.
- **Kit mapping:** `dialog` (large) + `card` sections + `choice` (pills with an "inherit" option — **NEW variant:
  choice with default/inherit**) + `range` (stops) + **NEW: splitLayoutPicker** (draggable 2×2 proportion editor).

### User Preference Defaults (Settings tab; SA only)

- **Entry:** `/dashboard/settings` → left settings nav → "User Preference Defaults" (tab present only for super
  admins; tabs of the settings shell are documented by the settings group).
- **Layout (observed):** heading "User Preference Defaults", text "Product-wide defaults. Header and button colors
  apply to every user. Other settings do not overwrite a user's saved choice — they only affect users who still use
  Default."; the same form in *system* mode — no "Default (…)" pills, plus two colour pickers inside Display:
  - **Header color** "Headers and the consult screen" — "Selected color:" swatch; presets **Dark** (a navy preset,
    selected), **Subtle navy** (a navy preset), **Classic navy** (a navy preset), **Brighter navy** (a navy preset), **Custom** (native
    colour input).
  - **Button color** "Primary buttons for every user. Hover follows the button." — the same presets, Custom, and a
    computed **"Match header"** swatch (same hue as a custom header at button lightness).
  - Button **"Save settings"** ("Saving…").
- **Rules *(from code)*:** header colour drives CSS tokens (`--app-header` and a ramp 950…300 recomputed with the new
  hue, `--app-on-header` = dark ink or white by contrast); button colour drives `--app-action`, `-hover`, `-soft`,
  `-ink`, `--app-on-action`; picking a colour previews live; leaving the screen restores the saved theme. Save →
  `PATCH /apis/v1/user-ui-preference/system-defaults` (all fields) → toast "User preference defaults saved"; errors
  "Failed to save defaults", "Failed to load system defaults".
- **Kit mapping:** form of `choice` + **NEW: swatchPicker** (presets + custom + derived "match" option, contrast-safe).

## Profile and change password

- **Profile:** the account menu's "Profile" goes to `/profile` → `/dashboard/profile`; no such page exists, so the
  router falls through to the login page which forwards the signed-in user to the landing page *(observed for all four
  roles)*. **There is no profile screen** (no way to see or edit one's own name, phone, e-mail, signature or
  credentials).
- **Change password:** the auth service has `changePassword(currentPassword, newPassword)` → `POST
  /apis/v1/auth/change-password {currentPassword, newPassword}` but **no screen calls it** *(from code)*. Staff can only
  change a password through "Forgot Password?" while signed out.
- **Redesign:** add a "My account" page: profile facts, contact methods used for the second factor, change password
  (current + new with the reset rules), active sessions, signature/credentials for providers, preferences link.
- **Kit mapping:** `pageHeader` + `facts` + `field` forms + **passwordField**.

## Messaging dock (floating messenger)

- **Route / entry:** present on every staff page (hidden on `/auth/**`, clinic selection, the patient dashboard and the
  e-mailed appointment cancel/reschedule pages). Starts **minimized** at the bottom-right (position and view state are
  remembered per browser).
- **Roles:** all staff. Directory showed 32 users (all staff roles incl. a "SYSTEM" user).
- **Purpose:** staff-to-staff direct messages and named topic threads without leaving the current page.
- **Note:** the `open_in_full` / `remove` control seen at the bottom-right of every page is this dock's
  maximize / minimize button (there is no other collapse/expand control in the chrome besides the rail's pin).
- **Minimized bar (observed):** 280 × 48 px, teal (#13adb4) with rounded top corners: chat icon, **"Messaging"**,
  connection label (**"Reconnecting…"**, **"Connection issue"** or **"Unavailable"**; empty when connected), red
  total-unread pill ("99+" cap), and an **open_in_full** (maximize) button. Clicking the bar expands; dragging the bar
  moves it horizontally (when minimized) — the drag is distinguished from a click.
- **Expanded window (observed):** 860 × 540 px (max 95 vw), rounded, drop shadow, draggable by its header; header =
  same bar with a **"remove"** (minimize) button.
  - **Left column (288 px):** heading **"Messages"** + **"New chat"** (add_circle) button; search box (placeholder
    "Search users..."); filter chips **All | Unread | Starred | Topics** (selected chip filled teal); scrolling list of
    threads in two sections (direct messages, then topics; section headers only under "All").
  - **Thread row:** 40 px teal initials circle with an online (green) / offline (grey) dot; name (for a topic: the topic
    title) and relative time ("Just now", "{n}m ago", "{n}h ago", "Yesterday", "MMM d"); second line: for a topic
    "{peer name} · ", then the last-message preview or "No messages yet" (a draft preview appears in green);
    right: star (amber) if starred, paper-clip if it has an attachment, teal unread count. Row tint: selected
    (light green), unread (light amber), default white.
  - **Empty texts:** "No active chats. Start a new conversation." (All), "No unread messages.", "No starred messages.";
    topics: "No topics yet.", "No unread topics.", "No starred topics.", "No topics yet. Name a chat to create one."
  - **Right pane, no chat selected:** beige chat background, person-search icon, "Choose someone to start a
    conversation", teal button **"Select user"**.
- **New message (user picker) (observed):** a small dialog over the pane: title **"New message"**, ×, search
  "Search users..." (filters by username or e-mail), list rows (initials, username, e-mail or role); spinner while
  loading; "No users found". Picking a user opens (or creates) the direct chat. Backdrop click closes.
- **Chat room *(from code; not opened to avoid read-receipt writes)*:**
  - Header: initials circle with presence dot (aria "Online"/"Offline"), display name; for a topic, the subtitle
    "You, {peer}"; a pencil **"Rename conversation topic"** ("Name this conversation") → inline text box (max 191
    chars, placeholder "Topic name", Enter saves, Esc cancels, blur cancels) with a ✓ "Save topic name" button; errors
    "Could not save topic name. It may already exist for this chat." / "A topic with this name already exists for this
    chat." (HTTP 409) / "Could not save topic name."; **star** toggle (star / star_border); **close** (× "Close chat
    (Esc)").
  - Messages: WhatsApp-like bubbles (incoming white with a square top-left corner, outgoing light green with a square
    top-right corner), max 65 % width, time at the bottom-right ("h:mm" today, "Yesterday", "MMM d, h:mm"); attachment
    cards inside bubbles (42 px thumbnail for images, a file-type icon otherwise — red for PDF — name, "{size} · {EXT}",
    download button with a progress hourglass); "Loading earlier messages…" when scrolling to the top (loads older
    history within 80 px of the top, keeps scroll position); "No messages yet. Say hello!" when empty; auto-scroll to
    the newest message only when the user is already at the bottom.
  - Composer: attach button (paper-clip), auto-growing textarea (placeholder "Type a message"; "Connecting…",
    "Listening…", "Reconnecting…" during dictation), **Send** button, **microphone** ("Start speech to text") — during
    dictation: "Cancel dictation" (restores the previous draft), **"Stop dictation"** and **"Stop dictation and send"**.
    Selected-file chips above the input (thumbnail or icon, name, size, remove ×; scrollable when many). Upload status
    "Uploading {name}" / "Uploading {i}/{n}: {name}" / "Sending message…" with a determinate progress bar.
  - Composer rules: Enter sends, Shift+Enter new line, IME composition respected; **max 5 files**, **≤ 50 MB each**,
    types `.pdf .doc .docx .xls .xlsx .csv .txt .png .jpg .jpeg`; errors "{name}: File is empty", "{name}: Exceeds 50 MB
    limit", "{name}: Type not allowed", "You can send only 5 files. Remove extra files to send."; the composer is
    disabled while sending or when the connection state is *offline*; drafts are kept per conversation in browser
    storage; dictation messages: "Network offline. Waiting for connection…", "Connection lost. Reconnecting…
    (attempt n/5) (~{s}s of speech not sent)", "Connecting to dictation…", errors "Speech-to-text is not available. Check
    dictation configuration.", "Microphone access was denied.", "No speech detected. Try again.", "Dictation failed due
    to a network error. Check your connection.", "Dictation authentication failed. Sign out and back in, then try
    again.", "Dictation quota exceeded. Try again later.", "Dictation service is unavailable right now.", "Dictation
    session expired. Start dictation again.", "Connection lost and could not reconnect. Check your internet and try
    again.", "Speech recognition failed. Try again." (English, real-time model; third-party speech service).
- **Keyboard:** Esc (inside the expanded dock) closes the user picker, else cancels a rename, else closes the open chat.
- **API *(from code; reads observed)*:** chat backend under `/chat`: `POST /chat/auth/login {accessToken}` (exchanges
  the app token for a chat token, stored in the browser), `GET /chat/health`, `GET /chat/centrifugo/token`
  (`{url, token, expiresIn}` — real-time channel token), `GET /chat/channels/dm-threads`, `GET
  /chat/channels/topic-threads` (`{ok, user, count, threads[{channel, topicTitle, isTopic, memberPairKey, peerUserId,
  peerUsername, lastMessagePreview, lastMessageAt, lastMessageType, recordMessages, unreadCount, starred}]}`),
  `GET /chat/channels/users` (`{users[{id, username, email, role}]}`), `GET /chat/channels/history?channel&limit&before`,
  `GET /chat/channels/members?channel`, `GET /chat/channels/presence?channel`, `GET
  /chat/channels/user-status?userId&channel` (`{online, status, raiseHand, …}`), `GET
  /chat/channels/user-memberships?userId`, `GET /chat/channels/mine`, `GET
  /chat/channels/attachments/{id}/download?disposition=inline|attachment`; writes: `POST /chat/channels/publish
  {channel, data, kind}`, `POST /chat/channels/attachments/upload?channel` (multipart, progress), `POST
  /chat/channels/subscribe {channel, client}`, `PATCH /chat/channels/me/state`, `PATCH /chat/channels {channel, …}`,
  `PATCH /chat/channels/rename {channel, topicTitle}`, `POST /chat/auth/logout`.
- **States:** connection labels (offline, reconnecting, degraded, connected); in the guarded browser the dock always
  showed "Connection issue"/"Reconnecting…" because subscription writes were blocked — real users would normally see no
  label. Thread counts observed: RC 0, HP 0, MA 1, SA 1 direct + 1 topic.
- **UX notes:** fixed desktop geometry on phones; list and room side by side even at 390 px; "Search users..."
  placeholder although it searches conversations; two different messaging systems exist (this dock and the legacy
  page); no notification sound/desktop notification setting; presence dots without legend.
- **Kit mapping:** **NEW: chatDock** (floating, draggable, minimizable window with unread badge and connection
  state) containing **NEW: threadList** (search, filter chips, sections, unread/star/attachment indicators, drafts) +
  `thread` (bubbles, day grouping, attachments, optimistic send) + **NEW: attachmentTray** (file chips with limits and
  progress) + **NEW: dictationButton** (speech-to-text states) + `avatar` (presence badge) + `emptyState`., (dock on a phone).

## Messages — legacy full page (`/dashboard/messages`)

- **Route / entry:** URL only (no menu link); any staff (route has no permission).
- **Layout (observed, SA):** left sidebar: heading **"Messages"**, a red "sync" icon button (tooltip "Reconnect socket"
  — a developer debug control), a "+" button; search field "Search conversations"; conversation list (avatar or group
  initial, online dot, name, time, last message or "This message was deleted", unread badge) or empty state
  "forum — No conversations yet — Start a new chat". Main area: placeholder "chat — Select a conversation — Choose a
  conversation from the list or start a new one — Start a new chat". With a conversation *(from code)*: header (avatar,
  name, "Online"/"Offline" or "{n} members"), search icon (no behaviour), ⋮ menu (View profile, View members — groups,
  Mute notifications, Leave group — groups; none of them implemented beyond Leave), a "Today" divider, typing
  indicator "{name} is typing..." / "Multiple people are typing...", messages with ✓✓ read icons and a ⋮ "Delete"
  (logs only), attach button, input "Type a message...", send.
- **Start a new conversation (dialog, observed):** title "Start a new conversation"; "Search users" field; checkbox
  "Create a group chat" (then "Group name" field, placeholder "Enter group name"); "Select users" list with checkboxes
  (initials, name, e-mail); hint "For direct messages, please select only one user."; error "Please select only one
  user for direct messages."; "Loading users..." / **"No users found"** (observed — the user list endpoint returned
  nothing); buttons "Cancel" and "Start Conversation" (disabled until valid: ≥ 1 user; exactly 1 for direct; group
  needs a name).
- **API *(from code)*:** `GET /apis/v1/messaging/conversations?limit=20&cursor`, `GET
  /apis/v1/messaging/conversations/{id}`, `GET …/{id}/messages?limit=20&cursor`, `POST /apis/v1/messaging/conversations
  {participantIds, isGroup, groupName?}`, `POST …/{id}/messages {conversationId, content, contentType}`, `POST
  …/{id}/read`, `POST /apis/v1/messaging/attachments` (multipart), `GET /apis/v1/users`; socket namespace `/messages`
  events `message:new`, `typing:updated`, `message:read`, `user:status`, emits `conversation:join/leave`,
  `typing:update`, `message:send`, `message:read`. Content types: TEXT, IMAGE, VIDEO, AUDIO, FILE, LOCATION, CONTACT,
  SYSTEM.
- **UX notes:** a second, half-finished messaging system with debug controls; should be retired in favour of the dock
  (or the dock should get a full-page mode).
- **Kit mapping:** same as the dock (`thread`, threadList); dialog → `dialog` + `combobox` (multi) + `toggle`.

## Video Calls Test (`/dashboard/video-calls`) *(from code — deliberately not opened)*

- URL only, any staff. On load the page **requests camera and microphone** and immediately **joins a hard-coded room**
  through a third-party video SDK loaded globally, with a hard-coded user id and name; shows "Video Calls Test", a
  status box ("Camera and microphone are ready for video calls." green, or "Error initializing video calls: {msg}" /
  "Error in video calls: {msg}" red) and a grey video area. It is a developer test page, not a product screen.
- A related dialog exists in the visit-note module: **"Close Video Meeting?"** — "You have an ongoing video meeting.
  Closing this will end the meeting for all participants." / "Are you sure you want to close the meeting?" — buttons
  "Cancel" and red "Close Meeting".
- **Redesign:** drop the test page; telehealth belongs to the encounter/visit flow.

## Global behaviours

### Session expiry warning (dock bubble → critical dialog)

- **Entry:** automatic for any signed-in staff page (not on `/auth/**`). Observed by moving the page clock close to the
  token's own expiry (client-side only; the browser was closed before the end).
- **Timeline *(from code)*:** the access token (observed lifetime ≈ 28 h, no refresh token) is treated as expired
  **30 s before its `exp`**. A monitor checks every 10 s, and every 1 s within the last 2.5 min.
  - **≤ 2:00 left → "minimized" mode:** a draggable **countdown bubble** at the bottom-left (64 px red circle with a
    shrinking ring and "m:ss") plus a red note card **"Session ending soon" / "You'll be signed out in m:ss. Click to
    manage."** (observed "1:33"). The bubble can be dragged anywhere and snaps to the nearest screen edge (left, right,
    top, bottom) with a 24 px margin; a drag does not count as a click.
  - **≤ 0:20 left → critical dialog** (once): blurred dark backdrop, red card (`role=alertdialog`, focus trapped,
    autofocus on the primary button), ring with large digits and caption **"REMAINING"**, title **"Your session is
    about to expire"**, text "For your security you'll be signed out automatically when the timer ends. Save any work
    in progress.", buttons **"Log out"** (outlined, logout icon) and **"Continue working"** (white, primary). Escape or
    "Continue working" morph the card back into the bubble — **it does not extend the session**.
  - **0:00 → automatic sign-out** (same as Log out) → login page.
  - Clicking the bubble/note re-opens the dialog. Screen-reader live text: "Your session will end in about 2 minutes." /
    "Your session will end in less than 20 seconds.". Animations are disabled for reduced-motion users.
- **UX notes:** "Continue working" is misleading — nothing can extend the session (no refresh); unsaved work is lost
  at 0:00; a 28-hour token is also a security concern for shared clinic computers (no idle timeout).
- **Kit mapping:** **NEW: sessionTimeout** (countdown ring bubble + alert dialog, extend/sign-out), built from
  `countdown` (ring, tone near deadline) + `dialog` (alert).

### Cross-tab session guard

- Every tab listens to browser-storage changes *(from code)*: if the stored token disappears → this tab signs out
  locally with reason *logout*; if the stored user id changes → reason *session_replaced*. The login page then shows
  the matching notice (see the notices table). Preference saves and chat sessions are also synchronised across tabs
  (other tabs reload preferences; chat reconnects or clears).

### New-version detection and recovery

| Mechanism | Trigger | UI |
|---|---|---|
| Version check | on shell load: `GET /version-check?frontendVersion=` → `shouldRefresh` | orange pulsing refresh icon in the top bar ("New version available - Perform a Hard Refresh to update") → force hard reload; red "Needs Refresh" in the account menu's version block (observed by simulation) |
| Socket push `app_version` | server broadcasts expected front-end versions; compared on every navigation and when the account menu opens | **red banner fixed at the top of the page** (z-index above everything, 24 px padding): "A new version of {product} is available." + bold underlined link "Please hard refresh your browser." (reloads with a cache-busting query) + "✕" dismiss |
| Lazy chunk load failure | a navigation or script error mentioning a failed dynamic import / chunk | warning dialog **"Update Required"** — "A new version of the application is available. Press refresh to continue with the latest version." — button "Refresh" (once per session) |

Every API request carries `X-Client-Version` *(from code)*. Kit: **NEW: banner** (danger tone, action link, dismiss);
`dialog` (alert).

### Toasts (snackbars)

| Kind | Position | Duration | Action label | Example texts |
|---|---|---|---|---|
| success | top-right | 5 s | caller's (often none) | "A new verification code has been sent.", "User settings saved", "Delivery queued for resend." |
| info | top-right | 3 s | — | server message after "send code" |
| warning | top-right | 4 s | — | "Limit exhausted. Switched to: {model}" (top-centre variant) |
| error | **bottom-centre** | 5 s | "Close" | "Patient accounts must sign in through the patient portal. …" (observed: red fill, ~672 px wide) |

Kit: **NEW: toast** (host with tone, position, duration, action, stacking, `aria-live`).

### Result dialogs (success / error / warning)

- Centred modal, not dismissible by backdrop; a 44 px round icon badge (success: check_circle on soft blue; error:
  red "error" on pink; warning: amber "warning_amber"), title (default "Success" / "Error"), message (pre-line,
  max 440 px), buttons: primary "Close" (or custom text; red tone for errors, yellow for warnings) and an optional
  action button. Used by the account-state checks, `showHttpError` and many modules *(observed + code)*.
- HTTP error text resolution: response body string → `error.message` → `errors[]` joined by new lines → generic
  "An unexpected error occurred. Please try again.". Only one 403 dialog is shown at a time.
- Kit: `dialog` (alert preset with tone).

### Confirm dialog pattern (`app-confirm-dialog`)

*(from code)* Used across modules for destructive or important actions.

- **Layout:** header with a 44 px round icon badge (tone `warn` red / `primary` blue / `accent` amber, or a custom
  colour), title (17 px semibold), close ×; body = plain message (pre-line) **or** a list of *content items* (icon,
  heading, description; a `warning` variant with an orange tinted box) plus an optional grey footer note; footer
  (right-aligned): Cancel (outlined, shown when a cancel text is given), optional **third button** (outlined or
  coloured, can be disabled), Confirm (filled, tone colour).
- **Data:** title, message | contentItems[], footerNote, confirmText (default "Confirm"), cancelText ("Cancel"),
  thirdButtonText/colour/disabled, icon (default "warning"), color, icon/text/button colours, width (400 px, 460 px with
  a third button, 480 px with content items), result shape.
- **Results:** *boolean* mode → true (Confirm) / false (Cancel, ×); *choice* mode → `{confirmed, action: "confirm" |
  "cancel" | "close" | "third"}`. Always `disableClose` (no Escape/backdrop).
- **Presets:** "Delete Confirmation" — `Are you sure you want to delete "{name}"? This action cannot be undone.` —
  Delete / Cancel (delete icon, red); "Save Changes" — "Do you want to save your changes?" — Save / Discard (save
  icon, blue); "Sign Out" — "Are you sure you want to sign out?" — Sign Out / Stay; warning (title, message,
  Continue / Cancel); confirm-and-execute (runs an action then a success or error toast).
- Kit: `dialog` (confirm preset) — **NEW: confirmDialog** preset with content items and a third action.

### Route loader and loading conventions

- Every router navigation shows a **full-screen white overlay** with the logo and a spinning ring until navigation
  ends *(from code)* — a jarring flash on every click. Inside pages: panel spinners, a centred "Loading …" card over
  blurred skeletons (dashboard), button spinners. Kit: **NEW: routeProgress** (thin top bar) + skeletons in each
  element.

### Hover menu and context menu primitives

- **Hover menu** (`app-hover-menu`, used by the nav and other modules): trigger modes *button* (label + caret),
  *split* (main action + caret), *custom*; open on hover (10 ms) / focus / click; close 150 ms after leave, on Escape,
  outside click; items with icon, label, disabled, hidden, kind heading / divider, nested children as **fly-outs** or
  **inline accordions**; active item highlight; panel 200–320 px, viewport-fitted.
- **Context menu** (`app-context-menu`, row actions in tables): positioned at the pointer, flips near edges, locks page
  scroll while open, transparent backdrop; keyboard ↑/↓ (skipping disabled), Enter, Escape and per-item shortcuts
  shown as "Ctrl+Alt+Shift+K"; dividers; sub-menus on click.
- Kit: **NEW: menu** (dropdown / context / fly-out, keyboard complete).

### Request conventions (felt in the UI)

- Every API request: `Authorization: Bearer`, `x-clinic-id` (selected clinic), `X-Timezone` (clinic zone, else browser
  zone), `X-Client-Version`; optional `X-Flow-Name` (click-flow tracking) *(from code)*.
- No clinic selected → the request is cancelled and the user is sent to clinic selection (except auth pages and the
  Dashboard).
- 401 → error dialog ("No session token. Please login again." when the server says "Unauthorized", otherwise the HTTP
  error) and sign-out (also ending the identity-provider session).
- Read-only auditor: writes blocked client-side (see Overview).
- Addendum mode (visit notes): clinical writes are intercepted and simulated locally while an addendum is being
  drafted *(from code; owned by the visit-note group)*.

### Keyboard shortcuts (complete list found)

| Where | Keys | Effect |
|---|---|---|
| Menus / hover menus | Escape | close |
| Context menu | ↑ ↓ Enter Escape, item shortcuts | navigate, choose, close, run |
| Messaging dock (expanded) | Escape | close user picker → cancel rename → close chat |
| Chat composer | Enter / Shift+Enter | send / new line |
| Topic rename | Enter / Escape | save / cancel |
| Preferences ratio slider | ← ↓ / → ↑ | previous / next stop |
| Session dialog | Escape | minimize to the bubble |
| Verification code boxes | digits, Backspace, paste | advance, go back, fill all |
No global shortcuts (e.g. search, go-to) exist.

## Flows

### F1 — Password sign-in with second factor, clinic choice and landing

```mermaid
flowchart TD
  A["Open any protected URL"] -->|no session| L["Login page (returnUrl kept but ignored later)"]
  L --> D{"Disclaimer accepted and form valid?"}
  D -- no --> L
  D -- yes --> P["POST /auth/login<br/>isEmail, credential, password, requireStaffMfa, timezone"]
  P -->|mfaRequired| M["Code step: 6-digit code, resend after 60 s"]
  M -->|verify-otp ok| S["Store token, user, clinics<br/>load payers and UI prefs<br/>start expiry monitor"]
  M -->|OTP error| M
  P -->|accessToken| S
  P -->|several accounts| E1["Toast: data-integrity issue"]
  P -->|inactive, deactivated, data integrity| E2["Account dialog"]
  P -->|no contact for 2FA| E3["Inline: add e-mail or phone"]
  P -->|HTTP 400| E4["Inline: Invalid credentials"]
  S --> ST{"Staff account?"}
  ST -- no --> PP["Toast: use the patient portal, then sign out"]
  ST -- yes --> C{"How many clinics?"}
  C -- one --> AUTO["Auto-select clinic"] --> LAND["Landing page by role"]
  C -- none or several --> CS["Clinic selection page"]
  CS -->|none| NO["Toast and sign out"]
  CS -->|pick a card| SEL["Store clinic and time zone"] --> LAND
```

### F2 — Organization (OIDC) sign-in

```mermaid
flowchart LR
  L["Login: Continue with organization login"] --> X["Clear local session, remember return URL"]
  X --> IDP["Identity provider (authorization code flow)"]
  IDP -->|code and state| CB["Callback page"]
  IDP -->|error| L
  CB --> EX["POST /auth/exchange-oidc-token<br/>Bearer = provider token"]
  EX -->|ok| S["Store session, mark provider session"] --> R["Clinic selection or landing"]
  EX -->|inactive| L2["Login with account dialog"]
  EX -->|other error| ERR["Callback page: message and Back to login"]
  Z["Organization login start page"] -->|resume, no forced prompt| IDP
```

### F3 — Forgot password and account activation

```mermaid
stateDiagram-v2
  [*] --> SendCode : forgot-password page, or activation link opens Set Password
  SendCode --> SendCode : invalid, 400, rate limited, credential mismatch
  SendCode --> Verify : send-otp returns otpId
  Verify --> Verify : wrong code, or resend after 60 s cooldown
  Verify --> Reset : verify-otp returns resetToken
  Verify --> Login : verified without reset token
  Reset --> Reset : rules unmet, mismatch, silent server error
  Reset --> Success : reset-password ok
  Success --> Login : Log in
  Login --> [*]
```

Guards: Verify needs a pending code id; Reset needs code id + verified + reset token; otherwise → login. There is no
back link from Verify or Reset to the previous step (browser back only).

### F4 — Session lifecycle (one tab)

```mermaid
stateDiagram-v2
  [*] --> SignedOut
  SignedOut --> Active : login, code verified, or provider exchange
  Active --> Warning : 2 min before token expiry minus 30 s
  Warning --> Critical : 20 s left
  Critical --> Warning : Continue working or Escape, no extension
  Warning --> Critical : click the bubble
  Critical --> SignedOut : timer ends, or Log out
  Active --> SignedOut : Log out from the account menu
  Active --> SignedOut : API 401, dialog then sign out
  Active --> SignedOut : other tab signed out, notice logout
  Active --> SignedOut : other tab signed in as another user, notice session_replaced
  Active --> SignedOut : patient-only account or no clinics, toast
```

### F5 — Notification lifecycle (per delivery, as seen by the user)

```mermaid
stateDiagram-v2
  [*] --> Unread : socket push or fetch
  Unread --> Read : click item, PATCH read, opens target
  Unread --> Removed : Reviewed, PATCH delete
  Read --> Removed : Reviewed
  Unread --> Removed : Clear category or Clear All
  Read --> Removed : Clear category or Clear All
  Removed --> [*]
```

Server-side delivery states (Notification Deliveries V2): `PENDING → SENT | FAILED | SKIPPED | CANCELLED`;
`FAILED → SUPERSEDED` when an admin resends (a new attempt starts as PENDING). Channels INBOX / EMAIL / SMS (+ push
devices with outcomes ACCEPTED / TOKEN_INVALID / TRANSIENT_ERROR).

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> SENT
  PENDING --> FAILED
  PENDING --> SKIPPED
  PENDING --> CANCELLED
  FAILED --> SUPERSEDED : admin Resend creates a new attempt
  SENT --> [*]
  SUPERSEDED --> [*]
```

### F6 — Messaging dock

```mermaid
stateDiagram-v2
  [*] --> Minimized
  Minimized --> Expanded : click bar or maximize
  Expanded --> Minimized : minimize
  state Expanded {
    [*] --> NoChat
    NoChat --> Picker : New chat or Select user
    Picker --> NoChat : close, backdrop or Escape
    Picker --> Chat : pick a user, start or reopen direct chat
    NoChat --> Chat : select a thread
    Chat --> Chat : send, attach, dictate, star, rename topic
    Chat --> NoChat : close chat or Escape
  }
```

Connection state: offline → reconnecting → connected, connected → degraded; the composer is disabled when offline.

### F7 — Clinic context

```mermaid
flowchart LR
  LOGIN["Clinics from the login response"] --> ONE{"Exactly one?"}
  ONE -- yes --> SET["Selected clinic and time zone"]
  ONE -- no --> PICK["Clinic selection page"] --> SET
  SET --> HDR["Every request sends x-clinic-id and X-Timezone"]
  SW["Switcher menu"] --> SET
  SW -->|All Clinics: all-clinic users, Dashboard and Staff only| ALL["No clinic header"]
  ALL -->|navigate elsewhere| FIRST["First clinic auto-selected"]
```

## Entities

### Staff user (session) — login response `user`, also the access-token payload

| Field | Type | Required | Values / notes |
|---|---|---|---|
| userId | uuid | yes | |
| email | string | – | used as credential; masked in 2FA hint |
| phoneNumber | string | – | used as credential; masked in 2FA hint |
| firstName, lastName, fullName | string | yes | initials = first letters of first and last name, else "U" |
| isActive | boolean | yes | inactive → "Account Inactive" |
| roles | enum[] | yes | `SUPER_ADMIN`, `ADMIN`, `HEALTHCARE_PROVIDER`, `SUPERVISING_PROVIDER`, `NURSE_RN`, `RECEPTIONIST`, `NOTE_CLOSER`, `BILLING_ADMIN`, `HUB_ADMIN`, `AUDITOR`, `SYSTEM`, `PATIENT` |
| permissions | enum[] | yes | 95 keys in the front-end enum (navigation keys listed in the Overview; observed counts SA 70 + bypass, RC 106, MA 101, HP 86) |
| serviceInstanceTransitions | map | – | allowed service-state transitions per role (used by other modules) |
| token (`accessToken`) | JWT | yes | payload: userId, fullName, email, phoneNumber, roles, permissions, iat, exp (≈ 28 h lifetime observed) |

### Clinic (in the session's clinic list)

| Field | Type | Required | Notes |
|---|---|---|---|
| id | uuid | yes | sent as `x-clinic-id` |
| name | string | yes | initials for the mark |
| timezone | IANA zone | yes | e.g. "Pacific/Kiritimati" → "UTC+14"; drives all dates |
| address | string | – | shown on selection cards |

### Login / second-factor DTOs *(from code)*

| DTO | Fields |
|---|---|
| LoginRequest | isEmail (bool), credential (e-mail or phone), password, requireStaffMfa (true), timezone, userId? (multi-account), isPatientPortal? |
| MfaChallenge | mfaRequired: true, otpId, maskedEmail?, maskedPhone? |
| LoginSuccess | accessToken, user, clinics[] |
| MultiUser | userCount, users[] (roles per user) |
| VerifyOtp | otpId, otp (6 digits), timezone |
| ForgotSend | credential, type (`email` \| `phoneNumber`), userId?, token? (activation) → {otpId, expiryTime, message} |
| ForgotVerify | otpId, isEmail, otp → {resetToken} |
| ForgotReset | newPassword, resetToken (or token + newPassword for activation) |
| ChangePassword | currentPassword, newPassword (endpoint exists; no UI) |
| Error codes | `USER_INACTIVE`, `DATA_INTEGRITY_MULTI_USER`, `STAFF_MFA_NO_CONTACT`, `OTP_INVALID`, `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `OTP_ALREADY_USED`, `OTP_SEND_RATE_LIMITED` (+ retryAfterSeconds), `CREDENTIAL_MISMATCH` |

### UserUiPreference (`GET/PATCH /user-ui-preference/me`, `GET/PATCH /user-ui-preference/system-defaults`)

Response `{stored, effective, systemDefaults}`; `effective = stored ?? systemDefaults` per field (colours always from
system defaults).

| Field | Type | Enum / range | Scope |
|---|---|---|---|
| fontSize | enum | SMALL, MEDIUM, LARGE | user/system (no UI) |
| formPercent | number | 50, 60, 100 (100 = no preview) | user/system |
| hpiMode | enum | SINGLE_FIELD, MULTIPLE_FIELDS | user/system |
| labsOrdersView | enum | TABLE, ENCOUNTER ("Timeline"), DOCUMENT | user/system |
| soapCardsMode | enum | EDIT_ALL, VIEW_ALL | user/system |
| includeScreening | enum | YES, NO | user/system |
| consultTopRowHeight / consultTopLeftWidth / consultBottomLeftWidth | number (%) | 35–65 | user/system |
| navbarOrientation | enum | HORIZONTAL, VERTICAL | user/system |
| headerColor | hex | presets a navy preset, a navy preset, a navy preset, a navy preset or custom | system only |
| buttonColor | hex | same presets, "match header", custom (default a navy preset) | system only |

### Notification (inbox record) and counts

| Field | Type | Notes |
|---|---|---|
| notificationId | uuid | delivery id used for read/delete |
| userId | uuid | recipient |
| title, body | string | see title patterns |
| referenceType | enum | APPOINTMENT, APPOINTMENT_RESCHEDULE, SOAP_NOTE_PLAN_FINALIZED, CLAIM_READY, PATIENT_REPORT_SUBMITTED, LAB_REPORT, LAB_REPORT_WARNING, LAB_REPORT_CRITICAL, IMAGING_REPORT, PROCEDURE_REPORT, VACCINATION_REPORT, DOCUMENT_DELETED, CUSTOM_CATALOG_REVIEW, GENERAL, ADDENDUM |
| referenceId | string | target id |
| data | object | per-type keys (table in the inbox section) |
| read / readAt | bool / datetime | |
| deleted / deletedAt | bool / datetime | "Reviewed" sets these |
| createdAt / updatedAt | datetime | |
| Counts | `{counts: {type: n}, totalNonReviewed}` | badge source |

### Notification delivery (V2 audit)

| Field | Type | Values |
|---|---|---|
| notificationRecipientDeliveryId | uuid | |
| notificationDeliveryGroup | object | policyKey, templateVersion, audienceKey, status (plan status), notificationEvent {eventType, referenceType, occurredAt} |
| channel | enum | INBOX, EMAIL, SMS |
| status | enum | PENDING, SENT, FAILED, SKIPPED, CANCELLED, SUPERSEDED |
| statusReason, statusReasonDetail | string | |
| recipientType | enum | PATIENT, PROVIDER, SUPERVISING_PROVIDER, RECEPTIONIST, BILLING_ADMIN, ADMIN, STAFF, SUPERVISOR, USER, OTP_RECIPIENT, UNKNOWN |
| recipientTarget | string | e-mail / phone (none for INBOX) |
| attemptCount | number | |
| pushEnabled, deviceDeliveries[] | bool, list | device: deviceId, outcome (ACCEPTED, TOKEN_INVALID, TRANSIENT_ERROR), fcmErrorCode, providerMessageId, attemptedAt, createdAt |
| statusChangedAt, createdAt | datetime | |

### Chat (dock) entities

| Entity | Fields |
|---|---|
| ChatThread (dm / topic) | channel (`dm_<userA>_<userB>` or `topic/<dm channel>/<slug>`), isTopic, topicTitle, memberPairKey, peerUserId, peerUsername, lastMessagePreview, lastMessageAt, lastMessageType (text, file, mixed), recordMessages, unreadCount, starred; UI adds initials, isOnline, draftPreview, hasAttachment, isSelected |
| ChatUser (directory) | id, username, email, role |
| ChatMessage | id, text, messageType (text \| file \| mixed), attachments[], senderUsername, ts / createdAt, isOutgoing |
| ChatAttachment | id, fileName, mimeType, fileSize |
| UserStatus | userId, online, status, presenceSource, connectionsCount, raiseHand, state |
| Chat token | `{token}` from `/chat/auth/login`; real-time token `{url, token, expiresIn}` |
| Browser-stored | panel position, panel view (minimized/expanded), drafts per channel, starred channels, unread state |

### Legacy messaging entities *(from code)*

Conversation {id, isGroup, groupName, groupAvatar, participants[{userId, firstName, lastName, isOnline, lastSeen}],
lastMessage, lastMessageAt, unreadCount}; Message {id, conversationId, senderId, content, contentType (TEXT, IMAGE,
VIDEO, AUDIO, FILE, LOCATION, CONTACT, SYSTEM), attachments[], readBy[], isDeleted, createdAt}; pages use
`{data, meta{hasMore, nextCursor}}`.

### Navigation item (config)

`{label, icon, route, hasChildren, allowedPermissions[], strict?, children[]}` — see the navigation map. Version check:
`{backendVersion, shouldRefresh}`; build info `{buildTime, version}`.

## Reusable elements

Kit elements used by this group, then the NEW generic elements it needs. Every NEW element must restyle with the
app's tokens (incl. the admin-set header/action colours), support light/dark, phones, keyboard and screen readers.

| Element | Kit / NEW | Purpose here | Key props | Variants | States | A11y | Reused elsewhere |
|---|---|---|---|---|---|---|---|
| `siteHeader` | kit | top bar: brand, permission links, actions, account menu, bell | links with roles/permissions, actions, account, bell, drawer | bar, rail (NEW variant), hidden+peek | active link, badges, sticky | banner + labelled nav, aria-current | every app surface |
| **navRail** | NEW | collapsible side navigation (72 ↔ 256 px), pin, fly-out groups, footer slots (tenant, notifications, account) | items tree with permission expressions, groups, footer slots, pinned, expandOn (hover/click) | collapsed, expanded, pinned, hidden-with-peek | active item, group active by prefix/alias | `nav` landmark, aria-expanded on groups, keyboard expand, tooltips when collapsed | any console app (FOUNDRY, ATLAS ops) |
| **megaMenu** | NEW | "More" grouped sheet (Clinical / Administration) | groups[{heading, items[{icon,label,to,perm}]}], columns, openOn | dropdown, fly-out (from rail), drawer section (phone) | active row, empty groups hidden | menu/menuitem roles, Esc, arrow keys, typeahead | admin consoles, marketplaces' category menus |
| **menu** | NEW | dropdowns, account menu, row actions, context menus | items (icon, label, shortcut, disabled, hidden, heading, divider, children), trigger (button/split/custom/pointer) | dropdown, context (at pointer), fly-out, inline accordion | open/close timing, active item, flip at edges | full keyboard (↑↓ Enter Esc, shortcuts), focus return | every table's row actions, every toolbar |
| **contextSwitcher** | NEW | clinic (tenant) switcher with mark, name, time-zone line, "All" scope rules | options, value, allowAll + routes where allowed, meta formatter, search | button+menu, full page picker (first login), drawer row | loading, none, unknown | combobox semantics, announces change | multi-location businesses (FOUNDRY sites, EMBER venues) |
| **iconBadgeButton / channelTrigger** | NEW | fax counter, Labs/Imaging/Records shortcuts, bell | icon, label (tooltip + aria), count, tier (muted/new/warning/critical), pulse, max ("99+") | plain, active (panel open) | hidden at 0, pulsing critical (respects reduced motion) | aria-label with count, live region on change | any app with counters (orders, tickets) |
| **notificationCenter** | NEW | inbox panel: categories, counts, severity, per-item actions, bulk clear, focused channel, live push | categories config (key, label, icon, colour, merge map), item templates per type, actions (open, review, clear), focus channel, maxItems + paging | anchored popover, side sheet, full-screen phone sheet, full page | loading, empty, error+retry, clearing, unread/critical rows | dialog/region with heading, list semantics, confirm before bulk clear | every app with alerts (ShopCart orders, HAVEN hosts) |
| `avatar` | kit | user initials (nav, menus, chat rows with presence dot) | name, image, size, status badge | initials, photo | online/offline | alt / aria | everywhere |
| `dialog` | kit | disclaimer, preferences, result dialogs, document viewer, reset success, confirm | size, tone, actions, disableClose | modal, side sheet (retry chain), full screen (viewer), alert | busy, error | focus trap, return focus, Esc (when allowed) | everywhere |
| **confirmDialog** (dialog preset) | NEW preset | destructive/important confirmations with content items and a third action | title, tone, icon, message \| items[{icon, heading, description, warning}], footerNote, confirm/cancel/third labels, result mode | boolean, choice | disabled third, busy | alertdialog, initial focus on the safe action | every delete/sign/finalize |
| **toast** | NEW | transient feedback | message, tone, action, duration, position | success, info, warning, error | stacked, pausing on hover | `aria-live` polite/assertive by tone | every app |
| **banner** | NEW | session-ended notice, new-version banner, auditor read-only notice | tone, text, action link, dismissible, sticky | inline (in a card), page-top | dismissed (remember) | role=status/alert | announcements in all apps |
| **sessionTimeout** | NEW | expiry countdown bubble + critical dialog, extend / sign out | expiresAt, warnAt (120 s), criticalAt (20 s), onExtend, onSignOut, draggable | bubble, dialog | warning, critical | alertdialog, live announcements at thresholds, reduced motion | any authenticated app |
| `countdown` | kit | ring + digits in the session warning; OTP resend cooldown | to (time), tone thresholds, format m:ss | ring, inline text | near-deadline tone | live region | holds, offers |
| **authLayout** | NEW | sign-in family frame (brand panel + form card; phone: form first) | brand slot, form slot, notices, footer note | split, centred card | busy | one H1, landmarks | every app's auth pages |
| **otpInput** | NEW | 6-digit code entry (single field or 6 boxes), paste, autofill, auto-submit, resend cooldown | length, mode (single/segmented), onComplete, resendAfter, errorCodes→messages | single, segmented | error, verifying, cooldown | one-time-code autocomplete, grouped label, announce errors | 2FA, phone verification, check-in codes |
| **passwordField** | NEW | new/confirm password with rules checklist and reveal | rules (length, lower, upper, digit, special set), confirmOf, strength meter | new, current, confirm | rule met/unmet live | rules linked by aria-describedby | sign-up, reset, change password |
| `field` / `choice` / `range` | kit | login fields; preference pills with an inherit option; ratio stops | `choice` + **NEW option "Default (value)"** | pills, segmented | default/inherited marker | listbox/option, slider keys | settings pages everywhere |
| **splitLayoutPicker** | NEW | drag dividers on a 2×2 panel preview, clamped 35–65 %, reset to default | rows/cols, min/max, value, defaultValue | 2×2, 1×2 | dragging, default | separators with aria-valuenow, keyboard nudge | dashboards/layout editors |
| **swatchPicker** | NEW | brand colour presets + custom + derived "match" option with contrast-safe foreground | presets[{label,hex}], allowCustom, derive(), value | header, action colour | selected, custom | listbox of swatches with names | theming in every app's admin |
| **chatDock** | NEW | floating messenger window: minimized bar ↔ window, drag, unread total, connection state, Esc handling | position (persisted), view state, unread, connection, children | minimized, expanded, full-screen (phone), page mode | offline/reconnecting/degraded | dialog-like region, labelled controls | support chat in any app |
| **threadList** | NEW | conversation list with search, filter chips (All/Unread/Starred/Topics), sections, unread/star/attachment/draft indicators, relative times | threads, filters, sections, onSelect, compose | compact, comfortable | empty per filter | listbox, unread counts in labels | inbox-style apps (HAVEN messages) |
| `thread` | kit | the chat room log + composer | entity mapping, mine, live, placeholder | bubbles | loading older, failed/retry | log role, Enter/Shift+Enter | support, orders |
| **attachmentTray** | NEW | composer file chips with type/size/count limits and upload progress | maxFiles (5), maxSize (50 MB), accept list, onRemove, progress | chips, thumbnails | invalid file messages | announces errors | any upload in a form |
| **dictationButton** | NEW | speech-to-text with connecting/listening/reconnecting states, cancel/stop/stop-and-send, network notices | language, onPartial, onFinal, errors map | mic, inline status | denied, offline, quota | aria-pressed, live status | notes, search, chat |
| **documentViewer** | NEW | PDF/image viewer with title, category, uploaded time, download | src (authenticated blob), type, meta | dialog, full page | loading, cannot preview | keyboard close, alt text | documents everywhere |
| `dataTable` + `filters` + `pagination` + `status` | kit | notification deliveries | columns, filterable enums, sort, page sizes | lined | empty "No … found", loading | — | every admin list |
| **timeline** | NEW | delivery retry chain (attempts with nested device outcomes) | items[{title, status, facts[], children[]}] | vertical | failed highlight | ordered list semantics | audit trails, order history |
| `card` + `emptyState` | kit | clinic cards; empty/error states (no clinics, no notifications, no chats) | — | compact, dashed | — | — | everywhere |
| **routeProgress** | NEW | thin top progress bar during navigation instead of a full-screen flash | delay before show, min duration | top bar | — | aria-busy on main | every app |
| **appVersionInfo** | NEW (small) | version line, "Needs refresh" flag, reload actions | version, stale, actions | menu footer, settings row | stale | — | every deployed app |

## Open questions

1. **Vertical rail on phones** — not checked live (only SA uses it); from code the rail is fixed 72 px wide at every
   width, so it likely eats 18 % of a 390 px screen.
2. **Session extension** — no refresh-token or "keep me signed in" call exists in the front end; is the 28-hour token
   lifetime intentional, and should the new product add idle timeout + silent refresh?
3. **Version banner** and **"Update Required"** were not reproduced live (need a server-side version push / a broken
   chunk); described from code.
4. **Chat room internals** (bubbles, composer, rename, star) were not opened, to avoid read-receipt and subscription
   writes; described from code. The dock always showed "Connection issue/Reconnecting…" under the guard.
5. **Notification click targets** (result drawer, encounter dialog, visit note, settings tab) were not clicked (each
   click marks the notification read); described from code.
6. **`/dashboard/video-calls`** and **`/auth/oidc-start`** were deliberately not opened (they start a call / leave
   the site).
7. **Notification deliveries V2** list was empty in this environment; the drawer and row menu are from code. Whether
   non-SA users get data from `/notification-v2/deliveries` when opening the URL was not tested.
8. **Legacy `/dashboard/messages`**: the "No users found" result suggests `GET /apis/v1/users` is broken or restricted;
   is this module still meant to exist?
9. **Profile page** and **change password**: the menu links to a page that does not exist and the change-password API
   has no UI — product intent unknown.
10. **2FA policy**: every staff password login requests a second factor (`requireStaffMfa: true`), but the role
    quick-login buttons and the identity-provider path skip the visible code step — confirm the policy for the new
    product.
11. **Multi-account credentials** ("data-integrity issue", "Multiple accounts found"): the staff app has no account
    picker; the patient portal has one. Should staff get one?
12. **Clinic switching side effects**: pages are expected to react to the switch; whether any page keeps stale data
    from the previous clinic was not checked.
13. **Auditor / NOTE_CLOSER / BILLING_ADMIN / HUB_ADMIN** roles were not available as sessions; their navigation is
    derived from code only.

## Findings to pass on (security / suspicious)

- The front-end bundle of this environment contains **test-account credentials for all four demo roles** (used by the
  role quick-login tiles) and a third-party avatar-service API key; the tiles are shown because the build is
  non-production. The new product must never ship credentials or secrets to the client.
- The guard's third-party block list does **not** cover the video SDK host used by `/dashboard/video-calls` (that page
  auto-joins a hard-coded room on load) — the page was therefore avoided entirely.
- In code, opening the account menu fires `POST /version/broadcast` (asks the server to re-broadcast its version; it
  never appeared in the guard log, so it may not reach the network in headless runs), and leaving a page with the dock
  (e.g. opening clinic selection) fires `POST /chat/auth/logout` — aborted by the guard (no data change). No other
  write was attempted by these runs (guard log: only socket.io polling POSTs, chat subscribe/state writes and that one
  chat logout).
