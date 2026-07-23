/**
 * Calendar seed fixtures. Anchored to a day-of-month so the mock route can
 * stamp them onto whatever month is "current" at request time — the demo
 * always shows a populated month.
 */

import type { EventCategory } from './schema';

export type SeedEvent = {
  day: number; // day of month (1-28 to stay valid in every month)
  title: string;
  category: EventCategory;
  time?: string;
};

export const seedEvents: SeedEvent[] = [
  { day: 2, title: 'Sprint planning', category: 'meeting', time: '09:30' },
  { day: 3, title: 'Design review', category: 'work', time: '14:00' },
  { day: 5, title: 'Dentist', category: 'personal', time: '11:00' },
  { day: 8, title: 'Ship v2.4 release', category: 'work' },
  { day: 8, title: '1:1 with Priya', category: 'meeting', time: '16:00' },
  { day: 12, title: 'Renew domain', category: 'reminder' },
  { day: 14, title: 'Team offsite', category: 'work', time: '10:00' },
  { day: 17, title: 'Quarterly review', category: 'meeting', time: '13:30' },
  { day: 19, title: 'Gym with Leo', category: 'personal', time: '18:00' },
  { day: 21, title: 'Submit expenses', category: 'reminder' },
  { day: 24, title: 'Customer demo', category: 'meeting', time: '15:00' },
  { day: 27, title: 'Roadmap sync', category: 'work', time: '11:30' },
];
