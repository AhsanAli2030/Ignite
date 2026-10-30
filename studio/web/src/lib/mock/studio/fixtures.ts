/**
 * Realistic fixtures for the STUDIO prototype: six projects at every stage of the journey.
 * Tidemark is the real generated app in specs/tidemark (its spec is read from disk, its preview is :4700).
 */
import { briefSchema, type Brief, type BriefField } from 'studio-shared';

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
    openQuestions: ['Should a recorded leave day count as covered for the lock rule?'],
  }),

  'harbour-clinics': briefSchema.parse({
    app: { name: 'Harbour Clinics', slug: 'harbour-clinics', oneLiner: 'Bookings, check-in and billing for a group of six physiotherapy clinics.', audience: 'Front desks, physiotherapists and the group operations manager', locale: 'en-GB', currency: 'GBP', timezone: 'Europe/London' },
    roles: [
      { key: 'manager', label: 'Operations manager', description: 'Sets up clinics, rotas and prices; sees every clinic', staff: true, landsOn: 'overview' },
      { key: 'frontDesk', label: 'Front desk', description: 'Books, checks in and takes payment at one clinic', staff: true, landsOn: 'today' },
      { key: 'physio', label: 'Physiotherapist', description: 'Sees their diary, writes treatment notes', staff: true, landsOn: 'myDiary' },
      { key: 'patient', label: 'Patient', description: 'Books online, pays deposits, sees their visits', staff: false, landsOn: 'bookOnline' },
    ],
    records: [
      { key: 'clinic', label: 'Clinic', description: 'One of the six sites', fields: fields(['name', 'Name', 'text', true], ['address', 'Address', 'longText', true], ['phone', 'Phone', 'phone'], ['opensAt', 'Opens', 'text'], ['closesAt', 'Closes', 'text']) },
      { key: 'patient', label: 'Patient', description: 'A person who books treatment', ownedBy: 'patient', fields: fields(['name', 'Name', 'text', true], ['email', 'Email', 'email', true], ['phone', 'Phone', 'phone', true], ['dateOfBirth', 'Date of birth', 'date'], ['gpConsent', 'Shares notes with GP', 'boolean']) },
      { key: 'visit', label: 'Visit', description: 'A booked appointment', fields: fields(['patient', 'Patient', 'relation', true, rel('patient')], ['clinic', 'Clinic', 'relation', true, rel('clinic')], ['physio', 'Physiotherapist', 'relation', true, rel('physio')], ['startsAt', 'Starts', 'datetime', true], ['kind', 'Kind', 'enum', true, opts('Assessment (60 min)', 'Follow-up (30 min)', 'Sports massage (45 min)')], ['status', 'Status', 'enum', true, opts('Requested', 'Confirmed', 'Checked in', 'Completed', 'No-show', 'Cancelled')], ['deposit', 'Deposit', 'money']) },
      { key: 'physio', label: 'Physiotherapist', description: 'Clinician with a weekly rota', fields: fields(['name', 'Name', 'text', true], ['clinic', 'Home clinic', 'relation', true, rel('clinic')], ['specialty', 'Specialty', 'enum', false, opts('Sports', 'Musculoskeletal', 'Neuro', 'Pelvic health')]) },
      { key: 'invoice', label: 'Invoice', description: 'What a visit costs and how it was paid', fields: fields(['visit', 'Visit', 'relation', true, rel('visit')], ['amount', 'Amount', 'money', true], ['paidBy', 'Paid by', 'enum', true, opts('Card', 'Insurer', 'Package')], ['status', 'Status', 'enum', true, opts('Open', 'Paid', 'Written off')]) },
      { key: 'treatmentNote', label: 'Treatment note', description: 'SOAP note written after a visit', ownedBy: 'physio', fields: fields(['visit', 'Visit', 'relation', true, rel('visit')], ['subjective', 'Subjective', 'longText', true], ['plan', 'Plan', 'longText', true]) },
    ],
    lifecycles: [
      { record: 'visit', states: [{ key: 'REQUESTED', label: 'Requested' }, { key: 'CONFIRMED', label: 'Confirmed' }, { key: 'CHECKED_IN', label: 'Checked in' }, { key: 'COMPLETED', label: 'Completed', final: true }, { key: 'NO_SHOW', label: 'No-show', final: true }, { key: 'CANCELLED', label: 'Cancelled', final: true }],
        moves: [{ key: 'confirm', label: 'Confirm', from: ['REQUESTED'], to: 'CONFIRMED', roles: ['frontDesk', 'manager'], guard: 'Deposit paid for assessments' }, { key: 'checkIn', label: 'Check in', from: ['CONFIRMED'], to: 'CHECKED_IN', roles: ['frontDesk'] }, { key: 'complete', label: 'Complete', from: ['CHECKED_IN'], to: 'COMPLETED', roles: ['physio'], guard: 'A treatment note exists' }, { key: 'noShow', label: 'Mark no-show', from: ['CONFIRMED'], to: 'NO_SHOW', roles: ['frontDesk'] }, { key: 'cancel', label: 'Cancel', from: ['REQUESTED', 'CONFIRMED'], to: 'CANCELLED', roles: ['frontDesk', 'patient'], needsNote: true }] },
      { record: 'invoice', states: [{ key: 'OPEN', label: 'Open' }, { key: 'PAID', label: 'Paid', final: true }, { key: 'WRITTEN_OFF', label: 'Written off', final: true }],
        moves: [{ key: 'pay', label: 'Record payment', from: ['OPEN'], to: 'PAID', roles: ['frontDesk'] }, { key: 'writeOff', label: 'Write off', from: ['OPEN'], to: 'WRITTEN_OFF', roles: ['manager'], needsNote: true }] },
    ],
    rules: [
      { text: 'A physiotherapist cannot be double-booked', kind: 'validation' },
      { text: 'Assessments need a £20 deposit before they are confirmed', kind: 'validation' },
      { text: 'Front desks only see their own clinic; physios only their own visits and notes', kind: 'permission' },
      { text: 'A no-show forfeits the deposit; cancelling 24 hours ahead refunds it', kind: 'computation' },
      { text: 'Patients get a reminder the day before', kind: 'automation' },
    ],
    screens: [
      { key: 'overview', title: 'Overview', roles: ['manager'], purpose: 'Utilisation, revenue and no-shows by clinic', kind: 'dashboard' },
      { key: 'today', title: 'Today', roles: ['frontDesk'], purpose: 'The day at this clinic: arrivals, check-ins, payments', kind: 'dashboard' },
      { key: 'visitCalendar', title: 'Diary', roles: ['frontDesk', 'physio', 'manager'], purpose: 'Visits by physio and day', kind: 'calendar' },
      { key: 'myDiary', title: 'My diary', roles: ['physio'], purpose: "Today's patients and notes to write", kind: 'list' },
      { key: 'patientList', title: 'Patients', roles: ['frontDesk', 'manager'], purpose: 'Find, create and merge patients', kind: 'list' },
      { key: 'visitRecord', title: 'Visit', roles: ['frontDesk', 'physio', 'manager'], purpose: 'One visit, its note and invoice', kind: 'record' },
      { key: 'invoiceList', title: 'Invoices', roles: ['frontDesk', 'manager'], purpose: 'Open and paid invoices', kind: 'list' },
      { key: 'clinicList', title: 'Clinics', roles: ['manager'], purpose: 'Sites, hours and rotas', kind: 'list' },
      { key: 'physioList', title: 'Physiotherapists', roles: ['manager'], purpose: 'Clinicians and specialties', kind: 'list' },
      { key: 'treatmentNoteForm', title: 'Treatment note', roles: ['physio'], purpose: 'Write a SOAP note', kind: 'form' },
      { key: 'bookOnline', title: 'Book online', roles: ['patient'], purpose: 'Pick a clinic, a physio and a time', kind: 'public' },
    ],
    notifications: [{ when: 'A visit is confirmed or cancelled', to: 'The patient' }, { when: 'A patient books online', to: 'That clinic’s front desk' }, { when: 'A note is overdue by a day', to: 'The physiotherapist' }],
    reports: [{ title: 'Clinic utilisation', measures: 'Booked minutes over rota minutes, by clinic and week', roles: ['manager'] }, { title: 'No-show rate', measures: 'No-shows over confirmed visits', roles: ['manager'] }],
    design: { direction: 'Clinical but warm: white space, soft teal accent, large touch targets for the front desk', palette: { canvas: '#F6F8F7', ink: '#14211F', accent: '#1F7A6D' }, typeface: { heading: 'Fraunces', body: 'Inter' }, density: 'comfortable', corners: 'rounded', darkMode: false },
    demo: { personas: [{ name: 'Priya Shah', role: 'frontDesk', story: 'Runs the Leith desk on a Monday morning' }, { name: 'Tom Reilly', role: 'physio', story: 'Sports physio with a full diary' }, { name: 'Ana Costa', role: 'manager', story: 'Watches utilisation across six sites' }, { name: 'Jamie Hart', role: 'patient', story: 'Books an assessment for a knee injury' }], volume: 'medium' },
    openQuestions: [],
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
      { key: 'cafe', label: 'Café manager', description: 'Orders for tomorrow before 2pm', staff: true, landsOn: 'orderForm' },
      { key: 'kitchen', label: 'Kitchen lead', description: 'Turns orders into prep lists', staff: true, landsOn: 'prep' },
      { key: 'driver', label: 'Driver', description: 'Delivers and gets a signature', staff: true, landsOn: 'route' },
    ],
    records: [
      { key: 'order', label: 'Order', description: 'A café’s order for a day', fields: fields(['cafe', 'Café', 'text', true], ['forDate', 'For', 'date', true], ['status', 'Status', 'enum', true, opts('Draft', 'Placed', 'Prepped', 'Out', 'Delivered')]) },
      { key: 'product', label: 'Product', description: 'Something the kitchen makes', fields: fields(['name', 'Name', 'text', true], ['unit', 'Unit', 'text', true], ['price', 'Price', 'money', true]) },
      { key: 'delivery', label: 'Delivery', description: 'A drop at a café', fields: fields(['order', 'Order', 'relation', true, rel('order')], ['driver', 'Driver', 'text', true], ['signedBy', 'Signed by', 'text']) },
    ],
    lifecycles: [{ record: 'order', states: [{ key: 'DRAFT', label: 'Draft' }, { key: 'PLACED', label: 'Placed' }, { key: 'PREPPED', label: 'Prepped' }, { key: 'OUT', label: 'Out' }, { key: 'DELIVERED', label: 'Delivered', final: true }], moves: [{ key: 'place', label: 'Place', from: ['DRAFT'], to: 'PLACED', roles: ['cafe'], guard: 'Before 2pm the day before' }, { key: 'prep', label: 'Prepped', from: ['PLACED'], to: 'PREPPED', roles: ['kitchen'] }, { key: 'dispatch', label: 'Out for delivery', from: ['PREPPED'], to: 'OUT', roles: ['driver'] }, { key: 'deliver', label: 'Delivered', from: ['OUT'], to: 'DELIVERED', roles: ['driver'] }] }],
    rules: [{ text: 'Orders lock at 2pm the day before', kind: 'validation' }, { text: 'Prep list = sum of placed order lines per product', kind: 'computation' }, { text: 'Cafés only see their own orders', kind: 'permission' }],
    screens: [{ key: 'orderForm', title: 'Order', roles: ['cafe'], purpose: 'Tomorrow’s order', kind: 'form' }, { key: 'prep', title: 'Prep list', roles: ['kitchen'], purpose: 'What to make', kind: 'list' }, { key: 'route', title: 'Route', roles: ['driver'], purpose: 'Today’s drops', kind: 'list' }, { key: 'productList', title: 'Products', roles: ['kitchen'], purpose: 'The catalogue', kind: 'list' }, { key: 'deliveryList', title: 'Deliveries', roles: ['kitchen', 'driver'], purpose: 'Signed drops', kind: 'list' }],
    notifications: [{ when: 'An order is placed late', to: 'The kitchen lead' }],
    reports: [{ title: 'Waste', measures: 'Made minus ordered, by product', roles: ['kitchen'] }],
    design: { direction: 'Utility: big type, high contrast, works in a bright kitchen', palette: { canvas: '#FFFFFF', ink: '#111111', accent: '#C2410C' }, typeface: { heading: 'Archivo', body: 'Archivo' }, density: 'comfortable', corners: 'sharp', darkMode: true },
    demo: { personas: [{ name: 'Ben', role: 'cafe', story: 'Orders for the Quayside café' }, { name: 'Marta', role: 'kitchen', story: 'Leads the early shift' }], volume: 'small' },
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
  'harbour-clinics': '#1F7A6D',
  fieldnote: '#B4532A',
  'copperleaf-lettings': '#2E5E4E',
  'northwind-kitchen': '#C2410C',
  'brightside-tutors': '#6B655C',
};

type Line = [role: 'STUDIO' | 'PERSON', text: string, dimension?: string, suggestions?: string[]];

/** The interview so far, per project. The last STUDIO line is the open question. */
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
  'harbour-clinics': [
    ['PERSON', 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.'],
    ['STUDIO', 'When a patient books an assessment online, is it confirmed straight away, or does someone check it first?', 'lifecycles', ['Confirmed once a deposit is paid', 'Front desk confirms each one', 'Confirmed immediately']],
    ['PERSON', 'Confirmed once a £20 deposit is paid. Follow-ups don’t need a deposit.'],
    ['STUDIO', 'What should Harbour feel like? A few words on the mood is enough; I’ll propose the rest.', 'design', ['Clinical but warm', 'Bright and friendly', 'Premium and quiet']],
    ['PERSON', 'Clinical but warm. The front desk uses it on a touchscreen, so big targets.'],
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
