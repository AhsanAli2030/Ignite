import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Charity — a donation tracker: fundraising campaigns with a goal and an end
 * date, the donors who give to them, and the donations staff record.
 *
 * Roles: ADMIN is the fundraising manager (creates, launches, closes and
 * cancels campaigns; refunds/voids donations). USER is a staff member (records
 * donations, maintains donors). No new Role enum member is needed.
 *
 * "How much has a campaign raised so far" is deliberately NOT a stored column.
 * A stored total can only be maintained from Campaign writes (`computed`) or
 * from transition effects, and recording a Donation is neither — so any
 * stored figure would go stale the moment staff record a gift. It is summed
 * live from RECEIVED donations by the module's custom endpoint
 * (`api/src/charity/custom/`, shipped in charity.defaults/), which also serves
 * the public campaigns page.
 *
 * The public page itself (`/campaigns`, outside the gated `(app)` frame) is a
 * shipped default too: the generator's only public web surface is the
 * storefront (product/variant/checkout), and `ui.public` exposes every row
 * regardless of workflow state, so it cannot express "active campaigns only".
 */
export const charity: ModuleDef = {
  name: 'charity',
  entities: [
    {
      model: 'Campaign',
      expose: 'crud',
      audit: true,
      fields: {
        title: 'string',
        summary: 'text?',
        goalCents: 'money',
        startsOn: 'date',
        endsOn: 'date',
        // Stamped by campaignLifecycle's `close`.
        closedAt: 'datetime?',
        // Lifecycle (DRAFT → ACTIVE → CLOSED / CANCELLED) is a WORKFLOW —
        // charity.workflow.json's campaignLifecycle owns the `state` column.
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['title', 'goalCents', 'startsOn', 'endsOn'],
        form: ['title', 'summary', 'goalCents', 'startsOn', 'endsOn'],
        dateField: 'endsOn',
        search: ['title', 'summary'],
      },
    },
    {
      model: 'Donor',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string',
        email: 'string?',
        phone: 'string?',
        address: 'text?',
        // Consent to be contacted about future appeals.
        contactConsent: 'boolean=false',
        notes: 'text?',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN|USER',
        update: 'ADMIN|USER',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'email', 'phone', 'contactConsent'],
        form: ['name', 'email', 'phone', 'address', 'contactConsent', 'notes'],
      },
    },
    {
      model: 'Donation',
      expose: 'crud',
      // audit: createdById is "the staff member who recorded it".
      audit: true,
      fields: {
        // Server-issued receipt number (computeDonationReceiptNumber). The
        // seam also refuses a gift against a campaign that is not taking
        // donations — the def has no create-time guard, and this is the one
        // [owned] hook that runs inside the create transaction.
        receiptNumber: 'string!unique',
        campaign: { relation: 'Campaign', onDelete: 'Restrict' },
        // Optional: cash from a collection tin has no donor. SetNull also lets
        // a donor record be erased on request while the gift stays on the books.
        donor: { relation: 'Donor', onDelete: 'SetNull' },
        amountCents: 'money',
        receivedOn: 'date',
        method: { values: ['CASH', 'CHEQUE', 'CARD', 'BANK_TRANSFER', 'ONLINE'] },
        reference: 'string?',
        notes: 'text?',
        // Stamped by donationFlow's `refund`.
        refundedAt: 'datetime?',
        // Received / refunded / voided is a WORKFLOW (donationFlow) — only
        // RECEIVED donations count towards a campaign's total.
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN|USER',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['receiptNumber', 'campaign', 'donor', 'amountCents', 'method', 'receivedOn'],
        form: ['campaign', 'donor', 'amountCents', 'receivedOn', 'method', 'reference', 'notes'],
        dateField: 'receivedOn',
      },
      computed: ['receiptNumber'],
    },
  ],
  nav: {
    section: 'Charity',
    items: [
      { label: 'Campaigns', to: 'campaign', roles: ['ADMIN', 'USER'] },
      { label: 'Donations', to: 'donation', roles: ['ADMIN', 'USER'] },
      { label: 'Donors', to: 'donor', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
