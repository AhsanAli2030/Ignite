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

export const SENTENCES = [
  'Requested by phone; prefers a morning slot.', 'Repeat customer — keep the usual arrangement.',
  'Needs confirmation before the end of the week.', 'Discussed at the last team meeting; all agreed.',
  'Waiting on a reply from the supplier.', 'Paid in full; receipt sent by email.', 'Flagged for a follow-up call next month.',
  'Delivered on time and in good condition.', 'Please double-check the figures before sending.',
  'Linked to the spring promotion.', 'Handled by the front desk.', 'Quiet week, so this can wait until Monday.',
  'Priority for the regional manager.', 'Includes the usual 10% loyalty discount.', 'Accessible entrance requested.',
  'Notes from the first visit are attached.', 'Second reminder sent; no response yet.', 'Covered under the standard terms.',
  'Agreed a revised date with the customer.', 'Everything checked and signed off.',
];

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
