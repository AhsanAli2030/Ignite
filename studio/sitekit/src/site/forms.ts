import type { SiteFormDef } from '@/kit';

export const forms: Record<string, SiteFormDef> = {
  cupping: {
    key: 'cupping',
    title: 'Book a cupping',
    fields: [
      { key: 'fullName', label: 'Your name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'phone', label: 'Phone', type: 'phone', required: false },
      { key: 'date', label: 'Preferred Saturday', type: 'date', required: true },
      { key: 'guests', label: 'How many of you', type: 'number', required: true },
      { key: 'level', label: 'How well do you know coffee?', type: 'select', required: false, options: ['Just drink it', 'Brew at home', 'Work with it'] },
      { key: 'notes', label: 'Anything we should know', type: 'longText', required: false },
      { key: 'agree', label: 'I understand a cupping lasts about 90 minutes and is standing room.', type: 'checkbox', required: true },
    ],
    success: 'Thanks. We’ll reply within two days to confirm your Saturday.',
  },
  wholesale: {
    key: 'wholesale',
    title: 'Wholesale enquiry',
    fields: [
      { key: 'business', label: 'Business name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'message', label: 'What are you looking for?', type: 'longText', required: true },
    ],
    success: 'Thanks. We’ll send our current list and prices within two days.',
  },
};
