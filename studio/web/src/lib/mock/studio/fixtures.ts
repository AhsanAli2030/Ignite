/**
 * Realistic fixtures for the STUDIO prototype: six projects at every stage of the journey.
 * Tidemark is the real generated app in specs/tidemark (its spec is read from disk, its preview is :4700).
 */
import { briefSchema, type Brief, type BriefField } from 'studio-shared';
import { firstQuestion } from './interview-script';
import type { Line } from './previews';

type FieldInput = [key: string, label: string, type: BriefField['type'], required?: boolean, extra?: Partial<BriefField>];
const fields = (...xs: FieldInput[]): BriefField[] =>
  xs.map(([key, label, type, required = false, extra = {}]) => ({ key, label, type, required, ...extra }));
const rel = (to: string, many = false) => ({ relation: { to, many } });
const opts = (...options: string[]) => ({ options });

export const BRIEFS: Record<string, Brief> = {
  tidemark: briefSchema.parse({
    app: { name: 'Tidemark', slug: 'tidemark', oneLiner: 'Work, time and attendance for product teams, in one calm place.', audience: 'A 20–60 person product team and its engineering managers', locale: 'en-GB', currency: 'USD', timezone: 'Asia/Karachi' },
    roles: [
      { key: 'admin', label: 'Admin', description: 'Engineering or operations manager: plans, runs sprints, sees all attendance and pay', staff: true, landsOn: 'home' },
      { key: 'employee', label: 'Employee', description: 'Engineer, designer, QA or product: works items, records the day, logs time', staff: true, landsOn: 'home' },
    ],
    records: [
      { key: 'workItem', label: 'Work item', description: 'Epic → Feature → Story → Task / Bug, numbered TM-1001…', ownedBy: 'employee', fields: fields(['title', 'Title', 'text', true], ['kind', 'Kind', 'enum', true, opts('Epic', 'Feature', 'Story', 'Task', 'Bug')], ['parent', 'Parent', 'relation', false, rel('workItem')], ['assignee', 'Assignee', 'relation', false, rel('employee')], ['estimate', 'Estimate (minutes)', 'number'], ['status', 'State', 'enum', true, opts('New', 'Active', 'Blocked', 'Ready for QA', 'Done', 'Released')], ['due', 'Due', 'date']) },
      { key: 'sprint', label: 'Sprint', description: 'A dated block of work within a project', fields: fields(['name', 'Name', 'text', true], ['project', 'Project', 'relation', true, rel('project')], ['startsAt', 'Starts', 'date', true], ['endsAt', 'Ends', 'date', true], ['goal', 'Goal', 'longText']) },
      { key: 'project', label: 'Project', description: 'A product or client stream with its own team', fields: fields(['name', 'Name', 'text', true], ['key', 'Key', 'text', true], ['lead', 'Lead', 'relation', false, rel('employee')]) },
      { key: 'employee', label: 'Employee', description: 'A person on the team and their running totals', fields: fields(['name', 'Name', 'text', true], ['email', 'Email', 'email', true], ['committedMinutes', 'Committed minutes a day', 'number', true], ['confirmed', 'Confirmed', 'boolean']) },
      { key: 'attendanceDay', label: 'Attendance day', description: 'One row per person per day: office, home and break minutes, or leave', ownedBy: 'employee', fields: fields(['date', 'Date', 'date', true], ['employee', 'Employee', 'relation', true, rel('employee')], ['officeMinutes', 'Office minutes', 'number'], ['homeMinutes', 'Home minutes', 'number'], ['kind', 'Kind', 'enum', true, opts('Workday', 'Full leave', 'Half leave', 'Holiday')]) },
      { key: 'timeEntry', label: 'Time entry', description: 'Minutes logged against an item, never more than attended', ownedBy: 'employee', fields: fields(['date', 'Date', 'date', true], ['item', 'Item', 'relation', true, rel('workItem')], ['minutes', 'Minutes', 'number', true], ['note', 'Note', 'text']) },
    ],
    lifecycles: [
      { record: 'workItem', states: [{ key: 'NEW', label: 'New' }, { key: 'ACTIVE', label: 'Active' }, { key: 'BLOCKED', label: 'Blocked' }, { key: 'READY_FOR_QA', label: 'Ready for QA' }, { key: 'DONE', label: 'Done' }, { key: 'RELEASED', label: 'Released', final: true }],
        moves: [{ key: 'start', label: 'Start', from: ['NEW'], to: 'ACTIVE', roles: ['admin', 'employee'] }, { key: 'block', label: 'Block', from: ['NEW', 'ACTIVE'], to: 'BLOCKED', roles: ['admin', 'employee'], needsNote: true }, { key: 'unblock', label: 'Unblock', from: ['BLOCKED'], to: 'ACTIVE', roles: ['admin', 'employee'] }, { key: 'sendToQa', label: 'Ready for QA', from: ['ACTIVE'], to: 'READY_FOR_QA', roles: ['admin', 'employee'] }, { key: 'complete', label: 'Done', from: ['ACTIVE', 'READY_FOR_QA'], to: 'DONE', roles: ['admin', 'employee'], guard: 'Every mandatory checklist item is ticked' }, { key: 'release', label: 'Release', from: ['DONE'], to: 'RELEASED', roles: ['admin'] }] },
    ],
    rules: [
      { text: 'Logged minutes for a day never exceed attended minutes', kind: 'validation' },
      { text: 'A parent is exactly one level up in the kind ladder, in the same project', kind: 'validation' },
      { text: 'Pay data (payouts, adjustments) and the team ledger are admin-only', kind: 'permission' },
      { text: 'Balance = worked − required + adjustments − paid, kept as running totals', kind: 'computation' },
      { text: 'Sprints start and close on their dates', kind: 'automation' },
    ],
    screens: [
      { key: 'home', title: 'Home', roles: ['admin', 'employee'], purpose: 'My day: what to record, what to work on, what is blocked', kind: 'dashboard' },
      { key: 'workItemBoard', title: 'Board', roles: ['admin', 'employee'], purpose: 'Items by lifecycle state', kind: 'board' },
      { key: 'workItemList', title: 'Work items', roles: ['admin', 'employee'], purpose: 'Search and filter the whole tree', kind: 'list' },
      { key: 'sprintList', title: 'Sprints', roles: ['admin', 'employee'], purpose: 'Plan and run sprints', kind: 'list' },
      { key: 'attendanceDayList', title: 'Attendance', roles: ['admin', 'employee'], purpose: 'Days recorded, own rows for employees', kind: 'list' },
      { key: 'timeEntryForm', title: 'Time', roles: ['employee'], purpose: 'Log time against items', kind: 'form' },
      { key: 'employeeList', title: 'Employees', roles: ['admin'], purpose: 'People, confirmation, lock', kind: 'list' },
      { key: 'projectList', title: 'Projects', roles: ['admin'], purpose: 'Projects and teams', kind: 'list' },
    ],
    notifications: [{ when: 'An item is blocked or done', to: "The parent item's owner" }, { when: 'A comment is posted', to: 'The assignee' }, { when: 'An account is locked or unlocked', to: 'That person' }],
    reports: [{ title: 'Workload', measures: 'Remaining minutes per person against capacity', roles: ['admin'] }, { title: 'Ledger', measures: 'Balance per person', roles: ['admin'] }],
    design: { direction: 'Calm pro workspace: off-white canvas, dark sidebar, one indigo accent, dense tables', palette: { canvas: '#FAFAF9', ink: '#18181B', accent: '#4F46E5' }, typeface: { heading: 'Geist', body: 'Inter' }, density: 'compact', corners: 'rounded', darkMode: true },
    demo: { personas: [{ name: 'Maya', role: 'employee', story: 'Engineer: starts tasks, logs time at the end of the day' }, { name: 'Omar', role: 'employee', story: 'QA: passes or reopens cards with a note' }, { name: 'Hana', role: 'admin', story: 'Runs the pipeline and watches workload' }], volume: 'medium' },
    openQuestions: [{ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'rec:attendanceDay' }],
  }),

  /**
   * Harbour Clinics, as the approved screens draw it (studio/design/screens: flowmap.js, plan-spec.js, interview-v2-screen.js). Its skeleton compiles
   * (`skeleton: 1`): the Brief view draws what it keeps with the data model's details, as Approve will build it. Fieldnote has none: its own fields are drawn.
   * Its parts (`modules`), as the plan-mode interviewer names them (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C1): Bookings
   * (the appointment's workflow lives there, with the patients), Clinics and Billing. Tidemark and Fieldnote have none: the film works theirs out.
   */
  harbour: briefSchema.parse({
    app: { name: 'Harbour Clinics', slug: 'harbour', oneLiner: 'Bookings, check-in and billing for six physiotherapy clinics.', audience: 'Front desks, physiotherapists, the operations manager and patients booking online', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    context: { persona: 'manager', industry: 'Physiotherapy', scale: 'Six clinics around Edinburgh, about 300 patients', today: 'Phone calls and a shared spreadsheet', goals: 'Fewer missed appointments, and the front desk starts every day from one page', depth: 'standard' },
    modules: [
      { key: 'bookings', label: 'Bookings', summary: 'Patients book online, the front desk checks them in and physios see who is next', roles: ['patient', 'frontDesk', 'physio'], records: ['appointment', 'patient'] },
      { key: 'clinics', label: 'Clinics', summary: 'The six clinics and their opening hours, watched by the operations manager', roles: ['manager'], records: ['clinic'] },
      { key: 'billing', label: 'Billing', summary: 'What each visit costs and how it was paid', roles: ['frontDesk', 'manager'], records: ['invoice'] },
    ],
    roles: [
      { key: 'patient', label: 'Patient', description: 'Books online, without an account', staff: false, landsOn: 'book' },
      { key: 'frontDesk', label: 'Front desk', description: 'Books, checks in and takes payment at one clinic', staff: true, landsOn: 'today' },
      { key: 'physio', label: 'Physio', description: 'Sees their patients today and writes notes', staff: true, landsOn: 'myDay' },
      { key: 'manager', label: 'Operations manager', description: 'Watches all six clinics', staff: true, landsOn: 'clinics' },
    ],
    records: [
      { key: 'patient', label: 'Patient', description: 'A person who books treatment', ownedBy: 'patient', fields: fields(['name', 'Name', 'text', true], ['email', 'Email', 'email', true], ['phone', 'Phone', 'phone', true], ['dateOfBirth', 'Date of birth', 'date'], ['gpConsent', 'GP consent', 'boolean'], ['notes', 'Notes', 'longText'], ['clinic', 'Clinic', 'relation', true, rel('clinic')]) },
      { key: 'appointment', label: 'Appointment', description: 'One visit by one patient, at one clinic, at one time', fields: fields(['patient', 'Patient', 'relation', true, rel('patient')], ['clinic', 'Clinic', 'relation', true, rel('clinic')], ['physio', 'Physio', 'text', true], ['startsAt', 'Starts', 'datetime', true], ['endsAt', 'Ends', 'datetime', true], ['kind', 'Kind', 'enum', true, opts('Assessment', 'Follow-up', 'Sports massage')], ['status', 'Status', 'enum', true, opts('Booked', 'Checked in', 'Seen', 'Cancelled', 'Missed')], ['depositPaid', 'Deposit paid', 'boolean'], ['reminderSentAt', 'Reminder sent', 'datetime'], ['notes', 'Notes', 'longText']) },
      { key: 'clinic', label: 'Clinic', description: 'One of the six sites', fields: fields(['name', 'Name', 'text', true], ['address', 'Address', 'longText', true], ['phone', 'Phone', 'phone'], ['opensAt', 'Opens', 'text'], ['closesAt', 'Closes', 'text']) },
      { key: 'invoice', label: 'Invoice', description: 'What a visit costs and how it was paid', fields: fields(['appointment', 'Appointment', 'relation', true, rel('appointment')], ['amount', 'Amount', 'money', true], ['paidBy', 'Paid by', 'enum', false, opts('Card', 'Insurer', 'Package')], ['status', 'Status', 'enum', true, opts('Open', 'Paid', 'Written off')], ['issuedOn', 'Issued', 'date', true], ['paidOn', 'Paid on', 'date']) },
    ],
    lifecycles: [
      { record: 'appointment', states: [{ key: 'BOOKED', label: 'Booked' }, { key: 'CHECKED_IN', label: 'Checked in' }, { key: 'SEEN', label: 'Seen', final: true }, { key: 'CANCELLED', label: 'Cancelled', final: true }, { key: 'MISSED', label: 'Missed', final: true }],
        moves: [{ key: 'checkIn', label: 'Check in', from: ['BOOKED'], to: 'CHECKED_IN', roles: ['frontDesk'] }, { key: 'complete', label: 'Finish', from: ['CHECKED_IN'], to: 'SEEN', roles: ['physio'] }, { key: 'cancel', label: 'Cancel', from: ['BOOKED'], to: 'CANCELLED', roles: ['frontDesk', 'patient'], guard: 'Cancel at least 24 hours before' }, { key: 'markMissed', label: 'Mark missed', from: ['BOOKED'], to: 'MISSED', roles: ['frontDesk'] }] },
    ],
    rules: [
      { text: 'A physio is never booked twice at once', kind: 'validation' },
      { text: 'Patients can move or cancel up to 24 hours before', kind: 'permission' },
      { text: 'A missed appointment texts the patient open times that week', kind: 'automation' },
      { text: 'Patients get a text when an appointment is booked, moved or cancelled', kind: 'automation' },
    ],
    screens: [
      { key: 'today', title: 'Today', roles: ['frontDesk', 'manager'], purpose: 'The day’s appointments, by clinic: who is next, who is waiting, who is still to pay', kind: 'dashboard' },
      { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order, and the notes still to write', kind: 'list' },
      { key: 'appointments', title: 'Appointments', roles: ['frontDesk', 'physio', 'manager'], purpose: 'The week by physio and day, at one clinic or all six', kind: 'calendar' },
      { key: 'patients', title: 'Patients', roles: ['frontDesk', 'manager'], purpose: 'Find and add patients; one patient’s visits and invoices', kind: 'list' },
      { key: 'clinics', title: 'Clinics', roles: ['manager'], purpose: 'All six clinics this week, and their opening hours', kind: 'dashboard' },
      { key: 'invoices', title: 'Invoices', roles: ['frontDesk', 'manager'], purpose: 'What each visit cost and how it was paid, open ones first', kind: 'list' },
      { key: 'book', title: 'Book online', roles: ['patient'], purpose: 'Pick a clinic, a free time and leave your details', kind: 'public' },
      { key: 'signIn', title: 'Sign in', roles: ['frontDesk', 'physio', 'manager'], purpose: 'Staff sign in with email and password, then land on their first page', kind: 'form' },
    ],
    notifications: [{ when: 'An appointment is booked, moved or cancelled', to: 'The patient, by text' }, { when: 'An appointment is missed', to: 'The patient, with open times that week' }],
    reports: [{ title: 'Clinic utilisation', measures: 'Booked minutes over open minutes, by clinic and week', roles: ['manager'] }, { title: 'Missed appointments', measures: 'Missed over booked, by clinic', roles: ['manager'] }],
    design: { direction: 'Clinical but warm: white space, a soft teal accent and large touch targets for the front desk', palette: { canvas: '#F6F8F7', ink: '#14211F', accent: '#1F7A6D' }, typeface: { heading: 'Fraunces', body: 'Inter' }, density: 'comfortable', corners: 'rounded', darkMode: false, fromPerson: true },
    demo: { personas: [{ name: 'Priya Shah', role: 'frontDesk', story: 'Runs the Harbour Quay desk on a Tuesday morning' }, { name: 'Emma Hale', role: 'physio', story: 'Sports physio with a full diary' }, { name: 'Ana Costa', role: 'manager', story: 'Watches utilisation and missed appointments across the six clinics' }, { name: 'Amina Yusuf', role: 'patient', story: 'Books a first assessment online and pays the deposit' }], volume: 'medium' },
    openQuestions: [],
    skeleton: 1,
  }),

  fieldnote: briefSchema.parse({
    app: { name: 'Fieldnote', slug: 'fieldnote', oneLiner: 'Site inspections for a construction firm, from a phone on site.', audience: 'Site inspectors and project managers', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    roles: [
      { key: 'inspector', label: 'Inspector', description: 'Walks the site with a phone, records findings with photos', staff: true },
      { key: 'projectManager', label: 'Project manager', description: 'Assigns inspections and closes findings', staff: true },
    ],
    records: [
      { key: 'site', label: 'Site', description: 'A construction site', fields: fields(['name', 'Name', 'text', true], ['address', 'Address', 'longText', true], ['manager', 'Project manager', 'relation', false, rel('site')]) },
      { key: 'inspection', label: 'Inspection', description: 'A visit to a site against a checklist', fields: fields(['site', 'Site', 'relation', true, rel('site')], ['inspector', 'Inspector', 'text', true], ['dueOn', 'Due', 'date', true], ['status', 'Status', 'enum', true, opts('Scheduled', 'In progress', 'Submitted', 'Closed')]) },
      { key: 'finding', label: 'Finding', description: 'Something wrong, with a photo and severity', fields: fields(['inspection', 'Inspection', 'relation', true, rel('inspection')], ['severity', 'Severity', 'enum', true, opts('Low', 'Medium', 'High', 'Stop work')]) },
    ],
    lifecycles: [],
    rules: [{ text: 'A "Stop work" finding notifies the project manager at once', kind: 'automation' }],
    screens: [],
    notifications: [],
    reports: [],
    design: { direction: '', palette: { canvas: '', ink: '', accent: '' }, typeface: { heading: '', body: '' }, density: 'comfortable', corners: 'rounded', darkMode: true },
    demo: { personas: [], volume: 'medium' },
    openQuestions: [],
  }),

  'copperleaf-lettings': briefSchema.parse({
    app: { name: 'Copperleaf Lettings', slug: 'copperleaf-lettings', oneLiner: 'Tenancies, rent and repairs for a 400-home letting agency.', audience: 'Lettings negotiators, property managers, landlords and tenants', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    roles: [
      { key: 'manager', label: 'Property manager', description: 'Runs tenancies and repairs for a portfolio', staff: true, landsOn: 'portfolio' },
      { key: 'landlord', label: 'Landlord', description: 'Owns homes, approves repairs over £250, reads statements', staff: false, landsOn: 'myHomes' },
      { key: 'tenant', label: 'Tenant', description: 'Pays rent, reports repairs', staff: false, landsOn: 'myTenancy' },
    ],
    records: [
      { key: 'property', label: 'Property', description: 'A home on the books', fields: fields(['address', 'Address', 'longText', true], ['landlord', 'Landlord', 'relation', true, rel('landlord')], ['bedrooms', 'Bedrooms', 'number', true], ['rent', 'Monthly rent', 'money', true]) },
      { key: 'tenancy', label: 'Tenancy', description: 'An agreement between tenants and a landlord', fields: fields(['property', 'Property', 'relation', true, rel('property')], ['startsOn', 'Starts', 'date', true], ['endsOn', 'Ends', 'date'], ['deposit', 'Deposit', 'money', true], ['status', 'Status', 'enum', true, opts('Draft', 'Active', 'Notice given', 'Ended')]) },
      { key: 'repair', label: 'Repair', description: 'A reported fault and its fix', fields: fields(['property', 'Property', 'relation', true, rel('property')], ['summary', 'Summary', 'text', true], ['photos', 'Photos', 'image'], ['quote', 'Quote', 'money'], ['status', 'Status', 'enum', true, opts('Reported', 'Quoted', 'Approved', 'Fixed', 'Closed')]) },
      { key: 'landlord', label: 'Landlord', description: 'An owner and their payout details', fields: fields(['name', 'Name', 'text', true], ['email', 'Email', 'email', true], ['approvalLimit', 'Approve repairs over', 'money', true]) },
    ],
    lifecycles: [
      { record: 'tenancy', states: [{ key: 'DRAFT', label: 'Draft' }, { key: 'ACTIVE', label: 'Active' }, { key: 'NOTICE', label: 'Notice given' }, { key: 'ENDED', label: 'Ended', final: true }], moves: [{ key: 'start', label: 'Start', from: ['DRAFT'], to: 'ACTIVE', roles: ['manager'] }, { key: 'giveNotice', label: 'Give notice', from: ['ACTIVE'], to: 'NOTICE', roles: ['manager', 'tenant'], needsNote: true }, { key: 'end', label: 'End', from: ['NOTICE'], to: 'ENDED', roles: ['manager'] }] },
      { record: 'repair', states: [{ key: 'REPORTED', label: 'Reported' }, { key: 'QUOTED', label: 'Quoted' }, { key: 'APPROVED', label: 'Approved' }, { key: 'FIXED', label: 'Fixed' }, { key: 'CLOSED', label: 'Closed', final: true }], moves: [{ key: 'quote', label: 'Add quote', from: ['REPORTED'], to: 'QUOTED', roles: ['manager'] }, { key: 'approve', label: 'Approve', from: ['QUOTED'], to: 'APPROVED', roles: ['landlord', 'manager'], guard: 'Landlord approves quotes over their limit' }, { key: 'fix', label: 'Mark fixed', from: ['APPROVED'], to: 'FIXED', roles: ['manager'] }, { key: 'close', label: 'Close', from: ['FIXED'], to: 'CLOSED', roles: ['tenant', 'manager'] }] },
    ],
    rules: [{ text: 'Repairs over the landlord’s limit need the landlord’s approval', kind: 'permission' }, { text: 'A property has at most one active tenancy', kind: 'validation' }, { text: 'Rent is due on the tenancy start day each month', kind: 'computation' }],
    screens: [
      { key: 'portfolio', title: 'Portfolio', roles: ['manager'], purpose: 'Homes, arrears and open repairs', kind: 'dashboard' },
      { key: 'propertyList', title: 'Properties', roles: ['manager'], purpose: 'All homes', kind: 'list' },
      { key: 'tenancyList', title: 'Tenancies', roles: ['manager'], purpose: 'Active and ending tenancies', kind: 'list' },
      { key: 'repairBoard', title: 'Repairs', roles: ['manager', 'landlord'], purpose: 'Repairs by status', kind: 'board' },
      { key: 'landlordList', title: 'Landlords', roles: ['manager'], purpose: 'Owners and their limits', kind: 'list' },
      { key: 'myHomes', title: 'My homes', roles: ['landlord'], purpose: 'Statements and approvals', kind: 'dashboard' },
      { key: 'myTenancy', title: 'My tenancy', roles: ['tenant'], purpose: 'Rent and repairs', kind: 'dashboard' },
    ],
    notifications: [{ when: 'A quote is over the limit', to: 'The landlord' }, { when: 'A repair is fixed', to: 'The tenant' }],
    reports: [{ title: 'Arrears', measures: 'Rent overdue by property and age', roles: ['manager'] }],
    design: { direction: 'Quietly upmarket: cream, deep green, copper details', palette: { canvas: '#F8F5EF', ink: '#1C2420', accent: '#2E5E4E' }, typeface: { heading: 'Cormorant', body: 'Inter' }, density: 'comfortable', corners: 'sharp', darkMode: false },
    demo: { personas: [{ name: 'Rosa Bell', role: 'manager', story: 'Manages 120 homes' }, { name: 'Mr Okafor', role: 'landlord', story: 'Owns four flats' }, { name: 'Lily Chen', role: 'tenant', story: 'Reports a leaking boiler' }], volume: 'medium' },
    openQuestions: [],
  }),

  'northwind-kitchen': briefSchema.parse({
    app: { name: 'Northwind Kitchen', slug: 'northwind-kitchen', oneLiner: 'Orders from 14 cafés to one central kitchen, with prep lists and deliveries.', audience: 'Café managers, kitchen leads and drivers', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    roles: [
      { key: 'kitchen', label: 'Kitchen lead', description: 'Turns orders into prep lists', staff: true, landsOn: 'prep' },
      { key: 'cafe', label: 'Café manager', description: 'Orders for tomorrow before 2pm', staff: true, landsOn: 'orderForm' },
      { key: 'driver', label: 'Driver', description: 'Delivers and gets a signature', staff: true, landsOn: 'route' },
    ],
    records: [
      { key: 'order', label: 'Order', description: 'A café’s order for a day', fields: fields(['cafe', 'Café', 'text', true], ['forDate', 'For', 'date', true], ['status', 'Status', 'enum', true, opts('Draft', 'Placed', 'Prepped', 'Out', 'Delivered')]) },
      { key: 'prep', label: 'Prep line', description: 'How much of a product to make for a day', fields: fields(['name', 'Name', 'text', true], ['quantity', 'Quantity', 'number', true]) },
      { key: 'product', label: 'Product', description: 'Something the kitchen makes', fields: fields(['name', 'Name', 'text', true], ['unit', 'Unit', 'text', true], ['price', 'Price', 'money', true]) },
      { key: 'delivery', label: 'Delivery', description: 'A drop at a café', fields: fields(['order', 'Order', 'relation', true, rel('order')], ['driver', 'Driver', 'text', true], ['signedBy', 'Signed by', 'text']) },
    ],
    lifecycles: [{ record: 'order', states: [{ key: 'DRAFT', label: 'Draft' }, { key: 'PLACED', label: 'Placed' }, { key: 'PREPPED', label: 'Prepped' }, { key: 'OUT', label: 'Out' }, { key: 'DELIVERED', label: 'Delivered', final: true }], moves: [{ key: 'place', label: 'Place', from: ['DRAFT'], to: 'PLACED', roles: ['cafe'], guard: 'Before 2pm the day before' }, { key: 'prep', label: 'Prepped', from: ['PLACED'], to: 'PREPPED', roles: ['kitchen'] }, { key: 'dispatch', label: 'Out for delivery', from: ['PREPPED'], to: 'OUT', roles: ['driver'] }, { key: 'deliver', label: 'Delivered', from: ['OUT'], to: 'DELIVERED', roles: ['driver'] }] }],
    rules: [{ text: 'Orders lock at 2pm the day before', kind: 'validation' }, { text: 'Prep list = sum of placed order lines per product', kind: 'computation' }, { text: 'Cafés only see their own orders', kind: 'permission' }],
    screens: [{ key: 'orderForm', title: 'Order', roles: ['cafe'], purpose: 'Tomorrow’s order', kind: 'form' }, { key: 'prep', title: 'Prep list', roles: ['kitchen'], purpose: 'What to make', kind: 'list' }, { key: 'route', title: 'Route', roles: ['driver'], purpose: 'Today’s drops', kind: 'list' }, { key: 'productList', title: 'Products', roles: ['kitchen'], purpose: 'The catalogue', kind: 'list' }, { key: 'deliveryList', title: 'Deliveries', roles: ['kitchen', 'driver'], purpose: 'Signed drops', kind: 'list' }],
    notifications: [{ when: 'An order is placed late', to: 'The kitchen lead' }],
    reports: [{ title: 'Waste', measures: 'Made minus ordered, by product', roles: ['kitchen'] }],
    design: { direction: 'Utility: big type, high contrast, works in a bright kitchen', palette: { canvas: '#FFFFFF', ink: '#111111', accent: '#C2410C' }, typeface: { heading: 'Archivo', body: 'Archivo' }, density: 'comfortable', corners: 'sharp', darkMode: true },
    demo: { personas: [{ name: 'Ben Hughes', role: 'cafe', story: 'Orders for the Quayside café' }, { name: 'Marta Kowalski', role: 'kitchen', story: 'Leads the early shift' }], volume: 'small' },
    openQuestions: [],
  }),

  'brightside-tutors': briefSchema.parse({
    app: { name: 'Brightside Tutors', slug: 'brightside-tutors', oneLiner: 'Matching tutors to families and tracking lessons.', audience: 'An agency of 40 tutors', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    roles: [{ key: 'coordinator', label: 'Coordinator', description: 'Matches tutors to students', staff: true }],
    records: [{ key: 'student', label: 'Student', description: '', fields: fields(['name', 'Name', 'text', true]) }],
    design: {}, demo: {},
  }),
};

export const ACCENTS: Record<string, string> = {
  tidemark: '#4F46E5',
  harbour: '#1F7A6D',
  fieldnote: '#B4532A',
  'copperleaf-lettings': '#2E5E4E',
  'northwind-kitchen': '#C2410C',
  'brightside-tutors': '#6B655C',
};

export type { Line };

/** What the person wrote on Home for Harbour: its description, the first message of its interview in plan mode (the first line of its transcript below). */
export const HARBOUR_DESCRIPTION = 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.';

/**
 * The interview so far, per project, as one question a turn asked it (before plan mode): the last STUDIO line is the open question. Harbour's is kept for
 * `harbourMid` (the Brief view's tests of a later turn); the mock's Harbour is interviewed in plan mode (store.ts `harbourTalk`).
 */
export const TRANSCRIPTS: Record<string, Line[]> = {
  fieldnote: [
    ['PERSON', 'An app for our site inspectors. They walk a construction site with a phone and log what’s wrong, with photos.'],
    ['STUDIO', 'Who uses it, besides the inspectors on site?', 'roles', ['Inspectors and project managers', 'Inspectors, PMs and the client', 'Just inspectors']],
    ['PERSON', 'Inspectors and project managers. PMs assign the inspections and close the findings.'],
    ['STUDIO', 'What does an inspector record on a visit — is it a fixed checklist, free notes, or both?', 'records', ['A checklist per site type, plus free findings', 'Free findings only', 'A fixed checklist only']],
    ['PERSON', 'A checklist per site type, plus free findings. Each finding has a photo and a severity.'],
    ['STUDIO', 'How severe can a finding be, and does anything happen automatically at the top of that scale?', 'rules', ['Low, Medium, High, Stop work — Stop work alerts the PM', 'Low, Medium, High', 'A 1–5 score']],
    ['PERSON', 'Low, Medium, High and Stop work. Stop work should alert the PM straight away.'],
    ['STUDIO', 'Walk me through an inspection from start to finish. What states does it pass through, and who moves it along?', 'lifecycles', ['Scheduled → In progress → Submitted → Closed', 'Scheduled → Done', 'Let Studio propose one']],
  ],
  /** interview-v2-screen.js: FIRST, the six answers PAST holds, then the three questions its #ready state answers. */
  harbour: [
    ['PERSON', 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.'],
    ['STUDIO', 'What does it need to keep track of?', 'records', ['Patients, appointments, clinics and invoices', 'Patients and appointments only', 'Decide for me']],
    ['PERSON', 'Patients, appointments, clinics and invoices'],
    ['STUDIO', 'How does an appointment go from booked to done?', 'lifecycles', ['Booked, checked in, seen. Or cancelled or missed', 'Booked, then seen', 'Let Studio propose one']],
    ['PERSON', 'Booked, checked in, seen. Or cancelled or missed'],
    ['STUDIO', 'What must never happen?', 'rules', ['A physio booked twice at once', 'A patient seen without paying', 'Decide for me']],
    ['PERSON', 'A physio booked twice at once'],
    ['STUDIO', 'Can patients change their own bookings?', 'rules', ['Up to 24 hours before', 'Never, they call the clinic', 'Any time']],
    ['PERSON', 'Up to 24 hours before'],
    ['STUDIO', 'What should the front desk see first?', 'screens', ['Today’s appointments, by clinic', 'The week at one clinic', 'Decide for me']],
    ['PERSON', 'Today’s appointments, by clinic'],
    ['STUDIO', 'What should Harbour Clinics feel like?', 'design', ['Clinical but warm', 'Bright and friendly', 'Premium and quiet']],
    ['PERSON', 'Clinical but warm'],
    ['STUDIO', 'When a patient misses an appointment, what should happen?', 'rules', ['Charge a £20 fee', 'Ask them to rebook', 'Flag them after two', 'Decide for me'], { label: 'If they miss it?', about: 'page:today' }],
    ['PERSON', 'Ask them to rebook'],
    ['STUDIO', 'What should a physio see first each morning?', 'screens', ['Today’s patients, in order', 'Their week', 'Notes still to write', 'Decide for me'], { label: 'Their first screen?', about: 'role:physio' }],
    ['PERSON', 'Today’s patients, in order'],
    ['STUDIO', 'Who should hear when an appointment changes?', 'notifications', ['The patient, by text', 'The patient, by email', 'The patient and the physio', 'Decide for me'], { label: 'Who hears about changes?', about: 'rec:appointment' }],
    ['PERSON', 'The patient, by text'],
    ['STUDIO', 'That covers everything I need. Review the brief and approve it when you’re ready to build.', 'purpose', []],
  ],
  tidemark: [
    ['PERSON', 'Rebuild our internal work, time and attendance tool with a completely new design.'],
    ['STUDIO', 'The brief was imported from the reference app’s exploration. Anything to change before building?', 'purpose', ['Build as is', 'Review the design first']],
    ['PERSON', 'Build as is.'],
  ],
  'copperleaf-lettings': [
    ['PERSON', 'Tenancies, rent and repairs for our lettings agency — about 400 homes.'],
    ['STUDIO', 'The brief covers everything I need. Review it and approve when you’re ready.', 'purpose', []],
  ],
  'northwind-kitchen': [
    ['PERSON', 'Cafés order from our central kitchen; the kitchen preps and drivers deliver.'],
    ['STUDIO', 'Ready to build.', 'purpose', []],
  ],
  'brightside-tutors': [
    ['PERSON', 'Matching tutors to families.'],
    ['STUDIO', 'Who matches tutors to families today, and how do families find you?', 'roles', ['A coordinator, by referral', 'Families search online']],
  ],
};

/**
 * Harbour Clinics as interview-v2 leaves it after its sixth answer: what the first six answers decided (the brief without what the last three add: the
 * rebook rule, My day, the texts), two questions the brief holds open (dashed notes on the map), and the seventh question asked, "When a patient misses an
 * appointment, what should happen?", a choice with what each answer would do to the brief; it is the first of six questions, one of each kind of control (interview-script.ts).
 * The one-question-a-turn interview, kept for the Brief view's tests of a later turn (lib/studio/brief/stage.test.ts): the mock's own Harbour is interviewed in plan
 * mode (store.ts `setScenario`).
 */
export function harbourMid(): { brief: Brief; transcript: Line[] } {
  const brief = structuredClone(BRIEFS.harbour);
  brief.rules = brief.rules.filter((r) => !/missed appointment|get a text/.test(r.text));
  brief.notifications = [];
  brief.screens = brief.screens.filter((x) => x.key !== 'myDay');
  // the artifact's two other pending pieces (`ASKS`): who hears about changes (by Appointments, where bookings move), and the physio's first screen. The physio has
  // no screen of their own yet (My day is what that question settles), so it hangs in the physio's lane by Patients, as the artifact draws it
  brief.openQuestions = [
    { text: 'Who should hear when an appointment is moved or cancelled, and how?', label: 'Who hears about changes?', about: 'page:appointments' },
    { text: 'What should a physio see first each morning?', label: 'Their first screen?', about: 'page:patients' },
  ];
  // interview-v2 says what it did with the sixth answer, then asks the seventh question: the first of interview-v3's six (interview-script.ts), with what each answer would do
  const recap: Line = ['STUDIO', 'I set the look to clinical but warm.'];
  const transcript = [...TRANSCRIPTS.harbour.slice(0, 13), recap, firstQuestion(brief)];
  return { brief, transcript };
}
