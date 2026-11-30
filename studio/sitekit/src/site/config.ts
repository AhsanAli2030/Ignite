import type { SiteConfig } from '@/kit';

export const site: SiteConfig = {
  name: 'Marrow & Grain',
  description: 'A small coffee roastery in Sheffield. Roasted slowly on a 1950s drum, sold within the week.',
  url: '',
  locale: 'en-GB',
  nav: {
    links: [
      { label: 'Coffee', href: '/#coffee' },
      { label: 'How we roast', href: '/#roast' },
      { label: 'Questions', href: '/#questions' },
      { label: 'Visit', href: '/visit' },
    ],
    cta: { label: 'Book a cupping', href: '/visit#book' },
  },
  footer: {
    columns: [
      {
        title: 'Roastery',
        links: [
          { label: 'Coffee', href: '/#coffee' },
          { label: 'How we roast', href: '/#roast' },
          { label: 'Questions', href: '/#questions' },
        ],
      },
      {
        title: 'Come by',
        links: [
          { label: 'Find us', href: '/visit' },
          { label: 'Book a cupping', href: '/visit#book' },
        ],
      },
    ],
    note: 'Roasted on Tuesdays and Fridays. Bags are dated, and we stop selling them after three weeks.',
    hours: ['Tuesday to Saturday, 8am to 4pm'],
    action: { label: 'Book a cupping', href: '/visit#book' },
  },
  contact: {
    email: 'hello@marrowandgrain.example',
    phone: '0114 496 0142',
    address: '14 Cutler’s Yard, Sheffield S3 8EN',
    socials: [{ network: 'Instagram', url: 'https://instagram.com/marrowandgrain.example' }],
  },
  logo: { mode: 'image', asset: 'logo' },
  pages: [
    { path: '/', title: 'Marrow & Grain' },
    { path: '/visit', title: 'Visit the roastery' },
  ],
  motion: { smoothScroll: true, personality: 'editorial' },
  darkMode: true,
};
