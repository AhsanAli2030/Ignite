import { CalendarClock, ClipboardList, Users, CalendarDays } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

/** The attendance module's sidebar section — the nav pin. Installing the module
 *  appends this to the chassis nav registry (modules.registry.ts). */
export const attendanceNav: NavSection = {
  id: 'attendance',
  label: 'Attendance',
  icon: CalendarClock,
  items: [
    { id: 'att-records', label: 'Records', icon: ClipboardList, path: '/attendance', roles: ['ADMIN', 'USER'] },
    { id: 'att-employees', label: 'Employees', icon: Users, path: '/attendance/employees', roles: ['ADMIN'] },
    { id: 'att-calendar', label: 'Calendar', icon: CalendarDays, path: '/attendance/calendar', roles: ['ADMIN'] },
  ],
};
