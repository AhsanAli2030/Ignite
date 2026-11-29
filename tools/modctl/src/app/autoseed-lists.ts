/**
 * Word lists for `app:autoseed`: enough variety that a demo reads like a real business, small
 * enough to stay out of the way. Plain data — the choices are made in autoseed.ts.
 */

export const FIRST_NAMES = [
  'Amelia', 'Noah', 'Priya', 'Mateo', 'Hana', 'Oliver', 'Zara', 'Lucas', 'Aisha', 'Leo', 'Sofia', 'Ethan', 'Mei', 'Omar',
  'Grace', 'Arjun', 'Chloe', 'Kenji', 'Isla', 'Samuel', 'Nadia', 'Felix', 'Leila', 'Daniel', 'Ines', 'Tomás', 'Freya',
  'Yusuf', 'Ava', 'Ravi', 'Elena', 'Marcus', 'Sana', 'Jonas', 'Maya', 'Hugo', 'Fatima', 'Theo', 'Rosa', 'Kwame', 'Lena',
  'Bilal', 'Clara', 'Diego', 'Anya', 'Callum', 'Yara', 'Felipe', 'Ingrid', 'Malik', 'Nora', 'Pavel', 'Ruth', 'Tariq',
  'Uma', 'Victor', 'Wren', 'Xavier', 'Yasmin', 'Zane',
];

export const LAST_NAMES = [
  'Hart', 'Okafor', 'Shah', 'García', 'Tanaka', 'Bennett', 'Malik', 'Rossi', 'Novak', 'Hughes', 'Chen', 'Fischer', 'Khan',
  'Lindqvist', 'Mensah', 'Dubois', 'Patel', 'Kowalski', 'Reyes', 'Murphy', 'Nakamura', 'Osei', 'Petrov', 'Quinn',
  'Rahman', 'Silva', 'Turner', 'Ueda', 'Vargas', 'Walsh', 'Yilmaz', 'Zhou', 'Adeyemi', 'Baker', 'Costa', 'Doyle',
  'Eriksen', 'Fernandes', 'Grant', 'Haddad', 'Ibrahim', 'Jensen', 'Kaur', 'Larsen', 'Moreau', 'Nguyen', 'Owens',
  'Park', 'Romero', 'Sato',
];

export const STREETS = [
  'Harbour Street', 'Mill Lane', 'Station Road', 'Victoria Avenue', 'Elm Grove', 'Church Walk', 'Kingsway', 'Orchard Close',
  'Riverside Drive', 'Market Square', 'Park Terrace', 'Queens Road', 'Willow Way', 'Canal Street', 'Hillcrest Road',
  'Bridge Street', 'Meadow Lane', 'High Street', 'Castle Hill', 'Garden Row',
];

export const CITIES = [
  'Leeds', 'Manchester', 'Bristol', 'Edinburgh', 'Cardiff', 'Glasgow', 'Liverpool', 'Brighton', 'Nottingham', 'York',
  'Dublin', 'Lisbon', 'Rotterdam', 'Toronto', 'Melbourne', 'Austin', 'Denver', 'Portland', 'Lahore', 'Karachi',
];

export const COUNTRIES = ['United Kingdom', 'Ireland', 'Portugal', 'Netherlands', 'Canada', 'Australia', 'United States', 'Pakistan'];

export const COMPANIES = [
  'Northwind Labs', 'Brightwave Systems', 'Harbour & Co', 'Oakline Studio', 'Summit Health', 'Kestrel Logistics',
  'Bluebell Foods', 'Copperleaf Partners', 'Ironbridge Works', 'Lumen Analytics', 'Meridian Group', 'Nova Retail',
  'Pinecrest Advisory', 'Quarry House', 'Redfern Clinics', 'Silverline Media', 'Tidewater Supply', 'Urban Roots',
  'Vantage Legal', 'Wildflower Events',
];

/** Words that make a believable proper name for a thing: "Riverside Studio", "Summit Room". */
export const PLACE_WORDS = [
  'Riverside', 'Summit', 'Harbour', 'Oak', 'Northgate', 'Willow', 'Cedar', 'Maple', 'Granite', 'Beacon', 'Meadow',
  'Kingfisher', 'Aspen', 'Juniper', 'Horizon', 'Lark', 'Orchard', 'Saffron', 'Tamarind', 'Elmstead', 'Fernhill',
  'Greystone', 'Hollow', 'Ivy', 'Larch', 'Marigold', 'Nettle', 'Oriel', 'Pebble', 'Quill',
];

export const ADJECTIVES = [
  'Classic', 'Premium', 'Everyday', 'Signature', 'Essential', 'Deluxe', 'Compact', 'Original', 'Advanced', 'Standard',
  'Seasonal', 'Limited', 'Studio', 'Pro', 'Lite',
];

export const TITLES = [
  'Review the quarterly figures', 'Confirm the venue booking', 'Follow up with the supplier', 'Prepare the onboarding pack',
  'Update the price list', 'Check the stock levels', 'Schedule the safety inspection', 'Reply to the customer enquiry',
  'Renew the service contract', 'Plan the spring campaign', 'Fix the leaking tap in room 4', 'Collect signed agreements',
  'Arrange the team training', 'Audit last month’s invoices', 'Order replacement parts', 'Book the delivery slot',
  'Draft the monthly newsletter', 'Call back about the refund', 'Set up the new workstation', 'Approve the holiday requests',
];

/**
 * Free text for a demo row, by what the field is for. It must fit any record of any business: a line that claims
 * something specific ("Delivered on time", "10% loyalty discount") contradicts the record it lands on (QA 2026-11-27), and
 * a line about the demo itself ("Sample text: edit it…") reads as unfinished on every screen (QA 2026-11-28, 4 of 6 apps).
 * So each says something a person would really write there, and nothing a record could contradict.
 */
/*
 * NOTES, MESSAGES, REVIEWS and DESCRIPTIONS are wide pools, and each app is dealt its own share of them (autoseed.ts
 * `own`): with one short list, every app showed the same lines ("Prefers email to phone calls." in 5 of 8 apps for
 * different businesses, 2026-11-29 similarity check). The first entries are the old lists, which STUDIO_VARIETY2=off keeps.
 */
export const NOTES = [
  'Spoke on the phone on Monday; all fine.', 'Waiting to hear back.', 'Follow up next week.', 'Checked and up to date.',
  'Asked for a reminder the day before.', 'Prefers email to phone calls.', 'Confirmed by message this morning.',
  'Second time this month.', 'Passed on to the team.', 'Nothing more needed for now.',
  'Rang twice, left a voicemail.', 'Happy with how it went last time.', 'Best reached after five.', 'Wants a text, not a call.',
  'Moved from the old system in spring.', 'Mentioned a friend might get in touch.', 'Asked for the same person as before.',
  'Paperwork signed and filed.', 'Usually early; give them a few minutes.', 'No answer on Friday, try again Tuesday.',
  'Sent the details over by email.', 'Will confirm once they check their diary.', 'Has been with us for years.',
  'New this month, first time in.', 'Note from the front desk: very polite.', 'Asked about weekend times.',
  'Sorted at the counter, nothing owed.', 'Copy of the receipt sent.', 'Partner sometimes calls on their behalf.',
  'Prefers mornings when possible.', 'Talked it through; agreed the plan.', 'Raised it at the weekly catch-up.',
  'Double-checked with the manager.', 'Keen to hear about anything new.', 'Flagged for a quick look on Thursday.',
  'Reminder set for the end of the month.',
];
export const MESSAGES = [
  'Thanks, that works for me.', 'Could we make it a little later in the day?', 'Just checking this is still on.',
  'Great, see you then.', 'All sorted on my side, thank you.', 'Can you confirm the time for me?',
  'Happy to go ahead with this.', 'I have a question before we confirm, can you call me?', 'Brilliant, thanks for the quick reply.',
  'Is there any chance of an earlier slot?', 'Lovely, thank you so much.', 'Sorry for the late reply, been a busy week.',
  'That is perfect, thanks.', 'Could you send me the details again?', 'Running ten minutes behind, sorry!',
  'No problem at all.', 'Do I need to bring anything with me?', 'Cheers, much appreciated.', 'Can we move this to next week?',
  'Got it, thanks for letting me know.', 'Will there be parking nearby?', 'Just seen this, yes that is fine.',
  'Thanks again for sorting this.', 'One more question if that is all right.', 'Speak soon.', 'Sounds good to me.',
  'Ah, I had the wrong day in my diary.', 'Thank you, see you on the day.',
];
export const REVIEWS = [
  'Friendly and on time. Would happily come back.', 'Really helpful from start to finish.', 'Good overall, a little slow to reply at first.',
  'Exactly what I needed, thank you.', 'Easy to arrange and well worth it.', 'Lovely people, great experience.',
  'Could not fault it.', 'Took the time to explain everything.', 'Quick, tidy and fairly priced.', 'A bit of a wait, but worth it.',
  'Second visit and just as good.', 'Made it all feel very easy.', 'Clear and honest from the first message.',
  'Will be recommending to friends.', 'Not quite what I expected, but they made it right.', 'Calm, kind and professional.',
  'Booking was simple and the reminder helped.', 'Ten out of ten.',
];
export const REASONS = [
  'Feeling unwell.', 'Clashes with another appointment.', 'Away that week.', 'Family commitment.', 'Running late from work.',
  'Need to move it to another day.', 'Plans changed.',
];
/** Why someone came, booked or asked (an appointment's reason): not why they cancelled. */
export const VISIT_REASONS = ['First visit.', 'Follow-up from last time.', 'Routine check-up.', 'Something new to look at.', 'Ongoing problem, a little worse this week.', 'Asked to come back in a month.'];
/** What someone said (a player's quote, a testimonial): speech, not a note. */
export const QUOTES = ['We worked hard for that one.', 'Proud of everyone today.', 'Could not have asked for more.', 'On to the next one.', 'A great day for all of us.', 'We will learn from this and come back stronger.'];
export const INSTRUCTIONS = ['Please ring the bell on arrival.', 'Call when you are outside.', 'Ask for me at the front desk.', 'Side entrance, first door on the left.', 'No special requests.'];
/** A description ends the thing's own name: "Riverside Listing. Details confirmed with the team this week." */
export const DESCRIPTIONS = [
  'Details confirmed with the team this week.', 'Updated with the latest information.', 'First added last month.',
  'Looked over and agreed by everyone involved.', 'The details below are the current ones.', 'Kept up to date as things change.',
  'Reviewed at the start of the season.', 'Changed a little since last year.', 'One of the first we set up.',
  'Popular, and asked about most weeks.', 'Written up after the last meeting.', 'Tidied up and simplified in the autumn.',
  'Checked against the paperwork.', 'Agreed with the owner in person.', 'Small changes are noted at the bottom.',
  'Still the way we do it today.', 'Brought over from the old records.', 'Added after a few people asked.',
  'Settled after a short trial.', 'Rewritten to be clearer.', 'Ready to share with anyone who asks.',
  'Shortened to the essentials.', 'Kept as it was, it works.', 'The newest of the lot.',
];
/** How many old entries each pool had: the share STUDIO_VARIETY2=off keeps (the measurement's "before"). */
export const OLD_POOL = new Map<readonly string[], number>([[NOTES, 10], [MESSAGES, 9], [REVIEWS, 6], [DESCRIPTIONS, 6]]);
/** The demo's sentences for anything else free-text: plain, and never about the demo. */
export const SENTENCES = [...NOTES.slice(0, 6), ...DESCRIPTIONS.slice(0, 4)];

/** Allergies, medication, conditions, diet: plain answers that fit a person or an animal. */
export const HEALTH = ['None known.', 'None.', 'Penicillin.', 'Nuts.', 'Mild hay fever.', 'Sensitive skin.', 'None reported.', 'Lactose.', 'Latex.'];

export const COLOURS = ['Black', 'White', 'Navy', 'Sage', 'Terracotta', 'Charcoal', 'Sand', 'Burgundy', 'Olive', 'Sky blue'];
export const SIZES = ['XS', 'S', 'M', 'L', 'XL'];

/** Person-like entities: their `name` is a person's name, not a thing's. */
export const PERSON_WORDS = [
  'person', 'people', 'user', 'customer', 'client', 'patient', 'member', 'employee', 'staff', 'student', 'teacher', 'tutor',
  'doctor', 'nurse', 'instructor', 'coach', 'guest', 'tenant', 'landlord', 'contact', 'candidate', 'applicant', 'driver',
  'agent', 'owner', 'manager', 'volunteer', 'trainer', 'therapist', 'physio', 'author', 'speaker', 'attendee', 'buyer',
  'seller', 'vendor', 'supplier', 'technician', 'engineer', 'officer', 'resident', 'parent', 'player',
];

/** lucide icon names: what the generated apps draw icons from. */
export const ICONS = ['home', 'star', 'heart', 'sun', 'leaf', 'map-pin', 'coffee', 'briefcase', 'calendar', 'tag', 'gift', 'compass', 'mountain', 'waves', 'tree-pine', 'building-2'];
export const LANGUAGES = ['English', 'English, Spanish', 'English, French', 'English, Urdu', 'English, Arabic', 'English, German', 'English, Portuguese'];
export const CAPTIONS = ['Morning light in the main room', 'View from the front door', 'Freshly renovated', 'The quiet corner', 'Ready for the weekend', 'Details that matter', 'Open and airy', 'Just around the corner'];
export const TAGS = ['new, popular', 'seasonal', 'staff pick', 'best value', 'limited', 'family friendly', 'accessible', 'eco'];
/** Short pieces of source code, for `source` fields (a lesson's starter code, a rule, a query). */
export const SOURCES = [
  'function total(items) {\n  return items.reduce((sum, item) => sum + item.price * item.qty, 0);\n}\n',
  'def fizzbuzz(n):\n    for i in range(1, n + 1):\n        if i % 15 == 0:\n            print("FizzBuzz")\n        elif i % 3 == 0:\n            print("Fizz")\n        elif i % 5 == 0:\n            print("Buzz")\n        else:\n            print(i)\n',
  'SELECT customer, SUM(amount) AS spent\nFROM orders\nWHERE placed_at >= CURRENT_DATE - INTERVAL 30 DAY\nGROUP BY customer\nORDER BY spent DESC;\n',
  'const greet = (name: string): string => `Hello, ${name}!`;\n\nconsole.log(greet("world"));\n',
];

/** Short code samples for rich text in an app about code (a lesson's body). */
export const CODE_SNIPPETS = [
  'function greet(name) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet("Ada"));',
  'const total = [3, 5, 8].reduce((sum, n) => sum + n, 0);\nconsole.log(total); // 16',
  'for (let i = 1; i <= 3; i++) {\n  console.log(`Step ${i}`);\n}',
  'def area(width, height):\n    return width * height\n\nprint(area(4, 5))',
  'const user = { name: "Sam", level: 2 };\nconst { name } = user;\nconsole.log(name);',
];
