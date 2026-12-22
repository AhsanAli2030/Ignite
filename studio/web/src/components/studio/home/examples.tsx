'use client';

/**
 * The examples under Home's composer: three for an app and three for a website, each a photograph, a name and a line. Choosing one
 * fills the composer with its prompt (home-start.tsx `pick`: it types itself in); it does not start. The row shows the three of the
 * kind the composer is set to, so App | Website changes them.
 *
 * Each prompt is written the way Studio builds best from: who it is for and what each kind of person does, the pages that matter,
 * the look in plain words (colour, type, spacing, the feel), what a polished sign-in looks like, and that it works on a phone. The
 * photographs are in public/examples (from Unsplash, under its licence), so the row needs nothing from another site.
 */
import './examples.css';

export type ExampleKind = 'APP' | 'SITE';
export interface Example { key: string; kind: ExampleKind; name: string; line: string; photo: string; alt: string; prompt: string }

export const EXAMPLES: Example[] = [
  {
    key: 'clinic', kind: 'APP', name: 'Clinic bookings', line: 'Appointments, patients and a manager’s dashboard', photo: '/examples/clinic.jpg', alt: 'A clinician working on a tablet',
    prompt: 'A booking app for a group of physiotherapy clinics. Front-desk staff book, move and cancel appointments on a week calendar and check patients in. Physiotherapists open “My day” to see their patients in order and write session notes. Patients sign in to book a visit, reschedule it and see their past visits. The operations manager sees every clinic on a dashboard: bookings, no-shows and revenue, with charts and filters by clinic and date. '
      + 'Make it feel calm, clinical and trustworthy: a soft teal accent on warm white, generous spacing, a clear type scale, rounded cards, colour-coded appointment status, friendly empty states and clear confirmations before anything is cancelled. '
      + 'Give it a polished sign-in and sign-up: a split page with the brand and a short promise on one side and a clean, well-spaced form on the other, with helpful errors and a demo account for each role. Every page should work beautifully on a phone.',
  },
  {
    key: 'store', kind: 'APP', name: 'Shop back office', line: 'Orders, stock and customers for a small shop', photo: '/examples/store.jpg', alt: 'A card payment at a shop counter',
    prompt: 'A back office for an independent homeware shop that sells online and at the counter. Staff see today’s orders and move each one from new to packed to shipped, with the customer’s details and a printable packing slip. The stock page lists every product with its photo, price and quantity, warns when something runs low and lets staff adjust stock with a reason. Customers have a page each with their orders and notes. The owner sees sales by day, best sellers and low stock on a dashboard with charts. '
      + 'Make it feel crisp and confident: a near-black sidebar, a warm paper background, one strong accent colour, tidy tables with search and filters, status badges, and quick actions that never need more than two clicks. Add thoughtful empty states, loading states and success messages. '
      + 'Give it a polished sign-in: a centred card on a soft background with the shop’s name, clear labels, a show-password control and demo accounts for staff and owner. It must be comfortable on a tablet at the counter and on a phone.',
  },
  {
    key: 'fitness', kind: 'APP', name: 'Fitness studio', line: 'Classes, memberships and check-in', photo: '/examples/fitness.jpg', alt: 'A gym floor with weights',
    prompt: 'An app for a boutique fitness studio. Members sign up, pick a membership, browse the weekly timetable, book or cancel a class and join a waiting list when it is full. Coaches see their classes, who is booked and tick people in as they arrive. The studio manager builds the timetable, sets class sizes, manages memberships and sees attendance, busiest classes and revenue on a dashboard with charts. '
      + 'Make it feel energetic and premium: a dark theme with one vivid accent, bold headings, large photography on class cards, clear capacity bars (“3 places left”), big tap targets and smooth, quick feedback after every action. Include friendly empty states and confirmations. '
      + 'Give it a striking sign-in and sign-up: a full-height photograph with the studio’s name and a short line on one side and a simple form on the other, with demo accounts for a member, a coach and the manager. Design it for a phone first, and make it just as good on a laptop.',
  },
  {
    key: 'bakery', kind: 'SITE', name: 'Neighbourhood bakery', line: 'Menu, hours and orders for collection', photo: '/examples/bakery.jpg', alt: 'Loaves of bread on a floured table',
    prompt: 'A website for a neighbourhood sourdough bakery. Pages: Home, the menu (breads, pastries and cakes with prices and what is baked on which day), our story, how to order for collection, and visit us with opening hours, the address and a map. A contact form sends orders and questions by email. '
      + 'Make it feel warm and hand-made: cream and flour-white backgrounds with a deep crust-brown and one warm accent, a characterful serif for headings with a clean sans for text, large close-up photographs of bread, generous white space and gentle reveals as you scroll. Open with a full-width photograph, a short confident headline and one clear button. '
      + 'Keep the writing short and appetising, show today’s opening hours in the header, and make every page easy to read and tap on a phone.',
  },
  {
    key: 'architecture', kind: 'SITE', name: 'Architecture studio', line: 'A portfolio that lets the work speak', photo: '/examples/architecture.jpg', alt: 'A modern building against the sky',
    prompt: 'A portfolio website for a small architecture studio. Pages: Home, selected projects (each with a large gallery, the brief, the location, the year and a few facts), the studio and its people, how we work in four clear steps, journal, and contact with an enquiry form that sends by email. '
      + 'Make it feel quiet, precise and expensive: lots of white space, a strict grid, very large photographs, a refined sans-serif with tight headings, thin rules, black and off-white with one muted accent, and slow, subtle motion as images come into view. Open with one full-screen project photograph and the studio’s name; let the pictures do the talking and keep the words few. '
      + 'Project pages should feel like a printed monograph. Navigation stays simple and clear, and the whole site must be as elegant on a phone as on a large screen.',
  },
  {
    key: 'hotel', kind: 'SITE', name: 'Boutique hotel', line: 'Rooms, dining and a booking enquiry', photo: '/examples/hotel.jpg', alt: 'A hotel pool in evening light',
    prompt: 'A website for a boutique hotel by the sea. Pages: Home, rooms and suites (each with photographs, what is included and a price from), dining with the restaurant’s menu and hours, experiences nearby, a gallery, and contact with a booking enquiry form that sends by email with dates and number of guests. '
      + 'Make it feel calm, sunlit and luxurious: sand, sea-blue and white with a soft gold accent, an elegant serif for headings and a light sans for text, full-width photography, rounded image corners, plenty of breathing room and gentle motion on scroll. Open with a wide photograph, a short inviting headline and a clear “Check availability” button that stays within reach on every page. '
      + 'Add guest quotes, a short list of what makes the hotel special, and a footer with the address, a map and how to get there. It must look beautiful and book easily on a phone.',
  },
];

export function Examples({ kind, onPick, disabled }: { kind: ExampleKind; onPick: (e: Example) => void; disabled?: boolean }) {
  const shown = EXAMPLES.filter((e) => e.kind === kind);
  return (
    <section className="s-ex" aria-label={kind === 'APP' ? 'Example apps' : 'Example websites'}>
      <h3 className="s-ex__head">{kind === 'APP' ? 'Start from an example app' : 'Start from an example website'}</h3>
      <ul className="s-ex__row">
        {shown.map((e, i) => (
          <li key={e.key}>
            <button type="button" className="s-ex__card" data-example={e.key} disabled={disabled} style={{ animationDelay: `${i * 50}ms` }} onClick={() => onPick(e)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a small local photograph, shown at one size */}
              <span className="s-ex__photo"><img src={e.photo} alt={e.alt} width={800} height={500} loading="lazy" decoding="async" /></span>
              <span className="s-ex__words">
                <span className="s-ex__name">{e.name}</span>
                <span className="s-ex__line">{e.line}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
