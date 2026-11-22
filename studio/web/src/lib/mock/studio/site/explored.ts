/**
 * What the prototype "finds" when it explores a URL: a made-up coffee roaster, whatever address was typed. A URL
 * holding "blocked", "login" or "nowhere" stops the run the way the real explorer would; "thin" finds a site with
 * very little on it, so the Brief shows what it looks like with gaps to fill in.
 */
import { emptySiteBrief, siteBriefSchema, siteLookSchema, type SiteBrief, type SiteLook } from 'studio-shared';

const photo = (id: string, w = 1200) => `https://images.unsplash.com/photo-${id}?w=${w}&q=70&auto=format&fit=crop`;

export type ExploredImage = { label: string; alt: string; id: string };
export type ExploredPage = { path: string; title: string; note?: string };
export type Explored = {
  url: string;
  brief: SiteBrief;
  look: SiteLook;
  pages: ExploredPage[];
  skippedPages: ExploredPage[];
  logoSvg: string | null;
  images: ExploredImage[];
  colours: { label: string; value: string }[];
  fonts: { label: string; value: string }[];
  forms: { label: string; value: string }[];
  contact: { label: string; value: string }[];
  changes: string[];
  skipped: string[];
};

export const photoUrl = photo;

const IMAGES: ExploredImage[] = [
  { label: 'Roastery floor', alt: 'A cup of black coffee on a dark wooden table beside scattered beans', id: '1495474472287-4d71bcdd2085' },
  { label: 'Latte at the counter', alt: 'A milky coffee in a white cup, seen from above', id: '1509042239860-f550ce710b93' },
  { label: 'Pour-over', alt: 'Coffee being poured from a glass server into a cup', id: '1447933601403-0c6688de566e' },
  { label: 'The bar', alt: 'A person pouring milk into coffee at a café counter', id: '1501339847302-ac426a4a7cbb' },
  { label: 'Morning cup', alt: 'A full cup on a saucer in soft morning light', id: '1442512595331-e89e73853f31' },
  { label: 'Beans close up', alt: 'Roasted coffee beans filling the frame', id: '1514432324607-a09d9b4aefdd' },
  { label: 'Takeaway cup', alt: 'A takeaway cup held up against a bright street', id: '1461023058943-07fcbe16d735' },
  { label: 'Espresso', alt: 'A small espresso in a dark cup', id: '1511920170033-f8396924c348' },
  { label: 'Inside the shop', alt: 'The inside of a coffee shop with wooden tables', id: '1497935586351-b67a49e012bf' },
];

const LOOK = siteLookSchema.parse({
  summary: 'Oat paper, espresso ink and one rust accent; a soft serif over full-width photographs.',
  character: 'warm, plain, a little nerdy',
  palette: { light: { canvas: '#F4EFE6', surface: '#FFFCF6', ink: '#261C15', muted: '#66574B', accent: '#9A3F1D', accentInk: '#FFFFFF', rule: '#E2D8C8' } },
  type: { heading: 'fraunces', body: 'figtree', scale: 'editorial' },
  shape: { radius: 10, buttons: 'rounded' },
  motion: { personality: 'editorial', signature: ['reveal', 'image-reveal', 'stagger'], smoothScroll: true },
  logo: { mode: 'image', asset: 'logo' },
  imagery: 'Close, warm photographs of coffee, hands and the roastery',
});

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="72" viewBox="0 0 360 72"><text x="4" y="50" font-family="Georgia, serif" font-size="40" letter-spacing="1" fill="#261C15">Larkin <tspan fill="#9A3F1D">&amp;</tspan> Reed</text></svg>';

/** The prompt as Studio understood it: one change per line. */
const changesOf = (request: string) => request.split(/(?<=[.!?])\s+|,\s+(?:and\s+)?|\s+and\s+(?=[a-z]+\s)/i).map((x) => x.trim().replace(/[.!?]+$/, '')).filter((x) => x.length > 3).map((x) => x[0].toUpperCase() + x.slice(1)).slice(0, 8);

export function explored(url: string, request: string, slug: string, name: string): Explored {
  const changes = changesOf(request);
  if (/thin/i.test(url)) return thinSite(url, slug, name, changes);
  const brief = siteBriefSchema.parse({
    site: { name: 'Larkin & Reed', slug, type: 'business', locale: 'en-GB', oneLiner: 'Small-batch coffee roasted in Leeds, sold online, on subscription and to cafés.', audience: 'Home brewers buying beans online, and cafés looking for a wholesale roaster', primaryAction: { label: 'Shop the coffee', goal: 'A visit to the coffee list, then an order' } },
    context: { persona: 'unknown', industry: 'Specialty coffee roasting', today: url, goals: 'More subscriptions and more wholesale enquiries', depth: 'standard', depthLocked: true },
    voice: { tone: 'Plain, warm and a little nerdy about coffee', avoid: '' },
    pages: [
      { key: 'home', title: 'Home', path: '/', purpose: 'The feeling of the roastery and this month’s coffees', sections: ['Full-width photograph with the headline', 'This month’s three coffees', 'A short story and a link to it', 'Subscribe'] },
      { key: 'coffees', title: 'Coffees', path: '/coffees', purpose: 'The coffee list with tasting notes and prices', sections: ['Coffee rows with notes and price', 'How we roast'] },
      { key: 'subscriptions', title: 'Subscriptions', path: '/subscriptions', purpose: 'Explain the monthly subscription', sections: ['How it works, in three steps', 'Plans and prices', 'Questions people ask'] },
      { key: 'wholesale', title: 'Wholesale', path: '/wholesale', purpose: 'Win café accounts', sections: ['Why cafés choose us', 'Numbers', 'Wholesale enquiry'] },
      { key: 'story', title: 'Our story', path: '/our-story', purpose: 'Who runs it and where the coffee comes from', sections: ['How it started', 'The people', 'The farms'] },
      { key: 'visit', title: 'Visit', path: '/visit', purpose: 'Roastery hours and how to find it', sections: ['Hours and address', 'Map'] },
    ],
    content: {
      story: 'Larkin & Reed started in 2016 with a 5 kg roaster in a Holbeck unit. We buy directly from a small group of farms and roast twice a week.',
      offerings: [{ title: 'Gakuyuini, Kenya', text: 'Blackcurrant, grapefruit, cane sugar', price: '£13.00' }, { title: 'El Paraíso, Colombia', text: 'Red apple, caramel, cocoa', price: '£11.50' }, { title: 'Monthly subscription', text: 'Two bags a month, posted the day they’re roasted', price: '£24.00' }],
      people: [{ name: 'Hannah Larkin', role: 'Head roaster' }, { name: 'Tom Reed', role: 'Green buyer' }],
      places: [{ name: 'The roastery', address: 'Unit 4, Marshall Yard, Leeds LS11 9YP', hours: 'Mon–Fri 8–4, Sat 9–2' }],
      proof: [{ kind: 'stat', text: '30 cafés across Yorkshire' }, { kind: 'testimonial', text: 'They answer the phone, and the coffee is the same every week.', by: 'Pinfold Kitchen' }],
      faqs: [{ q: 'Can I pause my subscription?', a: 'Yes, any time from your account.' }, { q: 'Do you ship to Europe?', a: 'Yes, in 3–5 working days.' }, { q: 'What’s the wholesale minimum?', a: '5 kg a week.' }],
    },
    contact: {
      email: 'hello@larkinreed.example', phone: '0113 496 0555', address: 'Unit 4, Marshall Yard, Leeds LS11 9YP',
      socials: [{ network: 'Instagram', url: 'https://www.instagram.com/larkinreed.example' }],
      forms: [{ key: 'wholesale', title: 'Wholesale enquiry', purpose: 'Cafés asking about an account', fields: [{ key: 'cafe', label: 'Café name', type: 'text', required: true }, { key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'message', label: 'Tell us about your café', type: 'longText', required: false }], sendTo: 'hello@larkinreed.example', success: 'Thanks. We’ll be in touch within a day to arrange a tasting.' }],
    },
    design: { direction: `Warm oat paper, espresso ink and one rust accent. Big serif headlines over full-width photographs, coffee rows on hairlines, calm reveals.${request ? ` Changes you asked for: ${request}` : ''}`, palette: { canvas: '#F4EFE6', ink: '#261C15', accent: '#9A3F1D' }, typeface: { heading: 'fraunces', body: 'figtree' }, corners: 'rounded', darkMode: false, imagery: 'photography', fromPerson: true },
    motion: { level: 'lively', ideas: ['Photographs wipe in as you scroll', 'Coffee rows rise one after another'] },
    seo: { title: 'Larkin & Reed — coffee roasters, Leeds', description: 'Small-batch coffee roasted twice a week in Leeds.' },
    openQuestions: ['The site doesn’t say whether the roastery opens on Sundays. Add it if it does.'],
  });
  return {
    url, brief, look: LOOK,
    pages: brief.pages.map((p) => ({ path: p.path, title: p.title })),
    skippedPages: [{ path: '/account', title: 'Account', note: 'It asks visitors to sign in' }, { path: '/journal', title: 'Journal', note: 'Read 2 of its 38 posts' }],
    logoSvg: LOGO,
    images: IMAGES,
    colours: [{ label: 'Page', value: '#F4EFE6' }, { label: 'Text', value: '#261C15' }, { label: 'Accent', value: '#9A3F1D' }],
    fonts: [{ label: 'Headings', value: 'Fraunces, the closest to its Recoleta' }, { label: 'Text', value: 'Figtree, the closest to its Circular' }],
    forms: [{ label: 'Wholesale enquiry', value: '4 fields, sent to hello@larkinreed.example' }],
    contact: [{ label: 'Email', value: 'hello@larkinreed.example' }, { label: 'Phone', value: '0113 496 0555' }, { label: 'Address', value: 'Unit 4, Marshall Yard, Leeds LS11 9YP' }],
    changes,
    skipped: ['/account: it asks visitors to sign in, and sign-in forms never come across', '/journal: read 2 of its 38 posts', 'A sign-up video on the home page: videos don’t come across'],
  };
}

/** A site with almost nothing on it: no logo, no address to send forms to, one page. */
function thinSite(url: string, slug: string, name: string, changes: string[]): Explored {
  const brief = emptySiteBrief();
  Object.assign(brief.site, { name, slug, oneLiner: `${name}: coming soon.`, audience: '', primaryAction: { label: '', goal: '' } });
  brief.pages = [{ key: 'home', title: 'Home', path: '/', purpose: 'Say who it is', sections: ['A heading and a line of text'] }];
  brief.content.story = 'One paragraph about what they do.';
  brief.contact.forms = [{ key: 'contact', title: 'Get in touch', purpose: 'Messages from visitors', fields: [{ key: 'name', label: 'Your name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }], sendTo: '', success: 'Thank you.' }];
  brief.design.direction = 'A plain page: white, black text, one blue link.';
  brief.design.fromPerson = true;
  brief.openQuestions = [
    { text: 'The site has no logo. Add one if you have it.', label: 'Is there a logo?', about: '' },
    { text: 'The site publishes no email address, so Studio doesn’t know where form messages should go.', label: 'Where do messages go?', about: '' },
    { text: 'Only one page exists. Add any others you want on the Pages section.', label: 'Any other pages?', about: '' },
  ];
  return {
    url, brief, look: siteLookSchema.parse({ summary: 'A plain page', character: 'plain', palette: { light: { canvas: '#FFFFFF', surface: '#F7F7F7', ink: '#141414', muted: '#5E5E5E', accent: '#1D4ED8', accentInk: '#FFFFFF', rule: '#E5E5E5' } }, type: { heading: 'inter', body: 'newsreader', scale: 'calm' }, shape: { radius: 4, buttons: 'rounded' }, motion: { personality: 'calm', signature: ['reveal'], smoothScroll: false }, logo: { mode: 'wordmark' }, imagery: 'none' }),
    pages: [{ path: '/', title: 'Home' }], skippedPages: [], logoSvg: null, images: [],
    colours: [{ label: 'Page', value: '#FFFFFF' }, { label: 'Text', value: '#141414' }],
    fonts: [{ label: 'Headings and text', value: 'Inter, the closest to its Arial' }],
    forms: [{ label: 'Get in touch', value: '2 fields, no address to send to' }],
    contact: [],
    changes, skipped: [],
  };
}

/** Why a URL stops the run, in the prototype: the same reasons the real explorer gives. */
export function stopReason(url: string): { message: string; note: string } | null {
  if (/blocked/i.test(url)) return { message: 'This site blocks automated visits, so Studio can’t read it. Try another address, or use the interview instead.', note: 'It answered 403 with a bot check' };
  if (/login/i.test(url)) return { message: 'This site asks visitors to sign in before it shows anything, so there’s nothing for Studio to read. Try its public address, or use the interview instead.', note: 'It redirected to a sign-in page' };
  if (/nowhere/i.test(url)) return { message: 'Studio couldn’t reach this address. Check it and try again, or use the interview instead.', note: 'No answer' };
  return null;
}

/** Addresses Studio never visits: anything on this machine or a private network. */
export function refusedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^f[cd]/.test(h) || /^fe80/.test(h);
}
