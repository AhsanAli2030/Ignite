/**
 * What the Plan stage's seed holds for each mock app but Harbour (its own is in harbour.ts): how many of each record, and a few of
 * them as the Build's pages draw them. Plausible names and figures, as the approved screens show them (home-tiles.js: Tidemark's
 * Sprint 14 board, Northwind's Prep for Thursday). A row is read the way the map reads it: its first text is who it is, the next
 * value its detail; money is in pence; a status is an UPPER_CASE key. `Model` names are the record labels in PascalCase.
 */
type Sample = { counts: Record<string, number>; sample: Record<string, Record<string, unknown>[]> };

export const SAMPLES: Record<string, Sample> = {
  tidemark: {
    counts: { WorkItem: 23, Sprint: 14, Project: 4, Employee: 22, AttendanceDay: 310, TimeEntry: 640 },
    sample: {
      WorkItem: [
        { title: 'Export timesheets to CSV', status: 'NEW', kind: 'Story' }, { title: 'Log time from the board', status: 'ACTIVE', kind: 'Story' },
        { title: 'Totals off by a day in March', status: 'NEW', kind: 'Bug' }, { title: 'Lock a sprint when it closes', status: 'ACTIVE', kind: 'Task' },
        { title: 'Attendance by week', status: 'READY', kind: 'Story' }, { title: 'Sign in with Google', status: 'DONE', kind: 'Story' },
      ],
      Sprint: [
        { name: 'Sprint 14', startsAt: '3 Nov', endsAt: '14 Nov' }, { name: 'Sprint 13', startsAt: '20 Oct', endsAt: '31 Oct' },
        { name: 'Sprint 12', startsAt: '6 Oct', endsAt: '17 Oct' }, { name: 'Sprint 11', startsAt: '22 Sep', endsAt: '3 Oct' },
      ],
      Project: [
        { name: 'Web app', lead: 'Maya Anand', key: 'WEB' }, { name: 'Mobile', lead: 'Omar Malik', key: 'MOB' },
        { name: 'Billing', lead: 'Hana Nakamura', key: 'BIL' }, { name: 'Internal tools', lead: 'Jun Park', key: 'INT' },
      ],
      Employee: [
        { name: 'Maya Anand', email: 'maya@tidemark.dev' }, { name: 'Omar Malik', email: 'omar@tidemark.dev' }, { name: 'Hana Nakamura', email: 'hana@tidemark.dev' },
        { name: 'Jun Park', email: 'jun@tidemark.dev' }, { name: 'Sofia Rossi', email: 'sofia@tidemark.dev' }, { name: 'Tariq Mahmood', email: 'tariq@tidemark.dev' },
      ],
      AttendanceDay: [
        { date: 'Mon 3 Nov', employee: 'Maya Anand', officeMinutes: 420 }, { date: 'Mon 3 Nov', employee: 'Omar Malik', officeMinutes: 405 },
        { date: 'Tue 4 Nov', employee: 'Maya Anand', officeMinutes: 390 }, { date: 'Tue 4 Nov', employee: 'Hana Nakamura', officeMinutes: 450 },
      ],
      TimeEntry: [
        { date: 'Mon 3 Nov', item: 'TM-1042', minutes: 150 }, { date: 'Mon 3 Nov', item: 'TM-1044', minutes: 90 },
        { date: 'Tue 4 Nov', item: 'TM-1039', minutes: 120 }, { date: 'Tue 4 Nov', item: 'TM-1031', minutes: 45 },
      ],
    },
  },
  'copperleaf-lettings': {
    counts: { Property: 400, Tenancy: 372, Repair: 41, Landlord: 88 },
    sample: {
      Property: [
        { address: '14 Orchard Row, Leeds', landlord: 'Mr Okafor', bedrooms: 2, rent: 95000 }, { address: '3 Mill Lane, Headingley', landlord: 'Ms Reyes', bedrooms: 3, rent: 128000 },
        { address: '22 Canal Wharf, Leeds', landlord: 'Mr Okafor', bedrooms: 1, rent: 82500 }, { address: '9 Elm Terrace, Chapel Allerton', landlord: 'Dr Pearce', bedrooms: 4, rent: 165000 },
      ],
      Tenancy: [
        { property: '14 Orchard Row', status: 'ACTIVE', startsOn: '1 Mar 2025', deposit: 110000 }, { property: '3 Mill Lane', status: 'NOTICE', startsOn: '15 Jul 2024', deposit: 148000 },
        { property: '22 Canal Wharf', status: 'ACTIVE', startsOn: '1 Sep 2025', deposit: 95000 }, { property: '9 Elm Terrace', status: 'DRAFT', startsOn: '1 Dec 2025', deposit: 190000 },
      ],
      Repair: [
        { summary: 'Boiler not heating', status: 'QUOTED', quote: 18000 }, { summary: 'Leaking kitchen tap', status: 'REPORTED' },
        { summary: 'Broken window latch', status: 'APPROVED', quote: 4500 }, { summary: 'Damp in the back bedroom', status: 'FIXED', quote: 32000 },
      ],
      Landlord: [
        { name: 'Mr Okafor', email: 'okafor@example.com', approvalLimit: 25000 }, { name: 'Ms Reyes', email: 'reyes@example.com', approvalLimit: 50000 },
        { name: 'Dr Pearce', email: 'pearce@example.com', approvalLimit: 30000 },
      ],
    },
  },
  'northwind-kitchen': {
    counts: { Order: 14, Product: 38, Delivery: 14, PrepLine: 7 },
    sample: {
      PrepLine: [
        { name: 'Sourdough loaves', quantity: 84 }, { name: 'Cinnamon buns', quantity: 120 }, { name: 'Granola pots', quantity: 60 }, { name: 'Banana bread', quantity: 36 },
        { name: 'Quiche lorraine', quantity: 48 }, { name: 'Brownies', quantity: 72 }, { name: 'Sausage rolls', quantity: 90 },
      ],
      Order: [
        { cafe: 'Quayside', forDate: 'Thu 6 Nov', status: 'PLACED' }, { cafe: 'Market Street', forDate: 'Thu 6 Nov', status: 'PLACED' },
        { cafe: 'Station Road', forDate: 'Thu 6 Nov', status: 'DRAFT' }, { cafe: 'The Arcade', forDate: 'Fri 7 Nov', status: 'DRAFT' },
      ],
      Product: [
        { name: 'Sourdough loaves', unit: 'each', price: 320 }, { name: 'Cinnamon buns', unit: 'tray of 12', price: 1450 },
        { name: 'Granola pots', unit: 'each', price: 280 }, { name: 'Brownies', unit: 'tray of 16', price: 1900 },
      ],
      Delivery: [
        { order: '#2041 Quayside', driver: 'Sam', signedBy: 'Ben Hughes' }, { order: '#2042 Market Street', driver: 'Sam', signedBy: 'Ines' },
        { order: '#2043 Station Road', driver: 'Dee' }, { order: '#2044 The Arcade', driver: 'Dee' },
      ],
    },
  },
};
