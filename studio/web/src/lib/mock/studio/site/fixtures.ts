/**
 * Four websites at different stages, for the Websites prototype: Atelier Tejo (live, with an Inbox and
 * changes), Marrow & Grain (a plan waiting for approval), Lumen Weddings (building) and the Northfield School of
 * Architecture (still in the interview). Every brief, plan and look is parsed with the real shared schemas, so
 * the fixtures can't drift from the contract.
 */
import { siteBriefSchema, siteLookSchema, sitePlanSchema, type AnswerEffects, type SiteBrief, type SiteLook, type SitePlan } from 'studio-shared';

import type { Line } from '../previews';
export type { Line };

/* ------------------------------------------------------------------ Atelier Tejo (LIVE) */

const tejoBrief = siteBriefSchema.parse({
  site: {
    name: 'Atelier Tejo', slug: 'ateliertejo', type: 'business', locale: 'en-GB',
    oneLiner: 'An architecture studio in Lisbon designing quiet, light-filled homes and small cultural buildings.',
    audience: 'Private clients planning a new home or a renovation in Portugal, and cultural foundations commissioning small buildings',
    primaryAction: { label: 'Start a project', goal: 'A first conversation about a site and a brief' },
  },
  context: { persona: 'owner', industry: 'Residential and cultural architecture practice', today: 'An Instagram account and a PDF portfolio sent on request', goals: 'Two or three serious enquiries a month from clients who already like the work', depth: 'quick', depthLocked: true },
  voice: { tone: 'Calm, precise and warm; short sentences; never salesy', avoid: 'Superlatives, "luxury", "dream home"' },
  pages: [
    { key: 'home', title: 'Home', path: '/', purpose: 'Show the work at once and say who the studio is for', sections: ['A full-bleed photograph with the studio line', 'Three selected projects', 'How a project runs, in four steps', 'A short invitation to start a project'] },
    { key: 'work', title: 'Work', path: '/work', purpose: 'Every project, filterable by homes and cultural buildings', sections: ['An index of projects with year and place', 'A large image per project'] },
    { key: 'studio', title: 'Studio', path: '/studio', purpose: 'The people, the approach and the recognition', sections: ['The founders and their story', 'How we work', 'Awards and press'] },
    { key: 'contact', title: 'Contact', path: '/contact', purpose: 'The enquiry form and how to visit', sections: ['Start a project form', 'The studio address with a map'] },
  ],
  content: {
    story: 'Founded in 2014 by Inês Carvalho and Tomás Reis after a decade in Porto and Basel. Eleven people in a former bakery in Marvila.',
    offerings: [
      { title: 'New homes', text: 'From a plot to the keys: siting, design, permits and site supervision.' },
      { title: 'Renovations', text: 'Old Lisbon buildings opened to light, with their structure respected.' },
      { title: 'Cultural buildings', text: 'Small libraries, galleries and community rooms for foundations and municipalities.' },
    ],
    people: [{ name: 'Inês Carvalho', role: 'Founding partner' }, { name: 'Tomás Reis', role: 'Founding partner' }, { name: 'Marta Lobo', role: 'Associate, cultural projects' }],
    places: [{ name: 'Studio', address: 'Rua do Açúcar 64, 1950-010 Lisboa', hours: 'Mon–Fri, 9:30–18:30' }],
    proof: [
      { kind: 'award', text: 'Prémio Valmor, honourable mention', by: '2022' },
      { kind: 'press', text: '“A house that holds the afternoon light like a bowl.”', by: 'Wallpaper*' },
      { kind: 'stat', text: '38 buildings completed' },
    ],
    faqs: [
      { q: 'Do you work outside Lisbon?', a: 'Yes, across Portugal, and occasionally in Spain.' },
      { q: 'What does a first meeting cost?', a: 'Nothing. We visit the site and talk through the brief.' },
      { q: 'How long does a new home take?', a: 'Usually 18 to 30 months from first sketch to completion.' },
    ],
  },
  contact: {
    email: 'studio@ateliertejo.pt', phone: '+351 218 640 112', address: 'Rua do Açúcar 64, 1950-010 Lisboa',
    socials: [{ network: 'Instagram', url: 'https://instagram.com/ateliertejo' }, { network: 'LinkedIn', url: 'https://linkedin.com/company/ateliertejo' }],
    forms: [{
      key: 'startProject', title: 'Start a project', purpose: 'A first enquiry about a site and a brief',
      fields: [
        { key: 'name', label: 'Your name', type: 'text', required: true },
        { key: 'email', label: 'Email', type: 'email', required: true },
        { key: 'projectType', label: 'Project', type: 'select', required: true, options: ['New home', 'Renovation', 'Cultural building', 'Something else'] },
        { key: 'location', label: 'Where is the site?', type: 'text' },
        { key: 'message', label: 'Tell us about it', type: 'longText', required: true },
      ],
      sendTo: 'studio@ateliertejo.pt', success: 'Thank you. Inês or Tomás will write back within two working days.',
    }],
  },
  assets: [
    { key: 'logo', kind: 'logo', label: 'Atelier Tejo wordmark', alt: 'Atelier Tejo', file: 'logo.svg', width: 320, height: 64 },
    { key: 'photo1', kind: 'photo', label: 'Casa do Vale, living room', alt: 'A white living room with a long window over an olive grove', file: 'photo1.jpg', width: 2400, height: 1600 },
    { key: 'photo2', kind: 'photo', label: 'Biblioteca de Alvalade', alt: 'A small concrete library with timber shelves lit from above', file: 'photo2.jpg', width: 2400, height: 1600 },
  ],
  design: { direction: 'Like a printed monograph: lots of paper, one warm terracotta, large photographs', fromPerson: true, imagery: 'photography', corners: 'sharp', darkMode: true, palette: { canvas: '', ink: '', accent: '#A4462A' }, typeface: { heading: '', body: '' } },
  motion: { level: 'calm', ideas: ['Photographs reveal slowly as you scroll', 'Project titles slide in letter by letter'] },
  seo: { title: 'Atelier Tejo — architecture, Lisbon', description: 'Homes and small cultural buildings in Portugal, designed with light, restraint and care.' },
});

const tejoLook = siteLookSchema.parse({
  summary: 'Limestone paper and ink, a soft serif, one terracotta accent, slow reveals.',
  character: 'quiet, architectural, precise',
  palette: {
    light: { canvas: '#F2EEE6', surface: '#FAF8F3', ink: '#1D1B18', muted: '#5F5A52', accent: '#A4462A', accentInk: '#FFFFFF', rule: '#DCD5C8' },
    dark: { canvas: '#161513', surface: '#1F1D1A', ink: '#EDE8DF', muted: '#A39C90', accent: '#D9805F', accentInk: '#1A1210', rule: '#33302B' },
  },
  type: { heading: 'fraunces', body: 'manrope', scale: 'editorial' },
  shape: { radius: 0, buttons: 'square' },
  motion: { personality: 'calm', signature: ['image-reveal', 'split-text', 'reveal'], smoothScroll: true },
  logo: { asset: 'logo', mode: 'image' },
  imagery: 'Daylight architectural photography, wide frames, people rarely in shot',
});

const tejoPlan = sitePlanSchema.parse({
  nav: { links: [{ label: 'Work', page: 'work' }, { label: 'Studio', page: 'studio' }, { label: 'Contact', page: 'contact' }], cta: { label: 'Start a project', page: 'contact' } },
  footer: {
    columns: [
      { title: 'Studio', links: [{ label: 'Work', page: 'work' }, { label: 'Studio', page: 'studio' }, { label: 'Contact', page: 'contact' }] },
      { title: 'Follow', links: [{ label: 'Instagram', href: 'https://instagram.com/ateliertejo' }, { label: 'LinkedIn', href: 'https://linkedin.com/company/ateliertejo' }] },
    ],
    note: 'Atelier Tejo, Arquitectura Lda. · Rua do Açúcar 64, Lisboa',
  },
  pages: [
    {
      key: 'home', path: '/', title: 'Home', seo: { title: 'Atelier Tejo — architecture, Lisbon', description: 'Homes and small cultural buildings in Portugal.' },
      sections: [
        { id: 'hero', kind: 'hero', intent: 'The work first, the line beneath it', heading: 'Buildings that hold the light', copy: { eyebrow: 'Architecture · Lisbon', body: 'Homes and small cultural buildings across Portugal, designed slowly and built with care.', cta: 'See the work' }, media: ['asset:photo1'], motion: ['image-reveal', 'split-text'] },
        { id: 'selected', kind: 'gallery', intent: 'Three selected projects', heading: 'Selected work', copy: { items: [{ title: 'Casa do Vale', text: 'Alentejo, 2023' }, { title: 'Biblioteca de Alvalade', text: 'Lisbon, 2022' }, { title: 'Casa Azul', text: 'Comporta, 2021' }] }, media: ['asset:photo1', 'asset:photo2', 'unsplash:1600585154340-be6161a56a0c'], motion: ['reveal', 'stagger'] },
        { id: 'process', kind: 'timeline', intent: 'How a project runs', heading: 'How we work', copy: { items: [{ title: 'Listen', text: 'A first visit to the site, and a long conversation.' }, { title: 'Draw', text: 'Sketches and models until the idea is simple.' }, { title: 'Detail', text: 'Every joint and finish decided before anyone builds.' }, { title: 'Build', text: 'On site every week until the keys are handed over.' }] }, media: [], motion: ['sticky-steps'] },
        { id: 'invite', kind: 'cta', intent: 'An invitation', heading: 'Have a site in mind?', copy: { body: 'Tell us about it. The first visit is on us.', cta: 'Start a project' }, media: [], motion: ['reveal'] },
      ],
    },
    {
      key: 'work', path: '/work', title: 'Work', seo: { title: 'Work — Atelier Tejo', description: '38 buildings across Portugal.' },
      sections: [
        { id: 'index', kind: 'gallery', intent: 'Every project', heading: 'Work', copy: { body: 'Homes, renovations and cultural buildings since 2014.', items: [{ title: 'Casa do Vale', text: 'New home · Alentejo · 2023' }, { title: 'Biblioteca de Alvalade', text: 'Library · Lisbon · 2022' }, { title: 'Casa Azul', text: 'New home · Comporta · 2021' }, { title: 'Rua da Rosa 12', text: 'Renovation · Lisbon · 2020' }] }, media: ['asset:photo1', 'asset:photo2', 'unsplash:1600585154340-be6161a56a0c', 'unsplash:1600596542815-ffad4c1539a9'], motion: ['image-reveal'] },
      ],
    },
    {
      key: 'studio', path: '/studio', title: 'Studio', seo: { title: 'Studio — Atelier Tejo', description: 'Eleven people in a former bakery in Marvila.' },
      sections: [
        { id: 'story', kind: 'story', intent: 'Who we are', heading: 'A small studio, on purpose', copy: { body: 'Founded in 2014 by Inês Carvalho and Tomás Reis after a decade in Porto and Basel. Eleven of us now work in a former bakery in Marvila.' }, media: ['unsplash:1497366216548-37526070297c'], motion: ['parallax'] },
        { id: 'people', kind: 'team', intent: 'The partners', heading: 'People', copy: { items: [{ title: 'Inês Carvalho', text: 'Founding partner' }, { title: 'Tomás Reis', text: 'Founding partner' }, { title: 'Marta Lobo', text: 'Associate, cultural projects' }] }, media: [], motion: ['stagger'] },
        { id: 'recognition', kind: 'stats', intent: 'Awards and numbers', heading: 'Recognition', copy: { items: [{ title: '38', text: 'buildings completed' }, { title: '2022', text: 'Prémio Valmor, honourable mention' }, { title: '11', text: 'people in the studio' }] }, media: [], motion: ['count-up'] },
      ],
    },
    {
      key: 'contact', path: '/contact', title: 'Contact', seo: { title: 'Contact — Atelier Tejo', description: 'Start a project with Atelier Tejo.' },
      sections: [
        { id: 'form', kind: 'contact', intent: 'The enquiry form', heading: 'Start a project', copy: { body: 'Tell us about the site and what you hope for. We answer every message within two working days.', form: 'startProject' }, media: [], motion: ['reveal'] },
        { id: 'visit', kind: 'map', intent: 'Visit the studio', heading: 'Visit', copy: { body: 'Rua do Açúcar 64, 1950-010 Lisboa · Mon–Fri, 9:30–18:30' }, media: [], motion: [] },
      ],
    },
  ],
  forms: tejoBrief.contact.forms,
});

const tejoTranscript: Line[] = [
  ['PERSON', 'A website for my architecture studio in Lisbon — we design homes and small cultural buildings'],
  ['STUDIO', 'Who do you most want to hear from: private clients planning a home, or foundations and councils commissioning buildings?', 'purpose', ['Private clients mostly', 'Both, equally', 'Decide for me']],
  ['PERSON', 'Private clients mostly, but the cultural work is what gives us our reputation'],
  ['STUDIO', 'Then the work should lead and the enquiry form should ask what kind of project it is. Do you have photographs of finished buildings you can upload, and a logo?', 'look', ['I’ll upload them now', 'Use stock photos for now']],
  ['PERSON', 'Uploaded the wordmark and two project photos. We like the feeling of a printed monograph — paper, one warm colour, big photographs.'],
  ['STUDIO', 'Should the site move at all, or stay still like a book: photographs revealing slowly as you scroll, titles setting in letter by letter?', 'motion', ['Slow reveals, nothing flashy', 'Keep it completely still']],
  ['PERSON', 'Slow reveals, nothing flashy'],
  ['STUDIO', 'Home, Work, Studio and Contact, with a Start a project form that goes to studio@ateliertejo.pt — and the brief is ready to review. Anything missing?', 'pages', ['Review the brief', 'Add a Journal page']],
];

/* ------------------------------------------------------------------ Marrow & Grain (plan ready) */

const marrowBrief = siteBriefSchema.parse({
  site: {
    name: 'Marrow & Grain', slug: 'marrowgrain', type: 'business',
    oneLiner: 'A specialty coffee roaster and café in Bristol, selling single-origin beans online and to cafés.',
    audience: 'Home brewers who buy beans online, and cafés looking for a wholesale roaster',
    primaryAction: { label: 'Shop the coffee', goal: 'A visit to the coffee list, then a wholesale enquiry for trade' },
  },
  context: { persona: 'owner', industry: 'Specialty coffee roasting and a café', today: 'A Shopify store nobody updates and an Instagram account', goals: 'A site that feels like the café and brings in wholesale accounts', depth: 'standard', depthLocked: true },
  voice: { tone: 'Friendly, nerdy about coffee, a bit cheeky', avoid: 'Coffee clichés like “bean there”' },
  pages: [
    { key: 'home', title: 'Home', path: '/', purpose: 'The feeling of the café and this month’s coffees', sections: ['Bold hero with the roastery', 'This month’s coffees', 'A ticker of origins', 'Visit the café'] },
    { key: 'coffees', title: 'Coffees', path: '/coffees', purpose: 'The coffee list with tasting notes', sections: ['Coffee cards with notes and price', 'How we roast'] },
    { key: 'wholesale', title: 'Wholesale', path: '/wholesale', purpose: 'Win café accounts', sections: ['Why cafés choose us', 'Numbers', 'Wholesale enquiry'] },
    { key: 'visit', title: 'Visit', path: '/visit', purpose: 'Café hours and map', sections: ['Hours and address', 'Map'] },
  ],
  content: {
    story: 'Roasting since 2017 in a railway arch in St Werburghs, on a 15 kg Giesen.',
    offerings: [{ title: 'Kiamabara, Kenya', text: 'Blackcurrant, grapefruit, cane sugar', price: '£13.50' }, { title: 'La Esperanza, Colombia', text: 'Red apple, caramel, cocoa', price: '£11.00' }, { title: 'Bensa, Ethiopia', text: 'Peach, jasmine, bergamot', price: '£12.50' }],
    proof: [{ kind: 'stat', text: '42 cafés across the South West' }, { kind: 'testimonial', text: 'The most consistent roaster we have worked with.', by: 'Small Street Espresso' }],
    faqs: [{ q: 'Do you ship to Europe?', a: 'Yes, within 3–5 working days.' }, { q: 'Can I visit the roastery?', a: 'Saturday cuppings, 10am, book ahead.' }, { q: 'Minimum wholesale order?', a: '6 kg a week.' }],
  },
  contact: {
    email: 'hello@marrowandgrain.co.uk', phone: '0117 496 0321', address: 'Arch 7, Mina Road, Bristol BS2 9YQ',
    socials: [{ network: 'Instagram', url: 'https://instagram.com/marrowandgrain' }],
    forms: [
      { key: 'wholesale', title: 'Wholesale enquiry', purpose: 'Cafés asking about an account', fields: [{ key: 'cafe', label: 'Café name', type: 'text', required: true }, { key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'volume', label: 'Coffee a week', type: 'select', options: ['Under 6 kg', '6–15 kg', '15–30 kg', 'More than 30 kg'] }, { key: 'message', label: 'Anything else', type: 'longText' }], sendTo: 'trade@marrowandgrain.co.uk', success: 'Thanks — Ollie will call you within a day to arrange a tasting.' },
      { key: 'newsletter', title: 'Newsletter', purpose: 'New coffees each month', fields: [{ key: 'email', label: 'Email', type: 'email', required: true }], sendTo: 'hello@marrowandgrain.co.uk', success: 'You’re on the list. First email lands with the next roast.' },
    ],
  },
  design: { direction: 'Studio designs an original look', fromPerson: false, imagery: 'photography', corners: 'pill', darkMode: false },
  motion: { level: 'bold', ideas: ['A ticker of origin countries', 'Coffee bags tilt when you hover them'] },
  seo: { title: 'Marrow & Grain — coffee roasters, Bristol', description: 'Single-origin coffee roasted in a railway arch in Bristol.' },
});

const marrowLook = siteLookSchema.parse({
  summary: 'Oat paper, espresso ink and a bottle-green accent; a chunky grotesque; things that move when you touch them.',
  character: 'warm, nerdy, a little loud',
  palette: { light: { canvas: '#F6F1EA', surface: '#FFFDF9', ink: '#2A1A12', muted: '#6B5A4E', accent: '#2F5D46', accentInk: '#FFFFFF', rule: '#E4DACC' } },
  type: { heading: 'bricolage', body: 'figtree', scale: 'display' },
  shape: { radius: 18, buttons: 'pill' },
  motion: { personality: 'kinetic', signature: ['marquee', 'tilt', 'magnetic', 'stagger'], smoothScroll: true },
  logo: { mode: 'wordmark' },
  imagery: 'Close, warm, grainy photographs of beans, hands and steam',
});

const marrowPlan = sitePlanSchema.parse({
  nav: { links: [{ label: 'Coffees', page: 'coffees' }, { label: 'Wholesale', page: 'wholesale' }, { label: 'Visit', page: 'visit' }], cta: { label: 'Shop the coffee', page: 'coffees' } },
  footer: { columns: [{ title: 'Roastery', links: [{ label: 'Coffees', page: 'coffees' }, { label: 'Wholesale', page: 'wholesale' }, { label: 'Visit', page: 'visit' }] }, { title: 'Say hello', links: [{ label: 'Instagram', href: 'https://instagram.com/marrowandgrain' }, { label: 'hello@marrowandgrain.co.uk', href: 'mailto:hello@marrowandgrain.co.uk' }] }], note: 'Roasted in Arch 7, Mina Road, Bristol' },
  pages: [
    { key: 'home', path: '/', title: 'Home', seo: { title: 'Marrow & Grain — coffee roasters, Bristol', description: 'Single-origin coffee roasted in a railway arch.' }, sections: [
      { id: 'hero', kind: 'hero', intent: 'The roastery, loud and warm', heading: 'Coffee roasted under a railway arch', copy: { eyebrow: 'Bristol · since 2017', body: 'Small batches of single-origin coffee, roasted on Tuesdays and Fridays and posted the same day.', cta: 'Shop the coffee' }, media: ['unsplash:1495474472287-4d71bcdd2085'], motion: ['split-text', 'parallax'] },
      { id: 'origins', kind: 'logos', intent: 'Where the coffee is from', heading: 'This season', copy: { items: ['Kenya', 'Colombia', 'Ethiopia', 'Guatemala', 'Rwanda', 'Peru'] }, media: [], motion: ['marquee'] },
      { id: 'coffees', kind: 'features', intent: 'This month’s three coffees', heading: 'On the roaster this month', copy: { items: [{ title: 'Kiamabara, Kenya', text: 'Blackcurrant, grapefruit, cane sugar · £13.50' }, { title: 'La Esperanza, Colombia', text: 'Red apple, caramel, cocoa · £11.00' }, { title: 'Bensa, Ethiopia', text: 'Peach, jasmine, bergamot · £12.50' }], cta: 'See every coffee' }, media: ['unsplash:1509042239860-f550ce710b93', 'unsplash:1447933601403-0c6688de566e', 'unsplash:1501339847302-ac426a4a7cbb'], motion: ['tilt', 'stagger'] },
      { id: 'cafe', kind: 'cta', intent: 'Come to the café', heading: 'Or come and drink it', copy: { body: 'Open every day from 8 at Arch 7, Mina Road.', cta: 'Plan a visit' }, media: ['unsplash:1442512595331-e89e73853f31'], motion: ['magnetic'] },
      { id: 'newsletter', kind: 'contact', intent: 'Newsletter sign-up', heading: 'New coffees, once a month', copy: { body: 'One email when the roast changes. Nothing else.', form: 'newsletter' }, media: [], motion: ['reveal'] },
    ] },
    { key: 'coffees', path: '/coffees', title: 'Coffees', seo: { title: 'Coffees — Marrow & Grain', description: 'This season’s single origins.' }, sections: [
      { id: 'list', kind: 'pricing', intent: 'The coffee list', heading: 'The coffees', copy: { items: [{ title: 'Kiamabara, Kenya', text: 'Blackcurrant, grapefruit, cane sugar', price: '£13.50' }, { title: 'La Esperanza, Colombia', text: 'Red apple, caramel, cocoa', price: '£11.00' }, { title: 'Bensa, Ethiopia', text: 'Peach, jasmine, bergamot', price: '£12.50' }] }, media: [], motion: ['stagger', 'tilt'] },
      { id: 'roast', kind: 'story', intent: 'How we roast', heading: 'Light enough to taste where it’s from', copy: { body: 'We roast for filter and espresso separately, on a 15 kg Giesen, twice a week.' }, media: ['unsplash:1514432324607-a09d9b4aefdd'], motion: ['parallax'] },
    ] },
    { key: 'wholesale', path: '/wholesale', title: 'Wholesale', seo: { title: 'Wholesale — Marrow & Grain', description: 'Coffee for 42 cafés across the South West.' }, sections: [
      { id: 'why', kind: 'features', intent: 'Why cafés choose us', heading: 'A roaster that picks up the phone', copy: { items: [{ title: 'Training', text: 'Barista training at the roastery for every new account.' }, { title: 'Equipment', text: 'Grinders and machines serviced by people who use them.' }, { title: 'Consistency', text: 'Every batch cupped before it leaves the arch.' }] }, media: [], motion: ['stagger'], samples: ['items'] },
      { id: 'numbers', kind: 'stats', intent: 'Proof', heading: 'In numbers', copy: { items: [{ title: '42', text: 'cafés' }, { title: '6 kg', text: 'minimum a week' }, { title: '24 h', text: 'from roast to door' }] }, media: [], motion: ['count-up'] },
      { id: 'enquire', kind: 'contact', intent: 'Wholesale enquiry', heading: 'Talk to Ollie', copy: { body: 'Tell us about your café and we’ll bring a tasting.', form: 'wholesale' }, media: [], motion: ['reveal'] },
    ] },
    { key: 'visit', path: '/visit', title: 'Visit', seo: { title: 'Visit — Marrow & Grain', description: 'The café, open every day.' }, sections: [
      { id: 'hours', kind: 'intro', intent: 'Hours and address', heading: 'Arch 7, Mina Road', copy: { body: 'Mon–Fri 8–4 · Sat–Sun 9–4 · Saturday cuppings at 10' }, media: [], motion: ['reveal'] },
      { id: 'map', kind: 'map', intent: 'Map', heading: 'Find us', copy: { body: 'Arch 7, Mina Road, Bristol BS2 9YQ' }, media: [], motion: [] },
    ] },
  ],
  forms: marrowBrief.contact.forms,
});

const marrowTranscript: Line[] = [
  ['PERSON', 'A website for our coffee roastery and café in Bristol'],
  ['STUDIO', 'Is the site mostly for people buying beans to brew at home, or for cafés you could supply wholesale?', 'purpose', ['Both, but wholesale pays the bills', 'Home brewers', 'Decide for me']],
  ['PERSON', 'Both, but wholesale pays the bills'],
  ['STUDIO', 'Then I’d give wholesale its own page with a form that goes to the trade inbox. Which three coffees are on the roaster now, with their tasting notes?', 'content', ['Kenya, Colombia and Ethiopia', 'Decide for me']],
  ['PERSON', 'Kiamabara Kenya, La Esperanza Colombia, Bensa Ethiopia'],
  ['STUDIO', 'How lively should it feel: a still, calm page, or one that moves when you touch it, like origin names scrolling past and bags tilting under the cursor?', 'motion', ['Loud and fun', 'Calm']],
  ['PERSON', 'Loud and fun'],
  ['STUDIO', 'Home, Coffees, Wholesale and Visit, a wholesale form and a newsletter — the brief is ready to review.', 'pages', ['Review the brief']],
];

/**
 * Marrow & Grain two answers in (what the first two questions of its transcript decided), as a DRAFTING website: two questions the brief holds open (dashed
 * notes under their pages), and the pages question asked, with what each answer would add. Without the pages, forms and contact details that come next, nor
 * the look, the motion and the voice, which it has yet to ask about.
 */
export function marrowMid(): { brief: SiteBrief; transcript: Line[] } {
  const brief = siteBriefSchema.parse({
    ...marrowBrief,
    motion: undefined,   // not asked about yet: the schema's default
    voice: undefined,
    pages: marrowBrief.pages.slice(0, 2),
    contact: { ...marrowBrief.contact, email: '', phone: '', forms: [] },
    design: { direction: '', imagery: 'photography' },
    openQuestions: [
      { text: 'Do you ship outside the UK, and how long does it take?', label: 'Shipping abroad?', about: 'page:coffees' },
      { text: 'What are the café’s opening hours over Christmas?', label: 'Christmas hours?', about: 'page:home' },
    ],
  });
  const wholesale = marrowBrief.pages[2], visit = marrowBrief.pages[3], form = marrowBrief.contact.forms[0];
  const add = (page: (typeof marrowBrief.pages)[number]) => ({ path: 'pages.-', value: page });
  const effects: AnswerEffects = [
    [add(wholesale), add(visit), { path: 'contact.forms.-', value: form }],
    [add(wholesale), { path: 'contact.forms.-', value: form }],
    [add(wholesale), add(visit), { path: 'contact.forms.-', value: form }],
  ];
  const transcript = [
    ...marrowTranscript.slice(0, 5),
    ['STUDIO', 'Besides Home and Coffees, which pages do people need: one for café accounts, one for visiting the café, or both?', 'pages', ['Wholesale and Visit', 'Wholesale only', 'Decide for me'], { label: 'Which other pages?', about: 'page:home', effects }] as Line,
  ];
  return { brief, transcript };
}

/* ------------------------------------------------------------------ Lumen Weddings (building) */

const lumenBrief = siteBriefSchema.parse({
  site: { name: 'Lumen Weddings', slug: 'lumenweddings', type: 'portfolio', oneLiner: 'Documentary wedding photography by Clara Hale, across England and Italy.', audience: 'Couples planning a wedding in the next two years', primaryAction: { label: 'Check my date', goal: 'An availability enquiry with the wedding date' } },
  context: { persona: 'owner', industry: 'Wedding photography', today: 'A Squarespace site from 2019', goals: 'Fewer price-shoppers, more couples who already love the style', depth: 'quick', depthLocked: true },
  voice: { tone: 'Gentle, personal, first person', avoid: 'Wedding clichés: “big day”, “magical”' },
  pages: [
    { key: 'home', title: 'Home', path: '/', purpose: 'Show the style in ten seconds', sections: ['A slow slideshow of real weddings', 'A note from Clara', 'Three recent weddings', 'Kind words'] },
    { key: 'stories', title: 'Stories', path: '/stories', purpose: 'Full weddings, told in pictures', sections: ['Wedding stories'] },
    { key: 'about', title: 'About', path: '/about', purpose: 'Who Clara is and how she works', sections: ['Clara', 'How the day goes', 'Questions'] },
    { key: 'enquire', title: 'Enquire', path: '/enquire', purpose: 'Check a date', sections: ['Availability form'] },
  ],
  content: { story: 'I have photographed 240 weddings since 2014, mostly in the Cotswolds and Umbria.', offerings: [{ title: 'Full day', text: 'From getting ready to the first dance', price: 'from £2,400' }, { title: 'Elopements', text: 'Up to four hours', price: 'from £1,100' }, { title: 'Destination', text: 'Italy and France', price: 'on request' }], proof: [{ kind: 'testimonial', text: 'She was invisible all day and somehow caught everything.', by: 'Priya & Tom' }], faqs: [{ q: 'Do you travel?', a: 'Yes — most of my weddings abroad are in Umbria.' }, { q: 'How many photos?', a: 'Usually 500–800 for a full day.' }, { q: 'When do we get them?', a: 'Within six weeks.' }] },
  contact: { email: 'clara@lumenweddings.co.uk', forms: [{ key: 'availability', title: 'Check my date', purpose: 'Availability', fields: [{ key: 'names', label: 'Your names', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'date', label: 'Wedding date', type: 'date', required: true }, { key: 'venue', label: 'Venue', type: 'text' }, { key: 'message', label: 'Tell me about your day', type: 'longText' }], sendTo: 'clara@lumenweddings.co.uk', success: 'Thank you! I’ll check my calendar and reply within a day.' }] },
  design: { direction: 'Soft and editorial, like a film photograph', imagery: 'photography', corners: 'rounded' },
  motion: { level: 'calm', ideas: ['Photographs cross-fade slowly'] },
  seo: { title: 'Lumen Weddings — documentary wedding photography', description: 'Clara Hale photographs weddings across England and Italy.' },
});

const lumenLook = siteLookSchema.parse({
  summary: 'Warm paper, a dusty plum accent, a tall serif; everything fades in gently.',
  character: 'soft, intimate, editorial',
  palette: { light: { canvas: '#FBF8F6', surface: '#FFFFFF', ink: '#26201F', muted: '#6E6461', accent: '#8A5A6B', accentInk: '#FFFFFF', rule: '#EAE2DE' } },
  type: { heading: 'cormorant', body: 'jost', scale: 'display' },
  shape: { radius: 4, buttons: 'rounded' },
  motion: { personality: 'calm', signature: ['reveal', 'image-reveal'], smoothScroll: true },
  logo: { mode: 'wordmark' },
  imagery: 'Candid film-like wedding photographs, soft natural light',
});

const lumenPlan = sitePlanSchema.parse({
  nav: { links: [{ label: 'Stories', page: 'stories' }, { label: 'About', page: 'about' }], cta: { label: 'Check my date', page: 'enquire' } },
  footer: { columns: [{ title: 'Lumen', links: [{ label: 'Stories', page: 'stories' }, { label: 'About', page: 'about' }, { label: 'Enquire', page: 'enquire' }] }], note: 'Clara Hale Photography · England & Italy' },
  pages: [
    { key: 'home', path: '/', title: 'Home', sections: [
      { id: 'hero', kind: 'hero', heading: 'The day, as it really felt', copy: { body: 'Documentary wedding photography across England and Italy.', cta: 'Check my date' }, media: ['unsplash:1519741497674-611481863552'], motion: ['image-reveal'] },
      { id: 'note', kind: 'intro', heading: 'Hello, I’m Clara', copy: { body: 'I stay out of the way and photograph what happens.' }, media: [], motion: ['reveal'] },
      { id: 'recent', kind: 'gallery', heading: 'Recent stories', copy: { items: [{ title: 'Priya & Tom', text: 'Babington House' }, { title: 'Giulia & Sam', text: 'Umbria' }, { title: 'Ana & Leo', text: 'London' }] }, media: ['unsplash:1511285560929-80b456fea0bc', 'unsplash:1465495976277-4387d4b0b4c6', 'unsplash:1606216794074-735e91aa2c92'], motion: ['stagger'] },
      { id: 'words', kind: 'testimonials', heading: 'Kind words', copy: { items: [{ title: 'Priya & Tom', text: 'She was invisible all day and somehow caught everything.' }] }, media: [], motion: ['reveal'] },
    ] },
    { key: 'stories', path: '/stories', title: 'Stories', sections: [{ id: 'list', kind: 'gallery', heading: 'Stories', copy: { items: [{ title: 'Priya & Tom', text: 'Babington House, 2025' }, { title: 'Giulia & Sam', text: 'Umbria, 2025' }] }, media: ['unsplash:1519225421980-715cb0215aed', 'unsplash:1511285560929-80b456fea0bc'], motion: ['image-reveal'] }] },
    { key: 'about', path: '/about', title: 'About', sections: [{ id: 'clara', kind: 'story', heading: 'About Clara', copy: { body: '240 weddings since 2014.' }, media: [], motion: ['reveal'] }, { id: 'faq', kind: 'faq', heading: 'Questions', copy: { items: [{ title: 'Do you travel?', text: 'Yes.' }] }, media: [], motion: [], samples: ['items'] }] },
    { key: 'enquire', path: '/enquire', title: 'Enquire', sections: [{ id: 'form', kind: 'contact', heading: 'Check my date', copy: { form: 'availability' }, media: [], motion: ['reveal'] }] },
  ],
  forms: lumenBrief.contact.forms,
});

/* ------------------------------------------------------------------ Northfield (interview) */

const northfieldBrief = siteBriefSchema.parse({
  site: { name: 'Northfield School of Architecture', slug: 'northfieldarchitecture', type: 'education', oneLiner: 'The School of Architecture at Northfield University: undergraduate and master’s courses, research and an end-of-year show.', audience: 'Prospective students aged 17–25 and their parents', primaryAction: { label: 'Book an open day', goal: '' } },
  context: { persona: 'manager', industry: 'Higher education — architecture school', today: 'Three pages buried in the university’s main site', goals: 'More applications to the MArch, and a home for the degree show', depth: 'standard', depthLocked: false },
  pages: [
    { key: 'home', title: 'Home', path: '/', purpose: 'Who the school is', sections: ['Student work up front', 'Courses'] },
    { key: 'courses', title: 'Courses', path: '/courses', purpose: 'BA and MArch', sections: [] },
  ],
  design: { direction: '', imagery: 'photography' },
});

const northfieldTranscript: Line[] = [
  ['PERSON', 'A site for our university’s school of architecture — courses, research and the degree show'],
  ['STUDIO', 'Who should the site win over first: students choosing where to apply, or researchers and partners?', 'purpose', ['Prospective students', 'Researchers and partners', 'Both']],
  ['PERSON', 'Prospective students, especially for the MArch'],
  ['STUDIO', 'What should a student be able to do from the home page — book an open day, download the prospectus, or start an application on the university site?', 'audience', ['Book an open day', 'Download the prospectus', 'Apply']],
  ['PERSON', 'Book an open day'],
  ['STUDIO', 'Besides Home and Courses, which pages matter: the degree show, research groups, staff, or student life in the city?', 'pages', ['Degree show and research', 'All of them', 'Decide for me'], { label: 'Which other pages?', about: 'page:home', effects: northfieldEffects() }],
];

/** What each answer to Northfield's pages question adds: the pages it names, each with what it is for. */
function northfieldEffects(): AnswerEffects {
  const page = (key: string, title: string, purpose: string) => ({ path: 'pages.-', value: { key, title, path: `/${key}`, purpose, sections: [] as string[] } });
  const show = page('degreeShow', 'Degree show', 'The end-of-year show, project by project'), research = page('research', 'Research', 'The groups and what they are working on');
  const staff = page('staff', 'Staff', 'Who teaches, and how to reach them'), life = page('studentLife', 'Student life', 'Studio culture and the city around it');
  return [[show, research], [show, research, staff, life], [show, research]];
}

/* ------------------------------------------------------------------ exports */

export type SiteFixture = {
  slug: string; name: string; ageH: number; accent: string;
  brief: SiteBrief; look: SiteLook | null; plan: SitePlan | null; transcript: Line[];
  stage: 'drafting' | 'plan-ready' | 'building' | 'live';
  /** Where its interview stood partway, for a DRAFTING scenario (the fixture itself is the finished one). */
  mid?: () => { brief: SiteBrief; transcript: Line[] };
  /** What its first plan says about its own choices (`plan.say`, site-plan.html), when the content agent had something to tell. */
  say?: string;
};

/** Marrow & Grain's plan line (plan-site.js): its most notable choice, and what Studio invented. */
const MARROW_SAY = 'Wholesale gets its own page, with a form that goes to the trade inbox. I wrote its three reasons myself, so swap in your own before the site goes public.';

export const SITES: SiteFixture[] = [
  { slug: 'ateliertejo', name: 'Atelier Tejo', ageH: 26, accent: '#A4462A', brief: tejoBrief, look: tejoLook, plan: tejoPlan, transcript: tejoTranscript, stage: 'live' },
  { slug: 'marrowgrain', name: 'Marrow & Grain', ageH: 3, accent: '#2F5D46', brief: marrowBrief, look: marrowLook, plan: marrowPlan, transcript: marrowTranscript, stage: 'plan-ready', mid: marrowMid, say: MARROW_SAY },
  { slug: 'lumenweddings', name: 'Lumen Weddings', ageH: 1, accent: '#8A5A6B', brief: lumenBrief, look: lumenLook, plan: lumenPlan, transcript: [['PERSON', 'A portfolio site for my wedding photography']], stage: 'building' },
  { slug: 'northfieldarchitecture', name: 'Northfield School of Architecture', ageH: 0.4, accent: '#3B5B7A', brief: northfieldBrief, look: null, plan: null, transcript: northfieldTranscript, stage: 'drafting' },
];

/** Messages that arrived through Atelier Tejo's form while its preview ran (the Inbox). */
export const TEJO_OUTBOX = [
  { form: 'startProject', agoMin: 14, delivered: 'outbox' as const, fields: { name: 'Sofia Mendes', email: 'sofia.mendes@gmail.com', projectType: 'Renovation', location: 'Alfama, Lisbon', message: 'We bought a narrow 1890s building with three floors and almost no light on the lower two. Could we meet on site next week?' } },
  { form: 'startProject', agoMin: 160, delivered: 'outbox' as const, fields: { name: 'Fundação Arpad Szenes', email: 'projectos@fass.pt', projectType: 'Cultural building', location: 'Sintra', message: 'A small reading room and archive (around 300 m²) in the garden of our house museum. Competition brief attached on request.' } },
  { form: 'startProject', agoMin: 1440, delivered: 'outbox' as const, fields: { name: 'James Whitlow', email: 'j.whitlow@outlook.com', projectType: 'New home', location: 'Comporta', message: 'Plot of 4,000 m² with planning for a single-storey house. Loved Casa Azul.' } },
];

/** Pictures for the uploads the fixtures reference (the mock serves them in place of uploaded files). */
export const ASSET_STAND_INS: Record<string, string> = {
  'ateliertejo/photo1': 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1200&q=70',
  'ateliertejo/photo2': 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=1200&q=70',
};
